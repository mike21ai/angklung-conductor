import test from 'node:test';
import assert from 'node:assert/strict';
import { FlickDetector, NoteStabilizer, OctaveControl, RestDetector } from '../src/motion.js';
import { POSES, makeHand } from '../src/pose.js';
import { extractFeatures } from '../src/signs.js';

const PALM = 0.2;
const FRAME_MS = 33;

function countFlicks(heightAt, durationMs) {
  const detector = new FlickDetector();
  let flicks = 0;
  for (let time = 0; time < durationMs; time += FRAME_MS) {
    const y = heightAt(time);
    if (
      detector.update(
        [
          [0.5, y],
          [0.5, y - 0.1],
        ],
        PALM,
        1000 + time,
      )
    )
      flicks++;
  }
  return flicks;
}

test('counts one flick per lift, without the way back', () => {
  const liftEverySecond = (time) => {
    const t = time % 1000;
    return t < 200 ? 0.5 - 0.05 * Math.sin((Math.PI * t) / 200) : 0.5;
  };
  assert.equal(countFlicks(liftEverySecond, 3900), 4);
});

test('ignores slow movement', () => {
  assert.equal(
    countFlicks((time) => 0.5 + 0.05 * Math.sin(time / 700), 5000),
    0,
  );
});

test('a note starts only after the sign has been held', () => {
  const stabilizer = new NoteStabilizer(70, 200);
  assert.equal(stabilizer.update(3, 1000), null);
  assert.equal(stabilizer.update(3, 1080), 3);
  assert.equal(stabilizer.update(null, 1100), 3);
  assert.equal(stabilizer.update(null, 1320), null);
});

test('a lowered hand is silent', () => {
  const features = extractFeatures(makeHand(POSES[1]));
  const hand = { x: 0.5, size: PALM, features, sounding: false, line: 0.84 };
  const detector = new RestDetector();
  assert.equal(detector.update({ ...hand, y: 0.5, wristY: 0.7 }, 1000).silent, false);
  assert.equal(detector.update({ ...hand, y: 0.9, wristY: 1.1 }, 1033).silent, true);
});

test('an octave change waits for the next note', () => {
  const control = new OctaveControl(220);
  assert.equal(control.update(1, false, 1000), 0);
  assert.equal(control.update(1, false, 1080), 0);
  assert.equal(control.update(1, true, 1100), 1);
});
