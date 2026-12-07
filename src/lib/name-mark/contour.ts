export interface Vec2 {
  x: number;
  y: number;
}

export function signedArea(points: ReadonlyArray<Vec2>): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function nearestIndex(points: ReadonlyArray<Vec2>, at: Vec2): number {
  let best = 0;
  let bestDistance = Infinity;
  points.forEach((p, i) => {
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  });
  return best;
}

export function lerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export interface PathHit {
  point: Vec2;
  segment: number;
  t: number;
  distance: number;
}

export function nearestOnPath(path: ReadonlyArray<Vec2>, p: Vec2): PathHit {
  let best: PathHit = { point: path[0], segment: 0, t: 0, distance: Infinity };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t = len > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
    const q = { x: a.x + dx * t, y: a.y + dy * t };
    const distance = Math.hypot(q.x - p.x, q.y - p.y);
    if (distance < best.distance) best = { point: q, segment: i, t, distance };
  }
  return best;
}

export function closestOnPath(path: ReadonlyArray<Vec2>, p: Vec2): Vec2 {
  return nearestOnPath(path, p).point;
}

export function distanceToPath(path: ReadonlyArray<Vec2>, p: Vec2): number {
  return nearestOnPath(path, p).distance;
}
