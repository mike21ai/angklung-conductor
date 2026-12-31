// Reads number notation (1 = Do, [V] = chord from here on) and follows a song note by note.
import { CHORDS, noteSemitone } from './harmony.js';

const TICKS = "'’‘′´`";
const CHORD = `\\[(${Object.keys(CHORDS).join('|')})\\]`;
const CHORD_MARKS = new RegExp(CHORD, 'g');
const CHORD_OR_NOTE = new RegExp(`${CHORD}|([#b]?)([1-7])([${TICKS}]*)`, 'g');
const NOTE_LINE = new RegExp(`^[\\s\\d#b|.,~()\\-:${TICKS}]+$`);
const KEY_LAYOUT = /dari kiri|tombol hitam|from the left|black keys/i;

function isNoteLine(line) {
  const notes = line.replace(CHORD_MARKS, '');
  return NOTE_LINE.test(notes) && /[1-7]/.test(notes) && !/[89]/.test(notes);
}

function readLines(text) {
  const lines = [];
  let skipped = 0;
  let describesKeys = false;
  let chord = null;
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (!line) continue;
    if (!isNoteLine(line)) {
      describesKeys = KEY_LAYOUT.test(line);
      const previous = lines.at(-1);
      if (previous && !previous.text && !describesKeys) previous.text = line.slice(0, 80);
      continue;
    }
    if (describesKeys) {
      describesKeys = false;
      continue;
    }
    const notes = [];
    for (const [, chordMark, accidental, digit, ticks] of line.matchAll(CHORD_OR_NOTE)) {
      if (chordMark) chord = chordMark;
      else if (accidental) skipped++;
      else notes.push({ degree: Number(digit), ticks: ticks.length, chord });
    }
    if (notes.length) lines.push({ text: '', notes });
  }
  return { lines, skipped };
}

function mostCommon(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

function toStep({ degree, ticks, chord }, normalTicks) {
  const octave = Math.max(-1, Math.min(1, ticks - normalTicks));
  return { note: degree - 1, octave, chord };
}

// The octave used most counts as normal, which leaves the left hand as little to do as possible.
export function parseNotation(text) {
  const { lines, skipped } = readLines(text);
  const normalTicks = mostCommon(lines.flatMap((line) => line.notes.map((note) => note.ticks)));
  const steps = lines.map((line) => ({
    ...line,
    notes: line.notes.map((note) => toStep(note, normalTicks)),
  }));
  const all = steps.flatMap((line) => line.notes);
  return {
    lines: steps,
    count: all.length,
    low: all.filter((step) => step.octave < 0).length,
    high: all.filter((step) => step.octave > 0).length,
    skipped,
  };
}

const pitch = ({ note, octave }) => noteSemitone(note) + 12 * octave;

export class SongGuide {
  constructor(song) {
    this.song = song;
    this.steps = song.lines.flatMap((line, i) =>
      line.notes.map((step, position) => ({ ...step, line: i, position })),
    );
    this.index = 0;
  }

  get current() {
    return this.steps[this.index] ?? null;
  }

  move(steps) {
    this.index = Math.max(0, Math.min(this.steps.length, this.index + steps));
  }

  restart() {
    this.index = 0;
  }

  // Moves on only when the pitch is right.
  accept(note, octave) {
    if (!this.current || pitch(this.current) !== pitch({ note, octave })) return false;
    this.index++;
    return true;
  }
}

const ODE = ['[I]3 3 4 5 [V]5 4 3 2', '[I]1 1 2 3 3 [V]2 2', '[I]1 1 2 3 [V]2 [I]1 1'];
const TWINKLE = ['[I]1 1 5 5 [IV]6 6 [I]5', '[IV]4 4 [I]3 3 [V]2 2 [I]1', '[I]5 5 [IV]4 4 [I]3 3 [V]2'];

export const EXAMPLE_SONGS = {
  'Ode to Joy': [ODE[0], ODE[1], ODE[0], ODE[2]].join('\n'),
  'Twinkle Twinkle': [TWINKLE[0], TWINKLE[1], TWINKLE[2], TWINKLE[2], TWINKLE[0], TWINKLE[1]].join('\n'),
  'Happy Birthday': [
    "[I]5 5 6 5 1' [V]7",
    "[V]5 5 6 5 2' [I]1'",
    "[I]5 5 5' 3' 1' [IV]7 6",
    "[IV]4' 4' [I]3' 1' [V]2' [I]1'",
  ].join('\n'),
  'Octave exercise': "5 6 7 1'\n1' 7 6 5\n5 1' 5 1'\n1' 2' 3' 4' 5'\n5 6 7 1' 3' 5' 3' 1'",
};
