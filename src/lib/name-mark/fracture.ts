import { RELIEF_GRID, type Fracture } from "./chips";
import { nearestOnPath, type Vec2 } from "./contour";

export const FRACTURE_RELIEF = 0.35;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function scoopProgress(depth: number, fracture: Fracture): number {
  const t = Math.min(1, Math.max(0, depth / fracture.scoop));
  return 1 - (1 - t) * (1 - t);
}

function relief(fracture: Fracture, across: number, deep: number): number {
  const { across: nx, deep: ny } = RELIEF_GRID;
  const gx = Math.min(nx - 1.0001, Math.max(0, across * (nx - 1)));
  const gy = Math.min(ny - 1.0001, Math.max(0, deep * (ny - 1)));
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = smoothstep(0, 1, gx - ix);
  const fy = smoothstep(0, 1, gy - iy);
  const at = (x: number, y: number): number => fracture.relief[y * nx + x];
  const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
  const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
  return top + (bottom - top) * fy;
}

export function fractureOffset(p: Vec2, depth: number, fracture: Fracture, reach: number): Vec2 {
  const hit = nearestOnPath(fracture.path, p);
  const hold = 1 - smoothstep(reach * 1.5, reach * 3, hit.distance);
  if (hold <= 0) return { x: 0, y: 0 };
  const i = hit.segment;
  const a = fracture.path[i];
  const b = fracture.path[i + 1];
  const ra = fracture.restore[i];
  const rb = fracture.restore[i + 1];
  const gap = {
    x: ra.x - a.x + (rb.x - b.x - (ra.x - a.x)) * hit.t,
    y: ra.y - a.y + (rb.y - b.y - (ra.y - a.y)) * hit.t,
  };
  const progress = scoopProgress(depth, fracture);
  const across = (i + hit.t) / Math.max(1, fracture.path.length - 1);
  const deep = Math.min(1, Math.max(0, depth / fracture.scoop));
  const bump =
    relief(fracture, across, deep) *
    Math.sin(Math.PI * deep) *
    FRACTURE_RELIEF *
    Math.hypot(gap.x, gap.y);
  return {
    x: (gap.x * progress - fracture.inward.x * bump) * hold,
    y: (gap.y * progress - fracture.inward.y * bump) * hold,
  };
}
