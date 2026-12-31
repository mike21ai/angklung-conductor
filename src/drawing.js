// Draws the camera overlay (hands and guide lines) and the row of angklung.
import { fitCanvas } from './canvas.js';
import { chordSemitones, noteSemitone } from './harmony.js';
import { isAnyPanelOpen, isCameraOn } from './panels.js';
import { $, audio, conductors, settings, state, video } from './state.js';

const COLORS = {
  melody: '#e6c678',
  harmony: '#ff8fb0',
  octave: '#9fd8ff',
  guide: '#faf5dfaa',
  dark: '#0d3a2d',
};
const BONES = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [5, 9, 10, 11, 12],
  [9, 13, 14, 15, 16],
  [13, 17, 18, 19, 20],
  [0, 17],
];
const SHAKES_PER_SECOND = 8.5;
const GUIDE_VISIBLE_MS = 10000;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let guideOpacity = 1;

function strokeLine(g, points, color, width) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

function label(g, text, x, y, { color = COLORS.guide, below = false, align = 'left' } = {}) {
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = below ? 'top' : 'bottom';
  g.fillText(text, x, y + (below ? 7 : -6));
}

// The video covers the whole stage, so part of it may fall outside the view.
function videoToStage(w, h) {
  const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  return { height, toX: (x) => (w - width) / 2 + x * width, toY: (y) => (h - height) / 2 + y * height };
}

function drawFistLines(g, right, toY) {
  const left = right - 180;
  const { top, middle, bottom } = state.zones;
  const laIsFist = state.laShape === 'fist';
  const hasHighDo = settings.signCount === 8;
  const line = (y, above) => {
    strokeLine(
      g,
      [
        [left, y],
        [right, y],
      ],
      COLORS.guide,
      3,
    );
    label(g, above, left, y);
  };
  if (!laIsFist && !hasHighDo) return;

  const lowest = toY(laIsFist ? bottom : middle);
  if (hasHighDo) line(toY(laIsFist ? top : middle), "Fist above: Do'");
  if (laIsFist) line(lowest, hasHighDo ? 'Fist between: La' : 'Fist above: La');
  label(g, 'Fist below: Do', left, lowest, { below: true });
}

function drawHarmonyLine(g, left, right, y, isOn) {
  const color = isOn ? COLORS.harmony : COLORS.guide;
  strokeLine(
    g,
    [
      [left, y],
      [right, y],
    ],
    color,
    3,
  );
  label(g, isOn ? 'Harmony on' : 'Raise your hand above this line for harmony', left, y, { color });
  if (settings.octaveOn) {
    label(g, 'Point up: high octave. Point down: low octave.', left, y, {
      color: COLORS.octave,
      below: true,
    });
  }
}

function drawGuides(g, w, h, { toX, toY }) {
  const { people, leftHanded } = settings;
  const recent = performance.now() - state.guideShownAt < GUIDE_VISIBLE_MS;
  const target = recent || state.training || isAnyPanelOpen() ? 1 : 0;
  guideOpacity += (target - guideOpacity) * 0.08;
  g.globalAlpha = guideOpacity;
  g.font = '600 15px Figtree, sans-serif';

  for (let person = 0; person < people; person++) {
    const left = Math.max(0, toX(person / people));
    const right = Math.min(w, toX((person + 1) / people));
    const center = toX((person + 0.5) / people);
    const [harmonySide, melodySide] = leftHanded
      ? [
          [center, right],
          [left, center],
        ]
      : [
          [left, center],
          [center, right],
        ];
    if (person > 0)
      strokeLine(
        g,
        [
          [left, 0],
          [left, h],
        ],
        COLORS.guide,
        2,
      );
    g.setLineDash([2, 9]);
    strokeLine(
      g,
      [
        [center, h * 0.42],
        [center, h],
      ],
      COLORS.guide,
      2,
    );
    g.setLineDash([]);
    drawHarmonyLine(g, harmonySide[0] + 12, harmonySide[1] - 12, toY(0.5), conductors[person].harmony);
    drawFistLines(g, melodySide[1] - 12, toY);
  }

  const restY = toY(state.restLine + 0.04);
  g.setLineDash([3, 9]);
  strokeLine(
    g,
    [
      [12, restY],
      [w - 12, restY],
    ],
    COLORS.guide,
    3,
  );
  g.setLineDash([]);
  label(g, 'Below this line your hand can rest without playing', w - 16, Math.min(h - 26, restY), {
    below: true,
    align: 'right',
  });
}

function drawVisibleHand(g, hand, { height, toX, toY }) {
  const points = hand.landmarks.map((p) => [toX(1 - p.x), toY(p.y)]);
  const width = Math.max(2.5, hand.size * height * 0.022);
  g.globalAlpha = 0.85;
  for (const [color, lineWidth] of [
    [COLORS.dark, width + 2.5],
    [COLORS[hand.role] ?? COLORS.guide, width],
  ]) {
    for (const bone of BONES)
      strokeLine(
        g,
        bone.map((i) => points[i]),
        color,
        lineWidth,
      );
  }
  g.globalAlpha = 1;
  if (!hand.direction) return;
  const x = toX(hand.x);
  const y = toY(hand.y) - hand.direction * hand.size * height * 1.35;
  const tail = y + 13 * hand.direction;
  strokeLine(
    g,
    [
      [x - 13, tail],
      [x, y],
      [x + 13, tail],
    ],
    COLORS.octave,
    5,
  );
}

function drawStrikeRing(g, hand, conductor, { height, toX, toY }) {
  g.globalAlpha = conductor.pulse;
  g.strokeStyle = COLORS.melody;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(toX(hand.x), toY(hand.y), hand.size * height * (1.15 - conductor.pulse * 0.4), 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
}

export function drawStage() {
  const { g, w, h } = fitCanvas($('overlay'));
  if (!state.stream || !video.videoWidth) return;
  const view = videoToStage(w, h);
  drawGuides(g, w, h, view);
  state.visibleHands.forEach((hand) => drawVisibleHand(g, hand, view));

  const melodyHands = state.visibleHands.filter((hand) => hand.role === 'melody');
  for (const conductor of conductors) {
    conductor.pulse *= 0.88;
    const hand = melodyHands[conductor.index];
    if (hand && conductor.pulse > 0.02) drawStrikeRing(g, hand, conductor, view);
  }
}

function drawTube(g, x, height, width, size, angle, fill, outline) {
  g.save();
  g.translate(x, -size * 0.09);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(-width / 2, 0);
  g.lineTo(-width / 2, -height * 0.55);
  g.quadraticCurveTo(-width / 2, -height * 0.62, -width * 0.1, -height * 0.66);
  g.lineTo(-width * 0.1, -height);
  g.lineTo(width / 2, -height);
  g.lineTo(width / 2, 0);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = outline;
  g.lineWidth = size * 0.012;
  g.stroke();
  g.fillStyle = outline;
  g.fillRect(-width / 2, -height * 0.2, width, size * 0.014);
  g.restore();
}

function drawAngklung(g, x, y, size, angle, isLit) {
  const [frame, fill, outline] = isLit
    ? ['#c4923e', '#f4dc97', '#a87428']
    : ['#7d5722', '#d3ae5c', '#7d5722'];
  const width = size * 0.42;
  g.save();
  g.translate(x, y);
  g.rotate(angle * 0.35);

  const bars = [
    [
      [-0.5, 0],
      [-0.5, 1],
    ],
    [
      [0.12, 0],
      [0.12, 0.86],
    ],
    [
      [0.5, 0],
      [0.5, 0.68],
    ],
    [
      [-0.56, 0.93],
      [0.18, 0.8],
    ],
    [
      [0.06, 0.62],
      [0.56, 0.62],
    ],
  ];
  for (const bar of bars)
    strokeLine(
      g,
      bar.map(([bx, by]) => [bx * width, -by * size]),
      frame,
      size * 0.022,
    );
  drawTube(g, -width * 0.2, size * 0.76, width * 0.27, size, angle, fill, outline);
  drawTube(g, width * 0.31, size * 0.5, width * 0.21, size, -angle * 1.2, fill, outline);

  g.beginPath();
  g.roundRect(-width * 0.6, -size * 0.09, width * 1.2, size * 0.09, size * 0.045);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = outline;
  g.lineWidth = size * 0.012;
  g.stroke();
  g.fillStyle = '#d8343f';
  g.fillRect(-width * 0.54, -size * 0.99, width * 0.09, size * 0.09);
  g.fillStyle = '#faf5df';
  g.fillRect(-width * 0.54, -size * 0.94, width * 0.09, size * 0.035);
  g.restore();
}

// High Do has its own column only when it has its own sign.
function rackColumn({ note, octave }) {
  const isHighDo = note === 7 || (note === 0 && octave === 1);
  if (isHighDo) return settings.signCount === 8 ? 7 : 0;
  return note;
}

// How many instruments sound in each column, for the melody and for the chord.
function countPlaying() {
  const melody = Array(8).fill(0);
  const chord = Array(8).fill(0);
  const columnOf = (semi) => [0, 1, 2, 3, 4, 5, 6].find((note) => noteSemitone(note) === (semi + 12) % 12);
  for (const { sound, soundedAt } of conductors) {
    if (!sound || sound.note === null) continue;
    const hasEnded = audio.noteLength && performance.now() - soundedAt > audio.noteLength * 1000 + 250;
    if (hasEnded) continue;
    const played = rackColumn(sound);
    melody[played] = Math.max(melody[played], sound.players.melody);
    if (!sound.chord) continue;
    chordSemitones(sound.chord).forEach((semi, i) => {
      const column = columnOf(semi);
      chord[column] = Math.max(chord[column], sound.players.chord[i]);
    });
  }
  return { melody, chord };
}

export function drawRack(time) {
  const { g, w, h } = fitCanvas($('rack'));
  if (h < 60) return;
  const onlyPlaying = isCameraOn();
  const baseHeight = onlyPlaying ? 14 : 34;
  const columns = settings.signCount;
  const columnWidth = w / columns;
  if (!onlyPlaying) {
    g.fillStyle = COLORS.dark;
    g.fillRect(0, h - baseHeight, w, baseHeight);
  }

  const { melody, chord } = countPlaying();
  for (let column = 0; column < columns; column++) {
    const players = Math.max(melody[column], chord[column]);
    if (onlyPlaying && !players) continue;
    const x = columnWidth * (column + 0.5);
    const size = Math.min(h - baseHeight - 14, columnWidth * 1.5) * (1 - column * 0.048);
    const spacing = Math.min(9, (columnWidth * 0.52) / Math.max(1, players - 1));
    const swing = players && !reducedMotion ? (melody[column] ? 0.075 : 0.05) : 0;

    for (let i = Math.max(1, players) - 1; i >= 0; i--) {
      const side = i % 2 ? 1 : -1;
      const offset = side * Math.ceil(i / 2) * spacing;
      const angle = Math.sin((time / 1000) * 2 * Math.PI * SHAKES_PER_SECOND + i * 1.9) * swing;
      g.globalAlpha = i ? 0.62 : 1;
      drawAngklung(
        g,
        x + offset,
        h - baseHeight - Math.min(12, i * 1.4),
        size * (i ? 0.95 : 1),
        angle,
        players > 0,
      );
    }
    g.globalAlpha = 1;
    if (players) {
      g.fillStyle = melody[column] ? COLORS.melody : COLORS.harmony;
      g.fillRect(x - columnWidth * 0.32, h - baseHeight + 2, columnWidth * 0.64, 4);
    }
  }
}
