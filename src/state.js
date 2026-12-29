// Shared state, saved settings and the page helpers used by the other modules.
import { Ensemble } from './audio.js';
import { zonesFrom } from './signs.js';
import {
  FlickDetector,
  NoteStabilizer,
  OctaveControl,
  RESPONSES,
  RestDetector,
  ShapeWatcher,
  restLineFor,
  thresholdFromSensitivity,
} from './motion.js';

export const NOTE_NAMES = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si', "Do'"];
export const MAX_PLAYERS = 20;

export const $ = (id) => document.getElementById(id);
export const app = document.querySelector('.app');
export const video = $('video');
export const audio = new Ensemble();
export const assetUrl = (path) => new URL('../' + path, import.meta.url).href;

export function save(key, value) {
  try {
    localStorage.setItem('angklung-' + key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    // Private windows may block storage. The app still works without it.
  }
}

export function load(key) {
  try {
    return localStorage.getItem('angklung-' + key);
  } catch {
    return null;
  }
}

const samples = JSON.parse(load('samples') ?? '{}');

export const state = {
  count: 8,
  samples,
  laShape: samples[5] ? 'custom' : (load('laShape') ?? 'fist'),
  zones: zonesFrom(samples),
  restLine: restLineFor(samples),
  tracker: null,
  stream: null,
  visibleHands: [],
  training: null,
  songGuide: null,
  guideShownAt: 0,
};

const createConductor = (index) => ({
  index,
  note: null,
  octave: 0,
  harmony: false,
  fingerChord: null,
  openness: null,
  scores: null,
  sound: null,
  pulse: 0,
  stabilizer: new NoteStabilizer(70, 200, 700),
  chordStabilizer: new NoteStabilizer(110, 160),
  shapeWatcher: new ShapeWatcher(),
  flick: new FlickDetector(),
  octaveControl: new OctaveControl(),
  restDetector: new RestDetector(),
});
export const conductors = [createConductor(0), createConductor(1)];
export const keyInput = { notes: [], harmony: false, octave: 0 };

const selected = (name) => document.querySelector(`input[name=${name}]:checked`).value;
export const settings = {
  get people() {
    return Number(selected('people'));
  },
  get leftMode() {
    return selected('leftMode');
  },
  get leftHanded() {
    return $('mainHand').value === 'left';
  },
  get octaveOn() {
    return $('octave').value === 'on';
  },
  // The left index already gives a high Do, so its own sign is only used when octave control is off.
  get signCount() {
    return this.octaveOn ? 7 : 8;
  },
  get looseness() {
    return $('looseness').value / 100;
  },
  get response() {
    return RESPONSES[$('response').value];
  },
  get flickThreshold() {
    return thresholdFromSensitivity($('sensitivity').value / 100);
  },
};

export function restoreSettings() {
  for (const id of ['sensitivity', 'looseness', 'octave', 'noteLength', 'response']) {
    const value = load(id);
    if (value !== null) $(id).value = value;
    $(id).addEventListener('input', (e) => save(id, e.target.value));
  }
  audio.noteLength = Number($('noteLength').value);
}
