/**
 * Every physics and difficulty value in the game lives here.
 *
 * Units: 1 length unit = 10 cm of real table. Time in seconds, angles in degrees.
 * Table axes: +x right, +y up out of the playfield, +z toward the player.
 * The playfield is flat at y = 0 and the slope is applied by tilting gravity.
 */
export const CONFIG = {
  sim: {
    /**
     * Physics steps per second. This high so that the ramp jump depends only on
     * the swing; at 480 the ball's bounce off the foot of the ramp varied.
     */
    stepsPerSecond: 960,
    /** Longest slice of real time simulated in one frame (a slow frame slows the game, not the physics). */
    maxFrameSeconds: 0.1,
  },

  world: {
    gravity: 98.1,
    /** Playfield slope. Steeper brings the ball back faster and eats more hit speed. */
    slopeDeg: 5,
  },

  ball: {
    radius: 0.135, // 27 mm steel ball
    density: 7.8,
    linearDamping: 0.02,
    /** Stands in for rolling resistance. */
    angularDamping: 0.15,
  },

  surfaces: {
    floor: { restitution: 0.15, friction: 0.16 },
    wall: { restitution: 0.55, friction: 0.12 },
    ramp: { restitution: 0.1, friction: 0.03 },
    backWall: { restitution: 0.3, friction: 0.2 },
    glass: { restitution: 0.2, friction: 0.05 },
  },

  table: {
    halfWidth: 2.75,
    /** z of the outfield wall and the face of the flaps. */
    backZ: -5.2,
    /** z where the straight side walls start to angle in toward the drain. */
    taperZ: 2.2,
    /** z where the playfield ends and the ball drops into the trough. */
    drainZ: 3.95,
    drainHalfWidth: 1.6,
    /** z of the front wall behind the trough. */
    frontZ: 5.4,
    wallHeight: 0.7,
    /** Glass height above the playfield; the ball can't leave the table. */
    glassHeight: 2,
    mound: { x: 0, z: -1.3 },
    plate: { x: 0, z: 3.4 },
  },

  /** A short jump ramp: a home run has to fly off its end and into the hole. */
  ramp: {
    /** z of the foot. It must stay behind the ball on the mound. */
    footZ: -1.75,
    /** z of the end the ball jumps from. */
    lipZ: -3.9,
    /** Height of that end. */
    height: 0.7,
    /** Narrower needs a straighter hit: there are no rails, so an angled ball rolls off the side. */
    halfWidth: 0.23,
  },

  /** The home run hole, above the center flap. */
  hole: {
    halfWidth: 0.39,
    /** Raise this to need a harder hit. */
    bottom: 0.5,
    top: 1.5,
  },

  flaps: {
    /** Left to right, evenly spaced. 0 is an out, 1 to 3 are bases. */
    values: [1, 0, 2, 3, 2, 0, 1],
    height: 0.48,
    /** Share of its speed the ball keeps as it pushes through, and the least speed it goes in at. */
    keepSpeed: 0.6,
    minEntrySpeed: 8,
    /** How far behind the wall the ball goes before it is out of play. Also used by the home run hole. */
    depth: 0.6,
    /** How the flap swings when hit (looks only): kick from the ball's speed, spring, and damping. */
    kick: 1.5,
    spring: 260,
    damping: 7,
  },

  rules: {
    innings: 3,
    outs: 3,
    strikes: 3,
    /** One-player only: home run totals that each add one inning. */
    bonusInningHomeRuns: [3, 7, 12],
    /** One-player only: run totals that earn a replay. */
    replayRuns: [18, 24],
  },

  pace: {
    runnerSecondsPerBase: 0.38,
    /** Extra pause before the next pitch. */
    homeRunPause: 2.4,
    /** Lights and confetti. */
    celebrationSeconds: 3,
    grandSlamSeconds: 5,
    sidePause: 1.6,
  },

  bat: {
    pivot: { x: -0.95, z: 3.4 },
    length: 1.6,
    radius: 0.12,
    /**
     * Angle from "pointing straight across the plate"; positive points at the
     * player. At rest the bat hangs clear of the pitch, so a missed ball goes by.
     */
    restDeg: 78,
    endDeg: -36,
    /** Top swing speed (radians per second). This is "bat power". */
    swingSpeed: 17,
    /** How hard the solenoid pulls, in rad/s^2. Lower means a softer, laggier start. */
    swingAccel: 400,
    returnSpeed: 9,
    /** Time the bat stays at the end of its swing before it returns. */
    holdSeconds: 0.07,
    /** Bounce of the ball off the bat. */
    restitution: 0.32,
    /** Grip on the ball; off-center contact puts spin on it. */
    friction: 0.18,
  },

  assist: {
    /**
     * Timing forgiveness, 0 to 1. Off-time hits are turned this fraction of the
     * way back toward straight up the middle. It never changes speed and is
     * never random: earlier swings still always go further left.
     */
    timingForgiveness: 0.4,
    /** Hits further off-line than this get no help. */
    maxAssistDeg: 65,
  },

  pitch: {
    /** Pause between one ball ending and the next appearing on the mound. */
    delaySeconds: 0.9,
    /** Time the ball sits on the mound before it is thrown. */
    windupSeconds: 0.7,
    /** Multiplies every release speed. The "pitch speed" setting. */
    speedScale: 1,
    /** Multiplies how far curves bend. The "curve amount" setting. */
    curveScale: 1,
    /** 0 = the computer throws only fastballs, 1 = an even mix. The "pitch variety" setting. */
    variety: 0.8,
    /** The computer holds the ball up to this much longer, scaled by variety. */
    extraHoldSeconds: 0.5,
    /** Two-player: the ball leaves this long after the pitcher's key press, picked at random in the range. */
    humanDelaySeconds: [0.5, 1.3],
    /**
     * `speed` is the release speed; the slope adds more on the way down.
     * `plateX` is where the pitch crosses the plate.
     * `bend` is how far it curves sideways on the way (positive is to the right).
     * `slowTo` makes it brake to that speed once it is `slowAfter` of the way there.
     */
    types: {
      fastball: { speed: 7.4, plateX: 0.05, bend: 0, slowTo: 0, slowAfter: 0 },
      slowball: { speed: 3.8, plateX: 0.05, bend: 0, slowTo: 0, slowAfter: 0 },
      changeup: { speed: 7.4, plateX: 0.05, bend: 0, slowTo: 5, slowAfter: 0.3 },
      leftCurve: { speed: 5.8, plateX: 0, bend: -0.9, slowTo: 0, slowAfter: 0 },
      rightCurve: { speed: 5.8, plateX: 0.25, bend: 0.9, slowTo: 0, slowAfter: 0 },
    },
    /** How sharply a changeup brakes. */
    brake: 24,
  },

  stuck: {
    /** A ball slower than this for `seconds` gets a nudge, like a player bumping the machine. */
    speed: 0.25,
    seconds: 0.8,
    nudge: 2.5,
  },
};

/**
 * The settings sliders. Each is a percentage; `apply` in settings.ts turns
 * them into the values above.
 */
export const SLIDERS = {
  pitchSpeed: { label: 'Pitch speed', min: 70, max: 135 },
  curve: { label: 'Curve amount', min: 0, max: 150 },
  variety: { label: 'Pitch variety', min: 0, max: 100 },
  batPower: { label: 'Bat power', min: 85, max: 120 },
  forgiveness: { label: 'Timing forgiveness', min: 0, max: 80 },
};

/** Percentages. These take effect at once. */
export const VOLUMES = { machine: 80, crowd: 70 };

export const PRESETS = {
  Easy: { pitchSpeed: 85, curve: 60, variety: 50, batPower: 105, forgiveness: 60 },
  Normal: { pitchSpeed: 100, curve: 100, variety: 80, batPower: 100, forgiveness: 40 },
  Hard: { pitchSpeed: 120, curve: 130, variety: 100, batPower: 100, forgiveness: 15 },
};

export type Config = typeof CONFIG;
export type PitchType = keyof Config['pitch']['types'];
export const PITCH_TYPES = Object.keys(CONFIG.pitch.types) as PitchType[];
