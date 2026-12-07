import {
  decodeShell,
  isShellSource,
  outline,
  routeAround,
  shellSpan,
  statueShell,
  type RouteInput,
  type ShellGrid,
  type ShellSource,
} from "@/lib/name-mark/shell-grid";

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

function source(values: number[], columns: number, rows: number): ShellSource {
  const bytes = Int8Array.from(values);
  return {
    source: "test.png",
    width: 100,
    height: 200,
    columns,
    rows,
    range: 0.5,
    data: Buffer.from(bytes.buffer).toString("base64"),
  };
}

const GRID = boxGrid(20, 20, 1.5);
const ROUTE: Omit<RouteInput, "u" | "v" | "z"> = {
  height: 300,
  clearance: 90,
  around: 0.5,
  ahead: 1,
  floor: 2,
};

describe("isShellSource", () => {
  it("accepts a complete source and rejects anything else", () => {
    expect(isShellSource(source([0, 0], 1, 2))).toBe(true);
    expect(isShellSource(null)).toBe(false);
    expect(isShellSource("shell")).toBe(false);
    expect(isShellSource({ ...source([0], 1, 1), rows: 0 })).toBe(false);
    expect(isShellSource({ ...source([0], 1, 1), data: 7 })).toBe(false);
    expect(isShellSource({ ...source([0], 1, 1), width: Number.NaN })).toBe(false);
  });
});

describe("decodeShell", () => {
  it("restores signed distances and the image aspect", () => {
    const grid = decodeShell(source([-127, 0, 127, 64], 2, 2));
    expect(grid.columns).toBe(2);
    expect(grid.rows).toBe(2);
    expect(grid.aspect).toBe(2);
    expect(grid.values[0]).toBeCloseTo(-0.5);
    expect(grid.values[1]).toBe(0);
    expect(grid.values[2]).toBeCloseTo(0.5);
    expect(grid.values[3]).toBeCloseTo((64 / 127) * 0.5);
  });

  it("refuses a grid whose cell count does not match its size", () => {
    expect(() => decodeShell(source([0, 0, 0], 2, 2))).toThrow("expected 4");
  });
});

describe("statueShell", () => {
  it("decodes the baked statue outline with the statue's proportions", () => {
    const grid = statueShell();
    expect(grid).not.toBeNull();
    if (!grid) return;
    expect(grid.columns * grid.rows).toBe(grid.values.length);
    expect(grid.aspect).toBeCloseTo(1440 / 1024);
    expect(outline(grid, 0.5, 0.5)).toBeLessThan(0);
    expect(outline(grid, 0.02, 0.02)).toBeGreaterThan(0);
    expect(statueShell()).toBe(grid);
  });
});

describe("outline", () => {
  it("is negative inside the solid and positive outside it", () => {
    expect(outline(GRID, 0.5, 0.5)).toBeLessThan(0);
    expect(outline(GRID, 0.1, 0.5)).toBeGreaterThan(0);
    expect(outline(GRID, 0.5, 0.05)).toBeGreaterThan(0);
  });

  it("keeps growing beyond the grid on every side, including below", () => {
    expect(outline(GRID, -0.5, 0.5)).toBeGreaterThan(outline(GRID, 0, 0.5));
    expect(outline(GRID, 0.5, 1.5)).toBeGreaterThan(outline(GRID, 0.5, 1));
    expect(outline(GRID, 0.5, 1.5)).toBeGreaterThan(0.5);
    expect(outline(GRID, 0.5, -0.5)).toBeGreaterThan(outline(GRID, 0.5, 0));
  });
});

describe("shellSpan", () => {
  it("records the first and last solid column of each row", () => {
    const span = shellSpan(GRID);
    expect(span.first[0]).toBe(GRID.columns);
    expect(span.last[0]).toBe(-1);
    expect(span.first[10]).toBe(6);
    expect(span.last[10]).toBe(13);
  });
});

describe("routeAround", () => {
  const span = shellSpan(GRID);
  const route = (u: number, v: number, z: number, extra: Partial<RouteInput> = {}): string =>
    routeAround(GRID, span, { ...ROUTE, u, v, z, ...extra });

  it("sends grains arriving near the top over it", () => {
    expect(route(0.1, 0.22, 0)).toBe("over");
  });

  it("sends grains arriving near the bottom under it when there is room", () => {
    expect(route(0.1, 0.78, 0)).toBe("under");
  });

  it("goes around in depth instead of under when the floor leaves no room", () => {
    expect(route(0.1, 0.78, 3, { floor: 0.8 })).toBe("front");
    expect(route(0.1, 0.78, -3, { floor: 0.8 })).toBe("behind");
  });

  it("sends grains at middle heights in front or behind by their depth", () => {
    expect(route(0.1, 0.5, 4)).toBe("front");
    expect(route(0.1, 0.5, -4)).toBe("behind");
  });

  it("keeps grains already clear above or below on their side", () => {
    expect(route(0.1, 0.1, 0)).toBe("over");
    expect(route(0.1, 0.92, 0)).toBe("under");
    expect(route(0.1, -0.5, 0)).toBe("over");
    expect(route(0.1, 1.5, 0)).toBe("under");
  });

  it("goes around in depth when nothing lies ahead", () => {
    const empty = boxGrid(4, 4, 1, { u0: 2, u1: 3, v0: 2, v1: 3 });
    expect(routeAround(empty, shellSpan(empty), { ...ROUTE, u: 0.5, v: 0.5, z: -1 })).toBe(
      "behind",
    );
  });

  it("looks ahead in the mirrored direction when the statue is flipped", () => {
    expect(route(0.9, 0.22, 4)).toBe("front");
    expect(route(0.9, 0.22, 4, { ahead: -1 })).toBe("over");
  });

  it("prefers going over a tall detour only when it is shorter than going around", () => {
    expect(route(0.1, 0.3, 0)).toBe("over");
    expect(route(0.1, 0.3, 0, { around: 0.1 })).toBe("front");
  });
});
