// Turns what a conductor is doing (or the keys being pressed) into notes for the ensemble.
import { CHORDS, FINGER_CHORDS, AUTO_CHORDS, chordSemitones, noteSemitone, splitPlayers } from './harmony.js';
import { advanceSong } from './songGuide.js';
import { $, MAX_PLAYERS, assetUrl, audio, conductors, keyInput, settings, state } from './state.js';

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MELODY_LOUDNESS = { '-1': 0.78, 0: 0.62, 1: 0.5 };
const CHORD_LOUDNESS = 0.25;

export const prepareAudio = () => audio.prepare(assetUrl('assets/sounds/'));

export function chordName(chord) {
  const root = PITCH_NAMES[(CHORDS[chord][0] + audio.keyOffset + 24) % 12];
  return root + (chord === chord.toLowerCase() ? ' minor' : ' major');
}

function currentNote(conductor) {
  const isFirst = conductor.index === 0;
  const key = isFirst ? keyInput.notes.at(-1) : undefined;
  if (key) return { note: key.note, octave: Math.max(-1, Math.min(1, key.octave + keyInput.octave)) };
  return { note: conductor.note, octave: (isFirst && keyInput.octave) || conductor.octave };
}

function currentChord(conductor, note) {
  const harmony = conductor.harmony || (conductor.index === 0 && keyInput.harmony);
  if (note === null || !harmony) return null;
  const pickedByHand = settings.leftMode === 'fingers' && conductor.harmony && conductor.fingerChord !== null;
  if (pickedByHand) return FINGER_CHORDS[conductor.fingerChord];
  return conductor.songChord ?? AUTO_CHORDS[note];
}

export function updateSound(conductor, restrike = false) {
  const { note, octave } = currentNote(conductor);
  const pitch = note === null ? null : noteSemitone(note) + 12 * octave;
  const isNewNote = note !== null && (restrike || pitch !== conductor.lastPitch);
  if (isNewNote) conductor.songChord = advanceSong(note, octave);
  const chord = currentChord(conductor, note);
  const players = splitPlayers(state.count, chord !== null);
  const key = [note, octave, chord, state.count, audio.keyOffset].join();
  conductor.sound = { note, octave, chord, players };
  if (key === conductor.lastKey && !restrike) return;

  if (isNewNote) {
    conductor.pulse = 1;
    conductor.soundedAt = performance.now();
  }
  conductor.lastKey = key;
  conductor.lastPitch = pitch;

  const melody =
    note === null ? [] : [{ semi: pitch, count: players.melody, loudness: MELODY_LOUDNESS[octave] }];
  const harmony = chord
    ? chordSemitones(chord).map((semi, i) => ({ semi, count: players.chord[i], loudness: CHORD_LOUDNESS }))
    : [];
  audio.setNotes('melody' + conductor.index, melody, restrike);
  audio.setNotes('chord' + conductor.index, harmony, audio.noteLength > 0 && isNewNote);
}

export const updateAllSounds = () => conductors.forEach((conductor) => updateSound(conductor));

export function silenceConductors() {
  for (const conductor of conductors) {
    conductor.note = null;
    conductor.harmony = false;
    conductor.scores = null;
    conductor.stabilizer.reset();
    conductor.flick.reset();
    updateSound(conductor);
  }
}

export function setCount(value) {
  state.count = Math.min(MAX_PLAYERS, Math.max(1, Math.round(value)));
  $('count').value = state.count;
  $('countValue').textContent = state.count;
}

export function setNoteLength(seconds) {
  audio.silence();
  audio.noteLength = seconds;
  for (const conductor of conductors) {
    conductor.lastKey = null;
    conductor.lastPitch = null;
  }
  updateAllSounds();
}
