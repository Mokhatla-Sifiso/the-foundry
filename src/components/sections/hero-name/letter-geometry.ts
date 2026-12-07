import {
  BufferAttribute,
  ExtrudeGeometry,
  Path,
  Shape,
  ShapePath,
  Vector2,
  Vector3,
  type BufferGeometry,
  type InterleavedBufferAttribute,
} from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { NAME_DAMAGE, chipContour, type Fracture } from "@/lib/name-mark/chips";
import { closestOnPath, distanceToPath, type Vec2 } from "@/lib/name-mark/contour";
import { fractureOffset, scoopProgress } from "@/lib/name-mark/fracture";
import { cleanPath, type Glyph, type GlyphSet } from "@/lib/name-mark/font";
import { taperPoint, type DoorSpec } from "@/lib/name-mark/layout";

const EXTRUDE_STEPS = 16;

const FRACTURE_EDGE = 2.5;

const FRACTURE_FACET = 0.55;

const FACE_A = new Vector3();

const FACE_B = new Vector3();

const FACE_C = new Vector3();

const CURVE_SEGMENTS = 12;

export function hingeOf(glyph: Glyph, spec: DoorSpec): number {
  return spec.hinge === "left" ? glyph.bounds[0] : glyph.bounds[2];
}

function samePoint(a: Vec2, b: Vec2): boolean {
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
}

function contourPoints(points: ReadonlyArray<Vector2>): Vec2[] {
  const out: Vec2[] = [];
  points.forEach((p) => {
    const prev = out[out.length - 1];
    if (!prev || !samePoint(prev, p)) out.push({ x: p.x, y: p.y });
  });
  if (out.length > 1 && samePoint(out[0], out[out.length - 1])) out.pop();
  return out;
}

function chippedShapes(
  glyph: Glyph,
  char: string,
  font: GlyphSet,
): { shapes: Shape[]; fractures: Fracture[] } {
  const path = new ShapePath();
  cleanPath(glyph.path).forEach((c) => {
    switch (c[0]) {
      case "M":
        path.moveTo(c[1], c[2]);
        return;
      case "L":
        path.lineTo(c[1], c[2]);
        return;
      case "Q":
        path.quadraticCurveTo(c[1], c[2], c[3], c[4]);
        return;
      case "C":
        path.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
        return;
      case "Z":
        return;
    }
  });
  const damage = NAME_DAMAGE[char] ?? [];
  const fractures: Fracture[] = [];
  const shapes = path.toShapes().map((shape) => {
    const extracted = shape.extractPoints(CURVE_SEGMENTS);
    let outline = contourPoints(extracted.shape);
    damage.forEach((spec) => {
      const result = chipContour(outline, spec, font.unitsPerEm);
      if (!result.fracture) return;
      outline = result.points;
      fractures.push(result.fracture);
    });
    const chipped = new Shape(outline.map((p) => new Vector2(p.x, p.y)));
    chipped.holes = extracted.holes.map(
      (hole) => new Path(contourPoints(hole).map((p) => new Vector2(p.x, p.y))),
    );
    return chipped;
  });
  return { shapes, fractures };
}

export function glyphGeometry(
  glyph: Glyph,
  char: string,
  font: GlyphSet,
  spec: DoorSpec,
): BufferGeometry {
  const { shapes, fractures } = chippedShapes(glyph, char, font);
  const bevel = spec.bevel * font.unitsPerEm;
  const depth = Math.max(spec.depth * font.unitsPerEm - bevel * 2, bevel);
  const raw = new ExtrudeGeometry(shapes, {
    depth,
    steps: EXTRUDE_STEPS,
    curveSegments: 1,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 4,
  });
  raw.translate(0, 0, -(depth + bevel));
  const hinge = hingeOf(glyph, spec);
  const position = raw.getAttribute("position");
  const fracture = new Float32Array(position.count);
  const sides = raw.groups.filter((g) => g.materialIndex === 1);
  const isSide = (i: number): boolean => sides.some((g) => i >= g.start && i < g.start + g.count);
  for (let i = 0; i < position.count; i++) {
    let flat = { x: position.getX(i), y: position.getY(i) };
    const z = position.getZ(i);
    const depthBack = Math.max(0, -z);
    fractures.forEach((f) => {
      if (distanceToPath(f.path, flat) >= bevel * FRACTURE_EDGE) return;
      flat = closestOnPath(f.path, flat);
      if (isSide(i)) fracture[i] = Math.max(fracture[i], 1 - scoopProgress(depthBack, f));
    });
    let x = flat.x;
    let y = flat.y;
    fractures.forEach((f) => {
      const offset = fractureOffset(flat, depthBack, f, bevel);
      x += offset.x;
      y += offset.y;
    });
    const p = taperPoint({ x, y, z }, hinge, spec, font.unitsPerEm);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  for (let i = 0; i + 2 < fracture.length; i += 3) {
    if (fracture[i] > 0 && fracture[i + 1] > 0 && fracture[i + 2] > 0) continue;
    fracture[i] = 0;
    fracture[i + 1] = 0;
    fracture[i + 2] = 0;
  }
  raw.setAttribute("aFracture", new BufferAttribute(fracture, 1));
  const smooth = toCreasedNormals(raw, (38 * Math.PI) / 180);
  if (smooth !== raw) raw.dispose();
  flattenCaps(smooth);
  facetFractures(smooth);
  return smooth;
}

type VertexAttribute = BufferAttribute | InterleavedBufferAttribute;

function setFaceNormal(
  position: VertexAttribute,
  normal: VertexAttribute,
  i: number,
  facet = 1,
): void {
  FACE_A.fromBufferAttribute(position, i);
  FACE_B.fromBufferAttribute(position, i + 1);
  FACE_C.fromBufferAttribute(position, i + 2);
  const face = FACE_B.sub(FACE_A).cross(FACE_C.sub(FACE_A));
  if (face.lengthSq() === 0) return;
  face.normalize();
  for (let k = 0; k < 3; k++) {
    FACE_A.fromBufferAttribute(normal, i + k)
      .lerp(face, facet)
      .normalize();
    normal.setXYZ(i + k, FACE_A.x, FACE_A.y, FACE_A.z);
  }
}

function facetFractures(geometry: BufferGeometry): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const flags = geometry.getAttribute("aFracture");
  for (let i = 0; i + 2 < flags.count; i += 3) {
    if (flags.getX(i) > 0) setFaceNormal(position, normal, i, FRACTURE_FACET);
  }
  normal.needsUpdate = true;
}

function flattenCaps(geometry: BufferGeometry): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  geometry.groups
    .filter((g) => g.materialIndex === 0)
    .forEach((g) => {
      for (let i = g.start; i + 2 < g.start + g.count; i += 3) setFaceNormal(position, normal, i);
    });
  normal.needsUpdate = true;
}
