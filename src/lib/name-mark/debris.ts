import {
  WIND,
  between,
  gustAt,
  windAt,
  type FloorBounds,
  type Random,
  type WindSpec,
} from "./wind";

export interface Scrap {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  spin: number;
  roll: number;
  rollRate: number;
  size: number;
  curl: number;
  grip: number;
  drag: number;
  heat: number;
  phase: number;
  seed: number;
  skew: number;
}

export interface ScrapPhysics {
  gravity: number;
  fall: number;
  airDrag: number;
  friction: number;
  hopRate: number;
  hopSpeed: readonly [number, number];
  tumble: readonly [number, number];
  settle: number;
  wobble: number;
  wander: number;
  rolling: number;
  rest: number;
  heatRise: number;
  heatFall: number;
  smoulder: number;
}

export interface ScrapSpec {
  size: readonly [number, number];
  curl: readonly [number, number];
  grip: readonly [number, number];
  drag: readonly [number, number];
  skew: readonly [number, number];
}

export const SCRAP_SPEC: ScrapSpec = {
  size: [0.05, 0.13],
  curl: [0.3, 5.2],
  grip: [0.3, 0.75],
  drag: [1.8, 3.4],
  skew: [0.25, 0.7],
};

export const SCRAP_PHYSICS: ScrapPhysics = {
  gravity: 19.6,
  fall: 3.2,
  airDrag: 3.8,
  friction: 0.7,
  hopRate: 1.1,
  hopSpeed: [0.9, 2.2],
  tumble: [8, 16],
  settle: 7,
  wobble: 1.4,
  wander: 0.3,
  rolling: 3.2,
  rest: 0.04,
  heatRise: 2.6,
  heatFall: 0.45,
  smoulder: 0.22,
};

const TAU = Math.PI * 2;

function placeInLane(scrap: Scrap, lane: FloorBounds, random: Random): void {
  scrap.z = lane.near + (lane.far - lane.near) * random();
}

export function rollRadius(scrap: Scrap): number {
  return scrap.size / Math.max(scrap.curl, 1e-3);
}

export function rolls(scrap: Scrap, physics: ScrapPhysics = SCRAP_PHYSICS): boolean {
  return scrap.curl >= physics.rolling;
}

export function emberGlow(scrap: Scrap, physics: ScrapPhysics = SCRAP_PHYSICS): number {
  return physics.smoulder + (1 - physics.smoulder) * scrap.heat;
}

export function scatterScraps(
  count: number,
  lane: FloorBounds,
  random: Random,
  spec: ScrapSpec = SCRAP_SPEC,
): Scrap[] {
  return Array.from({ length: count }, (_, i) => {
    const scrap: Scrap = {
      x: ((i + random() * 0.8) / count) * lane.width,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: random() * TAU,
      spin: 0,
      roll: random() < 0.25 ? Math.PI : 0,
      rollRate: 0,
      size: between(random, spec.size),
      curl: between(random, spec.curl),
      grip: between(random, spec.grip),
      drag: between(random, spec.drag),
      heat: random() * 0.5,
      phase: random() * TAU,
      seed: random(),
      skew: between(random, spec.skew) * (random() < 0.5 ? -1 : 1),
    };
    placeInLane(scrap, lane, random);
    return scrap;
  });
}

function settleRoll(scrap: Scrap, dt: number, physics: ScrapPhysics): void {
  const rest = Math.round(scrap.roll / Math.PI) * Math.PI;
  scrap.roll += (rest - scrap.roll) * Math.min(1, physics.settle * dt);
  scrap.rollRate = 0;
}

function slide(
  scrap: Scrap,
  wind: number,
  dt: number,
  physics: ScrapPhysics,
  random: Random,
): void {
  const moving = scrap.vx > 1e-4;
  if (moving || wind > scrap.grip) {
    const ax = scrap.drag * (wind - scrap.vx - scrap.grip * physics.friction);
    const next = scrap.vx + ax * dt;
    scrap.vx = next > 0 ? next : 0;
  } else {
    scrap.vx = 0;
  }
  if (rolls(scrap, physics) && scrap.vx > physics.rest) {
    scrap.roll -= ((scrap.vx * Math.cos(scrap.yaw)) / rollRadius(scrap)) * dt;
    const square = Math.round((scrap.yaw - scrap.skew) / Math.PI) * Math.PI + scrap.skew;
    scrap.yaw += (square - scrap.yaw) * Math.min(1, physics.settle * 0.5 * dt);
    scrap.spin *= Math.exp(-6 * dt);
  } else {
    settleRoll(scrap, dt, physics);
  }
  const strength = wind / scrap.grip - 1.5;
  if (strength > 0 && random() < physics.hopRate * strength * dt) {
    scrap.vy = between(random, physics.hopSpeed) * Math.min(1.4, wind / 1.2);
    scrap.rollRate = -between(random, physics.tumble);
  }
  scrap.spin += Math.sin(scrap.phase + scrap.x * 9) * scrap.vx * physics.wobble * dt;
}

function fly(scrap: Scrap, wind: number, dt: number, physics: ScrapPhysics): void {
  scrap.vx += physics.airDrag * (wind - scrap.vx) * dt;
  const terminal = physics.gravity / physics.fall;
  scrap.vy += (-physics.gravity - physics.fall * scrap.vy) * dt;
  scrap.vy = Math.max(scrap.vy, -terminal);
  scrap.roll += scrap.rollRate * dt;
  scrap.rollRate *= Math.exp(-0.8 * dt);
}

function warm(scrap: Scrap, gust: number, dt: number, physics: ScrapPhysics): void {
  const rate = gust > scrap.heat ? physics.heatRise : physics.heatFall;
  scrap.heat += (gust - scrap.heat) * Math.min(1, rate * dt);
}

export function stepScrap(
  scrap: Scrap,
  t: number,
  dt: number,
  lane: FloorBounds,
  random: Random,
  spec: WindSpec = WIND,
  physics: ScrapPhysics = SCRAP_PHYSICS,
): void {
  const wind = windAt(spec, scrap.x, t);
  warm(scrap, gustAt(spec, scrap.x, t), dt, physics);
  const grounded = scrap.y <= 0 && scrap.vy <= 0;
  if (grounded) {
    scrap.y = 0;
    scrap.vy = 0;
    slide(scrap, wind, dt, physics, random);
  } else {
    fly(scrap, wind, dt, physics);
  }

  scrap.x += scrap.vx * dt;
  scrap.y += scrap.vy * dt;
  if (scrap.y < 0) {
    scrap.y = 0;
    scrap.vy = 0;
    scrap.vx *= 0.6;
  }
  scrap.yaw += scrap.spin * dt;
  scrap.spin *= Math.exp(-1.8 * dt);

  scrap.vz += (random() - 0.5) * physics.wander * scrap.vx * dt;
  scrap.vz *= Math.exp(-2 * dt);
  scrap.z += scrap.vz * dt;
  if (scrap.z < lane.near || scrap.z > lane.far) {
    scrap.z = Math.min(lane.far, Math.max(lane.near, scrap.z));
    scrap.vz = 0;
  }

  if (scrap.x - scrap.size > lane.width) {
    scrap.x = -scrap.size * (1 + random());
    scrap.y = 0;
    scrap.vy = 0;
    scrap.vx = wind * 0.4;
    scrap.roll = random() < 0.25 ? Math.PI : 0;
    scrap.rollRate = 0;
    scrap.yaw = random() * TAU;
    scrap.heat = random() * 0.5;
    placeInLane(scrap, lane, random);
  }
}
