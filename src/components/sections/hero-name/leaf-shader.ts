export const LEAF_VERTEX = `
attribute vec4 aAtlas;
attribute vec4 aShape;
attribute vec3 aTone;
uniform float uMirror;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vTone;
varying float vBelow;

void main() {
  vec3 p = position;
  float cx = p.x;
  float cz = p.z;
  p.y = aShape.x * cz * cz + aShape.y * cx * cx + aShape.z * cx * cz;
  vec3 n = normalize(vec3(
    -(2.0 * aShape.y * cx + aShape.z * cz),
    1.0,
    -(2.0 * aShape.x * cz + aShape.z * cx)
  ));
  mat3 basis = mat3(instanceMatrix);
  vec3 scale2 = vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]));
  vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vec3 normal = normalize(mat3(modelMatrix) * basis * (n / scale2));
  if (uMirror > 0.5) {
    world.y = -world.y;
    normal.y = -normal.y;
  }
  vBelow = max(-world.y, 0.0);
  vWorld = world.xyz;
  vNormal = normal;
  vUv = aAtlas.xy + uv * aAtlas.zw;
  vTone = aTone;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const LEAF_FRAGMENT = `
uniform sampler2D uAtlas;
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
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vTone;
varying float vBelow;

void main() {
  vec4 texel = texture2D(uAtlas, vUv);
  float coverage = clamp((texel.a - 0.5) / max(fwidth(texel.a), 1e-4) + 0.5, 0.0, 1.0);
  if (coverage <= 0.0) discard;

  vec3 albedo = texel.rgb * vTone;
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) {
    n = -n;
    float luma = dot(albedo, vec3(0.299, 0.587, 0.114));
    albedo = mix(albedo, vec3(luma), 0.3) * 1.12;
  }
  float facing = dot(n, uKeyDir);
  vec3 direct = uKeyColor * max(facing, 0.0) + uFillColor * max(dot(n, uFillDir), 0.0);
  vec3 through = uKeyColor * max(-facing, 0.0) * vec3(0.42, 0.3, 0.16);
  vec3 ambient = mix(uGround, uSky, n.y * 0.5 + 0.5);
  vec3 view = normalize(cameraPosition - vWorld);
  float gloss = pow(max(dot(n, normalize(uKeyDir + view)), 0.0), 36.0) * 0.06 * max(facing, 0.0);
  vec3 color = albedo * (direct + ambient + through) + uKeyColor * gloss;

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

export const SHADOW_VERTEX = `
attribute vec4 aAtlas;
attribute float aShade;
varying vec2 vUv;
varying float vShade;

void main() {
  vUv = aAtlas.xy + uv * aAtlas.zw;
  vShade = aShade;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

export const SHADOW_FRAGMENT = `
uniform sampler2D uAtlas;
uniform vec2 uBuffer;
uniform float uEdge;
uniform float uBottom;
uniform float uStrength;
varying vec2 vUv;
varying float vShade;

void main() {
  float soft = texture2D(uAtlas, vUv, 1.5 + vShade * 2.0).a;
  vec2 frag = gl_FragCoord.xy;
  float fade = smoothstep(0.0, uEdge, frag.x) * smoothstep(0.0, uEdge, uBuffer.x - frag.x)
    * smoothstep(0.0, uBottom, frag.y);
  float alpha = soft * uStrength * (1.0 - vShade) * fade;
  gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
}
`;
