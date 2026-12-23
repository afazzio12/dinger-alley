Build a realistic 3D baseball pinball game (a "pitch and bat" arcade machine) that runs in a browser on my Mac. It should work offline once loaded. Use the attached photo as a reference for the cabinet, colors, and general style, but follow the table layout below where it differs. Use original artwork and a new name, not the Williams branding.

TABLE
- Sloped playfield seen from the player's position, looking down toward the outfield, with a painted baseball diamond.
- The pitch comes from the mound toward home plate. A bat pivots beside the plate.
- One thin ramp runs up the middle of the field to a home run hole. Only a well-timed, hard, straight hit makes it up. Weaker hits roll back down.
- One row of flaps sits at playfield level across the outfield, on both sides of the ramp: singles, doubles, triples, and outs. There is no second row or upper deck.
- Flaps swing when the ball hits them, then reset.

PHYSICS
- Simulate a heavy steel ball with gravity, spin, friction, and rebounds off the walls, flaps, and ramp.
- Bat timing and contact point determine the ball's direction and speed. Never pick the result at random; it comes from where the ball goes.
- The ball must never pass through objects or get stuck.

PITCHING
- Fastball, slow ball, changeup, left curve, and right curve.
- One player: the computer pitches and mixes its pitches.
- Two players, same Mac: players alternate batting. The other player pitches and secretly chooses each pitch.

RULES
- Three innings, three outs per inning, three strikes per out. A swing and miss or a pitch not swung at is a strike.
- An out flap is one out. A ball that reaches no target is also an out.
- Runners advance the same number of bases as the hit. A home run scores everyone.
- The third grand slam in a game earns one extra inning.
- One player plays for a high score, with replays awarded at 18 and 24 runs. In two-player games, the most runs wins.

SETTINGS
- Difficulty presets: Easy, Normal, Hard.
- Sliders: pitch speed, curve amount, pitch variety, bat power, and timing forgiveness.
- Separate volume sliders for machine sounds and the crowd.
- Changes apply on the next pitch. Save settings and high scores.

LOOK AND SOUND
- Realistic materials, lighting, shadows, and reflections on the steel ball and glass.
- Modern, smooth animations: runners circling the bases, a lit scoreboard, and a home run celebration.
- Mechanical sounds: bat solenoid, rolling ball, flap hits, bells, and score reels.
- Crowd murmur that builds with runners on base, cheers for hits, and groans for outs.

CONTROLS
- Space to swing. Show all controls on the start screen and allow them to be remapped.

Build the table, ball, and bat first, and get those feeling right before adding polish. Test that every flap and the home run hole can be reached, that scoring and base running are correct, and that it runs at 60 frames per second. Tell me about anything you couldn't make realistic.