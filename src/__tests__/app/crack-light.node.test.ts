import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HERO_STATUE } from "@/lib/constants";

type Point = [number, number];

interface Seeds {
  source: string;
  width: number;
  height: number;
  cracks: { name: string; points: Point[] }[];
  holes: { name: string; core: Point; reach: number; strength: number; outline: Point[] }[];
}

const root = process.cwd();
const seeds = JSON.parse(readFileSync(join(root, "scripts/statue-cracks.json"), "utf8")) as Seeds;

function expectInside([x, y]: Point): void {
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x).toBeLessThan(seeds.width);
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y).toBeLessThan(seeds.height);
}

function encloses(outline: Point[], [x, y]: Point): boolean {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function webpCanvas(file: string): { width: number; height: number; alpha: boolean } {
  const data = readFileSync(file);
  expect(data.toString("ascii", 0, 4)).toBe("RIFF");
  expect(data.toString("ascii", 8, 12)).toBe("WEBP");
  expect(data.toString("ascii", 12, 16)).toBe("VP8X");
  return {
    alpha: (data[20] & 0x10) !== 0,
    width: 1 + data.readUIntLE(24, 3),
    height: 1 + data.readUIntLE(27, 3),
  };
}

describe("statue crack light", () => {
  it("is baked from the hero statue at the same size, with an alpha channel", () => {
    const light = webpCanvas(join(root, "public", HERO_STATUE.light));
    expect(light).toEqual({ width: HERO_STATUE.width, height: HERO_STATUE.height, alpha: true });
  });

  it("traces named cracks that all sit inside the statue image", () => {
    expect(seeds.source).toBe(`public${HERO_STATUE.src}`);
    expect([seeds.width, seeds.height]).toEqual([HERO_STATUE.width, HERO_STATUE.height]);
    const names = seeds.cracks.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    seeds.cracks.forEach((crack) => {
      expect(crack.points.length).toBeGreaterThan(1);
      crack.points.forEach(expectInside);
    });
  });

  it("lights each hole from a deep point inside its outline with a subtle strength", () => {
    expect(seeds.holes.length).toBeGreaterThan(0);
    const names = [...seeds.cracks, ...seeds.holes].map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    seeds.holes.forEach((hole) => {
      expect(hole.outline.length).toBeGreaterThan(2);
      hole.outline.forEach(expectInside);
      expect(encloses(hole.outline, hole.core)).toBe(true);
      expect(hole.reach).toBeGreaterThan(0);
      expect(hole.strength).toBeGreaterThan(0);
      expect(hole.strength).toBeLessThanOrEqual(0.5);
    });
  });
});
