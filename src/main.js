// Starts the app and runs the loop: read the hands, draw, show the current note.
import { chordName } from './conductor.js';
import { initControls, playBriefly } from './controls.js';
import { drawRack, drawStage } from './drawing.js';
import { initPanels, isCameraOn, notify } from './panels.js';
import { initSignGuide, markSigns } from './signGuide.js';
import { initSongGuide } from './songGuide.js';
import { $, NOTE_NAMES, conductors, restoreSettings, state, video } from './state.js';
import { processFrame } from './tracker.js';
import { initTraining, startTraining } from './training.js';

const OCTAVE_NAMES = { '-1': 'Low ', 0: '', 1: 'High ' };
let lastVideoTime = -1;

function describeSound({ chord, players }) {
  const instruments = `${players.total} angklung`;
  return chord ? `${chordName(chord)}, ${instruments}` : instruments;
}

function showCurrentNote() {
  const sounds = conductors
    .map((conductor) => conductor.sound)
    .filter((sound) => sound && sound.note !== null);
  $('noteName').textContent = sounds
    .map(({ note, octave }) => OCTAVE_NAMES[octave] + NOTE_NAMES[note])
    .join(' + ');
  $('details').textContent = sounds.map(describeSound).join(' and ');
  markSigns(
    sounds.map((sound) => sound.note),
    conductors[0].scores,
  );
}

function readNewFrame() {
  const isReady = state.stream && state.tracker && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
  if (!isReady || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  try {
    processFrame();
  } catch (error) {
    notify(`The tracker stopped: ${error.message}`, 8000);
  }
}

function loop(time) {
  requestAnimationFrame(loop);
  readNewFrame();
  drawStage();
  drawRack(time);
  showCurrentNote();
}

restoreSettings();
initPanels();
initControls();
initTraining();
initSignGuide((note) => (isCameraOn() ? startTraining(note, true) : playBriefly(note)));
initSongGuide();
requestAnimationFrame(loop);
