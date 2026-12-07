import {
  AIR_LAYERS,
  airCount,
  rescaleAir,
  seedAir,
  type AirField,
  type AirLayer,
} from "@/lib/name-mark/air";
import { stepAir } from "@/lib/name-mark/air-step";
import { createShell, type Shell, type ShellFrame } from "@/lib/name-mark/shell";
import { statueShell } from "@/lib/name-mark/shell-grid";
import { createRandom, type Random } from "@/lib/name-mark/wind";
import { drawPanes, paint, sortBuckets, type Pane, type Surface } from "./air-pane";

export interface AirMountOptions {
  far: HTMLCanvasElement;
  near: HTMLCanvasElement;
  readyClass: string;
  shield?: HTMLElement | null;
  seed?: number;
}

const MAX_DPR = 2;
const MAX_EDGE = 4096;
const WARMUP = { seconds: 2, step: 1 / 30 };
const EM_SHARE = 0.2;
const EM_MIN = 48;
const THEME_SHADE = { light: 0.62, dark: 0.42 } as const;
const LAYERS: ReadonlyArray<AirLayer> = ["far", "near"];

function readShade(): number {
  return document.documentElement.getAttribute("data-theme") === "dark"
    ? THEME_SHADE.dark
    : THEME_SHADE.light;
}

export function isMirrored(transform: string): boolean {
  const match = /^matrix(?:3d)?\(\s*([-+\d.eE]+)/.exec(transform.trim());
  return match ? Number(match[1]) < 0 : false;
}

export function mountAirSand({
  far,
  near,
  readyClass,
  shield = null,
  seed = 20261206,
}: AirMountOptions): () => void {
  const host = far.parentElement;
  const farContext = far.getContext("2d");
  const nearContext = near.getContext("2d");
  if (!host || !farContext || !nearContext) return () => undefined;

  const random: Random = createRandom(seed);
  const surfaces: Surface[] = [
    { canvas: far, context: farContext, front: false },
    { canvas: near, context: nearContext, front: true },
  ];
  const panes: Pane[] = LAYERS.map((layer) => ({
    spec: AIR_LAYERS[layer],
    grains: [],
    buckets: [],
    colors: [],
  }));
  const grid = shield ? statueShell() : null;
  const shell: Shell | null = grid ? createShell(grid) : null;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let field: AirField = { width: 0, height: 0, em: 1 };
  let mirrored = false;
  let dpr = 1;
  let time = 0;
  let previous = 0;
  let frameId = 0;
  let visible = true;
  let stopped = false;

  const measure = (): AirField => {
    const width = host.clientWidth;
    const height = host.clientHeight;
    const mark = host.querySelector<HTMLElement>(".hero-mark");
    const fontPx = mark ? parseFloat(getComputedStyle(mark).fontSize) : NaN;
    const em = Number.isFinite(fontPx) && fontPx > 0 ? fontPx : Math.max(EM_MIN, width * EM_SHARE);
    const baseline = host.querySelector<HTMLElement>(".marble-name-baseline");
    const line = baseline
      ? baseline.getBoundingClientRect().bottom - host.getBoundingClientRect().top
      : NaN;
    const floor = Number.isFinite(line) && line > 0 && line <= height ? line : height;
    return { width, height, em, floor };
  };

  const locate = (): void => {
    if (!shell || !shield) return;
    const box = shield.getBoundingClientRect();
    const origin = host.getBoundingClientRect();
    const frame: ShellFrame = {
      left: box.left - origin.left,
      top: box.top - origin.top,
      width: box.width,
      height: box.height,
      mirrored,
      floor: field.floor,
    };
    shell.place(frame.width > 0 && frame.height > 0 ? frame : null);
  };

  const draw = (): void => drawPanes(surfaces, panes, field, dpr);

  const step = (dt: number): void => {
    time += dt;
    panes.forEach((pane) =>
      pane.grains.forEach((g) => stepAir(g, time, dt, field, pane.spec, random, shell)),
    );
  };

  const overlaid = (): boolean =>
    surfaces.every(({ canvas }) => getComputedStyle(canvas).position === "absolute");

  const layout = (): void => {
    if (!overlaid()) return;
    const next = measure();
    if (next.width <= 0 || next.height <= 0) return;
    dpr = Math.min(
      window.devicePixelRatio || 1,
      MAX_DPR,
      MAX_EDGE / Math.max(next.width, next.height),
    );
    const fresh = field.width === 0;
    surfaces.forEach(({ canvas }) => {
      canvas.width = Math.round(next.width * dpr);
      canvas.height = Math.round(next.height * dpr);
    });
    panes.forEach((pane) => {
      if (!fresh) rescaleAir(pane.grains, field, next);
      const want = airCount(next, pane.spec);
      if (want > pane.grains.length) {
        pane.grains.push(...seedAir(want - pane.grains.length, next, pane.spec, random));
      } else {
        pane.grains.length = want;
      }
      sortBuckets(pane);
    });
    field = next;
    mirrored = shield ? isMirrored(getComputedStyle(shield).transform) : false;
    locate();
    if (fresh) {
      for (let t = 0; t < WARMUP.seconds; t += WARMUP.step) step(WARMUP.step);
      surfaces.forEach(({ canvas }) => canvas.classList.add(readyClass));
    }
    draw();
  };

  const running = (): boolean =>
    !stopped && field.width > 0 && visible && !motion.matches && !document.hidden;

  const tick = (now: number): void => {
    const dt = previous > 0 ? Math.min((now - previous) / 1000, 1 / 20) : 0;
    previous = now;
    if (dt > 0) {
      locate();
      step(dt);
    }
    draw();
    frameId = running() ? requestAnimationFrame(tick) : 0;
  };

  const sync = (): void => {
    if (running()) {
      if (!frameId) {
        previous = 0;
        frameId = requestAnimationFrame(tick);
      }
    } else if (frameId) {
      cancelAnimationFrame(frameId);
      frameId = 0;
    }
  };

  const retheme = (): void => {
    const shade = readShade();
    panes.forEach((pane) => paint(pane, shade));
    draw();
  };

  panes.forEach((pane) => paint(pane, readShade()));
  layout();

  const resizer = new ResizeObserver(layout);
  resizer.observe(host);
  resizer.observe(far);
  const watcher = new IntersectionObserver(
    ([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      sync();
    },
    { rootMargin: "120px 0px" },
  );
  watcher.observe(host);
  const themes = new MutationObserver(retheme);
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const onMotion = (): void => {
    sync();
    draw();
  };
  motion.addEventListener("change", onMotion);
  document.addEventListener("visibilitychange", sync);
  sync();

  return () => {
    stopped = true;
    if (frameId) cancelAnimationFrame(frameId);
    resizer.disconnect();
    watcher.disconnect();
    themes.disconnect();
    motion.removeEventListener("change", onMotion);
    document.removeEventListener("visibilitychange", sync);
  };
}
