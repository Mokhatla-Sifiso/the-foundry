import { NAME_FONT, glyphFor } from "@/lib/name-mark/font";
import {
  MIN_GAP,
  NAME_DOOR,
  doorRotation,
  hingeUnits,
  placeLetters,
  swingPoint,
  taperPoint,
  visibleExtent,
  type DoorSpec,
} from "@/lib/name-mark/layout";

const left: DoorSpec = { ...NAME_DOOR, hinge: "left" };
const right: DoorSpec = { ...NAME_DOOR, hinge: "right" };

describe("NAME_DOOR", () => {
  it("opens every letter 20 degrees as a deep slab with a gentle per-letter perspective", () => {
    expect(NAME_DOOR.angle).toBe(20);
    expect(NAME_DOOR.depth).toBeCloseTo(0.3);
    expect(NAME_DOOR.hinge).toBe("right");
    expect(NAME_DOOR.depth).toBeGreaterThan(NAME_DOOR.bevel * 2);
    expect(NAME_DOOR.focal).toBeGreaterThan(NAME_DOOR.depth);
  });
});

describe("doorRotation", () => {
  it("swings the free edge away from the viewer on either hinge", () => {
    const leftTurn = doorRotation(left);
    expect(leftTurn).toBeCloseTo((NAME_DOOR.angle * Math.PI) / 180);
    expect(swingPoint(1, leftTurn).z).toBeLessThan(0);
    expect(doorRotation(right)).toBeCloseTo(-leftTurn);
    expect(swingPoint(-1, doorRotation(right)).z).toBeLessThan(0);
  });
});

describe("hingeUnits", () => {
  it("hinges on the ink edge of the glyph", () => {
    const m = glyphFor(NAME_FONT, "m");
    expect(hingeUnits(NAME_FONT, "m", "left")).toBe(m?.bounds[0]);
    expect(hingeUnits(NAME_FONT, "m", "right")).toBe(m?.bounds[2]);
    expect(hingeUnits(NAME_FONT, "?", "left")).toBeNull();
  });
});

describe("visibleExtent", () => {
  it("shows the full face and no wall when the door is shut", () => {
    const shut: DoorSpec = { ...left, angle: 0 };
    const l = visibleExtent(100, 20, 200, shut);
    expect(l.left).toBeCloseTo(0);
    expect(l.right).toBeCloseTo(100);
    const r = visibleExtent(100, 20, 200, { ...shut, hinge: "right" });
    expect(r.left).toBeCloseTo(-100);
    expect(r.right).toBeCloseTo(0);
  });
  it("narrows the face and reveals the hinge-side wall as the door opens", () => {
    const open = visibleExtent(100, 20, 200, left);
    expect(open.right).toBeLessThan(100 * Math.cos((NAME_DOOR.angle * Math.PI) / 180));
    expect(open.left).toBeLessThan(0);
    const mirrored = visibleExtent(100, 20, 200, right);
    expect(mirrored.left).toBeCloseTo(-open.right);
    expect(mirrored.right).toBeCloseTo(-open.left);
  });
});

describe("placeLetters", () => {
  const fontPx = 204.8;
  const scale = fontPx / NAME_FONT.unitsPerEm;
  const boxes = [
    { char: "m", left: 100 },
    { char: " ", left: 280 },
    { char: "z", left: 320 },
    { char: "w", left: 420 },
  ];
  const ink = (char: string, left: number): [number, number] => {
    const g = glyphFor(NAME_FONT, char);
    return [left + (g?.bounds[0] ?? 0) * scale, left + (g?.bounds[2] ?? 0) * scale];
  };
  const extentOf = (char: string, spec: DoorSpec): ReturnType<typeof visibleExtent> => {
    const [l, r] = ink(char, 0);
    return visibleExtent(r - l, spec.depth * fontPx, fontPx, spec);
  };

  it.each([left, right])("places one equally turned door per drawable letter", (spec) => {
    const placed = placeLetters(NAME_FONT, boxes, 400, fontPx, spec);
    expect(placed.map((p) => p.char)).toEqual(["m", "z", "w"]);
    placed.forEach((p) => {
      expect(p.baseline).toBe(400);
      expect(p.scale).toBeCloseTo(scale);
      expect(p.rotation).toBeCloseTo(doorRotation(spec));
      expect(p.hingeUnits).toBe(hingeUnits(NAME_FONT, p.char, spec.hinge));
    });
  });
  it.each([left, right])(
    "packs the turned letters with the original gaps and keeps the word centred",
    (spec) => {
      const placed = placeLetters(NAME_FONT, boxes, 0, fontPx, spec);
      const lefts = placed.map((p) => p.hingeX + extentOf(p.char, spec).left);
      const rights = placed.map((p) => p.hingeX + extentOf(p.char, spec).right);
      const inks = [ink("m", 100), ink("z", 320), ink("w", 420)];
      for (let i = 1; i < placed.length; i++) {
        const original = Math.max(inks[i][0] - inks[i - 1][1], MIN_GAP * fontPx);
        expect(lefts[i] - rights[i - 1]).toBeCloseTo(original);
      }
      expect((lefts[0] + rights[2]) / 2).toBeCloseTo((inks[0][0] + inks[2][1]) / 2);
    },
  );
  it("runs the marble along the word from the first letter", () => {
    const placed = placeLetters(NAME_FONT, boxes, 0, fontPx, NAME_DOOR);
    expect(placed[0].textureOffset).toBe(0);
    expect(placed[1].textureOffset).toBeCloseTo(220 / scale);
  });
  it("handles an empty or undrawable word", () => {
    expect(placeLetters(NAME_FONT, [], 0, fontPx, NAME_DOOR)).toEqual([]);
    expect(placeLetters(NAME_FONT, [{ char: "?", left: 0 }], 0, fontPx, NAME_DOOR)).toEqual([]);
  });
});

describe("taperPoint", () => {
  const upm = NAME_FONT.unitsPerEm;
  const hinge = 600;
  const turn = doorRotation(right);
  const facePoint = (x: number, y: number): { x: number; y: number; z: number } => ({ x, y, z: 0 });

  it("leaves the hinge edge and the whole baseline on the floor", () => {
    expect(taperPoint(facePoint(hinge, 400), hinge, right, upm)).toEqual({
      x: hinge,
      y: 400,
      z: 0,
    });
    const foot = taperPoint(facePoint(hinge - 500, 0), hinge, right, upm);
    expect(foot.y).toBeCloseTo(0);
  });

  it("shrinks the receding side toward the hinge like a door seen in perspective", () => {
    const width = 500;
    const far = taperPoint(facePoint(hinge - width, 700), hinge, right, upm);
    const focal = right.focal * upm;
    const k = focal / (focal + width * Math.sin(-turn));
    expect(far.y).toBeCloseTo(700 * k);
    const across = Math.hypot(far.x - hinge, far.z);
    expect(across).toBeCloseTo(width * k);
    expect(far.x).toBeGreaterThan(hinge - width);
  });

  it("keeps the turned plane flat so the face stays a door, not a curve", () => {
    const a = taperPoint(facePoint(hinge - 200, 300), hinge, right, upm);
    const b = taperPoint(facePoint(hinge - 400, 300), hinge, right, upm);
    const angleA = Math.atan2(a.z, a.x - hinge);
    const angleB = Math.atan2(b.z, b.x - hinge);
    expect(angleA).toBeCloseTo(angleB);
  });

  it("clamps points at or beyond the focal plane", () => {
    const near = taperPoint({ x: hinge, y: 50, z: right.focal * upm * 2 }, hinge, right, upm);
    expect(Number.isFinite(near.y)).toBe(true);
    expect(near.y).toBeCloseTo(250);
  });
});
