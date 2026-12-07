export const FLOOR_TAPS = 24;

export const SCREEN_VERTEX = `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const SCENE_COPY_FRAGMENT = `
uniform sampler2D uScene;
uniform vec2 uSize;

void main() {
  vec4 texel = texture2D(uScene, gl_FragCoord.xy / uSize);
  if (texel.a <= 0.0) discard;
  gl_FragColor = vec4(texel.rgb / texel.a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * texel.a, texel.a);
}
`;

export const FLOOR_NOISE = `
float floorHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float floorNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = floorHash(i);
  float b = floorHash(i + vec2(1.0, 0.0));
  float c = floorHash(i + vec2(0.0, 1.0));
  float d = floorHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float floorFbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 5; i++) {
    value += amplitude * floorNoise(p);
    p = p * 2.03 + vec2(11.7, 5.3);
    amplitude *= 0.5;
  }
  return value;
}
`;

export const FLOOR_CONTACTS = 24;

export const FLOOR_FRAGMENT = `
uniform sampler2D uScene;
uniform vec2 uSize;
uniform float uFloor;
uniform float uEm;
uniform vec2 uContact[${FLOOR_CONTACTS}];
uniform int uContactCount;
uniform float uBehind;
uniform float uStrength;
uniform float uFalloff;
uniform float uBlurBase;
uniform float uBlurGrow;
uniform float uRipple;
uniform vec3 uTint;
uniform float uSheen;
uniform float uFrost;
uniform vec3 uSheenColor;
uniform float uEdge;
uniform float uBottom;
uniform float uHaze;
uniform float uCrack;

${FLOOR_NOISE}
float contactAt(float x) {
  if (uContactCount < 1) return uFloor;
  vec2 last = uContact[0];
  if (x <= last.x) return last.y;
  for (int i = 1; i < ${FLOOR_CONTACTS}; i++) {
    if (i >= uContactCount) break;
    vec2 next = uContact[i];
    if (x <= next.x) {
      return mix(last.y, next.y, clamp((x - last.x) / max(next.x - last.x, 0.001), 0.0, 1.0));
    }
    last = next;
  }
  return last.y;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float below = (uFloor - frag.y) / uEm;
  float d = max(below, 0.0);
  float behind = 1.0 - smoothstep(0.0, uBehind, -below);
  if (behind <= 0.0) discard;
  float dc = max(contactAt(frag.x) - frag.y, 0.0) / uEm;
  vec2 p = vec2(frag.x / uEm, below);

  float ice = floorFbm(p * vec2(2.2, 9.0));
  float wet = smoothstep(0.4, 0.68, ice);
  float wave = floorFbm(p * vec2(2.4, 7.0) + vec2(7.3, 1.9)) - 0.5;
  vec2 source = vec2(frag.x + wave * uRipple * uEm * smoothstep(0.0, 0.08, dc), frag.y);

  float radius = (uBlurBase + dc * uBlurGrow * mix(1.6, 0.45, wet)) * uEm;
  float spin = floorHash(floor(frag)) * 6.2831853;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < ${FLOOR_TAPS}; i++) {
    float fi = float(i) + 0.5;
    float r = sqrt(fi / float(${FLOOR_TAPS})) * radius;
    float a = fi * 2.39996323 + spin;
    vec2 offset = vec2(cos(a) * 0.35, sin(a)) * r;
    sum += texture2D(uScene, (source + offset) / uSize);
  }
  sum /= float(${FLOOR_TAPS});

  float fade = smoothstep(0.0, uEdge * uEm, frag.x)
    * smoothstep(0.0, uEdge * uEm, uSize.x - frag.x)
    * smoothstep(0.0, uBottom * uEm, frag.y);
  float reflection = sum.a * uStrength * exp(-dc / uFalloff) * mix(0.7, 1.0, wet) * fade;

  gl_FragColor = vec4(sum.rgb / max(sum.a, 0.0001) * uTint, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 mirrored = gl_FragColor.rgb;

  float glint = smoothstep(0.7, 0.95, floorNoise(p * vec2(40.0, 160.0)));
  float frost = floorFbm(p * vec2(5.0, 22.0));
  float ridge = 1.0 - abs(2.0 * floorFbm(p * vec2(1.6, 7.0) + vec2(3.1, 8.7)) - 1.0);
  float crack = smoothstep(0.93, 0.99, ridge) * (1.0 - 0.6 * wet);
  float sheen = (uSheen * exp(-abs(below) / 0.04)
    + (uHaze * frost * (1.0 - wet) * exp(-d / 0.5)
    + uFrost * glint * (1.0 - wet) * exp(-d / 0.35)
    + uCrack * crack * exp(-d / 0.45)) * behind) * fade;

  vec3 color = mirrored * reflection + uSheenColor * sheen * (1.0 - reflection);
  float alpha = reflection + sheen * (1.0 - reflection);
  gl_FragColor = vec4(color, alpha);
}
`;
