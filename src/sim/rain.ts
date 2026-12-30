import * as THREE from 'three';
import type { WeatherMode } from './types';

export interface RainSystem {
  rainLines: THREE.LineSegments;
  snowPoints: THREE.Points;
  sprayPoints: THREE.Points;
  update: (
    dt: number,
    time: number,
    cameraPos: THREE.Vector3,
    carPos: THREE.Vector3,
    carForward: THREE.Vector3,
    carRight: THREE.Vector3,
    carSpeed: number,
    intensity: number,
    weather: WeatherMode,
  ) => void;
  dispose: () => void;
}

const RAIN_COUNT = 1600;
const SNOW_COUNT = 2200;
const BOX_X = 58;
const BOX_Y = 26;
const BOX_Z = 64;

const SPRAY_COUNT = 140;

export function createRainSystem(scene: THREE.Scene): RainSystem {
  // 1. Falling 3D rain streaks around camera
  const rainPositions = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainBase = new Float32Array(RAIN_COUNT * 3);
  const rainSpeed = new Float32Array(RAIN_COUNT);

  for (let i = 0; i < RAIN_COUNT; i++) {
    rainBase[i * 3] = (Math.random() - 0.5) * BOX_X;
    rainBase[i * 3 + 1] = Math.random() * BOX_Y;
    rainBase[i * 3 + 2] = (Math.random() - 0.5) * BOX_Z;
    rainSpeed[i] = 17 + Math.random() * 8;
  }

  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));

  const rainMat = new THREE.LineBasicMaterial({
    color: 0xc9d7e3,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.renderOrder = 10;
  scene.add(rainLines);

  // 2. Fluttering 3D alpine snow particles
  const snowPositions = new Float32Array(SNOW_COUNT * 3);
  const snowFallSpeed = new Float32Array(SNOW_COUNT);
  const snowPhase = new Float32Array(SNOW_COUNT);

  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPositions[i * 3] = (Math.random() - 0.5) * BOX_X;
    snowPositions[i * 3 + 1] = Math.random() * BOX_Y;
    snowPositions[i * 3 + 2] = (Math.random() - 0.5) * BOX_Z;
    snowFallSpeed[i] = 1.6 + Math.random() * 2.1;
    snowPhase[i] = Math.random() * Math.PI * 2;
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));

  const flakeCanvas = document.createElement('canvas');
  flakeCanvas.width = 32;
  flakeCanvas.height = 32;
  const fCtx = flakeCanvas.getContext('2d')!;
  const fGrad = fCtx.createRadialGradient(16, 16, 1, 16, 16, 16);
  fGrad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  fGrad.addColorStop(0.45, 'rgba(235, 245, 255, 0.78)');
  fGrad.addColorStop(1, 'rgba(215, 232, 248, 0.0)');
  fCtx.fillStyle = fGrad;
  fCtx.fillRect(0, 0, 32, 32);
  const flakeTex = new THREE.CanvasTexture(flakeCanvas);

  const snowMat = new THREE.PointsMaterial({
    map: flakeTex,
    size: 0.34,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  snowPoints.renderOrder = 11;
  scene.add(snowPoints);

  // 3. Tire spray / snow powder plume behind rear wheels
  const sprayPos = new Float32Array(SPRAY_COUNT * 3);
  const sprayVel = new Float32Array(SPRAY_COUNT * 3);
  const sprayLife = new Float32Array(SPRAY_COUNT);

  for (let i = 0; i < SPRAY_COUNT; i++) {
    sprayLife[i] = Math.random();
    sprayPos[i * 3 + 1] = -999;
  }

  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));

  const puffCanvas = document.createElement('canvas');
  puffCanvas.width = 64;
  puffCanvas.height = 64;
  const ctx = puffCanvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(228, 238, 246, 0.56)');
  grad.addColorStop(0.55, 'rgba(200, 214, 228, 0.22)');
  grad.addColorStop(1, 'rgba(180, 198, 214, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const puffTex = new THREE.CanvasTexture(puffCanvas);

  const sprayMat = new THREE.PointsMaterial({
    map: puffTex,
    size: 1.55,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false;
  sprayPoints.renderOrder = 8;
  scene.add(sprayPoints);

  let sprayCursor = 0;

  const update = (
    dt: number,
    time: number,
    cameraPos: THREE.Vector3,
    carPos: THREE.Vector3,
    carForward: THREE.Vector3,
    carRight: THREE.Vector3,
    carSpeed: number,
    intensity: number,
    weather: WeatherMode,
  ) => {
    const isRain = weather === 'rainy' && intensity > 0.03;
    const isSnow = weather === 'snow' && intensity > 0.03;

    // Rain streak simulation
    rainLines.visible = isRain;
    if (isRain) {
      rainMat.opacity = 0.08 + intensity * 0.34;
      const rPosAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = rPosAttr.array as Float32Array;
      const windX = -1.8 * intensity;
      const windZ = -carSpeed * 0.12;
      const streakScale = 0.055 + Math.min(Math.abs(carSpeed) * 0.0022, 0.065);
      const activeCount = Math.floor(RAIN_COUNT * (0.15 + intensity * 0.85));

      for (let i = 0; i < RAIN_COUNT; i++) {
        const bi = i * 3;
        const vi = i * 6;
        if (i >= activeCount) {
          arr[vi + 1] = -999;
          arr[vi + 4] = -999;
          continue;
        }
        rainBase[bi + 1] -= rainSpeed[i] * dt;
        rainBase[bi] += windX * dt;

        let rx = rainBase[bi] - cameraPos.x;
        let ry = rainBase[bi + 1] - (cameraPos.y - 6.0);
        let rz = rainBase[bi + 2] - cameraPos.z;

        rx = (((rx % BOX_X) + BOX_X * 1.5) % BOX_X) - BOX_X * 0.5;
        ry = ((ry % BOX_Y) + BOX_Y) % BOX_Y;
        rz = (((rz % BOX_Z) + BOX_Z * 1.5) % BOX_Z) - BOX_Z * 0.5;

        const wx = cameraPos.x + rx;
        const wy = cameraPos.y - 6.0 + ry;
        const wz = cameraPos.z + rz;

        rainBase[bi] = wx;
        rainBase[bi + 1] = wy;
        rainBase[bi + 2] = wz;

        arr[vi] = wx;
        arr[vi + 1] = wy;
        arr[vi + 2] = wz;
        arr[vi + 3] = wx - windX * streakScale * 1.8;
        arr[vi + 4] = wy + rainSpeed[i] * streakScale;
        arr[vi + 5] = wz - (windZ + carForward.z * carSpeed * 0.25) * streakScale;
      }
      rPosAttr.needsUpdate = true;
    }

    // Fluttering alpine snow particle simulation
    snowPoints.visible = isSnow;
    if (isSnow) {
      snowMat.opacity = 0.35 + intensity * 0.58;
      snowMat.size = 0.26 + intensity * 0.16;
      const snAttr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = snAttr.array as Float32Array;
      const activeSnow = Math.floor(SNOW_COUNT * (0.25 + intensity * 0.75));

      for (let i = 0; i < SNOW_COUNT; i++) {
        const bi = i * 3;
        if (i >= activeSnow) {
          arr[bi + 1] = -999;
          continue;
        }
        const ph = snowPhase[i];
        arr[bi + 1] -= snowFallSpeed[i] * (0.65 + intensity * 0.65) * dt;
        arr[bi] += (Math.sin(time * 0.85 + ph) * 1.35 - 0.8 * intensity) * dt;
        arr[bi + 2] += Math.cos(time * 0.7 + ph * 1.3) * 1.05 * dt;

        let rx = arr[bi] - cameraPos.x;
        let ry = arr[bi + 1] - (cameraPos.y - 5.5);
        let rz = arr[bi + 2] - cameraPos.z;

        rx = (((rx % BOX_X) + BOX_X * 1.5) % BOX_X) - BOX_X * 0.5;
        ry = ((ry % BOX_Y) + BOX_Y) % BOX_Y;
        rz = (((rz % BOX_Z) + BOX_Z * 1.5) % BOX_Z) - BOX_Z * 0.5;

        arr[bi] = cameraPos.x + rx;
        arr[bi + 1] = cameraPos.y - 5.5 + ry;
        arr[bi + 2] = cameraPos.z + rz;
      }
      snAttr.needsUpdate = true;
    }

    // Tire spray (water mist in rain, fluffy white powder in snow, off when sunny)
    const activeSpray = isRain || isSnow;
    sprayPoints.visible = activeSpray;
    if (activeSpray) {
      sprayMat.color.set(isSnow ? '#ffffff' : '#d5dfe8');
      sprayMat.size = isSnow ? 2.05 : 1.55;
      sprayMat.opacity = isSnow ? Math.min(0.62, intensity * 0.56) : Math.min(0.45, intensity * 0.42);
    }

    const speedMag = Math.abs(carSpeed);
    const spawnPerSec = activeSpray && speedMag > 3 ? Math.min(110, speedMag * 4.5 * intensity) : 0;
    const spawnCount = Math.floor(spawnPerSec * dt + (Math.random() < (spawnPerSec * dt) % 1 ? 1 : 0));

    for (let s = 0; s < spawnCount; s++) {
      const idx = sprayCursor;
      sprayCursor = (sprayCursor + 1) % SPRAY_COUNT;
      const side = idx % 2 === 0 ? -0.78 : 0.78;
      sprayPos[idx * 3] = carPos.x - carForward.x * 1.65 + carRight.x * side + (Math.random() - 0.5) * 0.25;
      sprayPos[idx * 3 + 1] = carPos.y + 0.22 + Math.random() * 0.16;
      sprayPos[idx * 3 + 2] = carPos.z - carForward.z * 1.65 + carRight.z * side + (Math.random() - 0.5) * 0.25;

      sprayVel[idx * 3] = -carForward.x * speedMag * 0.18 + carRight.x * side * 0.8 + (Math.random() - 0.5) * 0.8;
      sprayVel[idx * 3 + 1] = isSnow ? 1.15 + Math.random() * 1.05 : 0.85 + Math.random() * 0.9;
      sprayVel[idx * 3 + 2] = -carForward.z * speedMag * 0.18 + carRight.z * side * 0.8 + (Math.random() - 0.5) * 0.8;
      sprayLife[idx] = isSnow ? 0.72 + Math.random() * 0.45 : 0.55 + Math.random() * 0.35;
    }

    const sPosAttr = sprayGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < SPRAY_COUNT; i++) {
      if (sprayLife[i] <= 0) {
        sprayPos[i * 3 + 1] = -999;
        continue;
      }
      sprayLife[i] -= dt;
      sprayPos[i * 3] += sprayVel[i * 3] * dt;
      sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt;
      sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
      sprayVel[i * 3 + 1] -= (isSnow ? 0.85 : 1.2) * dt;
    }
    sPosAttr.needsUpdate = true;
  };

  const dispose = () => {
    scene.remove(rainLines);
    scene.remove(snowPoints);
    scene.remove(sprayPoints);
    rainGeo.dispose();
    rainMat.dispose();
    snowGeo.dispose();
    snowMat.dispose();
    flakeTex.dispose();
    sprayGeo.dispose();
    sprayMat.dispose();
    puffTex.dispose();
  };

  return { rainLines, snowPoints, sprayPoints, update, dispose };
}
