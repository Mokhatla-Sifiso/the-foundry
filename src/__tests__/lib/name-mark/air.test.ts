import {
  AIR_LAYERS,
  AIR_PHYSICS,
  AIR_SIZE_LEVELS,
  airCount,
  airDepth,
  airHeight,
  floorAt,
  rescaleAir,
  seedAir,
  sizeOf,
  type AirField,
  type AirGrain,
} from "@/lib/name-mark/air";
import { SAND_MINERALS } from "@/lib/name-mark/sand";
import { createRandom } from "@/lib/name-mark/wind";

const FIELD: AirField = { width: 1440, height: 900, em: 260 };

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

describe("airCount", () => {
  it("scales with the hero area and stays within the layer limits", () => {
    const far = AIR_LAYERS.far;
    expect(airCount(FIELD, far)).toBe(Math.min(far.max, Math.round(1440 * 900 * far.density)));
    expect(airCount({ width: 10, height: 10, em: 10 }, far)).toBe(far.min);
    expect(airCount({ width: 10000, height: 10000, em: 10 }, far)).toBe(far.max);
  });

  it("keeps the near layer sparser than the far layer", () => {
    expect(airCount(FIELD, AIR_LAYERS.near)).toBeLessThan(airCount(FIELD, AIR_LAYERS.far));
  });
});

describe("airHeight", () => {
  it("stays below the ceiling and gathers most grains low over the floor", () => {
    const random = createRandom(11);
    const top = FIELD.height * (1 - AIR_PHYSICS.ceiling);
    const heights = Array.from({ length: 4000 }, () => airHeight(FIELD, random));
    heights.forEach((h) => {
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(top);
    });
    const sorted = [...heights].sort((a, b) => a - b);
    expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThan(FIELD.height * 0.35);
  });
});

describe("floorAt", () => {
  it("drops the floor line for grains nearer the viewer and never below the hero", () => {
    const field = { ...FIELD, floor: 700 };
    expect(floorAt(field, 0)).toBe(700);
    expect(floorAt(field, 100)).toBeCloseTo(700 + 100 * AIR_PHYSICS.slope);
    expect(floorAt(field, -100)).toBeLessThan(700);
    expect(floorAt(field, 1e6)).toBe(FIELD.height);
    expect(floorAt(FIELD, 0)).toBe(FIELD.height);
  });
});

describe("airDepth", () => {
  it("places grains within the layer's depth band", () => {
    const random = createRandom(12);
    const layer = AIR_LAYERS.near;
    for (let i = 0; i < 200; i++) {
      const z = airDepth(FIELD, layer, random);
      expect(z).toBeGreaterThanOrEqual(layer.depth[0] * FIELD.em);
      expect(z).toBeLessThanOrEqual(layer.depth[1] * FIELD.em);
    }
  });
});

describe("seedAir", () => {
  it("fills the hero with grains inside the field and the layer ranges", () => {
    const layer = AIR_LAYERS.near;
    const grains = seedAir(500, FIELD, layer, createRandom(4));
    expect(grains).toHaveLength(500);
    grains.forEach((g) => {
      expect(g.x).toBeGreaterThanOrEqual(0);
      expect(g.x).toBeLessThanOrEqual(FIELD.width);
      expect(g.y).toBeGreaterThanOrEqual(FIELD.height * AIR_PHYSICS.ceiling - 1e-9);
      expect(g.y).toBeLessThanOrEqual(floorAt(FIELD, g.z));
      expect(g.z).toBeGreaterThanOrEqual(layer.depth[0] * FIELD.em);
      expect(g.z).toBeLessThanOrEqual(layer.depth[1] * FIELD.em);
      expect(g.carry).toBeGreaterThanOrEqual(layer.carry[0]);
      expect(g.carry).toBeLessThanOrEqual(layer.carry[1]);
      expect(g.size).toBeGreaterThanOrEqual(0);
      expect(g.size).toBeLessThan(AIR_SIZE_LEVELS);
      expect(SAND_MINERALS[g.mineral]).toBeDefined();
    });
  });
});

describe("sizeOf", () => {
  it("maps the size levels onto the layer's grain sizes", () => {
    const layer = AIR_LAYERS.far;
    expect(sizeOf(grain({ size: 0 }), layer)).toBeCloseTo(layer.size[0]);
    expect(sizeOf(grain({ size: AIR_SIZE_LEVELS - 1 }), layer)).toBeCloseTo(layer.size[1]);
  });
});

describe("rescaleAir", () => {
  it("keeps grains in the same place relative to a resized hero", () => {
    const grains = [grain({ x: 720, y: 450, z: 52, vx: 26, vy: 13, vz: 8 })];
    rescaleAir(grains, FIELD, { width: 360, height: 450, em: 65 });
    expect(grains[0]).toMatchObject({ x: 180, y: 225, z: 13, vx: 6.5, vy: 3.25, vz: 2 });
  });
});
