# Dinger Alley (working title)

3D pitch-and-bat arcade game. `SPEC.md` is the source of truth; `reference.png` is for style only, and the spec wins where they differ. No Williams branding or copied artwork.

## Commands
- `npm install`: once, needs internet
- `npm run dev`: play at http://localhost:5173 (saving `src/config.ts` reloads the game)
- `npm test`: rules and physics tests. `PRINT=1 npx vitest run --disable-console-intercept tests/pitches` prints what every swing time hits, useful when tuning
- `npm run build`: typecheck, then one self-contained `dist/index.html` that works offline by double-clicking

## Stages (stop after each so the user can play)
1. Done, feel approved by the user: table, ball, bat, one pitch, plain shapes
2. Done, approved by the user: ramp, home run hole, flaps, scoring, outs, innings, base runners
3. Done: all pitch types, computer pitcher, two-player mode, settings sliders, key remapping, saved settings and high scores
4. **Built, awaiting the user's feedback:** realistic materials, lighting, animations, sound, volume sliders

Check each stage in a real browser before handing it over. FPS readings only count while the page is visible.

## Rules the user decided (these override SPEC.md)
- A hit ball that comes back without touching a flap or the home run hole is a **strike**, not an out. A pitch not swung at is also a strike.
- Two-player: the pitcher picks with a hidden key press; the screen shows only that a pitch is ready.
- Two-player ties go to extra innings until someone leads after a full inning.
- The ramp is short and thin and ends before the wall. A home run must **jump** from it into the hole above the center flap. A jump that falls short hits that center TRIPLE.
- Seven flaps, left to right: SINGLE, OUT, DOUBLE, TRIPLE, DOUBLE, OUT, SINGLE. (Matches the real machine the user played.)
- A ball that hits a flap pushes through it and is gone; it never rolls back down.
- One-player only: the 3rd, 7th and 12th home run of a game each add an inning, so 3 extra at most. This replaces SPEC.md's third-grand-slam bonus. Replays are one-player only too.
- Swings are unlimited: the batter can swing again at any time, including at a ball rolling back.
- The swing stays a single Space press. A separate power-swing key was offered and turned down.

## Defaults (the user was told and did not object)
- The pitch comes out of the mound just in front of the ramp's foot.

## Key decisions
- All physics and difficulty values are in `src/config.ts`. 1 unit = 10 cm.
- `src/physics/` has no DOM or Three.js code, so tests run the real simulation in Node.
- The playfield is flat in physics and gravity is tilted; graphics tilt the whole table group instead.
- Physics runs at a fixed 960 steps/s (at 480 the ramp jump varied for no visible reason). Swings start at the key event's timestamp, not at the next frame.
- Bat-ball contact is solved in `bat.ts`, not by Rapier, for exact contact timing. Rapier handles everything else.
- `src/rules/game.ts` is pure rules (both one and two players); `main.ts` turns physics events into plays.
- A flap swallows the ball: `sim.ts` guides it through the opening once it touches, so it can't bounce out or score twice. The flap's swing is animation only.
- The ramp has no rails, so angled hits roll off its side. It is one flat piece on purpose: a curved ramp made of strips made the ball catch on the joints. The jump is tuned for a home run window of about 9 ms, with triples either side.
- Second base is painted on the ramp, because behind the ramp it can't be seen. Runners are flat discs so they never block the ball.
- Test files run in parallel; put new physics sweeps in their own file and share `sweep()` from `tests/play.ts`.
- Slider ranges and difficulty presets are in `config.ts`; `applyLevels` in `settings.ts` writes them into a live copy of the config between pitches. Normal must equal the plain config (tested).
- Chance only decides which pitch the computer throws and how long a pitch is held, never what a hit is worth.
- The two-player pitch is named on screen only after it is swung at or goes by. The first key press locks it in.
- Pitches curve and brake in `steerPitch`, which stops at the plate or on contact. Every pitch can be hit for a home run at every preset (tested in `tests/pitches/`).
- Settings and scores use localStorage, with everything loaded passed through a clean-up function.
- Results are never random. Timing forgiveness only turns the hit direction toward the middle, and keeps early-to-late order.
- At rest the bat hangs clear of the pitch. Otherwise late swings scoop the ball off the resting bat. Repeat swings are tested in `tests/repeat-swings.test.ts`.

## Look and sound
- No image files: art is drawn in `src/render/art.ts`, so the game stays original.
- The user chose real recordings for the bat and crowd over synthesized ones. They are in `src/sounds/`, all Creative Commons 0; list any new one in `SOURCES.md` there. They are built into the page, so it still works offline. Machine sounds are synthesized in `src/audio.ts`.
- Graphics only read the simulation. `scene.ts` never changes physics, and the physics events `bump` and `swing` exist for sound.
- Runners are printed flat on the table, like the painted players, so they never block the ball.
- The chrome ball reflects the real table through a small cube camera, refreshed every other frame. Avoid point lights near the playfield: their reflections look like a second ball.
- The scoreboard is a canvas on the 3D back glass (`scoreboard.ts`); `#message` in the page repeats its text for screen readers.
- Celebration lights flash at most twice a second and are skipped when the Mac's Reduce Motion setting is on.
- The bat crack must stand out, so the bat's coil sound is kept low and dull.
- Recordings are unpacked at page load, while the menu shows. Sound can only start from a key press or click.

## Phones and publishing
- One page serves computers and phones. `src/touch.ts` follows whichever input was used last and sets the `touch` class on the page; the keyboard version must stay unchanged by touch work.
- By touch, a tap anywhere but a button swings at the moment the finger lands. The two-player pitch list becomes buttons, and a Pause button appears on the scoreboard (`placeCorner` in `scene.ts` finds the spot). The user asked for it there.
- `scriptLast` in `vite.config.ts` puts the script at the end of the page so "Loading" shows during the download.
- Pushing to `main` runs `.github/workflows/publish.yml`: tests, build, then GitHub Pages.
- Never upload `reference.png` (copyrighted artwork). It is in `.gitignore`.
- Phones get a lighter picture (`lite` in `src/render/quality.ts`): smaller shadows, no table glass or clear coat, one side of the ball's reflection per frame, and a half-size scoreboard. `AutoResolution` then lowers the resolution if frames are still being missed. Physics is the same everywhere; it is a tiny part of each frame.
- `warmUp` in `scene.ts` draws every hidden thing once at load. Anything new that first appears during play must exist by then, or it causes a hitch.
- Resizing the canvas wipes it. `TableView` resizes only inside `draw`, or the screen goes black for a frame. Text around the table must not change the table's height during play.
