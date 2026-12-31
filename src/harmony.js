// Scale, chords, and how the instruments are shared between melody and chord.
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11, 12];

export const CHORDS = {
  I: [0, 4, 7],
  ii: [2, 5, 9],
  iii: [4, 7, 11],
  IV: [5, 9, 0],
  V: [7, 11, 2],
  vi: [9, 0, 4],
};
// Chord played under each note when the song does not name one, from Do to high Do.
export const AUTO_CHORDS = ['I', 'V', 'I', 'IV', 'I', 'IV', 'V', 'I'];
// Chord picked by the number of raised fingers, from 0 to 5.
export const FINGER_CHORDS = ['vi', 'I', 'ii', 'iii', 'IV', 'V'];

export const noteSemitone = (note) => MAJOR_SCALE[note];

// Places every chord note in the octave below Do, so the melody stays on top and the chord notes
// move only a step or two when the chord changes.
export const chordSemitones = (chord) =>
  CHORDS[chord].map((semi) => (semi === 0 ? 0 : semi - 12)).sort((a, b) => a - b);

export function splitPlayers(count, withChord) {
  if (!withChord) return { melody: count, chord: [0, 0, 0], total: count };
  const total = Math.max(4, count);
  const melody = Math.ceil(total / 2);
  const rest = total - melody;
  const chord = [0, 1, 2].map((i) => Math.floor(rest / 3) + (i < rest % 3 ? 1 : 0));
  return { melody, chord, total };
}
