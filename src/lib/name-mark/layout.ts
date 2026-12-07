import { glyphFor, type GlyphSet } from "./font";

export type HingeSide = "left" | "right";

export interface DoorSpec {
  angle: number;
  hinge: HingeSide;
  depth: number;
  bevel: number;
  focal: number;
}

export interface CharBox {
  char: string;
  left: number;
}

export interface LetterPlacement {
  char: string;
  hingeX: number;
  hingeUnits: number;
  baseline: number;
  scale: number;
  rotation: number;
  textureOffset: number;
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

export const NAME_DOOR: DoorSpec = {
  angle: 20,
  hinge: "right",
  depth: 0.3,
  bevel: 0.014,
  focal: 4.2,
};

export function doorRotation(spec: DoorSpec): number {
  const radians = (spec.angle * Math.PI) / 180;
  return spec.hinge === "left" ? radians : -radians;
}

export function hingeUnits(font: GlyphSet, char: string, hinge: HingeSide): number | null {
  const glyph = glyphFor(font, char);
  if (!glyph) return null;
  return hinge === "left" ? glyph.bounds[0] : glyph.bounds[2];
}

export interface Extent {
  left: number;
  right: number;
}

export const MIN_GAP = 0.04;

export function visibleExtent(
  width: number,
  depth: number,
  fontPx: number,
  spec: DoorSpec,
): Extent {
  const theta = (spec.angle * Math.PI) / 180;
  const focal = spec.focal * fontPx;
  const face = width * Math.cos(theta) * (focal / (focal + width * Math.sin(theta)));
  const wall = depth * Math.sin(theta) * (focal / (focal + depth * Math.cos(theta)));
  return spec.hinge === "left" ? { left: -wall, right: face } : { left: -face, right: wall };
}

export function placeLetters(
  font: GlyphSet,
  boxes: ReadonlyArray<CharBox>,
  baseline: number,
  fontPx: number,
  spec: DoorSpec,
): LetterPlacement[] {
  const scale = fontPx / font.unitsPerEm;
  const origin = boxes[0]?.left ?? 0;
  const inks = boxes.flatMap((box) => {
    const glyph = glyphFor(font, box.char);
    if (!glyph) return [];
    const inkLeft = box.left + glyph.bounds[0] * scale;
    const inkRight = box.left + glyph.bounds[2] * scale;
    return [
      { box, inkLeft, inkRight, hinge: spec.hinge === "left" ? glyph.bounds[0] : glyph.bounds[2] },
    ];
  });
  if (inks.length === 0) return [];
  const depth = spec.depth * fontPx;
  const minGap = MIN_GAP * fontPx;
  const hinges: number[] = [];
  let right = 0;
  inks.forEach((ink, i) => {
    const extent = visibleExtent(ink.inkRight - ink.inkLeft, depth, fontPx, spec);
    const gap = i === 0 ? 0 : Math.max(ink.inkLeft - inks[i - 1].inkRight, minGap);
    const hinge = (i === 0 ? 0 : right + gap) - extent.left;
    hinges.push(hinge);
    right = hinge + extent.right;
  });
  const centre = (inks[0].inkLeft + inks[inks.length - 1].inkRight) / 2;
  const shift = centre - right / 2;
  return inks.map((ink, i) => ({
    char: ink.box.char,
    hingeX: hinges[i] + shift,
    hingeUnits: ink.hinge,
    baseline,
    scale,
    rotation: doorRotation(spec),
    textureOffset: (ink.box.left - origin) / scale,
  }));
}

export function taperPoint(point: Point, hinge: number, spec: DoorSpec, unitsPerEm: number): Point {
  const turn = doorRotation(spec);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const gx = point.x - hinge;
  const across = gx * c + point.z * s;
  const depth = -gx * s + point.z * c;
  const focal = spec.focal * unitsPerEm;
  const k = focal / Math.max(focal - depth, focal * 0.2);
  const x = across * k;
  const z = depth * k;
  return {
    x: x * c - z * s + hinge,
    y: point.y * k,
    z: x * s + z * c,
  };
}

export function swingPoint(x: number, rotation: number): Point {
  return { x: x * Math.cos(rotation), y: 0, z: -x * Math.sin(rotation) };
}
