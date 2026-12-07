import { NAME_DAMAGE, type ChipSpec } from "./chips";
import { between, createRandom, type Random } from "./wind";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type PieceKind = "slab" | "shard" | "crumb";

export interface PieceSpec {
  letter: number;
  anchor: number;
  kind: PieceKind;
  dx: number;
  dz: number;
  radius: number;
  stretch: Vec3;
  shape: number;
  face: number;
  yaw: number;
}

export interface PieceKindSpec {
  count: readonly [number, number];
  radius: readonly [number, number];
  relative: boolean;
  spread: number;
  reach: number;
}

export const PIECE_SHAPES = 5;

export const PIECE_KINDS: Readonly<Record<PieceKind, PieceKindSpec>> = {
  slab: { count: [1, 1], radius: [0.42, 0.58], relative: true, spread: 1, reach: 1 },
  shard: { count: [2, 4], radius: [0.1, 0.2], relative: true, spread: 1.4, reach: 1.25 },
  crumb: { count: [3, 6], radius: [0.004, 0.011], relative: false, spread: 2, reach: 1.6 },
};

export const PIECE_FALL = {
  spread: [0.05, 0.22] as const,
  reach: [0.05, 0.38] as const,
  clear: 0.012,
};

function count(random: Random, range: readonly [number, number]): number {
  return range[0] + Math.floor(random() * (range[1] - range[0] + 1));
}

export function planPieces(
  chars: ReadonlyArray<string>,
  unitsPerEm: number,
  damage: Readonly<Record<string, ReadonlyArray<ChipSpec>>> = NAME_DAMAGE,
): PieceSpec[] {
  const pieces: PieceSpec[] = [];
  chars.forEach((char, letter) => {
    (damage[char] ?? []).forEach((chip) => {
      const random = createRandom(chip.seed * 7919 + letter * 104729 + 17);
      const fall = Math.min(1, Math.max(0, chip.y / unitsPerEm));
      const spread = PIECE_FALL.spread[0] + (PIECE_FALL.spread[1] - PIECE_FALL.spread[0]) * fall;
      const reach = PIECE_FALL.reach[0] + (PIECE_FALL.reach[1] - PIECE_FALL.reach[0]) * fall;
      (Object.keys(PIECE_KINDS) as PieceKind[]).forEach((kind) => {
        const spec = PIECE_KINDS[kind];
        const n = count(random, spec.count);
        for (let i = 0; i < n; i++) {
          const radius = between(random, spec.radius) * (spec.relative ? chip.size : 1);
          const dz = radius + PIECE_FALL.clear + random() * reach * spec.reach;
          pieces.push({
            letter,
            anchor: chip.x,
            kind,
            dx: (random() - 0.5) * 2 * spread * spec.spread,
            dz,
            radius,
            stretch: {
              x: between(random, [0.85, 1.15]),
              y: between(random, [0.85, 1.15]),
              z: between(random, [0.85, 1.15]),
            },
            shape: Math.floor(random() * PIECE_SHAPES),
            face: Math.floor(random() * 4),
            yaw: random() * Math.PI * 2,
          });
        }
      });
    });
  });
  return pieces;
}

export interface Plane {
  normal: Vec3;
  offset: number;
}

export const CHUNK = {
  extent: { x: [0.8, 1] as const, y: [0.38, 0.62] as const, z: [0.6, 0.9] as const },
  cuts: [3, 5] as const,
  depth: [0.08, 0.38] as const,
  scatter: 0.5,
  epsilon: 1e-6,
};

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

export function chunkPlanes(seed: number): Plane[] {
  const random = createRandom(seed);
  const ex = between(random, CHUNK.extent.x);
  const ey = between(random, CHUNK.extent.y);
  const ez = between(random, CHUNK.extent.z);
  const planes: Plane[] = [
    { normal: { x: 1, y: 0, z: 0 }, offset: ex },
    { normal: { x: -1, y: 0, z: 0 }, offset: ex },
    { normal: { x: 0, y: 1, z: 0 }, offset: ey },
    { normal: { x: 0, y: -1, z: 0 }, offset: ey },
    { normal: { x: 0, y: 0, z: 1 }, offset: ez },
    { normal: { x: 0, y: 0, z: -1 }, offset: ez },
  ];
  const main = normalize({ x: random() * 2 - 1, y: random() * 2 - 1, z: random() * 2 - 1 });
  const cuts = count(random, CHUNK.cuts);
  for (let i = 0; i < cuts; i++) {
    const normal = normalize({
      x: main.x + (random() * 2 - 1) * CHUNK.scatter,
      y: main.y + (random() * 2 - 1) * CHUNK.scatter,
      z: main.z + (random() * 2 - 1) * CHUNK.scatter,
    });
    const span = Math.abs(normal.x) * ex + Math.abs(normal.y) * ey + Math.abs(normal.z) * ez;
    planes.push({ normal, offset: span * between(random, CHUNK.depth) });
  }
  return planes;
}

export function chunkPoints(planes: ReadonlyArray<Plane>): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i < planes.length; i++) {
    for (let j = i + 1; j < planes.length; j++) {
      for (let k = j + 1; k < planes.length; k++) {
        const a = planes[i];
        const b = planes[j];
        const c = planes[k];
        const bc = cross(b.normal, c.normal);
        const det = dot(a.normal, bc);
        if (Math.abs(det) < CHUNK.epsilon) continue;
        const ca = cross(c.normal, a.normal);
        const ab = cross(a.normal, b.normal);
        const p = {
          x: (a.offset * bc.x + b.offset * ca.x + c.offset * ab.x) / det,
          y: (a.offset * bc.y + b.offset * ca.y + c.offset * ab.y) / det,
          z: (a.offset * bc.z + b.offset * ca.z + c.offset * ab.z) / det,
        };
        if (!planes.every((plane) => dot(plane.normal, p) <= plane.offset + 1e-4)) continue;
        if (points.some((q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 1e-4)) continue;
        points.push(p);
      }
    }
  }
  return points;
}

export function isCarvedFace(normal: Vec3): boolean {
  return Math.max(Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)) > 0.9999;
}
