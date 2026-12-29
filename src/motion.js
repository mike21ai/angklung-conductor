// Timing: when a sign becomes a note, when a flick repeats it, and when a hand is resting.
// Positions are in units of image height, times in milliseconds.
import { recordedHeight } from './signs.js';

const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const SAME_SHAPE = 0.45;

// A sign has to last a moment before it counts, and may be unclear for a moment without
// ending the note.
export class NoteStabilizer {
  constructor(hold, release, holdWhileVisible = release) {
    Object.assign(this, { hold, release, holdWhileVisible });
    this.reset();
  }

  reset() {
    this.note = null;
    this.candidate = null;
    this.since = 0;
  }

  update(note, time, visible = false, handIsMoving = false) {
    if (note !== this.candidate) {
      this.candidate = note;
      this.since = time;
    }
    const silenceDelay = visible ? this.holdWhileVisible : this.release;
    const delay = note === null ? silenceDelay : this.hold;
    if (!handIsMoving && time - this.since >= delay) this.note = note;
    return this.note;
  }
}

// How long a sign must last before it counts, for a hand that is still and for one that is changing shape.
export const RESPONSES = {
  quick: { steadyBelow: 11, steadyHold: 35, changingHold: 100 },
  balanced: { steadyBelow: 8, steadyHold: 35, changingHold: 130 },
  clean: { steadyBelow: 6, steadyHold: 35, changingHold: 180 },
};

// Measures how fast the hand shape changes, to tell a finished sign from one on its way to the next.
export class ShapeWatcher {
  constructor() {
    this.reset();
  }

  reset() {
    this.history = [];
  }

  // Returns the hold time for the current frame.
  holdFor(vector, time, { steadyBelow, steadyHold, changingHold }) {
    this.history.push({ vector, time });
    while (this.history.length > 2 && time - this.history[1].time >= 70) this.history.shift();
    if (this.history.length < 2) return changingHold;
    const [first] = this.history;
    const elapsed = Math.max(time - first.time, 70) / 1000;
    return distance(vector, first.vector) / elapsed < steadyBelow ? steadyHold : changingHold;
  }
}

// Speeds are in palm sizes per second.
export const thresholdFromSensitivity = (sensitivity) => 3.3 - 2.8 * sensitivity;
export const sensitivityFromThreshold = (threshold) => (3.3 - threshold) / 2.8;

// Looks for a short jump in speed compared with the movement just before it, so a hand that
// drifts slowly does not trigger a repeat. A change of shape means the hand is leaving for another sign.
export class FlickDetector {
  constructor(threshold = thresholdFromSensitivity(0.75)) {
    this.threshold = threshold;
    this.reset();
  }

  reset() {
    this.history = [];
    this.usualSpeed = 0.3;
    this.stroke = null;
    this.shape = null;
    this.readyAt = 0;
    this.lastDirection = null;
    this.lastFlickAt = 0;
    this.lastPeak = 0;
    this.strength = 0;
    this.palmSize = 0;
  }

  // points: [middle knuckle, mean fingertip]
  update(points, palmSize, time, shape = null) {
    const previousShape = this.shape ?? shape;
    this.shape = shape;
    this.palmSize = Math.max(palmSize, this.palmSize * 0.99, 0.04);
    this.history.push({ points, time });
    if (this.history.length > 3) this.history.shift();
    const [first] = this.history;
    const elapsed = (time - first.time) / 1000;
    if (this.history.length < 3 || elapsed > 0.4) {
      this.stroke = null;
      return false;
    }

    const { speed, movement } = this.measure(first.points, points, elapsed);
    this.strength = Math.max(speed, this.strength * 0.88);
    if (!this.stroke) {
      this.watchForStroke(speed, movement, first.points, time);
      if (this.stroke) this.stroke.shape = previousShape;
      return false;
    }
    if (speed > this.stroke.peak) Object.assign(this.stroke, { peak: speed, movement });
    if (time - this.stroke.startedAt > 320) return this.endStroke(time, 60);
    if (speed > this.stroke.peak * 0.72) return false;
    return this.finishStroke(points, time);
  }

  // Fingertips count too, so a small turn of the wrist is enough.
  measure(before, now, elapsed) {
    const [knuckle, tips] = now.map((p, i) => [p[0] - before[i][0], p[1] - before[i][1]]);
    const knuckleTravel = Math.hypot(...knuckle);
    const tipTravel = Math.hypot(...tips) * 0.6;
    return {
      speed: Math.max(knuckleTravel, tipTravel) / this.palmSize / elapsed,
      movement: knuckleTravel >= tipTravel ? knuckle : tips,
    };
  }

  watchForStroke(speed, movement, from, time) {
    const limit = Math.max(this.threshold, this.usualSpeed * 2);
    if (speed > limit && time > this.readyAt) this.stroke = { from, movement, peak: speed, startedAt: time };
    else this.usualSpeed += (Math.min(speed, this.threshold) - this.usualSpeed) * 0.12;
  }

  endStroke(time, pause) {
    this.stroke = null;
    this.readyAt = time + pause;
    return false;
  }

  finishStroke(points, time) {
    const { from, movement, peak, shape } = this.stroke;
    this.endStroke(time, 70);

    if (shape && distance(shape, this.shape) > SAME_SHAPE) return false;

    const size = Math.hypot(...movement) || 1;
    const direction = movement.map((v) => v / size);
    const last = this.lastDirection;
    const isSwingBack =
      last && time - this.lastFlickAt < 420 && direction[0] * last[0] + direction[1] * last[1] < -0.2;
    if (isSwingBack) {
      this.lastDirection = null;
      return false;
    }

    const travelled = distance(points[0], from[0]) / this.palmSize;
    const lowered = (points[0][1] - from[0][1]) / this.palmSize;
    if (travelled > 1 || lowered > 0.6) return false;

    this.lastDirection = direction;
    this.lastFlickAt = time;
    this.lastPeak = peak;
    return true;
  }
}

export function restLineFor(samples) {
  const lowestNote = recordedHeight(samples, 0) ?? 0;
  return Math.min(0.93, Math.max(0.84, lowestNote + 0.07));
}

// silent: the hand is lowered, cut off by the frame, or hanging down, so nothing should sound.
// moving: the hand is on its way, so a new note waits until it arrives.
export class RestDetector {
  constructor() {
    this.reset();
  }

  reset() {
    this.history = [];
    this.silent = true;
    this.moving = false;
    this.lastMovedAt = 0;
  }

  update({ x, y, wristY, size, features, sounding, line }, time) {
    const limit = line - (this.silent ? 0.05 : 0);
    const armHangsDown = features.palmDirection[1] > 0.5 && features.indexDrop < 0.2 && y > 0.68;
    this.silent = y > limit || wristY > 1.02 || armHangsDown;
    this.moving = this.isMoving(x, y, size, sounding, time);
    return this;
  }

  isMoving(x, y, size, sounding, time) {
    this.history.push({ x, y, time });
    if (this.history.length > 3) this.history.shift();
    const [first] = this.history;
    const elapsed = (time - first.time) / 1000;
    if (elapsed > 0.35) return false; // The frame rate is too low to measure speed.

    if (this.history.length < 3) {
      this.lastMovedAt = time;
      return !sounding;
    }
    const palms = Math.max(size, 0.06) * elapsed;
    const downwardSpeed = (y - first.y) / palms;
    const speed = Math.hypot(x - first.x, y - first.y) / palms;
    if (downwardSpeed > 1.6 || (!sounding && speed > 1.6)) this.lastMovedAt = time;
    return time - this.lastMovedAt <= (sounding ? 15 : 60);
  }
}

// A new octave starts with the next note. If a note is being held it waits a moment, so the old
// note does not jump when both hands move together.
export class OctaveControl {
  constructor(wait = 220) {
    this.wait = wait;
    this.stabilizer = new NoteStabilizer(60, 140);
    this.reset();
  }

  reset() {
    this.stabilizer.reset();
    this.octave = 0;
    this.changedAt = null;
  }

  update(direction, noteChanged, time) {
    const wanted = this.stabilizer.update(direction, time) ?? 0;
    if (wanted === this.octave) {
      this.changedAt = null;
      return this.octave;
    }
    this.changedAt ??= time;
    if (noteChanged || time - this.changedAt >= this.wait) {
      this.octave = wanted;
      this.changedAt = null;
    }
    return this.octave;
  }
}
