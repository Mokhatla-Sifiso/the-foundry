import {
  closestOnPath,
  distanceToPath,
  nearestIndex,
  nearestOnPath,
  signedArea,
  type Vec2,
} from "@/lib/name-mark/contour";

function square(size: number, step: number): Vec2[] {
  const points: Vec2[] = [];
  for (let x = 0; x < size; x += step) points.push({ x, y: 0 });
  for (let y = 0; y < size; y += step) points.push({ x: size, y });
  for (let x = size; x > 0; x -= step) points.push({ x, y: size });
  for (let y = size; y > 0; y -= step) points.push({ x: 0, y });
  return points;
}

const BLOCK = square(1200, 40);

describe("signedArea", () => {
  it("is positive for counter-clockwise outlines and negative when reversed", () => {
    expect(signedArea(BLOCK)).toBeCloseTo(1200 * 1200);
    expect(signedArea([...BLOCK].reverse())).toBeCloseTo(-1200 * 1200);
  });
});

describe("nearestIndex", () => {
  it("finds the outline point closest to a target", () => {
    const i = nearestIndex(BLOCK, { x: 1190, y: 1210 });
    expect(BLOCK[i]).toEqual({ x: 1200, y: 1200 });
  });
});

describe("nearestOnPath", () => {
  const path: Vec2[] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ];

  it("reports the segment, parameter and distance of the closest point", () => {
    const hit = nearestOnPath(path, { x: 130, y: 40 });
    expect(hit.segment).toBe(1);
    expect(hit.t).toBeCloseTo(0.4);
    expect(hit.point).toEqual({ x: 100, y: 40 });
    expect(hit.distance).toBeCloseTo(30);
  });

  it("agrees with closestOnPath and distanceToPath", () => {
    const p = { x: 40, y: -12 };
    expect(closestOnPath(path, p)).toEqual(nearestOnPath(path, p).point);
    expect(distanceToPath(path, p)).toBeCloseTo(12);
  });
});
