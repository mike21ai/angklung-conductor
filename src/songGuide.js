// The song panel and the strip that shows which sign comes next.
import { EXAMPLE_SONGS, SongGuide, parseNotation } from './songs.js';
import { closePanels, wakeControls } from './panels.js';
import { drawSign } from './signGuide.js';
import { $, NOTE_NAMES, app, load, save, settings, state } from './state.js';

const ARROWS = { '-1': ' ↓', 0: '', 1: ' ↑' };
const OCTAVE_HINTS = { '-1': ', left index down', 0: '', 1: ', left index up' };
let pasted = load('notation') ?? '';

function checkNotation() {
  const song = parseNotation($('notation').value);
  const parts = [`${song.count} notes`];
  if (song.low) parts.push(`${song.low} low`);
  if (song.high) parts.push(`${song.high} high`);
  const skipped = song.skipped ? ` ${song.skipped} sharps or flats skipped, not supported yet.` : '';
  $('songInfo').textContent = song.count
    ? parts.join(', ') + '.' + skipped
    : "No notes found yet. Type numbers 1 to 7, and add ' for the octave above.";
  $('startSong').disabled = !song.count;
  return song;
}

function noteChip(step, position, current) {
  const status = position < current ? 'past' : position === current ? 'current' : '';
  return `<span class="${status}">${NOTE_NAMES[step.note]}${ARROWS[step.octave]}</span>`;
}

function drawSongGuide() {
  const { current, song } = state.songGuide;
  $('songGuide').hidden = false;
  $('nextSign').hidden = !current;
  $('skipNote').textContent = current ? 'Skip' : 'Play again';
  if (!current) {
    $('nextNote').textContent = 'Done, that was the whole song';
    $('noteRow').replaceChildren();
    $('lyric').textContent = '';
    return;
  }
  const line = song.lines[current.line];
  $('nextNote').textContent = NOTE_NAMES[current.note] + OCTAVE_HINTS[current.octave];
  $('noteRow').innerHTML = line.notes.map((step, i) => noteChip(step, i, current.position)).join('');
  $('lyric').textContent = line.text || `Line ${current.line + 1} of ${song.lines.length}`;
  drawSign($('nextSign'), current.note);
}

// Returns the chord written in the song for this note, or null when there is none.
export function advanceSong(note, octave) {
  const expected = state.songGuide?.current;
  if (!state.songGuide?.accept(note, octave)) return null;
  drawSongGuide();
  return expected.chord;
}

export function stepBack() {
  if (!state.songGuide) return;
  state.songGuide.move(-1);
  drawSongGuide();
}

function skipNote() {
  if (state.songGuide.current) state.songGuide.move(1);
  else state.songGuide.restart();
  drawSongGuide();
}

function startSong() {
  const song = checkNotation();
  if (!song.count) return;
  state.songGuide = new SongGuide(song);
  app.classList.add('guiding');
  closePanels();
  if ((song.low || song.high) && !settings.octaveOn) {
    $('octave').value = 'on';
    $('octave').dispatchEvent(new Event('change'));
  }
  drawSongGuide();
  wakeControls();
}

export function stopSong() {
  state.songGuide = null;
  app.classList.remove('guiding');
  closePanels();
  $('songGuide').hidden = true;
}

export function initSongGuide() {
  const names = Object.keys(EXAMPLE_SONGS);
  $('exampleSelect').innerHTML =
    names.map((name) => `<option>${name}</option>`).join('') + '<option value="">My pasted notes</option>';
  $('exampleSelect').value = pasted ? '' : names[0];
  $('notation').value = pasted || EXAMPLE_SONGS[names[0]];

  $('exampleSelect').onchange = (e) => {
    $('notation').value = EXAMPLE_SONGS[e.target.value] ?? pasted;
    checkNotation();
  };
  $('notation').oninput = (e) => {
    pasted = e.target.value;
    save('notation', pasted);
    $('exampleSelect').value = '';
    checkNotation();
  };
  $('startSong').onclick = startSong;
  $('stopSong').onclick = stopSong;
  $('previousNote').onclick = stepBack;
  $('skipNote').onclick = skipNote;
  checkNotation();
}
