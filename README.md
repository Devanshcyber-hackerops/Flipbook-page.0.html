# Snake Boat Surfers

A 3D endless runner based on Kerala's Vallam Kali snake boat race. HTML, CSS, JavaScript and Three.js.

## Run it in VS Code
1. Unzip, then **File → Open Folder… → SnakeBoatSurfers**.
2. Either:
   - install the **Live Server** extension, right-click `index.html` → **Open with Live Server**; or
   - open the terminal and run `python -m http.server 8000` (or `npx serve`), then visit http://localhost:8000.

Opening `index.html` by double-clicking will not work: browsers block JavaScript modules on `file://`.

**Play on your phone:** run the server on your computer, connect both to the same Wi-Fi, and open `http://<computer-ip>:8000`.

## Dependencies
- A modern browser with WebGL (Chrome, Edge, Firefox, Safari).
- Three.js r170, already included in `vendor/` (MIT licence). No `npm install`, no internet needed.

## Controls
| Action | Keyboard | Touch |
|---|---|---|
| Left / right | ← → or A D | swipe left/right, or ◀ ▶ |
| Jump | ↑, W or Space | swipe up, or ▲ |
| Duck / slide | ↓ or S | swipe down, or ▼ |
| Pause | P or Esc | ❚❚ |

## Race Day (the live race simulation)
**Menu → Race Day** opens the four-boat simulation. Choose your boat and **Race it in 3D**: you row that boat against the other three over the selected distance (250 to 1200 m).

- Names, colours, distance and the physics sliders are shared. Rivals use the simulation's pace formula, relative to your boat.
- The three rivals are computer-controlled (`RivalAI` in `game.js`). They race the same lanes, change lane, jump and duck to get past obstacles, surge now and then, and sometimes make a mistake and lose time. Lower coordination means more mistakes. A rival overlapping you turns see-through; boats do not bump each other. `RIVAL_EDGE` sets the difficulty.
- In the race, stroke rate sets your paddling animation and coordination sets how fast you change lane.
- A crash slows you down instead of ending the run. Every 15 coins gives a short surge.
- The "1x to 5x" selector only affects the 2D simulation.
- Race music: put an MP3 at `assets/sounds/race-music.mp3`, or choose one with the picker on that screen.

## Folder structure
```
SnakeBoatSurfers/
├── index.html            screens and HUD
├── style.css             Kerala-themed interface
├── game.js               the 3D game, including race mode
├── sim.js, sim.css       the live race simulation
├── vendor/               three.module.js and its licence
├── assets/
│   ├── models/  textures/  sounds/   (empty: everything is generated in code)
│   └── images/favicon.svg
└── README.md
```

## How it works
- **Endless river.** The boat stays near the origin while the world scrolls past it. Seven riverbank segments are recycled from front to back, and obstacles and coins are pooled and reused.
- **Few draw calls.** `Builder` bakes many coloured shapes (a whole stretch of village) into one mesh.
- **Procedural art and audio.** The hull is lofted from U-shaped cross sections; water is a custom shader with a planar reflection; sound is synthesised with the Web Audio API, including an original pentatonic tune with a chenda-style rhythm.
- **Fairness.** Every row of hazards leaves at least one lane free (bridges excepted: slide). Rows are spaced by reaction time, from about 1.35 s down to 0.9 s.
- **Collisions.** Box checks against the front half of the hull only, so the long stern never clips you after a good jump or lane change.
- **Obstacles.** Jump over logs, barrels, rafts and water hyacinth. Steer around fishing boats, rocks and rival racing boats. Slide under low bridges.
- **Power-ups.** Magnet 10 s · Boost 5 s (speeds up, smashes through, auto-ducks) · Shield 15 s or one hit · Double points 10 s.
- **Progression.** Speed climbs from 18 to 42 units/s; rows with two hazards become more common; the score multiplier rises every 500 m (up to ×5). The best score is saved in `localStorage`.

## Tweaking
Constants at the top of `game.js`: `START_SPEED`, `MAX_SPEED`, `JUMP_V`, `SLIDE_TIME`. Power-up durations are in `POWERS`.

To use your own GLB models, add Three.js's `GLTFLoader` to `vendor/` and replace the matching `build()` function; none is needed for the current art.

## Known limits
- The art is stylised low-poly, not photorealistic.
- Graphics default to High on desktop and Medium (no reflections) on touch devices; change it in Settings.
