import { FLOOR_PITCH, floorCameraPose, toScreen } from "@/lib/name-mark/stage";

const FLOOR_Y = 420;
const FLOOR_WORLD = -380;
const DISTANCE = 4000;

describe("floorCameraPose", () => {
  it("looks down on the floor at a fixed 24 degree pitch by default", () => {
    expect(FLOOR_PITCH).toBeCloseTo((24 * Math.PI) / 180);
    expect(floorCameraPose(FLOOR_Y, FLOOR_WORLD, DISTANCE).pitch).toBe(FLOOR_PITCH);
  });

  it("puts the floor line at the requested screen row for every x", () => {
    const pose = floorCameraPose(FLOOR_Y, FLOOR_WORLD, DISTANCE);
    [0, 250, 1440].forEach((x) => {
      const screen = toScreen({ x, y: FLOOR_WORLD, z: 0 }, pose);
      expect(screen.x).toBeCloseTo(x);
      expect(screen.y).toBeCloseTo(FLOOR_Y);
    });
  });

  it("keeps the floor line exactly the camera distance away", () => {
    const pose = floorCameraPose(FLOOR_Y, FLOOR_WORLD, DISTANCE);
    expect(toScreen({ x: 10, y: FLOOR_WORLD, z: 0 }, pose).depth).toBeCloseTo(DISTANCE);
  });

  it("honours a custom pitch", () => {
    const pitch = 0.3;
    const pose = floorCameraPose(FLOOR_Y, FLOOR_WORLD, DISTANCE, pitch);
    expect(pose.pitch).toBe(pitch);
    expect(toScreen({ x: 0, y: FLOOR_WORLD, z: 0 }, pose).y).toBeCloseTo(FLOOR_Y);
  });
});

describe("toScreen", () => {
  const pose = floorCameraPose(FLOOR_Y, FLOOR_WORLD, DISTANCE);

  it("drops floor points in front of the letters lower and lifts those behind higher", () => {
    const front = toScreen({ x: 0, y: FLOOR_WORLD, z: 100 }, pose);
    const behind = toScreen({ x: 0, y: FLOOR_WORLD, z: -100 }, pose);
    expect(front.y).toBeCloseTo(FLOOR_Y + 100 * Math.sin(FLOOR_PITCH));
    expect(behind.y).toBeCloseTo(FLOOR_Y - 100 * Math.sin(FLOOR_PITCH));
    expect(front.depth).toBeLessThan(behind.depth);
  });

  it("foreshortens height by the cosine of the pitch", () => {
    const raised = toScreen({ x: 0, y: FLOOR_WORLD + 200, z: 0 }, pose);
    expect(FLOOR_Y - raised.y).toBeCloseTo(200 * Math.cos(FLOOR_PITCH));
  });
});
