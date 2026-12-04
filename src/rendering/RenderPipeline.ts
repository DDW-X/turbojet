import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualityTier } from '../config/state';
import {
  createBokehDofShader,
  createCinemaGradeShader,
  createFlirThermalShader,
  createHeatHazeShader,
} from '../shaders/postShaders';

export interface RenderPipeline {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  gtaoPass: GTAOPass | null;
  heatHazePass: ShaderPass;
  bloomPass: UnrealBloomPass;
  bokehDofPass: ShaderPass;
  flirPass: ShaderPass;
  cinemaGradePass: ShaderPass;
  depthTarget: THREE.WebGLRenderTarget;
  gpuMaxSize: number;
  applyQualityTier: (tier: QualityTier, flirEnabled: boolean, exportActive: boolean, exhaustStepsUniform: { value: number }) => void;
  resize: (w: number, h: number) => void;
}

export function createRenderPipeline(
  container: HTMLElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  turbAtlasTex: THREE.DataTexture
): RenderPipeline {
  const width = Math.max(320, container.clientWidth || window.innerWidth);
  const height = Math.max(200, container.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.AgXToneMapping !== undefined ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const gl = renderer.getContext();
  const gpuMaxSize = Math.min(
    (gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number) || 4096,
    (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096
  );

  const depthTarget = new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  depthTarget.depthBuffer = true;
  depthTarget.depthTexture = new THREE.DepthTexture(width, height);
  depthTarget.depthTexture.type = THREE.UnsignedShortType;

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  let gtaoPass: GTAOPass | null = null;
  try {
    gtaoPass = new GTAOPass(scene, camera, width, height);
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.updateGtaoMaterial({ radius: 0.16, distanceExponent: 1.8, thickness: 1.2, samples: 12 });
    composer.addPass(gtaoPass);
  } catch {
    gtaoPass = null;
  }

  const heatHazePass = new ShaderPass(createHeatHazeShader(turbAtlasTex));
  composer.addPass(heatHazePass);

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.0, 0.24, 2.38);
  composer.addPass(bloomPass);

  const bokehDofPass = new ShaderPass(createBokehDofShader());
  bokehDofPass.uniforms.tDepth.value = depthTarget.depthTexture;
  composer.addPass(bokehDofPass);

  const flirPass = new ShaderPass(createFlirThermalShader());
  composer.addPass(flirPass);

  const cinemaGradePass = new ShaderPass(createCinemaGradeShader());
  composer.addPass(cinemaGradePass);

  composer.addPass(new OutputPass());

  const applyQualityTier = (
    tier: QualityTier,
    flirEnabled: boolean,
    exportActive: boolean,
    exhaustStepsUniform: { value: number }
  ): void => {
    exhaustStepsUniform.value = tier === 'ULTRA' ? 64 : tier === 'HIGH' ? 44 : 28;
    if (gtaoPass) gtaoPass.enabled = tier === 'ULTRA' && !flirEnabled && !exportActive;
    renderer.setPixelRatio(tier === 'PERF' ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  const resize = (w: number, h: number): void => {
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    depthTarget.setSize(w, h);
    bokehDofPass.uniforms.uResolution.value.set(w, h);
    heatHazePass.uniforms.uAspect.value = w / Math.max(1, h);
  };

  return {
    renderer,
    composer,
    gtaoPass,
    heatHazePass,
    bloomPass,
    bokehDofPass,
    flirPass,
    cinemaGradePass,
    depthTarget,
    gpuMaxSize,
    applyQualityTier,
    resize,
  };
}
