import statueSource from "./statue-shell.json";

export interface ShellSource {
  source: string;
  width: number;
  height: number;
  columns: number;
  rows: number;
  range: number;
  data: string;
}

export interface ShellGrid {
  columns: number;
  rows: number;
  aspect: number;
  values: Float32Array;
}

export interface ShellSpan {
  first: Int16Array;
  last: Int16Array;
}

export type ShellRoute = "over" | "under" | "front" | "behind";

function decodeBase64(data: string): Uint8Array {
  const text = atob(data);
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

export function isShellSource(value: unknown): value is ShellSource {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<ShellSource>;
  return (
    typeof v.source === "string" &&
    typeof v.data === "string" &&
    [v.width, v.height, v.columns, v.rows, v.range].every(
      (n) => typeof n === "number" && Number.isFinite(n) && n > 0,
    )
  );
}

export function decodeShell(source: ShellSource): ShellGrid {
  const bytes = decodeBase64(source.data);
  const count = source.columns * source.rows;
  if (bytes.length !== count) {
    throw new Error(`shell grid has ${bytes.length} cells, expected ${count}`);
  }
  const signed = new Int8Array(bytes.buffer, bytes.byteOffset, count);
  const values = Float32Array.from(signed, (q) => (q / 127) * source.range);
  return {
    columns: source.columns,
    rows: source.rows,
    aspect: source.height / source.width,
    values,
  };
}

let statueGrid: ShellGrid | null | undefined;

export function statueShell(): ShellGrid | null {
  if (statueGrid === undefined) {
    try {
      statueGrid = isShellSource(statueSource) ? decodeShell(statueSource) : null;
    } catch {
      statueGrid = null;
    }
  }
  return statueGrid;
}

export function outline(grid: ShellGrid, u: number, v: number): number {
  const cu = Math.min(1, Math.max(0, u));
  const cv = Math.min(1, Math.max(0, v));
  const gx = Math.min(grid.columns - 1, Math.max(0, cu * grid.columns - 0.5));
  const gy = Math.min(grid.rows - 1, Math.max(0, cv * grid.rows - 0.5));
  const x0 = Math.min(grid.columns - 2, Math.floor(gx));
  const y0 = Math.min(grid.rows - 2, Math.floor(gy));
  const fx = gx - x0;
  const fy = gy - y0;
  const at = (x: number, y: number): number => grid.values[y * grid.columns + x];
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
  const inside = top + (bottom - top) * fy;
  const beyond = Math.hypot(u - cu, (v - cv) * grid.aspect);
  return inside + beyond;
}

export function shellSpan(grid: ShellGrid): ShellSpan {
  const first = new Int16Array(grid.rows).fill(grid.columns);
  const last = new Int16Array(grid.rows).fill(-1);
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.columns; c++) {
      if (grid.values[r * grid.columns + c] >= 0) continue;
      first[r] = Math.min(first[r], c);
      last[r] = Math.max(last[r], c);
    }
  }
  return { first, last };
}

export interface RouteInput {
  u: number;
  v: number;
  z: number;
  height: number;
  clearance: number;
  around: number;
  ahead: 1 | -1;
  floor: number;
}

export function routeAround(grid: ShellGrid, span: ShellSpan, input: RouteInput): ShellRoute {
  const { u, v, z, height, clearance, around, ahead, floor } = input;
  const rows = grid.rows;
  const column = Math.min(grid.columns - 1, Math.max(0, Math.floor(u * grid.columns)));
  const blocks = (r: number): boolean =>
    r >= 0 && r < rows && (ahead > 0 ? span.last[r] >= column : span.first[r] <= column);
  const side: ShellRoute = z >= 0 ? "front" : "behind";
  const row = Math.floor(v * rows);
  if (!blocks(row)) {
    let above = Math.min(row, rows) - 1;
    while (above >= 0 && !blocks(above)) above--;
    let below = Math.max(row, -1) + 1;
    while (below < rows && !blocks(below)) below++;
    if (above < 0 && below >= rows) return side;
    if (above < 0) return "over";
    if (below >= rows) return "under";
    return below - row <= row - above ? "over" : "under";
  }
  let top = row;
  while (blocks(top - 1)) top--;
  let bottom = row;
  while (blocks(bottom + 1)) bottom++;
  const over = (v - top / rows) * height;
  const room = floor - (bottom + 1) / rows;
  const under = room > 0 ? ((bottom + 1) / rows - v) * height : Infinity;
  const depth = Math.max(0, clearance - Math.abs(z)) * around;
  if (depth <= over && depth <= under) return side;
  return over <= under ? "over" : "under";
}
