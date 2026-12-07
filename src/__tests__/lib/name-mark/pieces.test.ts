import { NAME_DAMAGE } from "@/lib/name-mark/chips";
import {
  CHUNK,
  PIECE_FALL,
  PIECE_KINDS,
  PIECE_SHAPES,
  chunkPlanes,
  chunkPoints,
  isCarvedFace,
  planPieces,
  type Plane,
} from "@/lib/name-mark/pieces";

const UPM = 2048;
const NAME = Array.from("mzwakhe");

function dot(plane: Plane, p: { x: number; y: number; z: number }): number {
  return plane.normal.x * p.x + plane.normal.y * p.y + plane.normal.z * p.z;
}

describe("planPieces", () => {
  const pieces = planPieces(NAME, UPM);
  const chips = NAME.flatMap((char) => NAME_DAMAGE[char] ?? []);

  it("drops exactly one slab per chip plus shards and crumbs", () => {
    expect(pieces.filter((p) => p.kind === "slab")).toHaveLength(chips.length);
    const shards = pieces.filter((p) => p.kind === "shard").length;
    const crumbs = pieces.filter((p) => p.kind === "crumb").length;
    expect(shards).toBeGreaterThanOrEqual(chips.length * PIECE_KINDS.shard.count[0]);
    expect(shards).toBeLessThanOrEqual(chips.length * PIECE_KINDS.shard.count[1]);
    expect(crumbs).toBeGreaterThanOrEqual(chips.length * PIECE_KINDS.crumb.count[0]);
    expect(crumbs).toBeLessThanOrEqual(chips.length * PIECE_KINDS.crumb.count[1]);
  });

  it("is deterministic", () => {
    expect(planPieces(NAME, UPM)).toEqual(pieces);
  });

  it("rests every piece clear of the letter face, sized from its chip", () => {
    pieces.forEach((piece) => {
      expect(piece.dz).toBeGreaterThan(piece.radius + PIECE_FALL.clear - 1e-9);
      expect(piece.shape).toBeGreaterThanOrEqual(0);
      expect(piece.shape).toBeLessThan(PIECE_SHAPES);
      expect(piece.letter).toBeGreaterThanOrEqual(0);
      expect(piece.letter).toBeLessThan(NAME.length);
      const chip = (NAME_DAMAGE[NAME[piece.letter]] ?? []).find((c) => c.x === piece.anchor);
      expect(chip).toBeDefined();
      const kind = PIECE_KINDS[piece.kind];
      const scale = kind.relative ? (chip?.size ?? 0) : 1;
      expect(piece.radius).toBeGreaterThanOrEqual(kind.radius[0] * scale - 1e-9);
      expect(piece.radius).toBeLessThanOrEqual(kind.radius[1] * scale + 1e-9);
    });
  });

  it("scatters pieces from high chips further than pieces from the foot", () => {
    const fromFoot = pieces.filter((p) => {
      const chip = (NAME_DAMAGE[NAME[p.letter]] ?? []).find((c) => c.x === p.anchor);
      return chip?.y === 0;
    });
    fromFoot.forEach((p) => {
      expect(Math.abs(p.dx)).toBeLessThanOrEqual(
        PIECE_FALL.spread[0] * PIECE_KINDS[p.kind].spread + 1e-9,
      );
    });
  });

  it("plans nothing for undamaged letters", () => {
    expect(planPieces(["x", "y"], UPM)).toEqual([]);
  });
});

describe("chunkPlanes", () => {
  it("starts from a carved block and adds a cluster of fracture cuts", () => {
    const planes = chunkPlanes(42);
    expect(planes.length).toBeGreaterThanOrEqual(6 + CHUNK.cuts[0]);
    expect(planes.length).toBeLessThanOrEqual(6 + CHUNK.cuts[1]);
    planes.slice(0, 6).forEach((p) => expect(isCarvedFace(p.normal)).toBe(true));
    planes.forEach((p) => {
      expect(p.offset).toBeGreaterThan(0);
      expect(Math.hypot(p.normal.x, p.normal.y, p.normal.z)).toBeCloseTo(1);
    });
  });
});

describe("chunkPoints", () => {
  it("returns the distinct corners of the cut block", () => {
    const planes = chunkPlanes(7);
    const points = chunkPoints(planes);
    expect(points.length).toBeGreaterThanOrEqual(4);
    points.forEach((p) => {
      planes.forEach((plane) => expect(dot(plane, p)).toBeLessThanOrEqual(plane.offset + 1e-4));
      const touching = planes.filter((plane) => Math.abs(dot(plane, p) - plane.offset) < 1e-4);
      expect(touching.length).toBeGreaterThanOrEqual(3);
    });
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i];
        const b = points[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(1e-4);
      }
    }
  });

  it("is the eight corners of an uncut block", () => {
    const box = chunkPlanes(3).slice(0, 6);
    expect(chunkPoints(box)).toHaveLength(8);
  });
});

describe("isCarvedFace", () => {
  it("tells carved block faces from fracture cuts", () => {
    expect(isCarvedFace({ x: 0, y: -1, z: 0 })).toBe(true);
    expect(isCarvedFace({ x: 0.6, y: 0.8, z: 0 })).toBe(false);
  });
});
