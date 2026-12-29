# Angklung Conductor

Play an angklung ensemble by conducting in front of a webcam. The angklung is a bamboo instrument from West Java, Indonesia. A conductor shows a hand sign for each note, and the players shake the matching instrument.

The app runs in the browser. Video is processed on your own device and is not sent anywhere.

## How to play

The **right hand** chooses the note. Hold the sign for a long note, and make a small flick to repeat it.

| Do | Re | Mi | Fa | Sol | La | Si | High Do |
| :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| <img src="assets/signs/do.svg" width="80" alt="Fist"> | <img src="assets/signs/re.svg" width="80" alt="Open hand, palm forward"> | <img src="assets/signs/mi.svg" width="80" alt="Flat hand, palm down"> | <img src="assets/signs/fa.svg" width="80" alt="Index finger down"> | <img src="assets/signs/sol.svg" width="80" alt="Hand on edge, thumb up"> | <img src="assets/signs/la.svg" width="80" alt="Hanging hand"> | <img src="assets/signs/si.svg" width="80" alt="Index finger and thumb"> | <img src="assets/signs/do_high.svg" width="80" alt="Fist"> |
| Low fist | Open hand | Palm down | Index down | Hand on edge | Hanging hand, or a fist at shoulder height | Index and thumb | High fist |

La is a fist at shoulder height by default, because the hanging hand is easily confused with Mi and Fa. You can change it in Settings.

The **left hand** controls the rest:

| Left hand | Result |
| --- | --- |
| Raised | Adds a chord under the melody |
| Closed to open | 1 to 20 instruments |
| Index finger up or down | One octave higher or lower |

You can also record your own hand shapes, follow a song note by note from number notation, or play by touch and keyboard without a camera.

## How it works

1. MediaPipe Hand Landmarker finds 21 points on each hand. This is a model trained by Google, used here as it is.
2. `signs.js` turns those points into features, such as how straight each finger is and which way the palm faces.
3. Written rules give each of the eight signs a score. If you recorded your own shapes, they are compared with the current hand using a nearest neighbour method, and the closest one wins.
4. `motion.js` decides when a sign becomes a note, when a flick repeats it, and when a lowered hand should stay silent.
5. `audio.js` plays the recorded samples. Each instrument gets slightly different timing, tuning and position, so that many of them sound like a group.

## Run it

There is nothing to build. Camera access needs `https` or `localhost`, so opening `index.html` directly does not work.

```sh
npx serve .
```

Then open the address it prints. Run the tests with `npm test` (Node 20 or newer).

## Code

| File in `src` | What it does |
| --- | --- |
| `main.js` | Starts the app and runs the loop |
| `tracker.js` | Camera, MediaPipe, and which hand does what |
| `signs.js` | Hand landmarks to hand sign |
| `pose.js` | The built-in shape of each sign |
| `motion.js` | Timing of notes, flicks, rest and octave changes |
| `conductor.js` | Hand signs and keys to sounding notes |
| `harmony.js` | Scale, chords, and sharing instruments |
| `audio.js` | Sound |
| `training.js` | Recording your own hand shapes |
| `songs.js`, `songGuide.js` | Reading number notation, and the song panel |
| `drawing.js`, `signGuide.js`, `canvas.js` | Everything drawn on screen |
| `controls.js`, `panels.js` | Buttons, keyboard and side panels |
| `state.js` | Shared state and saved settings |

## Known limits

- Recognition depends on light, camera angle and distance. It has not been measured on a group of people yet.
- Signs that point at the camera are the hardest to read, because the fingers hide each other.
- The notes are Do to Si in three octaves. Sharps and flats are not supported.
- The mode for two conductors has not been tested with two people.

## Credits

- Sound: [Bandung angklung samples by Parking Sun](https://freesound.org/people/Parking%20Sun/packs/4799/) on Freesound, CC BY. Obtained through [Koomet/angklung](https://github.com/Koomet/angklung), then retuned and looped.
- Hand tracking: [MediaPipe](https://github.com/google-ai-edge/mediapipe) by Google, Apache 2.0. The licence is in `vendor`.
- Hand signs: Kodály signs in the form used at Saung Angklung Udjo, Bandung.
