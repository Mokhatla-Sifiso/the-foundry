import data from "./inter-tight-900.json";

export type GlyphCommand =
  | readonly ["M" | "L", number, number]
  | readonly ["Q", number, number, number, number]
  | readonly ["C", number, number, number, number, number, number]
  | readonly ["Z"];

export interface Glyph {
  advance: number;
  bounds: readonly [number, number, number, number];
  path: ReadonlyArray<GlyphCommand>;
}

export interface GlyphSet {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  glyphs: Readonly<Record<string, Glyph>>;
}

const ARITY: Readonly<Record<string, number>> = { M: 2, L: 2, Q: 4, C: 6, Z: 0 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseCommand(value: unknown): GlyphCommand {
  if (!Array.isArray(value) || typeof value[0] !== "string" || !(value[0] in ARITY)) {
    throw new Error("Invalid glyph command");
  }
  const args = value.slice(1);
  if (args.length !== ARITY[value[0]] || !args.every(isNumber)) {
    throw new Error(`Invalid arguments for glyph command ${value[0]}`);
  }
  return value as unknown as GlyphCommand;
}

function parseGlyph(value: unknown): Glyph {
  if (!isRecord(value) || !isNumber(value.advance) || !Array.isArray(value.path)) {
    throw new Error("Invalid glyph");
  }
  const { bounds } = value;
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(isNumber)) {
    throw new Error("Invalid glyph bounds");
  }
  return {
    advance: value.advance,
    bounds: [bounds[0], bounds[1], bounds[2], bounds[3]],
    path: value.path.map(parseCommand),
  };
}

export function parseGlyphSet(value: unknown): GlyphSet {
  if (
    !isRecord(value) ||
    !isNumber(value.unitsPerEm) ||
    value.unitsPerEm <= 0 ||
    !isNumber(value.ascender) ||
    !isNumber(value.descender) ||
    !isRecord(value.glyphs)
  ) {
    throw new Error("Invalid glyph set");
  }
  const glyphs = Object.fromEntries(
    Object.entries(value.glyphs).map(([char, glyph]) => [char, parseGlyph(glyph)]),
  );
  return {
    unitsPerEm: value.unitsPerEm,
    ascender: value.ascender,
    descender: value.descender,
    glyphs,
  };
}

export const NAME_FONT: GlyphSet = parseGlyphSet(data);

export function glyphFor(font: GlyphSet, char: string): Glyph | null {
  return font.glyphs[char] ?? null;
}

function endPoint(c: GlyphCommand): readonly [number, number] | null {
  switch (c[0]) {
    case "M":
    case "L":
      return [c[1], c[2]];
    case "Q":
      return [c[3], c[4]];
    case "C":
      return [c[5], c[6]];
    case "Z":
      return null;
  }
}

function same(a: readonly [number, number] | null, b: readonly [number, number] | null): boolean {
  return a !== null && b !== null && a[0] === b[0] && a[1] === b[1];
}

export function cleanPath(path: ReadonlyArray<GlyphCommand>): GlyphCommand[] {
  const out: GlyphCommand[] = [];
  let current: readonly [number, number] | null = null;
  let start: readonly [number, number] | null = null;
  path.forEach((c, i) => {
    const end = endPoint(c);
    if (c[0] === "M") {
      start = end;
    } else if (c[0] === "L") {
      const closing = path[i + 1]?.[0] === "Z" || path[i + 1]?.[0] === "M" || i === path.length - 1;
      if (same(end, current) || (closing && same(end, start))) return;
    }
    out.push(c);
    if (end) current = end;
  });
  return out;
}
