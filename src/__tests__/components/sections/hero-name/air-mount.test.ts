import { isMirrored, mountAirSand } from "@/components/sections/hero-name/air-mount";
import { AIR_LAYERS, airCount } from "@/lib/name-mark/air";

interface FakeContext {
  setTransform: jest.Mock;
  clearRect: jest.Mock;
  beginPath: jest.Mock;
  moveTo: jest.Mock;
  lineTo: jest.Mock;
  stroke: jest.Mock;
  lineCap: string;
  lineWidth: number;
  strokeStyle: string;
}

function fakeContext(): FakeContext {
  return {
    setTransform: jest.fn(),
    clearRect: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    lineCap: "butt",
    lineWidth: 1,
    strokeStyle: "",
  };
}

function size(element: HTMLElement, width: number, height: number): void {
  Object.defineProperty(element, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(element, "clientHeight", { configurable: true, value: height });
}

function stage(position: string): {
  host: HTMLElement;
  far: HTMLCanvasElement;
  near: HTMLCanvasElement;
  contexts: FakeContext[];
} {
  const host = document.createElement("section");
  const mark = document.createElement("div");
  mark.className = "hero-mark";
  mark.style.fontSize = "260px";
  const far = document.createElement("canvas");
  const near = document.createElement("canvas");
  far.style.position = position;
  near.style.position = position;
  host.append(far, mark, near);
  document.body.append(host);
  size(host, 1440, 900);
  const contexts = [fakeContext(), fakeContext()];
  jest.spyOn(far, "getContext").mockReturnValue(contexts[0] as unknown as CanvasRenderingContext2D);
  jest
    .spyOn(near, "getContext")
    .mockReturnValue(contexts[1] as unknown as CanvasRenderingContext2D);
  return { host, far, near, contexts };
}

describe("mountAirSand", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    jest.restoreAllMocks();
  });

  it("sizes both layers to the hero, warms the grains up and draws crisp streaks", () => {
    const { far, near, contexts } = stage("absolute");
    const stop = mountAirSand({ far, near, readyClass: "ready" });
    [far, near].forEach((canvas) => {
      expect(canvas.width).toBe(1440);
      expect(canvas.height).toBe(900);
      expect(canvas.classList.contains("ready")).toBe(true);
    });
    contexts.forEach((context) => {
      expect(context.clearRect).toHaveBeenCalledWith(0, 0, 1440, 900);
      expect(context.stroke).toHaveBeenCalled();
      expect(context.moveTo.mock.calls.length).toBe(context.lineTo.mock.calls.length);
      expect(context.lineCap).toBe("round");
      expect(context.strokeStyle).toMatch(/^rgba\(\d+, \d+, \d+, [\d.]+\)$/);
    });
    const field = { width: 1440, height: 900, em: 260 };
    const drawn = contexts.map((context) => context.moveTo.mock.calls.length);
    expect(drawn[0] + drawn[1]).toBe(
      airCount(field, AIR_LAYERS.far) + airCount(field, AIR_LAYERS.near),
    );
    expect(drawn[0]).toBeGreaterThan(airCount(field, AIR_LAYERS.far) * 0.3);
    expect(drawn[1]).toBeGreaterThan(airCount(field, AIR_LAYERS.near));
    stop();
  });

  it("keeps drawing when it is given the statue to blow around", () => {
    const { host, far, near, contexts } = stage("absolute");
    const statue = document.createElement("div");
    statue.style.transform = "matrix(-1, 0, 0, 1, 0, 0)";
    host.append(statue);
    jest.spyOn(statue, "getBoundingClientRect").mockReturnValue({
      left: 470,
      top: 60,
      width: 500,
      height: 703,
      right: 970,
      bottom: 763,
      x: 470,
      y: 60,
      toJSON: () => ({}),
    });
    const stop = mountAirSand({ far, near, readyClass: "ready", shield: statue });
    expect(far.classList.contains("ready")).toBe(true);
    expect(contexts[0].stroke).toHaveBeenCalled();
    expect(contexts[1].stroke).toHaveBeenCalled();
    stop();
  });

  it("waits for its stylesheet before sizing, so an in-flow canvas never grows the page", () => {
    const { far, near } = stage("static");
    const stop = mountAirSand({ far, near, readyClass: "ready" });
    expect(far.width).toBe(300);
    expect(far.classList.contains("ready")).toBe(false);
    stop();
  });

  it("does nothing without a 2D context", () => {
    const { far, near } = stage("absolute");
    jest.spyOn(far, "getContext").mockReturnValue(null);
    const stop = mountAirSand({ far, near, readyClass: "ready" });
    expect(far.classList.contains("ready")).toBe(false);
    expect(() => stop()).not.toThrow();
  });

  it("recolours the grains when the theme changes", async () => {
    const { far, near, contexts } = stage("absolute");
    const stop = mountAirSand({ far, near, readyClass: "ready" });
    const before = contexts[0].strokeStyle;
    document.documentElement.setAttribute("data-theme", "dark");
    await Promise.resolve();
    expect(contexts[0].strokeStyle).not.toBe(before);
    document.documentElement.removeAttribute("data-theme");
    stop();
  });
});

describe("isMirrored", () => {
  it("reads a horizontal flip from the computed transform", () => {
    expect(isMirrored("none")).toBe(false);
    expect(isMirrored("")).toBe(false);
    expect(isMirrored("matrix(1, 0, 0, 1, 0, 0)")).toBe(false);
    expect(isMirrored("matrix(-1, 0, 0, 1, 0, 0)")).toBe(true);
    expect(isMirrored("matrix3d(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)")).toBe(true);
  });
});
