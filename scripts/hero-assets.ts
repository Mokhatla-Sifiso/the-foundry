import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const PROXY = process.env.LITELLM_URL ?? "http://localhost:4000";
const KEY = process.env.LITELLM_MASTER_KEY ?? "";
const MODEL = process.env.HERO_IMAGE_MODEL ?? "image-openai";
const RAW_DIR = "out/hero-assets";
const ATLAS = { columns: 4, rows: 2, cell: 256, pad: 6 };
const ATLAS_IMAGE = "public/img/hero-leaves.webp";
const ATLAS_MANIFEST = "public/img/hero-leaves.json";

const LEAF_STYLE =
  "Ultra-realistic macro studio photograph of a single fallen autumn leaf, seen from directly above, centred, the whole leaf in frame with a generous margin. Dry, brittle and crunchy: crisp curled edges, fine raised veins, natural blemishes, a few tiny holes, darker dried rim, matte surface with a faint waxy sheen. Soft even overhead light, no cast shadow, transparent background, nothing else in frame, no text.";

const LEAVES = [
  "an English oak leaf with rounded lobes, toasted brown with darker umber patches",
  "a five-pointed maple leaf, rust and red-brown, its lobe tips curling upward",
  "an oval beech leaf with straight parallel veins, copper brown",
  "a large crinkled sycamore leaf, dark umber with faded ochre patches",
  "a small birch leaf with a serrated edge, tan to mustard brown",
  "a long sweet chestnut leaf with a saw-toothed edge, deep chocolate brown",
  "a tightly curled and crumpled oak leaf, brittle, dark brown",
  "a torn fragment of a dry maple leaf with a ragged broken edge, chestnut brown",
] as const;

interface ImageResponse {
  data?: { b64_json?: string }[];
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Rgba {
  data: Buffer;
  width: number;
  height: number;
}

interface AtlasEntry {
  u: number;
  v: number;
  w: number;
  h: number;
}

function requireKey(): void {
  if (!KEY) {
    throw new Error(
      "LITELLM_MASTER_KEY is not set in this shell. Export it, then run the script again.",
    );
  }
}

async function callImages(path: string, init: RequestInit, label: string): Promise<Buffer> {
  requireKey();
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await fetch(`${PROXY}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${KEY}`, ...init.headers },
    });
    if (response.ok) {
      const body = (await response.json()) as ImageResponse;
      const encoded = body.data?.[0]?.b64_json;
      if (!encoded) throw new Error(`${label}: the proxy answered without image data`);
      return Buffer.from(encoded, "base64");
    }
    const detail = (await response.text()).slice(0, 600);
    const retry = response.status === 429 || response.status >= 500;
    if (!retry || attempt === 3) {
      throw new Error(`${label}: ${response.status} ${response.statusText} ${detail}`);
    }
    console.warn(`${label}: ${response.status}, retrying (${attempt}/3)`);
    await new Promise((resolve) => setTimeout(resolve, 4000 * attempt));
  }
  throw new Error(`${label}: no response`);
}

function generate(prompt: string, label: string): Promise<Buffer> {
  return callImages(
    "/v1/images/generations",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        prompt,
        n: 1,
        size: "1024x1024",
        quality: "high",
        background: "transparent",
        output_format: "png",
      }),
    },
    label,
  );
}

async function rgba(input: Buffer): Promise<Rgba> {
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function alphaBounds(image: Rgba, threshold = 8): Bounds {
  let left = image.width;
  let top = image.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] > threshold) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < 0) throw new Error("the image has no opaque pixels");
  return { left, top, right: right + 1, bottom: bottom + 1 };
}

function bleedColour(image: Rgba, passes: number): void {
  const { data, width, height } = image;
  const filled = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) filled[i] = data[i * 4 + 3] > 0 ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) {
    const next = filled.slice();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (filled[i]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const j = ny * width + nx;
            if (!filled[j]) continue;
            r += data[j * 4];
            g += data[j * 4 + 1];
            b += data[j * 4 + 2];
            n++;
          }
        }
        if (n === 0) continue;
        data[i * 4] = Math.round(r / n);
        data[i * 4 + 1] = Math.round(g / n);
        data[i * 4 + 2] = Math.round(b / n);
        next[i] = 1;
      }
    }
    filled.set(next);
  }
}

async function leafCell(raw: Buffer): Promise<{ cell: Buffer; w: number; h: number }> {
  const image = await rgba(raw);
  const box = alphaBounds(image);
  const inner = ATLAS.cell - ATLAS.pad * 2;
  const scale = inner / Math.max(box.right - box.left, box.bottom - box.top);
  const w = Math.max(1, Math.round((box.right - box.left) * scale));
  const h = Math.max(1, Math.round((box.bottom - box.top) * scale));
  const leaf = await sharp(raw)
    .ensureAlpha()
    .extract({
      left: box.left,
      top: box.top,
      width: box.right - box.left,
      height: box.bottom - box.top,
    })
    .resize(w, h, { kernel: "lanczos3" })
    .png()
    .toBuffer();
  const cell = await sharp({
    create: {
      width: ATLAS.cell,
      height: ATLAS.cell,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: leaf,
        left: Math.round((ATLAS.cell - w) / 2),
        top: Math.round((ATLAS.cell - h) / 2),
      },
    ])
    .png()
    .toBuffer();
  return { cell, w, h };
}

async function buildLeaves(): Promise<void> {
  const raws: Buffer[] = [];
  for (const [i, leaf] of LEAVES.entries()) {
    const file = join(RAW_DIR, `leaf-${i + 1}.png`);
    const raw = await readFile(file).catch(async () => {
      console.log(`generating leaf ${i + 1}/${LEAVES.length}: ${leaf}`);
      const made = await generate(`${LEAF_STYLE} The leaf: ${leaf}.`, `leaf ${i + 1}`);
      await writeFile(file, made);
      return made;
    });
    raws.push(raw);
  }

  const width = ATLAS.columns * ATLAS.cell;
  const height = ATLAS.rows * ATLAS.cell;
  const cells = await Promise.all(raws.map(leafCell));
  const atlas = await rgba(
    await sharp({
      create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite(
        cells.map(({ cell }, i) => ({
          input: cell,
          left: (i % ATLAS.columns) * ATLAS.cell,
          top: Math.floor(i / ATLAS.columns) * ATLAS.cell,
        })),
      )
      .png()
      .toBuffer(),
  );
  bleedColour(atlas, 12);
  await sharp(atlas.data, { raw: { width, height, channels: 4 } })
    .webp({ quality: 92, alphaQuality: 100, effort: 6 })
    .toFile(ATLAS_IMAGE);

  const entries: AtlasEntry[] = cells.map(({ w, h }, i) => {
    const column = i % ATLAS.columns;
    const row = Math.floor(i / ATLAS.columns);
    const left = column * ATLAS.cell + (ATLAS.cell - w) / 2;
    const top = row * ATLAS.cell + (ATLAS.cell - h) / 2;
    const round = (n: number): number => Math.round(n * 1e5) / 1e5;
    return {
      u: round(left / width),
      v: round(1 - (top + h) / height),
      w: round(w / width),
      h: round(h / height),
    };
  });
  await writeFile(
    ATLAS_MANIFEST,
    `${JSON.stringify({ image: ATLAS_IMAGE.replace(/^public/, ""), leaves: entries })}\n`,
  );
  console.log(`wrote ${ATLAS_IMAGE} and ${ATLAS_MANIFEST}`);
}

async function main(): Promise<void> {
  await mkdir(RAW_DIR, { recursive: true });
  await buildLeaves();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
