import { NAME_FONT } from "@/lib/name-mark/font";
import { NAME_DOOR, placeLetters, type CharBox } from "@/lib/name-mark/layout";
import type { MarbleFrame, MarbleScene } from "./marble-scene";
import type { SceneTheme } from "./scene-light";

export interface MarbleMount {
  root: HTMLElement;
  label: HTMLElement;
  baseline: HTMLElement;
  canvas: HTMLCanvasElement;
  text: string;
  onReady: (ready: boolean) => void;
}

const MAX_DPR = 2;
const LEAF_MANIFEST = "/img/hero-leaves.json";

function readTheme(): SceneTheme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function charBoxes(label: HTMLElement, text: string, originX: number, zoom: number): CharBox[] {
  const node = label.firstChild;
  if (!(node instanceof Text)) return [];
  const range = document.createRange();
  let offset = 0;
  return Array.from(text).map((char) => {
    range.setStart(node, offset);
    range.setEnd(node, offset + char.length);
    offset += char.length;
    return { char, left: (range.getBoundingClientRect().left - originX) / zoom };
  });
}

export function mountMarbleName({
  root,
  label,
  baseline,
  canvas,
  text,
  onReady,
}: MarbleMount): () => void {
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  if (!context) return () => undefined;

  let scene: MarbleScene | null = null;
  let stopped = false;
  let visible = true;
  let frameId = 0;
  let previous = 0;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const measure = (): MarbleFrame | null => {
    const rect = root.getBoundingClientRect();
    const zoom = root.offsetWidth > 0 ? rect.width / root.offsetWidth : 0;
    if (!(zoom > 0)) return null;
    const style = getComputedStyle(root);
    const fontPx = parseFloat(style.fontSize);
    const bleedX = -canvas.offsetLeft;
    const bleedY = -canvas.offsetTop;
    const boxes = charBoxes(label, text, rect.left, zoom).map((b) => ({
      ...b,
      left: b.left + bleedX,
    }));
    const base = (baseline.getBoundingClientRect().bottom - rect.top) / zoom + bleedY;
    const view = parseFloat(style.getPropertyValue("--name-floor-view"));
    return {
      width: canvas.clientWidth,
      height: canvas.clientHeight,
      dpr: Math.min(window.devicePixelRatio || 1, MAX_DPR),
      fontPx,
      floorView: Number.isFinite(view) && view > 0 ? view : canvas.clientHeight - base,
      letters: placeLetters(NAME_FONT, boxes, base, fontPx, NAME_DOOR),
    };
  };

  const running = (): boolean =>
    Boolean(scene) && !stopped && visible && !motion.matches && !document.hidden;

  const tick = (now: number): void => {
    const dt = previous > 0 ? (now - previous) / 1000 : 0;
    previous = now;
    scene?.advance(dt);
    scene?.draw();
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

  const relayout = (): void => {
    if (!scene) return;
    const frame = measure();
    if (!frame || frame.width <= 0 || frame.height <= 0) return;
    scene.layout(frame);
    scene.draw();
  };

  const resizer = new ResizeObserver(relayout);
  resizer.observe(root);

  const watcher = new IntersectionObserver(
    ([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      sync();
    },
    { rootMargin: "120px 0px" },
  );
  watcher.observe(root);

  const themes = new MutationObserver(() => {
    if (!scene) return;
    scene.setTheme(readTheme());
    scene.draw();
  });
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  const onMotion = (): void => {
    sync();
    scene?.draw();
  };
  motion.addEventListener("change", onMotion);
  document.addEventListener("visibilitychange", sync);

  const onLost = (event: Event): void => {
    event.preventDefault();
    stopped = true;
    sync();
    onReady(false);
  };
  canvas.addEventListener("webglcontextlost", onLost);

  const fonts = typeof document.fonts === "undefined" ? Promise.resolve() : document.fonts.ready;
  Promise.all([fonts, import("./marble-scene")])
    .then(([, mod]) => {
      if (stopped) return;
      scene = mod.createMarbleScene(canvas, context, NAME_FONT, Array.from(text), NAME_DOOR);
      scene.setTheme(readTheme());
      relayout();
      onReady(true);
      sync();
      scene
        .loadLeaves(LEAF_MANIFEST)
        .then(() => scene?.draw())
        .catch(() => undefined);
    })
    .catch(() => {
      onReady(false);
    });

  return () => {
    stopped = true;
    sync();
    resizer.disconnect();
    watcher.disconnect();
    themes.disconnect();
    motion.removeEventListener("change", onMotion);
    document.removeEventListener("visibilitychange", sync);
    canvas.removeEventListener("webglcontextlost", onLost);
    scene?.dispose();
    scene = null;
  };
}
