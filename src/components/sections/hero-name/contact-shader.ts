export const CONTACT_TAPS = 8;

export const CONTACT_DEPTH_VERTEX = `
uniform float uFloor;
varying float vHeight;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vHeight = world.y - uFloor;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const CONTACT_DEPTH_FRAGMENT = `
uniform float uReach;
varying float vHeight;

void main() {
  float near = clamp(1.0 - vHeight / uReach, 0.0, 1.0);
  gl_FragColor = vec4(near * near, 0.0, 0.0, 1.0);
}
`;

export const CONTACT_BLUR_VERTEX = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const CONTACT_BLUR_FRAGMENT = `
uniform sampler2D uSource;
uniform vec2 uStep;
varying vec2 vUv;

void main() {
  float sum = 0.0;
  float total = 0.0;
  for (int i = -${CONTACT_TAPS}; i <= ${CONTACT_TAPS}; i++) {
    float t = float(i) / float(${CONTACT_TAPS});
    float w = exp(-4.5 * t * t);
    sum += texture2D(uSource, vUv + uStep * t).r * w;
    total += w;
  }
  gl_FragColor = vec4(sum / total, 0.0, 0.0, 1.0);
}
`;

export const CONTACT_PLANE_VERTEX = `
uniform vec4 uBounds;
varying vec2 vUv;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vUv = (world.xz - uBounds.xy) / (uBounds.zw - uBounds.xy);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const CONTACT_PLANE_FRAGMENT = `
uniform sampler2D uTight;
uniform sampler2D uBroad;
uniform vec2 uWeights;
uniform float uStrength;
varying vec2 vUv;

void main() {
  float tight = texture2D(uTight, vUv).r;
  float broad = texture2D(uBroad, vUv).r;
  float edge = smoothstep(0.0, 0.04, vUv.x) * smoothstep(0.0, 0.04, 1.0 - vUv.x)
    * smoothstep(0.0, 0.04, vUv.y) * smoothstep(0.0, 0.04, 1.0 - vUv.y);
  float shade = clamp(tight * uWeights.x + broad * uWeights.y, 0.0, 1.0) * uStrength * edge;
  gl_FragColor = vec4(0.0, 0.0, 0.0, shade);
}
`;
