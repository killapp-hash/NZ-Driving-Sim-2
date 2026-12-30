import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { ColorGradePreset, GraphicMode } from './types';

const NZColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.12 },
    uSaturation: { value: 0.88 },
    uLift: { value: new THREE.Vector3(-0.015, 0.002, 0.018) },
    uGamma: { value: new THREE.Vector3(0.97, 1.01, 1.02) },
    uGain: { value: new THREE.Vector3(1.01, 1.01, 0.99) },
    uVignette: { value: 0.34 },
    uBwAmount: { value: 0.0 },
    uGrainAmount: { value: 0.014 },
    uTime: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uVignette;
    uniform float uBwAmount;
    uniform float uGrainAmount;
    uniform float uTime;
    varying vec2 vUv;

    float filmHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));

      // Filmic lift / gamma / gain color grade
      col = col * uGain + uLift;
      col = max(col, vec3(0.0001));
      col = pow(col, vec3(1.0) / max(uGamma, vec3(0.2)));

      // Soft S-curve contrast around mid-grey
      col = (col - 0.18) * uContrast + 0.18;
      col = max(col, vec3(0.0));

      // Saturation adjustment preserving perceptual luminance
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Retro B&W monochrome film camera conversion
      if (uBwAmount > 0.001) {
        float bw = dot(col, vec3(0.299, 0.587, 0.114));
        bw = clamp((bw - 0.45) * 1.16 + 0.46, 0.0, 1.0);
        col = mix(col, vec3(bw), uBwAmount);
      }

      // Gentle radial lens vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - smoothstep(0.32, 0.88, length(centered * vec2(1.12, 1.0))) * uVignette;
      col *= vig;

      // Subtle organic 35mm film grain (0 in Relaxed mode, stronger in Retro B&W)
      float grain = (filmHash(vUv * 820.0 + fract(uTime * 13.7)) - 0.5) * uGrainAmount;
      col = max(col + grain, vec3(0.0));

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};

export interface PostProcessPipeline {
  composer: EffectComposer;
  applyPreset: (preset: ColorGradePreset, graphicMode?: GraphicMode) => void;
  update: (time: number) => void;
  resize: (width: number, height: number, pixelRatio: number) => void;
  render: () => void;
  dispose: () => void;
}

export function createPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  initialPreset: ColorGradePreset,
): PostProcessPipeline {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, width / 2), Math.max(1, height / 2)),
    0.26, // subtle atmospheric lamp/headlight bloom
    0.48,
    0.92,
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(NZColorGradeShader);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const applyPreset = (preset: ColorGradePreset, graphicMode: GraphicMode = 'normal') => {
    if (graphicMode === 'relaxed') {
      gradePass.uniforms.uContrast.value = 0.88;
      gradePass.uniforms.uSaturation.value = 0.78;
      gradePass.uniforms.uLift.value.set(0.014, 0.016, 0.014);
      gradePass.uniforms.uGamma.value.set(1.0, 1.0, 0.99);
      gradePass.uniforms.uGain.value.set(0.94, 0.94, 0.92);
      gradePass.uniforms.uVignette.value = 0.1;
      gradePass.uniforms.uBwAmount.value = 0.0;
      gradePass.uniforms.uGrainAmount.value = 0.0;
      bloomPass.strength = 0.0;
    } else if (graphicMode === 'retro') {
      gradePass.uniforms.uContrast.value = Math.max(1.16, preset.contrast);
      gradePass.uniforms.uSaturation.value = 0.0;
      gradePass.uniforms.uLift.value.set(...preset.lift);
      gradePass.uniforms.uGamma.value.set(...preset.gamma);
      gradePass.uniforms.uGain.value.set(...preset.gain);
      gradePass.uniforms.uVignette.value = 0.48;
      gradePass.uniforms.uBwAmount.value = 1.0;
      gradePass.uniforms.uGrainAmount.value = 0.036;
      bloomPass.strength = 0.0;
    } else {
      gradePass.uniforms.uContrast.value = preset.contrast;
      gradePass.uniforms.uSaturation.value = preset.saturation;
      gradePass.uniforms.uLift.value.set(...preset.lift);
      gradePass.uniforms.uGamma.value.set(...preset.gamma);
      gradePass.uniforms.uGain.value.set(...preset.gain);
      gradePass.uniforms.uVignette.value = preset.vignette;
      gradePass.uniforms.uBwAmount.value = 0.0;
      gradePass.uniforms.uGrainAmount.value = 0.014;
      bloomPass.strength = preset.id === 'dusk' ? 0.36 : 0.22;
    }
  };

  applyPreset(initialPreset, 'normal');

  return {
    composer,
    applyPreset,
    update: (time: number) => {
      gradePass.uniforms.uTime.value = time;
    },
    resize: (w: number, h: number, pr: number) => {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloomPass.resolution.set(Math.max(1, w / 2), Math.max(1, h / 2));
    },
    render: () => {
      composer.render();
    },
    dispose: () => {
      composer.dispose();
    },
  };
}
