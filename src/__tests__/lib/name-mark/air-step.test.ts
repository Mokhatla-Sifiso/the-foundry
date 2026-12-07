import {
  AIR_LAYERS,
  AIR_PHYSICS,
  floorAt,
  type AirField,
  type AirGrain,
  type AirObstacle,
  type ObstacleProbe,
} from "@/lib/name-mark/air";
import { stepAir } from "@/lib/name-mark/air-step";
import { WIND, createRandom, windAt, type WindSpec } from "@/lib/name-mark/wind";

const FIELD: AirField = { width: 1440, height: 900, em: 260 };
const STEADY: WindSpec = { ...WIND, base: 1, gust: 0 };
const DT = 1 / 60;

function grain(overrides: Partial<AirGrain> = {}): AirGrain {
  return {
    x: 500,
    y: 600,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    carry: 1,
    phase: 0,
    mineral: 0,
    size: 0,
    ...overrides,
  };
}

function wall(face: number, route: Pick<ObstacleProbe, "ry" | "rz">, reach = 80): AirObstacle {
  const back = face + 50;
  return {
    reach,
    probe: (x, _y, _z, out) => {
      const distance = Math.max(face - x, x - back);
      if (distance > reach) return false;
      const nx = x < (face + back) / 2 ? -1 : 1;
      Object.assign(out, { distance, nx, ny: 0, nz: 0, ...route });
      return true;
    },
  };
}

function run(g: AirGrain, seconds: number, field: AirField, obstacle: AirObstacle | null): void {
  const random = createRandom(3);
  for (let i = 0; i < seconds * 60; i++) {
    stepAir(g, i * DT, DT, field, AIR_LAYERS.far, random, obstacle, STEADY);
  }
}

describe("stepAir", () => {
  it("lets a steady wind carry a grain downwind at its own carry", () => {
    const g = grain({ carry: 0.8 });
    run(g, 4, { ...FIELD, width: 1e7 }, null);
    expect(g.vx).toBeCloseTo(windAt(STEADY, g.x / FIELD.em, 0) * FIELD.em * 0.8, 0);
  });

  it("re-enters from the upwind edge after leaving the hero", () => {
    const random = createRandom(5);
    const g = grain({ x: FIELD.width * 1.2, vx: 100 });
    stepAir(g, 0, DT, FIELD, AIR_LAYERS.far, random, null, STEADY);
    expect(g.x).toBeLessThanOrEqual(0);
    expect(g.y).toBeLessThanOrEqual(floorAt(FIELD, g.z));
  });

  it("bounces a grain off the floor instead of letting it sink through", () => {
    const field = { ...FIELD, floor: 700 };
    const g = grain({ y: 705, vy: 120 });
    stepAir(g, 0, DT, field, AIR_LAYERS.far, createRandom(6), null, STEADY);
    expect(g.y).toBeLessThanOrEqual(700);
    expect(g.vy).toBeLessThan(0);
    expect(g.x).toBeGreaterThan(400);
  });

  it("wraps grains blown back past the upwind edge and holds them under the ceiling", () => {
    const g = grain({ x: -FIELD.width, y: 0, vy: -50 });
    stepAir(g, 0, DT, FIELD, AIR_LAYERS.far, createRandom(8), null, STEADY);
    expect(g.x).toBeGreaterThan(-FIELD.width);
    expect(g.y).toBeGreaterThanOrEqual(FIELD.height * AIR_PHYSICS.ceiling);
    expect(g.vy).toBeGreaterThanOrEqual(0);
  });

  it("never lets a grain through an obstacle", () => {
    const g = grain({ x: 400, y: 400 });
    const obstacle = wall(600, { ry: 0, rz: 0 });
    const random = createRandom(3);
    for (let i = 0; i < 180; i++) {
      stepAir(g, i * DT, DT, { ...FIELD, width: 1e7 }, AIR_LAYERS.far, random, obstacle, STEADY);
      expect(g.x).toBeLessThanOrEqual(600 + 1e-6);
    }
  });

  it("turns a grain up and over when the obstacle routes it over", () => {
    const g = grain({ x: 400, y: 400 });
    run(g, 2, { ...FIELD, width: 1e7 }, wall(600, { ry: -1, rz: 0 }));
    expect(g.y).toBeLessThan(330);
    expect(Math.abs(g.z)).toBeLessThan(1);
  });

  it("turns a grain down and under when the obstacle routes it under", () => {
    const g = grain({ x: 400, y: 300 });
    run(g, 2, { ...FIELD, width: 1e7, floor: 880 }, wall(600, { ry: 1, rz: 0 }));
    expect(g.y).toBeGreaterThan(370);
  });

  it("sends a grain around in front or behind when the obstacle routes it in depth", () => {
    const front = grain({ x: 400, y: 400, z: 5 });
    run(front, 2, { ...FIELD, width: 1e7 }, wall(600, { ry: 0, rz: 1 }));
    expect(front.z).toBeGreaterThan(80);
    const behind = grain({ x: 400, y: 400, z: -5 });
    run(behind, 2, { ...FIELD, width: 1e7 }, wall(600, { ry: 0, rz: -1 }));
    expect(behind.z).toBeLessThan(-80);
  });

  it("does not lift grains that pass beside an obstacle without heading into it", () => {
    const g = grain({ x: 660, y: 400, vx: 260 });
    run(g, 0.3, { ...FIELD, width: 1e7 }, wall(600, { ry: -1, rz: 0 }));
    expect(g.y).toBeGreaterThan(380);
    expect(g.z).toBe(0);
  });
});
