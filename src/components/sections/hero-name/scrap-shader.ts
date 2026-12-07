const SCRAP_NOISE = `
float scrapHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float scrapNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = scrapHash(i);
  float b = scrapHash(i + vec2(1.0, 0.0));
  float c = scrapHash(i + vec2(0.0, 1.0));
  float d = scrapHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float scrapFbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * scrapNoise(p);
    p = p * 2.03 + 17.1;
    amp *= 0.5;
  }
  return sum;
}
`;

export const SCRAP_VERTEX = `
attribute vec4 aFront;
attribute vec4 aBack;
attribute vec4 aShape;
attribute float aHeat;
uniform float uMirror;
varying vec2 vLocal;
varying vec2 vFront;
varying vec2 vBack;
varying vec3 vWorld;
varying vec4 vShape;
varying float vHeat;
varying float vBelow;

${SCRAP_NOISE}

void main() {
  vec3 p = position;
  vec2 q = vec2(p.x, p.z);
  float seed = aShape.z * 61.0;
  float crumple = (scrapNoise(q * 4.0 + seed) - 0.5) + 0.45 * (scrapNoise(q * 9.0 + seed * 1.7) - 0.5);
  p.y = aShape.y * crumple;
  float k = aShape.x;
  if (abs(k) > 0.001) {
    float a = p.x * k;
    float r = 1.0 / k - p.y;
    p = vec3(sin(a) * r, 1.0 / k - cos(a) * r, p.z);
  }
  vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
  if (uMirror > 0.5) world.y = -world.y;
  vBelow = max(-world.y, 0.0);
  vWorld = world.xyz;
  vLocal = q;
  vFront = aFront.xy + uv * aFront.zw;
  vBack = aBack.xy + vec2(1.0 - uv.x, uv.y) * aBack.zw;
  vShape = aShape;
  vHeat = aHeat;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const SCRAP_FRAGMENT = `
uniform sampler2D uPrint;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uFillDir;
uniform vec3 uFillColor;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec2 uBuffer;
uniform float uEdge;
uniform float uBottom;
uniform float uMirror;
uniform float uReflect;
uniform float uReflectFall;
uniform vec3 uReflectTint;
uniform float uTime;
uniform float uEmber;
varying vec2 vLocal;
varying vec2 vFront;
varying vec2 vBack;
varying vec3 vWorld;
varying vec4 vShape;
varying float vHeat;
varying float vBelow;

${SCRAP_NOISE}

void main() {
  vec2 q = vLocal;
  float seed = vShape.z * 61.0;
  vec2 centre = (vec2(scrapHash(vec2(seed, 1.0)), scrapHash(vec2(seed, 2.0))) - 0.5) * 0.22;
  vec2 stretch = vec2(1.0, 1.0 + 0.35 * (scrapHash(vec2(seed, 3.0)) - 0.5));
  float burnt = vShape.w - length((q - centre) * stretch)
    + (scrapFbm(q * 3.2 + seed) - 0.47) * 0.32
    + (scrapNoise(q * 18.0 + seed * 2.3) - 0.5) * 0.05;
  float holed = step(0.7, scrapHash(vec2(seed, 4.0)));
  burnt = min(burnt, mix(1.0, (0.66 - scrapFbm(q * 4.5 + seed * 3.1)) * 0.6, holed));
  float sheet = 0.5 - max(abs(q.x), abs(q.y));
  float outline = min(burnt, sheet);
  float coverage = clamp(outline / max(fwidth(outline), 1e-4) + 0.5, 0.0, 1.0);
  if (coverage <= 0.0) discard;

  bool front = gl_FrontFacing == (uMirror < 0.5);
  vec3 print = texture2D(uPrint, front ? vFront : vBack).rgb;
  vec3 through = texture2D(uPrint, front ? vBack : vFront).rgb;
  vec3 albedo = print * (1.0 - 0.1 * (1.0 - dot(through, vec3(0.3333))));

  float b = burnt + (scrapNoise(q * 26.0 + seed) - 0.5) * 0.025;
  float scorch = smoothstep(0.17, 0.04, b);
  albedo = mix(albedo, albedo * vec3(0.78, 0.6, 0.38), scorch * 0.75);
  float charred = smoothstep(0.065, 0.02, b);
  albedo = mix(albedo, vec3(0.055, 0.045, 0.04), charred);
  float ash = smoothstep(0.018, 0.0, b);
  albedo = mix(albedo, vec3(0.32, 0.3, 0.28), ash * 0.5);

  float crawl = scrapFbm(q * 14.0 + seed + vec2(uTime * 0.21, -uTime * 0.13));
  float patches = smoothstep(0.38, 0.7, crawl);
  float flicker = 0.82 + 0.18 * sin(uTime * 7.0 + seed * 3.0 + q.x * 20.0);
  float heat = vHeat * flicker;
  float line = smoothstep(0.04, 0.006, b) * patches;
  float under = smoothstep(0.08, 0.02, b) * patches * 0.3;
  vec3 ember = mix(vec3(0.5, 0.035, 0.0), vec3(1.0, 0.32, 0.04), smoothstep(0.35, 1.0, heat));
  ember = mix(ember, vec3(1.0, 0.75, 0.35), smoothstep(0.7, 1.0, heat) * line);
  vec3 emission = ember * (line + under) * (0.35 + 2.4 * heat) * uEmber;

  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 view = normalize(cameraPosition - vWorld);
  if (dot(n, view) < 0.0) n = -n;
  float facing = dot(n, uKeyDir);
  vec3 direct = uKeyColor * max(facing, 0.0) + uFillColor * max(dot(n, uFillDir), 0.0);
  vec3 transmit = uKeyColor * max(-facing, 0.0) * vec3(0.5, 0.42, 0.3) * (1.0 - charred);
  vec3 ambient = mix(uGround, uSky, n.y * 0.5 + 0.5);
  vec3 color = albedo * (direct + ambient + transmit) + emission;

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  vec2 frag = gl_FragCoord.xy;
  float fade = smoothstep(0.0, uEdge, frag.x) * smoothstep(0.0, uEdge, uBuffer.x - frag.x)
    * smoothstep(0.0, uBottom, frag.y);
  float alpha = coverage * fade;
  if (uMirror > 0.5) {
    alpha *= uReflect * exp(-vBelow / uReflectFall);
    gl_FragColor.rgb *= uReflectTint;
  }
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
}
`;

export const SCRAP_SHADOW_VERTEX = `
attribute float aShade;
varying vec2 vUv;
varying float vShade;

void main() {
  vUv = uv;
  vShade = aShade;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

export const SCRAP_SHADOW_FRAGMENT = `
uniform vec2 uBuffer;
uniform float uEdge;
uniform float uBottom;
uniform float uStrength;
varying vec2 vUv;
varying float vShade;

void main() {
  float r = length(vUv - 0.5) * 2.0;
  float soft = 1.0 - smoothstep(0.3 + 0.3 * vShade, 1.0, r);
  vec2 frag = gl_FragCoord.xy;
  float fade = smoothstep(0.0, uEdge, frag.x) * smoothstep(0.0, uEdge, uBuffer.x - frag.x)
    * smoothstep(0.0, uBottom, frag.y);
  float alpha = soft * uStrength * (1.0 - vShade) * fade;
  gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
}
`;

export const EMBER_GLOW_VERTEX = `
attribute float aGlow;
varying vec2 vUv;
varying float vGlow;

void main() {
  vUv = uv;
  vGlow = aGlow;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

export const EMBER_GLOW_FRAGMENT = `
uniform vec2 uBuffer;
uniform float uEdge;
uniform float uBottom;
uniform vec3 uGlowColor;
uniform float uGlow;
varying vec2 vUv;
varying float vGlow;

void main() {
  float r = length(vUv - 0.5) * 2.0;
  float pool = exp(-r * r * 4.5) * (1.0 - smoothstep(0.75, 1.0, r));
  vec2 frag = gl_FragCoord.xy;
  float fade = smoothstep(0.0, uEdge, frag.x) * smoothstep(0.0, uEdge, uBuffer.x - frag.x)
    * smoothstep(0.0, uBottom, frag.y);
  vec3 light = uGlowColor * pool * vGlow * uGlow * fade;
  float alpha = max(light.r, max(light.g, light.b));
  gl_FragColor = vec4(light, alpha);
}
`;
