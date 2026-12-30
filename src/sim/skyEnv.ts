import * as THREE from 'three';
import type { ColorGradePreset } from './types';

export interface SkyEnvSystem {
  skyMesh: THREE.Mesh;
  envMap: THREE.Texture | null;
  sunDirection: THREE.Vector3;
  update: (time: number, cameraPos: THREE.Vector3) => void;
  applyPreset: (preset: ColorGradePreset) => void;
  dispose: () => void;
}

/**
 * Generates a procedural HDR equirectangular sky texture (Float/HalfFloat)
 * with realistic overcast rain cloud bellies, silver breaks, and low sun radiance,
 * then converts it via PMREMGenerator for crisp PBR reflections.
 */
function buildHdrEquirectTexture(preset: ColorGradePreset): THREE.DataTexture {
  const width = 256;
  const height = 128;
  const data = new Float32Array(width * height * 4);

  const top = new THREE.Color(preset.skyTop);
  const mid = new THREE.Color(preset.skyMid);
  const hor = new THREE.Color(preset.skyHorizon);
  const ground = new THREE.Color(preset.hemiGround).multiplyScalar(0.45);
  const sunCol = new THREE.Color(preset.sunColor);

  const sunDir = new THREE.Vector3(
    Math.sin(preset.sunAzimuth) * Math.cos(preset.sunElevation),
    Math.sin(preset.sunElevation),
    -Math.cos(preset.sunAzimuth) * Math.cos(preset.sunElevation),
  ).normalize();

  const dir = new THREE.Vector3();
  const c = new THREE.Color();

  for (let y = 0; y < height; y++) {
    const v = 1.0 - y / (height - 1); // 1 top, 0 bottom
    const phi = (1.0 - v) * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);
      const theta = u * Math.PI * 2.0;

      dir.set(sinPhi * Math.cos(theta), cosPhi, sinPhi * Math.sin(theta));
      const elev = dir.y;

      if (elev >= 0) {
        if (elev < 0.32) {
          c.copy(hor).lerp(mid, Math.pow(elev / 0.32, 0.72));
        } else {
          c.copy(mid).lerp(top, Math.pow((elev - 0.32) / 0.68, 0.85));
        }

        // Layered HDR cloud break modulation
        const cloud =
          Math.sin(dir.x * 5.2 + dir.z * 3.1) * 0.5 +
          Math.cos(dir.x * 11.4 - dir.z * 8.2) * 0.3 +
          Math.sin(dir.z * 16.0 + dir.x * 6.5) * 0.2;
        const density = preset.cloudDensity;
        const brightBreak = Math.max(0, 0.55 - density * 0.35 + cloud * 0.35);
        c.multiplyScalar(0.68 + brightBreak * 0.95);

        // Soft HDR sun radiance behind rain clouds
        const sunDot = Math.max(0, dir.dot(sunDir));
        const sunGlow = Math.pow(sunDot, 12) * (1.2 - density * 0.55) + Math.pow(sunDot, 120) * (3.2 - density * 1.4);
        c.r += sunCol.r * sunGlow;
        c.g += sunCol.g * sunGlow;
        c.b += sunCol.b * sunGlow;

        // Slight HDR boost at horizon for authentic wet-road reflection sheen
        const horBoost = Math.pow(1 - elev, 4) * 0.4;
        c.multiplyScalar(1.0 + horBoost);
      } else {
        // Dark earthy green-slate ground bounce
        const t = Math.min(1, Math.abs(elev) * 2.5);
        c.copy(hor).multiplyScalar(0.42).lerp(ground, t);
      }

      const o = (y * width + x) * 4;
      data[o] = c.r;
      data[o + 1] = c.g;
      data[o + 2] = c.b;
      data[o + 3] = 1.0;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createSkyEnvSystem(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  initialPreset: ColorGradePreset,
): SkyEnvSystem {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  let currentEnvRT: THREE.WebGLRenderTarget | null = null;

  const uniforms = {
    uTime: { value: 0 },
    uTopColor: { value: new THREE.Color(initialPreset.skyTop) },
    uMidColor: { value: new THREE.Color(initialPreset.skyMid) },
    uHorizonColor: { value: new THREE.Color(initialPreset.skyHorizon) },
    uSunColor: { value: new THREE.Color(initialPreset.sunColor) },
    uSunDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
    uCloudDensity: { value: initialPreset.cloudDensity },
  };

  const skyGeo = new THREE.SphereGeometry(920, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uCloudDensity;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.07 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, -0.2, 1.0);
        float h = clamp(elev, 0.0, 1.0);

        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
        col = mix(col, uTopColor, smoothstep(0.28, 0.92, h));

        // Drifting NZ West Coast overcast rain clouds
        if (dir.y > -0.02) {
          float planeT = 1.0 / max(dir.y + 0.16, 0.16);
          vec2 uv = dir.xz * planeT * 0.42;
          vec2 drift1 = uv + vec2(uTime * 0.0085, uTime * 0.004);
          vec2 drift2 = uv * 1.9 - vec2(uTime * 0.005, uTime * 0.011);

          float c1 = fbm(drift1);
          float c2 = fbm(drift2);
          float cloudVal = c1 * 0.68 + c2 * 0.32;

          float mask = smoothstep(0.68 - uCloudDensity * 0.44, 0.88 - uCloudDensity * 0.2, cloudVal);
          float horizonFade = smoothstep(0.0, 0.22, h);

          // Moody dark underside of rain clouds vs bright silver lining
          vec3 darkCloud = mix(uTopColor * 0.62, uMidColor * 0.72, 0.4);
          vec3 litCloud = mix(uHorizonColor * 1.15, uSunColor * 1.18, 0.45);
          float silver = smoothstep(0.25, 0.75, 1.0 - cloudVal);
          vec3 cloudCol = mix(darkCloud, litCloud, silver * 0.78);

          col = mix(col, cloudCol, mask * horizonFade * (0.68 + uCloudDensity * 0.26));
        }

        // Low diffuse sun disk behind storm haze
        float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
        float sunHalo = pow(sunDot, 10.0) * (0.34 * (1.15 - uCloudDensity * 0.55));
        float sunDisc = pow(sunDot, 180.0) * (1.05 * (1.1 - uCloudDensity * 0.75));
        col += uSunColor * (sunHalo + sunDisc);

        // Soft horizon rain mist blend matches scene.fog seamlessly
        float fogBand = pow(1.0 - clamp(h, 0.0, 1.0), 4.2);
        col = mix(col, uHorizonColor, fogBand * 0.88);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -100;
  scene.add(skyMesh);

  let currentEnvMap: THREE.Texture | null = null;

  const applyPreset = (preset: ColorGradePreset) => {
    uniforms.uTopColor.value.set(preset.skyTop);
    uniforms.uMidColor.value.set(preset.skyMid);
    uniforms.uHorizonColor.value.set(preset.skyHorizon);
    uniforms.uSunColor.value.set(preset.sunColor);
    uniforms.uCloudDensity.value = preset.cloudDensity;
    uniforms.uSunDir.value
      .set(
        Math.sin(preset.sunAzimuth) * Math.cos(preset.sunElevation),
        Math.sin(preset.sunElevation),
        -Math.cos(preset.sunAzimuth) * Math.cos(preset.sunElevation),
      )
      .normalize();

    const equirect = buildHdrEquirectTexture(preset);
    const nextRT = pmrem.fromEquirectangular(equirect);
    equirect.dispose();

    if (currentEnvRT) {
      currentEnvRT.dispose();
    }
    currentEnvRT = nextRT;
    currentEnvMap = nextRT.texture;
    scene.environment = currentEnvMap;
    scene.background = new THREE.Color(preset.fogColor);
    if (scene.fog && scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(preset.fogColor);
      scene.fog.density = preset.fogDensity;
    }
  };

  applyPreset(initialPreset);

  return {
    skyMesh,
    get envMap() {
      return currentEnvMap;
    },
    get sunDirection() {
      return uniforms.uSunDir.value;
    },
    update: (time: number, cameraPos: THREE.Vector3) => {
      uniforms.uTime.value = time;
      skyMesh.position.copy(cameraPos);
    },
    applyPreset,
    dispose: () => {
      scene.remove(skyMesh);
      skyGeo.dispose();
      skyMat.dispose();
      if (currentEnvRT) currentEnvRT.dispose();
      pmrem.dispose();
    },
  };
}
