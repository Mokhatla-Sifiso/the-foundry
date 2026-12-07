import data from "@/lib/name-mark/inter-tight-900.json";
import {
  NAME_FONT,
  cleanPath,
  glyphFor,
  parseGlyphSet,
  type GlyphCommand,
} from "@/lib/name-mark/font";

const valid = {
  unitsPerEm: 1000,
  ascender: 900,
  descender: -200,
  glyphs: {
    o: {
      advance: 500,
      bounds: [10, 0, 490, 500],
      path: [
        ["M", 10, 0],
        ["L", 490, 0],
        ["Q", 490, 500, 10, 500],
        ["C", 0, 1, 2, 3, 10, 0],
        ["Z"],
      ],
    },
  },
};

describe("NAME_FONT", () => {
  it("carries Inter Tight 900 metrics and every letter of the name", () => {
    expect(NAME_FONT.unitsPerEm).toBe(data.unitsPerEm);
    expect(NAME_FONT.ascender).toBeGreaterThan(0);
    expect(NAME_FONT.descender).toBeLessThan(0);
    for (const char of "mzwakhe") {
      const glyph = glyphFor(NAME_FONT, char);
      expect(glyph).not.toBeNull();
      expect(glyph?.advance).toBeGreaterThan(0);
      expect(glyph?.path[0]?.[0]).toBe("M");
      expect(glyph?.bounds[2]).toBeGreaterThan(glyph?.bounds[0] ?? Infinity);
    }
  });
  it("returns null for letters it does not carry", () => {
    expect(glyphFor(NAME_FONT, "Ж")).toBeNull();
  });
});

describe("parseGlyphSet", () => {
  it("accepts a well formed set", () => {
    const set = parseGlyphSet(valid);
    expect(set.glyphs.o.path).toHaveLength(5);
    expect(set.glyphs.o.bounds).toEqual([10, 0, 490, 500]);
  });
  it.each([
    ["a non-object", 5],
    ["a zero em", { ...valid, unitsPerEm: 0 }],
    ["missing glyphs", { ...valid, glyphs: [] }],
    ["a glyph without advance", { ...valid, glyphs: { o: { ...valid.glyphs.o, advance: "x" } } }],
    ["short bounds", { ...valid, glyphs: { o: { ...valid.glyphs.o, bounds: [1, 2, 3] } } }],
    ["an unknown command", { ...valid, glyphs: { o: { ...valid.glyphs.o, path: [["X", 1, 2]] } } }],
    ["a non-array command", { ...valid, glyphs: { o: { ...valid.glyphs.o, path: ["M"] } } }],
    ["wrong arity", { ...valid, glyphs: { o: { ...valid.glyphs.o, path: [["Q", 1, 2]] } } }],
    [
      "a non-finite argument",
      { ...valid, glyphs: { o: { ...valid.glyphs.o, path: [["L", 1, NaN]] } } },
    ],
  ])("rejects %s", (_, input) => {
    expect(() => parseGlyphSet(input)).toThrow();
  });
});

describe("cleanPath", () => {
  it("drops zero-length segments and the duplicate closing point of each contour", () => {
    const path: GlyphCommand[] = [
      ["M", 0, 0],
      ["L", 0, 0],
      ["L", 10, 0],
      ["Q", 10, 10, 0, 10],
      ["L", 0, 0],
      ["Z"],
      ["M", 2, 2],
      ["L", 4, 2],
      ["C", 4, 4, 3, 4, 2, 4],
      ["L", 2, 2],
      ["M", 5, 5],
      ["L", 6, 5],
      ["L", 5, 5],
    ];
    expect(cleanPath(path)).toEqual([
      ["M", 0, 0],
      ["L", 10, 0],
      ["Q", 10, 10, 0, 10],
      ["Z"],
      ["M", 2, 2],
      ["L", 4, 2],
      ["C", 4, 4, 3, 4, 2, 4],
      ["M", 5, 5],
      ["L", 6, 5],
    ]);
  });
  it("keeps a line back to the start when the contour continues", () => {
    const path: GlyphCommand[] = [["M", 0, 0], ["L", 5, 0], ["L", 0, 0], ["L", 0, 5], ["Z"]];
    expect(cleanPath(path)).toEqual(path);
  });
  it("leaves every glyph of the name with a real outline", () => {
    for (const char of "mzwakhe") {
      const glyph = glyphFor(NAME_FONT, char);
      const cleaned = cleanPath(glyph?.path ?? []);
      expect(cleaned.length).toBeGreaterThan(3);
      expect(cleaned.length).toBeLessThanOrEqual(glyph?.path.length ?? 0);
    }
  });
});
