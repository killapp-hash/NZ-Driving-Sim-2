import * as THREE from 'three';
import {
  AUCKLAND_END,
  AUCKLAND_HALF_WIDTH,
  AUCKLAND_ZEBRA_CROSSINGS,
  BASE_ELEVATION,
  HAMILTON_END,
  HAMILTON_INTERCHANGE_S,
  HAMILTON_START,
  PASSING_LANES,
  ROAD_HALF_WIDTH,
  ROUNDABOUT_CENTER_X,
  ROUNDABOUT_CENTER_Z,
  ROUNDABOUT_ISLAND_RADIUS,
  ROUNDABOUT_OUTER_RADIUS,
  ROUNDABOUT_S,
  SH1_LENGTH,
  SH29_LENGTH,
  SHOULDER_WIDTH,
  TAUPO_CLOSED_S,
  TAUPO_START,
  TAURANGA_CITY_START,
  TAURANGA_CLOSED_S,
  TAURANGA_FINISH_S,
  TAURIKO_END,
  TAURIKO_START,
  WAIKATO_EXPY_END,
  WAIKATO_EXPY_START,
  WAIKATO_INTERCHANGE_S,
  TOWN_SIDE_STREETS,
  BUS_STATIONS,
  getBusStationWorldPose,
  getLeftExtraWidth,
  getRoadHalfWidth,
  getRouteFrame,
  getTerrainHeightAt,
  getTrafficLightPhase,
  getZebraPedestrianState,
  isFlushMedian,
  isInsideUrbanZone,
  isNearAucklandCrossing,
  isNearBusStation,
  isNearTownSideStreet,
  isPassingLane,
  isWaikatoExpy,
  noise2D,
} from './worldMath';
import type { TextureLibrary } from './textures';
import { createWetRoadMaterial, type WetRoadUniforms } from './roadMaterial';
import type { ActiveRoute } from './types';

export interface WorldBuilder {
  group: THREE.Group;
  reflectionHiddenObjects: THREE.Object3D[];
  lampSprites: THREE.Sprite[];
  cityLights: THREE.PointLight[];
  update: (playerS: number, cameraPos: THREE.Vector3, route: ActiveRoute, simTime?: number) => void;
  setLampIntensity: (factor: number) => void;
  setSnowFrost: (amount: number) => void;
  dispose: () => void;
}

const CHUNK_SIZE = 120;
const SH1_CHUNK_COUNT = Math.ceil(SH1_LENGTH / CHUNK_SIZE);
const SH29_CHUNK_COUNT = Math.ceil(SH29_LENGTH / CHUNK_SIZE);
const KEEP_BEHIND_CHUNKS = 2;
const KEEP_AHEAD_CHUNKS = 4;

function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HWY_FONT = '"Overpass", "Highway Gothic", sans-serif';

function fitFontPx(ctx: CanvasRenderingContext2D, text: string, maxW: number, startPx: number, weight = 800): number {
  let px = startPx;
  ctx.font = `${weight} ${px}px ${HWY_FONT}`;
  const measured = ctx.measureText(text).width;
  if (measured > maxW && measured > 0) {
    px = Math.max(20, Math.floor(px * (maxW / measured)));
  }
  return px;
}

function makeRectSignMat(
  textures: TextureLibrary,
  key: string,
  line1: string,
  line2?: string,
  bg = '#125433',
  fg = '#f5f8f6',
  border = '#eef3f0',
  aspect = 3.4 / 1.38,
): THREE.MeshStandardMaterial {
  const ch = 256;
  const cw = Math.max(256, Math.round(ch * aspect));
  const safeKey = `${key}-${cw}x${ch}`;
  const tex = textures.createSignTexture(
    safeKey,
    (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const maxTextW = w - 72;
      if (line2) {
        const px1 = fitFontPx(ctx, line1, maxTextW, 74, 800);
        ctx.font = `800 ${px1}px ${HWY_FONT}`;
        ctx.fillText(line1, w / 2, h * 0.37);
        const px2 = fitFontPx(ctx, line2, maxTextW, 44, 700);
        ctx.font = `700 ${px2}px ${HWY_FONT}`;
        ctx.fillText(line2, w / 2, h * 0.72);
      } else {
        const px1 = fitFontPx(ctx, line1, maxTextW, 86, 800);
        ctx.font = `800 ${px1}px ${HWY_FONT}`;
        ctx.fillText(line1, w / 2, h * 0.52);
      }
    },
    cw,
    ch,
  );
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.12 });
}

function makeBlueSignMat(textures: TextureLibrary, key: string, line1: string, line2?: string): THREE.MeshStandardMaterial {
  return makeRectSignMat(textures, `blue-${key}`, line1, line2, '#0f5298');
}

function makeWarningDiamondMat(
  textures: TextureLibrary,
  key: string,
  line1: string,
  line2?: string,
): THREE.MeshStandardMaterial {
  const tex = textures.createSignTexture(
    `warn-${key}`,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(Math.PI / 4);
      const sq = w * 0.66;
      ctx.fillStyle = '#f2c11d';
      ctx.fillRect(-sq / 2, -sq / 2, sq, sq);
      ctx.strokeStyle = '#151719';
      ctx.lineWidth = 14;
      ctx.strokeRect(-sq / 2 + 16, -sq / 2 + 16, sq - 32, sq - 32);
      ctx.restore();

      ctx.fillStyle = '#111417';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (line2) {
        ctx.font = `800 42px ${HWY_FONT}`;
        ctx.fillText(line1, w / 2, h * 0.43);
        ctx.font = `800 36px ${HWY_FONT}`;
        ctx.fillText(line2, w / 2, h * 0.60);
      } else {
        ctx.font = `800 46px ${HWY_FONT}`;
        ctx.fillText(line1, w / 2, h * 0.51);
      }
    },
    384,
    384,
  );
  return new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.45, roughness: 0.38, metalness: 0.1 });
}

function makeRoadClosedMat(textures: TextureLibrary): THREE.MeshStandardMaterial {
  const tex = textures.createSignTexture(
    'road-closed-big',
    (ctx, w, h) => {
      ctx.fillStyle = '#c82026';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 14;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const px1 = fitFontPx(ctx, 'ROAD CLOSED', w - 72, 108, 800);
      ctx.font = `800 ${px1}px ${HWY_FONT}`;
      ctx.fillText('ROAD CLOSED', w / 2, h * 0.44);
      const px2 = fitFontPx(ctx, 'TAUPŌ · NO ENTRY AHEAD', w - 72, 42, 700);
      ctx.font = `700 ${px2}px ${HWY_FONT}`;
      ctx.fillText('TAUPŌ · NO ENTRY AHEAD', w / 2, h * 0.78);
    },
    768,
    256,
  );
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.36, metalness: 0.12 });
}

function makeHazardStripeMat(textures: TextureLibrary): THREE.MeshStandardMaterial {
  const tex = textures.createSignTexture(
    'hazard-stripe',
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d42027';
      for (let x = -h; x < w + h; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 32, 0);
        ctx.lineTo(x + 32 - h, h);
        ctx.lineTo(x - h, h);
        ctx.closePath();
        ctx.fill();
      }
    },
    512,
    128,
  );
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1 });
}

function makeSpeedSignMat(textures: TextureLibrary, speed: number): THREE.MeshStandardMaterial {
  const tex = textures.createSignTexture(
    `speed-${speed}`,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#f0f2f4';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c82026';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.41, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.font = `800 96px ${HWY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(speed), w / 2, h / 2 + 6);
    },
    256,
    256,
  );
  return new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, roughness: 0.35, metalness: 0.1 });
}

function makeKmMarkerMat(textures: TextureLibrary, label: string): THREE.MeshStandardMaterial {
  const tex = textures.createSignTexture(
    `km-${label}`,
    (ctx, w, h) => {
      ctx.fillStyle = '#f2f4f5';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1b2228';
      ctx.lineWidth = 12;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#11161b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 42px ${HWY_FONT}`;
      ctx.fillText('KM', w / 2, h * 0.30);
      ctx.font = `800 72px ${HWY_FONT}`;
      ctx.fillText(label, w / 2, h * 0.68);
    },
    192,
    256,
  );
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.1 });
}

function makeChevronMat(textures: TextureLibrary, pointRight: boolean): THREE.MeshStandardMaterial {
  const key = pointRight ? 'chev-r' : 'chev-l';
  const tex = textures.createSignTexture(
    key,
    (ctx, w, h) => {
      ctx.fillStyle = '#18191b';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#f2c11d';
      ctx.beginPath();
      if (pointRight) {
        ctx.moveTo(w * 0.25, 0);
        ctx.lineTo(w * 0.65, 0);
        ctx.lineTo(w * 0.92, h / 2);
        ctx.lineTo(w * 0.65, h);
        ctx.lineTo(w * 0.25, h);
        ctx.lineTo(w * 0.55, h / 2);
      } else {
        ctx.moveTo(w * 0.75, 0);
        ctx.lineTo(w * 0.35, 0);
        ctx.lineTo(w * 0.08, h / 2);
        ctx.lineTo(w * 0.35, h);
        ctx.lineTo(w * 0.75, h);
        ctx.lineTo(w * 0.45, h / 2);
      }
      ctx.closePath();
      ctx.fill();
    },
    256,
    256,
  );
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.1 });
}

export function createWorldBuilder(
  scene: THREE.Scene,
  textures: TextureLibrary,
  wetUniforms: WetRoadUniforms,
): WorldBuilder {
  const group = new THREE.Group();
  scene.add(group);

  const reflectionHiddenObjects: THREE.Object3D[] = [];
  const lampSprites: THREE.Sprite[] = [];
  const cityLights: THREE.PointLight[] = [];

  // Shared PBR Materials
  const roadDoubleMat = createWetRoadMaterial(textures.roadDoubleYellow, wetUniforms);
  const roadYellowMedianMat = createWetRoadMaterial(textures.roadYellowMedian, wetUniforms);
  const roadPassingLaneMat = createWetRoadMaterial(textures.roadPassingLane, wetUniforms);
  const roadExpyAsphaltMat = createWetRoadMaterial(textures.roadExpyAsphalt, wetUniforms, { isExpyAsphalt: true });
  const roadAucklandBusMat = createWetRoadMaterial(textures.roadAucklandBus, wetUniforms, { isExpyAsphalt: true });
  const plainAsphaltMat = createWetRoadMaterial(textures.roadSideStreet, wetUniforms, { isSideStreet: true });
  const intersectionPadMat = new THREE.MeshStandardMaterial({
    color: '#21252a',
    normalMap: textures.roadExpyAsphalt.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.44,
    metalness: 0.1,
  });
  const signalBoxMat = new THREE.MeshStandardMaterial({ color: '#1b1f24', roughness: 0.55, metalness: 0.35 });
  const tlMainRed = new THREE.MeshBasicMaterial({ color: '#330d0d' });
  const tlMainAmber = new THREE.MeshBasicMaterial({ color: '#382708' });
  const tlMainGreen = new THREE.MeshBasicMaterial({ color: '#22ec74' });
  const tlCrossRed = new THREE.MeshBasicMaterial({ color: '#ff3434' });
  const tlCrossAmber = new THREE.MeshBasicMaterial({ color: '#382708' });
  const tlCrossGreen = new THREE.MeshBasicMaterial({ color: '#0d361d' });
  const belishaDarkMat = new THREE.MeshStandardMaterial({ color: '#1c2024', roughness: 0.65 });
  const belishaGlobeMat = new THREE.MeshStandardMaterial({
    color: '#ffb72b',
    emissive: new THREE.Color('#ff9d14'),
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const gravelMat = new THREE.MeshStandardMaterial({
    map: textures.gravel.map,
    normalMap: textures.gravel.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: textures.gravel.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
  });

  const pastureMat = new THREE.MeshStandardMaterial({
    map: textures.pasture.map,
    normalMap: textures.pasture.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.pasture.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
    vertexColors: true,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#8f969c',
    roughness: 0.86,
    metalness: 0.06,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({
    color: '#5a6066',
    roughness: 0.88,
    metalness: 0.05,
  });
  const girderMat = new THREE.MeshStandardMaterial({
    color: '#46525e',
    roughness: 0.56,
    metalness: 0.42,
  });
  const embankmentMat = new THREE.MeshStandardMaterial({
    color: '#3f5a38',
    roughness: 0.94,
    metalness: 0.02,
  });
  const lineWhiteMat = new THREE.MeshStandardMaterial({
    color: '#eceff2',
    roughness: 0.55,
    metalness: 0.04,
  });
  const lineYellowMat = new THREE.MeshStandardMaterial({
    color: '#f0bf26',
    roughness: 0.52,
    metalness: 0.04,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#88929b', metalness: 0.72, roughness: 0.42 });
  const whitePegMat = new THREE.MeshStandardMaterial({ color: '#e4e8eb', roughness: 0.45, metalness: 0.08 });
  const medianPoleMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: new THREE.Color('#783f04'), emissiveIntensity: 0.25, roughness: 0.36 });
  const medianBootMat = new THREE.MeshStandardMaterial({ color: '#1b1e23', roughness: 0.85 });
  const medianBandMat = new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: new THREE.Color('#eab308'), emissiveIntensity: 0.72, roughness: 0.22 });
  const redReflMat = new THREE.MeshStandardMaterial({ color: '#d92828', emissive: new THREE.Color('#7a1010'), emissiveIntensity: 0.85, roughness: 0.25 });
  const blueReflMat = new THREE.MeshStandardMaterial({ color: '#2b7fff', emissive: new THREE.Color('#134696'), emissiveIntensity: 0.9, roughness: 0.22 });
  const guardrailMat = new THREE.MeshStandardMaterial({ color: '#9aa3aa', metalness: 0.78, roughness: 0.34 });
  const woodPostMat = new THREE.MeshStandardMaterial({ map: textures.bark.map, roughness: 0.86, color: '#6e5e4e' });
  const pineFoliageMat = new THREE.MeshStandardMaterial({ color: '#253b2c', roughness: 0.88 });
  const fernFoliageMat = new THREE.MeshStandardMaterial({ color: '#344f2d', roughness: 0.84 });
  const cabbageLeafMat = new THREE.MeshStandardMaterial({ color: '#475e34', roughness: 0.78 });
  const boulderMat = new THREE.MeshStandardMaterial({ color: '#464a4d', roughness: 0.88 });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#1b5d82',
    roughness: 0.14,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const towerMats = [
    new THREE.MeshStandardMaterial({ color: '#435463', metalness: 0.55, roughness: 0.28 }),
    new THREE.MeshStandardMaterial({ color: '#6d7882', metalness: 0.32, roughness: 0.48 }),
    new THREE.MeshStandardMaterial({ color: '#2f3d4a', metalness: 0.62, roughness: 0.22 }),
    new THREE.MeshStandardMaterial({ color: '#8a867c', metalness: 0.18, roughness: 0.62 }),
  ];

  const warmWindowMat = new THREE.MeshStandardMaterial({
    color: '#ffe3aa',
    emissive: new THREE.Color('#ffbe66'),
    emissiveIntensity: 1.65,
    roughness: 0.14,
  });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffefcc',
    emissive: new THREE.Color('#ffbd62'),
    emissiveIntensity: 3.4,
    roughness: 0.12,
  });

  const chevRightMat = makeChevronMat(textures, true);
  const chevLeftMat = makeChevronMat(textures, false);
  const hazardMat = makeHazardStripeMat(textures);
  const roadClosedMat = makeRoadClosedMat(textures);

  // Shared geometries
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.2, 6);
  trunkGeo.translate(0, 2.1, 0);
  const pineCone1 = new THREE.ConeGeometry(2.6, 5.2, 7);
  pineCone1.translate(0, 5.2, 0);
  const pineCone2 = new THREE.ConeGeometry(2.0, 4.4, 7);
  pineCone2.translate(0, 7.6, 0);
  const pineCone3 = new THREE.ConeGeometry(1.3, 3.6, 7);
  pineCone3.translate(0, 9.6, 0);
  const postGeo = new THREE.BoxGeometry(0.12, 1.05, 0.06);
  postGeo.translate(0, 0.525, 0);
  const pegCapGeo = new THREE.BoxGeometry(0.13, 0.14, 0.07);
  pegCapGeo.translate(0, 0.88, 0);
  const medianBootGeo = new THREE.CylinderGeometry(0.12, 0.15, 0.1, 8);
  medianBootGeo.translate(0, 0.05, 0);
  const medianPoleGeo = new THREE.CylinderGeometry(0.062, 0.072, 0.94, 8);
  medianPoleGeo.translate(0, 0.52, 0);
  const medianBandGeo = new THREE.CylinderGeometry(0.066, 0.066, 0.2, 8);
  medianBandGeo.translate(0, 0.82, 0);
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);

  // Subtle distant rolling horizon hills (no Mt Kemp!)
  const horizonGroup = new THREE.Group();
  const hGeo = new THREE.BufferGeometry();
  const hSegs = 80;
  const hVerts: number[] = [];
  const hIdx: number[] = [];
  const rngH = seededRng(2104);
  for (let i = 0; i <= hSegs; i++) {
    const ang = (i / hSegs) * Math.PI * 2;
    const rad = 560;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const peak = 28 + Math.abs(Math.sin(ang * 3.0)) * 34 + Math.abs(Math.cos(ang * 6.0)) * 18 + rngH() * 8;
    hVerts.push(cx, -40, cz, cx * 1.06, peak, cz * 1.06);
  }
  for (let i = 0; i < hSegs; i++) {
    const a = i * 2;
    hIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  hGeo.setAttribute('position', new THREE.Float32BufferAttribute(hVerts, 3));
  hGeo.setIndex(hIdx);
  hGeo.computeVertexNormals();
  const horizonMat = new THREE.MeshStandardMaterial({ color: '#42535e', roughness: 0.96, side: THREE.DoubleSide });
  horizonGroup.add(new THREE.Mesh(hGeo, horizonMat));
  group.add(horizonGroup);

  // Helper: roadside sign & overhead gantry
  function buildRoadsideSign(
    f: ReturnType<typeof getRouteFrame>,
    side: -1 | 1,
    lat: number,
    mat: THREE.Material,
    shape: 'rect' | 'round' | 'diamond' | 'km' = 'rect',
  ): THREE.Group {
    const g = new THREE.Group();
    g.position.set(f.x + f.rx * side * lat, f.y - 0.04, f.z + f.rz * side * lat);
    g.rotation.y = -f.theta;

    const postH = shape === 'km' ? 1.35 : 3.2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(shape === 'km' ? 0.035 : 0.06, shape === 'km' ? 0.035 : 0.06, postH, 8), metalMat);
    post.position.y = postH * 0.5;
    post.castShadow = shape !== 'km';
    g.add(post);

    let panelGeo: THREE.BufferGeometry;
    let panelY = 2.85;
    if (shape === 'round') {
      panelGeo = new THREE.CircleGeometry(0.62, 24);
      panelY = 2.65;
    } else if (shape === 'diamond') {
      panelGeo = new THREE.PlaneGeometry(1.5, 1.5);
      panelY = 2.85;
    } else if (shape === 'km') {
      panelGeo = new THREE.PlaneGeometry(0.46, 0.6);
      panelY = 1.1;
    } else {
      panelGeo = new THREE.PlaneGeometry(3.4, 1.38);
      panelY = 2.85;
    }

    const panel = new THREE.Mesh(panelGeo, mat);
    panel.position.set(0, panelY, 0.05);
    g.add(panel);
    const back = new THREE.Mesh(panelGeo, metalMat);
    back.position.set(0, panelY, 0.02);
    back.rotation.y = Math.PI;
    g.add(back);
    return g;
  }

  function buildGantry(
    parent: THREE.Group,
    f: ReturnType<typeof getRouteFrame>,
    line1: string,
    line2: string,
    key: string,
    bg = '#125433',
  ) {
    const g = new THREE.Group();
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = -f.theta;

    const span = (getRoadHalfWidth(f.s, 'sh1') + 2.8) * 2;
    const h = 6.2;
    for (const sx of [-span / 2, span / 2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, h, 0.36), metalMat);
      leg.position.set(sx, h / 2, 0);
      leg.castShadow = true;
      g.add(leg);
    }
    const truss = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.42, 0.42), metalMat);
    truss.position.set(0, h, 0);
    g.add(truss);

    const boardW = Math.min(10.8, span * 0.62);
    const boardH = 2.2;
    const boardMat = makeRectSignMat(textures, key, line1, line2, bg, '#f5f8f6', '#eef3f0', boardW / boardH);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), boardMat);
    front.position.set(0, h - 0.15, 0.25);
    g.add(front);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), metalMat);
    back.position.set(0, h - 0.15, -0.25);
    back.rotation.y = Math.PI;
    g.add(back);

    parent.add(g);
  }

  function addStreetLamp(parent: THREE.Group, x: number, y: number, z: number, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 6.2, 8), metalMat);
    pole.position.y = 3.1;
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.09), metalMat);
    arm.position.set(0.7, 6.05, 0);
    g.add(arm);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.18), lampBulbMat);
    bulb.position.set(1.32, 5.92, 0);
    g.add(bulb);

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glowSprite,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sprite.position.set(1.32, 5.82, 0);
    sprite.scale.set(4.8, 4.8, 1);
    g.add(sprite);
    lampSprites.push(sprite);
    parent.add(g);
  }

  function addTrafficLight(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    isCrossPhase = false,
    armDir: -1 | 1 = 1,
  ) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;

    const redMat = isCrossPhase ? tlCrossRed : tlMainRed;
    const amberMat = isCrossPhase ? tlCrossAmber : tlMainAmber;
    const greenMat = isCrossPhase ? tlCrossGreen : tlMainGreen;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 5.4, 8), metalMat);
    pole.position.y = 2.7;
    pole.castShadow = true;
    g.add(pole);

    const armLen = 3.1;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.13, 0.13), metalMat);
    arm.position.set(armDir * (armLen * 0.5), 5.25, 0);
    g.add(arm);

    // Overhead primary 3-aspect NZ traffic signal head facing approaching traffic (+Z local)
    const addHead = (hx: number, hy: number, hz: number, scale = 1) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.42 * scale, 1.12 * scale, 0.34 * scale), signalBoxMat);
      box.position.set(hx, hy, hz);
      g.add(box);

      const lensGeo = new THREE.CircleGeometry(0.13 * scale, 14);
      const rLens = new THREE.Mesh(lensGeo, redMat);
      rLens.position.set(hx, hy + 0.32 * scale, hz + 0.18 * scale);
      const aLens = new THREE.Mesh(lensGeo, amberMat);
      aLens.position.set(hx, hy, hz + 0.18 * scale);
      const gLens = new THREE.Mesh(lensGeo, greenMat);
      gLens.position.set(hx, hy - 0.32 * scale, hz + 0.18 * scale);
      g.add(rLens, aLens, gLens);
    };

    addHead(armDir * (armLen - 0.55), 5.15, 0.08, 1.0);
    // Secondary post-mounted signal at driver eye level
    addHead(0, 2.85, 0.16, 0.82);

    parent.add(g);
  }

  function buildCurvedJunctionPad(
    parent: THREE.Group,
    cx: number,
    yTop: number,
    cz: number,
    hx: number,
    hz: number,
    r: number,
    mat: THREE.Material,
    thickness = 0.08,
  ) {
    const shape = new THREE.Shape();
    const arcSegs = 8;
    const addArcPoints = (centerX: number, centerY: number, startAng: number, endAng: number, moveFirst = false) => {
      for (let i = 0; i <= arcSegs; i++) {
        const a = startAng + (endAng - startAng) * (i / arcSegs);
        const px = centerX + Math.cos(a) * r;
        const py = centerY + Math.sin(a) * r;
        if (moveFirst && i === 0) shape.moveTo(px, py);
        else shape.lineTo(px, py);
      }
    };
    addArcPoints(hx + r, hz + r, Math.PI, 1.5 * Math.PI, true);
    addArcPoints(hx + r, -(hz + r), 0.5 * Math.PI, Math.PI);
    addArcPoints(-(hx + r), -(hz + r), 0, 0.5 * Math.PI);
    addArcPoints(-(hx + r), hz + r, -0.5 * Math.PI, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 8 });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, yTop - thickness, cz);
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  function buildCurvedCornerKerbs(
    parent: THREE.Group,
    cx: number,
    yBase: number,
    cz: number,
    hx: number,
    hz: number,
    r: number,
    kerbW: number,
    mat: THREE.Material,
    height = 0.2,
  ) {
    const arcSegs = 8;
    const corners: [number, number, number, number][] = [
      [hx + r, hz + r, Math.PI, 1.5 * Math.PI],
      [hx + r, -(hz + r), 0.5 * Math.PI, Math.PI],
      [-(hx + r), -(hz + r), 0, 0.5 * Math.PI],
      [-(hx + r), hz + r, -0.5 * Math.PI, 0],
    ];
    for (const [kcx, kcz, a0, a1] of corners) {
      const shape = new THREE.Shape();
      for (let i = 0; i <= arcSegs; i++) {
        const a = a0 + (a1 - a0) * (i / arcSegs);
        const px = kcx + Math.cos(a) * r;
        const py = kcz + Math.sin(a) * r;
        if (i === 0) shape.moveTo(px, py);
        else shape.lineTo(px, py);
      }
      for (let i = arcSegs; i >= 0; i--) {
        const a = a0 + (a1 - a0) * (i / arcSegs);
        shape.lineTo(kcx + Math.cos(a) * (r + kerbW), kcz + Math.sin(a) * (r + kerbW));
      }
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, yBase, cz);
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }

  function addZebraStripes(parent: THREE.Group, zPos: number, xMin: number, xMax: number, yPos: number, barLen = 2.0) {
    for (let bx = xMin; bx <= xMax; bx += 1.15) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.025, barLen), lineWhiteMat);
      bar.position.set(bx, yPos, zPos);
      parent.add(bar);
    }
  }

  function addTownSignalGate(parent: THREE.Group, sPos: number, route: 'sh1' | 'sh29', withCrossStreet = false, halfLen = 54) {
    const f = getRouteFrame(route, sPos);
    const hw = getRoadHalfWidth(sPos, route);
    const gate = new THREE.Group();
    gate.position.set(f.x, f.y, f.z);
    gate.rotation.y = -f.theta;

    const cornerR = 4.8;
    const crossHalfW = 4.1;
    if (withCrossStreet) {
      const pts: { x: number; y: number; z: number }[] = [
        { x: -halfLen, y: 0.015, z: 0 },
        { x: 0, y: 0.015, z: 0 },
        { x: halfLen, y: 0.015, z: 0 },
      ];
      buildRoadRibbon(gate, pts, crossHalfW, plainAsphaltMat, 14, true, true);

      const wingStart = hw + cornerR;
      const wingLen = Math.max(2, halfLen - wingStart);
      for (const side of [-1, 1] as const) {
        for (const sz of [-1, 1] as const) {
          const kerb = new THREE.Mesh(new THREE.BoxGeometry(wingLen, 0.2, 1.1), concreteMat);
          kerb.position.set(side * (wingStart + wingLen * 0.5), 0.1, sz * (crossHalfW + 0.55));
          kerb.receiveShadow = true;
          gate.add(kerb);
        }
      }

      buildCurvedJunctionPad(gate, 0, 0.044, 0, hw, crossHalfW, cornerR, intersectionPadMat, 0.065);
      buildCurvedCornerKerbs(gate, 0, 0, 0, hw, crossHalfW, cornerR, 1.1, concreteMat, 0.2);

      // Pedestrian zebra crosswalks along north & south throats of the intersection
      for (const sz of [-1, 1] as const) {
        addZebraStripes(gate, sz * 9.5, -(hw - 0.6), -1.15, 0.048, 2.0);
        addZebraStripes(gate, sz * 9.5, 1.15, hw - 0.6, 0.048, 2.0);
      }
    }

    // Left-hand-drive NZ stop bars cleanly behind crosswalks & curved corners
    const stopBarZ = withCrossStreet ? 11.2 : 1.5;
    const fwdW = hw > 6 ? hw * 0.86 : hw * 0.92;
    const fwdX = hw > 6 ? -hw * 0.48 : -hw * 0.46;
    const stopBarFwd = new THREE.Mesh(new THREE.BoxGeometry(fwdW, 0.025, 0.44), lineWhiteMat);
    stopBarFwd.position.set(fwdX, 0.046, stopBarZ);
    gate.add(stopBarFwd);
    if (withCrossStreet) {
      const backW = hw > 6 ? hw * 0.86 : hw * 0.42;
      const backX = hw > 6 ? hw * 0.48 : hw * 0.65;
      const stopBarBack = new THREE.Mesh(new THREE.BoxGeometry(backW, 0.025, 0.44), lineWhiteMat);
      stopBarBack.position.set(backX, 0.046, -stopBarZ);
      gate.add(stopBarBack);
    }

    const poleX = withCrossStreet ? hw + 0.95 : hw + 1.25;
    const poleZ = withCrossStreet ? crossHalfW + 1.45 : 0;
    addTrafficLight(gate, -poleX, 0, -poleZ, 0, false, 1);
    addTrafficLight(gate, poleX, 0, poleZ, Math.PI, false, 1);
    if (withCrossStreet) {
      addTrafficLight(gate, poleX, 0, -poleZ, Math.PI / 2, true, 1);
      addTrafficLight(gate, -poleX, 0, poleZ, -Math.PI / 2, true, 1);
    }

    parent.add(gate);
  }

  function addTownSideStreet(parent: THREE.Group, sPos: number, route: 'sh1' | 'sh29', hasTrafficLight: boolean, halfLen = 54) {
    if (hasTrafficLight) {
      addTownSignalGate(parent, sPos, route, true, halfLen);
      return;
    }
    const f = getRouteFrame(route, sPos);
    const hw = getRoadHalfWidth(sPos, route);
    const g = new THREE.Group();
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = -f.theta;

    const cornerR = 4.6;
    const crossHalfW = 4.1;
    const pts: { x: number; y: number; z: number }[] = [
      { x: -halfLen, y: 0.015, z: 0 },
      { x: 0, y: 0.015, z: 0 },
      { x: halfLen, y: 0.015, z: 0 },
    ];
    buildRoadRibbon(g, pts, crossHalfW, plainAsphaltMat, 14, true, true);

    const wingStart = hw + cornerR;
    const wingLen = Math.max(2, halfLen - wingStart);
    for (const side of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const kerb = new THREE.Mesh(new THREE.BoxGeometry(wingLen, 0.2, 1.1), concreteMat);
        kerb.position.set(side * (wingStart + wingLen * 0.5), 0.1, sz * (crossHalfW + 0.55));
        kerb.receiveShadow = true;
        g.add(kerb);
      }
      // Yield line at side-street mouth outside curved corner
      const yieldBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 3.8), lineWhiteMat);
      yieldBar.position.set(side * (wingStart + 0.4), 0.044, side === -1 ? 2.0 : -2.0);
      g.add(yieldBar);
    }

    buildCurvedJunctionPad(g, 0, 0.044, 0, hw, crossHalfW, cornerR, intersectionPadMat, 0.065);
    buildCurvedCornerKerbs(g, 0, 0, 0, hw, crossHalfW, cornerR, 1.1, concreteMat, 0.2);

    parent.add(g);
  }

  function addPedestrianCrossing(parent: THREE.Group, sPos: number, route: 'sh1' | 'sh29') {
    const f = getRouteFrame(route, sPos);
    const hw = getRoadHalfWidth(sPos, route);
    const g = new THREE.Group();
    g.position.set(f.x, f.y, f.z);
    g.rotation.y = -f.theta;

    // White zebra crossing bars across forward and oncoming carriageways
    addZebraStripes(g, 0, -(hw - 0.65), -1.25, 0.046, 2.5);
    addZebraStripes(g, 0, 1.25, hw - 0.65, 0.046, 2.5);

    // Raised concrete central pedestrian refuge island inside the median
    const refuge = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 3.1), concreteMat);
    refuge.position.set(0, 0.07, 0);
    refuge.receiveShadow = true;
    g.add(refuge);

    // NZ Belisha beacon poles with glowing amber globes on left footpath, median refuge, and right footpath
    for (const bx of [-(hw + 1.05), 0, hw + 1.05]) {
      const h = bx === 0 ? 2.8 : 3.1;
      for (let seg = 0; seg < 6; seg++) {
        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.06, h / 6, 8),
          seg % 2 === 0 ? belishaDarkMat : whitePegMat,
        );
        stripe.position.set(bx, (seg + 0.5) * (h / 6), 0);
        g.add(stripe);
      }
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), belishaGlobeMat);
      globe.position.set(bx, h + 0.22, 0);
      g.add(globe);
    }

    parent.add(g);
  }

  function addBuilding(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rotY: number,
    matIdx: number,
    withWindows = true,
  ) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMats[matIdx % towerMats.length]);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    if (withWindows) {
      const winH = h > 16 ? 1.8 : 1.1;
      const rows = Math.max(1, Math.min(6, Math.floor((h - 2) / (winH + 2.2))));
      for (let r = 0; r < rows; r++) {
        const wy = 3.2 + r * ((h - 4.2) / Math.max(1, rows));
        const band = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, winH * 0.72), warmWindowMat);
        band.position.set(0, wy, d / 2 + 0.04);
        g.add(band);
      }
    }
    parent.add(g);
  }

  function buildRoadRibbon(
    parent: THREE.Group,
    pts: { x: number; y: number; z: number }[],
    halfW: number,
    mat: THREE.Material,
    uvLen = 12,
    withCenterDashed = true,
    withEdgeLines = true,
  ) {
    const n = pts.length;
    if (n < 2) return;
    const pos = new Float32Array(n * 2 * 3);
    const uvs = new Float32Array(n * 2 * 2);
    const idx: number[] = [];
    let accDist = 0;

    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      if (i > 0) accDist += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);

      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      const rx = -tz;
      const rz = tx;

      const vi = i * 6;
      pos[vi] = p.x - rx * halfW;
      pos[vi + 1] = p.y;
      pos[vi + 2] = p.z - rz * halfW;
      pos[vi + 3] = p.x + rx * halfW;
      pos[vi + 4] = p.y;
      pos[vi + 5] = p.z + rz * halfW;

      const ti = i * 4;
      uvs[ti] = 0;
      uvs[ti + 1] = accDist / uvLen;
      uvs[ti + 2] = 1;
      uvs[ti + 3] = accDist / uvLen;

      if (i < n - 1) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    parent.add(mesh);

    if (withCenterDashed || withEdgeLines) {
      let d = 0;
      for (let i = 0; i < n - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        if (segLen < 0.05) continue;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        const pitch = -Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
        const tx = (b.x - a.x) / (Math.hypot(b.x - a.x, b.z - a.z) || 1);
        const tz = (b.z - a.z) / (Math.hypot(b.x - a.x, b.z - a.z) || 1);
        const rx = -tz;
        const rz = tx;
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5 + 0.018;
        const mz = (a.z + b.z) * 0.5;

        if (withEdgeLines) {
          for (const s of [-1, 1]) {
            const edge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, segLen + 0.04), lineWhiteMat);
            edge.position.set(mx + rx * s * (halfW - 0.25), my, mz + rz * s * (halfW - 0.25));
            edge.rotation.order = 'YXZ';
            edge.rotation.set(pitch, yaw, 0);
            parent.add(edge);
          }
        }
        if (withCenterDashed && Math.floor(d / 6.5) % 2 === 0) {
          const dashLen = Math.min(3.2, segLen);
          const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, dashLen), lineYellowMat);
          dash.position.set(mx, my + 0.002, mz);
          dash.rotation.order = 'YXZ';
          dash.rotation.set(pitch, yaw, 0);
          parent.add(dash);
        }
        d += segLen;
      }
    }
  }

  function buildEmbankmentFill(
    parent: THREE.Group,
    pts: { x: number; y: number; z: number }[],
    topHalfW: number,
    mat: THREE.Material,
    slopeRatio = 1.55,
    baseY = -0.35,
  ) {
    const n = pts.length;
    if (n < 2) return;
    // Cross-section per station: bottom-left, top-left, top-right, bottom-right
    const pos = new Float32Array(n * 4 * 3);
    const idx: number[] = [];

    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      const rx = -tz;
      const rz = tx;

      const h = Math.max(0, p.y - baseY);
      const botHalfW = topHalfW + h * slopeRatio;
      const topY = p.y - 0.04;
      const vi = i * 12;
      // BL
      pos[vi] = p.x - rx * botHalfW;
      pos[vi + 1] = baseY;
      pos[vi + 2] = p.z - rz * botHalfW;
      // TL
      pos[vi + 3] = p.x - rx * topHalfW;
      pos[vi + 4] = topY;
      pos[vi + 5] = p.z - rz * topHalfW;
      // TR
      pos[vi + 6] = p.x + rx * topHalfW;
      pos[vi + 7] = topY;
      pos[vi + 8] = p.z + rz * topHalfW;
      // BR
      pos[vi + 9] = p.x + rx * botHalfW;
      pos[vi + 10] = baseY;
      pos[vi + 11] = p.z + rz * botHalfW;

      if (i < n - 1) {
        const a = i * 4;
        const b = (i + 1) * 4;
        // Left slope
        idx.push(a, a + 1, b, a + 1, b + 1, b);
        // Top cap
        idx.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
        // Right slope
        idx.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    parent.add(mesh);
  }

  function buildDiamondInterchange(
    parent: THREE.Group,
    sPos: number,
    title: string,
    subtitle: string,
    westName: string,
    eastName: string,
    opts: { urban: boolean; farRampLen?: number; nearRampLen?: number; seed: number },
  ) {
    const f = getRouteFrame('sh1', sPos);
    const ic = new THREE.Group();
    ic.position.set(f.x, f.y, f.z);
    ic.rotation.y = -f.theta;
    const rngIc = seededRng(opts.seed);

    const halfW = getRoadHalfWidth(sPos, 'sh1');
    const deckY = 7.4;
    const deckHalfZ = 6.2; // 12.4 m total deck width (9.4 m roadway + footpaths/railings)
    const roadHalfZ = 4.6;
    const bridgeHalfX = halfW + 17.5;
    const rampJoinX = bridgeHalfX + 26.0;
    const plateauEndX = rampJoinX + 10.0;
    const slopeEndX = plateauEndX + 68.0;
    const sideStreetEndX = slopeEndX + 135.0;
    const crossStreetBranchX = slopeEndX + 54.0;
    const nearRampZ = opts.nearRampLen ?? 145;
    const farRampZ = opts.farRampLen ?? 145;

    const crossY = (absX: number): number => {
      if (absX <= plateauEndX) return deckY;
      if (absX >= slopeEndX) return 0.04;
      const t = (absX - plateauEndX) / (slopeEndX - plateauEndX);
      const ease = t * t * (3 - 2 * t);
      return deckY + (0.04 - deckY) * ease;
    };

    // 1. Overbridge steel girder superstructure + slim twin-column piers (open sightlines underneath!)
    const bridgeLen = bridgeHalfX * 2;
    const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 0.52, deckHalfZ * 2), concreteMat);
    deckSlab.position.set(0, deckY - 0.26, 0);
    deckSlab.castShadow = true;
    deckSlab.receiveShadow = true;
    ic.add(deckSlab);

    for (const gz of [-4.9, 0, 4.9]) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen - 0.4, 0.72, 0.46), girderMat);
      girder.position.set(0, deckY - 0.88, gz);
      girder.castShadow = true;
      ic.add(girder);
    }

    // Pedestrian footpaths/kerbs & open metal bridge railings along both bridge edges
    for (const sz of [-1, 1] as const) {
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 0.26, 1.55), concreteMat);
      kerb.position.set(0, deckY + 0.13, sz * (deckHalfZ - 0.78));
      kerb.receiveShadow = true;
      ic.add(kerb);

      const topRail = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 0.12, 0.12), metalMat);
      topRail.position.set(0, deckY + 1.18, sz * (deckHalfZ - 0.14));
      ic.add(topRail);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 0.08, 0.08), metalMat);
      midRail.position.set(0, deckY + 0.72, sz * (deckHalfZ - 0.14));
      ic.add(midRail);

      for (let rx = -bridgeHalfX + 2; rx <= bridgeHalfX - 2; rx += 4.5) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 0.1), metalMat);
        post.position.set(rx, deckY + 0.68, sz * (deckHalfZ - 0.14));
        ic.add(post);
      }
    }

    // Slim cylindrical twin-column piers with tapered crosshead beam outside main carriageway
    const pierX = halfW + 2.1;
    for (const sx of [-1, 1] as const) {
      const px = sx * pierX;
      for (const pz of [-3.9, 3.9]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, deckY - 1.1, 12), concreteMat);
        col.position.set(px, (deckY - 1.1) * 0.5, pz);
        col.castShadow = true;
        col.receiveShadow = true;
        ic.add(col);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.85, deckHalfZ * 2 - 1.0), darkConcreteMat);
      cap.position.set(px, deckY - 1.4, 0);
      cap.castShadow = true;
      ic.add(cap);

      // Concrete abutment retaining wall transitioning bridge into earthen embankment
      const abut = new THREE.Mesh(new THREE.BoxGeometry(1.8, deckY + 0.2, deckHalfZ * 2 + 1.4), darkConcreteMat);
      abut.position.set(sx * (bridgeHalfX + 0.6), deckY * 0.5 - 0.1, 0);
      abut.castShadow = true;
      abut.receiveShadow = true;
      ic.add(abut);
    }

    // Overbridge streetlamps
    for (const lx of [-bridgeHalfX + 6, 0, bridgeHalfX - 6]) {
      addStreetLamp(ic, lx, deckY, -deckHalfZ + 0.55, Math.PI / 2);
      addStreetLamp(ic, lx, deckY, deckHalfZ - 0.55, -Math.PI / 2);
    }

    // 2. Continuous cross-road asphalt deck across the overbridge + sloped embankments + flat side streets
    const crossPts: { x: number; y: number; z: number }[] = [];
    for (let x = -sideStreetEndX; x <= sideStreetEndX; x += 6) {
      crossPts.push({ x, y: crossY(Math.abs(x)) + 0.04, z: 0 });
    }
    buildRoadRibbon(ic, crossPts, roadHalfZ, plainAsphaltMat, 14, true, true);

    // Ramp terminal junction apron + side-street intersection pad + embankment guardrails (never crossing intersections!)
    for (const side of [-1, 1] as const) {
      const embPts: { x: number; y: number; z: number }[] = [];
      for (let ax = bridgeHalfX; ax <= slopeEndX + 8; ax += 6) {
        embPts.push({ x: side * ax, y: crossY(ax), z: 0 });
      }
      buildEmbankmentFill(ic, embPts, deckHalfZ + 0.4, embankmentMat, 1.55, -0.35);

      const branchXs =
        sPos === HAMILTON_INTERCHANGE_S
          ? [slopeEndX + 34, slopeEndX + 82]
          : [crossStreetBranchX];

      const branchR = 4.8;
      // Side-street concrete footpaths/kerbs split cleanly around every curved branching street corner
      for (const sz of [-1, 1] as const) {
        let cursor = slopeEndX;
        for (const bx of branchXs) {
          const segLen = bx - (4.1 + branchR) - cursor;
          if (segLen > 0.5) {
            const kerb = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.2, 1.35), concreteMat);
            kerb.position.set(side * (cursor + segLen * 0.5), 0.1, sz * (roadHalfZ + 0.72));
            kerb.receiveShadow = true;
            ic.add(kerb);
          }
          cursor = bx + 4.1 + branchR;
        }
        const tailLen = sideStreetEndX - cursor;
        if (tailLen > 0.5) {
          const kerbTail = new THREE.Mesh(new THREE.BoxGeometry(tailLen, 0.2, 1.35), concreteMat);
          kerbTail.position.set(side * (cursor + tailLen * 0.5), 0.1, sz * (roadHalfZ + 0.72));
          kerbTail.receiveShadow = true;
          ic.add(kerbTail);
        }
      }

      // Guardrails along descending embankment ONLY — split cleanly outside the curved ramp junction apron
      const railSpans: [number, number][] = [
        [bridgeHalfX + 0.5, rampJoinX - 9.4],
        [rampJoinX + 9.4, slopeEndX - 3],
      ];
      for (const [spanStart, spanEnd] of railSpans) {
        for (const sz of [-1, 1] as const) {
          for (let ax = spanStart; ax < spanEnd; ax += 10) {
            const xEnd = Math.min(spanEnd, ax + 10);
            const x0 = side * ax;
            const x1 = side * xEnd;
            const y0 = crossY(ax) + 0.78;
            const y1 = crossY(xEnd) + 0.78;
            const segLen = Math.hypot(x1 - x0, y1 - y0);
            if (segLen < 0.4) continue;
            const pitch = -Math.atan2(y1 - y0, x1 - x0);
            const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.26, 0.08), guardrailMat);
            rail.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, sz * (roadHalfZ + 0.6));
            rail.rotation.z = pitch;
            ic.add(rail);
          }
        }
      }

      // Street lamps descending embankments and continuing down the side streets (clear of apron & cross-streets)
      for (let ax = bridgeHalfX + 18; ax <= sideStreetEndX - 10; ax += 28) {
        if (Math.abs(ax - rampJoinX) < 11.5 || branchXs.some((bx) => Math.abs(ax - bx) < 9.5)) continue;
        const ly = crossY(ax);
        addStreetLamp(ic, side * ax, ly, -(roadHalfZ + 1.15), Math.PI / 2);
        addStreetLamp(ic, side * ax, ly, roadHalfZ + 1.15, -Math.PI / 2);
      }

      // Sloped earthen fill supporting the flared curved ramp terminal apron so zero corners hover in air
      buildEmbankmentFill(
        ic,
        [
          { x: side * (rampJoinX - 10.5), y: deckY - 0.02, z: 0 },
          { x: side * rampJoinX, y: deckY - 0.02, z: 0 },
          { x: side * (rampJoinX + 10.5), y: deckY - 0.02, z: 0 },
        ],
        roadHalfZ + 5.6,
        embankmentMat,
        1.55,
        -0.35,
      );

      // Smooth curved ramp-terminal junction apron & curved concrete corner kerbs
      buildCurvedJunctionPad(ic, side * rampJoinX, deckY + 0.045, 0, 3.8, roadHalfZ, 5.2, intersectionPadMat, 0.14);
      buildCurvedCornerKerbs(ic, side * rampJoinX, deckY - 0.02, 0, 3.8, roadHalfZ, 5.2, 0.9, concreteMat, 0.22);

      // Traffic lights controlling town access at top of ramps
      addTrafficLight(ic, side * (rampJoinX - 9.4), deckY, roadHalfZ + 2.2, 0, true, side);
      addTrafficLight(ic, side * (rampJoinX + 9.4), deckY, -(roadHalfZ + 2.2), Math.PI, true, side);

      // Side-street fingerboard sign mounted cleanly off the road corner (zero poles in traffic!)
      const signX = side * (rampJoinX + 11.5);
      const signZ = roadHalfZ + 3.0;
      const dirSign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 1.5),
        makeRectSignMat(
          textures,
          `ic-dir-${sPos}-${side}`,
          side === -1 ? `← ${westName}` : `${eastName} →`,
          'TOWN ACCESS · SH 1',
          '#125433',
          '#f5f8f6',
          '#eef3f0',
          4.6 / 1.5,
        ),
      );
      dirSign.position.set(signX, deckY + 4.4, signZ);
      ic.add(dirSign);
      for (const px of [-1.4, 1.4]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 4.4, 8), metalMat);
        pole.position.set(signX + px, deckY + 2.2, signZ);
        ic.add(pole);
      }

      // Perpendicular branching side streets + curved intersection pads + curved corner kerbs + town traffic lights
      branchXs.forEach((bx, bIdx) => {
        const branchPts: { x: number; y: number; z: number }[] = [
          { x: side * bx, y: 0.04, z: -120 },
          { x: side * bx, y: 0.04, z: 0 },
          { x: side * bx, y: 0.04, z: 120 },
        ];
        buildRoadRibbon(ic, branchPts, 4.1, plainAsphaltMat, 14, true, true);

        buildCurvedJunctionPad(ic, side * bx, 0.048, 0, 4.1, roadHalfZ, branchR, intersectionPadMat, 0.07);
        buildCurvedCornerKerbs(ic, side * bx, 0, 0, 4.1, roadHalfZ, branchR, 1.1, concreteMat, 0.2);

        // Clean concrete kerbs along perpendicular street outside the curved intersection corners
        const kStart = roadHalfZ + branchR;
        const kLen = 120 - kStart;
        for (const bs of [-1, 1] as const) {
          const kNorth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, kLen), concreteMat);
          kNorth.position.set(side * bx + bs * 4.75, 0.1, -(kStart + kLen * 0.5));
          const kSouth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, kLen), concreteMat);
          kSouth.position.set(side * bx + bs * 4.75, 0.1, kStart + kLen * 0.5);
          ic.add(kNorth, kSouth);
        }

        if (bIdx === 0) {
          addTrafficLight(ic, side * bx - 5.4, 0, -(roadHalfZ + 1.5), -Math.PI / 2, false, 1);
          addTrafficLight(ic, side * bx + 5.4, 0, roadHalfZ + 1.5, Math.PI / 2, false, 1);
        }
      });

      // Buildings, shops & houses flanking both the main side street and branching side streets
      for (let ax = slopeEndX + 16; ax <= sideStreetEndX - 14; ax += 24) {
        if (branchXs.some((bx) => Math.abs(ax - bx) < 14)) continue;
        for (const sz of [-1, 1] as const) {
          const w = opts.urban ? 13 + rngIc() * 5 : 11 + rngIc() * 7;
          const d = opts.urban ? 11 + rngIc() * 4 : 9 + rngIc() * 5;
          const h = opts.urban ? 8 + rngIc() * 14 : 4.5 + rngIc() * 5.5;
          addBuilding(
            ic,
            side * ax,
            0.0,
            sz * (roadHalfZ + 12.5 + rngIc() * 3.5),
            w,
            h,
            d,
            sz === 1 ? Math.PI : 0,
            Math.floor(rngIc() * 4),
          );
        }
      }
      // Extra buildings along the perpendicular cross side streets
      for (const bx of branchXs) {
        for (const bz of [-88, -56, -28, 28, 56, 88]) {
          for (const bs of [-1, 1] as const) {
            const w = 10 + rngIc() * 4;
            const d = 10 + rngIc() * 4;
            const h = opts.urban ? 7 + rngIc() * 12 : 4.5 + rngIc() * 4.5;
            addBuilding(
              ic,
              side * bx + bs * 14.2,
              0.0,
              bz,
              w,
              h,
              d,
              bs === -1 ? Math.PI / 2 : -Math.PI / 2,
              Math.floor(rngIc() * 4),
            );
          }
        }
      }
    }

    // 3. Four full sloping Diamond On/Off Ramps connecting SH 1 directly up to the cross-road terminals
    const rampHalfW = 3.1;
    for (const side of [-1, 1] as const) {
      for (const dir of [-1, 1] as const) {
        const rStartZ = dir === 1 ? nearRampZ : farRampZ;
        const rPts: { x: number; y: number; z: number }[] = [];
        const stepsR = 24;
        for (let i = 0; i <= stepsR; i++) {
          const t = i / stepsR;
          const ease = t * t * (3 - 2 * t);
          const x = side * (halfW + 0.35 + (rampJoinX - (halfW + 0.35)) * ease);
          const z = dir * (rStartZ * (1 - t) + (roadHalfZ + 1.2) * t);
          const y = 0.03 + (deckY - 0.03) * ease;
          rPts.push({ x, y, z });
        }
        buildEmbankmentFill(ic, rPts.slice(3), rampHalfW + 0.35, embankmentMat, 1.35, -0.35);
        buildRoadRibbon(ic, rPts, rampHalfW, plainAsphaltMat, 12, false, true);

        // Outer guardrail along each ramp — stopped cleanly clear of SH1 mouth and top junction apron!
        for (let i = 2; i < stepsR - 3; i += 2) {
          const a = rPts[i];
          const b = rPts[Math.min(stepsR - 3, i + 2)];
          const horizLen = Math.hypot(b.x - a.x, b.z - a.z);
          if (horizLen < 0.3) continue;
          const segLen = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
          const yaw = Math.atan2(b.x - a.x, b.z - a.z);
          const pitch = -Math.atan2(b.y - a.y, horizLen);
          // Outward perpendicular normal away from SH1 centerline
          const tx = (b.x - a.x) / horizLen;
          const tz = (b.z - a.z) / horizLen;
          let outX = -tz;
          let outZ = tx;
          if (outX * side < 0) {
            outX = -outX;
            outZ = -outZ;
          }
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, segLen), guardrailMat);
          rail.position.set(
            (a.x + b.x) * 0.5 + outX * (rampHalfW + 0.38),
            (a.y + b.y) * 0.5 + 0.68,
            (a.z + b.z) * 0.5 + outZ * (rampHalfW + 0.38),
          );
          rail.rotation.order = 'YXZ';
          rail.rotation.set(pitch, yaw, 0);
          ic.add(rail);
        }
      }

      // Gore chevron stripes right where the approaching off-ramp diverges from SH 1 (+Z side)
      for (let g = 0; g < 5; g++) {
        const gz = nearRampZ - 12 - g * 3.8;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.35 + g * 0.34, 0.025, 1.15), lineWhiteMat);
        bar.position.set(side * (halfW + 0.9 + g * 0.28), 0.035, gz);
        bar.rotation.y = side * 0.45;
        ic.add(bar);
      }
    }

    // Left-hand-drive NZ Exit sign placed cleanly inside the open gore island well clear of both SH1 and the off-ramp
    const goreSignX = -(halfW + 5.2);
    const goreSignZ = nearRampZ - 64;
    const exitBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 1.7),
      makeRectSignMat(textures, `exit-nose-${sPos}`, `↙ EXIT`, westName, '#125433', '#f5f8f6', '#eef3f0', 4.2 / 1.7),
    );
    exitBoard.position.set(goreSignX, 3.1, goreSignZ);
    ic.add(exitBoard);
    for (const px of [-1.2, 1.2]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.1, 8), metalMat);
      p.position.set(goreSignX + px, 1.55, goreSignZ);
      ic.add(p);
    }

    parent.add(ic);

    // Overhead green motorway gantry well ahead of the off-ramp diverge
    const gf = getRouteFrame('sh1', sPos - Math.min(185, nearRampZ + 40));
    buildGantry(parent, gf, title, subtitle, `gantry-${sPos}`);
  }

  // ==================== STATIC LANDMARK GROUPS ====================
  const landmarksGroup = new THREE.Group();

  // 1. Auckland City Centre (s = 0..700m, 4-lane Bus+Car arterial, 30 km/h, 15 side streets, 5 zebra crossings, pedestrians)
  interface PedActor {
    root: THREE.Group;
    leftLeg: THREE.Mesh;
    rightLeg: THREE.Mesh;
    leftArm: THREE.Mesh;
    rightArm: THREE.Mesh;
    mode: 'sidewalk' | 'signal' | 'zebra';
    s: number;
    side: -1 | 1;
    speed: number;
    phaseOffset: number;
    crossingIdx: number;
  }
  const pedActors: PedActor[] = [];
  const pedGroup = new THREE.Group();

  {
    const rngA = seededRng(1001);
    for (let s = 34; s <= AUCKLAND_END - 22; s += 21) {
      if (isNearTownSideStreet('sh1', s, 12.5)) continue;
      const f = getRouteFrame('sh1', s);
      for (const side of [-1, 1] as const) {
        if (side === -1 && isNearBusStation('sh1', s, 12)) continue;
        const w = 11 + rngA() * 5;
        const d = 11 + rngA() * 5;
        const h = 16 + rngA() * 38;
        const x = f.x + side * (AUCKLAND_HALF_WIDTH + 14.0 + rngA() * 5);
        addBuilding(landmarksGroup, x, BASE_ELEVATION - 0.1, f.z, w, h, d, side === -1 ? Math.PI / 2 : -Math.PI / 2, Math.floor(rngA() * 4));
        if (Math.round(s) % 42 === 34 && !isNearAucklandCrossing(s, 7)) {
          addStreetLamp(landmarksGroup, side * (AUCKLAND_HALF_WIDTH + 1.55), BASE_ELEVATION, f.z, side === -1 ? 0 : Math.PI);
        }
      }
    }

    const aklStreets = TOWN_SIDE_STREETS.filter((st) => st.route === 'sh1' && st.town === 'Auckland');
    for (const st of aklStreets) {
      addTownSideStreet(landmarksGroup, st.s, 'sh1', st.hasTrafficLight, st.halfLen);
    }

    // Continuous concrete footpaths along both sides of Auckland City Centre, split cleanly around curved intersections
    let walkCursor = 6;
    for (const st of aklStreets) {
      const segEnd = st.s - 8.9;
      if (segEnd - walkCursor > 2) {
        const len = segEnd - walkCursor;
        const zMid = -(walkCursor + len * 0.5);
        for (const side of [-1, 1] as const) {
          const walk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, len), concreteMat);
          walk.position.set(side * (AUCKLAND_HALF_WIDTH + 1.45), BASE_ELEVATION + 0.08, zMid);
          walk.receiveShadow = true;
          landmarksGroup.add(walk);
        }
      }
      walkCursor = st.s + 8.9;
    }
    if (AUCKLAND_END - walkCursor > 2) {
      const len = AUCKLAND_END - walkCursor;
      const zMid = -(walkCursor + len * 0.5);
      for (const side of [-1, 1] as const) {
        const walk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, len), concreteMat);
        walk.position.set(side * (AUCKLAND_HALF_WIDTH + 1.45), BASE_ELEVATION + 0.08, zMid);
        walk.receiveShadow = true;
        landmarksGroup.add(walk);
      }
    }

    // 5 mid-block Auckland Belisha zebra crossings
    for (const cs of AUCKLAND_ZEBRA_CROSSINGS) {
      addPedestrianCrossing(landmarksGroup, cs, 'sh1');
    }

    // Build animated 3D city pedestrians (18 sidewalk walkers + 10 crossing walkers)
    const coatColors = ['#1f3a52', '#7a2e2e', '#2d4a3a', '#4b4453', '#b88428', '#334155', '#6b4226', '#2e5866'];
    const pantsColor = new THREE.MeshStandardMaterial({ color: '#1f242b', roughness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#e2b999', roughness: 0.75 });
    const legGeo = new THREE.BoxGeometry(0.16, 0.76, 0.18);
    legGeo.translate(0, -0.38, 0);
    const armGeo = new THREE.BoxGeometry(0.13, 0.62, 0.14);
    armGeo.translate(0, -0.28, 0);
    const torsoGeo = new THREE.BoxGeometry(0.42, 0.68, 0.24);
    const headGeo = new THREE.SphereGeometry(0.16, 10, 8);

    const createPedMesh = (colorIdx: number): PedActor['root'] & { parts?: never } => {
      const g = new THREE.Group();
      const coatMat = new THREE.MeshStandardMaterial({ color: coatColors[colorIdx % coatColors.length], roughness: 0.8 });
      const lLeg = new THREE.Mesh(legGeo, pantsColor);
      lLeg.position.set(-0.1, 0.76, 0);
      lLeg.name = 'lLeg';
      const rLeg = new THREE.Mesh(legGeo, pantsColor);
      rLeg.position.set(0.1, 0.76, 0);
      rLeg.name = 'rLeg';
      const torso = new THREE.Mesh(torsoGeo, coatMat);
      torso.position.set(0, 1.1, 0);
      torso.castShadow = true;
      const lArm = new THREE.Mesh(armGeo, coatMat);
      lArm.position.set(-0.29, 1.38, 0);
      lArm.name = 'lArm';
      const rArm = new THREE.Mesh(armGeo, coatMat);
      rArm.position.set(0.29, 1.38, 0);
      rArm.name = 'rArm';
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.set(0, 1.62, 0);
      g.add(lLeg, rLeg, torso, lArm, rArm, head);
      return g;
    };

    const spawnPed = (mode: PedActor['mode'], s: number, side: -1 | 1, speed: number, crossingIdx: number, colorIdx: number) => {
      const root = createPedMesh(colorIdx);
      const leftLeg = root.getObjectByName('lLeg') as THREE.Mesh;
      const rightLeg = root.getObjectByName('rLeg') as THREE.Mesh;
      const leftArm = root.getObjectByName('lArm') as THREE.Mesh;
      const rightArm = root.getObjectByName('rArm') as THREE.Mesh;
      pedGroup.add(root);
      pedActors.push({ root, leftLeg, rightLeg, leftArm, rightArm, mode, s, side, speed, phaseOffset: colorIdx * 1.3, crossingIdx });
    };

    for (let p = 0; p < 18; p++) {
      spawnPed('sidewalk', 24 + p * 36, p % 2 === 0 ? -1 : 1, (p % 3 === 0 ? -1 : 1) * (1.15 + (p % 4) * 0.14), -1, p);
    }
    AUCKLAND_ZEBRA_CROSSINGS.forEach((cs, idx) => {
      spawnPed('zebra', cs, idx % 2 === 0 ? -1 : 1, 1.4, idx, 20 + idx);
    });
    const signalStreets = aklStreets.filter((st) => st.hasTrafficLight);
    signalStreets.forEach((st, idx) => {
      spawnPed('signal', st.s + 9.5, idx % 2 === 0 ? -1 : 1, 1.5, idx, 30 + idx);
    });
    landmarksGroup.add(pedGroup);

    // Iconic Auckland Sky Tower silhouette west of SH1 start (clear of side streets)
    const stG = new THREE.Group();
    stG.position.set(-88, BASE_ELEVATION, -165);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5.2, 118, 12), concreteMat);
    shaft.position.y = 59;
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 9.5, 11, 16), towerMats[0]);
    pod.position.y = 98;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 10.2, 2.6, 16), warmWindowMat);
    ring.position.y = 98;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 1.4, 54, 8), metalMat);
    spire.position.y = 130;
    stG.add(shaft, pod, ring, spire);
    landmarksGroup.add(stG);

    buildGantry(landmarksGroup, getRouteFrame('sh1', 36), 'AUCKLAND CITY CENTRE', '30 km/h · BUS LANES ACTIVE', 'akl-start');
    buildGantry(landmarksGroup, getRouteFrame('sh1', 680), 'WAIKATO EXPRESSWAY', '110 km/h · HAMILTON 3.0 km', 'waikato-start');
  }

  // 2. Waikato Expressway Diamond Interchange (s = 1250m) -> Pōkeno Rd / Rangiriri Side Streets
  buildDiamondInterchange(
    landmarksGroup,
    WAIKATO_INTERCHANGE_S,
    'PŌKENO / RANGIRIRI EXIT',
    'SH 1 SOUTH · HAMILTON 2.5 km',
    'PŌKENO RD',
    'RANGIRIRI',
    { urban: false, seed: 5101 },
  );

  // 3. Hamilton City (s = 3700..4140m) + 10 Side Streets (6 on SH1 + 4 on Te Rapa/Greenwood St) + Interchange
  {
    const rngHam = seededRng(2002);
    for (let s = HAMILTON_START + 8; s <= HAMILTON_END + 6; s += 18) {
      if (Math.abs(s - HAMILTON_INTERCHANGE_S) < 155) continue;
      if (isNearTownSideStreet('sh1', s, 11.5)) continue;
      const f = getRouteFrame('sh1', s);
      for (const side of [-1, 1] as const) {
        if (side === -1 && isNearBusStation('sh1', s, 12)) continue;
        const w = 10 + rngHam() * 5;
        const d = 10 + rngHam() * 5;
        const h = 9 + rngHam() * 19;
        const x = f.x + side * (ROAD_HALF_WIDTH + 14.5 + rngHam() * 5);
        addBuilding(landmarksGroup, x, BASE_ELEVATION - 0.1, f.z, w, h, d, side === -1 ? Math.PI / 2 : -Math.PI / 2, Math.floor(rngHam() * 4));
      }
      if (!isNearBusStation('sh1', s, 10)) {
        addStreetLamp(landmarksGroup, -(ROAD_HALF_WIDTH + 1.8), BASE_ELEVATION, f.z, 0);
      }
      addStreetLamp(landmarksGroup, ROAD_HALF_WIDTH + 1.8, BASE_ELEVATION, f.z, Math.PI);
    }
    for (const st of TOWN_SIDE_STREETS) {
      if (st.route === 'sh1' && st.town === 'Hamilton') {
        addTownSideStreet(landmarksGroup, st.s, 'sh1', st.hasTrafficLight, st.halfLen);
      }
    }
    buildGantry(landmarksGroup, getRouteFrame('sh1', 3595), 'EXPRESSWAY ENDS', 'HAMILTON CITY · 60 km/h', 'expy-ends', '#c87f12');
    buildGantry(landmarksGroup, getRouteFrame('sh1', HAMILTON_START - 16), 'HAMILTON', 'EXPY ENDS · 60 km/h', 'ham-welcome');
    buildDiamondInterchange(
      landmarksGroup,
      HAMILTON_INTERCHANGE_S,
      'TE RAPA / GREENWOOD ST EXIT',
      'SH 1 SOUTH · ROUNDABOUT 250 m',
      'TE RAPA RD',
      'GREENWOOD ST',
      { urban: true, nearRampLen: 140, farRampLen: 118, seed: 6202 },
    );
  }

  // 4. Roundabout Approach Signage + Full 3D Drivable Roundabout (s = 4200m, x=0, z=-4200)
  {
    buildGantry(
      landmarksGroup,
      getRouteFrame('sh1', ROUNDABOUT_S - 98),
      'ROUNDABOUT AHEAD',
      'REDUCE SPEED · 50 km/h',
      'rb-ahead',
      '#c87f12',
    );
    buildGantry(
      landmarksGroup,
      getRouteFrame('sh1', ROUNDABOUT_S - 38),
      '↑ SH 1 TAUPŌ 3.5 km',
      '→ SH 29 TAURANGA 3.0 km',
      'rb-dir',
      '#125433',
    );

    const rb = new THREE.Group();
    rb.position.set(ROUNDABOUT_CENTER_X, BASE_ELEVATION, ROUNDABOUT_CENTER_Z);

    // Outer circular paved apron (planar-reflective wet road)
    const apronGeo = new THREE.CircleGeometry(ROUNDABOUT_OUTER_RADIUS, 48);
    apronGeo.rotateX(-Math.PI / 2);
    const apron = new THREE.Mesh(apronGeo, plainAsphaltMat);
    apron.position.y = 0.012;
    apron.receiveShadow = true;
    rb.add(apron);
    reflectionHiddenObjects.push(apron);

    // Raised circular central island + concrete kerb ring
    const kerbGeo = new THREE.CylinderGeometry(ROUNDABOUT_ISLAND_RADIUS + 0.4, ROUNDABOUT_ISLAND_RADIUS + 0.55, 0.28, 36);
    const kerb = new THREE.Mesh(kerbGeo, concreteMat);
    kerb.position.y = 0.14;
    kerb.receiveShadow = true;
    rb.add(kerb);

    const turfGeo = new THREE.CylinderGeometry(ROUNDABOUT_ISLAND_RADIUS - 0.1, ROUNDABOUT_ISLAND_RADIUS, 0.34, 36);
    const turf = new THREE.Mesh(turfGeo, fernFoliageMat);
    turf.position.y = 0.16;
    turf.receiveShadow = true;
    rb.add(turf);

    // Native NZ shrub cluster + central tall light pole
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 0), i % 2 === 0 ? pineFoliageMat : cabbageLeafMat);
      shrub.position.set(Math.cos(ang) * 4.2, 1.1, Math.sin(ang) * 4.2);
      shrub.scale.set(1.2, 0.9, 1.2);
      shrub.castShadow = true;
      rb.add(shrub);
    }
    const centerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 11, 8), metalMat);
    centerPole.position.y = 5.5;
    rb.add(centerPole);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), lampBulbMat);
    beacon.position.y = 11.1;
    rb.add(beacon);

    // Directional chevron signs facing traffic around the island
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const ch = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), chevLeftMat);
      ch.position.set(Math.cos(ang) * (ROUNDABOUT_ISLAND_RADIUS - 0.2), 1.45, Math.sin(ang) * (ROUNDABOUT_ISLAND_RADIUS - 0.2));
      ch.rotation.y = -ang + Math.PI / 2;
      rb.add(ch);
    }

    // Grounded SH29 exit sign pointing East (+X) on the NE roundabout verge
    const exitSignG = new THREE.Group();
    exitSignG.position.set(ROUNDABOUT_OUTER_RADIUS + 2.2, 0, -9.2);
    exitSignG.rotation.y = -Math.PI / 3;
    const exitFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.2),
      makeRectSignMat(textures, 'rb-sh29-exit', 'SH 29 →', 'TAURANGA 3.0 km', '#125433', '#f5f8f6', '#eef3f0', 3.2 / 1.2),
    );
    exitFace.position.set(0, 2.55, 0.035);
    exitFace.castShadow = true;
    exitSignG.add(exitFace);
    const exitBack = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), metalMat);
    exitBack.position.set(0, 2.55, -0.02);
    exitBack.rotation.y = Math.PI;
    exitSignG.add(exitBack);
    for (const px of [-1.05, 1.05]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 3.2, 8), metalMat);
      post.position.set(px, 1.25, 0);
      post.castShadow = true;
      exitSignG.add(post);
    }
    rb.add(exitSignG);

    landmarksGroup.add(rb);
  }

  // 5. Taupō Township & 5 Side Streets (s = 7520..7700m) + Hard ROAD CLOSED Barricade + Lake Taupō
  {
    const rngT = seededRng(3003);
    for (let s = TAUPO_START - 12; s <= TAUPO_CLOSED_S - 22; s += 18) {
      if (isNearTownSideStreet('sh1', s, 11.5)) continue;
      const f = getRouteFrame('sh1', s);
      for (const side of [-1, 1] as const) {
        if (side === -1 && isNearBusStation('sh1', s, 12)) continue;
        const w = 9 + rngT() * 4;
        const h = 5 + rngT() * 9;
        const d = 9 + rngT() * 4;
        addBuilding(landmarksGroup, f.x + f.rx * side * (ROAD_HALF_WIDTH + 13), f.y, f.z + f.rz * side * (ROAD_HALF_WIDTH + 13), w, h, d, -f.theta + (side === -1 ? Math.PI / 2 : -Math.PI / 2), Math.floor(rngT() * 4));
      }
      if (!isNearBusStation('sh1', s, 10)) {
        addStreetLamp(landmarksGroup, f.x - f.rx * (ROAD_HALF_WIDTH + 1.8), f.y, f.z - f.rz * (ROAD_HALF_WIDTH + 1.8), -f.theta);
      }
      addStreetLamp(landmarksGroup, f.x + f.rx * (ROAD_HALF_WIDTH + 1.8), f.y, f.z + f.rz * (ROAD_HALF_WIDTH + 1.8), -f.theta + Math.PI);
    }
    for (const st of TOWN_SIDE_STREETS) {
      if (st.route === 'sh1' && st.town === 'Taupō') {
        addTownSideStreet(landmarksGroup, st.s, 'sh1', st.hasTrafficLight, st.halfLen);
      }
    }

    // Lake Taupō water plane shimmering straight past the ROAD CLOSED barrier
    const fc = getRouteFrame('sh1', TAUPO_CLOSED_S);
    const lake = new THREE.Mesh(new THREE.PlaneGeometry(520, 420).rotateX(-Math.PI / 2), waterMat);
    lake.position.set(fc.x + fc.tx * 225, fc.y - 0.8, fc.z + fc.tz * 225);
    landmarksGroup.add(lake);

    const addRoadClosedBarricade = (fc: { x: number; y: number; z: number; theta: number }) => {
      const barG = new THREE.Group();
      barG.position.set(fc.x, fc.y, fc.z);
      barG.rotation.y = -fc.theta;
      for (let bx = -4.6; bx <= 4.6; bx += 2.3) {
        const jersey = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.05, 0.72), concreteMat);
        jersey.position.set(bx, 0.52, 0);
        jersey.castShadow = true;
        barG.add(jersey);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.42, 0.76), hazardMat);
        stripe.position.set(bx, 1.15, 0);
        barG.add(stripe);
      }
      const closedBoard = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.05), roadClosedMat);
      closedBoard.position.set(0, 2.95, 0.1);
      barG.add(closedBoard);
      const closedBack = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.05), metalMat);
      closedBack.position.set(0, 2.95, 0.02);
      closedBack.rotation.y = Math.PI;
      barG.add(closedBack);
      for (const px of [-2.4, 2.4]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 8), metalMat);
        p.position.set(px, 1.8, 0);
        barG.add(p);
      }
      landmarksGroup.add(barG);
    };

    // Physical ROAD CLOSED barrier spanning all 3 lanes at s = TAUPO_CLOSED_S
    addRoadClosedBarricade(fc);
    buildGantry(landmarksGroup, getRouteFrame('sh1', TAUPO_START - 22), 'TAUPŌ', 'SH 1 ENDS AHEAD · ROAD CLOSED', 'taupo-welcome', '#1b4768');

    // 6. Tauranga — Tauriko & City (SH29, s = 2200..3000m) + 8 Side Streets + Harbour + Town Signals
    {
      const rngTg = seededRng(4004);
      for (let s = TAURIKO_START + 10; s <= SH29_LENGTH - 32; s += 24) {
        if (isNearTownSideStreet('sh29', s, 12.5)) continue;
        const f = getRouteFrame('sh29', s);
        const isCity = s >= TAURANGA_CITY_START;
        for (const side of [-1, 1] as const) {
          if (side === -1 && isNearBusStation('sh29', s, 12)) continue;
          const w = isCity ? 12 + rngTg() * 6 : 14 + rngTg() * 7;
          const d = isCity ? 11 + rngTg() * 5 : 11 + rngTg() * 5;
          const h = isCity ? 14 + rngTg() * 30 : 6 + rngTg() * 7;
          addBuilding(
            landmarksGroup,
            f.x + f.rx * side * (ROAD_HALF_WIDTH + 14.5 + rngTg() * 5),
            f.y,
            f.z + f.rz * side * (ROAD_HALF_WIDTH + 14.5 + rngTg() * 5),
            w,
            h,
            d,
            -f.theta + (side === -1 ? Math.PI / 2 : -Math.PI / 2),
            isCity ? Math.floor(rngTg() * 4) : 1 + (Math.floor(rngTg() * 2) * 2),
          );
        }
        if (Math.round(s) % 48 === 10) {
          if (!isNearBusStation('sh29', s, 10)) {
            addStreetLamp(landmarksGroup, f.x - f.rx * (ROAD_HALF_WIDTH + 1.8), f.y, f.z - f.rz * (ROAD_HALF_WIDTH + 1.8), -f.theta);
          }
          addStreetLamp(landmarksGroup, f.x + f.rx * (ROAD_HALF_WIDTH + 1.8), f.y, f.z + f.rz * (ROAD_HALF_WIDTH + 1.8), -f.theta + Math.PI);
        }
      }
      for (const st of TOWN_SIDE_STREETS) {
        if (st.route === 'sh29') {
          addTownSideStreet(landmarksGroup, st.s, 'sh29', st.hasTrafficLight, st.halfLen);
        }
      }

      addTownSignalGate(landmarksGroup, TAURIKO_START - 12, 'sh29', false);
      buildGantry(landmarksGroup, getRouteFrame('sh29', TAURIKO_START), 'TAURANGA · TAURIKO', 'DRIVABLE DISTRICT', 'tauriko-welcome');
      buildGantry(landmarksGroup, getRouteFrame('sh29', TAURANGA_CITY_START), 'TAURANGA CITY CENTRE', 'BAY OF PLENTY', 'tauranga-city-welcome', '#1b4768');
      buildGantry(landmarksGroup, getRouteFrame('sh29', TAURANGA_FINISH_S), 'TAURANGA WATERFRONT', 'SH 29 ENDS AHEAD · ROAD CLOSED', 'tauranga-finish', '#1b4768');

      // Physical ROAD CLOSED barrier closing the road at the end of Tauranga Harbour
      addRoadClosedBarricade(getRouteFrame('sh29', TAURANGA_CLOSED_S));

      const fh = getRouteFrame('sh29', SH29_LENGTH);
      const harbour = new THREE.Mesh(new THREE.PlaneGeometry(520, 420).rotateX(-Math.PI / 2), waterMat);
      harbour.position.set(fh.x + fh.tx * 220, fh.y - 0.8, fh.z + fh.tz * 220);
      landmarksGroup.add(harbour);
    }
  }

  // ==================== BUS STATIONS & TRANSIT BAYS (10 REGIONAL STOPS) ====================
  const busCanopyMat = new THREE.MeshStandardMaterial({ color: '#1b4768', roughness: 0.35, metalness: 0.35 });
  const busGlassMat = new THREE.MeshStandardMaterial({ color: '#9fc5de', roughness: 0.15, metalness: 0.25, transparent: true, opacity: 0.45 });
  const busBayBoxMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.72 });
  const busBeaconMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.5, roughness: 0.2 });

  for (const st of BUS_STATIONS) {
    const pose = getBusStationWorldPose(st);
    const stGroup = new THREE.Group();
    stGroup.position.set(pose.x, pose.y, pose.z);
    stGroup.rotation.y = -pose.theta;

    // Raised concrete bus platform
    const platform = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.22, 14.5), concreteMat);
    platform.position.set(-0.6, 0.11, 0);
    platform.receiveShadow = true;
    stGroup.add(platform);

    // Yellow kerb boarding bay markings painted on road lane beside platform
    for (const bz of [-6.2, 6.2]) {
      const endBar = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.02, 0.26), busBayBoxMat);
      endBar.position.set(2.15, 0.03, bz);
      stGroup.add(endBar);
    }
    const outerBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 12.6), busBayBoxMat);
    outerBar.position.set(0.96, 0.03, 0);
    stGroup.add(outerBar);
    const dashCount = 4;
    for (let d = 0; d < dashCount; d++) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 1.8), busBayBoxMat);
      dash.position.set(3.32, 0.03, -4.5 + d * 3.0);
      stGroup.add(dash);
    }

    // Modern NZ glass & steel transit shelter
    for (const pz of [-3.4, 0, 3.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.65, 8), metalMat);
      post.position.set(-1.35, 1.44, pz);
      post.castShadow = true;
      stGroup.add(post);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 7.6), busCanopyMat);
    roof.position.set(-0.55, 2.78, 0);
    roof.castShadow = true;
    stGroup.add(roof);

    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.25, 6.7), busGlassMat);
    backGlass.position.set(-1.35, 1.45, 0);
    stGroup.add(backGlass);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 4.4), busCanopyMat);
    bench.position.set(-0.88, 0.68, 0);
    stGroup.add(bench);

    // Tall illuminated BUS STOP flag pole facing oncoming buses
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.9, 8), metalMat);
    flagPole.position.set(0.35, 1.95, -5.8);
    flagPole.castShadow = true;
    stGroup.add(flagPole);

    const signMat = makeRectSignMat(
      textures,
      `bus-stop-${st.id}`,
      'BUS STOP',
      st.shortName.toUpperCase(),
      '#1b4768',
      '#f8fafc',
      '#facc15',
      2.2 / 1.05,
    );
    const signBoard = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.05), signMat);
    signBoard.position.set(0.35, 3.35, -5.73);
    signBoard.rotation.y = Math.PI; // Facing approaching southbound traffic (-Z travel)
    stGroup.add(signBoard);
    const signFront = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.05), signMat);
    signFront.position.set(0.35, 3.35, -5.87);
    stGroup.add(signFront);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), busBeaconMat);
    beacon.position.set(0.35, 4.05, -5.8);
    stGroup.add(beacon);

    landmarksGroup.add(stGroup);
  }

  group.add(landmarksGroup);

  // ==================== CHUNKED ROAD STREAMING (SH1 + SH29) ====================
  const loadedChunks = new Map<string, { group: THREE.Group; roadMeshes: THREE.Object3D[] }>();

  const sharedGeos = new Set<THREE.BufferGeometry>([trunkGeo, pineCone1, pineCone2, pineCone3, postGeo, pegCapGeo, medianBootGeo, medianPoleGeo, medianBandGeo, rockGeo]);
  const sharedMats = new Set<THREE.Material>([
    roadDoubleMat,
    roadYellowMedianMat,
    roadPassingLaneMat,
    roadExpyAsphaltMat,
    roadAucklandBusMat,
    plainAsphaltMat,
    gravelMat,
    pastureMat,
    concreteMat,
    darkConcreteMat,
    girderMat,
    embankmentMat,
    lineWhiteMat,
    lineYellowMat,
    metalMat,
    whitePegMat,
    medianPoleMat,
    medianBootMat,
    medianBandMat,
    redReflMat,
    blueReflMat,
    guardrailMat,
    woodPostMat,
    pineFoliageMat,
    fernFoliageMat,
    cabbageLeafMat,
    boulderMat,
    waterMat,
    chevRightMat,
    chevLeftMat,
    hazardMat,
    roadClosedMat,
    warmWindowMat,
    lampBulbMat,
    intersectionPadMat,
    signalBoxMat,
    tlMainRed,
    tlMainAmber,
    tlMainGreen,
    tlCrossRed,
    tlCrossAmber,
    tlCrossGreen,
    belishaDarkMat,
    belishaGlobeMat,
    busCanopyMat,
    busGlassMat,
    busBayBoxMat,
    busBeaconMat,
    ...towerMats,
  ]);

  function buildChunk(route: 'sh1' | 'sh29', chunkIdx: number) {
    const key = `${route}-${chunkIdx}`;
    const maxLen = route === 'sh29' ? SH29_LENGTH : SH1_LENGTH;
    let sStart = chunkIdx * CHUNK_SIZE;
    const sEnd = Math.min(maxLen, (chunkIdx + 1) * CHUNK_SIZE);
    if (route === 'sh29' && sStart < 15) sStart = 15; // Extend cleanly under the circular roundabout apron

    const segStep = 5;
    const steps = Math.max(2, Math.round((sEnd - sStart) / segStep));
    const cGroup = new THREE.Group();
    const roadMeshes: THREE.Object3D[] = [];
    const rng = seededRng((route === 'sh29' ? 77000 : 11000) + chunkIdx * 997 + 13);

    const buildRoadStrip = (uStart: number, uEnd: number, extraHalfW: number, yOff: number, mat: THREE.Material, uvLenScale: number, registerRefl: boolean) => {
      const subSteps = Math.max(1, uEnd - uStart);
      const pos = new Float32Array((subSteps + 1) * 2 * 3);
      const uvs = new Float32Array((subSteps + 1) * 2 * 2);
      const indices: number[] = [];

      for (let i = 0; i <= subSteps; i++) {
        const s = sStart + ((uStart + i) / steps) * (sEnd - sStart);
        const f = getRouteFrame(route, s);
        const baseHalf = getRoadHalfWidth(s, route) + extraHalfW;
        const leftW = baseHalf + getLeftExtraWidth(s, route);
        const lx = f.x - f.rx * leftW;
        const lz = f.z - f.rz * leftW;
        const rx = f.x + f.rx * baseHalf;
        const rz = f.z + f.rz * baseHalf;
        const vi = i * 6;
        pos[vi] = lx;
        pos[vi + 1] = f.y + yOff;
        pos[vi + 2] = lz;
        pos[vi + 3] = rx;
        pos[vi + 4] = f.y + yOff;
        pos[vi + 5] = rz;
        const ti = i * 4;
        const vCoord = s / uvLenScale;
        uvs[ti] = 0;
        uvs[ti + 1] = vCoord;
        uvs[ti + 2] = 1;
        uvs[ti + 3] = vCoord;
        if (i < subSteps) {
          const a = i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      cGroup.add(mesh);
      if (registerRefl) {
        roadMeshes.push(mesh);
        reflectionHiddenObjects.push(mesh);
      }
    };

    const matForSeg = (sMid: number): THREE.Material => {
      if (route === 'sh1' && sMid < AUCKLAND_END) return roadAucklandBusMat;
      if (isWaikatoExpy(sMid, route)) return roadExpyAsphaltMat;
      if (isPassingLane(sMid, route)) return roadPassingLaneMat;
      if (isFlushMedian(sMid, route)) return roadYellowMedianMat;
      return roadDoubleMat;
    };
    let runStart = 0;
    let curMat = matForSeg(sStart + (0.5 / steps) * (sEnd - sStart));
    for (let i = 1; i <= steps; i++) {
      const nextMat = i < steps ? matForSeg(sStart + ((i + 0.5) / steps) * (sEnd - sStart)) : null;
      if (nextMat !== curMat) {
        const uvLen =
          curMat === roadAucklandBusMat
            ? 18
            : curMat === roadExpyAsphaltMat
              ? 20
              : curMat === roadYellowMedianMat
                ? 10
                : curMat === roadPassingLaneMat
                  ? 18
                  : 14;
        buildRoadStrip(runStart, i, 0, 0.0, curMat, uvLen, true);
        if (nextMat) {
          runStart = i;
          curMat = nextMat;
        }
      }
    }
    const gravelStartU =
      route === 'sh29' && sStart < 22
        ? Math.max(0, Math.min(steps - 1, Math.floor(((22 - sStart) / (sEnd - sStart)) * steps)))
        : 0;
    buildRoadStrip(gravelStartU, steps, SHOULDER_WIDTH, -0.028, gravelMat, 8, false);

    // Dense flexible median delineator poles ("lots of poles") running down the 4-lane Waikato Expressway
    if (route === 'sh1' && sEnd > WAIKATO_EXPY_START + 12 && sStart < WAIKATO_EXPY_END - 80) {
      const mStart = Math.max(sStart, WAIKATO_EXPY_START + 12);
      const mEnd = Math.min(sEnd, WAIKATO_EXPY_END - 80);
      const poleTransforms: THREE.Matrix4[] = [];
      const poleDummy = new THREE.Object3D();
      for (let ms = Math.ceil(mStart / 4) * 4; ms < mEnd; ms += 4) {
        const fm = getRouteFrame('sh1', ms);
        poleDummy.position.set(fm.x, fm.y, fm.z);
        poleDummy.rotation.set(0, -fm.theta, 0);
        poleDummy.scale.set(1, 1, 1);
        poleDummy.updateMatrix();
        poleTransforms.push(poleDummy.matrix.clone());
      }
      if (poleTransforms.length > 0) {
        const bootsI = new THREE.InstancedMesh(medianBootGeo, medianBootMat, poleTransforms.length);
        const polesI = new THREE.InstancedMesh(medianPoleGeo, medianPoleMat, poleTransforms.length);
        const bandsI = new THREE.InstancedMesh(medianBandGeo, medianBandMat, poleTransforms.length);
        poleTransforms.forEach((m, idx) => {
          bootsI.setMatrixAt(idx, m);
          polesI.setMatrixAt(idx, m);
          bandsI.setMatrixAt(idx, m);
        });
        polesI.castShadow = true;
        bootsI.computeBoundingSphere();
        polesI.computeBoundingSphere();
        bandsI.computeBoundingSphere();
        cGroup.add(bootsI, polesI, bandsI);
      }
    }

    // Wide NZ terrain skirt (-108m to +108m), shifting smoothly outside the 4-lane Waikato Expressway
    const latOffsets = [-108, -72, -44, -24, -14, -7.8, -5.8, -3.2, 0, 3.2, 5.8, 7.8, 14, 24, 44, 72, 108];
    const cols = latOffsets.length;
    const tPos = new Float32Array((steps + 1) * cols * 3);
    const tUvs = new Float32Array((steps + 1) * cols * 2);
    const tCols = new Float32Array((steps + 1) * cols * 3);
    const tIndices: number[] = [];

    for (let i = 0; i <= steps; i++) {
      const s = sStart + (i / steps) * (sEnd - sStart);
      const f = getRouteFrame(route, s);
      const expyShift = getRoadHalfWidth(s, route) - ROAD_HALF_WIDTH;
      const leftExtra = getLeftExtraWidth(s, route);
      for (let j = 0; j < cols; j++) {
        const baseLat = latOffsets[j];
        let lat = baseLat;
        if (baseLat < -2.0) lat = baseLat - expyShift - leftExtra;
        else if (baseLat > 2.0) lat = baseLat + expyShift;
        const wx = f.x + f.rx * lat;
        const wz = f.z + f.rz * lat;
        let wy = getTerrainHeightAt(wx, wz, s, route);
        // Never poke pasture grass through the roundabout apron or SH29 East corridor
        if (
          Math.hypot(wx - ROUNDABOUT_CENTER_X, wz - ROUNDABOUT_CENTER_Z) < ROUNDABOUT_OUTER_RADIUS + 1.5 ||
          (route === 'sh1' && wx > 10 && wx < 130 && Math.abs(wz - ROUNDABOUT_CENTER_Z) < 16)
        ) {
          wy = Math.min(wy, BASE_ELEVATION - 0.24);
        }

        const idx = i * cols + j;
        tPos[idx * 3] = wx;
        tPos[idx * 3 + 1] = wy;
        tPos[idx * 3 + 2] = wz;
        tUvs[idx * 2] = (lat + 108) / 14;
        tUvs[idx * 2 + 1] = s / 14;

        const n = noise2D(wx * 0.03, wz * 0.03);
        const absL = Math.abs(lat);
        const hillDark = Math.max(0.62, 1.0 - Math.max(0, absL - 26) * 0.0042);
        const mudEdge = absL < ROAD_HALF_WIDTH + expyShift + 3.2 ? 0.85 : 1.0;
        tCols[idx * 3] = (0.76 + n * 0.16) * hillDark * mudEdge;
        tCols[idx * 3 + 1] = (0.86 + n * 0.16) * hillDark;
        tCols[idx * 3 + 2] = (0.72 + n * 0.12) * hillDark;

        if (i < steps && j < cols - 1) {
          const a = idx;
          tIndices.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
        }
      }
    }

    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    tGeo.setAttribute('uv', new THREE.BufferAttribute(tUvs, 2));
    tGeo.setAttribute('color', new THREE.BufferAttribute(tCols, 3));
    tGeo.setIndex(tIndices);
    tGeo.computeVertexNormals();
    const tMesh = new THREE.Mesh(tGeo, pastureMat);
    tMesh.receiveShadow = true;
    cGroup.add(tMesh);

    // Roadside pegs, guardrails, trees & rocks
    const pegTransforms: THREE.Matrix4[] = [];
    const culvertTransforms: THREE.Matrix4[] = [];
    const treeTransforms: { x: number; y: number; z: number; s: number; rot: number; tint: number }[] = [];
    const rockTransforms: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let s = Math.ceil(sStart / 20) * 20; s < sEnd; s += 20) {
      const f = getRouteFrame(route, s);
      const urban = isInsideUrbanZone(route, s);
      const halfW = getRoadHalfWidth(s, route);
      const leftExtra = getLeftExtraWidth(s, route);

      const inInterchangeMouth =
        route === 'sh1' &&
        (Math.abs(s - WAIKATO_INTERCHANGE_S) < 155 || Math.abs(s - HAMILTON_INTERCHANGE_S) < 148);
      if (!urban && !inInterchangeMouth) {
        for (const side of [-1, 1] as const) {
          const offset = side * (halfW + 0.72 + (side === -1 ? leftExtra : 0));
          dummy.position.set(f.x + f.rx * offset, f.y - 0.04, f.z + f.rz * offset);
          dummy.rotation.set(0, -f.theta, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          if (s % 480 === 0) culvertTransforms.push(dummy.matrix.clone());
          else pegTransforms.push(dummy.matrix.clone());
        }
      }

      if (!urban && Math.abs(f.curvature) > 0.0038 && s % 40 === 0) {
        const outerSide: -1 | 1 = f.curvature > 0 ? -1 : 1;
        const sx = f.x + f.rx * outerSide * (halfW + 1.5);
        const sz = f.z + f.rz * outerSide * (halfW + 1.5);
        const signG = new THREE.Group();
        signG.position.set(sx, f.y - 0.02, sz);
        signG.rotation.y = -f.theta;
        const pMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.9, 6), metalMat);
        pMesh.position.y = 0.95;
        signG.add(pMesh);
        const board = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), f.curvature > 0 ? chevRightMat : chevLeftMat);
        board.position.set(0, 1.78, 0.04);
        signG.add(board);
        cGroup.add(signG);
      }

      const countHere = urban ? 1 : 5;
      for (let t = 0; t < countHere; t++) {
        const side = rng() > 0.5 ? 1 : -1;
        const minDist = urban ? 30 : halfW + 6.8 + (side === -1 ? leftExtra : 0);
        const lat = side * (minDist + Math.pow(rng(), 0.72) * 54);
        const sJitter = s + rng() * 20;
        const ft = getRouteFrame(route, sJitter);
        const tx = ft.x + ft.rx * lat;
        const tz = ft.z + ft.rz * lat;
        if (Math.hypot(tx - ROUNDABOUT_CENTER_X, tz - ROUNDABOUT_CENTER_Z) < ROUNDABOUT_OUTER_RADIUS + 9) continue;
        if (route === 'sh1' && tx > 8 && tx < 140 && Math.abs(tz - ROUNDABOUT_CENTER_Z) < 16) continue;
        if (route === 'sh29' && sJitter < 95 && Math.abs(tx - ROUNDABOUT_CENTER_X) < 15 && Math.abs(tz - ROUNDABOUT_CENTER_Z) < 95) continue;
        // Keep trees clear of diamond interchange ramps, embankments, and cross-street side roads
        if (route === 'sh1') {
          const dW = Math.abs(sJitter - WAIKATO_INTERCHANGE_S);
          const dH = Math.abs(sJitter - HAMILTON_INTERCHANGE_S);
          if ((dW < 152 || dH < 146) && Math.abs(lat) < 46) continue;
          if ((dW < 22 || dH < 22) && Math.abs(lat) < 230) continue;
          if ((dW < 130 || dH < 130) && Math.abs(lat) > 130 && Math.abs(lat) < 235) continue;
        }
        if (Math.abs(lat) < 64 && isNearTownSideStreet(route, sJitter, 10.5)) continue;
        if (side === -1 && Math.abs(lat) < 28 && isNearBusStation(route, sJitter, 13)) continue;
        const ty = getTerrainHeightAt(tx, tz, sJitter, route);
        treeTransforms.push({ x: tx, y: ty - 0.15, z: tz, s: 0.7 + rng() * 0.75, rot: rng() * Math.PI * 2, tint: 0.82 + rng() * 0.34 });
      }

      if (!urban && rng() > 0.62) {
        const side = rng() > 0.5 ? 1 : -1;
        const rx = f.x + f.rx * side * (halfW + 4.8 + rng() * 14);
        const rz = f.z + f.rz * side * (halfW + 4.8 + rng() * 14);
        if (Math.hypot(rx - ROUNDABOUT_CENTER_X, rz - ROUNDABOUT_CENTER_Z) < ROUNDABOUT_OUTER_RADIUS + 9) continue;
        if (route === 'sh1' && rx > 8 && rx < 140 && Math.abs(rz - ROUNDABOUT_CENTER_Z) < 14) continue;
        dummy.position.set(rx, getTerrainHeightAt(rx, rz, s, route) + 0.15, rz);
        dummy.rotation.set(rng(), rng() * Math.PI, rng());
        const rs = 0.45 + rng() * 0.8;
        dummy.scale.set(rs * 1.25, rs * 0.72, rs);
        dummy.updateMatrix();
        rockTransforms.push(dummy.matrix.clone());
      }
    }

    if (pegTransforms.length > 0) {
      const pI = new THREE.InstancedMesh(postGeo, whitePegMat, pegTransforms.length);
      const cI = new THREE.InstancedMesh(pegCapGeo, redReflMat, pegTransforms.length);
      pegTransforms.forEach((m, i) => { pI.setMatrixAt(i, m); cI.setMatrixAt(i, m); });
      pI.computeBoundingSphere();
      cI.computeBoundingSphere();
      cGroup.add(pI, cI);
    }
    if (culvertTransforms.length > 0) {
      const pI = new THREE.InstancedMesh(postGeo, whitePegMat, culvertTransforms.length);
      const cI = new THREE.InstancedMesh(pegCapGeo, blueReflMat, culvertTransforms.length);
      culvertTransforms.forEach((m, i) => { pI.setMatrixAt(i, m); cI.setMatrixAt(i, m); });
      pI.computeBoundingSphere();
      cI.computeBoundingSphere();
      cGroup.add(pI, cI);
    }
    if (treeTransforms.length > 0) {
      const n = treeTransforms.length;
      const trunks = new THREE.InstancedMesh(trunkGeo, woodPostMat, n);
      const c1 = new THREE.InstancedMesh(pineCone1, pineFoliageMat, n);
      const c2 = new THREE.InstancedMesh(pineCone2, fernFoliageMat, n);
      const c3 = new THREE.InstancedMesh(pineCone3, cabbageLeafMat, n);
      const col = new THREE.Color();
      treeTransforms.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(t.s, t.s * (0.9 + (t.tint - 0.8) * 0.5), t.s);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        c1.setMatrixAt(i, dummy.matrix);
        c2.setMatrixAt(i, dummy.matrix);
        c3.setMatrixAt(i, dummy.matrix);
        col.setRGB(t.tint * 0.9, t.tint, t.tint * 0.88);
        c1.setColorAt(i, col);
        c2.setColorAt(i, col);
        c3.setColorAt(i, col);
      });
      trunks.computeBoundingSphere();
      c1.computeBoundingSphere();
      c2.computeBoundingSphere();
      c3.computeBoundingSphere();
      cGroup.add(trunks, c1, c2, c3);
    }
    if (rockTransforms.length > 0) {
      const rI = new THREE.InstancedMesh(rockGeo, boulderMat, rockTransforms.length);
      rockTransforms.forEach((m, i) => rI.setMatrixAt(i, m));
      rI.computeBoundingSphere();
      cGroup.add(rI);
    }

    // Highway Gothic NZ roadside signs inside chunk
    const addSignAt = (sPos: number, side: -1 | 1, lat: number, makeMat: () => THREE.Material, shape: 'rect' | 'round' | 'diamond' | 'km' = 'rect') => {
      if (sPos < sStart || sPos >= sEnd) return;
      const f = getRouteFrame(route, sPos);
      cGroup.add(buildRoadsideSign(f, side, getRoadHalfWidth(sPos, route) + lat + (side === -1 ? getLeftExtraWidth(sPos, route) : 0), makeMat(), shape));
    };

    if (route === 'sh1') {
      addSignAt(18, -1, 1.8, () => makeSpeedSignMat(textures, 30), 'round');
      addSignAt(332, -1, 1.8, () => makeSpeedSignMat(textures, 30), 'round');
      addSignAt(695, -1, 1.8, () => makeSpeedSignMat(textures, 110), 'round');
      addSignAt(1100, -1, 2.2, () => makeRectSignMat(textures, 'ham-26', 'HAMILTON 2.6 km', 'WAIKATO EXPY · 4 LANES'));
      addSignAt(3500, -1, 2.2, () => makeRectSignMat(textures, 'ham-02', 'HAMILTON 200 m', 'EXPRESSWAY ENDS 200 m'));
      addSignAt(3638, -1, 2.2, () => makeWarningDiamondMat(textures, 'expy-ends-d', 'EXPY', 'ENDS'), 'diamond');
      addSignAt(3692, -1, 1.8, () => makeSpeedSignMat(textures, 60), 'round');
      addSignAt(3845, -1, 1.8, () => makeSpeedSignMat(textures, 60), 'round');
      addSignAt(4148, -1, 1.8, () => makeSpeedSignMat(textures, 50), 'round');
      addSignAt(4265, -1, 1.8, () => makeSpeedSignMat(textures, 100), 'round');
      addSignAt(4310, -1, 2.2, () => makeRectSignMat(textures, 'taupo-34', 'TAUPŌ 3.4 km', 'SH 1 SOUTH'));
      addSignAt(5800, -1, 2.2, () => makeRectSignMat(textures, 'taupo-19', 'TAUPŌ 1.9 km', 'SH 1 SOUTH'));
      addSignAt(6520, -1, 1.8, () => makeSpeedSignMat(textures, 80), 'round');
      addSignAt(7380, -1, 2.2, () => makeWarningDiamondMat(textures, 'closed-warn', 'ROAD', 'CLOSED'), 'diamond');
      addSignAt(7520, -1, 1.8, () => makeSpeedSignMat(textures, 50), 'round');
      for (let km = 1; km <= 7; km++) {
        addSignAt(km * 1000, -1, 1.2, () => makeKmMarkerMat(textures, String(km)), 'km');
      }
    } else {
      addSignAt(55, -1, 2.2, () => makeRectSignMat(textures, 'sh29-tga-3', 'SH 29 · TAURANGA', '3.0 km · KAIMAI RANGE'));
      addSignAt(95, -1, 1.8, () => makeSpeedSignMat(textures, 80), 'round');
      addSignAt(460, -1, 1.8, () => makeSpeedSignMat(textures, 100), 'round');
      addSignAt(920, -1, 2.2, () => makeBlueSignMat(textures, 'pass-km-ahead', 'PASSING LANE', 'KEEP LEFT'));
      addSignAt(1560, -1, 2.2, () => makeBlueSignMat(textures, 'pass-km-end', 'PASSING LANE', 'ENDS'));
      addSignAt(1860, -1, 1.8, () => makeSpeedSignMat(textures, 80), 'round');
      addSignAt(2130, -1, 2.2, () => makeRectSignMat(textures, 'tauriko-next', 'TAURIKO · CITY', 'TAURANGA'));
      addSignAt(2210, -1, 1.8, () => makeSpeedSignMat(textures, 60), 'round');
      addSignAt(2630, -1, 1.8, () => makeSpeedSignMat(textures, 50), 'round');
      addSignAt(2848, -1, 2.2, () => makeWarningDiamondMat(textures, 'tga-closed-warn', 'ROAD', 'CLOSED'), 'diamond');
      for (let km = 1; km <= 2; km++) {
        addSignAt(km * 1000, -1, 1.2, () => makeKmMarkerMat(textures, `${km}`), 'km');
      }
    }

    // Also add passing lane approach/end reminders for SH1/SH29
    for (const pl of PASSING_LANES) {
      if (pl.route !== route) continue;
      addSignAt(pl.start + 25, -1, 2.2, () => makeBlueSignMat(textures, `${pl.id}-keep`, 'KEEP LEFT', 'UNLESS PASSING'));
      addSignAt(pl.end - 120, -1, 2.2, () => makeWarningDiamondMat(textures, `${pl.id}-m`, 'MERGE', 'LEFT'), 'diamond');
    }

    group.add(cGroup);
    loadedChunks.set(key, { group: cGroup, roadMeshes });
  }

  function disposeChunk(key: string) {
    const entry = loadedChunks.get(key);
    if (!entry) return;
    group.remove(entry.group);
    for (const rm of entry.roadMeshes) {
      const idx = reflectionHiddenObjects.indexOf(rm);
      if (idx !== -1) reflectionHiddenObjects.splice(idx, 1);
    }
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    entry.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.InstancedMesh) {
        if (!sharedGeos.has(obj.geometry) && !disposedGeos.has(obj.geometry)) {
          obj.geometry.dispose();
          disposedGeos.add(obj.geometry);
        }
        const m = obj.material;
        if (!Array.isArray(m) && !sharedMats.has(m) && !disposedMats.has(m)) {
          m.dispose();
          disposedMats.add(m);
        }
      }
    });
    loadedChunks.delete(key);
  }

  const update = (playerS: number, cameraPos: THREE.Vector3, route: ActiveRoute, simTime = 0) => {
    horizonGroup.position.set(cameraPos.x, 0, cameraPos.z);

    // Cycle shared 16-second NZ town traffic signal phases
    const sig = getTrafficLightPhase(simTime);
    tlMainGreen.color.set(sig.main === 'green' ? '#24f078' : '#0b2b18');
    tlMainAmber.color.set(sig.main === 'amber' ? '#ffbb24' : '#332206');
    tlMainRed.color.set(sig.main === 'red' ? '#ff3434' : '#2e0b0b');

    tlCrossGreen.color.set(sig.cross === 'green' ? '#24f078' : '#0b2b18');
    tlCrossAmber.color.set(sig.cross === 'amber' ? '#ffbb24' : '#332206');
    tlCrossRed.color.set(sig.cross === 'red' ? '#ff3434' : '#2e0b0b');

    // Animate Auckland pedestrians along sidewalks and zebra/signal crossings
    const pedsVisible = route === 'sh1' && playerS < AUCKLAND_END + 420;
    pedGroup.visible = pedsVisible;
    if (pedsVisible) {
      const span = AUCKLAND_HALF_WIDTH + 1.45;
      for (let i = 0; i < pedActors.length; i++) {
        const p = pedActors[i];
        let wx = 0;
        let wz = -p.s;
        let walking = false;
        let yaw = 0;

        if (p.mode === 'sidewalk') {
          const walked = ((p.s + simTime * p.speed - 20) % 660 + 660) % 660 + 20;
          wx = p.side * (AUCKLAND_HALF_WIDTH + 1.75 + (i % 2) * 0.45);
          wz = -walked;
          yaw = p.speed >= 0 ? Math.PI : 0;
          walking = true;
        } else if (p.mode === 'zebra') {
          const zs = getZebraPedestrianState(p.crossingIdx, simTime);
          wx = -span + zs.progress * (span * 2);
          wz = -p.s;
          yaw = zs.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
          walking = zs.active;
        } else {
          // Signalised crossing: walk smoothly across when cross phase is green, wait at kerb otherwise
          const sigCycle = ((simTime % 16) + 16) % 16;
          if (sigCycle >= 11.6 && sigCycle <= 14.8) {
            const prog = (sigCycle - 11.6) / 3.2;
            const flip = Math.floor(simTime / 16) % 2 === 1;
            const t = flip ? 1 - prog : prog;
            wx = -span + t * (span * 2);
            yaw = flip ? -Math.PI / 2 : Math.PI / 2;
            walking = true;
          } else {
            const flip = Math.floor(simTime / 16) % 2 === 1;
            wx = flip ? span : -span;
            yaw = flip ? -Math.PI / 2 : Math.PI / 2;
            walking = false;
          }
        }

        p.root.position.set(wx, BASE_ELEVATION + (Math.abs(wx) > AUCKLAND_HALF_WIDTH ? 0.16 : 0.04), wz);
        p.root.rotation.y = yaw;
        const swing = walking ? Math.sin(simTime * 7.2 + p.phaseOffset) * 0.55 : 0;
        p.leftLeg.rotation.x = swing;
        p.rightLeg.rotation.x = -swing;
        p.leftArm.rotation.x = -swing * 0.7;
        p.rightArm.rotation.x = swing * 0.7;
      }
    }

    const needed = new Set<string>();

    // Always stream active SH1 chunks near the player or roundabout
    const sh1Anchor = route === 'sh1' ? playerS : ROUNDABOUT_S;
    const sh1Cur = Math.max(0, Math.min(SH1_CHUNK_COUNT - 1, Math.floor(sh1Anchor / CHUNK_SIZE)));
    if (route === 'sh1' || route === 'roundabout' || playerS < 500) {
      const minC = Math.max(0, sh1Cur - KEEP_BEHIND_CHUNKS);
      const maxC = Math.min(SH1_CHUNK_COUNT - 1, sh1Cur + KEEP_AHEAD_CHUNKS);
      for (let c = minC; c <= maxC; c++) needed.add(`sh1-${c}`);
    }

    // Stream SH29 branch chunks whenever approaching the Roundabout or driving SH29
    const nearRoundabout = Math.abs(playerS - ROUNDABOUT_S) < 420 && route === 'sh1';
    if (route === 'sh29' || route === 'roundabout' || nearRoundabout) {
      const sh29Anchor = route === 'sh29' ? playerS : 0;
      const sh29Cur = Math.max(0, Math.min(SH29_CHUNK_COUNT - 1, Math.floor(sh29Anchor / CHUNK_SIZE)));
      const minC = Math.max(0, sh29Cur - KEEP_BEHIND_CHUNKS);
      const maxC = Math.min(SH29_CHUNK_COUNT - 1, sh29Cur + KEEP_AHEAD_CHUNKS);
      for (let c = minC; c <= maxC; c++) needed.add(`sh29-${c}`);
    }

    needed.forEach((key) => {
      if (!loadedChunks.has(key)) {
        const [r, idxStr] = key.split('-');
        buildChunk(r as 'sh1' | 'sh29', Number(idxStr));
      }
    });

    for (const key of Array.from(loadedChunks.keys())) {
      if (!needed.has(key)) {
        disposeChunk(key);
      }
    }
  };

  const _tmpColA = new THREE.Color();
  const _tmpColB = new THREE.Color();
  const setSnowFrost = (amount: number) => {
    const a = Math.max(0, Math.min(1, amount));
    pastureMat.color.lerpColors(_tmpColA.set('#ffffff'), _tmpColB.set('#e8f2fa'), a);
    pastureMat.emissive.lerpColors(_tmpColA.set('#000000'), _tmpColB.set('#283644'), a * 0.48);
    pastureMat.roughness = THREE.MathUtils.lerp(0.88, 0.72, a);
    gravelMat.color.lerpColors(_tmpColA.set('#ffffff'), _tmpColB.set('#d9e5ee'), a * 0.85);
    cabbageLeafMat.color.lerpColors(_tmpColA.set('#475e34'), _tmpColB.set('#b8cad9'), a * 0.72);
    fernFoliageMat.color.lerpColors(_tmpColA.set('#344f2d'), _tmpColB.set('#96aebf'), a * 0.55);
    pineFoliageMat.color.lerpColors(_tmpColA.set('#253b2c'), _tmpColB.set('#647b8c'), a * 0.42);
    horizonMat.color.lerpColors(_tmpColA.set('#42535e'), _tmpColB.set('#c4d4e2'), a * 0.78);
  };

  const setLampIntensity = (factor: number) => {
    lampBulbMat.emissiveIntensity = 1.6 + factor * 2.2;
    for (const sp of lampSprites) {
      (sp.material as THREE.SpriteMaterial).opacity = Math.min(0.82, 0.22 + factor * 0.42);
    }
    for (const pl of cityLights) {
      pl.intensity = 12 * factor;
    }
  };

  const dispose = () => {
    for (const key of Array.from(loadedChunks.keys())) disposeChunk(key);
    scene.remove(group);
    sharedMats.forEach((m) => m.dispose());
    sharedGeos.forEach((g) => g.dispose());
    hGeo.dispose();
    horizonMat.dispose();
  };

  return {
    group,
    reflectionHiddenObjects,
    lampSprites,
    cityLights,
    update,
    setLampIntensity,
    setSnowFrost,
    dispose,
  };
}
