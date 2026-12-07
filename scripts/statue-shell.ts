import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const SOURCE = "public/img/statue-marble-full.png";
const OUTPUT = "src/lib/name-mark/statue-shell.json";
const COLUMNS = 64;
const SOLID = 0.5;
const CLOSE = 0.045;
const RANGE = 0.5;
const FAR = 1e20;

function transform1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

function distanceTo(feature: Uint8Array, width: number, height: number): Float64Array {
  const grid = new Float64Array(width * height);
  for (let i = 0; i < grid.length; i++) grid[i] = feature[i] ? 0 : FAR;
  const size = Math.max(width, height);
  const f = new Float64Array(size);
  const d = new Float64Array(size);
  const v = new Int32Array(size);
  const z = new Float64Array(size + 1);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) f[y] = grid[y * width + x];
    transform1d(f, height, d, v, z);
    for (let y = 0; y < height; y++) grid[y * width + x] = d[y];
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) f[x] = grid[y * width + x];
    transform1d(f, width, d, v, z);
    for (let x = 0; x < width; x++) grid[y * width + x] = Math.sqrt(d[x]);
  }
  return grid;
}

function invert(mask: Uint8Array): Uint8Array {
  return mask.map((m) => (m ? 0 : 1));
}

function signed(mask: Uint8Array, width: number, height: number): Float64Array {
  const toInside = distanceTo(mask, width, height);
  const toOutside = distanceTo(invert(mask), width, height);
  return toInside.map((outside, i) => (mask[i] ? -toOutside[i] : outside));
}

async function main(): Promise<void> {
  const { data, info } = await sharp(SOURCE)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const solid = new Uint8Array(width * height);
  for (let i = 0; i < solid.length; i++) solid[i] = data[i * channels + 3] / 255 >= SOLID ? 1 : 0;

  const reach = CLOSE * width;
  const toSolid = distanceTo(solid, width, height);
  const grown = Uint8Array.from(toSolid, (d) => (d <= reach ? 1 : 0));
  const toGap = distanceTo(invert(grown), width, height);
  const closed = Uint8Array.from(toGap, (d, i) => (grown[i] && d > reach ? 1 : 0));
  const field = signed(closed, width, height);

  const rows = Math.round((COLUMNS * height) / width);
  const values = new Int8Array(COLUMNS * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const x = Math.min(width - 1, Math.round(((column + 0.5) * width) / COLUMNS - 0.5));
      const y = Math.min(height - 1, Math.round(((row + 0.5) * height) / rows - 0.5));
      const d = field[y * width + x] / width;
      values[row * COLUMNS + column] = Math.round(Math.max(-1, Math.min(1, d / RANGE)) * 127);
    }
  }

  const output = {
    source: SOURCE,
    width,
    height,
    columns: COLUMNS,
    rows,
    range: RANGE,
    data: Buffer.from(values.buffer).toString("base64"),
  };
  await writeFile(OUTPUT, `${JSON.stringify(output)}\n`);
  const inside = values.reduce((n, q) => n + (q < 0 ? 1 : 0), 0);
  console.log(`${OUTPUT}: ${COLUMNS}x${rows} cells, ${inside} inside the shell`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
