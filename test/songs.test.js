import test from 'node:test';
import assert from 'node:assert/strict';
import { CHORDS, chordSemitones, noteSemitone, splitPlayers } from '../src/harmony.js';
import { SongGuide, parseNotation } from '../src/songs.js';

test('reads notes, octaves and lyrics', () => {
  const song = parseNotation("5 6 7 1' 2'\nfirst line\n#4 3 2 1");
  assert.equal(song.count, 8);
  assert.equal(song.skipped, 1);
  assert.equal(song.lines[0].text, 'first line');
  assert.deepEqual(song.lines[0].notes[3], { note: 0, octave: 1, chord: null });
  assert.deepEqual(song.lines[0].notes[4], { note: 1, octave: 1, chord: null });
});

test('moves on only when the right note is played', () => {
  const guide = new SongGuide(parseNotation('1 2'));
  assert.equal(guide.accept(4, 0), false);
  assert.equal(guide.accept(0, 0), true);
  assert.equal(guide.current.note, 1);
});

test('keeps every instrument when a chord is added', () => {
  for (let count = 4; count <= 20; count++) {
    const { melody, chord } = splitPlayers(count, true);
    assert.equal(melody + chord[0] + chord[1] + chord[2], count);
  }
});

test('a chord lasts until the next chord mark, also on the next line', () => {
  const song = parseNotation('[I]1 2 [V]2\n7 [I]1');
  const chords = song.lines.flatMap((line) => line.notes.map((step) => step.chord));
  assert.deepEqual(chords, ['I', 'I', 'V', 'V', 'I']);
});

test('chord notes never rise above the lowest melody note', () => {
  for (const chord of Object.keys(CHORDS)) assert.ok(Math.max(...chordSemitones(chord)) <= noteSemitone(0));
});
