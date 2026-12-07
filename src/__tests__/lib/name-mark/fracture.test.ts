import { chipContour, type Fracture } from "@/lib/name-mark/chips";
import type { Vec2 } from "@/lib/name-mark/contour";
import { fractureOffset, scoopProgress } from "@/lib/name-mark/fracture";

const UPM = 2048;

function square(size: number, step: number): Vec2[] {
  const points: Vec2[] = [];
  for (let x = 0; x < size; x += step) points.push({ x, y: 0 });
  for (let y = 0; y < size; y += step) points.push({ x: size, y });
  for (let x = size; x > 0; x -= step) points.push({ x, y: size });
  for (let y = size; y > 0; y -= step) points.push({ x: 0, y });
  return points;
}

const BLOCK = square(1200, 40);
const CORNER = { x: 1200, y: 1200, size: 0.12, seed: 5 };

describe("scoopProgress", () => {
  const { fracture } = chipContour(BLOCK, CORNER, UPM);
  const f = fracture as Fracture;

  it("rises from the open front to the untouched back", () => {
    expect(scoopProgress(0, f)).toBe(0);
    expect(scoopProgress(f.scoop, f)).toBe(1);
    expect(scoopProgress(f.scoop * 3, f)).toBe(1);
    expect(scoopProgress(-10, f)).toBe(0);
    let last = 0;
    for (let d = 0; d <= f.scoop; d += f.scoop / 10) {
      const p = scoopProgress(d, f);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
  });
});

describe("fractureOffset", () => {
  const { fracture } = chipContour(BLOCK, CORNER, UPM);
  const f = fracture as Fracture;
  const reach = 30;

  it("leaves the front face exactly on the break", () => {
    f.path.forEach((p) => {
      const o = fractureOffset(p, 0, f, reach);
      expect(Math.hypot(o.x, o.y)).toBeLessThan(1e-9);
    });
  });

  it("returns path points to the original outline behind the scoop", () => {
    f.path.forEach((p, i) => {
      const o = fractureOffset(p, f.scoop, f, reach);
      expect(p.x + o.x).toBeCloseTo(f.restore[i].x, 4);
      expect(p.y + o.y).toBeCloseTo(f.restore[i].y, 4);
    });
  });

  it("ignores vertices far from the break", () => {
    expect(fractureOffset({ x: 0, y: 0 }, f.scoop / 2, f, reach)).toEqual({ x: 0, y: 0 });
  });
});
