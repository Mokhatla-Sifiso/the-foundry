import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { gaussian, hash, noise, percentile, rank, smoothstep } from "./raster";

const SEEDS = "scripts/statue-cracks.json";
const OUTPUT = "public/img/statue-crack-light.webp";
const SOLID = 0.9;
const INSET = 4;
const DEPTH = { radius: 5, smooth: 0.7, floor: 4, least: 22, quantile: 0.9, curve: 1.3 };
const CHANNEL = { inner: 1.2, outer: 4.5, thread: 1.4, floor: 0.32 };
const TAPER = { reach: 26, share: 0.35, joined: 4 };
const FLICKER = { period: 44, depth: 0.4 };
const SOFTEN = 0.75;
const HOLE = { edge: 4, spill: 9, spread: 0.6 };
const HALOS = [
  { sigma: 1.8, weight: 0.55 },
  { sigma: 6, weight: 0.3 },
  { sigma: 18, weight: 0.13 },
] as const;
const NORMALISE_PERCENTILE = 0.995;
const CORE_GAIN = 0.95;
const HOT_RGB = [255, 214, 160] as const;
const WARM_RGB = [255, 146, 70] as const;
const POOL_RGB = [255, 112, 34] as const;

type Point = [number, number];

interface Crack {
  name: string;
  points: Point[];
}

interface Hole {
  name: string;
  core: Point;
  reach: number;
  strength: number;
  outline: Point[];
}

interface CrackSeeds {
  source: string;
  width: number;
  height: number;
  cracks: Crack[];
  holes: Hole[];
}

interface Channel {
  distance: Float32Array;
  lift: Float32Array;
  owner: Int16Array;
}

function isPoint(value: unknown): value is Point {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
}

function isCrack(value: unknown): value is Crack {
  if (typeof value !== "object" || value === null) return false;
  const c = value as Partial<Crack>;
  return (
    typeof c.name === "string" &&
    Array.isArray(c.points) &&
    c.points.length > 1 &&
    c.points.every(isPoint)
  );
}

function isHole(value: unknown): value is Hole {
  if (typeof value !== "object" || value === null) return false;
  const h = value as Partial<Hole>;
  return (
    typeof h.name === "string" &&
    isPoint(h.core) &&
    typeof h.reach === "number" &&
    h.reach > 0 &&
    typeof h.strength === "number" &&
    h.strength > 0 &&
    h.strength <= 1 &&
    Array.isArray(h.outline) &&
    h.outline.length > 2 &&
    h.outline.every(isPoint)
  );
}

function isCrackSeeds(value: unknown): value is CrackSeeds {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<CrackSeeds>;
  return (
    typeof v.source === "string" &&
    typeof v.width === "number" &&
    typeof v.height === "number" &&
    Array.isArray(v.cracks) &&
    v.cracks.every(isCrack) &&
    Array.isArray(v.holes) &&
    v.holes.every(isHole)
  );
}

function segmentDistance(px: number, py: number, a: Point, b: Point): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t =
    length > 0 ? Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / length)) : 0;
  return [Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy), t];
}

function polylineDistance(point: Point, points: Point[]): number {
  let best = Infinity;
  for (let j = 1; j < points.length; j++) {
    best = Math.min(best, segmentDistance(point[0], point[1], points[j - 1], points[j])[0]);
  }
  return best;
}

function isJoined(end: Point, crack: Crack, cracks: Crack[]): boolean {
  return cracks.some(
    (other) => other !== crack && polylineDistance(end, other.points) <= TAPER.joined,
  );
}

function channel(seeds: CrackSeeds): Channel {
  const { width, height } = seeds;
  const distance = new Float32Array(width * height).fill(Infinity);
  const lift = new Float32Array(width * height);
  const owner = new Int16Array(width * height).fill(-1);
  const pad = Math.ceil(CHANNEL.outer) + 1;
  seeds.cracks.forEach((crack, index) => {
    const { points } = crack;
    const along = [0];
    for (let j = 1; j < points.length; j++) {
      along.push(
        along[j - 1] + Math.hypot(points[j][0] - points[j - 1][0], points[j][1] - points[j - 1][1]),
      );
    }
    const total = along[along.length - 1];
    const fade = Math.min(TAPER.reach, total * TAPER.share);
    const openStart = !isJoined(points[0], crack, seeds.cracks);
    const openEnd = !isJoined(points[points.length - 1], crack, seeds.cracks);
    const phase = hash(index + 1) * 97;
    const strength = (s: number): number => {
      const head = openStart ? smoothstep(0, fade, s) : 1;
      const tail = openEnd ? smoothstep(0, fade, total - s) : 1;
      const vary = 1 - FLICKER.depth * noise(s / FLICKER.period + phase);
      return head * tail * vary;
    };
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1];
      const b = points[j];
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0])) - pad);
      const x1 = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0])) + pad);
      const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1])) - pad);
      const y1 = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1])) + pad);
      const span = along[j] - along[j - 1];
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const [d, t] = segmentDistance(x, y, a, b);
          const i = y * width + x;
          if (d < distance[i]) {
            distance[i] = d;
            lift[i] = strength(along[j - 1] + t * span);
            owner[i] = index;
          }
        }
      }
    }
  });
  return { distance, lift, owner };
}

function inside(x: number, y: number, outline: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function pools(seeds: CrackSeeds): Float32Array {
  const { width, height } = seeds;
  const out = new Float32Array(width * height);
  seeds.holes.forEach(({ core, reach, strength, outline }) => {
    const mask = new Float32Array(width * height);
    const xs = outline.map((p) => p[0]);
    const ys = outline.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (inside(x + 0.5, y + 0.5, outline)) mask[y * width + x] = 1;
      }
    }
    const soft = gaussian(mask, width, height, HOLE.edge);
    for (let i = 0; i < out.length; i++) {
      if (soft[i] < 1e-4) continue;
      const d = Math.hypot((i % width) - core[0], Math.floor(i / width) - core[1]) / reach;
      out[i] += strength * soft[i] * Math.exp(-d * d);
    }
  });
  return out;
}

function crackGlow(seeds: CrackSeeds, luma: Float32Array, inner: Float32Array): Float32Array {
  const { width, height } = seeds;
  const count = width * height;
  const closed = rank(
    rank(luma, width, height, DEPTH.radius, Math.max),
    width,
    height,
    DEPTH.radius,
    Math.min,
  );
  const smooth = gaussian(luma, width, height, DEPTH.smooth);
  const { distance, lift, owner } = channel(seeds);
  const depth = new Float32Array(count);
  for (let i = 0; i < count; i++) depth[i] = Math.max(0, closed[i] - smooth[i] - DEPTH.floor);
  const deepest = seeds.cracks.map((_, index) => {
    const own = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      if (owner[i] === index && distance[i] <= CHANNEL.inner) own[i] = depth[i];
    }
    return Math.max(DEPTH.least, percentile(own, DEPTH.quantile));
  });
  const raw = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    if (owner[i] < 0 || distance[i] >= CHANNEL.outer) continue;
    const glow = Math.min(1, depth[i] / deepest[owner[i]]) ** DEPTH.curve;
    const thread = CHANNEL.floor * (1 - smoothstep(0, CHANNEL.thread, distance[i]));
    const across = 1 - smoothstep(CHANNEL.inner, CHANNEL.outer, distance[i]);
    raw[i] = Math.max(glow * across, thread) * lift[i] * inner[i];
  }
  return gaussian(raw, width, height, SOFTEN);
}

function haloOf(core: Float32Array, width: number, height: number): Float32Array {
  const halo = new Float32Array(core.length);
  HALOS.forEach(({ sigma, weight }) => {
    const spread = gaussian(core, width, height, sigma);
    const scale = weight / percentile(spread, NORMALISE_PERCENTILE);
    for (let i = 0; i < core.length; i++) halo[i] += spread[i] * scale;
  });
  return halo;
}

async function main(): Promise<void> {
  const parsed: unknown = JSON.parse(await readFile(SEEDS, "utf8"));
  if (!isCrackSeeds(parsed)) throw new Error(`${SEEDS} is malformed`);
  const seeds = parsed;
  const { data, info } = await sharp(seeds.source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== seeds.width || info.height !== seeds.height) {
    throw new Error(
      `${seeds.source} is ${info.width}x${info.height}, seeds expect ${seeds.width}x${seeds.height}`,
    );
  }
  const { width, height } = info;
  const count = width * height;
  const luma = new Float32Array(count);
  const solid = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * info.channels;
    luma[i] = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
    solid[i] = data[o + 3] / 255 >= SOLID ? 1 : 0;
  }
  const inner = rank(solid, width, height, INSET, Math.min);
  const core = crackGlow(seeds, luma, inner);
  const halo = haloOf(core, width, height);
  const pool = pools(seeds);
  const spill = gaussian(pool, width, height, HOLE.spill);
  const out = Buffer.alloc(count * 4);
  for (let i = 0; i < count; i++) {
    const c = core[i] * CORE_GAIN;
    const h = halo[i];
    const p = pool[i] + spill[i] * HOLE.spread;
    const total = c + h + p;
    const alpha = Math.min(1, total) * (data[i * info.channels + 3] / 255);
    for (let k = 0; k < 3; k++) {
      const mixed = total > 1e-6 ? (c * HOT_RGB[k] + h * WARM_RGB[k] + p * POOL_RGB[k]) / total : 0;
      out[i * 4 + k] = Math.round(mixed);
    }
    out[i * 4 + 3] = Math.round(alpha * 255);
  }
  await sharp(out, { raw: { width, height, channels: 4 } })
    .webp({ quality: 92, alphaQuality: 100, effort: 6 })
    .toFile(OUTPUT);
  const lit = core.reduce((n, v) => n + (v > 0.05 ? 1 : 0), 0);
  console.log(
    `${OUTPUT}: ${seeds.cracks.length} cracks, ${seeds.holes.length} holes, ${lit} glowing pixels`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
