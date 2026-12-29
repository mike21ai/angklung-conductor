import test from 'node:test';
import assert from 'node:assert/strict';
import { LA_POSES, POSES, makeHand } from '../src/pose.js';
import { classify, extractFeatures, findSimilar, pointing, toVector } from '../src/signs.js';

const HEIGHTS = [0.8, 0.6, 0.5, 0.45, 0.4, 0.45, 0.25, 0.12];
const featuresOf = (pose) => extractFeatures(makeHand(pose));
const mirrored = (hand) => hand.map((p) => ({ ...p, x: -p.x }));

test('recognises all eight signs', () => {
  POSES.forEach((pose, note) => assert.equal(classify(featuresOf(pose), HEIGHTS[note]).note, note));
});

test('recognises the same signs from the left hand', () => {
  POSES.forEach((pose, note) => {
    const features = extractFeatures(mirrored(makeHand(pose)), true);
    assert.equal(classify(features, HEIGHTS[note]).note, note);
  });
});

test('recognises a hanging hand as La when that shape is chosen', () => {
  assert.equal(classify(featuresOf(LA_POSES.hanging), 0.45, { laShape: 'hanging' }).note, 5);
});

test('without a high Do sign, a raised fist is La and never high Do', () => {
  const fist = featuresOf(POSES[0]);
  assert.equal(classify(fist, 0.8, { signCount: 7 }).note, 0);
  for (const height of [0.45, 0.25, 0.1]) assert.equal(classify(fist, height, { signCount: 7 }).note, 5);
});

test('without a high Do sign, every fist is Do when La has another shape', () => {
  const samples = { 0: [toVector(featuresOf(POSES[0]), 0.7)], 7: [toVector(featuresOf(POSES[7]), 0.15)] };
  for (const height of [0.8, 0.5, 0.15]) {
    const options = { laShape: 'hanging', signCount: 7, samples };
    assert.equal(classify(featuresOf(POSES[7]), height, options).note, 0);
  }
});

test('recorded samples replace the built-in shape', () => {
  const thumbsOut = { fingers: [0, 1, 0.05], palm: [0, -0.05, 1], curl: [1, 1, 0, 0], thumb: 'spread' };
  const features = featuresOf(thumbsOut);
  const samples = { 5: Array(5).fill(toVector(features, 0.45)) };
  assert.equal(classify(features, 0.45, { samples, laShape: 'custom' }).note, 5);
});

test('warns when two recorded signs look alike', () => {
  const sample = toVector(featuresOf(POSES[1]), 0.5);
  assert.equal(findSimilar({ 1: [sample], 2: [sample] }, 1), 2);
});

test('reads the pointing direction of the index finger', () => {
  assert.equal(pointing(featuresOf(POSES[6])), 1);
  assert.equal(pointing(featuresOf(POSES[3])), -1);
  assert.equal(pointing(featuresOf(POSES[1])), null);
});
