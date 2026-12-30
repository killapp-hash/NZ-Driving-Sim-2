import * as THREE from 'three';
import type { PbrTextureSet } from './textures';

export interface WetRoadUniforms {
  uTime: { value: number };
  uRainIntensity: { value: number };
  uSnowAmount: { value: number };
  uReflectionMap: { value: THREE.Texture | null };
  uReflectionMatrix: { value: THREE.Matrix4 };
  uReflectionEnabled: { value: number };
  uPlaneY: { value: number };
}

export function createWetRoadUniforms(
  reflectionMap: THREE.Texture | null,
  reflectionMatrix: THREE.Matrix4,
): WetRoadUniforms {
  return {
    uTime: { value: 0 },
    uRainIntensity: { value: 0.78 },
    uSnowAmount: { value: 0.0 },
    uReflectionMap: { value: reflectionMap },
    uReflectionMatrix: { value: reflectionMatrix },
    uReflectionEnabled: { value: 1.0 },
    uPlaneY: { value: 18.0 },
  };
}

/**
 * Extends MeshStandardMaterial with world-space wet puddle masks, animated raindrop
 * ripples, alpine snow-edge frosting, and live Fresnel-weighted planar reflections
 * while preserving crisp double-yellow median lines, PBR shadows, and normal maps.
 */
export function createWetRoadMaterial(
  texSet: PbrTextureSet,
  uniforms: WetRoadUniforms,
  options?: { isSideStreet?: boolean; isExpyAsphalt?: boolean },
): THREE.MeshStandardMaterial {
  const isExpy = Boolean(options?.isExpyAsphalt);
  const normScale = 0.22;
  const mat = new THREE.MeshStandardMaterial({
    map: texSet.map,
    normalMap: texSet.normalMap,
    normalScale: new THREE.Vector2(normScale, normScale),
    roughnessMap: texSet.roughnessMap,
    roughness: 0.72,
    metalness: 0.12,
    envMapIntensity: 1.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uRainIntensity = uniforms.uRainIntensity;
    shader.uniforms.uSnowAmount = uniforms.uSnowAmount;
    shader.uniforms.uReflectionMap = uniforms.uReflectionMap;
    shader.uniforms.uReflectionMatrix = uniforms.uReflectionMatrix;
    shader.uniforms.uReflectionEnabled = uniforms.uReflectionEnabled;
    shader.uniforms.uPlaneY = uniforms.uPlaneY;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `
        #include <common>
        uniform mat4 uReflectionMatrix;
        varying vec3 vWorldPos;
        varying vec4 vReflCoord;
        varying float vRoadU;
        `,
      )
      .replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vRoadU = uv.x;
        vec4 nzWp = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = nzWp.xyz;
        vReflCoord = uReflectionMatrix * nzWp;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `
        #include <common>
        uniform float uTime;
        uniform float uRainIntensity;
        uniform float uSnowAmount;
        uniform sampler2D uReflectionMap;
        uniform float uReflectionEnabled;
        uniform float uPlaneY;
        varying vec3 vWorldPos;
        varying vec4 vReflCoord;
        varying float vRoadU;

        float nzHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float nzNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(nzHash(i), nzHash(i + vec2(1.0, 0.0)), u.x),
            mix(nzHash(i + vec2(0.0, 1.0)), nzHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        // Animated raindrop ripple offset inside puddles
        vec2 nzRipple(vec2 p, float t) {
          vec2 cell = floor(p);
          vec2 local = fract(p) - 0.5;
          float rnd = nzHash(cell);
          float phase = fract(t * (1.25 + rnd * 0.5) + rnd * 6.28);
          float dist = length(local);
          float ring = sin((dist - phase * 0.45) * 48.0) * exp(-dist * 7.0) * (1.0 - phase);
          float mask = smoothstep(0.45, 0.08, dist);
          return normalize(local + vec2(0.0001)) * ring * mask * 0.012;
        }
        `,
      )
      .replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float puddleNoise = nzNoise(vWorldPos.xz * 0.14) * 0.62 + nzNoise(vWorldPos.xz * 0.37 + 9.1) * 0.38;
        float puddleMask = smoothstep(0.62 - uRainIntensity * 0.24, 0.86 - uRainIntensity * 0.14, puddleNoise);
        // Subtle powdery matte snow frost on outer edges
        float snowEdge = smoothstep(0.18, 0.0, min(vRoadU, 1.0 - vRoadU)) * uSnowAmount;
        float snowDust = smoothstep(0.42, 0.85, nzNoise(vWorldPos.xz * 0.55) * 0.65 + nzNoise(vWorldPos.xz * 1.9) * 0.35) * uSnowAmount;
        float roadSnow = clamp(snowEdge * 1.1 + snowDust * 0.32, 0.0, 0.84);
        // Keep dashed white lane dividers & medians crisp and readable through snow dusting
        float centerClear = ${
          isExpy
            ? 'smoothstep(0.015, 0.045, abs(vRoadU - 0.24)) * smoothstep(0.015, 0.045, abs(vRoadU - 0.76)) * smoothstep(0.02, 0.07, abs(vRoadU - 0.50))'
            : 'smoothstep(0.02, 0.06, abs(vRoadU - 0.66)) * smoothstep(0.015, 0.045, abs(vRoadU - 0.343))'
        };
        roadSnow *= mix(0.22, 1.0, centerClear);

        float wetDark = 1.0 - clamp(uRainIntensity * 0.30 + puddleMask * 0.16, 0.0, 0.42);
        diffuseColor.rgb *= wetDark;
        // Blend crisp frosty snow along road shoulders & light drifts
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.90, 0.95), roadSnow);
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.045, clamp(puddleMask * uRainIntensity * 0.92 + uRainIntensity * 0.22, 0.0, 0.95));
        roughnessFactor = mix(roughnessFactor, 0.78, roadSnow);
        `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
        #include <opaque_fragment>
        if (uReflectionEnabled > 0.5 && vReflCoord.w > 0.05 && uRainIntensity > 0.02) {
          vec2 reflUv = vReflCoord.xy / vReflCoord.w;
          float camDist = length(cameraPosition - vWorldPos);
          vec2 r1 = nzRipple(vWorldPos.xz * 1.65, uTime);
          vec2 r2 = nzRipple(vWorldPos.xz * 2.4 + vec2(3.7, 1.9), uTime * 1.15);
          vec2 rippleOff = (r1 + r2) * uRainIntensity * (0.35 + puddleMask * 0.9) * clamp(1.0 - camDist / 75.0, 0.0, 1.0);

          vec2 chipOff = (vec2(nzNoise(vWorldPos.xz * 4.2), nzNoise(vWorldPos.xz * 4.2 + 5.3)) - 0.5) * 0.0022 * (1.0 - puddleMask * 0.78);
          vec2 sampleUv = clamp(reflUv + rippleOff + chipOff, 0.004, 0.996);
          vec3 reflCol = texture2D(uReflectionMap, sampleUv).rgb;

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndotv = clamp(viewDir.y, 0.0, 1.0);
          float fresnel = 0.14 + 0.86 * pow(1.0 - ndotv, 2.55);

          float yDelta = abs(vWorldPos.y - uPlaneY);
          float planeFade = smoothstep(6.0, 0.35, yDelta);
          float distFade = smoothstep(240.0, 18.0, camDist);

          float reflWeight = fresnel * (0.30 + puddleMask * 0.58) * uRainIntensity * planeFade * distFade * (1.0 - roadSnow * 0.85);
          reflWeight = clamp(reflWeight, 0.0, 0.82);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, reflCol * (0.96 + puddleMask * 0.14), reflWeight);
        }
        `,
      );
  };

  mat.customProgramCacheKey = () =>
    isExpy ? 'nz-wet-expy-asphalt-v1' : options?.isSideStreet ? 'nz-wet-side-v3' : 'nz-wet-road-v3';
  return mat;
}
