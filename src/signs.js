// Turns MediaPipe's 21 hand landmarks into a hand sign, using rules plus the player's own samples.
// The shapes follow the Kodály signs as used at Saung Angklung Udjo in Bandung, Indonesia.
import { POSES, makeHand } from './pose.js';

const KNUCKLES = [5, 9, 13, 17];
const FINGERTIPS = [8, 12, 16, 20];
const NO_NOTE_BELOW = 0.42;
const HEIGHT_INDEX = 21;
const HEIGHT_WEIGHT = 1.6;
const DEFAULT_ZONES = { top: 0.3, middle: 0.45, bottom: 0.6 };

const [DO, RE, MI, FA, SOL, LA, TI, HIGH_DO] = [0, 1, 2, 3, 4, 5, 6, 7];

const subtract = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];
const length = (v) => Math.hypot(...v);
const distance = (a, b) => length(subtract(a, b));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((c) => c / (length(v) || 1));
const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const ramp = (v, from, to) => clamp((v - from) / (to - from));
const averageDirection = (vectors) => unit([0, 1, 2].map((axis) => mean(vectors.map((v) => v[axis]))));

function fingerStraightness(hand, knuckle) {
  const joints = [0, 1, 2, 3].map((i) => hand[knuckle + i]);
  const alongFinger =
    distance(joints[0], joints[1]) + distance(joints[1], joints[2]) + distance(joints[2], joints[3]);
  return ramp(distance(joints[0], joints[3]) / (alongFinger || 1), 0.62, 0.94);
}

// Coordinates are in metres: x to the right of the image, y down, z away from the camera.
export function extractFeatures(worldLandmarks, isLeftHand = false) {
  const hand = isLeftHand ? worldLandmarks.map((p) => ({ ...p, x: -p.x })) : worldLandmarks;
  const wrist = hand[0];
  const palmSize = distance(hand[9], wrist) || 1;
  const palmDirection = unit(subtract(hand[9], wrist));
  const fingerDirections = KNUCKLES.map((k) => unit(subtract(hand[k + 3], hand[k])));
  const straightness = KNUCKLES.map((k) => fingerStraightness(hand, k));
  // A straight finger that is folded at the knuckle, as when pointing, counts as closed.
  const openness = straightness.map((s, i) => s * ramp(dot(fingerDirections[i], palmDirection), 0.3, 0.75));
  const [indexTip, ...otherTips] = FINGERTIPS.map((i) => hand[i].y);

  return {
    straightness,
    openness,
    palmDirection,
    direction: averageDirection(fingerDirections),
    indexDirection: fingerDirections[0],
    compactness: dot(fingerDirections[0], averageDirection(fingerDirections.slice(1))),
    reach: mean(FINGERTIPS.map((i) => distance(hand[i], wrist))) / palmSize,
    thumb: ramp(distance(hand[4], hand[5]) / palmSize, 0.35, 0.85),
    thumbDirection: unit(subtract(hand[4], hand[2])),
    palmNormal: unit(cross(subtract(hand[5], wrist), subtract(hand[17], wrist))),
    // These two use only the vertical axis, which is far more accurate than depth.
    indexDrop: (indexTip - Math.max(...otherTips)) / palmSize,
    droop: (mean(FINGERTIPS.map((i) => hand[i].y)) - mean(KNUCKLES.map((i) => hand[i].y))) / palmSize,
  };
}

// Do, La and high Do can all be fists, so height decides between them. The borders shift a
// little in favour of the note that is already sounding.
function fistScores(height, zones, prevNote, laShape, hasHighDo) {
  const margin = 0.035;
  if (laShape === 'fist') {
    const top = zones.top + (prevNote === HIGH_DO ? margin : -margin);
    const bottom = zones.bottom + (prevNote === DO ? -margin : margin);
    const isHigh = hasHighDo && height < top;
    return { low: height > bottom, middle: height <= bottom && !isHigh, high: isHigh };
  }
  if (!hasHighDo) return { low: true, middle: false, high: false };
  const border = zones.middle + ({ [HIGH_DO]: margin, [DO]: -margin }[prevNote] ?? 0);
  return { low: height > border, middle: false, high: height <= border };
}

function ruleScores(f, height, zones, prevNote, laShape, signCount) {
  const down = (v) => v[1];
  const otherFingers = Math.max(...f.openness.slice(1));
  const flat = mean(f.straightness) * ramp(f.compactness, 0.2, 0.7);
  const raised = ramp(-down(f.direction), 0.4, 0.68);
  const closed = 1 - Math.max(...f.openness);

  const indexDown = ramp(f.indexDrop, 0.1, 0.32) * ramp(down(f.indexDirection), 0.3, 0.6);
  const thumbDown =
    closed * f.thumb * ramp(down(f.thumbDirection), 0.5, 0.8) * (1 - ramp(down(f.palmDirection), 0, 0.4));
  const notFa = 1 - indexDown;

  // An open hand may droop further as Mi when La is not a hanging hand.
  const hangingLa = laShape === 'hanging';
  const drooping = hangingLa ? ramp(down(f.direction), 0.6, 0.85) : ramp(down(f.direction), 0.8, 1.05);
  const horizontal = flat * (1 - raised) * (1 - drooping) * notFa;
  const palmSideways = ramp(Math.abs(f.palmNormal[0]), 0.55, 0.8) * (1 - ramp(down(f.direction), 0.35, 0.6));
  const palmDown = Math.max(
    ramp(Math.abs(f.palmNormal[1]), 0.42, 0.7),
    ramp(down(f.direction), 0.3, 0.5) * (1 - palmSideways),
  );

  const hanging = hangingLa
    ? ramp(f.droop, 0.5, 0.75) *
      ramp(Math.max(down(f.palmDirection), down(f.direction)), 0.5, 0.75) *
      ramp(f.reach, 1.12, 1.35) *
      notFa
    : 0;
  const fist = closed * (1 - 0.6 * flat) * notFa * (1 - thumbDown) * (1 - hanging);
  const position = fistScores(height, zones, prevNote, laShape, signCount > HIGH_DO);

  const scores = Array(8).fill(0);
  scores[DO] = fist * position.low;
  scores[RE] = flat * raised;
  scores[MI] = horizontal * palmDown;
  scores[FA] = Math.max(f.straightness[0] * indexDown, thumbDown);
  scores[SOL] = horizontal * (1 - palmDown);
  scores[LA] = Math.max(hanging, fist * position.middle);
  scores[TI] = f.openness[0] * ramp(-down(f.indexDirection), 0.4, 0.7) * (1 - otherFingers);
  scores[HIGH_DO] = fist * position.high;
  return scores.slice(0, signCount);
}

export function toVector(f, height) {
  const weighted = (values, weight) => values.map((v) => v * weight);
  return [
    ...weighted(f.straightness, 0.6),
    ...weighted(f.openness, 0.6),
    f.thumb * 0.4,
    ...weighted(f.direction, 0.7),
    ...weighted(f.indexDirection, 0.6),
    ...weighted(f.palmNormal, 0.6),
    ...weighted(f.palmDirection, 0.6),
    height * HEIGHT_WEIGHT,
    clamp(f.indexDrop, -0.8, 0.8) * 1.6,
    clamp(f.droop, -1, 1) * 1.1,
  ];
}

// The direction of a bent finger is noisy, so it weighs less. Height matters most for fists,
// because nothing else tells them apart.
function sampleDistance(sample, vector) {
  const straightness = mean(sample.slice(0, 4)) / 0.6;
  const directionWeight = 0.25 + 0.75 * straightness;
  const indexWeight = 0.25 + 0.75 * (sample[0] / 0.6);
  const heightWeight = 0.6 + 1.4 * (1 - Math.min(1, straightness * 1.6));
  const weightAt = (i) => {
    if (i >= 9 && i < 12) return directionWeight;
    if (i >= 12 && i < 15) return indexWeight;
    return i === HEIGHT_INDEX ? heightWeight : 1;
  };
  return Math.hypot(...sample.map((value, i) => weightAt(i) * (value - vector[i])));
}

const POSE_HEIGHTS = [0.75, 0.6, 0.5, 0.45, 0.42, 0.45, 0.3, 0.15];
const builtInVectors = POSES.map((pose, note) =>
  toVector(extractFeatures(makeHand(pose)), POSE_HEIGHTS[note]),
);
const hasSamples = (samples, note) => samples[note]?.length > 0;

function applySamples(scores, vector, samples, looseness) {
  const distances = scores.map((_, note) => {
    if (!hasSamples(samples, note)) return sampleDistance(builtInVectors[note], vector) + 0.25;
    const sorted = samples[note].map((s) => sampleDistance(s, vector)).sort((a, b) => a - b);
    return mean(sorted.slice(0, 3));
  });
  const closest = Math.max(Math.min(...distances), 1e-6);
  const reach = 0.8 + looseness;
  return scores.map((score, note) => {
    if (!hasSamples(samples, note)) return score;
    const relative = (closest / Math.max(distances[note], 1e-6)) ** 1.5;
    const similarity = Math.exp(-((distances[note] / reach) ** 2)) * relative;
    return Math.max(1.3 * similarity, 0.5 * score);
  });
}

export function classify(
  features,
  height,
  {
    zones = DEFAULT_ZONES,
    prevNote = null,
    samples = {},
    looseness = 0.6,
    laShape = 'fist',
    signCount = 8,
  } = {},
) {
  let scores = ruleScores(features, height, zones, prevNote, laShape, signCount);
  if (Object.keys(samples).length)
    scores = applySamples(scores, toVector(features, height), samples, looseness);
  if (prevNote in scores) scores[prevNote] += 0.1;
  const best = scores.indexOf(Math.max(...scores));
  return { note: scores[best] >= NO_NOTE_BELOW ? best : null, scores };
}

export const recordedHeight = (samples, note) =>
  hasSamples(samples, note) ? mean(samples[note].map((v) => v[HEIGHT_INDEX] / HEIGHT_WEIGHT)) : null;

export function zonesFrom(samples) {
  const bottom = recordedHeight(samples, DO);
  const top = recordedHeight(samples, HIGH_DO);
  if (bottom === null || top === null || bottom - top < 0.15) return DEFAULT_ZONES;
  const range = bottom - top;
  return { top: top + range * 0.3, middle: top + range * 0.5, bottom: top + range * 0.7 };
}

// Finds another note that would be confused with this one.
export function findSimilar(samples, note, includeBuiltIn = false, signCount = 8) {
  let closest = 0.62;
  let similar = null;
  builtInVectors.slice(0, signCount).forEach((builtIn, other) => {
    const trained = hasSamples(samples, other);
    if (other === note || (!trained && !includeBuiltIn)) return;
    const candidates = trained ? samples[other] : [builtIn];
    const distances = samples[note].map((s) => Math.min(...candidates.map((c) => sampleDistance(c, s))));
    const median = distances.sort((a, b) => a - b)[Math.floor(distances.length / 2)];
    if (median < closest) {
      closest = median;
      similar = other;
    }
  });
  return similar;
}

export const handOpenness = (f) => clamp((mean(f.openness) - 0.08) / 0.84);
export const fingerCount = (f) => f.openness.filter((v) => v > 0.5).length + (f.thumb > 0.62 ? 1 : 0);

// 1 when the index finger points up, -1 when it points down, null otherwise.
export function pointing(f) {
  const otherFingers = Math.max(...f.openness.slice(1));
  const up = f.openness[0] * ramp(-f.indexDirection[1], 0.35, 0.65) * (1 - otherFingers);
  const down = f.straightness[0] * ramp(f.indexDrop, 0.1, 0.32) * ramp(f.indexDirection[1], 0.3, 0.6);
  if (up > 0.45) return 1;
  return down > 0.4 ? -1 : null;
}
