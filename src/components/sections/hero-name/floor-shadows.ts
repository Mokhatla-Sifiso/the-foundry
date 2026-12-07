import {
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from "three";
import {
  CONTACT_BLUR_FRAGMENT,
  CONTACT_BLUR_VERTEX,
  CONTACT_DEPTH_FRAGMENT,
  CONTACT_DEPTH_VERTEX,
  CONTACT_PLANE_FRAGMENT,
  CONTACT_PLANE_VERTEX,
} from "./contact-shader";
import { FLOOR } from "./floor-mirror";

export interface ShadowLook {
  keyShadow: number;
  contact: number;
}

export interface FloorShadows {
  setVisible: (visible: boolean) => void;
  layout: (width: number, fontPx: number, floorWorld: number, look: ShadowLook) => void;
  render: () => void;
  dispose: () => void;
}

const CONTACT = {
  behind: 1.3,
  front: 0.9,
  side: 0.5,
  reach: 0.34,
  texel: 2,
  tight: 0.022,
  broad: 0.11,
  weights: new Vector2(0.85, 0.5),
};

const SHADOW_HEAD = `
uniform vec4 uBounds;
uniform float uEdge;
varying vec2 vFloor;
`;

function floorShadowMaterial(uniforms: Record<string, IUniform>): ShadowMaterial {
  const material = new ShadowMaterial({ transparent: true, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${SHADOW_HEAD}`)
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvFloor = (modelMatrix * vec4(transformed, 1.0)).xz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SHADOW_HEAD}`)
      .replace(
        "gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );",
        `float floorFade = smoothstep(uBounds.x, uBounds.x + uEdge, vFloor.x)
          * smoothstep(uBounds.z, uBounds.z - uEdge, vFloor.x)
          * smoothstep(uBounds.y, uBounds.y + uEdge, vFloor.y)
          * smoothstep(uBounds.w, uBounds.w - uEdge, vFloor.y);
        gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) * floorFade );`,
      );
  };
  material.customProgramCacheKey = () => "marble-floor-shadow";
  return material;
}

function contactTarget(): WebGLRenderTarget {
  return new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: true,
  });
}

export function createFloorShadows(
  renderer: WebGLRenderer,
  scene: Scene,
  look: ShadowLook,
): FloorShadows {
  const floorBounds: IUniform<Vector4> = { value: new Vector4() };
  const floorGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowUniforms = { uBounds: floorBounds, uEdge: { value: 1 } };
  const shadowMaterial = floorShadowMaterial(shadowUniforms);
  const shadowPlane = new Mesh(floorGeometry, shadowMaterial);
  shadowPlane.receiveShadow = true;
  shadowPlane.renderOrder = 1;

  const contactRaw = contactTarget();
  const contactTemp = contactTarget();
  const contactTight = contactTarget();
  const contactCamera = new OrthographicCamera(0, 1, 1, 0, 0, 1);
  contactCamera.rotation.set(Math.PI / 2, 0, 0);
  const contactDepth = new ShaderMaterial({
    uniforms: { uFloor: { value: 0 }, uReach: { value: 1 } },
    vertexShader: CONTACT_DEPTH_VERTEX,
    fragmentShader: CONTACT_DEPTH_FRAGMENT,
  });
  const blurUniforms = {
    uSource: { value: contactRaw.texture as Texture },
    uStep: { value: new Vector2() },
  };
  const blurMaterial = new ShaderMaterial({
    uniforms: blurUniforms,
    vertexShader: CONTACT_BLUR_VERTEX,
    fragmentShader: CONTACT_BLUR_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const screen = new PlaneGeometry(2, 2);
  const blurMesh = new Mesh(screen, blurMaterial);
  blurMesh.frustumCulled = false;
  const blurScene = new Scene();
  blurScene.add(blurMesh);
  const screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const contactUniforms = {
    uTight: { value: contactTight.texture },
    uBroad: { value: contactRaw.texture },
    uWeights: { value: CONTACT.weights },
    uStrength: { value: look.contact },
    uBounds: floorBounds,
  };
  const contactMaterial = new ShaderMaterial({
    uniforms: contactUniforms,
    vertexShader: CONTACT_PLANE_VERTEX,
    fragmentShader: CONTACT_PLANE_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const contactPlane = new Mesh(floorGeometry, contactMaterial);
  contactPlane.renderOrder = 2;
  scene.add(shadowPlane, contactPlane);

  let fontPx = 1;
  let floorWorld = 0;
  let x0 = 0;
  let x1 = 1;
  let z0 = 0;
  let z1 = 1;

  const setVisible = (visible: boolean): void => {
    shadowPlane.visible = visible;
    contactPlane.visible = visible;
  };

  const blur = (from: WebGLRenderTarget, to: WebGLRenderTarget, x: number, y: number): void => {
    blurUniforms.uSource.value = from.texture;
    blurUniforms.uStep.value.set(x, y);
    renderer.setRenderTarget(to);
    renderer.render(blurScene, screenCamera);
  };

  const layout = (
    width: number,
    nextFontPx: number,
    nextFloorWorld: number,
    next: ShadowLook,
  ): void => {
    fontPx = nextFontPx;
    floorWorld = nextFloorWorld;
    x0 = -CONTACT.side * fontPx;
    x1 = width + CONTACT.side * fontPx;
    z0 = -CONTACT.behind * fontPx;
    z1 = CONTACT.front * fontPx;
    floorBounds.value.set(0, z0, width, z1);
    shadowUniforms.uEdge.value = FLOOR.edge * fontPx;
    [shadowPlane, contactPlane].forEach((plane) => {
      plane.position.set((x0 + x1) / 2, floorWorld, (z0 + z1) / 2);
      plane.scale.set(x1 - x0, 1, z1 - z0);
    });
    shadowMaterial.opacity = next.keyShadow;
    contactUniforms.uStrength.value = next.contact;
  };

  const render = (): void => {
    const spanX = x1 - x0;
    const spanZ = z1 - z0;
    const tw = Math.min(2048, Math.max(64, Math.round(spanX / CONTACT.texel)));
    const th = Math.min(1024, Math.max(32, Math.round(spanZ / CONTACT.texel)));
    [contactRaw, contactTemp, contactTight].forEach((t) => {
      if (t.width !== tw || t.height !== th) t.setSize(tw, th);
    });
    const below = 0.1 * fontPx;
    contactCamera.left = x0;
    contactCamera.right = x1;
    contactCamera.bottom = z0;
    contactCamera.top = z1;
    contactCamera.near = 0;
    contactCamera.far = below + CONTACT.reach * fontPx;
    contactCamera.position.set(0, floorWorld - below, 0);
    contactCamera.updateProjectionMatrix();
    contactCamera.updateMatrixWorld(true);
    contactDepth.uniforms.uFloor.value = floorWorld;
    contactDepth.uniforms.uReach.value = CONTACT.reach * fontPx;

    setVisible(false);
    scene.overrideMaterial = contactDepth;
    renderer.setRenderTarget(contactRaw);
    renderer.render(scene, contactCamera);
    scene.overrideMaterial = null;

    const tight = 3 * CONTACT.tight * fontPx;
    const broad = 3 * CONTACT.broad * fontPx;
    blur(contactRaw, contactTemp, tight / spanX, 0);
    blur(contactTemp, contactTight, 0, tight / spanZ);
    blur(contactTight, contactTemp, broad / spanX, 0);
    blur(contactTemp, contactRaw, 0, broad / spanZ);
    setVisible(true);
  };

  const dispose = (): void => {
    floorGeometry.dispose();
    shadowMaterial.dispose();
    contactMaterial.dispose();
    contactDepth.dispose();
    blurMaterial.dispose();
    screen.dispose();
    contactRaw.dispose();
    contactTemp.dispose();
    contactTight.dispose();
  };

  return { setVisible, layout, render, dispose };
}
