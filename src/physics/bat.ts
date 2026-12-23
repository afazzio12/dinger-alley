import type { Config } from '../config';

const rad = (d: number) => (d * Math.PI) / 180;

export type BatPhase = 'rest' | 'swing' | 'hold' | 'return';

export interface BallState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Spin about the vertical axis. */
  spinY: number;
}

export interface BatContact extends BallState {
  /** True if the bat was swinging, rather than the ball bumping into it. */
  swinging: boolean;
  batAngle: number;
  /** Distance from the pivot to the contact point. */
  reach: number;
}

/**
 * The bat, and its collision with the ball.
 *
 * The contact is solved here rather than by Rapier: the bat is driven by a
 * solenoid and is far heavier than the ball, so this is an exact collision with
 * an immovable moving surface. Solving it directly gives the exact contact
 * moment inside a step, which is what makes timing feel consistent.
 */
export class Bat {
  angle: number;
  prevAngle: number;
  speed = 0;
  phase: BatPhase = 'rest';
  private holdLeft = 0;

  constructor(private c: Config) {
    this.angle = this.prevAngle = rad(c.bat.restDeg);
  }

  /** Starts a swing. Ignored unless the bat is at rest or on its way back. */
  swing(): boolean {
    if (this.phase === 'swing' || this.phase === 'hold') return false;
    this.phase = 'swing';
    this.speed = 0;
    return true;
  }

  step(dt: number) {
    const b = this.c.bat;
    this.prevAngle = this.angle;
    if (this.phase === 'swing') {
      const v0 = this.speed;
      this.speed = Math.min(b.swingSpeed, v0 + b.swingAccel * dt);
      this.angle -= ((v0 + this.speed) / 2) * dt;
      if (this.angle <= rad(b.endDeg)) {
        this.angle = rad(b.endDeg);
        this.speed = 0;
        this.phase = 'hold';
        this.holdLeft = b.holdSeconds;
      }
    } else if (this.phase === 'hold') {
      this.holdLeft -= dt;
      if (this.holdLeft <= 0) this.phase = 'return';
    } else if (this.phase === 'return') {
      this.speed = -b.returnSpeed;
      this.angle += b.returnSpeed * dt;
      if (this.angle >= rad(b.restDeg)) {
        this.angle = rad(b.restDeg);
        this.speed = 0;
        this.phase = 'rest';
      }
    }
  }

  /** Nearest point on the bat's center line to (x, z), and the direction from it to the ball. */
  private nearest(angle: number, x: number, z: number) {
    const { pivot, length } = this.c.bat;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const rx = x - pivot.x;
    const rz = z - pivot.z;
    const s = Math.max(0, Math.min(length, rx * dx + rz * dz));
    const ox = rx - s * dx;
    const oz = rz - s * dz;
    return { s, dx, dz, ox, oz, dist: Math.hypot(ox, oz) };
  }

  /** Tests the ball's move over the last step against the bat's, and resolves a hit if there was one. */
  collide(prev: { x: number; z: number }, ball: BallState): BatContact | null {
    const b = this.c.bat;
    const touch = b.radius + this.c.ball.radius;
    if (this.nearest(this.angle, ball.x, ball.z).dist >= touch) return null;

    // Bisect for the moment of first touch within the step.
    const at = (f: number) => {
      const angle = this.prevAngle + (this.angle - this.prevAngle) * f;
      return { angle, ...this.nearest(angle, prev.x + (ball.x - prev.x) * f, prev.z + (ball.z - prev.z) * f) };
    };
    let lo = 0;
    let hi = 1;
    if (at(0).dist < touch) hi = 0;
    else
      for (let i = 0; i < 10; i++) {
        const m = (lo + hi) / 2;
        if (at(m).dist < touch) hi = m;
        else lo = m;
      }
    const hit = at(hi);
    // Outward normal; falls back to the bat's front face if the centers coincide.
    const nx = hit.dist > 1e-6 ? hit.ox / hit.dist : hit.dz;
    const nz = hit.dist > 1e-6 ? hit.oz / hit.dist : -hit.dx;

    // Put the ball back on the surface of the bat where the bat is now.
    const now = this.nearest(this.angle, ball.x, ball.z);
    const px = b.pivot.x + now.s * now.dx + nx * touch * 1.001;
    const pz = b.pivot.z + now.s * now.dz + nz * touch * 1.001;

    // Bat surface velocity at the contact point (speed > 0 sweeps toward the outfield).
    const cx = hit.s * hit.dx + nx * b.radius;
    const cz = hit.s * hit.dz + nz * b.radius;
    const sx = this.speed * cz;
    const sz = -this.speed * cx;

    let { vx, vz, spinY } = ball;
    const vn = (vx - sx) * nx + (vz - sz) * nz;
    if (vn < 0) {
      const jn = -(1 + b.restitution) * vn;
      vx += jn * nx;
      vz += jn * nz;
      // Friction along the face, limited by grip; it turns slip into spin.
      const tx = -nz;
      const tz = nx;
      const r = this.c.ball.radius;
      const slip = (vx - sx) * tx + (vz - sz) * tz + spinY * r;
      const jt = Math.max(-b.friction * jn, Math.min(b.friction * jn, (-2 / 7) * slip));
      vx += jt * tx;
      vz += jt * tz;
      spinY += (2.5 * jt) / r;
    }

    const swinging = this.phase === 'swing';
    if (swinging) [vx, vz] = this.assist(vx, vz);
    return { x: px, z: pz, vx, vz, spinY, swinging, batAngle: hit.angle, reach: hit.s };
  }

  private assist(vx: number, vz: number): [number, number] {
    const a = this.c.assist;
    const dir = Math.atan2(vx, -vz);
    const max = rad(a.maxAssistDeg);
    if (Math.abs(dir) >= max) return [vx, vz];
    // Fades out toward the limit so there is no jump in direction.
    const d = dir * (1 - a.timingForgiveness * (1 - Math.abs(dir) / max));
    const speed = Math.hypot(vx, vz);
    return [speed * Math.sin(d), -speed * Math.cos(d)];
  }
}
