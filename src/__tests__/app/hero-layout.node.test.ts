import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { HERO_STATUE } from "@/lib/constants";
import { NAME_FONT, glyphFor } from "@/lib/name-mark/font";
import nameGlyphs from "@/lib/name-mark/inter-tight-900.json";
import { NAME_DOOR, placeLetters, visibleExtent } from "@/lib/name-mark/layout";

const NAME = "mzwakhe";
const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

function ruleBody(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`missing rule ${selector}`);
  return css.slice(start, css.indexOf("}", start));
}

function numberProperty(body: string, name: string): number {
  const match = new RegExp(`${name}:\\s*(-?[\\d.]+)(em)?;`).exec(body);
  if (!match) throw new Error(`missing ${name}`);
  return Number(match[1]);
}

interface Alpha {
  width: number;
  height: number;
  at: (x: number, y: number) => number;
}

function predict(filter: number, a: number, b: number, c: number): number {
  if (filter === 1) return a;
  if (filter === 2) return b;
  if (filter === 3) return (a + b) >> 1;
  if (filter === 4) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    return pb <= pc ? b : c;
  }
  return 0;
}

function readAlpha(file: string): Alpha {
  const data = readFileSync(file);
  let offset = 8;
  let width = 0;
  let height = 0;
  const chunks: Buffer[] = [];
  while (offset < data.length) {
    const length = data.readUInt32BE(offset);
    const type = data.toString("ascii", offset + 4, offset + 8);
    const body = data.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) {
        throw new Error("expected an 8-bit, non-interlaced RGBA png");
      }
    }
    if (type === "IDAT") chunks.push(body);
    offset += length + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? pixels[y * stride + i - 4] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + i] : 0;
      const c = i >= 4 && y > 0 ? pixels[(y - 1) * stride + i - 4] : 0;
      pixels[y * stride + i] = (raw[start + 1 + i] + predict(filter, a, b, c)) & 255;
    }
  }
  return { width, height, at: (x, y) => pixels[y * stride + x * 4 + 3] };
}

interface Silhouette {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

function mirroredSilhouette(alpha: Alpha): Silhouette {
  let top = -1;
  let bottom = -1;
  let left = alpha.width;
  let right = 0;
  for (let y = 0; y < alpha.height; y++) {
    for (let x = 0; x < alpha.width; x++) {
      if (alpha.at(x, y) > 8) {
        if (top < 0) top = y;
        bottom = y;
        left = Math.min(left, alpha.width - 1 - x);
        right = Math.max(right, alpha.width - x);
      }
    }
  }
  return {
    top: top / alpha.height,
    bottom: (alpha.height - 1 - bottom) / alpha.height,
    left: left / alpha.width,
    right: right / alpha.width,
  };
}

interface NameExtents {
  lsb: number;
  ink: number;
  reach: number;
  xHeight: number;
}

function nameExtents(tracking: number): NameExtents {
  const fontPx = 1000;
  const scale = fontPx / NAME_FONT.unitsPerEm;
  let pen = 0;
  const boxes = Array.from(NAME).map((char) => {
    const box = { char, left: pen };
    pen += (glyphFor(NAME_FONT, char)?.advance ?? 0) * scale + tracking * fontPx;
    return box;
  });
  const bounds = boxes.map((box) => glyphFor(NAME_FONT, box.char)?.bounds ?? [0, 0, 0, 0]);
  const inkLeft = bounds[0][0] * scale;
  const inkRight = boxes[boxes.length - 1].left + bounds[bounds.length - 1][2] * scale;
  const visible = placeLetters(NAME_FONT, boxes, 0, fontPx, NAME_DOOR).map((place, i) => {
    const width = (bounds[i][2] - bounds[i][0]) * scale;
    const extent = visibleExtent(width, NAME_DOOR.depth * fontPx, fontPx, NAME_DOOR);
    return [place.hingeX + extent.left, place.hingeX + extent.right];
  });
  const left = Math.min(...visible.map(([l]) => l));
  const right = Math.max(...visible.map(([, r]) => r));
  const tops = (chars: string): number =>
    Math.max(...Array.from(chars).map((char) => glyphFor(NAME_FONT, char)?.bounds[3] ?? 0));
  return {
    lsb: inkLeft / fontPx,
    ink: (inkRight - inkLeft) / fontPx,
    reach: Math.max(inkLeft - left, right - inkRight) / fontPx,
    xHeight: tops(NAME.replace(/[bdfhklt]/g, "")) / NAME_FONT.unitsPerEm,
  };
}

describe("hero name and statue layout", () => {
  const inner = ruleBody(".hero-inner");
  const mark = ruleBody(".hero-mark");

  it("sizes and centres the statue by its real silhouette, not its transparent canvas", () => {
    const alpha = readAlpha(join(process.cwd(), "public", HERO_STATUE.src));
    expect([alpha.width, alpha.height]).toEqual([HERO_STATUE.width, HERO_STATUE.height]);
    expect(ruleBody(".hero-statue-art")).toContain("scaleX(-1)");
    const measured = mirroredSilhouette(alpha);
    expect(numberProperty(inner, "--statue-head")).toBeCloseTo(measured.top, 2);
    expect(numberProperty(inner, "--statue-heel")).toBeCloseTo(measured.bottom, 3);
    expect((measured.left + measured.right) / 2).toBeCloseTo(0.5, 2);
  });

  it("describes the turned marble name with its real weight, ink, overhang and x-height", () => {
    expect(numberProperty(mark, "font-weight")).toBe(nameGlyphs.weight);
    const measured = nameExtents(numberProperty(mark, "letter-spacing"));
    expect(numberProperty(inner, "--name-lsb")).toBeCloseTo(measured.lsb, 3);
    const ink = numberProperty(inner, "--name-ink");
    expect(ink).toBeGreaterThanOrEqual(measured.ink);
    expect(ink - measured.ink).toBeLessThan(0.01);
    const reach = numberProperty(inner, "--name-reach");
    expect(reach).toBeGreaterThanOrEqual(measured.reach);
    expect(reach - measured.reach).toBeLessThan(0.015);
    expect(numberProperty(inner, "--name-xh")).toBeCloseTo(measured.xHeight, 3);
  });

  it("knows where the baseline sits inside the name's line box", () => {
    const lineHeight = numberProperty(mark, "line-height");
    const ascender = NAME_FONT.ascender / NAME_FONT.unitsPerEm;
    const content = (NAME_FONT.ascender - NAME_FONT.descender) / NAME_FONT.unitsPerEm;
    const baseline = (lineHeight - content) / 2 + ascender;
    expect(numberProperty(inner, "--name-descent")).toBeCloseTo(lineHeight - baseline, 3);
  });

  it("keeps the whole floor reflection between the baseline and the canvas edge", () => {
    const bleed = numberProperty(ruleBody(".marble-name"), "--name-bleed");
    const descent = numberProperty(inner, "--name-descent");
    expect(numberProperty(inner, "--name-floor")).toBeCloseTo(bleed + descent, 3);
  });

  it("lets the statue cut into the top of the letters without hiding them", () => {
    const cut = numberProperty(inner, "--statue-cut");
    expect(cut).toBeGreaterThan(0);
    expect(cut).toBeLessThanOrEqual(0.3);
  });
});
