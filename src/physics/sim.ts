import RAPIER from '@dimforge/rapier3d-compat';
import type { Config, PitchType } from '../config';
import { Bat } from './bat';
import { buildFlaps, buildTable, rampPieces, type Flap } from './table';

/** 'waiting' = no ball; 'windup' = ball on the mound; 'live' = in play. */
export type BallPhase = 'waiting' | 'windup' | 'live';

export type BallOutcome =
  | 'taken' // never swung at
  | 'missed' // swung at, not touched
  | 'returned' // hit, and came back without reaching a target
  | 'scored'; // hit a flap or the home run hole, already reported

export type SimEvent =
  /** The ball is on the mound. Someone has to call choosePitch before it is thrown. */
  | { type: 'ready' }
  | { type: 'pitch'; pitch: PitchType }
  | { type: 'swing' }
  /** Bat passed square across the plate. lateMs > 0 means the swing was late. */
  | { type: 'timing'; lateMs: number }
  | { type: 'hit'; speed: number; directionDeg: number; reach: number }
  /** The ball pushed a flap in. It is swallowed, so a ball can only score once. */
  | { type: 'flap'; index: number; bases: Flap['bases']; speed: number }
  | { type: 'homeRun' }
  /** The ball knocked into something other than the bat or a flap. Only used for sound. */
  | { type: 'bump'; speed: number }
  | { type: 'nudge' }
  | { type: 'ballOver'; outcome: BallOutcome };

/** Loading the physics engine is slow, so it happens once however many machines are made. */
let engine: Promise<void> | undefined;

/** The whole machine, with no graphics or browser code, so tests can run it directly. */
export class Sim {
  readonly bat: Bat;
  readonly flaps: Flap[];
  readonly dt: number;
  phase: BallPhase = 'waiting';
  /** Ball position now and one step ago, for smooth drawing. */
  pos = { x: 0, y: 0, z: 0 };
  prevPos = { x: 0, y: 0, z: 0 };
  /** Seconds left in the current waiting or windup phase. */
  timer: number;
  /** Seconds the ball has been on the mound. */
  onMound = 0;
  /** Set false to stop new pitches (start screen, pause between innings). */
  pitching = false;

  private world: RAPIER.World;
  private ball: RAPIER.RigidBody;
  private chosen: { type: PitchType; hold: number } | null = null;
  /** What makes the current pitch curve or brake, until it is hit or passes the plate. */
  private flight: { side: number; slowTo: number; slowZ: number } | null = null;
  private swung = false;
  private wasHit = false;
  private scored = false;
  private entrySpeed = 0;
  private sinceBump = 1;
  private timed = false;
  private slowFor = 0;
  private nudges = 0;
  private events: SimEvent[] = [];

  static async create(config: Config): Promise<Sim> {
    await (engine ??= RAPIER.init());
    return new Sim(config);
  }

  private constructor(readonly c: Config) {
    this.dt = 1 / c.sim.stepsPerSecond;
    this.timer = c.pitch.delaySeconds;
    this.bat = new Bat(c);
    this.flaps = buildFlaps(c);

    const slope = (c.world.slopeDeg * Math.PI) / 180;
    const g = c.world.gravity;
    this.world = new RAPIER.World({ x: 0, y: -g * Math.cos(slope), z: g * Math.sin(slope) });
    this.world.timestep = this.dt;

    for (const b of buildTable(c)) {
      const s = c.surfaces[b.surface];
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(...b.half)
          .setTranslation(...b.center)
          .setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) })
          .setRestitution(s.restitution)
          .setFriction(s.friction),
      );
    }

    for (const piece of rampPieces(c)) {
      const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(piece.flat()));
      if (!hull) throw new Error('The ramp shape in the config is not valid');
      this.world.createCollider(hull.setRestitution(c.surfaces.ramp.restitution).setFriction(c.surfaces.ramp.friction));
    }

    // The ball itself has zero bounce and friction and uses the "max" rule, so
    // each surface's values in the config are exactly what the ball feels.
    this.ball = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setCcdEnabled(true)
        .setCanSleep(false)
        .setLinearDamping(c.ball.linearDamping)
        .setAngularDamping(c.ball.angularDamping),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.ball(c.ball.radius)
        .setDensity(c.ball.density)
        .setRestitution(0)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max),
      this.ball,
    );
    this.ball.setEnabled(false);
  }

  get rotation() {
    return this.ball.rotation();
  }

  get velocity() {
    return this.ball.linvel();
  }

  /** Swing as often as you like, including at a ball that is rolling back. */
  swing() {
    if (!this.bat.swing()) return;
    this.events.push({ type: 'swing' });
    if (this.phase === 'live') {
      this.swung = true;
      this.timed = false;
    }
  }

  get pitchChosen() {
    return this.chosen !== null;
  }

  /** Picks the next pitch, thrown `hold` seconds from now, or from when the ball reaches the mound. */
  choosePitch(type: PitchType, hold: number) {
    if (this.phase === 'live' || this.chosen) return;
    this.chosen = { type, hold };
    if (this.phase === 'windup') this.timer = hold;
  }

  /** Drops the ball and any chosen pitch, ready for a new game or a new batter. */
  reset() {
    this.ball.setEnabled(false);
    this.phase = 'waiting';
    this.timer = this.c.pitch.delaySeconds;
    this.chosen = this.flight = null;
    this.events = [];
  }

  /** Adds to the pause before the next pitch. Call it between balls. */
  addPause(seconds: number) {
    this.timer += seconds;
  }

  /** Returns everything that happened since the last call. */
  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  step() {
    this.bat.step(this.dt);
    if (this.phase !== 'live') {
      this.stepBetweenBalls();
      return;
    }

    this.steerPitch();
    this.prevPos = this.pos;
    const before = this.ball.linvel();
    this.world.step();
    this.pos = { ...this.ball.translation() };
    this.checkBump(before);
    this.checkTiming();
    this.checkBat();
    this.checkTargets();
    this.checkStuck();
    if (this.phase !== 'live') return; // went in the home run hole
    if (this.pos.y < -0.45 || !this.inBounds()) this.endBall();
  }

  inBounds(): boolean {
    const t = this.c.table;
    const p = this.pos;
    return Math.abs(p.x) < t.halfWidth + 0.1 && p.z > t.backZ - 1.1 && p.z < t.frontZ + 0.1 && p.y < t.glassHeight + 0.1;
  }

  private stepBetweenBalls() {
    if (!this.pitching) return;
    this.timer -= this.dt;
    if (this.phase === 'windup') {
      this.onMound += this.dt;
      if (this.timer <= 0 && this.chosen) this.throwPitch(this.chosen.type);
    } else if (this.timer <= 0) {
      const m = this.c.table.mound;
      this.pos = this.prevPos = { x: m.x, y: this.c.ball.radius, z: m.z };
      this.phase = 'windup';
      this.onMound = 0;
      this.timer = this.chosen?.hold ?? 0;
      this.events.push({ type: 'ready' });
    }
  }

  /** Seconds a pitch without braking takes from the mound to the plate. */
  private flightTime(speed: number) {
    const { mound, plate } = this.c.table;
    // A rolling ball picks up 5/7 of the slope's pull.
    const a = (5 / 7) * this.c.world.gravity * Math.sin((this.c.world.slopeDeg * Math.PI) / 180);
    return (Math.sqrt(speed * speed + 2 * a * (plate.z - mound.z)) - speed) / a;
  }

  private throwPitch(type: PitchType) {
    const { mound, plate } = this.c.table;
    const { speedScale, curveScale, types } = this.c.pitch;
    const p = types[type];
    const r = this.c.ball.radius;
    const speed = p.speed * speedScale;
    const time = this.flightTime(speed);
    // Start off away from the bend, so the curve brings the ball back to plateX.
    const bend = p.bend * curveScale;
    const v = { x: (p.plateX - mound.x - bend) / time, y: 0, z: speed };
    this.flight = {
      side: (2 * bend) / time ** 2,
      slowTo: p.slowTo * speedScale,
      slowZ: mound.z + p.slowAfter * (plate.z - mound.z),
    };
    this.chosen = null;
    this.ball.setEnabled(true);
    this.ball.setTranslation(this.pos, true);
    this.ball.setLinvel(v, true);
    this.ball.setAngvel({ x: v.z / r, y: -10 * Math.sign(bend), z: -v.x / r }, true); // already rolling
    this.swung = this.wasHit = this.scored = false;
    this.timed = true;
    this.slowFor = this.nudges = 0;
    this.phase = 'live';
    this.events.push({ type: 'pitch', pitch: type });
  }

  /** Curves and brakes the pitch, keeping its roll in step so the floor doesn't fight it. */
  private steerPitch() {
    const f = this.flight;
    if (!f) return;
    if (this.pos.z > this.c.table.plate.z) {
      this.flight = null;
      return;
    }
    const v = this.ball.linvel();
    const w = this.ball.angvel();
    const r = this.c.ball.radius;
    const dx = f.side * this.dt;
    const braking = f.slowTo > 0 && this.pos.z > f.slowZ;
    const dz = braking && v.z > f.slowTo ? -this.c.pitch.brake * this.dt : 0;
    if (braking && !dz) f.slowTo = 0; // slowed down; roll on normally from here
    this.ball.setLinvel({ x: v.x + dx, y: v.y, z: v.z + dz }, true);
    this.ball.setAngvel({ x: w.x + dz / r, y: w.y, z: w.z - dx / r }, true);
  }

  /** Reports how early or late the swing was, as the bat passes square (even if it misses). */
  private checkTiming() {
    if (this.timed || this.bat.phase === 'rest' || this.bat.angle > 0) return;
    this.timed = true;
    this.reportTiming(0);
  }

  private reportTiming(secondsToSquare: number) {
    const v = this.velocity.z;
    if (v <= 0.5) return;
    const squareZ = this.c.bat.pivot.z - this.c.bat.radius - this.c.ball.radius;
    this.events.push({ type: 'timing', lateMs: 1000 * ((this.pos.z - squareZ) / v + secondsToSquare) });
  }

  private checkBat() {
    // The bat only reaches a ball on the playfield, not one dropping into the trough.
    if (this.pos.y < this.c.ball.radius * 0.6 || this.pos.y > 0.6) return;
    const v = this.ball.linvel();
    const w = this.ball.angvel();
    const hit = this.bat.collide(this.prevPos, { x: this.pos.x, z: this.pos.z, vx: v.x, vz: v.z, spinY: w.y });
    if (!hit) return;
    this.flight = null;
    if (hit.swinging && !this.timed) {
      this.timed = true;
      this.reportTiming(hit.batAngle / this.c.bat.swingSpeed);
    }
    this.pos = { x: hit.x, y: this.pos.y, z: hit.z };
    this.ball.setTranslation(this.pos, true);
    this.ball.setLinvel({ x: hit.vx, y: v.y, z: hit.vz }, true);
    this.ball.setAngvel({ x: w.x, y: hit.spinY, z: w.z }, true);
    if (hit.swinging) {
      this.wasHit = true;
      this.events.push({
        type: 'hit',
        speed: Math.hypot(hit.vx, hit.vz),
        directionDeg: (Math.atan2(hit.vx, -hit.vz) * 180) / Math.PI,
        reach: hit.reach,
      });
    }
  }

  /** Rolling changes the ball's velocity by far less than this in one step, so a jump means it hit something. */
  private checkBump(before: { x: number; y: number; z: number }) {
    this.sinceBump += this.dt;
    if (this.scored || this.sinceBump < 0.05) return;
    const v = this.velocity;
    const speed = Math.hypot(v.x - before.x, v.y - before.y, v.z - before.z);
    if (speed < 1.5) return;
    this.sinceBump = 0;
    this.events.push({ type: 'bump', speed });
  }

  private checkTargets() {
    const { x, y, z } = this.pos;
    const { backZ } = this.c.table;
    const f = this.c.flaps;
    if (this.scored) this.pushThroughFlap();
    if (z < backZ - f.depth) {
      if (!this.scored) this.events.push({ type: 'homeRun' });
      this.scored = true;
      this.endBall();
      return;
    }
    if (this.scored || z > backZ + this.c.ball.radius + 0.05) return;
    // A ball whose center is above the flap still counts if it struck the top
    // of it and bounced back, rather than carrying on into the hole.
    const clipped = y - this.c.ball.radius < f.height && this.velocity.z > 0;
    if (y > f.height && !clipped) return;
    const index = this.flaps.findIndex((flap) => x >= flap.x0 && x <= flap.x1);
    if (index < 0) return;
    this.scored = true;
    this.entrySpeed = Math.max(f.minEntrySpeed, -this.velocity.z * f.keepSpeed);
    this.events.push({ type: 'flap', index, bases: this.flaps[index].bases, speed: this.entrySpeed });
  }

  /** The flap gives way and the ball goes in under it. A ball that struck the top edge drops down first. */
  private pushThroughFlap() {
    const roomY = this.c.flaps.height - 0.07 - this.c.ball.radius;
    const under = this.pos.y <= roomY || this.pos.z < this.c.table.backZ - this.c.ball.radius;
    this.ball.setLinvel(under ? { x: 0, y: Math.min(0, this.velocity.y), z: -this.entrySpeed } : { x: 0, y: -8, z: 0 }, true);
  }

  private checkStuck() {
    const v = this.ball.linvel();
    const s = this.c.stuck;
    this.slowFor = Math.hypot(v.x, v.y, v.z) < s.speed ? this.slowFor + this.dt : 0;
    if (this.slowFor < s.seconds) return;
    this.slowFor = 0;
    const side = this.nudges++ % 2 ? 1 : -1;
    this.ball.setLinvel({ x: side * s.nudge, y: 0, z: s.nudge }, true);
    this.events.push({ type: 'nudge' });
  }

  private endBall() {
    this.events.push({ type: 'ballOver', outcome: this.scored ? 'scored' : this.wasHit ? 'returned' : this.swung ? 'missed' : 'taken' });
    this.ball.setEnabled(false);
    this.phase = 'waiting';
    this.timer = this.c.pitch.delaySeconds;
  }
}
