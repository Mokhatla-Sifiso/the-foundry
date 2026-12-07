import {
  AIR_PHYSICS,
  airDepth,
  airHeight,
  floorAt,
  lifted,
  type AirField,
  type AirGrain,
  type AirLayerSpec,
  type AirObstacle,
  type AirPhysics,
  type ObstacleProbe,
} from "./air";
import { WIND, windAt, type Random, type WindSpec } from "./wind";

const STALL = 1e-6;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const probe: ObstacleProbe = { distance: 0, nx: 0, ny: 0, nz: 0, ry: 0, rz: 0 };

function steer(flow: [number, number, number], hit: ObstacleProbe, reach: number): number {
  const pull = 1 - smoothstep(0, Math.max(STALL, reach), hit.distance);
  if (pull <= 0) return 0;
  const [wx, wy, wz] = flow;
  const into = wx * hit.nx + wy * hit.ny + wz * hit.nz;
  if (into >= 0) return pull;
  const speed = Math.hypot(wx, wy, wz);
  let rx = 0;
  let ry = hit.ry;
  let rz = hit.rz;
  const against = ry * hit.ny + rz * hit.nz;
  if (against < 0) {
    rx -= against * hit.nx;
    ry -= against * hit.ny;
    rz -= against * hit.nz;
  }
  const route = Math.hypot(rx, ry, rz);
  let tx = wx - into * hit.nx;
  let ty = wy - into * hit.ny;
  let tz = wz - into * hit.nz;
  if (route > STALL) {
    const turn = -into / route;
    tx += rx * turn;
    ty += ry * turn;
    tz += rz * turn;
  }
  const scale = speed / Math.max(STALL, Math.hypot(tx, ty, tz));
  flow[0] = wx + (tx * scale - wx) * pull;
  flow[1] = wy + (ty * scale - wy) * pull;
  flow[2] = wz + (tz * scale - wz) * pull;
  return pull;
}

function respawn(
  grain: AirGrain,
  field: AirField,
  layer: AirLayerSpec,
  random: Random,
  speed: number,
  physics: AirPhysics,
): void {
  const margin = physics.margin * field.width;
  grain.x = -margin * random();
  grain.z = airDepth(field, layer, random);
  grain.y = lifted(field, grain.z, airHeight(field, random, physics), physics);
  grain.vx = speed * 0.5;
  grain.vy = 0;
  grain.vz = 0;
}

export function stepAir(
  grain: AirGrain,
  t: number,
  dt: number,
  field: AirField,
  layer: AirLayerSpec,
  random: Random,
  obstacle: AirObstacle | null = null,
  spec: WindSpec = WIND,
  physics: AirPhysics = AIR_PHYSICS,
): void {
  const em = Math.max(1, field.em);
  const wind = windAt(spec, grain.x / em, t);
  const target = wind * em * grain.carry;
  const swirl = Math.sin(t * 1.7 + grain.phase) * 0.6 + Math.sin(t * 4.3 + grain.phase * 2.3) * 0.4;
  const rise = swirl * physics.eddy * wind * em;
  const hit = obstacle?.probe(grain.x, grain.y, grain.z, probe) ? probe : null;
  const held =
    hit && obstacle ? 1 - smoothstep(0, Math.max(STALL, obstacle.reach), hit.distance) : 0;
  const floor = floorAt(field, grain.z, physics);
  const height = floor - grain.y - field.height * physics.reach;
  const above = smoothstep(0, field.height * 0.1, height) * (1 - held);
  const fall = (physics.settle + physics.sink * above) * em;
  const flow: [number, number, number] = [target, fall - rise, 0];
  const pull = hit && obstacle ? steer(flow, hit, obstacle.reach) : 0;
  const grip = physics.grip * pull;
  grain.vx += (flow[0] - grain.vx) * Math.min(1, (physics.couple + grip) * dt);
  grain.vy += (flow[1] - grain.vy) * Math.min(1, (3 + grip) * dt);
  grain.vz += (flow[2] - grain.vz) * Math.min(1, (physics.drift + grip) * dt);

  if (hit) {
    const inward = grain.vx * hit.nx + grain.vy * hit.ny + grain.vz * hit.nz;
    if (hit.distance < 0 && inward < 0) {
      grain.vx -= inward * hit.nx;
      grain.vy -= inward * hit.ny;
      grain.vz -= inward * hit.nz;
    }
  }
  grain.x += grain.vx * dt;
  grain.y += grain.vy * dt;
  grain.z += grain.vz * dt;
  if (hit) {
    const moved = grain.vx * dt * hit.nx + grain.vy * dt * hit.ny + grain.vz * dt * hit.nz;
    const depth = hit.distance + moved;
    if (depth < 0) {
      grain.x -= depth * hit.nx;
      grain.y -= depth * hit.ny;
      grain.z -= depth * hit.nz;
    }
  }

  const margin = physics.margin * field.width;
  const top = field.height * physics.ceiling;
  if (grain.x > field.width + margin) {
    respawn(grain, field, layer, random, target, physics);
  } else if (grain.x < -margin) {
    grain.x += field.width + margin;
  }
  const ground = floorAt(field, grain.z, physics);
  if (grain.y > ground) {
    grain.y = Math.max(top, 2 * ground - grain.y);
    grain.vy = -Math.abs(grain.vy) * physics.bounce - random() * physics.kick * em;
  }
  if (grain.y < top) {
    grain.y = top;
    grain.vy = Math.max(0, grain.vy);
  }
}
