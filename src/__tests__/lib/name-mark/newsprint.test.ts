import {
  NEWSPRINT,
  type NewsprintContext,
  type NewsprintSpec,
} from "@/lib/name-mark/newsprint-layout";
import { photoTone, typesetNewsprint } from "@/lib/name-mark/newsprint";
import { createRandom } from "@/lib/name-mark/wind";

const SMALL: NewsprintSpec = { ...NEWSPRINT, size: 256, margin: 8, columns: 4, gutter: 6 };

interface Recorded {
  context: NewsprintContext;
  texts: Array<{ text: string; x: number; y: number; font: string }>;
  arcs: number;
  strokes: number;
  pixels: number;
}

function record(size: number): Recorded {
  const recorded: Recorded = {
    context: {} as NewsprintContext,
    texts: [],
    arcs: 0,
    strokes: 0,
    pixels: 0,
  };
  const data = new Uint8ClampedArray(size * size * 4).fill(200);
  const context: NewsprintContext = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "10px serif",
    textBaseline: "alphabetic",
    fillRect: () => undefined,
    fillText: (text: string, x: number, y: number) => {
      recorded.texts.push({ text, x, y, font: context.font });
    },
    measureText: (text: string) => {
      const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(context.font)?.[1] ?? "10");
      return { width: text.length * px * 0.5 } as TextMetrics;
    },
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    stroke: () => {
      recorded.strokes++;
    },
    arc: () => {
      recorded.arcs++;
    },
    fill: () => undefined,
    getImageData: () => ({ data, width: size, height: size, colorSpace: "srgb" }) as ImageData,
    putImageData: (image: ImageData) => {
      recorded.pixels = image.data.length / 4;
    },
  };
  recorded.context = context;
  return recorded;
}

describe("photoTone", () => {
  it("stays within the printable range", () => {
    for (let i = 0; i < 400; i++) {
      const tone = photoTone((i % 20) / 20, Math.floor(i / 20) / 20, i * 0.37);
      expect(tone).toBeGreaterThanOrEqual(0);
      expect(tone).toBeLessThanOrEqual(1);
    }
  });
});

describe("typesetNewsprint", () => {
  it("sets headlines and body text inside the page and ages the paper once", () => {
    const recorded = record(SMALL.size);
    const stories = typesetNewsprint(recorded.context, createRandom(12), SMALL);
    expect(stories.length).toBeGreaterThan(0);
    expect(recorded.texts.length).toBeGreaterThan(50);
    recorded.texts.forEach(({ text, x, y }) => {
      expect(text).toMatch(/^[A-Za-z]+[.,]?$/);
      expect(x).toBeGreaterThanOrEqual(SMALL.margin - 1e-6);
      expect(x).toBeLessThan(SMALL.size - SMALL.margin);
      expect(y).toBeGreaterThan(SMALL.margin);
      expect(y).toBeLessThanOrEqual(SMALL.size - SMALL.margin + 1e-6);
    });
    expect(recorded.texts.some(({ font }) => font.startsWith("bold"))).toBe(true);
    expect(recorded.strokes).toBeGreaterThan(0);
    expect(recorded.pixels).toBe(SMALL.size * SMALL.size);
  });

  it("prints halftone photographs on some full size pages", () => {
    const pages = [1, 2, 3, 4, 5, 6].map((seed) => {
      const recorded = record(NEWSPRINT.size);
      typesetNewsprint(recorded.context, createRandom(seed));
      return recorded;
    });
    expect(pages.some((page) => page.arcs > 100)).toBe(true);
    pages.forEach((page) => {
      page.texts.forEach(({ x }) => {
        expect(x).toBeLessThan(NEWSPRINT.size - NEWSPRINT.margin);
      });
    });
  });

  it("prints the same page for the same seed", () => {
    const a = record(SMALL.size);
    const b = record(SMALL.size);
    typesetNewsprint(a.context, createRandom(21), SMALL);
    typesetNewsprint(b.context, createRandom(21), SMALL);
    expect(b.texts).toEqual(a.texts);
    expect(b.arcs).toBe(a.arcs);
  });
});
