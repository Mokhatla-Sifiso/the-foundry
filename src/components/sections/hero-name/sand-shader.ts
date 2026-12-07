export const SAND_VERTEX = `
attribute vec3 aStart;
attribute vec3 aVelocity;
attribute vec4 aTone;
uniform vec2 uBuffer;
uniform float uPixel;
uniform float uShutter;
uniform float uMirror;
uniform float uBehind;
varying vec3 vColor;
varying vec2 vSpan;
varying vec2 vHalf;
varying float vInk;
varying float vHeight;
varying float vBack;

vec2 toScreen(vec4 clip) {
  return (clip.xy / clip.w * 0.5 + 0.5) * uBuffer;
}

void main() {
  vec3 head = aStart;
  vec3 tail = aStart - aVelocity * uShutter;
  tail.y = max(tail.y, 0.0);
  if (uMirror > 0.5) {
    head.y = -head.y;
    tail.y = -tail.y;
  }
  vec4 clipHead = projectionMatrix * viewMatrix * vec4(head, 1.0);
  vec2 a = toScreen(clipHead);
  vec2 b = toScreen(projectionMatrix * viewMatrix * vec4(tail, 1.0));
  vec2 d = a - b;
  float len = length(d);
  vec2 dir = len > 0.001 ? d / len : vec2(1.0, 0.0);
  vec2 side = vec2(-dir.y, dir.x);
  float width = max(aTone.w * uPixel, 0.9);
  vHalf = vec2(0.5 * (len + width), 0.5 * width);
  vec2 reach = vHalf + 1.0;
  vSpan = vec2(position.x, position.y) * 2.0 * reach;
  vec2 screen = 0.5 * (a + b) + dir * vSpan.x + side * vSpan.y;
  vInk = width / (len + width);
  vColor = aTone.rgb;
  vHeight = max(aStart.y, 0.0);
  vBack = smoothstep(-uBehind, -0.2 * uBehind, aStart.z);
  gl_Position = vec4((screen / uBuffer * 2.0 - 1.0) * clipHead.w, clipHead.z, clipHead.w);
}
`;

export const SAND_FRAGMENT = `
uniform vec2 uBuffer;
uniform float uEdge;
uniform float uBottom;
uniform float uStrength;
uniform vec3 uLight;
uniform float uMirror;
uniform float uReflect;
uniform float uReflectFall;
uniform vec3 uReflectTint;
varying vec3 vColor;
varying vec2 vSpan;
varying vec2 vHalf;
varying float vInk;
varying float vHeight;
varying float vBack;

void main() {
  float along = clamp(vHalf.x + 0.5 - abs(vSpan.x), 0.0, 1.0);
  float across = clamp(vHalf.y + 0.5 - abs(vSpan.y), 0.0, 1.0);
  float coverage = along * across;
  if (coverage <= 0.0) discard;
  vec2 frag = gl_FragCoord.xy;
  float fade = smoothstep(0.0, uEdge, frag.x) * smoothstep(0.0, uEdge, uBuffer.x - frag.x)
    * smoothstep(0.0, uBottom, frag.y);
  float alpha = coverage * vInk * uStrength * fade * vBack;
  vec3 color = vColor * uLight;
  if (uMirror > 0.5) {
    alpha *= uReflect * exp(-vHeight / uReflectFall) * smoothstep(0.0, 1.5, vHeight);
    color *= uReflectTint;
  }
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
}
`;
