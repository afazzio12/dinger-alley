import type { Config } from '../config';

/** A solid box; `yaw` rotates it about the vertical axis. Shared by physics and graphics. */
export interface Box {
  name: string;
  surface: 'floor' | 'wall' | 'backWall' | 'glass';
  center: [number, number, number];
  half: [number, number, number];
  yaw: number;
}

const THICK = 0.25; // half-thickness of walls

/** A wall whose inner face runs from a to b, with its body on the side away from the field's center line. */
function wallBetween(name: string, a: [number, number], b: [number, number], c: Config): Box {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let nx = -dz / len;
  let nz = dx / len;
  if (nx * mid[0] < 0) {
    nx = -nx;
    nz = -nz;
  }
  const h = c.table.glassHeight / 2;
  return {
    name,
    surface: 'wall',
    center: [mid[0] + nx * THICK, h, mid[1] + nz * THICK],
    half: [len / 2 + 0.1, h, THICK], // overlap neighbours so there are no gaps
    yaw: Math.atan2(-dz, dx),
  };
}

export function buildTable(c: Config): Box[] {
  const t = c.table;
  const w = t.halfWidth;
  const h = t.glassHeight / 2;
  const pocketZ = t.backZ - 1;
  const fieldMid = (pocketZ + t.drainZ) / 2;
  const fieldHalf = (t.drainZ - pocketZ) / 2;
  /** Part of the back wall, given as x and y ranges. */
  const box = (name: string, [x0, x1]: [number, number], [y0, y1]: [number, number]): Box => ({
    name,
    surface: 'backWall',
    center: [(x0 + x1) / 2, (y0 + y1) / 2, (t.backZ + pocketZ) / 2],
    half: [(x1 - x0) / 2, (y1 - y0) / 2, (t.backZ - pocketZ) / 2],
    yaw: 0,
  });
  const boxes: Box[] = [
    // One slab for the whole floor, so there are no seams for the ball to trip on.
    { name: 'floor', surface: 'floor', center: [0, -0.5, fieldMid], half: [w + 0.5, 0.5, fieldHalf], yaw: 0 },
    // Behind the flaps and the home run hole is a pocket; the ball leaves play in there.
    { name: 'back', surface: 'backWall', center: [0, h, pocketZ - 0.5], half: [w + 0.5, h, 0.5], yaw: 0 },
    // Shelf between the center flap and the home run hole above it.
    box('back-sill', [-c.hole.halfWidth, c.hole.halfWidth], [c.flaps.height - 0.06, c.hole.bottom]),
    box('back-header', [-c.hole.halfWidth, c.hole.halfWidth], [c.hole.top, t.glassHeight]),
    // The wall above the flaps, on each side of the hole.
    box('left-back', [-w - 0.5, -c.hole.halfWidth], [c.flaps.height, t.glassHeight]),
    box('right-back', [c.hole.halfWidth, w + 0.5], [c.flaps.height, t.glassHeight]),
    { name: 'front', surface: 'wall', center: [0, 0, t.frontZ + 0.5], half: [w, 2, 0.5], yaw: 0 },
    {
      name: 'glass',
      surface: 'glass',
      center: [0, t.glassHeight + 0.5, (t.backZ + t.frontZ) / 2],
      half: [w + 0.5, 0.5, (t.frontZ - t.backZ) / 2 + 0.5],
      yaw: 0,
    },
  ];
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'left' : 'right';
    boxes.push(
      wallBetween(`${side}-side`, [s * w, pocketZ], [s * w, t.taperZ], c),
      wallBetween(`${side}-taper`, [s * w, t.taperZ], [s * t.drainHalfWidth, t.drainZ], c),
      { name: `${side}-trough`, surface: 'wall', center: [s * (t.drainHalfWidth + 0.5), 0, (t.drainZ + t.frontZ) / 2 + 0.05], half: [0.5, 2, (t.frontZ - t.drainZ) / 2 + 0.05], yaw: 0 },
    );
  }
  return boxes;
}

type Point = [number, number, number];

/**
 * The ramp as two solid convex pieces, each a list of corners: a flat wedge,
 * then a slanted back under the lip, so a ball rolling home from the outfield
 * slides off to the side instead of resting against the ramp.
 */
export function rampPieces(c: Config): Point[][] {
  const { footZ, lipZ, height, halfWidth: w } = c.ramp;
  const back = height * 0.6;
  const tail = lipZ - w * 1.4;
  return [
    [[-w, 0, footZ], [w, 0, footZ], [-w, 0, lipZ], [w, 0, lipZ], [-w, height, lipZ], [w, height, lipZ]],
    [[-w, 0, lipZ], [w, 0, lipZ], [-w, back, lipZ], [w, back, lipZ], [w, 0, tail], [w, back, tail]],
  ];
}

export interface Flap {
  /** Bases the flap is worth; 0 is an out. */
  bases: 0 | 1 | 2 | 3;
  x0: number;
  x1: number;
}

export function buildFlaps(c: Config): Flap[] {
  const w = c.table.halfWidth;
  const step = (2 * w) / c.flaps.values.length;
  return c.flaps.values.map((v, i) => ({ bases: v as Flap['bases'], x0: -w + i * step, x1: -w + (i + 1) * step }));
}
