import type { ObstacleProbe } from "@/lib/name-mark/air";
import { SHELL_SPEC, createShell, type ShellFrame } from "@/lib/name-mark/shell";
import type { ShellGrid } from "@/lib/name-mark/shell-grid";
import { FLOOR_PITCH } from "@/lib/name-mark/stage";

interface Box {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

const BOX: Box = { u0: 0.3, u1: 0.7, v0: 0.2, v1: 0.8 };

function boxGrid(columns: number, rows: number, aspect: number, box: Box = BOX): ShellGrid {
  const values = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const u = (c + 0.5) / columns;
      const v = (r + 0.5) / rows;
      const dx = Math.max(box.u0 - u, u - box.u1);
      const dy = Math.max(box.v0 - v, v - box.v1) * aspect;
      const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
      values[r * columns + c] = outside + Math.min(Math.max(dx, dy), 0);
    }
  }
  return { columns, rows, aspect, values };
}

function blank(): ObstacleProbe {
  return { distance: 0, nx: 0, ny: 0, nz: 0, ry: 0, rz: 0 };
}

const GRID = boxGrid(20, 20, 1.5);
const FRAME: ShellFrame = { left: 100, top: 50, width: 200, height: 300, mirrored: false };

describe("createShell", () => {
  it("reports no distance and no hits until it is placed", () => {
    const shell = createShell(GRID);
    expect(shell.distance(200, 200, 0)).toBe(Infinity);
    expect(shell.probe(200, 200, 0, blank())).toBe(false);
    expect(shell.reach).toBe(0);
    shell.place({ ...FRAME, width: 0 });
    expect(shell.distance(200, 200, 0)).toBe(Infinity);
  });

  it("places a padded field around the solid in screen space and depth", () => {
    const shell = createShell(GRID);
    shell.place(FRAME);
    const centre = { x: FRAME.left + FRAME.width / 2, y: FRAME.top + FRAME.height / 2 };
    expect(shell.distance(centre.x, centre.y, 0)).toBeLessThan(0);
    expect(shell.distance(centre.x, centre.y, 1000)).toBeGreaterThan(0);
    expect(shell.distance(10, centre.y, 0)).toBeGreaterThan(0);
    const half = (SHELL_SPEC.depth + SHELL_SPEC.pad) * FRAME.width;
    expect(shell.distance(centre.x, centre.y, half - 5)).toBeLessThan(0);
    expect(shell.reach).toBeCloseTo(SHELL_SPEC.reach * FRAME.width);
  });

  it("probes an outward normal and a route for grains inside its reach", () => {
    const shell = createShell(GRID);
    shell.place(FRAME);
    const out = blank();
    const x = FRAME.left + FRAME.width * 0.3 - 30;
    expect(shell.probe(x, FRAME.top + FRAME.height * 0.5, 2, out)).toBe(true);
    expect(out.distance).toBeLessThan(shell.reach);
    expect(out.nx).toBeLessThan(-0.9);
    expect(Math.hypot(out.nx, out.ny, out.nz)).toBeCloseTo(1);
    expect([out.ry, out.rz]).toEqual([0, 1]);
    expect(shell.probe(x, FRAME.top + FRAME.height * 0.21, 0, out)).toBe(true);
    expect([out.ry, out.rz]).toEqual([-1, 0]);
    expect(shell.probe(-500, 200, 0, out)).toBe(false);
    expect(shell.probe(x, FRAME.top + FRAME.height * 0.5, 5000, out)).toBe(false);
  });

  it("only routes under the statue when the floor leaves room", () => {
    const shell = createShell(GRID);
    const x = FRAME.left + FRAME.width * 0.3 - 30;
    const y = FRAME.top + FRAME.height * 0.79;
    const out = blank();
    shell.place({ ...FRAME, floor: 800 });
    shell.probe(x, y, 1, out);
    expect([out.ry, out.rz]).toEqual([1, 0]);
    shell.place({ ...FRAME, floor: FRAME.top + FRAME.height * 0.82 });
    shell.probe(x, y, 1, out);
    expect([out.ry, out.rz]).toEqual([0, 1]);
    const lower = FRAME.top + FRAME.height * 0.82 + 400 * Math.sin(FLOOR_PITCH);
    shell.place({ ...FRAME, floor: lower });
    shell.probe(x, y, -400, out);
    expect(out.ry).not.toBe(1);
  });

  it("mirrors the outline when the statue is flipped", () => {
    const lopsided = boxGrid(20, 20, 1.5, { u0: 0.1, u1: 0.4, v0: 0.2, v1: 0.8 });
    const shell = createShell(lopsided);
    shell.place(FRAME);
    const left = FRAME.left + FRAME.width * 0.25;
    const right = FRAME.left + FRAME.width * 0.75;
    const y = FRAME.top + FRAME.height / 2;
    expect(shell.distance(left, y, 0)).toBeLessThan(0);
    expect(shell.distance(right, y, 0)).toBeGreaterThan(0);
    shell.place({ ...FRAME, mirrored: true });
    expect(shell.distance(left, y, 0)).toBeGreaterThan(0);
    expect(shell.distance(right, y, 0)).toBeLessThan(0);
  });
});
