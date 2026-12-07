import { closestOnPath, lerp, nearestIndex, signedArea, type Vec2 } from "./contour";
import { createRandom, type Random } from "./wind";

export interface ChipSpec {
  x: number;
  y: number;
  size: number;
  seed: number;
}

export interface Fracture {
  path: Vec2[];
  restore: Vec2[];
  inward: Vec2;
  size: number;
  scoop: number;
  relief: number[];
}

export interface ChippedContour {
  points: Vec2[];
  fracture: Fracture | null;
}

export const NAME_DAMAGE: Readonly<Record<string, ReadonlyArray<ChipSpec>>> = {
  m: [
    { x: 78, y: 1118, size: 0.1, seed: 11 },
    { x: 1806, y: 0, size: 0.05, seed: 12 },
    { x: 1300, y: 1128, size: 0.05, seed: 13 },
  ],
  z: [
    { x: 1052, y: 1118, size: 0.13, seed: 21 },
    { x: 90, y: 0, size: 0.055, seed: 22 },
  ],
  w: [
    { x: -4, y: 1118, size: 0.1, seed: 31 },
    { x: 1468, y: 0, size: 0.05, seed: 32 },
    { x: 1346, y: 1118, size: 0.045, seed: 33 },
  ],
  a: [
    { x: 1096, y: 0, size: 0.055, seed: 41 },
    { x: 60, y: 140, size: 0.05, seed: 42 },
  ],
  k: [
    { x: 480, y: 1490, size: 0.14, seed: 51 },
    { x: 1216, y: 1118, size: 0.07, seed: 52 },
    { x: 1226, y: 0, size: 0.05, seed: 53 },
  ],
  h: [
    { x: 78, y: 1490, size: 0.11, seed: 61 },
    { x: 1204, y: 0, size: 0.05, seed: 62 },
  ],
  e: [
    { x: 1030, y: 960, size: 0.09, seed: 71 },
    { x: 60, y: 420, size: 0.045, seed: 72 },
  ],
};

export function roughen(
  path: ReadonlyArray<Vec2>,
  inward: Vec2,
  random: Random,
  scale = 1,
): Vec2[] {
  const out: Vec2[] = [path[0]];
  for (let i = 0; i < path.length - 1; i++) {
    const p = path[i];
    const q = path[i + 1];
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    const edge = i === 0 || i === path.length - 2;
    const push = (edge ? random() * 0.22 : (random() - 0.4) * 0.3) * scale;
    const mid = lerp(p, q, 0.35 + random() * 0.3);
    out.push({ x: mid.x + inward.x * push * length, y: mid.y + inward.y * push * length }, q);
  }
  return out;
}

interface Walk {
  point: Vec2;
  stop: number;
  removed: Vec2[];
}

function walk(points: ReadonlyArray<Vec2>, from: number, reach: number, step: 1 | -1): Walk {
  const n = points.length;
  let index = from;
  let travelled = 0;
  const removed: Vec2[] = [points[from]];
  for (let guard = 0; guard < n - 2; guard++) {
    const next = (index + step + n) % n;
    const seg = Math.hypot(points[next].x - points[index].x, points[next].y - points[index].y);
    if (travelled + seg >= reach) {
      const t = seg > 0 ? (reach - travelled) / seg : 0;
      return { point: lerp(points[index], points[next], t), stop: next, removed };
    }
    travelled += seg;
    index = next;
    removed.push(points[index]);
  }
  return { point: points[index], stop: (index + step + n) % n, removed };
}

export function chipContour(
  points: ReadonlyArray<Vec2>,
  spec: ChipSpec,
  unitsPerEm: number,
  random: Random = createRandom(spec.seed),
): ChippedContour {
  const n = points.length;
  if (n < 4) return { points: [...points], fracture: null };
  const size = spec.size * unitsPerEm;
  const at = nearestIndex(points, spec);
  if (Math.hypot(points[at].x - spec.x, points[at].y - spec.y) > size) {
    return { points: [...points], fracture: null };
  }
  const back = walk(points, at, size * (0.7 + random() * 0.5), -1);
  const ahead = walk(points, at, size * (0.7 + random() * 0.5), 1);
  if (back.stop === ahead.stop || back.removed.length + ahead.removed.length >= n - 2) {
    return { points: [...points], fracture: null };
  }
  const a = back.point;
  const b = ahead.point;
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord <= 0) return { points: [...points], fracture: null };
  const dir = { x: (b.x - a.x) / chord, y: (b.y - a.y) / chord };
  const inward = signedArea(points) > 0 ? { x: -dir.y, y: dir.x } : { x: dir.y, y: -dir.x };
  const count = 3 + Math.floor(random() * 3);
  const primary: Vec2[] = [a];
  for (let i = 1; i <= count; i++) {
    const t = Math.min(0.9, Math.max(0.1, i / (count + 1) + (random() - 0.5) * 0.16));
    const base = lerp(a, b, t);
    const ends = Math.min(1, Math.min(t, 1 - t) / 0.18);
    const depth = size * (0.12 + 0.38 * random()) * ends;
    const slide = (random() - 0.5) * size * 0.18;
    primary.push({
      x: base.x + inward.x * depth + dir.x * slide,
      y: base.y + inward.y * depth + dir.y * slide,
    });
  }
  primary.push(b);
  const path = roughen(roughen(primary, inward, random), inward, random, 0.45);
  const original = [a, ...[...back.removed].reverse(), ...ahead.removed.slice(1), b];
  const restore = path.map((p, i) =>
    i === 0 || i === path.length - 1 ? p : closestOnPath(original, p),
  );
  const kept: Vec2[] = [];
  for (let i = ahead.stop; ; i = (i + 1) % n) {
    kept.push(points[i]);
    if (i === back.stop) break;
  }
  return {
    points: [...kept, ...path],
    fracture: {
      path,
      restore,
      inward,
      size,
      scoop: size * fractureScoop(spec.size),
      relief: Array.from({ length: RELIEF_GRID.across * RELIEF_GRID.deep }, () => random() * 2 - 1),
    },
  };
}

export const FRACTURE_SCOOP = { flake: 1.1, break: 1.7, threshold: 0.09 };

export const RELIEF_GRID = { across: 10, deep: 5 };

export function fractureScoop(sizeEm: number): number {
  return sizeEm >= FRACTURE_SCOOP.threshold ? FRACTURE_SCOOP.break : FRACTURE_SCOOP.flake;
}
