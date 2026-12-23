import * as THREE from 'three';
import type { Config } from '../config';

/** All artwork is drawn here in code, so nothing is copied and nothing needs downloading. */
export const PAINT = {
  grass: '#0d7f69', grassDark: '#0b7561', dirt: '#eeb021', cream: '#f4ecd6', ink: '#14171a',
  red: '#d6372b', navy: '#1f3f77', teal: '#0b6f5e', skin: '#e2a77a', cabinet: '#e9dc9c', rail: '#62ad2c',
};
export const DISPLAY = '"Avenir Next Condensed", "Arial Narrow", "Helvetica Neue", sans-serif';

type G = CanvasRenderingContext2D;

export function canvas(w: number, h: number): [HTMLCanvasElement, G] {
  const cv = document.createElement('canvas');
  cv.width = Math.round(w);
  cv.height = Math.round(h);
  return [cv, cv.getContext('2d')!];
}

export function texture(cv: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A small repeatable random source, so the artwork looks the same every time. */
function seeded(a: number) {
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}

export interface Pose {
  /** Angles in radians from straight down; positive swings toward the way the player faces. Each limb is [upper, lower]. */
  legs: [[number, number], [number, number]];
  arms: [[number, number], [number, number]];
  lean: number;
}

export const POSES = {
  ready: { legs: [[0.45, -0.15], [-0.35, -0.2]], arms: [[0.7, 1.6], [0.2, 1.2]], lean: 0.25 },
  reach: { legs: [[0.5, 0.1], [-0.5, -0.5]], arms: [[1.5, 1.7], [-0.7, -0.2]], lean: 0.2 },
  stand: { legs: [[0.12, 0.05], [-0.15, -0.1]], arms: [[0.25, 0.6], [-0.2, 0.2]], lean: 0.02 },
  batting: { legs: [[0.4, 0], [-0.4, -0.1]], arms: [[1.5, 2.6], [1.2, 2.5]], lean: 0.08 },
} satisfies Record<string, Pose>;

export function runPose(phase: number): Pose {
  const leg = (p: number): [number, number] => {
    const thigh = Math.sin(p) * 0.95 + 0.15;
    return [thigh, thigh - 0.35 - 1.1 * Math.max(0, Math.cos(p))];
  };
  const arm = (p: number): [number, number] => [Math.sin(p) * 0.9, Math.sin(p) * 0.9 + 1.4];
  return { legs: [leg(phase), leg(phase + Math.PI)], arms: [arm(phase + Math.PI), arm(phase)], lean: 0.24 };
}

/** Draws a player about 100 units tall, facing right, with feet near (0, 0). */
export function drawPlayer(g: G, pose: Pose, kit: { cap: string; trim: string }, extra: 'glove' | 'bat' | null = null) {
  const hip = { x: 0, y: -44 };
  const neck = { x: Math.sin(pose.lean) * 30, y: -44 - Math.cos(pose.lean) * 30 };
  const joint = (p: { x: number; y: number }, a: number, len: number) => ({ x: p.x + Math.sin(a) * len, y: p.y + Math.cos(a) * len });
  const line = (pts: { x: number; y: number }[], width: number, color: string) => {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  };
  const outlined = (pts: { x: number; y: number }[], width: number, color: string) => {
    line(pts, width + 4, PAINT.ink);
    line(pts, width, color);
  };
  const leg = ([a, b]: [number, number]) => {
    const knee = joint(hip, a, 23);
    const foot = joint(knee, b, 21);
    outlined([hip, knee, foot], 10, PAINT.cream);
    line([joint(knee, b, 11), foot], 8, kit.trim);
    outlined([foot, { x: foot.x + 7, y: foot.y + 1 }], 6, PAINT.ink);
  };
  const shoulder = { x: neck.x, y: neck.y + 5 };
  const hand = ([a, b]: [number, number]) => joint(joint(shoulder, a, 15), b, 14);
  const arm = (angles: [number, number]) => {
    const elbow = joint(shoulder, angles[0], 15);
    outlined([shoulder, elbow, hand(angles)], 7, kit.trim);
    outlined([hand(angles), hand(angles)], 6, PAINT.skin);
  };
  g.save();
  g.lineCap = g.lineJoin = 'round';
  arm(pose.arms[1]);
  leg(pose.legs[1]);
  leg(pose.legs[0]);
  outlined([hip, neck], 19, PAINT.cream);
  line([{ x: hip.x - 7, y: hip.y - 1 }, { x: hip.x + 7, y: hip.y - 1 }], 4, kit.cap);
  if (extra === 'bat') {
    const h = hand(pose.arms[0]);
    outlined([h, { x: h.x - 9, y: h.y - 42 }], 6, '#a8642c');
  }
  arm(pose.arms[0]);
  if (extra === 'glove') {
    const h = hand(pose.arms[0]);
    outlined([h, { x: h.x + 2, y: h.y }], 12, '#8c4a24');
  }
  const head = { x: neck.x + 3, y: neck.y - 11 };
  outlined([head, head], 17, PAINT.skin);
  g.beginPath();
  g.arc(head.x, head.y - 1, 10, Math.PI, 0);
  g.closePath();
  g.fillStyle = kit.cap;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = PAINT.ink;
  g.stroke();
  outlined([{ x: head.x + 8, y: head.y - 2 }, { x: head.x + 14, y: head.y - 1 }], 2, kit.cap);
  g.restore();
}

export const HOME_KIT = { cap: PAINT.red, trim: PAINT.red };
const AWAY_KIT = { cap: PAINT.navy, trim: PAINT.navy };

export const RUN_FRAMES = 8;
/** Runner animation: one standing frame, then a running cycle. Frames are square. */
export function runnerSheet() {
  const size = 256;
  const [cv, g] = canvas(size * (RUN_FRAMES + 1), size);
  for (let i = 0; i <= RUN_FRAMES; i++) {
    g.save();
    g.translate(size * (i + 0.5), size * 0.92);
    g.scale(2.1, 2.1);
    drawPlayer(g, i === 0 ? POSES.stand : runPose(((i - 1) / RUN_FRAMES) * Math.PI * 2), HOME_KIT);
    g.restore();
  }
  return texture(cv);
}

/** Playfield areas and lamps, in table units, shared by the paint and the lights. */
export const FIELD = {
  first: [2.05, 0] as const,
  second: [0, -2.8] as const,
  third: [-2.05, 0] as const,
  strikes: [-2.32, -1.98, -1.64].map((x) => [x, 1.72] as const),
  outs: [1.64, 1.98, 2.32].map((x) => [x, 1.72] as const),
};

/** The painted playfield, covering x -w to w and z from `z0` to `z1`. */
export function playfield(c: Config, w: number, z0: number, z1: number) {
  const px = 2048 / (2 * w);
  const [cv, g] = canvas(2048, (z1 - z0) * px);
  g.scale(px, px);
  g.translate(w, -z0);
  g.lineJoin = g.lineCap = 'round';
  const home = c.table.plate;
  const mound = c.table.mound;

  g.fillStyle = PAINT.grass;
  g.fillRect(-w, z0, 2 * w, z1 - z0);
  g.fillStyle = PAINT.grassDark;
  for (let z = z0; z < z1; z += 1) g.fillRect(-w, z, 2 * w, 0.5);
  g.fillStyle = '#101214'; // the pocket behind the flaps
  g.fillRect(-w, z0, 2 * w, c.table.backZ - 0.02 - z0);

  const diamond = () => {
    g.beginPath();
    g.moveTo(home.x, home.z);
    for (const [x, z] of [FIELD.first, FIELD.second, FIELD.third]) g.lineTo(x, z);
    g.closePath();
  };
  const disc = (x: number, z: number, r: number, fill: string) => {
    g.beginPath();
    g.arc(x, z, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  // Black keyline first, then the dirt on top, so the outlines join up.
  for (const [grow, color] of [[0.045, PAINT.ink], [0, PAINT.dirt]] as const) {
    diamond();
    g.lineWidth = 0.72 + grow * 2;
    g.strokeStyle = color;
    g.stroke();
    disc(home.x, home.z, 1.2 + grow, color);
    disc(mound.x, mound.z, 0.62 + grow, color);
    for (const [x, z] of [FIELD.first, FIELD.third]) disc(x, z, 0.52 + grow, color);
  }
  // Speckled dirt.
  const rnd = seeded(5);
  g.save();
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(90,50,0,0.05)' : 'rgba(255,255,255,0.05)';
    const r = 0.006 + rnd() * 0.02;
    g.fillRect(-w + rnd() * 2 * w, z0 + rnd() * (z1 - z0), r, r);
  }
  g.restore();

  g.strokeStyle = PAINT.cream;
  g.lineWidth = 0.055;
  for (const [x, z] of [FIELD.first, FIELD.third]) {
    const k = w / Math.abs(x);
    g.beginPath();
    g.moveTo(home.x, home.z);
    g.lineTo(x * k, home.z + (z - home.z) * k);
    g.stroke();
  }
  g.lineWidth = 0.035;
  for (const s of [-1, 1]) g.strokeRect(s * 0.62 - 0.27, home.z - 0.5, 0.54, 0.95);
  const plaque = (pts: (readonly [number, number])[]) => {
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
    g.closePath();
    g.fillStyle = PAINT.cream;
    g.fill();
    g.lineWidth = 0.03;
    g.strokeStyle = PAINT.ink;
    g.stroke();
  };
  for (const [x, z] of [FIELD.first, FIELD.third]) plaque([[x, z - 0.24], [x + 0.24, z], [x, z + 0.24], [x - 0.24, z]]);
  plaque([[-0.21, home.z - 0.2], [0.21, home.z - 0.2], [0.21, home.z + 0.05], [0, home.z + 0.25], [-0.21, home.z + 0.05]]);
  disc(mound.x, mound.z, 0.19, PAINT.ink);

  const player = (x: number, z: number, pose: Pose, flip = false, size = 0.0072, kit = AWAY_KIT, extra: 'glove' | 'bat' | null = 'glove') => {
    g.save();
    g.translate(x, z);
    g.fillStyle = 'rgba(10,20,20,0.35)';
    g.beginPath();
    g.ellipse(flip ? -0.08 : 0.08, 0.02, 0.27, 0.05, 0, 0, Math.PI * 2);
    g.fill();
    g.scale(flip ? -size : size, size);
    drawPlayer(g, pose, kit, extra);
    g.restore();
  };
  player(-2.2, -3.4, POSES.ready);
  player(2.2, -3.4, POSES.ready, true);
  player(-1.05, -3.75, POSES.reach, true);
  player(-1.25, -1.75, POSES.ready);
  player(1.3, -1.65, POSES.reach, true);
  player(-2.35, -0.75, POSES.stand);
  player(2.4, -0.75, POSES.stand, true);
  player(0.62, -0.95, POSES.reach, true, 0.0066);
  player(-1.5, 3.35, POSES.batting, false, 0.0085, HOME_KIT, 'bat');

  const word = (text: string, x: number, z: number, size: number, color: string) => {
    g.font = `italic 800 ${size}px ${DISPLAY}`;
    g.textAlign = 'center';
    g.lineWidth = size * 0.16;
    g.strokeStyle = PAINT.ink;
    g.strokeText(text, x, z);
    g.fillStyle = color;
    g.fillText(text, x, z);
  };
  word('STRIKES', -1.98, 1.42, 0.3, PAINT.cream);
  word('OUTS', 1.98, 1.42, 0.3, PAINT.cream);
  word('DINGER', 1.45, -3.95, 0.34, PAINT.dirt);
  word('ALLEY', 1.45, -3.62, 0.34, PAINT.cream);
  for (const [x, z] of [...FIELD.strikes, ...FIELD.outs]) disc(x, z, 0.145, PAINT.ink);
  return texture(cv);
}

/** Speckled cabinet paint. */
export function speckle(base: string, dots: string, count: number) {
  const [cv, g] = canvas(512, 512);
  const rnd = seeded(11);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = dots;
  for (let i = 0; i < count; i++) {
    g.globalAlpha = 0.25 + rnd() * 0.6;
    g.beginPath();
    g.ellipse(rnd() * 512, rnd() * 512, 0.6 + rnd() * 1.9, 0.6 + rnd() * 1.3, rnd() * 3, 0, 7);
    g.fill();
  }
  const t = texture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Fine streaks for brushed steel, used as roughness. */
export function brushed() {
  const [cv, g] = canvas(256, 256);
  const rnd = seeded(3);
  for (let y = 0; y < 256; y++) {
    const v = 120 + rnd() * 60;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, y, 256, 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Faint wear on the ball, so you can see it spin. */
export function scuffs() {
  const [cv, g] = canvas(512, 256);
  const rnd = seeded(21);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(70,75,85,${0.1 + rnd() * 0.3})`;
    g.lineWidth = 0.6 + rnd() * 2;
    const [x, y, a, l] = [rnd() * 512, rnd() * 256, rnd() * 6.3, 5 + rnd() * 34];
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return texture(cv);
}

/** Front of a flap. */
export function flapFace(name: string, aspect: number) {
  const [cv, g] = canvas(512, 512 / aspect);
  const [w, h] = [cv.width, cv.height];
  const out = name === 'OUT';
  g.fillStyle = out ? '#7d1f1a' : PAINT.teal;
  g.fillRect(0, 0, w, h);
  g.beginPath(); // pennant
  g.moveTo(14, h * 0.17);
  g.lineTo(w - 14, h * 0.17);
  g.lineTo(w - 40, h * 0.5);
  g.lineTo(w - 14, h * 0.83);
  g.lineTo(14, h * 0.83);
  g.lineTo(40, h * 0.5);
  g.closePath();
  g.fillStyle = out ? PAINT.cream : PAINT.dirt;
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = PAINT.ink;
  g.stroke();
  g.fillStyle = PAINT.ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 ${h * 0.5}px ${DISPLAY}`;
  g.fillText(name, w / 2, h * 0.52, w - 100);
  return texture(cv);
}

/** Night-game grandstand painted on the wall above the flaps, with the sign over the hole. */
export function grandstand(width: number, height: number, hole: { half: number; y0: number; y1: number }) {
  const px = 2048 / width;
  const [cv, g] = canvas(2048, height * px);
  const [w, h] = [cv.width, cv.height];
  const rnd = seeded(9);
  g.fillStyle = '#17305c';
  g.fillRect(0, 0, w, h);
  const shirts = [PAINT.red, PAINT.dirt, PAINT.cream, '#2f8f7d', '#4d6fb0', '#c96b3b'];
  for (let y = h * 0.34; y < h * 0.86; y += 17)
    for (let x = (y % 34) / 2; x < w; x += 17) {
      if (rnd() < 0.12) continue;
      const [cx, cy] = [x + rnd() * 5, y + rnd() * 5];
      g.fillStyle = shirts[Math.floor(rnd() * shirts.length)];
      g.beginPath();
      g.arc(cx, cy + 9, 7, Math.PI, 0);
      g.fill();
      g.fillStyle = rnd() < 0.6 ? PAINT.skin : '#8a5a3b';
      g.beginPath();
      g.arc(cx, cy, 4.4, 0, 7);
      g.fill();
    }
  g.fillStyle = PAINT.cream;
  for (let x = 0; x < w; x += 128) {
    g.fillRect(x + 60, h * 0.1, 7, h * 0.2);
    g.fillRect(x + 36, h * 0.07, 55, 22);
  }
  g.fillStyle = PAINT.teal;
  g.fillRect(0, h * 0.86, w, h * 0.14);
  g.fillStyle = PAINT.dirt;
  g.fillRect(0, h * 0.855, w, 6);
  const cx = w / 2;
  const top = h - hole.y1 * px;
  g.fillStyle = PAINT.red;
  g.strokeStyle = PAINT.cream;
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(cx - (hole.half + 0.17) * px, top - 0.34 * px, (hole.half + 0.17) * 2 * px, h, 22);
  g.fill();
  g.stroke();
  g.fillStyle = PAINT.cream;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `italic 800 ${0.23 * px}px ${DISPLAY}`;
  g.fillText('HOME RUN', cx, top - 0.16 * px, (hole.half + 0.1) * 2 * px);
  g.clearRect(cx - hole.half * px, top, hole.half * 2 * px, (hole.y1 - hole.y0) * px + 4);
  return texture(cv);
}

/** Printed instruction card. */
export function card(title: string, lines: [string, string][]) {
  const [cv, g] = canvas(640, 400);
  g.fillStyle = '#f6f3ea';
  g.fillRect(0, 0, 640, 400);
  g.strokeStyle = PAINT.ink;
  g.lineWidth = 4;
  g.strokeRect(14, 14, 612, 372);
  g.fillStyle = PAINT.ink;
  g.textAlign = 'center';
  g.font = `800 54px ${DISPLAY}`;
  g.fillText(title, 320, 84, 580);
  g.font = `600 40px ${DISPLAY}`;
  lines.forEach(([a, b], i) => {
    const y = 158 + i * 58;
    g.textAlign = b ? 'left' : 'center';
    g.fillText(a, b ? 44 : 320, y, 400);
    g.textAlign = 'right';
    if (b) g.fillText(b, 596, y, 240);
  });
  return texture(cv);
}

export function carpet() {
  const [cv, g] = canvas(512, 512);
  const rnd = seeded(33);
  g.fillStyle = '#15131f';
  g.fillRect(0, 0, 512, 512);
  g.lineWidth = 5;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = ['#1f1b30', '#18262f', '#291c28'][i % 3];
    g.beginPath();
    const [x, y] = [rnd() * 512, rnd() * 512];
    g.arc(x, y, 12 + rnd() * 26, rnd() * 6, rnd() * 6);
    g.stroke();
  }
  const t = texture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(7, 7);
  return t;
}
