import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

export interface TextureLibrary {
  roadDashed: PbrTextureSet;
  roadDoubleYellow: PbrTextureSet;
  roadYellowMedian: PbrTextureSet;
  roadPassingLane: PbrTextureSet;
  roadSideStreet: PbrTextureSet;
  roadExpyAsphalt: PbrTextureSet;
  roadAucklandBus: PbrTextureSet;
  gravel: PbrTextureSet;
  pasture: PbrTextureSet;
  weatherboardCream: PbrTextureSet;
  weatherboardSlate: PbrTextureSet;
  weatherboardSage: PbrTextureSet;
  corrugatedZinc: PbrTextureSet;
  corrugatedRed: PbrTextureSet;
  corrugatedGreen: PbrTextureSet;
  bark: PbrTextureSet;
  contactShadow: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  createSignTexture: (key: string, builder: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w?: number, h?: number) => THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildNormalFromHeight(height: Float32Array, size: number, strength: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const idx = (x: number, y: number) => ((y + size) % size) * size + ((x + size) % size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = height[idx(x - 1, y - 1)];
      const t = height[idx(x, y - 1)];
      const tr = height[idx(x + 1, y - 1)];
      const l = height[idx(x - 1, y)];
      const r = height[idx(x + 1, y)];
      const bl = height[idx(x - 1, y + 1)];
      const b = height[idx(x, y + 1)];
      const br = height[idx(x + 1, y + 1)];
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const o = (y * size + x) * 4;
      data[o] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildRoughnessTex(values: Float32Array, size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    const o = i * 4;
    data[o] = v;
    data[o + 1] = v;
    data[o + 2] = v;
    data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createRoadSet(
  variant: 'dashed' | 'doubleYellow' | 'yellowMedian' | 'passingLane' | 'side' | 'expyAsphalt' | 'aucklandBus',
  maxAniso: number,
  seed: number,
): PbrTextureSet {
  const size = 512;
  const rng = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const img = ctx.createImageData(size, size);

  const isExpy = variant === 'expyAsphalt' || variant === 'aucklandBus';
  const trackCenters =
    variant === 'side'
      ? [0.28, 0.72]
      : isExpy
        ? [0.10, 0.19, 0.30, 0.39, 0.61, 0.70, 0.81, 0.90]
        : variant === 'yellowMedian'
          ? [0.11, 0.21, 0.39, 0.50, 0.79, 0.90]
          : [0.13, 0.24, 0.44, 0.55, 0.77, 0.88];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;

      // Smooth fine hot-mix asphalt across every highway, ramp, and city street
      const grain = rng();
      const wave = Math.sin(v * Math.PI * 2 + u * 3.14) * 0.008;

      // Worn glossy wheel tracks in each lane
      let trackFactor = 0;
      for (const c of trackCenters) {
        trackFactor += Math.exp(-Math.pow((u - c) / (variant === 'passingLane' ? 0.038 : isExpy ? 0.036 : 0.044), 2));
      }
      trackFactor = Math.min(1, trackFactor);

      // Subtle dark wet sheen patchiness along longitudinal direction
      const wetPatch = Math.max(
        0,
        Math.min(1, 0.45 + 0.35 * Math.sin(v * Math.PI * 2 + Math.sin(u * Math.PI * 3) * 1.4) + 0.2 * Math.cos(u * Math.PI * 6)),
      );

      // Smooth dark charcoal hot-mix asphalt
      const base = 0.125 + grain * 0.022 + wave - trackFactor * 0.028 - wetPatch * 0.015;
      const edgeDirt = variant === 'side'
        ? 0.55 * (Math.exp(-Math.pow(u / 0.04, 2)) + Math.exp(-Math.pow((1 - u) / 0.04, 2)))
        : 0.45 * (Math.exp(-Math.pow(u / 0.03, 2)) + Math.exp(-Math.pow((1 - u) / 0.03, 2)));

      let r = Math.min(1, Math.max(0, base * 0.96 + edgeDirt * 0.04));
      let g = Math.min(1, Math.max(0, base * 0.98 + edgeDirt * 0.035));
      let b = Math.min(1, Math.max(0, base * 1.03 + edgeDirt * 0.015));

      // Auckland outer Bus Lanes: crisp emerald-green painted transit surfacing
      if (variant === 'aucklandBus' && ((u >= 0.028 && u <= 0.236) || (u >= 0.764 && u <= 0.972))) {
        const texVar = 0.92 + grain * 0.14;
        r = r * 0.32 + 0.068 * texVar;
        g = g * 0.32 + 0.255 * texVar;
        b = b * 0.32 + 0.145 * texVar;
      }

      const o = (y * size + x) * 4;
      img.data[o] = Math.round(r * 255);
      img.data[o + 1] = Math.round(g * 255);
      img.data[o + 2] = Math.round(b * 255);
      img.data[o + 3] = 255;

      height[y * size + x] = grain * 0.16 - trackFactor * 0.08;
      // Smooth hot-mix asphalt has consistent silky micro-roughness
      rough[y * size + x] = Math.max(
        0.14,
        Math.min(0.48, 0.36 - trackFactor * 0.14 - wetPatch * 0.06 + grain * 0.05 + edgeDirt * 0.1),
      );
    }
  }
  ctx.putImageData(img, 0, 0);

  // Paint crisp, high-contrast 3-lane NZ road markings
  const drawLine = (xPx: number, wPx: number, color: string, yStart = 0, yEnd = size, alpha = 0.95) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(xPx - wPx / 2, yStart, wPx, yEnd - yStart);
    ctx.restore();
  };

  const drawStud = (xPx: number, yPx: number, color: string) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.98;
    ctx.fillRect(xPx - 4, yPx - 4, 8, 8);
    ctx.restore();
  };

  const drawLaneArrow = (cx: number, cy: number, pointUp: boolean, color = '#f2f5f7') => {
    ctx.save();
    ctx.translate(cx, cy);
    if (!pointUp) ctx.rotate(Math.PI);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(0, -54);
    ctx.lineTo(22, -16);
    ctx.lineTo(9, -16);
    ctx.lineTo(9, 48);
    ctx.lineTo(-9, 48);
    ctx.lineTo(-9, -16);
    ctx.lineTo(-22, -16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const drawCityComboArrow = (cx: number, cy: number, pointUp: boolean, branchDir: -1 | 1) => {
    ctx.save();
    ctx.translate(cx, cy);
    if (!pointUp) ctx.rotate(Math.PI);
    ctx.fillStyle = '#f2f5f7';
    ctx.globalAlpha = 0.88;
    // Main straight stem & tip
    ctx.beginPath();
    ctx.moveTo(0, -54);
    ctx.lineTo(18, -20);
    ctx.lineTo(7, -20);
    ctx.lineTo(7, 48);
    ctx.lineTo(-7, 48);
    ctx.lineTo(-7, -20);
    ctx.lineTo(-18, -20);
    ctx.closePath();
    ctx.fill();
    // Side turn branch
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(branchDir * 24, -4);
    ctx.lineTo(branchDir * 20, -16);
    ctx.lineTo(branchDir * 42, -10);
    ctx.lineTo(branchDir * 30, 8);
    ctx.lineTo(branchDir * 27, -1);
    ctx.lineTo(0, 26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  if (variant === 'side') {
    // Crisp white edge lines & dashed white centerline on city side streets
    drawLine(size * 0.055, 8, '#e8edf0', 0, size, 0.86);
    drawLine(size * 0.945, 8, '#e8edf0', 0, size, 0.86);
    drawLine(size * 0.5, 8, '#eef2f5', size * 0.08, size * 0.40, 0.9);
    drawLine(size * 0.5, 8, '#eef2f5', size * 0.58, size * 0.90, 0.9);
  } else {
    // Outer solid white edge lines framing the carriageway
    drawLine(size * 0.030, 10, '#f2f6f8', 0, size, 0.95);
    drawLine(size * 0.970, 10, '#f2f6f8', 0, size, 0.95);

    if (variant === 'dashed') {
      // Standard 3-lane dashed white dividers (unused default kept accurate)
      drawLine(size * 0.343, 10, '#f2f6f8', size * 0.06, size * 0.40, 0.95);
      drawLine(size * 0.343, 10, '#f2f6f8', size * 0.56, size * 0.90, 0.95);
      drawLine(size * 0.660, 10, '#f2f6f8', size * 0.06, size * 0.40, 0.95);
      drawLine(size * 0.660, 10, '#f2f6f8', size * 0.56, size * 0.90, 0.95);
    } else if (variant === 'doubleYellow') {
      // 3-lane NZ highway: Lane 1 | dashed white | Lane 2 | double yellow median | oncoming Lane 3
      drawLine(size * 0.343, 10, '#f4f7f9', size * 0.05, size * 0.36, 0.96);
      drawLine(size * 0.343, 10, '#f4f7f9', size * 0.55, size * 0.86, 0.96);
      // Reflective white cat's-eye pavement markers in the dash gaps
      drawStud(size * 0.343, size * 0.455, '#ffffff');
      drawStud(size * 0.343, size * 0.955, '#ffffff');

      // Bold double yellow no-passing median between Lane 2 and oncoming Lane 3
      drawLine(size * 0.646, 10, '#f6c424', 0, size, 0.97);
      drawLine(size * 0.674, 10, '#f6c424', 0, size, 0.97);
      // Amber reflective studs between double yellow lines
      drawStud(size * 0.660, size * 0.25, '#ffd447');
      drawStud(size * 0.660, size * 0.75, '#ffd447');
    } else if (variant === 'yellowMedian') {
      // City 3-lane arterial with wide painted yellow hatched flush median & NZ lane direction arrows
      drawLine(size * 0.315, 10, '#f4f7f9', size * 0.05, size * 0.36, 0.95);
      drawLine(size * 0.315, 10, '#f4f7f9', size * 0.55, size * 0.86, 0.95);
      drawStud(size * 0.315, size * 0.455, '#ffffff');
      drawStud(size * 0.315, size * 0.955, '#ffffff');

      // Crisp city directional & turn arrows in Hamilton, Taupo, Tauriko & Tauranga
      drawCityComboArrow(size * 0.172, size * 0.26, true, -1);
      drawLaneArrow(size * 0.172, size * 0.74, true);
      drawLaneArrow(size * 0.452, size * 0.50, true);
      drawCityComboArrow(size * 0.845, size * 0.28, false, -1);
      drawLaneArrow(size * 0.845, size * 0.76, false);

      const leftBorder = size * 0.585;
      const rightBorder = size * 0.715;
      ctx.save();
      ctx.beginPath();
      ctx.rect(leftBorder, 0, rightBorder - leftBorder, size);
      ctx.clip();
      ctx.strokeStyle = '#f6c424';
      ctx.lineWidth = 14;
      ctx.globalAlpha = 0.92;
      const step = 64;
      for (let yOff = -size; yOff <= size * 2; yOff += step) {
        ctx.beginPath();
        ctx.moveTo(leftBorder - 16, yOff);
        ctx.lineTo(rightBorder + 16, yOff + step * 1.45);
        ctx.stroke();
      }
      ctx.restore();
      drawLine(leftBorder, 10, '#f8cc30', 0, size, 0.98);
      drawLine(rightBorder, 10, '#f8cc30', 0, size, 0.98);
    } else if (variant === 'passingLane') {
      // 3-lane marked passing zone with directional lane arrows + bold double yellow median
      drawLine(size * 0.343, 10, '#f6f9fb', size * 0.05, size * 0.38, 0.98);
      drawLine(size * 0.343, 10, '#f6f9fb', size * 0.55, size * 0.88, 0.98);
      drawStud(size * 0.343, size * 0.465, '#ffffff');
      drawStud(size * 0.343, size * 0.965, '#ffffff');

      // Forward arrows in Lanes 1 & 2, oncoming arrow in Lane 3
      drawLaneArrow(size * 0.187, size * 0.28, true);
      drawLaneArrow(size * 0.500, size * 0.72, true);
      drawLaneArrow(size * 0.821, size * 0.50, false);

      // Bold double yellow divider separating passing lane from oncoming traffic
      drawLine(size * 0.646, 10, '#f6c424', 0, size, 0.98);
      drawLine(size * 0.674, 10, '#f6c424', 0, size, 0.98);
      drawStud(size * 0.660, size * 0.25, '#ffd447');
      drawStud(size * 0.660, size * 0.75, '#ffd447');
    } else if (variant === 'expyAsphalt') {
      // 4-lane Waikato Expressway with smooth hot-mix asphalt & wide clear central median
      // Lane 1 (u: 0.03..0.24) | dashed white (0.24) | Lane 2 (0.24..0.44) | CLEAR MEDIAN (0.44..0.56) | Lane 3 (0.56..0.76) | dashed white (0.76) | Lane 4 (0.76..0.97)
      drawLine(size * 0.240, 8, '#f4f7f9', size * 0.05, size * 0.36, 0.96);
      drawLine(size * 0.240, 8, '#f4f7f9', size * 0.55, size * 0.86, 0.96);
      drawStud(size * 0.240, size * 0.455, '#ffffff');
      drawStud(size * 0.240, size * 0.955, '#ffffff');

      drawLine(size * 0.760, 8, '#f4f7f9', size * 0.05, size * 0.36, 0.96);
      drawLine(size * 0.760, 8, '#f4f7f9', size * 0.55, size * 0.86, 0.96);
      drawStud(size * 0.760, size * 0.455, '#ffffff');
      drawStud(size * 0.760, size * 0.955, '#ffffff');

      // Subtle slightly darker smooth asphalt median strip bordered by bold solid yellow inner lines
      ctx.save();
      ctx.fillStyle = 'rgba(18, 22, 26, 0.32)';
      ctx.fillRect(size * 0.440, 0, size * 0.120, size);
      ctx.restore();

      drawLine(size * 0.440, 10, '#f8cc30', 0, size, 0.98);
      drawLine(size * 0.560, 10, '#f8cc30', 0, size, 0.98);
      drawStud(size * 0.455, size * 0.25, '#ffd447');
      drawStud(size * 0.545, size * 0.75, '#ffd447');
    } else if (variant === 'aucklandBus') {
      // 4-lane Auckland city arterial: BUS LANE | Car Lane | MEDIAN | Car Lane | BUS LANE
      // Solid white divider lines framing bus lanes
      drawLine(size * 0.240, 8, '#f5f8fa', 0, size, 0.96);
      drawLine(size * 0.760, 8, '#f5f8fa', 0, size, 0.96);

      // Flush yellow hatched city median (u = 0.440 .. 0.560)
      const leftBorder = size * 0.440;
      const rightBorder = size * 0.560;
      ctx.save();
      ctx.beginPath();
      ctx.rect(leftBorder, 0, rightBorder - leftBorder, size);
      ctx.clip();
      ctx.fillStyle = 'rgba(20, 22, 26, 0.45)';
      ctx.fillRect(leftBorder, 0, rightBorder - leftBorder, size);
      ctx.strokeStyle = '#f6c424';
      ctx.lineWidth = 12;
      ctx.globalAlpha = 0.92;
      const step = 64;
      for (let yOff = -size; yOff <= size * 2; yOff += step) {
        ctx.beginPath();
        ctx.moveTo(leftBorder - 14, yOff);
        ctx.lineTo(rightBorder + 14, yOff + step * 1.45);
        ctx.stroke();
      }
      ctx.restore();
      drawLine(leftBorder, 9, '#f8cc30', 0, size, 0.98);
      drawLine(rightBorder, 9, '#f8cc30', 0, size, 0.98);

      // Crisp NZ lane direction arrows in both inner car lanes
      drawLaneArrow(size * 0.340, size * 0.25, true);
      drawCityComboArrow(size * 0.340, size * 0.73, true, 1);
      drawLaneArrow(size * 0.660, size * 0.75, false);
      drawCityComboArrow(size * 0.660, size * 0.27, false, 1);

      // "BUS" / "LANE" stencils + arrows inside both outer bus lanes
      const drawBusLabel = (cx: number, cy: number, pointUp: boolean) => {
        ctx.save();
        ctx.translate(cx, cy);
        if (!pointUp) ctx.rotate(Math.PI);
        ctx.fillStyle = '#f3f7f9';
        ctx.globalAlpha = 0.92;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 30px "Overpass", "Highway Gothic", sans-serif';
        ctx.fillText('BUS', 0, -20);
        ctx.fillText('LANE', 0, 18);
        ctx.restore();
      };
      drawBusLabel(size * 0.132, size * 0.30, true);
      drawLaneArrow(size * 0.132, size * 0.74, true);
      drawBusLabel(size * 0.868, size * 0.70, false);
      drawLaneArrow(size * 0.868, size * 0.26, false);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const normalMap = buildNormalFromHeight(height, size, 0.55);
  normalMap.anisotropy = maxAniso;

  const roughnessMap = buildRoughnessTex(rough, size);
  roughnessMap.anisotropy = maxAniso;

  return { map, normalMap, roughnessMap };
}

function createGravelSet(maxAniso: number): PbrTextureSet {
  const size = 256;
  const rng = mulberry32(4102);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let i = 0; i < size * size; i++) {
    const n = rng();
    const moss = rng() > 0.9 ? 1 : 0;
    const base = 0.22 + n * 0.16;
    const o = i * 4;
    img.data[o] = Math.round((base * (moss ? 0.72 : 1.02)) * 255);
    img.data[o + 1] = Math.round((base * (moss ? 1.08 : 0.96)) * 255);
    img.data[o + 2] = Math.round((base * (moss ? 0.65 : 0.85)) * 255);
    img.data[o + 3] = 255;
    height[i] = n;
    rough[i] = 0.68 + rng() * 0.25;
  }
  ctx.putImageData(img, 0, 0);

  // Small scattered river pebbles
  for (let i = 0; i < 900; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 1 + rng() * 2.6;
    const shade = 65 + Math.floor(rng() * 55);
    ctx.fillStyle = `rgb(${shade + 5},${shade},${shade - 6})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * 0.72, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const normalMap = buildNormalFromHeight(height, size, 2.5);
  const roughnessMap = buildRoughnessTex(rough, size);
  return { map, normalMap, roughnessMap };
}

function createPastureSet(maxAniso: number): PbrTextureSet {
  const size = 256;
  const rng = mulberry32(8831);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const macro =
        Math.sin(u * Math.PI * 2 * 2) * Math.cos(v * Math.PI * 2 * 2) * 0.25 +
        Math.sin((u + v) * Math.PI * 2 * 3) * 0.15;
      const fine = rng() * 0.35;
      // Rich wet NZ ryegrass & fern green
      const r = Math.max(0, Math.min(1, 0.16 + macro * 0.06 + fine * 0.08));
      const g = Math.max(0, Math.min(1, 0.27 + macro * 0.09 + fine * 0.12));
      const b = Math.max(0, Math.min(1, 0.11 + macro * 0.03 + fine * 0.04));

      const idx = y * size + x;
      const o = idx * 4;
      img.data[o] = Math.round(r * 255);
      img.data[o + 1] = Math.round(g * 255);
      img.data[o + 2] = Math.round(b * 255);
      img.data[o + 3] = 255;
      height[idx] = fine + macro * 0.4;
      rough[idx] = 0.62 + rng() * 0.28;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle wet grass tufts
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.strokeStyle = rng() > 0.4 ? 'rgba(60, 88, 38, 0.35)' : 'rgba(28, 46, 20, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 4, y - 3 - rng() * 4);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const normalMap = buildNormalFromHeight(height, size, 1.8);
  const roughnessMap = buildRoughnessTex(rough, size);
  return { map, normalMap, roughnessMap };
}

function createWeatherboardSet(baseHex: string, maxAniso: number, seed: number): PbrTextureSet {
  const size = 256;
  const rng = mulberry32(seed);
  const baseColor = new THREE.Color(baseHex);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const boards = 8;
  const boardH = size / boards;

  for (let y = 0; y < size; y++) {
    const localY = (y % boardH) / boardH;
    const boardIdx = Math.floor(y / boardH);
    const shadeVar = 0.94 + ((boardIdx * 37) % 11) * 0.01;
    const seamDark = localY < 0.09 ? 0.68 : 1.0 - (1.0 - localY) * 0.08;
    const hVal = localY < 0.08 ? 0.08 : 0.25 + localY * 0.72;

    const r = Math.min(255, Math.round(baseColor.r * 255 * shadeVar * seamDark));
    const g = Math.min(255, Math.round(baseColor.g * 255 * shadeVar * seamDark));
    const b = Math.min(255, Math.round(baseColor.b * 255 * shadeVar * seamDark));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, size, 1);

    for (let x = 0; x < size; x++) {
      const grain = Math.sin(x * 0.14 + boardIdx * 2.1) * 0.03 + (rng() - 0.5) * 0.04;
      height[y * size + x] = hVal + grain;
      rough[y * size + x] = 0.55 + (localY < 0.1 ? 0.25 : 0) + (rng() - 0.5) * 0.08;
    }
  }

  // Subtle dampness drip near lower edges
  for (let i = 0; i < 60; i++) {
    const x = rng() * size;
    const y = Math.floor(rng() * boards) * boardH;
    ctx.fillStyle = 'rgba(20, 26, 22, 0.08)';
    ctx.fillRect(x, y, 2 + rng() * 3, 4 + rng() * 14);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const normalMap = buildNormalFromHeight(height, size, 3.0);
  const roughnessMap = buildRoughnessTex(rough, size);
  return { map, normalMap, roughnessMap };
}

function createCorrugatedSet(baseHex: string, rustAmount: number, maxAniso: number, seed: number): PbrTextureSet {
  const size = 256;
  const rng = mulberry32(seed);
  const baseColor = new THREE.Color(baseHex);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave = 0.5 + 0.5 * Math.sin((x / size) * Math.PI * 2 * 16);
      const streak = Math.sin(x * 0.45) * 0.04 + Math.cos(y * 0.08) * 0.03;
      const shade = 0.78 + wave * 0.3 + streak;
      const rust = rustAmount * Math.max(0, Math.sin(x * 0.12 + y * 0.04) * Math.sin(y * 0.09 + 1.4));

      const r = Math.min(1, baseColor.r * shade * (1 - rust) + 0.45 * rust);
      const g = Math.min(1, baseColor.g * shade * (1 - rust) + 0.21 * rust);
      const b = Math.min(1, baseColor.b * shade * (1 - rust) + 0.12 * rust);

      const idx = y * size + x;
      const o = idx * 4;
      img.data[o] = Math.round(r * 255);
      img.data[o + 1] = Math.round(g * 255);
      img.data[o + 2] = Math.round(b * 255);
      img.data[o + 3] = 255;

      height[idx] = wave;
      // Wet corrugated metal gleams smoothly
      rough[idx] = Math.max(0.18, Math.min(0.85, 0.32 + rust * 0.45 + (rng() - 0.5) * 0.08));
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const normalMap = buildNormalFromHeight(height, size, 4.2);
  const roughnessMap = buildRoughnessTex(rough, size);
  return { map, normalMap, roughnessMap };
}

function createBarkSet(maxAniso: number): PbrTextureSet {
  const size = 128;
  const rng = mulberry32(319);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  ctx.fillStyle = '#332b24';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 240; i++) {
    const x = rng() * size;
    const w = 1.5 + rng() * 3.5;
    const dark = 28 + Math.floor(rng() * 32);
    ctx.fillStyle = `rgb(${dark + 12},${dark + 5},${dark})`;
    ctx.fillRect(x, 0, w, size);
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      height[y * size + x] = 0.5 + 0.35 * Math.sin(x * 0.35 + rng() * 0.6) + rng() * 0.15;
      rough[y * size + x] = 0.78 + rng() * 0.18;
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;
  const normalMap = buildNormalFromHeight(height, size, 2.8);
  const roughnessMap = buildRoughnessTex(rough, size);
  return { map, normalMap, roughnessMap };
}

function createContactShadow(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.38)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

function createGlowSprite(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 244, 214, 1.0)');
  grad.addColorStop(0.25, 'rgba(255, 214, 148, 0.55)');
  grad.addColorStop(0.6, 'rgba(255, 190, 120, 0.14)');
  grad.addColorStop(1, 'rgba(255, 180, 100, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextureLibrary(renderer: THREE.WebGLRenderer): TextureLibrary {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const signCache = new Map<string, THREE.CanvasTexture>();

  const roadDashed = createRoadSet('dashed', maxAniso, 101);
  const roadDoubleYellow = createRoadSet('doubleYellow', maxAniso, 202);
  const roadYellowMedian = createRoadSet('yellowMedian', maxAniso, 232);
  const roadPassingLane = createRoadSet('passingLane', maxAniso, 263);
  const roadSideStreet = createRoadSet('side', maxAniso, 303);
  const roadExpyAsphalt = createRoadSet('expyAsphalt', maxAniso, 349);
  const roadAucklandBus = createRoadSet('aucklandBus', maxAniso, 389);
  const gravel = createGravelSet(maxAniso);
  const pasture = createPastureSet(maxAniso);
  const weatherboardCream = createWeatherboardSet('#d4cec0', maxAniso, 404);
  const weatherboardSlate = createWeatherboardSet('#5a6772', maxAniso, 505);
  const weatherboardSage = createWeatherboardSet('#687867', maxAniso, 606);
  const corrugatedZinc = createCorrugatedSet('#7a848c', 0.16, maxAniso, 707);
  const corrugatedRed = createCorrugatedSet('#7b362f', 0.22, maxAniso, 808);
  const corrugatedGreen = createCorrugatedSet('#2f4a3c', 0.12, maxAniso, 909);
  const bark = createBarkSet(maxAniso);
  const contactShadow = createContactShadow();
  const glowSprite = createGlowSprite();

  const allSets = [
    roadDashed,
    roadDoubleYellow,
    roadYellowMedian,
    roadPassingLane,
    roadSideStreet,
    roadExpyAsphalt,
    roadAucklandBus,
    gravel,
    pasture,
    weatherboardCream,
    weatherboardSlate,
    weatherboardSage,
    corrugatedZinc,
    corrugatedRed,
    corrugatedGreen,
    bark,
  ];

  interface SignCacheEntry {
    tex: THREE.CanvasTexture;
    canvas: HTMLCanvasElement;
    builder: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
    w: number;
    h: number;
  }
  const signEntries: SignCacheEntry[] = [];
  let libraryDisposed = false;

  const createSignTexture = (
    key: string,
    builder: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    w = 512,
    h = 256,
  ): THREE.CanvasTexture => {
    const cached = signCache.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    builder(ctx, w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    signCache.set(key, tex);
    signEntries.push({ tex, canvas, builder, w, h });
    return tex;
  };

  // Re-render all sign canvas textures cleanly as soon as Highway Gothic / Overpass font weights load
  if (typeof document !== 'undefined' && document.fonts) {
    const refreshSigns = () => {
      if (libraryDisposed) return;
      for (let i = 0; i < signEntries.length; i++) {
        const entry = signEntries[i];
        const ctx = entry.canvas.getContext('2d');
        if (!ctx) continue;
        ctx.clearRect(0, 0, entry.w, entry.h);
        entry.builder(ctx, entry.w, entry.h);
        entry.tex.needsUpdate = true;
      }
    };
    Promise.all([
      document.fonts.load('700 48px "Overpass"').catch(() => []),
      document.fonts.load('800 64px "Overpass"').catch(() => []),
      document.fonts.ready,
    ]).then(() => {
      refreshSigns();
    });
  }

  return {
    roadDashed,
    roadDoubleYellow,
    roadYellowMedian,
    roadPassingLane,
    roadSideStreet,
    roadExpyAsphalt,
    roadAucklandBus,
    gravel,
    pasture,
    weatherboardCream,
    weatherboardSlate,
    weatherboardSage,
    corrugatedZinc,
    corrugatedRed,
    corrugatedGreen,
    bark,
    contactShadow,
    glowSprite,
    createSignTexture,
    dispose: () => {
      libraryDisposed = true;
      for (const s of allSets) {
        s.map.dispose();
        s.normalMap.dispose();
        s.roughnessMap.dispose();
      }
      contactShadow.dispose();
      glowSprite.dispose();
      signCache.forEach((t) => t.dispose());
      signCache.clear();
      signEntries.length = 0;
    },
  };
}
