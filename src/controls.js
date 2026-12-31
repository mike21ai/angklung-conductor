// Buttons, sliders, touch pads and the computer keyboard.
import {
  prepareAudio,
  setCount,
  setNoteLength,
  silenceConductors,
  updateAllSounds,
  updateSound,
} from './conductor.js';
import { isCameraOn, notify, toggleFullscreen, togglePanel } from './panels.js';
import { refreshSigns } from './signGuide.js';
import { stepBack } from './songGuide.js';
import { turnOffCamera, turnOnCamera } from './tracker.js';
import { $, NOTE_NAMES, audio, conductors, keyInput, save, settings, state } from './state.js';

const OCTAVE_ROWS = [
  { name: 'High', octave: 1, keys: 'QWERTYU' },
  { name: 'Normal', octave: 0, keys: 'ASDFGHJ' },
  { name: 'Low', octave: -1, keys: 'ZXCVBNM' },
];
const CAMERA_SHORTCUTS = {
  f: toggleFullscreen,
  g: () => togglePanel('signs'),
  l: () => togglePanel('songs'),
  s: () => togglePanel('settings'),
  o: () => setOctaveControl(!settings.octaveOn),
  backspace: stepBack,
};

const updateFirstConductor = (restrike) => updateSound(conductors[0], restrike);
const sameKey = (a) => (b) => a.note === b.note && a.octave === b.octave;

async function pressNote(key) {
  await prepareAudio();
  if (keyInput.notes.some(sameKey(key))) return;
  keyInput.notes.push(key);
  updateFirstConductor(true);
}

function releaseNote(key) {
  keyInput.notes = keyInput.notes.filter((other) => !sameKey(key)(other));
  updateFirstConductor();
}

function setKeyHarmony(isOn) {
  keyInput.harmony = isOn;
  $('harmonyKey').ariaPressed = isOn;
  updateFirstConductor();
}

function setKeyOctave(octave) {
  keyInput.octave = octave;
  updateFirstConductor();
}

export async function playBriefly(note) {
  const key = { note, octave: 0 };
  await pressNote(key);
  setTimeout(() => releaseNote(key), 700);
}

// Pointing and picking chords both use the left fingers, so only one of them can be on.
function setOctaveControl(isOn) {
  $('octave').value = isOn ? 'on' : 'off';
  save('octave', $('octave').value);
  state.guideShownAt = performance.now();
  conductors.forEach((conductor) => conductor.octaveControl.reset());
  refreshSigns();
  refreshRackButtons();
  if (isOn) document.querySelector('input[name=leftMode][value=raise]').checked = true;
  notify(
    isOn
      ? 'Left index up: high octave. Down: low octave. Anything else: normal.'
      : 'Octave control off. A high fist now plays high Do.',
  );
}

function noteForKey({ code }) {
  const digit = /^(?:Digit|Numpad)([1-8])$/.exec(code);
  if (digit) return { note: Number(digit[1]) - 1, octave: 0 };
  if (isCameraOn() || !code.startsWith('Key')) return null;
  for (const { octave, keys } of OCTAVE_ROWS) {
    const note = keys.indexOf(code.at(-1));
    if (note >= 0) return { note, octave };
  }
  return null;
}

function handleKeyDown(e) {
  const isTyping = /^(SELECT|INPUT|TEXTAREA)$/.test(e.target.tagName);
  if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;
  if (isCameraOn() && !e.repeat) CAMERA_SHORTCUTS[e.key.toLowerCase()]?.();

  const key = noteForKey(e);
  if (key) {
    if (!e.repeat) pressNote(key);
    return;
  }
  const actions = {
    ' ': () => setKeyHarmony(true),
    ArrowLeft: () => setKeyOctave(-1),
    ArrowRight: () => setKeyOctave(1),
    ArrowUp: () => changeCount(state.count + 1),
    ArrowDown: () => changeCount(state.count - 1),
  };
  if (!actions[e.key] || (e.key === ' ' && e.target.tagName === 'BUTTON')) return;
  e.preventDefault();
  actions[e.key]();
}

function handleKeyUp(e) {
  const key = noteForKey(e);
  if (key) releaseNote(key);
  if (e.key === ' ' && e.target.tagName !== 'BUTTON') setKeyHarmony(false);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') setKeyOctave(0);
}

function releaseAllKeys() {
  keyInput.notes = [];
  keyInput.octave = 0;
  setKeyHarmony(false);
}

function changeCount(value) {
  setCount(value);
  updateAllSounds();
}

function bindPad(button) {
  const key = { note: Number(button.dataset.note), octave: Number(button.dataset.octave) };
  let isDown = false;
  const release = () => {
    if (!isDown) return;
    isDown = false;
    button.classList.remove('pressed');
    releaseNote(key);
  };
  button.onpointerdown = async (e) => {
    button.setPointerCapture(e.pointerId);
    isDown = true;
    button.classList.add('pressed');
    await pressNote(key);
    if (!isDown) releaseNote(key);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = release;
  button.oncontextmenu = (e) => e.preventDefault();
}

function refreshRackButtons() {
  $('rackButtons').lastElementChild.hidden = settings.signCount < 8;
}

function createPads() {
  const pad = (note, octave, hint, style = '') =>
    `<button data-note="${note}" data-octave="${octave}" class="${style}">${NOTE_NAMES[note]} <i>${hint}</i></button>`;
  const row = ({ name, octave, keys }) =>
    `<span>${name}</span>` +
    [...keys].map((key, note) => pad(note, octave, key, name.toLowerCase())).join('');
  $('pads').innerHTML = OCTAVE_ROWS.map(row).join('');
  $('rackButtons').innerHTML = NOTE_NAMES.map((_, note) => pad(note, 0, note + 1)).join('');
  document.querySelectorAll('#pads button, #rackButtons button').forEach(bindPad);
  refreshRackButtons();
}

async function startWithoutCamera() {
  document.querySelector('.stage').classList.add('keyboard-mode');
  $('startScreen').hidden = true;
  $('back').hidden = false;
  $('status').textContent = 'Playing by touch or keyboard';
  await prepareAudio();
}

function backToStart() {
  $('startScreen').hidden = false;
  $('back').hidden = true;
  $('status').textContent = 'Camera is off';
}

export function initControls() {
  createPads();
  $('cameraOn').onclick = turnOnCamera;
  $('cameraOff').onclick = turnOffCamera;
  $('noCamera').onclick = startWithoutCamera;
  $('back').onclick = backToStart;
  $('count').oninput = (e) => changeCount(e.target.value);
  $('volume').oninput = (e) => audio.setVolume(e.target.value / 100);
  $('noteLength').onchange = (e) => setNoteLength(Number(e.target.value));
  $('octave').onchange = (e) => setOctaveControl(e.target.value === 'on');
  $('harmonyKey').onclick = async () => {
    await prepareAudio();
    setKeyHarmony(!keyInput.harmony);
  };
  $('keySelect').onchange = (e) => {
    audio.keyOffset = Number(e.target.value);
    updateAllSounds();
  };
  for (const option of document.querySelectorAll('input[name=people]')) {
    option.onchange = () => state.tracker?.setOptions({ numHands: settings.people * 2 });
  }
  for (const option of document.querySelectorAll('input[name=leftMode]')) {
    option.onchange = () => settings.leftMode === 'fingers' && settings.octaveOn && setOctaveControl(false);
  }

  addEventListener('keydown', handleKeyDown);
  addEventListener('keyup', handleKeyUp);
  addEventListener('blur', releaseAllKeys);
  document.addEventListener('visibilitychange', () => document.hidden && silenceConductors());
}
