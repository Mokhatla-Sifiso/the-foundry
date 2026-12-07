import {
  SCRAP_CONTACTS,
  SCRAP_LANE,
  bendCentre,
  bendPoint,
  lowestContact,
  scrapLane,
} from "@/lib/name-mark/scrap-shape";

describe("scrapLane", () => {
  it("keeps scraps clear of the fallen marble when the floor is deep enough", () => {
    expect(scrapLane({ width: 5, near: 0.03, far: 1.2 })).toEqual({
      width: 5,
      near: SCRAP_LANE.front,
      far: 1.2,
    });
  });

  it("falls back to the whole floor when it is too shallow", () => {
    expect(scrapLane({ width: 5, near: 0.03, far: 0.5 })).toEqual({
      width: 5,
      near: 0.03,
      far: 0.5,
    });
  });
});

describe("bendPoint", () => {
  it("leaves an uncurled sheet flat and lifts a curled sheet's edges", () => {
    const point = { x: 0, y: 0, z: 0 };
    expect(bendPoint(0.4, 0.2, 0, point)).toEqual({ x: 0.4, y: 0, z: 0.2 });
    bendPoint(0, 0.2, 3, point);
    expect(point.y).toBeCloseTo(0);
    bendPoint(0.5, 0.2, 3, point);
    expect(point.y).toBeGreaterThan(0.2);
    expect(point.x).toBeLessThan(0.5);
    expect(point.z).toBe(0.2);
  });

  it("keeps the sheet's length along the bend", () => {
    const a = bendPoint(0.1, 0, 4, { x: 0, y: 0, z: 0 });
    const b = { ...bendPoint(0.11, 0, 4, { x: 0, y: 0, z: 0 }) };
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(0.01, 4);
  });
});

describe("bendCentre", () => {
  it("sits between the sheet and its curl axis", () => {
    expect(bendCentre(0)).toBe(0);
    const centre = bendCentre(4);
    expect(centre).toBeGreaterThan(0);
    expect(centre).toBeLessThan(1 / 4);
  });
});

describe("lowestContact", () => {
  it("finds the lowest point of the bent sheet under a rotation", () => {
    expect(SCRAP_CONTACTS.length).toBeGreaterThan(9);
    expect(lowestContact(0, (p) => p.y)).toBe(0);
    expect(lowestContact(4, (p) => p.y)).toBeCloseTo(-bendCentre(4));
    const top = bendPoint(0.45, 0, 4, { x: 0, y: 0, z: 0 }).y - bendCentre(4);
    expect(lowestContact(4, (p) => -p.y)).toBeCloseTo(-top);
  });
});
