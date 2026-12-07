import {
  SAND_MINERALS,
  SAND_PHYSICS,
  isResting,
  pickMineral,
  sandDensity,
  scatterSand,
  stepSand,
  windProfile,
  type SandGrain,
} from "@/lib/name-mark/sand";
import { WIND, createRandom, type FloorBounds, type WindSpec } from "@/lib/name-mark/wind";

const FLOOR: FloorBounds = { width: 5, near: 0.03, far: 0.4 };
const CALM: WindSpec = { ...WIND, base: 0.1, gust: 0 };
const GALE: WindSpec = { ...WIND, base: 1.6, gust: 0 };
const DT = 1 / 60;

function grain(overrides: Partial<SandGrain> = {}): SandGrain {
  return {
    x: 1,
    y: 0,
    z: 0.2,
    vx: 0,
    vy: 0,
    vz: 0,
    threshold: 0.8,
    fine: false,
    phase: 0,
    ...overrides,
  };
}

describe("sandDensity", () => {
  it("stays between a light dusting and a full streak", () => {
    for (let x = 0; x < 6; x += 0.13) {
      for (let z = 0; z < 0.5; z += 0.031) {
        const d = sandDensity(x, z);
        expect(d).toBeGreaterThanOrEqual(0.15);
        expect(d).toBeLessThanOrEqual(1);
      }
    }
  });

  it("lies in streaks that vary across the floor", () => {
    const samples = Array.from({ length: 400 }, (_, i) => sandDensity(i * 0.07, (i % 13) * 0.03));
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.5);
  });
});

describe("windProfile", () => {
  it("is slowest at the floor and reaches full wind at the profile height", () => {
    expect(windProfile(1, 0, 0.08)).toBeCloseTo(0.3, 10);
    expect(windProfile(1, 0.08, 0.08)).toBe(1);
    expect(windProfile(1, 0.5, 0.08)).toBe(1);
    expect(windProfile(1, 0.02, 0.08)).toBeGreaterThan(0.3);
    expect(windProfile(1, -1, 0.08)).toBeCloseTo(0.3, 10);
  });
});

describe("scatterSand", () => {
  it("lays every grain at rest on the floor, inside its bounds", () => {
    const sand = scatterSand(800, FLOOR, createRandom(3));
    expect(sand).toHaveLength(800);
    sand.forEach((g) => {
      expect(isResting(g)).toBe(true);
      expect(g.x).toBeGreaterThanOrEqual(0);
      expect(g.x).toBeLessThanOrEqual(FLOOR.width);
      expect(g.z).toBeGreaterThanOrEqual(FLOOR.near);
      expect(g.z).toBeLessThanOrEqual(FLOOR.far);
      const range = g.fine ? SAND_PHYSICS.fineThreshold : SAND_PHYSICS.threshold;
      expect(g.threshold).toBeGreaterThanOrEqual(range[0]);
      expect(g.threshold).toBeLessThanOrEqual(range[1]);
    });
    const fines = sand.filter((g) => g.fine).length / sand.length;
    expect(fines).toBeGreaterThan(0.12);
    expect(fines).toBeLessThan(0.25);
  });

  it("is deterministic per seed", () => {
    expect(scatterSand(50, FLOOR, createRandom(9))).toEqual(
      scatterSand(50, FLOOR, createRandom(9)),
    );
  });
});

describe("stepSand", () => {
  it("leaves coarse sand still while the breeze is under its threshold", () => {
    const g = grain();
    const random = createRandom(1);
    for (let t = 0; t < 3; t += DT) stepSand(g, t, DT, FLOOR, random, CALM);
    expect(g).toEqual(grain());
  });

  it("creeps along the floor when the wind nears the threshold", () => {
    const g = grain({ threshold: 1.8 });
    const random = createRandom(2);
    for (let t = 0; t < 2; t += DT) stepSand(g, t, DT, FLOOR, random, GALE);
    expect(g.x).toBeGreaterThan(1);
    expect(g.y).toBe(0);
  });

  it("hops low and fast downwind in a gale, never into the floor", () => {
    const sand = Array.from({ length: 60 }, (_, i) => grain({ x: i * 0.05 }));
    const random = createRandom(4);
    let highest = 0;
    let airborne = 0;
    for (let t = 0; t < 1.5; t += DT) {
      sand.forEach((g) => {
        stepSand(g, t, DT, FLOOR, random, GALE);
        expect(g.y).toBeGreaterThanOrEqual(0);
        highest = Math.max(highest, g.y);
        if (!isResting(g)) airborne++;
      });
    }
    expect(airborne).toBeGreaterThan(0);
    expect(highest).toBeGreaterThan(0.005);
    expect(highest).toBeLessThan(0.15);
    const travelled = sand.reduce(
      (sum, g, i) => sum + ((g.x - i * 0.05 + FLOOR.width) % FLOOR.width),
      0,
    );
    expect(travelled / sand.length).toBeGreaterThan(0.2);
  });

  it("comes back to rest after a hop once the wind drops", () => {
    const g = grain({ y: 0.02, vy: 0.8, vx: 1 });
    const random = createRandom(5);
    for (let t = 0; t < 2; t += DT) stepSand(g, t, DT, FLOOR, random, CALM);
    expect(isResting(g)).toBe(true);
    expect(g.vx).toBe(0);
  });

  it("carries fine dust higher than the hopping sand, under the ceiling, then settles", () => {
    const fines = Array.from({ length: 40 }, (_, i) =>
      grain({ x: i * 0.1, fine: true, threshold: 0.2, phase: i }),
    );
    const random = createRandom(6);
    let highest = 0;
    for (let t = 0; t < 3; t += DT) {
      fines.forEach((g) => {
        stepSand(g, t, DT, FLOOR, random, GALE);
        highest = Math.max(highest, g.y);
        expect(g.y).toBeLessThanOrEqual(SAND_PHYSICS.ceiling);
      });
    }
    expect(highest).toBeGreaterThan(0.03);
    const still: WindSpec = { ...WIND, base: 0, gust: 0 };
    for (let t = 0; t < 12; t += DT) fines.forEach((g) => stepSand(g, t, DT, FLOOR, random, still));
    fines.forEach((g) => expect(isResting(g)).toBe(true));
  });

  it("wraps from the right edge and keeps inside the floor depth", () => {
    const g = grain({ x: FLOOR.width - 0.001, y: 0.01, vx: 1, vz: 5 });
    stepSand(g, 0, 0.1, FLOOR, createRandom(7), GALE);
    expect(g.x).toBeLessThan(0.2);
    expect(g.z).toBeLessThanOrEqual(FLOOR.far);
    const near = grain({ y: 0.01, vx: 1, vz: -5, z: FLOOR.near });
    stepSand(near, 0, 0.1, FLOOR, createRandom(8), GALE);
    expect(near.z).toBe(FLOOR.near);
    expect(near.vz).toBe(0);
  });
});

describe("pickMineral", () => {
  it("draws mineral indices in proportion to their shares", () => {
    const shares = SAND_MINERALS.reduce((sum, m) => sum + m.share, 0);
    expect(shares).toBeCloseTo(1);
    const random = createRandom(77);
    const counts = SAND_MINERALS.map(() => 0);
    const draws = 20000;
    for (let i = 0; i < draws; i++) counts[pickMineral(random)] += 1;
    counts.forEach((n, i) => expect(n / draws).toBeCloseTo(SAND_MINERALS[i].share, 1));
  });

  it("falls back to the first mineral if the draw runs past the table", () => {
    expect(pickMineral(() => 1.5)).toBe(0);
  });
});
