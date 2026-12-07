import type { FloorBounds } from "./wind";

export interface ScrapLaneSpec {
  front: number;
  depth: number;
}

export interface BendPoint {
  x: number;
  y: number;
  z: number;
}

export const SCRAP_LANE: ScrapLaneSpec = { front: 0.62, depth: 0.15 };

export const SCRAP_CONTACTS: ReadonlyArray<readonly [number, number]> = [
  -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45,
].flatMap((u) => [-0.4, 0, 0.4].map((v): readonly [number, number] => [u, v]));

export function scrapLane(floor: FloorBounds, spec: ScrapLaneSpec = SCRAP_LANE): FloorBounds {
  const near = floor.far - spec.front > spec.depth ? spec.front : floor.near;
  return { width: floor.width, near, far: Math.max(near, floor.far) };
}

export function bendPoint(u: number, v: number, curl: number, out: BendPoint): BendPoint {
  if (Math.abs(curl) <= 0.001) {
    out.x = u;
    out.y = 0;
    out.z = v;
    return out;
  }
  const a = u * curl;
  const r = 1 / curl;
  out.x = Math.sin(a) * r;
  out.y = r - Math.cos(a) * r;
  out.z = v;
  return out;
}

export function bendCentre(curl: number): number {
  const half = Math.abs(curl) * 0.5;
  if (half <= 0.001) return 0;
  return (1 - Math.sin(half) / half) / curl;
}

export function lowestContact(curl: number, turn: (point: BendPoint) => number): number {
  const centre = bendCentre(curl);
  const point: BendPoint = { x: 0, y: 0, z: 0 };
  let low = Infinity;
  SCRAP_CONTACTS.forEach(([u, v]) => {
    bendPoint(u, v, curl, point);
    point.y -= centre;
    low = Math.min(low, turn(point));
  });
  return low;
}
