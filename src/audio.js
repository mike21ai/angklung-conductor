// Plays up to 20 angklung at once from recorded samples (Web Audio).
// semi: semitones above C. cents: measured tuning error. loop: the part of the shake that repeats, in seconds.
const SAMPLES = [
  { file: 'c4', semi: 0, cents: -11.3, loop: [0.1948, 0.5247] },
  { file: 'd4', semi: 2, cents: 21.3, loop: [0.1998, 1.0436] },
  { file: 'e4', semi: 4, cents: 11.0, loop: [0.1948, 0.5148] },
  { file: 'f4', semi: 5, cents: 15.7, loop: [0.2895, 0.829] },
  { file: 'g4', semi: 7, cents: 15.3, loop: [0.1698, 0.4098] },
  { file: 'a4', semi: 9, cents: 107.2, loop: [0.1399, 0.5547] },
  { file: 'b4', semi: 11, cents: 12.0, loop: [0.2147, 0.8191] },
  { file: 'c5', semi: 12, cents: 26.5, loop: [0.1349, 0.5946] },
];

const randomSpread = () => ((Math.random() + Math.random() + Math.random()) * 2) / 3 - 1;
const loudnessPerPlayer = (loudness, count) => loudness * count ** -0.35;

function createReverb(ctx, seconds) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let noise = 0;
    for (let i = 0; i < length; i++) {
      noise += (Math.random() * 2 - 1 - noise) * 0.45;
      data[i] = noise * (1 - i / length) ** 3.2 * 0.35;
    }
  }
  return new ConvolverNode(ctx, { buffer });
}

export class Ensemble {
  constructor() {
    this.slots = new Map();
    this.keyOffset = 0;
    this.noteLength = 0; // Seconds, or 0 to sound for as long as the note is held.
  }

  async prepare(baseUrl) {
    this.loading ??= this.setUp(baseUrl);
    await this.loading;
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  async setUp(baseUrl) {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const limiter = new DynamicsCompressorNode(ctx, {
      threshold: -12,
      ratio: 5,
      attack: 0.002,
      release: 0.16,
    });
    this.ctx = ctx;
    this.input = new GainNode(ctx);
    this.output = new GainNode(ctx, { gain: 1.44 });
    this.input.connect(limiter);
    this.input
      .connect(createReverb(ctx, 1.3))
      .connect(new GainNode(ctx, { gain: 0.2 }))
      .connect(limiter);
    limiter.connect(this.output).connect(ctx.destination);
    await Promise.all(SAMPLES.map((sample) => this.loadSample(sample, baseUrl)));
  }

  async loadSample(sample, baseUrl) {
    const response = await fetch(`${baseUrl}${sample.file}.wav`);
    if (!response.ok) throw new Error(`Sound sample ${sample.file} did not load`);
    sample.buffer = await this.ctx.decodeAudioData(await response.arrayBuffer());
  }

  setVolume(volume) {
    this.output?.gain.setTargetAtTime(volume * 1.8, this.ctx.currentTime, 0.02);
  }

  // Each player gets its own timing, tuning and position, so that many instruments sound like a
  // group and not like one loud instrument.
  startPlayer(semi, index, { count, loudness }, restrike) {
    const { ctx } = this;
    const isLead = index === 0;
    const [nearest, neighbour] = [...SAMPLES].sort(
      (a, b) => Math.abs(a.semi - semi) - Math.abs(b.semi - semi),
    );
    const sample = index % 3 === 2 ? neighbour : nearest;
    const [loopStart, loopEnd] = sample.loop;
    const detune = isLead ? 0 : randomSpread() * 11;
    const cents = (semi - sample.semi) * 100 - sample.cents + detune;

    const source = new AudioBufferSourceNode(ctx, {
      buffer: sample.buffer,
      loop: true,
      loopStart,
      loopEnd,
      playbackRate: 2 ** (cents / 1200),
    });
    const gain = new GainNode(ctx, { gain: 0 });
    source
      .connect(gain)
      .connect(new StereoPannerNode(ctx, { pan: isLead ? 0 : randomSpread() * 0.85 }))
      .connect(this.input);

    // A repeated note gets a very short gap and an accent, so that "do do do" is heard as three notes.
    const lateness = isLead ? 0 : Math.random() ** 1.6 * 0.045;
    const startAt = ctx.currentTime + (restrike ? 0.035 + lateness / 2 : lateness);
    const level = loudnessPerPlayer(loudness, count) * (isLead ? 1 : 0.8 + Math.random() * 0.35);
    const joinsMidShake = index % 2 === 1 && !restrike;
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(
      level * (restrike ? 1.8 : 1.25),
      startAt + (joinsMidShake ? 0.012 : 0.003),
    );
    gain.gain.setTargetAtTime(level, startAt + 0.05, 0.07);
    source.start(startAt, joinsMidShake ? loopStart + Math.random() * (loopEnd - loopStart) : 0);

    if (this.noteLength) {
      const endAt = startAt + this.noteLength;
      const fade = this.noteLength < 0.5 ? 0.08 : 0.2;
      gain.gain.setTargetAtTime(0, endAt, fade);
      source.stop(endAt + fade * 7);
    }
    return { source, gain };
  }

  stopPlayer({ source, gain }, fade) {
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, fade);
    source.stop(now + fade * 8);
  }

  // When only the count changes, players join or leave without restarting the note.
  resize(playing, note, semi) {
    while (playing.players.length > note.count) this.stopPlayer(playing.players.pop(), 0.07);
    while (playing.players.length < note.count) {
      playing.players.push(this.startPlayer(semi, playing.players.length, note, false));
    }
    const changeAt = this.ctx.currentTime + 0.06;
    for (const { gain } of playing.players) {
      gain.gain.cancelScheduledValues(changeAt);
      gain.gain.setTargetAtTime(loudnessPerPlayer(note.loudness, note.count), changeAt, 0.08);
    }
  }

  // Sets everything that sounds in one slot. notes: [{ semi, count, loudness }]
  setNotes(slot, notes, restrike = false) {
    if (!this.input) return;
    const previous = this.slots.get(slot) ?? new Map();
    const next = new Map();
    for (const note of notes.filter(({ count }) => count > 0)) {
      const semi = note.semi + this.keyOffset;
      const playing = restrike ? undefined : previous.get(semi);
      if (playing) {
        previous.delete(semi);
        if (!this.noteLength && playing.count !== note.count) this.resize(playing, note, semi);
        next.set(semi, { ...playing, count: note.count });
      } else {
        const players = Array.from({ length: note.count }, (_, i) =>
          this.startPlayer(semi, i, note, restrike),
        );
        next.set(semi, { players, count: note.count });
      }
    }
    for (const { players } of previous.values()) {
      players.forEach((player) => this.stopPlayer(player, restrike ? 0.012 : 0.045));
    }
    this.slots.set(slot, next);
  }

  silence() {
    for (const slot of this.slots.keys()) this.setNotes(slot, []);
  }
}
