export const MARBLE_VERTEX_HEAD = `
uniform vec3 uSolidOffset;
uniform float uSolidScale;
uniform float uHeightScale;
uniform float uHeightBase;
attribute float aFracture;
varying vec3 vSolid;
varying vec3 vUp;
varying float vHeight;
varying float vFracture;
`;

export const MARBLE_VERTEX_SOLID = `
vec3 stonePosition = position;
vec3 stoneNormal = objectNormal;
#ifdef USE_INSTANCING
  stonePosition = (instanceMatrix * vec4(position, 1.0)).xyz;
  stoneNormal = mat3(instanceMatrix) * objectNormal;
#endif
vSolid = (stonePosition + uSolidOffset) * uSolidScale;
vUp = normalize(stoneNormal);
vHeight = (stonePosition.y - uHeightBase) * uHeightScale;
vFracture = aFracture;
`;

export const MARBLE_FRAGMENT_HEAD = `
uniform vec3 uStoneLight;
uniform vec3 uStoneDark;
uniform vec3 uVein;
uniform float uVeinStrength;
uniform vec3 uPatina;
uniform vec3 uGrime;
uniform vec3 uDust;
uniform vec3 uFresh;
uniform float uAge;
uniform float uCrackScale;
uniform float uBump;
varying vec3 vSolid;
varying vec3 vUp;
varying float vHeight;
varying float vFracture;

float stoneFresh = 0.0;
float stoneRough = 0.5;
float stonePolish = 0.0;
float stoneFootprint = 0.0;

float detail(float frequency) {
  return 1.0 - smoothstep(0.1, 0.3, frequency * stoneFootprint);
}

float marbleHash(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

vec3 marbleGrad(vec3 c) {
  return normalize(vec3(marbleHash(c), marbleHash(c + 19.19), marbleHash(c + 47.47)) * 2.0 - 1.0 + 1e-4);
}

float marbleNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = dot(marbleGrad(i), f);
  float n100 = dot(marbleGrad(i + vec3(1.0, 0.0, 0.0)), f - vec3(1.0, 0.0, 0.0));
  float n010 = dot(marbleGrad(i + vec3(0.0, 1.0, 0.0)), f - vec3(0.0, 1.0, 0.0));
  float n110 = dot(marbleGrad(i + vec3(1.0, 1.0, 0.0)), f - vec3(1.0, 1.0, 0.0));
  float n001 = dot(marbleGrad(i + vec3(0.0, 0.0, 1.0)), f - vec3(0.0, 0.0, 1.0));
  float n101 = dot(marbleGrad(i + vec3(1.0, 0.0, 1.0)), f - vec3(1.0, 0.0, 1.0));
  float n011 = dot(marbleGrad(i + vec3(0.0, 1.0, 1.0)), f - vec3(0.0, 1.0, 1.0));
  float n111 = dot(marbleGrad(i + vec3(1.0, 1.0, 1.0)), f - vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  );
}

float marbleFbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amp * marbleNoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    amp *= 0.5;
  }
  return sum;
}

float stoneHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float stoneNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(stoneHash(i), stoneHash(i + vec3(1.0, 0.0, 0.0)), u.x);
  float b = mix(stoneHash(i + vec3(0.0, 1.0, 0.0)), stoneHash(i + vec3(1.0, 1.0, 0.0)), u.x);
  float c = mix(stoneHash(i + vec3(0.0, 0.0, 1.0)), stoneHash(i + vec3(1.0, 0.0, 1.0)), u.x);
  float d = mix(stoneHash(i + vec3(0.0, 1.0, 1.0)), stoneHash(i + vec3(1.0, 1.0, 1.0)), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z) * 2.0 - 1.0;
}

float marbleFbmBand(vec3 p, float frequency) {
  float sum = 0.0;
  float amp = 0.5;
  float f = frequency;
  for (int i = 0; i < 5; i++) {
    sum += amp * stoneNoise(p) * detail(f);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    f *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

vec2 stoneCells(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  float f1 = 9.0;
  float f2 = 9.0;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 g = vec3(float(x), float(y), float(z));
        vec3 o = vec3(stoneHash(i + g), stoneHash(i + g + 13.1), stoneHash(i + g + 27.7));
        vec3 r = g + o - f;
        float d = dot(r, r);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) {
          f2 = d;
        }
      }
    }
  }
  return sqrt(vec2(f1, f2));
}

float stoneCrack(vec3 p, float frequency, float width, float keep) {
  vec3 q = p * frequency;
  vec3 bend = vec3(marbleFbm(q * 0.7), marbleFbm(q * 0.7 + 7.3), marbleFbm(q * 0.7 + 13.7));
  q += bend * 1.1;
  vec3 kink = vec3(stoneNoise(q * 7.0), stoneNoise(q * 7.0 + 3.1), stoneNoise(q * 7.0 + 5.7));
  q += kink * 0.05 * detail(frequency * 7.0);
  vec2 cells = stoneCells(q);
  float edge = cells.y - cells.x;
  float aa = stoneFootprint * frequency * 2.2;
  float taper = 0.55 + 0.45 * (stoneNoise(q * 3.0 + 9.1) * 0.5 + 0.5);
  float line = 1.0 - smoothstep(width * taper, width * taper + aa * 1.2, edge);
  float mask = smoothstep(keep, keep + 0.1, marbleFbm(p * frequency * 0.5 + 4.1) * 0.5 + 0.5);
  return line * mask;
}

vec3 marbleColor(vec3 p) {
  vec3 warp = vec3(
    marbleFbm(p * 0.9),
    marbleFbm(p * 0.9 + vec3(3.7, 1.9, 7.3)),
    marbleFbm(p * 0.9 + vec3(8.1, 4.4, 2.6))
  );
  vec3 q = p + 1.6 * warp;
  float band = q.x * 0.55 + q.y * 0.9 + q.z * 0.3;
  float vein = pow(1.0 - abs(sin(band * 1.7 + 2.2 * marbleFbm(q * 1.3))), 9.0);
  float hair = pow(1.0 - abs(marbleNoise(q * 2.2 + warp)), 60.0);
  float cloud = marbleFbm(p * 0.6 + warp) * 0.5 + 0.5;
  float grain = stoneNoise(p * 38.0) * 0.5 * detail(38.0) + 0.5;
  vec3 base = mix(uStoneDark, uStoneLight, smoothstep(0.2, 0.85, cloud));
  base *= mix(0.97, 1.03, grain);
  float veins = clamp((vein * 0.8 + hair * 0.2) * uVeinStrength, 0.0, 1.0);
  return mix(base, uVein, veins);
}

vec3 agedMarble(vec3 p) {
  stoneFootprint = max(length(dFdx(p)), length(dFdy(p)));
  vec3 color = marbleColor(p);
  float fresh = clamp(vFracture, 0.0, 1.0);
  float up = smoothstep(0.45, 0.9, vUp.y);
  float side = 1.0 - smoothstep(0.35, 0.7, abs(vUp.y));
  float weather = marbleFbm(p * 1.3 + 2.0) * 0.5 + 0.5;

  vec3 aged = mix(color, color * uPatina, uAge * (0.35 + 0.65 * smoothstep(0.2, 0.8, weather)));
  float stain = smoothstep(0.6, 0.82, marbleFbm(p * 0.8 + 20.0) * 0.5 + 0.5) * uAge;
  aged = mix(aged, aged * vec3(0.9, 0.8, 0.66), stain * 0.45);

  float sugar = stoneNoise(p * 40.0) * detail(40.0);
  aged *= 1.0 + 0.03 * sugar;

  float pitField = smoothstep(0.64, 0.9, marbleFbm(p * 1.7 + 3.3) * 0.5 + 0.5);
  vec2 pitCells = stoneCells(p * 26.0);
  float pit = (1.0 - smoothstep(0.03, 0.08, pitCells.x)) * pitField * uAge * detail(26.0 * 4.0);

  float base = 1.0 - smoothstep(0.0, 0.3, vHeight);
  float rising = base * (0.5 + 0.5 * (marbleFbmBand(p * 5.0 + 9.0, 5.0) * 0.5 + 0.5));
  float streak = smoothstep(0.12, 0.34, marbleFbmBand(vec3(p.x * 11.0, p.y * 0.7, p.z * 11.0) + 6.0, 11.0))
    * side * smoothstep(0.1, 0.5, vHeight) * 0.3;

  float major = stoneCrack(p, uCrackScale, 0.011, 0.46);
  float minor = stoneCrack(p + 11.3, uCrackScale * 2.2, 0.007, 0.56) * 0.6;
  float crack = max(major, minor);
  float halo = stoneCrack(p, uCrackScale, 0.04, 0.46) * 0.3;

  float grime = clamp(rising * 0.85 + streak * 1.3 + halo * 0.35 + pit * 0.5, 0.0, 1.0) * uAge;
  aged = mix(aged, aged * uGrime, grime * (1.0 - fresh * 0.8));
  aged = mix(aged, uGrime * 0.36, crack * 0.85);

  float dustField = smoothstep(0.45, 0.78, marbleFbmBand(p * 6.0 + 1.7, 6.0) * 0.5 + 0.5 + base * 0.2);
  float dust = clamp(up * (0.25 + 0.75 * dustField) + base * dustField * 0.3, 0.0, 1.0) * uAge;
  aged = mix(aged, uDust * (1.0 + 0.03 * sugar), dust * 0.6 * (1.0 - crack));

  float crystal = pow(stoneHash(floor(p * 90.0)), 60.0) * detail(90.0 * 0.5);
  float conchoid = marbleFbmBand(p * 16.0, 16.0) * 0.5 + 0.5;
  vec3 broken = uFresh * (1.0 + 0.05 * sugar) * mix(0.84, 1.0, conchoid);
  broken += crystal * 0.12;
  broken = mix(broken, aged, 0.25 + 0.2 * weather);
  broken = mix(broken, uDust, up * dustField * 0.45 + 0.1);
  aged = mix(aged, broken, fresh);
  aged *= mix(0.62, 1.0, smoothstep(0.0, 0.06, vHeight));

  stoneFresh = fresh;
  stoneRough = mix(0.34 + 0.22 * weather + dust * 0.25 + pit * 0.15, 0.72, fresh) + crack * 0.3;
  stonePolish = (1.0 - fresh) * (1.0 - dust) * smoothstep(0.5, 0.8, 1.0 - weather) * (1.0 - crack);
  return aged;
}

float stoneRelief(vec3 p) {
  float worn = marbleFbmBand(p * 9.0, 9.0) * 0.0006;
  float fresh = marbleFbmBand(p * 16.0, 16.0) * 0.003;
  return mix(worn, fresh, stoneFresh);
}

vec3 stoneBump(vec3 surfPos, vec3 surfNorm, vec3 p) {
  float e = 0.0025;
  vec3 g = vec3(
    stoneRelief(p + vec3(e, 0.0, 0.0)) - stoneRelief(p - vec3(e, 0.0, 0.0)),
    stoneRelief(p + vec3(0.0, e, 0.0)) - stoneRelief(p - vec3(0.0, e, 0.0)),
    stoneRelief(p + vec3(0.0, 0.0, e)) - stoneRelief(p - vec3(0.0, 0.0, e))
  ) / (2.0 * e);
  vec3 sigmaX = dFdx(surfPos);
  vec3 sigmaY = dFdy(surfPos);
  vec3 r1 = cross(sigmaY, surfNorm);
  vec3 r2 = cross(surfNorm, sigmaX);
  float det = dot(sigmaX, r1);
  vec3 px = dFdx(p);
  vec3 py = dFdy(p);
  float span = length(sigmaX) / max(length(px), 1e-6);
  vec2 slope = vec2(dot(g, px), dot(g, py)) * span * uBump;
  vec3 grad = sign(det) * (slope.x * r1 + slope.y * r2);
  return normalize(abs(det) * surfNorm - grad);
}
`;

export const MARBLE_FRAGMENT_COLOR = `
diffuseColor.rgb *= agedMarble(vSolid);
`;

export const MARBLE_FRAGMENT_ROUGHNESS = `
roughnessFactor = clamp(stoneRough, 0.05, 1.0);
`;

export const MARBLE_FRAGMENT_NORMAL = `
normal = stoneBump(-vViewPosition, normal, vSolid);
`;

export const MARBLE_FRAGMENT_POLISH = `
material.clearcoat *= stonePolish;
`;
