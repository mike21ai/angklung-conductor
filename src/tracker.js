// Runs the camera and MediaPipe, and reads both hands on every frame.
import { classify, extractFeatures, fingerCount, handOpenness, pointing, toVector } from './signs.js';
import { prepareAudio, setCount, silenceConductors, updateSound } from './conductor.js';
import { closePanels, isPanelOpen, notify, wakeControls } from './panels.js';
import { stopSong } from './songGuide.js';
import { endTraining, recordFrame, warnAboutSimilarSamples } from './training.js';
import { $, MAX_PLAYERS, app, assetUrl, conductors, settings, state, video } from './state.js';

const FINGERTIPS = [8, 12, 16, 20];
const HARMONY_LINE = 0.5;
const CAMERA_ERRORS = {
  NotAllowedError:
    'Camera access was refused. Allow the camera from the icon in the address bar, then try again. Touch and keyboard still work.',
  NotFoundError: 'No camera is available here. Try Chrome on a laptop, or play by touch or keyboard.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
};
const stats = { fps: 0, detectMs: 0, lastFrameAt: 0 };

async function createTracker() {
  const { HandLandmarker } = await import(assetUrl('vendor/vision_bundle.js'));
  const files = {
    wasmLoaderPath: assetUrl('vendor/vision_wasm_internal.js'),
    wasmBinaryPath: assetUrl('vendor/vision_wasm_internal.wasm'),
  };
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: assetUrl('vendor/hand_landmarker.task'), delegate },
    runningMode: 'VIDEO',
    numHands: settings.people * 2,
    minHandDetectionConfidence: 0.3,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try {
    return await HandLandmarker.createFromOptions(files, options('GPU'));
  } catch {
    return HandLandmarker.createFromOptions(files, options('CPU'));
  }
}

async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('No camera', 'NotFoundError');
  const preferred = {
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30 },
    facingMode: 'user',
  };
  state.stream = await navigator.mediaDevices.getUserMedia({ video: preferred });
  video.srcObject = state.stream;
  await video.play();
}

export async function turnOnCamera() {
  const button = $('cameraOn');
  button.disabled = true;
  button.textContent = 'Waiting for camera access';
  $('errorText').textContent = '';
  document.querySelector('.stage').classList.remove('keyboard-mode');
  try {
    await prepareAudio();
    await openCamera();
    button.textContent = 'Loading hand tracker';
    state.tracker ??= await createTracker();
    $('startScreen').hidden = true;
    app.classList.add('camera-on');
    state.guideShownAt = performance.now();
    wakeControls();
    if (!warnAboutSimilarSamples()) notify('Raise your right hand to start');
  } catch (error) {
    turnOffCamera();
    $('errorText').textContent =
      CAMERA_ERRORS[error.name] ?? `The hand tracker did not load: ${error.message}`;
  }
  button.disabled = false;
  button.textContent = 'Turn on camera';
}

export function turnOffCamera() {
  state.stream?.getTracks().forEach((track) => track.stop());
  state.stream = null;
  state.visibleHands = [];
  video.srcObject = null;
  endTraining();
  stopSong();
  silenceConductors();
  closePanels();
  app.classList.remove('camera-on', 'idle');
  if (document.fullscreenElement) document.exitFullscreen();
  $('startScreen').hidden = false;
  $('status').textContent = 'Camera is off';
}

function describeHand(landmarks, world) {
  const aspect = video.videoWidth / video.videoHeight;
  const [wrist, indexKnuckle, middleKnuckle, littleKnuckle] = [0, 5, 9, 17].map((i) => landmarks[i]);
  const mean = (axis) => FINGERTIPS.reduce((sum, i) => sum + landmarks[i][axis], 0) / FINGERTIPS.length;
  return {
    landmarks,
    world,
    x: 1 - middleKnuckle.x,
    y: middleKnuckle.y,
    wristY: wrist.y,
    size: Math.hypot(
      (middleKnuckle.x - wrist.x) * aspect,
      middleKnuckle.y - wrist.y,
      (indexKnuckle.x - littleKnuckle.x) * aspect * 0.8,
    ),
    flickPoints: [
      [middleKnuckle.x * aspect, middleKnuckle.y],
      [mean('x') * aspect, mean('y')],
    ],
  };
}

// Hands are told apart by their side of the screen. MediaPipe's left/right label can flip
// when a hand is tilted or closed.
function assignHands(hands) {
  const { people, leftHanded } = settings;
  const pairs = conductors.map(() => ({ melody: null, harmony: null }));
  for (const hand of hands.sort((a, b) => b.size - a.size)) {
    const person = Math.min(people - 1, Math.floor(hand.x * people));
    const positionInZone = hand.x * people - person;
    const stickiness = { left: 0.04, right: -0.04 }[conductors[person].melodySide] ?? 0;
    const isRightSide = positionInZone > 0.5 + stickiness;
    const role = isRightSide !== leftHanded ? 'melody' : 'harmony';
    if (pairs[person][role]) continue;
    pairs[person][role] = hand;
    hand.role = role;
  }
  pairs.forEach((pair, i) => {
    conductors[i].melodySide = pair.melody ? (leftHanded ? 'left' : 'right') : null;
  });
  return pairs;
}

// Returns true when a flick repeats the note that is already sounding.
function readMelodyHand(conductor, hand, time) {
  const { leftHanded, looseness, flickThreshold, response, signCount } = settings;
  const features = extractFeatures(hand.world, leftHanded);
  const { note, scores } = classify(features, hand.y, {
    prevNote: conductor.note,
    samples: state.samples,
    zones: state.zones,
    laShape: state.laShape,
    looseness,
    signCount,
  });
  conductor.scores = scores;
  if (state.training) {
    recordFrame(conductor, hand, features, time);
    conductor.note = null;
    return false;
  }

  const before = conductor.note;
  const aspect = video.videoWidth / video.videoHeight;
  const rest = conductor.restDetector.update(
    { ...hand, x: hand.x * aspect, features, sounding: before !== null, line: state.restLine },
    time,
  );
  conductor.stabilizer.hold = conductor.shapeWatcher.holdFor(toVector(features, hand.y), time, response);
  if (rest.silent) conductor.stabilizer.reset();
  conductor.note = rest.silent ? null : conductor.stabilizer.update(note, time, true, rest.moving);

  conductor.flick.threshold = flickThreshold;
  const flicked = conductor.flick.update(hand.flickPoints, hand.size, time, toVector(features, 0));
  const sameNote = conductor.note !== null && conductor.note === before;
  return flicked && sameNote && (note === before || note === null);
}

function releaseMelodyHand(conductor, time) {
  conductor.note = conductor.stabilizer.update(null, time);
  conductor.scores = null;
  conductor.shapeWatcher.reset();
  conductor.flick.reset();
  conductor.restDetector.reset();
}

// With octave control on, the count changes only while the hand shape is steady, so closing
// the fingers to point does not shrink the ensemble.
function updateCount(conductor, openness, direction, time, elapsed) {
  if (settings.octaveOn) {
    const changed =
      conductor.steadyOpenness === undefined || Math.abs(openness - conductor.steadyOpenness) > 0.15;
    if (direction !== null || changed) {
      conductor.steadyOpenness = openness;
      conductor.steadySince = time;
      conductor.openness = null;
    }
    if (time - conductor.steadySince <= 350) return;
  }
  const smoothing = 1 - Math.exp(-elapsed / 110);
  conductor.openness ??= openness;
  conductor.openness += (openness - conductor.openness) * smoothing;
  const target = 1 + conductor.openness * (MAX_PLAYERS - 1);
  const atEdge = target < 1.3 || target > MAX_PLAYERS - 0.3;
  if (atEdge || Math.abs(target - state.count) > 0.9) setCount(target);
}

// Returns the direction the left index points: 1 up, -1 down, null otherwise.
function readHarmonyHand(conductor, hand, time, elapsed) {
  const features = extractFeatures(hand.world, !settings.leftHanded);
  conductor.harmony = hand.y < HARMONY_LINE + (conductor.harmony ? 0.06 : 0);
  conductor.fingerChord = conductor.chordStabilizer.update(fingerCount(features), time);
  hand.direction = settings.octaveOn ? pointing(features) : null;
  if (settings.leftMode === 'raise')
    updateCount(conductor, handOpenness(features), hand.direction, time, elapsed);
  return hand.direction;
}

function releaseHarmonyHand(conductor, time) {
  conductor.harmony = false;
  conductor.openness = null;
  conductor.fingerChord = conductor.chordStabilizer.update(null, time);
}

function updateStats(time, detectMs) {
  const elapsed = stats.lastFrameAt ? time - stats.lastFrameAt : 33;
  stats.lastFrameAt = time;
  stats.fps += (1000 / Math.max(1, elapsed) - stats.fps) * 0.08;
  stats.detectMs += (detectMs - stats.detectMs) * 0.1;
  return elapsed;
}

function showStats() {
  const { threshold, strength } = conductors[0].flick;
  $('info').textContent =
    `${state.visibleHands.length} hands detected, ${Math.round(stats.fps)} frames per second, ${Math.round(stats.detectMs)} ms per frame`;
  $('flickLevel').style.transform = `scaleX(${Math.min(1, strength / 5)})`;
  $('flickLine').style.left = `${(threshold / 5) * 100}%`;
}

export function processFrame() {
  const time = performance.now();
  const { landmarks, worldLandmarks } = state.tracker.detectForVideo(video, time);
  const elapsed = updateStats(time, performance.now() - time);
  state.visibleHands = landmarks.map((points, i) => describeHand(points, worldLandmarks[i]));
  const pairs = assignHands(state.visibleHands);

  conductors.forEach((conductor, i) => {
    const { melody, harmony } = pairs[i];
    const before = conductor.note;
    let restrike = false;
    let direction = null;

    if (melody) restrike = readMelodyHand(conductor, melody, time);
    else releaseMelodyHand(conductor, time);

    const leftIsResting = harmony && (harmony.y > 0.84 || harmony.wristY > 1.02);
    if (harmony && !leftIsResting && !state.training)
      direction = readHarmonyHand(conductor, harmony, time, elapsed);
    else releaseHarmonyHand(conductor, time);

    const noteChanged = restrike || conductor.note === null || conductor.note !== before;
    conductor.octave = conductor.octaveControl.update(direction, noteChanged, time);
    updateSound(conductor, restrike);
  });
  if (isPanelOpen('settings')) showStats();
}
