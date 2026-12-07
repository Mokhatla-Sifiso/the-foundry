import {
  SCRAP_PHYSICS,
  SCRAP_SPEC,
  emberGlow,
  rollRadius,
  rolls,
  scatterScraps,
  stepScrap,
  type Scrap,
} from "@/lib/name-mark/debris";
import { createRandom, type FloorBounds, type WindSpec } from "@/lib/name-mark/wind";

const LANE: FloorBounds = { width: 6, near: 0.6, far: 0.9 };
const DT = 1 / 60;
const CALM: WindSpec = { base: 0, gust: 0, front: 3, waves: [] };
const GALE: WindSpec = {
  base: 0.6,
  gust: 1,
  front: 3,
  waves: [{ period: 1e9, phase: Math.PI / 2, weight: 1 }],
};

function scrap(overrides: Partial<Scrap> = {}): Scrap {
  return {
    x: 1,
    y: 0,
    z: 0.7,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    spin: 0,
    roll: 0,
    rollRate: 0,
    size: 0.1,
    curl: 1,
    grip: 0.5,
    drag: 2.5,
    heat: 0,
    phase: 0,
    seed: 0.5,
    skew: 0.4,
    ...overrides,
  };
}

function run(s: Scrap, seconds: number, spec: WindSpec, seed = 1): void {
  const random = createRandom(seed);
  for (let i = 0; i < seconds * 60; i++) stepScrap(s, i * DT, DT, LANE, random, spec);
}

describe("scatterScraps", () => {
  it("spreads scraps along the lane with shapes inside the spec", () => {
    const scraps = scatterScraps(14, LANE, createRandom(4));
    expect(scraps).toHaveLength(14);
    scraps.forEach((s) => {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(LANE.width);
      expect(s.z).toBeGreaterThanOrEqual(LANE.near);
      expect(s.z).toBeLessThanOrEqual(LANE.far);
      expect(s.y).toBe(0);
      expect(s.size).toBeGreaterThanOrEqual(SCRAP_SPEC.size[0]);
      expect(s.size).toBeLessThanOrEqual(SCRAP_SPEC.size[1]);
      expect(s.curl).toBeGreaterThanOrEqual(SCRAP_SPEC.curl[0]);
      expect(s.curl).toBeLessThanOrEqual(SCRAP_SPEC.curl[1]);
      expect(Math.abs(s.skew)).toBeGreaterThanOrEqual(SCRAP_SPEC.skew[0]);
      expect(Math.abs(s.skew)).toBeLessThanOrEqual(SCRAP_SPEC.skew[1]);
      expect(s.heat).toBeLessThanOrEqual(0.5);
    });
    expect(scraps.some((s) => rolls(s))).toBe(true);
    expect(scraps.some((s) => !rolls(s))).toBe(true);
  });
});

describe("rolling shape", () => {
  it("rolls only tightly curled scraps, on a radius set by the curl", () => {
    expect(rolls(scrap({ curl: SCRAP_PHYSICS.rolling }))).toBe(true);
    expect(rolls(scrap({ curl: SCRAP_PHYSICS.rolling - 0.1 }))).toBe(false);
    expect(rollRadius(scrap({ size: 0.12, curl: 4 }))).toBeCloseTo(0.03);
  });
});

describe("emberGlow", () => {
  it("smoulders when cold and burns fully when fanned", () => {
    expect(emberGlow(scrap({ heat: 0 }))).toBeCloseTo(SCRAP_PHYSICS.smoulder);
    expect(emberGlow(scrap({ heat: 1 }))).toBeCloseTo(1);
  });
});

describe("stepScrap", () => {
  it("stays put and cools to a smoulder in still air", () => {
    const s = scrap({ heat: 0.8 });
    run(s, 10, CALM);
    expect(s.x).toBe(1);
    expect(s.y).toBe(0);
    expect(s.heat).toBeLessThan(0.02);
  });

  it("fans its embers up and blows downwind in a gust", () => {
    const s = scrap();
    run(s, 2, GALE);
    expect(s.x).toBeGreaterThan(1.5);
    expect(s.heat).toBeGreaterThan(0.95);
    expect(s.y).toBeGreaterThanOrEqual(0);
  });

  it("rolls a curled scrap along the floor without slipping", () => {
    const s = scrap({ curl: 4.5, grip: 0.9, size: 0.1, yaw: 0.4, skew: 0.4 });
    const random = createRandom(2);
    const steady: WindSpec = { ...GALE, base: 1.25, gust: 0 };
    let rolled = 0;
    let travelled = 0;
    for (let i = 0; i < 120; i++) {
      const x = s.x;
      const roll = s.roll;
      stepScrap(s, i * DT, DT, LANE, random, steady);
      if (s.y === 0 && s.rollRate === 0) {
        rolled += roll - s.roll;
        travelled += (s.x - x) * Math.cos(s.yaw);
      }
    }
    expect(travelled).toBeGreaterThan(0.2);
    expect(rolled / travelled).toBeCloseTo(1 / rollRadius(s), 0);
    expect(s.yaw % Math.PI).toBeCloseTo(0.4, 1);
  });

  it("lays a flat scrap back down face up or face down after it tumbles", () => {
    const s = scrap({ curl: 0.5, grip: 0.2 });
    run(s, 6, GALE, 3);
    run(s, 4, CALM, 4);
    expect(s.y).toBe(0);
    expect(Math.abs(Math.sin(s.roll))).toBeLessThan(0.01);
  });

  it("hops and tumbles end over end in strong wind", () => {
    const s = scrap({ curl: 0.5, grip: 0.2 });
    const random = createRandom(9);
    let airborne = 0;
    let tumbled = 0;
    for (let i = 0; i < 600; i++) {
      stepScrap(s, i * DT, DT, LANE, random, GALE);
      if (s.y > 0) airborne++;
      tumbled = Math.max(tumbled, Math.abs(s.rollRate));
      expect(s.y).toBeGreaterThanOrEqual(0);
    }
    expect(airborne).toBeGreaterThan(0);
    expect(tumbled).toBeGreaterThanOrEqual(SCRAP_PHYSICS.tumble[0]);
  });

  it("keeps scraps inside the lane's depth", () => {
    const s = scrap({ z: LANE.far, vz: 5 });
    run(s, 4, GALE);
    expect(s.z).toBeGreaterThanOrEqual(LANE.near);
    expect(s.z).toBeLessThanOrEqual(LANE.far);
  });

  it("re-enters from the upwind edge once it leaves the floor", () => {
    const s = scrap({ x: LANE.width + 0.5, heat: 1 });
    stepScrap(s, 0, DT, LANE, createRandom(6), GALE);
    expect(s.x).toBeLessThan(0);
    expect(s.y).toBe(0);
    expect(s.heat).toBeLessThanOrEqual(0.5);
    expect(s.z).toBeGreaterThanOrEqual(LANE.near);
    expect(s.z).toBeLessThanOrEqual(LANE.far);
  });
});
