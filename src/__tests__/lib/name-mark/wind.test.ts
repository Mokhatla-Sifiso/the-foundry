import {
  LEAF_PHYSICS,
  WIND,
  createRandom,
  gustAt,
  scatterLeaves,
  stepLeaf,
  windAt,
  type FloorBounds,
  type LeafState,
  type WindSpec,
} from "@/lib/name-mark/wind";

const FLOOR: FloorBounds = { width: 5, near: 0.05, far: 1 };
const CALM: WindSpec = { ...WIND, base: 0.1, gust: 0 };
const GALE: WindSpec = { ...WIND, base: 2.4, gust: 0 };

function leaf(overrides: Partial<LeafState> = {}): LeafState {
  return {
    x: 1,
    y: 0,
    z: 0.4,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    spin: 0,
    flip: 0,
    flipRate: 0,
    size: 0.12,
    grip: 0.5,
    drag: 2,
    kind: 0,
    phase: 0,
    ...overrides,
  };
}

function run(state: LeafState, seconds: number, spec: WindSpec, seed = 7): void {
  const random = createRandom(seed);
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) stepLeaf(state, t, dt, FLOOR, random, spec);
}

describe("createRandom", () => {
  it("is deterministic per seed and stays in [0, 1)", () => {
    const a = createRandom(42);
    const b = createRandom(42);
    const values = Array.from({ length: 200 }, () => a());
    expect(values).toEqual(Array.from({ length: 200 }, () => b()));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(createRandom(43)()).not.toBe(values[0]);
  });
});

describe("wind", () => {
  it("keeps gusts between calm and full strength", () => {
    for (let t = 0; t < 60; t += 0.37) {
      const g = gustAt(WIND, 2, t);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      expect(windAt(WIND, 2, t)).toBeGreaterThanOrEqual(WIND.base);
      expect(windAt(WIND, 2, t)).toBeLessThanOrEqual(WIND.base + WIND.gust);
    }
  });

  it("sends each gust across the floor from left to right", () => {
    const t = 3.3;
    const later = t + 1 / WIND.front;
    expect(gustAt(WIND, 1, later)).toBeCloseTo(gustAt(WIND, 0, t), 10);
  });

  it("actually gusts over a minute", () => {
    const samples = Array.from({ length: 600 }, (_, i) => gustAt(WIND, 0, i / 10));
    expect(Math.max(...samples)).toBeGreaterThan(0.5);
    expect(Math.min(...samples)).toBe(0);
  });
});

describe("leaves", () => {
  it("scatter across the floor inside its bounds", () => {
    const leaves = scatterLeaves(12, 8, FLOOR, 0.13, createRandom(1));
    expect(leaves).toHaveLength(12);
    leaves.forEach((l) => {
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.x).toBeLessThanOrEqual(FLOOR.width);
      expect(l.z).toBeGreaterThanOrEqual(FLOOR.near);
      expect(l.z).toBeLessThanOrEqual(FLOOR.far);
      expect(l.y).toBe(0);
      expect(l.kind).toBeLessThan(8);
    });
    const crumpled = leaves.find((l) => l.kind === 6);
    const fragment = leaves.find((l) => l.kind === 7);
    expect(crumpled?.grip).toBeLessThan(0.41);
    expect(fragment?.size).toBeCloseTo(0.13 * 0.6, 6);
  });

  it("stay put while the breeze is under their grip", () => {
    const state = leaf();
    run(state, 3, CALM);
    expect(state.x).toBe(1);
    expect(state.vx).toBe(0);
    expect(state.y).toBe(0);
  });

  it("skid downwind once a gust beats their grip, never into the floor", () => {
    const state = leaf({ grip: 0.5 });
    const random = createRandom(3);
    const dt = 1 / 60;
    let lowest = 0;
    let highest = 0;
    for (let t = 0; t < 2; t += dt) {
      stepLeaf(state, t, dt, FLOOR, random, GALE);
      lowest = Math.min(lowest, state.y);
      highest = Math.max(highest, state.y);
    }
    expect(state.x).toBeGreaterThan(1.5);
    expect(lowest).toBe(0);
    expect(highest).toBeGreaterThan(0);
  });

  it("fall back to the floor after a hop and lie face up or face down", () => {
    const state = leaf({ y: 0.2, vy: 1, flipRate: 8 });
    run(state, 4, CALM);
    expect(state.y).toBe(0);
    const turns = state.flip / Math.PI;
    expect(Math.abs(turns - Math.round(turns))).toBeLessThan(0.01);
  });

  it("wrap from the right edge back onto the left, inside the floor depth", () => {
    const state = leaf({ x: FLOOR.width + 0.2, vx: 1 });
    stepLeaf(state, 0, 1 / 60, FLOOR, createRandom(5), CALM);
    expect(state.x).toBeLessThan(0);
    expect(state.z).toBeGreaterThanOrEqual(FLOOR.near);
    expect(state.z).toBeLessThanOrEqual(FLOOR.far);
  });

  it("stay between the near and far edge of the floor", () => {
    const leaves = scatterLeaves(10, 8, FLOOR, 0.13, createRandom(9));
    const random = createRandom(11);
    const dt = 1 / 30;
    for (let t = 0; t < 40; t += dt) {
      leaves.forEach((l) => stepLeaf(l, t, dt, FLOOR, random, WIND, LEAF_PHYSICS));
    }
    leaves.forEach((l) => {
      expect(l.z).toBeGreaterThanOrEqual(FLOOR.near);
      expect(l.z).toBeLessThanOrEqual(FLOOR.far);
      expect(l.y).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(l.x)).toBe(true);
    });
  });
});
