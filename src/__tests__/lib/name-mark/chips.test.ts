import {
  FRACTURE_SCOOP,
  NAME_DAMAGE,
  chipContour,
  fractureScoop,
  roughen,
  type Fracture,
} from "@/lib/name-mark/chips";
import { distanceToPath, type Vec2 } from "@/lib/name-mark/contour";
import { NAME_FONT } from "@/lib/name-mark/font";
import { createRandom } from "@/lib/name-mark/wind";

const UPM = 2048;

function square(size: number, step: number): Vec2[] {
  const points: Vec2[] = [];
  for (let x = 0; x < size; x += step) points.push({ x, y: 0 });
  for (let y = 0; y < size; y += step) points.push({ x: size, y });
  for (let x = size; x > 0; x -= step) points.push({ x, y: size });
  for (let y = size; y > 0; y -= step) points.push({ x: 0, y });
  return points;
}

function inside(points: ReadonlyArray<Vec2>, p: Vec2): boolean {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      hit = !hit;
  }
  return hit;
}

const BLOCK = square(1200, 40);
const CORNER = { x: 1200, y: 1200, size: 0.12, seed: 5 };

describe("roughen", () => {
  it("keeps both ends and inserts one inward-leaning point per segment", () => {
    const line: Vec2[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
      { x: 300, y: 0 },
    ];
    const inward = { x: 0, y: 1 };
    const out = roughen(line, inward, createRandom(3));
    expect(out).toHaveLength(line.length * 2 - 1);
    expect(out[0]).toEqual(line[0]);
    expect(out[out.length - 1]).toEqual(line[line.length - 1]);
    expect(out[1].y).toBeGreaterThanOrEqual(0);
    expect(out[out.length - 2].y).toBeGreaterThanOrEqual(0);
    out.forEach((p) => expect(Math.abs(p.y)).toBeLessThanOrEqual(100 * 0.3));
  });

  it("scales the roughness", () => {
    const line: Vec2[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const calm = roughen(line, { x: 0, y: 1 }, createRandom(9), 0);
    expect(calm[1].y).toBe(0);
  });
});

describe("chipContour", () => {
  it("cuts a jagged break into the corner and remembers the original edge", () => {
    const { points, fracture } = chipContour(BLOCK, CORNER, UPM);
    expect(fracture).not.toBeNull();
    const f = fracture as Fracture;
    expect(points.length).toBeGreaterThan(4);
    expect(inside(BLOCK, { x: 1199, y: 1199 })).toBe(true);
    expect(inside(points, { x: 1199, y: 1199 })).toBe(false);
    f.path.slice(1, -1).forEach((p) => expect(inside(BLOCK, p)).toBe(true));
    f.restore.forEach((r) => expect(distanceToPath([...BLOCK, BLOCK[0]], r)).toBeLessThan(1e-6));
    expect(f.size).toBeCloseTo(CORNER.size * UPM);
    expect(f.scoop).toBeCloseTo(f.size * fractureScoop(CORNER.size));
    expect(Math.hypot(f.inward.x, f.inward.y)).toBeCloseTo(1);
  });

  it("is deterministic for a seed", () => {
    expect(chipContour(BLOCK, CORNER, UPM)).toEqual(chipContour(BLOCK, CORNER, UPM));
  });

  it("leaves outlines alone when the chip misses or the outline is too small", () => {
    const far = chipContour(BLOCK, { ...CORNER, x: 5000, y: 5000 }, UPM);
    expect(far.fracture).toBeNull();
    expect(far.points).toEqual(BLOCK);
    const tiny = BLOCK.slice(0, 3);
    expect(chipContour(tiny, CORNER, UPM).fracture).toBeNull();
  });

  it("refuses chips that would eat the whole outline", () => {
    const small = square(100, 50);
    expect(chipContour(small, { x: 100, y: 100, size: 0.5, seed: 1 }, UPM).fracture).toBeNull();
  });
});

describe("fractureScoop", () => {
  it("lets large breaks run deeper than small flakes", () => {
    expect(fractureScoop(FRACTURE_SCOOP.threshold)).toBe(FRACTURE_SCOOP.break);
    expect(fractureScoop(FRACTURE_SCOOP.threshold - 0.01)).toBe(FRACTURE_SCOOP.flake);
    expect(FRACTURE_SCOOP.break).toBeGreaterThan(FRACTURE_SCOOP.flake);
  });
});

describe("NAME_DAMAGE", () => {
  it("only damages letters of the name, near each glyph, with modest chip sizes", () => {
    Object.entries(NAME_DAMAGE).forEach(([char, chips]) => {
      expect("mzwakhe").toContain(char);
      const glyph = NAME_FONT.glyphs[char];
      expect(glyph).toBeDefined();
      const [x0, y0, x1, y1] = glyph.bounds;
      chips.forEach((chip) => {
        expect(chip.size).toBeGreaterThan(0);
        expect(chip.size).toBeLessThanOrEqual(0.15);
        const pad = chip.size * NAME_FONT.unitsPerEm;
        expect(chip.x).toBeGreaterThanOrEqual(x0 - pad);
        expect(chip.x).toBeLessThanOrEqual(x1 + pad);
        expect(chip.y).toBeGreaterThanOrEqual(y0 - pad);
        expect(chip.y).toBeLessThanOrEqual(y1 + pad);
      });
    });
  });

  it("gives every chip its own seed", () => {
    const seeds = Object.values(NAME_DAMAGE).flatMap((chips) => chips.map((c) => c.seed));
    expect(new Set(seeds).size).toBe(seeds.length);
  });
});
