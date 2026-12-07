import type { NewsprintContext, NewsprintSpec } from "./newsprint-layout";
import type { Random } from "./wind";

const STAIN_GRID = 32;

export function stainGrid(random: Random): Float32Array {
  const blots = Array.from({ length: 7 }, () => ({
    x: random(),
    y: random(),
    r: 0.15 + random() * 0.35,
    k: 0.04 + random() * 0.06,
  }));
  const cells = STAIN_GRID + 1;
  const grid = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const u = i / STAIN_GRID;
      const v = j / STAIN_GRID;
      grid[j * cells + i] = blots.reduce((sum, b) => {
        const d = Math.hypot(u - b.x, v - b.y) / b.r;
        return d < 1 ? sum + b.k * (1 - d * d) : sum;
      }, 0);
    }
  }
  return grid;
}

export function age(context: NewsprintContext, spec: NewsprintSpec, random: Random): void {
  const image = context.getImageData(0, 0, spec.size, spec.size);
  const { data } = image;
  const stain = stainGrid(random);
  const cells = STAIN_GRID + 1;
  for (let y = 0; y < spec.size; y++) {
    const gy = (y / spec.size) * STAIN_GRID;
    const y0 = Math.min(STAIN_GRID - 1, Math.floor(gy));
    const fy = gy - y0;
    for (let x = 0; x < spec.size; x++) {
      const gx = (x / spec.size) * STAIN_GRID;
      const x0 = Math.min(STAIN_GRID - 1, Math.floor(gx));
      const fx = gx - x0;
      const a = stain[y0 * cells + x0] + (stain[y0 * cells + x0 + 1] - stain[y0 * cells + x0]) * fx;
      const b =
        stain[(y0 + 1) * cells + x0] +
        (stain[(y0 + 1) * cells + x0 + 1] - stain[(y0 + 1) * cells + x0]) * fx;
      const yellow = a + (b - a) * fy;
      const grain = (random() - 0.5) * 14;
      const i = (y * spec.size + x) * 4;
      data[i] = data[i] * (1 - yellow * 0.2) + grain;
      data[i + 1] = data[i + 1] * (1 - yellow * 0.6) + grain;
      data[i + 2] = data[i + 2] * (1 - yellow * 1.3) + grain;
    }
  }
  context.putImageData(image, 0, 0);
}
