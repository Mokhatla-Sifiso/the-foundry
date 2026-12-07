import {
  BufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { createRandom } from "@/lib/name-mark/wind";
import {
  PIECE_SHAPES,
  chunkPlanes,
  chunkPoints,
  isCarvedFace,
  type PieceSpec,
} from "@/lib/name-mark/pieces";

export interface PieceAnchor {
  x: number;
  z: number;
}

export type AnchorOf = (letter: number, x: number) => PieceAnchor | null;

export interface PieceField {
  place(anchorOf: AnchorOf, fontPx: number, floorWorld: number): void;
  dispose(): void;
}

interface Face {
  normal: Vector3;
  area: number;
}

interface Shape {
  geometry: BufferGeometry;
  points: Vector3[];
  faces: Face[];
  mesh: InstancedMesh;
  specs: PieceSpec[];
}

const RESTING_FACES = 4;
const WORN_BREAK = 0.15;
const DOWN = new Vector3(0, -1, 0);
const UP = new Vector3(0, 1, 0);

function hullFaces(geometry: BufferGeometry): { faces: Face[]; faceOf: number[] } {
  const position = geometry.getAttribute("position");
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const faces: Face[] = [];
  const faceOf: number[] = [];
  for (let i = 0; i + 2 < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    const cross = b.sub(a).cross(c.sub(a));
    const area = cross.length() / 2;
    const normal = area > 0 ? cross.normalize() : new Vector3(0, 1, 0);
    let index = faces.findIndex((f) => f.normal.dot(normal) > 0.999);
    if (index < 0) {
      index = faces.length;
      faces.push({ normal: normal.clone(), area: 0 });
    }
    faces[index].area += area;
    faceOf.push(index);
  }
  return { faces, faceOf };
}

function shapeGeometry(seed: number): {
  geometry: BufferGeometry;
  points: Vector3[];
  faces: Face[];
} {
  const points = chunkPoints(chunkPlanes(seed)).map((p) => new Vector3(p.x, p.y, p.z));
  const geometry = new ConvexGeometry(points);
  const { faces, faceOf } = hullFaces(geometry);
  const random = createRandom(seed * 31 + 7);
  const fresh = faces.map((f) => (isCarvedFace(f.normal) || random() < WORN_BREAK ? 0 : 1));
  const flags = new Float32Array(faceOf.length * 3);
  faceOf.forEach((face, t) => flags.fill(fresh[face], t * 3, t * 3 + 3));
  geometry.setAttribute("aFracture", new BufferAttribute(flags, 1));
  const ranked = [...faces].sort((x, y) => y.area - x.area);
  return { geometry, points, faces: ranked };
}

export function createPieceField(
  parent: Object3D,
  material: Material,
  specs: ReadonlyArray<PieceSpec>,
): PieceField {
  const shapes: Shape[] = [];
  for (let k = 0; k < PIECE_SHAPES; k++) {
    const mine = specs.filter((s) => s.shape === k);
    if (mine.length === 0) continue;
    const { geometry, points, faces } = shapeGeometry(4021 + k * 613);
    const mesh = new InstancedMesh(geometry, material, mine.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    parent.add(mesh);
    shapes.push({ geometry, points, faces, mesh, specs: mine });
  }

  const matrix = new Matrix4();
  const rest = new Quaternion();
  const turn = new Quaternion();
  const scale = new Vector3();
  const normal = new Vector3();
  const point = new Vector3();
  const position = new Vector3();
  const hidden = new Matrix4().makeScale(0, 0, 0);

  const place = (anchorOf: AnchorOf, fontPx: number, floorWorld: number): void => {
    shapes.forEach((shape) => {
      shape.specs.forEach((spec, i) => {
        const anchor = anchorOf(spec.letter, spec.anchor);
        if (!anchor) {
          shape.mesh.setMatrixAt(i, hidden);
          return;
        }
        const face = shape.faces[spec.face % Math.min(RESTING_FACES, shape.faces.length)];
        const radius = spec.radius * fontPx;
        scale.set(spec.stretch.x * radius, spec.stretch.y * radius, spec.stretch.z * radius);
        normal
          .set(
            face.normal.x / spec.stretch.x,
            face.normal.y / spec.stretch.y,
            face.normal.z / spec.stretch.z,
          )
          .normalize();
        rest.setFromUnitVectors(normal, DOWN);
        turn.setFromAxisAngle(UP, spec.yaw);
        rest.premultiply(turn);
        let lowest = Infinity;
        shape.points.forEach((p) => {
          point.copy(p).multiply(scale).applyQuaternion(rest);
          lowest = Math.min(lowest, point.y);
        });
        position.set(anchor.x + spec.dx * fontPx, floorWorld - lowest, anchor.z + spec.dz * fontPx);
        matrix.compose(position, rest, scale);
        shape.mesh.setMatrixAt(i, matrix);
      });
      shape.mesh.instanceMatrix.needsUpdate = true;
    });
  };

  const dispose = (): void => {
    shapes.forEach((shape) => {
      shape.mesh.removeFromParent();
      shape.mesh.dispose();
      shape.geometry.dispose();
    });
  };

  return { place, dispose };
}
