// Records the player's own hand shapes, and measures how strong their flick is.
import { findSimilar, toVector } from './signs.js';
import { sensitivityFromThreshold } from './motion.js';
import { silenceConductors } from './conductor.js';
import { closePanels, isCameraOn, notify, wakeControls } from './panels.js';
import { drawSign, refreshSigns, signHint } from './signGuide.js';
import { $, NOTE_NAMES, app, conductors, save, settings, state } from './state.js';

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

const hasTraining = () => Object.keys(state.samples).length > 0;

function showNotePicker() {
  const { step } = state.training;
  [...$('notePicker').children].forEach((button, i) => {
    button.hidden = i < FLICK_STEP && i >= settings.signCount;
    button.ariaPressed = i === step;
    button.classList.toggle('recorded', Boolean(state.samples[i]));
  });
}

function showStep() {
  const { step, inOrder } = state.training;
  const isSign = step !== null && step < FLICK_STEP;
  showNotePicker();
  $('trainingSign').hidden = !isSign;
  $('record').hidden = step === null;
  $('skipSign').hidden = !inOrder;
  $('deleteSign').hidden = !isSign || !state.samples[step];
  $('deleteSign').textContent = `Delete ${NOTE_NAMES[step]}`;
  $('deleteTraining').hidden = step !== null || !hasTraining();
  if (step === null) {
    say('Pick the note you want to record. The other notes stay as they are.');
    return;
  }
  allowRecording(state.samples[step] ? 'Record again' : 'Record');
  $('record').focus();
  if (!isSign) {
    say('Flick: press Record, then lift your hand slightly 4 times, as relaxed as when you play.');
    return;
  }
  const freeChoice = state.samples[step] || (!inOrder && step === LA);
  const hint = freeChoice ? 'use any shape that no other note uses' : signHint(step).toLowerCase();
  say(`${NOTE_NAMES[step]}: ${hint}. Hold it, then press Record.`);
  drawSign($('trainingSign'), step);
}

function selectStep(step) {
  Object.assign(state.training, { step, frames: null });
  showStep();
}

function pickStep(step) {
  state.training.inOrder = false;
  selectStep(step);
}

function nextStep() {
  const { step } = state.training;
  if (step === FLICK_STEP) endTraining(true);
  else selectStep(step + 1 < settings.signCount ? step + 1 : FLICK_STEP);
}

function finishStep() {
  const { step, inOrder } = state.training;
  if (inOrder) return nextStep();
  const name = NOTE_NAMES[step] ?? 'Flick';
  selectStep(step);
  say(`${name} saved. Pick another note, or press Done.`);
}

// The first training goes through all notes in order. After that, only the picked note is recorded.
export function startTraining(note = null) {
  const inOrder = note === null && !hasTraining();
  state.training = { step: inOrder ? 0 : note, inOrder, frames: null, startAt: 0 };
  app.classList.add('training');
  closePanels();
  silenceConductors();
  $('trainingBar').hidden = false;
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
  finishStep();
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
  showNotePicker();

  const similar = findSimilar(state.samples, step, true, settings.signCount);
  if (similar === null) return finishStep();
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
  const { signCount } = settings;
  const recorded = Object.keys(state.samples).map(Number);
  for (const note of recorded.filter((n) => n < signCount)) {
    const similar = findSimilar(state.samples, note, false, signCount);
    if (similar === null) continue;
    const name = NOTE_NAMES[note];
    notify(
      `Your ${name} recording is too similar to ${NOTE_NAMES[similar]}. Click Train signs, pick ${name} and record it again.`,
      9000,
    );
    return true;
  }
  return false;
}

function deleteSign() {
  const { step } = state.training;
  delete state.samples[step];
  save('samples', state.samples);
  refreshSigns();
  selectStep(step);
  say(`${NOTE_NAMES[step]} deleted, back to the built-in shape.`);
}

function deleteAllSigns() {
  state.samples = {};
  save('samples', {});
  refreshSigns();
  endTraining();
  notify('All recordings deleted, back to the built-in shapes');
}

function chooseLaShape(shape) {
  if (shape === 'custom') {
    $('laShape').value = state.laShape;
    if (isCameraOn()) startTraining(LA);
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
  $('notePicker').innerHTML = [...NOTE_NAMES, 'Flick'].map((name) => `<button>${name}</button>`).join('');
  [...$('notePicker').children].forEach((button, step) => (button.onclick = () => pickStep(step)));
  $('trainButton').onclick = () => (state.training ? endTraining() : startTraining());
  $('record').onclick = startRecording;
  $('skipSign').onclick = nextStep;
  $('deleteSign').onclick = deleteSign;
  $('deleteTraining').onclick = deleteAllSigns;
  $('finishTraining').onclick = () => endTraining();
  $('laShape').onchange = (e) => chooseLaShape(e.target.value);
}
