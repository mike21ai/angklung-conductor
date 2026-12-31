# Angklung Conductor

Play an angklung ensemble by conducting in front of a webcam. The angklung is a bamboo instrument from West Java, Indonesia. A conductor shows a hand sign for each note, and the players shake the matching instrument.

**[Try it here](https://angklung-conductor.vercel.app)**, in Chrome on a laptop with a webcam. The app runs in the browser. Video is processed on your own device and is not sent anywhere.

## How to play

The **right hand** chooses the note. Hold the sign for a long note, and make a small flick to repeat it.

| Do | Re | Mi | Fa | Sol | La | Si |
| :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| <img src="assets/signs/do.svg" width="80" alt="Fist"> | <img src="assets/signs/re.svg" width="80" alt="Open hand, palm forward"> | <img src="assets/signs/mi.svg" width="80" alt="Flat hand, palm down"> | <img src="assets/signs/fa.svg" width="80" alt="Index finger down"> | <img src="assets/signs/sol.svg" width="80" alt="Hand on edge, thumb up"> | <img src="assets/signs/la.svg" width="80" alt="Hanging hand"> | <img src="assets/signs/si.svg" width="80" alt="Index finger and thumb"> |
| Low fist | Open hand | Palm down | Index down | Hand on edge | Hanging hand, or a fist at shoulder height | Index and thumb |

La is a fist at shoulder height by default, because the hanging hand is easily confused with Mi and Fa. You can change it in Settings.

High Do is the Do sign with the left index finger pointing up. If you turn octave control off, a high fist plays high Do instead.

The **left hand** controls the rest:

| Left hand | Result |
| --- | --- |
| Raised | Adds a chord under the melody |
| Closed to open | 1 to 20 instruments |
| Index finger up or down | One octave higher or lower |

You can also record your own hand shapes (all of them, or only the note you want to change), follow a song note by note from number notation, or play by touch and keyboard without a camera.

Without a camera, these keys play the instrument:

| Key | Result |
| --- | --- |
| `Q` to `U`, `A` to `J`, `Z` to `M` | High, normal and low notes |
| `Space` | Adds a chord |
| `Up` and `Down` | More or fewer instruments |

## How it works

![From a camera picture to a note: the hand, its 21 points, the measurements and the score of each sign](docs/how-it-works.svg)

1. **Camera picture.** The browser reads the webcam. Nothing leaves your device.
2. **Hand points.** MediaPipe Hand Landmarker finds 21 points on each hand. It is a pretrained model from Google, used here as it is.
3. **Measurements.** The app turns the points into numbers, such as how straight each finger is and which way the palm faces.
4. **Scores.** Written rules give each of the seven signs a score from those numbers, and the best score wins. If you recorded your own signs, the app also compares your hand with the recordings, using a nearest neighbour method.

The three diagrams below show what happens on every camera frame. The app first decides which hand is which, then reads each hand on its own, and combines the results into one sound.

```mermaid
flowchart TD
    A[Webcam frame] --> B["MediaPipe finds<br/>21 points on each hand"]
    B --> C{"Which side of<br/>the screen?"}
    C -->|Right side| R["Right hand<br/>chooses the note"]
    C -->|Left side| L["Left hand<br/>chooses chord, octave<br/>and number of instruments"]
    R --> S[Angklung sound]
    L --> S
```

#### Right hand: which note?

```mermaid
flowchart TD
    A["Right hand points"] --> B{"Hand lowered or<br/>hanging down?"}
    B -->|Yes| Z[Silence]
    B -->|No| C["Measure the hand:<br/>straight fingers, thumb,<br/>palm direction, height"]
    C --> D["Score the 7 signs<br/>with rules and your recordings"]
    D --> E{"Is the best score<br/>high enough?"}
    E -->|No| F["Keep the last note briefly,<br/>then go silent"]
    E -->|Yes| G{"Same sign as<br/>the note playing?"}
    G -->|No| H{"Is the hand shape<br/>steady?"}
    H -->|Still changing| I["Wait a little longer,<br/>so signs in between are skipped"]
    H -->|Steady| J["Play the new note:<br/>Do, Re, Mi, Fa, Sol, La or Si"]
    G -->|Yes| K{"Small flick?"}
    K -->|Yes| M[Repeat the note]
    K -->|No| N[Keep the note sounding]
```

#### Left hand: three separate questions

The left hand answers three questions at the same time, so a raised hand with the index finger up gives a chord and high notes together.

```mermaid
flowchart LR
    A["Left hand points"] --> B{"Hand lowered or<br/>out of the picture?"}
    B -->|Yes| Z["Melody only, normal octave,<br/>same number of instruments"]
    B -->|No| Q1{"1. Above the<br/>harmony line?"}
    B -->|No| Q2{"2. Only the index<br/>finger pointing?"}
    B -->|No| Q3{"3. How open<br/>is the hand?"}

    Q1 -->|No| H0[Melody only]
    Q1 -->|Yes| C{"Playing a song<br/>with chords?"}
    C -->|Yes| H1["Add the chord<br/>written in the song"]
    C -->|No| H2["Add the chord that fits the note<br/>Do, Mi, Sol: chord I<br/>Fa, La: chord IV<br/>Re, Si: chord V"]

    Q2 -->|Up| O1[High octave]
    Q2 -->|Down| O2[Low octave]
    Q2 -->|No| O0[Normal octave]

    Q3 -->|Fist| N1[1 instrument]
    Q3 -->|Half open| N2[About 10 instruments]
    Q3 -->|Fully open| N3[20 instruments]
```

- The number of instruments stays the same while the index finger is pointing, so changing the octave does not make the sound smaller.
- The left hand turns the chord on and off. It does not choose which chord is played, because that comes from the song or from the note in the right hand.
- Free playing changes the chord with almost every note, which can sound restless. The example songs keep one chord for several notes. To do the same in your own song, write the chord in front of the notes, such as `[I]3 3 4 5 [V]5 4 3 2`. The chords are I, ii, iii, IV, V and vi.
- A chord needs at least 4 instruments, so a raised fist plays 4 and not 1.
- A new octave starts with the next note. If you keep holding a note, it changes after about 0.2 seconds.
- In Settings, **Fingers: pick chord** lets you choose the chord yourself with 0 to 5 raised fingers. Octave control is off in that mode.

### Why La is a fist by default

![All seven signs with the 21 points found by MediaPipe, and how the app reads each one](docs/signs-with-points.svg)

These are real results: the hand model and the rules were run on the seven drawings, with Do placed low in the picture. Six signs are read correctly. The hanging La is read as Mi, because both are open hands with the palm down. That is why the app uses a fist at shoulder height for La.

## If notes come late or wrong notes slip in

- Set **Response** in Settings. Quick follows fast playing, Clean waits longer so fewer wrong notes slip in.
- Open Settings and check the frames per second. Below about 20, add light in front of you, because many webcams slow down in the dark.
- Record the sign that is misread again: click **Train signs** and pick that note.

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
