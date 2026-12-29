// A simple 3D hand with the built-in shape of each sign, used for recognition and tests.
// Axes: x to the right of the image, y up, z towards the camera. It is a right hand seen by the camera.
const KNUCKLES = [
  [0.027, 0.088],
  [0.004, 0.092],
  [-0.018, 0.087],
  [-0.037, 0.077],
];
const FINGER_SEGMENTS = [
  [0.042, 0.026, 0.021],
  [0.046, 0.029, 0.022],
  [0.042, 0.027, 0.021],
  [0.033, 0.02, 0.019],
];
const FINGER_SPREAD = [0.07, 0.01, -0.05, -0.12];
const JOINT_BEND = [1.45, 1.6, 0.95];
const THUMBS = {
  together: [
    [0.022, 0.018, 0.006],
    [0.038, 0.045, 0.012],
    [0.04, 0.072, 0.013],
    [0.041, 0.094, 0.012],
  ],
  spread: [
    [0.024, 0.016, 0.006],
    [0.049, 0.036, 0.01],
    [0.073, 0.052, 0.01],
    [0.095, 0.064, 0.008],
  ],
  folded: [
    [0.022, 0.018, 0.012],
    [0.037, 0.045, 0.026],
    [0.024, 0.066, 0.042],
    [0.003, 0.072, 0.047],
  ],
};

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((c) => c / Math.hypot(...v));

function fingerJoints(finger, curl) {
  let [x, y] = KNUCKLES[finger];
  let z = 0;
  let angle = 0;
  const joints = [[x, y, z]];
  FINGER_SEGMENTS[finger].forEach((segment, i) => {
    angle += curl * JOINT_BEND[i];
    x += segment * (1 - curl) * FINGER_SPREAD[finger];
    y += segment * Math.cos(angle);
    z += segment * Math.sin(angle);
    joints.push([x, y, z]);
  });
  return joints;
}

// fingers: direction of the fingers, palm: direction the palm faces, curl: 0 (straight) to 1 (closed) per finger.
export function makeHand({ fingers, palm, curl, thumb }) {
  const up = unit(fingers);
  const front = unit(palm);
  const side = cross(up, front);
  const joints = [
    [0, 0, 0],
    ...THUMBS[thumb],
    ...curl.flatMap((amount, finger) => fingerJoints(finger, amount)),
  ];
  return joints.map(([a, b, c]) => {
    const [x, y, z] = [0, 1, 2].map((axis) => side[axis] * a + up[axis] * b + front[axis] * c);
    return { x, y: -y, z: -z };
  });
}

const OPEN = [0, 0, 0, 0];
const CLOSED = [1, 1, 1, 1];
const INDEX_ONLY = [0, 1, 1, 1];

export const LA_POSES = {
  fist: { fingers: [0.12, 0.62, 0.78], palm: [0, -0.78, 0.62], curl: [0.8, 0.8, 0.8, 0.8], thumb: 'folded' },
  hanging: {
    fingers: [0.35, -0.62, 0.7],
    palm: [0.1, -0.72, -0.69],
    curl: [0.45, 0.45, 0.45, 0.45],
    thumb: 'together',
  },
};

// From Do to high Do.
export const POSES = [
  { fingers: [0.15, 0.3, 0.95], palm: [0, -0.95, 0.3], curl: CLOSED, thumb: 'folded' },
  { fingers: [0, 1, 0.05], palm: [0, -0.05, 1], curl: OPEN, thumb: 'together' },
  { fingers: [0.94, 0.02, 0.34], palm: [0, -1, 0.06], curl: OPEN, thumb: 'together' },
  { fingers: [0.05, -1, 0.1], palm: [0, -0.1, -1], curl: INDEX_ONLY, thumb: 'spread' },
  { fingers: [0.94, 0, 0.34], palm: [0.34, 0, -0.94], curl: OPEN, thumb: 'together' },
  LA_POSES.fist,
  { fingers: [0, 1, 0.05], palm: [0, 0.05, -1], curl: INDEX_ONLY, thumb: 'spread' },
  { fingers: [0, 1, 0.05], palm: [0, -0.05, 1], curl: CLOSED, thumb: 'folded' },
];
