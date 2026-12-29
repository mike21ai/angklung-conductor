// Records the player's own hand shapes, and measures how strong their flick is.
import { findSimilar, toVector } from './signs.js';
import { sensitivityFromThreshold } from './motion.js';
import { silenceConductors } from './conductor.js';
import { closePanels, isCameraOn, notify, wakeControls } from './panels.js';
import { drawSign, refreshSigns, signHint } from './signGuide.js';
import { $, NOTE_NAMES, app, conductors, save, state } from './state.js';

const FLICK_STEP = 8;
const FLICKS_NEEDED = 4;
const FRAMES_PER_SIGN = 40;
const GET_READY_MS = 2000;
const FISTS = [0, 5, 7];
const LA = 5;

const say = (text) => ($('trainingText').textContent = text);

function allowRecording(label) {
  $('record').disabled = false;
  $('record').textContent = label;
}

function showStep() {
  const { step, single } = state.training;
  const isSign = step < FLICK_STEP;
  $('trainingSign').hidden = !isSign;
  allowRecording('Record');
  $('record').focus();
  if (!isSign) {
    say(
      'Last step, the flick: press Record, then lift your hand slightly 4 times, as relaxed as when you play.',
    );
    return;
  }
  const freeChoice = state.samples[step] || (single && step === LA);
  const hint = freeChoice ? 'use any shape that no other note uses' : signHint(step).toLowerCase();
  say(`${NOTE_NAMES[step]}: ${hint}. Hold it, then press Record.`);
  drawSign($('trainingSign'), step);
}

function nextStep() {
  state.training.step++;
  if (state.training.single || state.training.step > FLICK_STEP) endTraining(true);
  else showStep();
}

export function startTraining(step = 0, single = false) {
  state.training = { step, single, frames: null, startAt: 0 };
  app.classList.add('training');
  closePanels();
  silenceConductors();
  $('trainingBar').hidden = false;
  $('deleteTraining').hidden = !Object.keys(state.samples).length;
  showStep();
}

export function endTraining(completed = false) {
  if (!state.training) return;
  state.training = null;
  app.classList.remove('training');
  $('trainingBar').hidden = true;
  silenceConductors();
  wakeControls();
  if (completed) notify('Training saved in this browser');
}

function startRecording() {
  conductors[0].flick.reset();
  state.training.frames = [];
  state.training.startAt = performance.now() + GET_READY_MS;
  $('record').disabled = true;
  say('Get ready. Recording starts in 2 seconds.');
}

function recordFlick(conductor, hand, time) {
  const { frames } = state.training;
  conductor.flick.threshold = 0.8;
  if (conductor.flick.update(hand.flickPoints, hand.size, time)) {
    frames.push(conductor.flick.lastPeak);
    conductor.pulse = 1;
  }
  say(`Lift your hand slightly, ${frames.length} of ${FLICKS_NEEDED} detected`);
  if (frames.length < FLICKS_NEEDED) return;

  const typical = frames.sort((a, b) => a - b)[1];
  const threshold = Math.min(3.2, Math.max(0.6, typical * 0.6));
  $('sensitivity').value = Math.round(sensitivityFromThreshold(threshold) * 100);
  save('sensitivity', $('sensitivity').value);
  nextStep();
}

function recordSign(features, hand) {
  const { step, frames } = state.training;
  frames.push(toVector(features, hand.y).map((v) => Number(v.toFixed(3))));
  const percent = Math.round((frames.length / FRAMES_PER_SIGN) * 100);
  say(
    `Recording ${NOTE_NAMES[step]}, ${percent}%. Tilt and move your hand a little so it works from more angles.`,
  );
  if (frames.length < FRAMES_PER_SIGN) return;

  state.training.frames = null;
  state.samples[step] = frames.filter((_, i) => i % 2 === 0);
  save('samples', state.samples);
  refreshSigns();

  const similar = findSimilar(state.samples, step, true);
  if (similar === null) return nextStep();
  const advice =
    FISTS.includes(step) && FISTS.includes(similar)
      ? 'Hold them at clearly different heights'
      : 'Use a more distinct shape';
  say(`${NOTE_NAMES[step]} is too similar to ${NOTE_NAMES[similar]}. ${advice}, then record again.`);
  allowRecording('Record again');
}

export function recordFrame(conductor, hand, features, time) {
  const { step, frames, startAt } = state.training;
  if (!frames || performance.now() < startAt) return;
  if (step === FLICK_STEP) recordFlick(conductor, hand, time);
  else recordSign(features, hand);
}

export function warnAboutSimilarSamples() {
  for (const note of Object.keys(state.samples).map(Number)) {
    const similar = findSimilar(state.samples, note);
    if (similar === null) continue;
    const name = NOTE_NAMES[note];
    notify(
      `Your ${name} recording is too similar to ${NOTE_NAMES[similar]}. Open Hand signs, click ${name} and record it again.`,
      9000,
    );
    return true;
  }
  return false;
}

function deleteSamples() {
  state.samples = {};
  save('samples', {});
  refreshSigns();
  endTraining();
  notify('Training deleted, back to the built-in shapes');
}

function chooseLaShape(shape) {
  if (shape === 'custom') {
    $('laShape').value = state.laShape;
    if (isCameraOn()) startTraining(LA, true);
    else $('status').textContent = 'Turn on the camera first to record your La';
    return;
  }
  delete state.samples[LA];
  state.laShape = shape;
  save('laShape', shape);
  save('samples', state.samples);
  refreshSigns();
}

export function initTraining() {
  $('trainButton').onclick = () => (state.training ? endTraining() : startTraining());
  $('record').onclick = startRecording;
  $('skipSign').onclick = nextStep;
  $('deleteTraining').onclick = deleteSamples;
  $('finishTraining').onclick = () => endTraining(true);
  $('laShape').onchange = (e) => chooseLaShape(e.target.value);
}
