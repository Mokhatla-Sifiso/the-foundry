import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import opentype, { type PathCommand } from "opentype.js";

const WEIGHT = process.argv[2] ?? "800";
if (!/^[1-9]00$/.test(WEIGHT)) throw new Error(`unsupported weight ${WEIGHT}`);
const SOURCE = `node_modules/@fontsource/inter-tight/files/inter-tight-latin-${WEIGHT}-normal.woff`;
const TARGET = process.argv[3] ?? `src/lib/name-mark/inter-tight-${WEIGHT}.json`;
const CHARS = "abcdefghijklmnopqrstuvwxyz";

type Command = (string | number)[];

function command(c: PathCommand): Command {
  const n = (v: number | undefined): number => Math.round((v ?? 0) * 100) / 100;
  switch (c.type) {
    case "M":
    case "L":
      return [c.type, n(c.x), n(c.y)];
    case "Q":
      return ["Q", n(c.x1), n(c.y1), n(c.x), n(c.y)];
    case "C":
      return ["C", n(c.x1), n(c.y1), n(c.x2), n(c.y2), n(c.x), n(c.y)];
    case "Z":
      return ["Z"];
  }
}

const file = readFileSync(resolve(SOURCE));
const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const glyphs = Object.fromEntries(
  CHARS.split("").map((char) => {
    const g = font.charToGlyph(char);
    return [
      char,
      {
        advance: g.advanceWidth ?? 0,
        bounds: [g.xMin ?? 0, g.yMin ?? 0, g.xMax ?? 0, g.yMax ?? 0],
        path: g.path.commands.map(command),
      },
    ];
  }),
);
const data = {
  family: "Inter Tight",
  weight: Number(WEIGHT),
  unitsPerEm: font.unitsPerEm,
  ascender: font.ascender,
  descender: font.descender,
  glyphs,
};
writeFileSync(resolve(TARGET), `${JSON.stringify(data)}\n`);
process.stdout.write(`wrote ${CHARS.length} glyphs to ${TARGET}\n`);
