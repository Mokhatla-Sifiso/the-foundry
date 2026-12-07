import {
  AIR_SIZE_LEVELS,
  sizeOf,
  type AirField,
  type AirGrain,
  type AirLayerSpec,
} from "@/lib/name-mark/air";
import { SAND_MINERALS } from "@/lib/name-mark/sand";

export interface Pane {
  spec: AirLayerSpec;
  grains: AirGrain[];
  buckets: number[][];
  colors: string[];
}

export interface Surface {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  front: boolean;
}

const SHUTTER = 1 / 60;
const MIN_STREAK = 0.35;

function bucketOf(grain: AirGrain): number {
  return grain.mineral * AIR_SIZE_LEVELS + grain.size;
}

export function sortBuckets(pane: Pane): void {
  pane.buckets = Array.from({ length: SAND_MINERALS.length * AIR_SIZE_LEVELS }, () => []);
  pane.grains.forEach((g, i) => pane.buckets[bucketOf(g)]?.push(i));
}

export function paint(pane: Pane, shade: number): void {
  pane.colors = SAND_MINERALS.map(({ rgb }) => {
    const [r, g, b] = rgb.map((c) => Math.round(Math.min(1, c * shade) * 255));
    return `rgba(${r}, ${g}, ${b}, ${pane.spec.alpha})`;
  });
}

export function drawPanes(
  surfaces: ReadonlyArray<Surface>,
  panes: ReadonlyArray<Pane>,
  field: AirField,
  dpr: number,
): void {
  surfaces.forEach(({ context }) => {
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, field.width, field.height);
    context.lineCap = "round";
  });
  panes.forEach((pane) => {
    const { grains } = pane;
    pane.buckets.forEach((members, b) => {
      if (members.length === 0) return;
      const size = sizeOf(grains[members[0]], pane.spec);
      const color = pane.colors[Math.floor(b / AIR_SIZE_LEVELS)];
      surfaces.forEach(({ context, front }) => {
        let drawn = 0;
        context.beginPath();
        members.forEach((i) => {
          const g = grains[i];
          if (g.z >= 0 !== front) return;
          let dx = g.vx * SHUTTER;
          let dy = g.vy * SHUTTER;
          if (Math.hypot(dx, dy) < MIN_STREAK) {
            dx = MIN_STREAK;
            dy = 0;
          }
          context.moveTo(g.x, g.y);
          context.lineTo(g.x - dx, g.y - dy);
          drawn++;
        });
        if (drawn === 0) return;
        context.lineWidth = size;
        context.strokeStyle = color;
        context.stroke();
      });
    });
  });
}
