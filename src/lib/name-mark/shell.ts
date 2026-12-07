import type { AirObstacle, ObstacleProbe } from "./air";
import { outline, routeAround, shellSpan, type ShellGrid, type ShellRoute } from "./shell-grid";
import { FLOOR_PITCH } from "./stage";

export interface ShellSpec {
  offset: number;
  reach: number;
  depth: number;
  core: number;
  pad: number;
  around: number;
}

export interface ShellFrame {
  left: number;
  top: number;
  width: number;
  height: number;
  mirrored: boolean;
  floor?: number;
}

export interface Shell extends AirObstacle {
  place: (frame: ShellFrame | null) => void;
  distance: (x: number, y: number, z: number) => number;
}

export const SHELL_SPEC: ShellSpec = {
  offset: 0.05,
  reach: 0.35,
  depth: 0.3,
  core: 0.2,
  pad: 0.1,
  around: 0.5,
};

const STEP = 0.35;

const SLOPE = Math.sin(FLOOR_PITCH);

const ROUTES: Readonly<Record<ShellRoute, readonly [number, number]>> = {
  over: [-1, 0],
  under: [1, 0],
  front: [0, 1],
  behind: [0, -1],
};

function floorAt(frame: ShellFrame, z: number): number {
  return (frame.floor ?? Infinity) + z * SLOPE;
}

export function createShell(grid: ShellGrid, spec: ShellSpec = SHELL_SPEC): Shell {
  const span = shellSpan(grid);
  let frame: ShellFrame | null = null;
  let reach = 0;
  let offset = 0;
  let depth = 0;
  let pad = 0;
  let core = 1;
  let step = 1;

  const place = (next: ShellFrame | null): void => {
    frame = next && next.width > 0 && next.height > 0 ? next : null;
    const w = frame?.width ?? 0;
    reach = spec.reach * w;
    offset = spec.offset * w;
    depth = spec.depth * w;
    pad = spec.pad * w;
    core = Math.max(1e-6, spec.core * w);
    step = Math.max(0.5, (STEP * w) / grid.columns);
  };

  const distance = (x: number, y: number, z: number): number => {
    if (!frame) return Infinity;
    let u = (x - frame.left) / frame.width;
    if (frame.mirrored) u = 1 - u;
    const v = (y - frame.top) / frame.height;
    const s = outline(grid, u, v) * frame.width;
    const inner = Math.max(0, -s);
    const half = depth * Math.sqrt(Math.min(1, inner / core));
    const qy = Math.abs(z) - half - pad;
    const out = Math.hypot(Math.max(s, 0), Math.max(qy, 0));
    return out + Math.min(Math.max(s, qy), 0) - offset;
  };

  const near = (x: number, y: number, z: number): boolean => {
    if (!frame) return false;
    const margin = reach + offset;
    return (
      x > frame.left - margin &&
      x < frame.left + frame.width + margin &&
      y > frame.top - margin &&
      y < frame.top + frame.height + margin &&
      Math.abs(z) < depth + pad + margin
    );
  };

  const probe = (x: number, y: number, z: number, out: ObstacleProbe): boolean => {
    const active = frame;
    if (!active || !near(x, y, z)) return false;
    const d = distance(x, y, z);
    if (d > reach) return false;
    const nx = distance(x + step, y, z) - distance(x - step, y, z);
    const ny = distance(x, y + step, z) - distance(x, y - step, z);
    const nz = distance(x, y, z + step) - distance(x, y, z - step);
    const length = Math.hypot(nx, ny, nz);
    out.distance = d;
    if (length > 1e-9) {
      out.nx = nx / length;
      out.ny = ny / length;
      out.nz = nz / length;
    } else {
      out.nx = -1;
      out.ny = 0;
      out.nz = 0;
    }
    let u = (x - active.left) / active.width;
    if (active.mirrored) u = 1 - u;
    const [ry, rz] =
      ROUTES[
        routeAround(grid, span, {
          u,
          v: (y - active.top) / active.height,
          z,
          height: active.height,
          clearance: depth + pad + offset,
          around: spec.around,
          ahead: active.mirrored ? -1 : 1,
          floor: (floorAt(active, z) - offset * 2 - active.top) / active.height,
        })
      ];
    out.ry = ry;
    out.rz = rz;
    return true;
  };

  place(null);
  return {
    place,
    distance,
    probe,
    get reach() {
      return reach;
    },
  };
}
