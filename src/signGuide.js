// The list of hand signs, and the drawing of a single sign.
import { zonesFrom } from './signs.js';
import { restLineFor } from './motion.js';
import { fitCanvas } from './canvas.js';
import { $, NOTE_NAMES, assetUrl, settings, state } from './state.js';

const LA = 5;
const LA_HINTS = { fist: 'Fist, shoulder height', hanging: 'Hanging hand', custom: 'Your own shape' };
const HINTS = [
  'Fist, low',
  'Open hand, palm forward',
  'Flat hand, palm down',
  'Index finger down',
  'Hand on edge, thumb up',
  null,
  'Index and thumb (L)',
  'Fist, high',
];
const DRAWING_FILES = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si', 'do_high'];
const drawings = {};
let rows = [];

export const signHint = (note) => (note === LA ? LA_HINTS[state.laShape] : HINTS[note]);

function drawingFor(note) {
  if (note === LA && state.laShape === 'fist') return drawings.do;
  return drawings[DRAWING_FILES[note]];
}

export function drawSign(canvas, note) {
  const { g, w, h } = fitCanvas(canvas);
  const drawing = drawingFor(note);
  if (!w || !drawing?.complete || !drawing.naturalWidth) return;
  const size = Math.min(w, h) - 4;
  if (settings.leftHanded) {
    g.translate(w, 0);
    g.scale(-1, 1);
  }
  g.drawImage(drawing, (w - size) / 2, (h - size) / 2, size, size);
}

export function drawSignGuide() {
  rows.forEach((row, note) => drawSign(row.querySelector('canvas'), note));
}

export function refreshSigns() {
  if (state.samples[LA]) state.laShape = 'custom';
  else if (state.laShape === 'custom') state.laShape = 'fist';
  state.zones = zonesFrom(state.samples);
  state.restLine = restLineFor(state.samples);

  $('laShape').value = state.laShape;
  rows.forEach((row, note) => {
    row.hidden = note >= settings.signCount;
    const own = state.samples[note] && note !== LA;
    row.querySelector('span').textContent = signHint(note) + (own ? ' (yours)' : '');
  });
  drawSignGuide();
}

export function markSigns(activeNotes, scores) {
  rows.forEach((row, note) => {
    row.classList.toggle('active', activeNotes.includes(note));
    row.style.setProperty('--score', scores ? Math.min(1, scores[note] ?? 0).toFixed(2) : 0);
  });
}

export function initSignGuide(onSelect) {
  $('signGuide').innerHTML = NOTE_NAMES.map(
    (name) =>
      `<button title="${name}"><canvas></canvas><p><strong>${name}</strong><span></span></p></button>`,
  )
    .reverse()
    .join('');
  rows = [...$('signGuide').children].reverse();
  rows.forEach((row, note) => (row.onclick = () => onSelect(note)));

  for (const file of DRAWING_FILES) {
    drawings[file] = new Image();
    drawings[file].onload = drawSignGuide;
    drawings[file].src = assetUrl(`assets/signs/${file}.svg`);
  }
  new ResizeObserver(drawSignGuide).observe($('signGuide'));
  $('mainHand').onchange = drawSignGuide;
  refreshSigns();
}
