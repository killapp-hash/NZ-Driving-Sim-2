import type { ActiveRoute, RouteLandmark } from './types';

export const ROAD_HALF_WIDTH = 5.2; // 10.4 m full three-lane NZ highway
export const AUCKLAND_HALF_WIDTH = 8.4; // 16.8 m 4-lane Auckland city arterial (Bus Lane | Car Lane | Median | Car Lane | Bus Lane)
export const EXPY_HALF_WIDTH = 8.4; // 16.8 m four-lane Waikato Expressway + clear central median
export const SHOULDER_WIDTH = 0.95;
export const BASE_ELEVATION = 18.0;

// ==================== SH1 ROUTE CONSTANTS ====================
export const SH1_LENGTH = 7700; // Auckland (0) -> Waikato Expy (700) -> Hamilton (3700) -> Roundabout (4200) -> Taupō ROAD CLOSED (7700)
export const AUCKLAND_END = 700;
export const WAIKATO_EXPY_START = 700;
export const WAIKATO_EXPY_END = 3700;
export const WAIKATO_INTERCHANGE_S = 1250;
export const HAMILTON_START = 3700; // 3.0 km from Waikato Expy start (700 -> 3700)
export const HAMILTON_INTERCHANGE_S = 3950;
export const HAMILTON_END = 4140;
export const ROUNDABOUT_S = 4200; // 0.5 km from Hamilton start (3700 -> 4200)
export const TAUPO_START = 7520;
export const TAUPO_CLOSED_S = 7692; // Hard ROAD CLOSED barrier (3.5 km after Roundabout)

// ==================== ROUNDABOUT CONSTANTS ====================
export const ROUNDABOUT_CENTER_X = 0;
export const ROUNDABOUT_CENTER_Z = -ROUNDABOUT_S; // -4200
export const ROUNDABOUT_OUTER_RADIUS = 23.0;
export const ROUNDABOUT_ISLAND_RADIUS = 9.2;

// ==================== SH29 BRANCH CONSTANTS ====================
export const SH29_LENGTH = 3000; // 3.0 km (~3 min drive at 60 km/h avg) East (+X) from Roundabout to Tauranga
export const TAURIKO_START = 2200;
export const TAURIKO_END = 2620;
export const TAURANGA_CITY_START = 2620;
export const TAURANGA_FINISH_S = 2940;
export const TAURANGA_CLOSED_S = 2992; // Hard ROAD CLOSED barrier at Tauranga Harbour waterfront

export const TOTAL_LENGTH = SH1_LENGTH; // Kept for compatibility; HUD switches cleanly per route

export interface PassingLaneDef {
  id: string;
  route: 'sh1' | 'sh29';
  name: string;
  start: number;
  end: number;
  taper: number;
  extraLeftWidth: number;
}

export const PASSING_LANES: PassingLaneDef[] = [
  { id: 'taupo-pass', route: 'sh1', name: 'Tirau Passing Zone', start: 5400, end: 6150, taper: 85, extraLeftWidth: 0.0 },
  { id: 'kaimai-pass', route: 'sh29', name: 'Kaimai Range Passing Zone', start: 950, end: 1550, taper: 75, extraLeftWidth: 0.0 },
];

export const SH1_FLUSH_MEDIAN_ZONES: [number, number][] = [
  [0, 680],       // Auckland City Centre
  [3700, 4170],   // Hamilton & Interchange (after Waikato Expy ends at s=3700)
  [7460, 7700],   // Taupō town approach
];

export const SH29_FLUSH_MEDIAN_ZONES: [number, number][] = [
  [0, 140],       // Roundabout east exit
  [2160, 3000],   // Tauranga (Tauriko & City)
];

const SAMPLE_STEP = 5;
const SH1_SAMPLE_COUNT = Math.floor(SH1_LENGTH / SAMPLE_STEP) + 1;
const SH29_SAMPLE_COUNT = Math.floor(SH29_LENGTH / SAMPLE_STEP) + 1;

export const SH1_LANDMARKS: RouteLandmark[] = [
  { s: 0, name: 'Auckland City Centre', speedLimit: 30 },
  { s: 700, name: 'Waikato Expy', speedLimit: 110 },
  { s: 1200, name: 'Waikato Expy · Interchange', speedLimit: 110 },
  { s: 1550, name: 'Waikato Expy', speedLimit: 110 },
  { s: 3700, name: 'Hamilton · Expy Ends', speedLimit: 60 },
  { s: 3920, name: 'Hamilton · Interchange', speedLimit: 60 },
  { s: 4100, name: 'Hamilton · Roundabout', speedLimit: 50 },
  { s: 4260, name: 'SH 1 · South to Taupō', speedLimit: 100 },
  { s: 5350, name: 'Karāpiro Hills', speedLimit: 100 },
  { s: 6500, name: 'SH 1 · Taupō Approach', speedLimit: 80 },
  { s: 7500, name: 'Taupō', speedLimit: 50 },
];

export const SH29_LANDMARKS: RouteLandmark[] = [
  { s: 0, name: 'SH 29 · Toward Tauranga', speedLimit: 80 },
  { s: 450, name: 'SH 29 · Kaimai Range', speedLimit: 100 },
  { s: 1850, name: 'SH 29 · Kaimai Descent', speedLimit: 80 },
  { s: 2200, name: 'Tauranga · Tauriko', speedLimit: 60 },
  { s: 2620, name: 'Tauranga · City', speedLimit: 50 },
];

export interface RoadSample {
  s: number;
  x: number;
  y: number;
  z: number;
  theta: number; // heading angle; 0 means facing -Z (tangent = (sin θ, 0, -cos θ))
  tx: number;
  tz: number;
  rx: number; // right-hand vector perpendicular to tangent
  rz: number;
  curvature: number;
  slope: number;
  doubleYellow: boolean;
}

const sh1Samples: RoadSample[] = new Array(SH1_SAMPLE_COUNT);
const sh29Samples: RoadSample[] = new Array(SH29_SAMPLE_COUNT);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// SH1 runs cleanly straight along x = 0, heading -Z through Auckland, Waikato Expy, Hamilton, and the Roundabout (0..4500),
// then curves gently through rolling central North Island countryside toward Taupō (4500..7700).
function sh1Curvature(s: number): number {
  if (s < 4480 || s > 7420) return 0;
  const enter = smoothstep(4480, 4720, s);
  const exit = 1 - smoothstep(7180, 7420, s);
  const k =
    Math.sin((s - 4480) * 0.0044) * 0.0036 +
    Math.sin((s - 4480) * 0.0092 + 1.1) * 0.0022;
  return k * enter * exit;
}

function sh1Elevation(s: number): number {
  // Keep Auckland, Waikato Interchange, Hamilton, Roundabout, and Taupō flat at BASE_ELEVATION
  const ruralWaikato = smoothstep(1450, 1750, s) * (1 - smoothstep(3350, 3600, s));
  const ruralTaupo = smoothstep(4450, 4750, s) * (1 - smoothstep(7150, 7420, s));
  const hillsW = Math.sin(s * 0.0031) * 6.0 + Math.cos(s * 0.0074) * 2.4;
  const hillsT = Math.sin((s - 4400) * 0.0029 + 0.5) * 9.5 + Math.cos((s - 4400) * 0.0068) * 3.8;
  return BASE_ELEVATION + ruralWaikato * hillsW + ruralTaupo * hillsT;
}

// SH29 starts straight East (+X, theta = +PI/2) from the Roundabout exit (x = 0, z = -4200),
// curves gently over the Kaimai Range (240..2050), then straightens for Tauriko & Tauranga City (2180..3000).
function sh29Curvature(s: number): number {
  if (s < 220 || s > 2080) return 0;
  const enter = smoothstep(220, 420, s);
  const exit = 1 - smoothstep(1860, 2080, s);
  const k =
    Math.sin((s - 220) * 0.0052 + 0.4) * 0.0042 +
    Math.cos((s - 220) * 0.0108 - 0.8) * 0.0024;
  return k * enter * exit;
}

function sh29Elevation(s: number): number {
  const kaimaiMask = smoothstep(220, 560, s) * (1 - smoothstep(1780, 2140, s));
  const climb = Math.sin(smoothstep(220, 2140, s) * Math.PI) * 18.0;
  const ripple = Math.sin(s * 0.0065) * 3.2;
  return BASE_ELEVATION + kaimaiMask * (climb + ripple);
}

function integrateRoad(
  target: RoadSample[],
  count: number,
  startX: number,
  startY: number,
  startZ: number,
  startTheta: number,
  curvFn: (s: number) => number,
  elevFn: (s: number) => number,
  doubleYellowFn: (s: number, k: number) => boolean,
) {
  let x = startX;
  let z = startZ;
  let theta = startTheta;

  const ys = new Float64Array(count);
  const xs = new Float64Array(count);
  const zs = new Float64Array(count);
  const thetas = new Float64Array(count);
  const ks = new Float64Array(count);

  for (let i = 0; i < count; i++) {
    const s = i * SAMPLE_STEP;
    const k = curvFn(s);
    if (i > 0) {
      const kPrev = ks[i - 1];
      const kMid = 0.5 * (kPrev + k);
      const thetaMid = theta + kMid * SAMPLE_STEP * 0.5;
      theta += kMid * SAMPLE_STEP;
      x += Math.sin(thetaMid) * SAMPLE_STEP;
      z -= Math.cos(thetaMid) * SAMPLE_STEP;
    }
    xs[i] = x;
    zs[i] = z;
    ys[i] = i === 0 ? startY : elevFn(s);
    thetas[i] = theta;
    ks[i] = k;
  }

  for (let i = 0; i < count; i++) {
    const th = thetas[i];
    const tx = Math.sin(th);
    const tz = -Math.cos(th);
    const rx = Math.cos(th);
    const rz = Math.sin(th);
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(count - 1, i + 1);
    const slope = (ys[i1] - ys[i0]) / Math.max(1, i1 - i0) / SAMPLE_STEP;
    const s = i * SAMPLE_STEP;
    target[i] = {
      s,
      x: xs[i],
      y: ys[i],
      z: zs[i],
      theta: th,
      tx,
      tz,
      rx,
      rz,
      curvature: ks[i],
      slope,
      doubleYellow: doubleYellowFn(s, ks[i]),
    };
  }
}

(function buildAllRoads() {
  integrateRoad(
    sh1Samples,
    SH1_SAMPLE_COUNT,
    0,
    BASE_ELEVATION,
    0,
    0,
    sh1Curvature,
    sh1Elevation,
    (s, k) => Math.abs(k) > 0.004 || (s >= 700 && s <= 3640),
  );

  // SH29 starts right at the Roundabout center (0, -4200) going East (+X, theta = +PI/2)
  // Road ribbon building starts after the roundabout apron (d >= ROUNDABOUT_OUTER_RADIUS - 3)
  integrateRoad(
    sh29Samples,
    SH29_SAMPLE_COUNT,
    ROUNDABOUT_CENTER_X,
    BASE_ELEVATION,
    ROUNDABOUT_CENTER_Z,
    Math.PI / 2,
    sh29Curvature,
    sh29Elevation,
    (s, k) => Math.abs(k) > 0.004 || (s > 180 && s < 2160),
  );
})();

export function clampS(s: number, route: 'sh1' | 'sh29' = 'sh1'): number {
  const maxLen = route === 'sh29' ? SH29_LENGTH : SH1_LENGTH;
  return Math.max(0, Math.min(maxLen, s));
}

function sampleFromArray(
  arr: RoadSample[],
  count: number,
  maxLen: number,
  sRaw: number,
  out?: RoadSample,
): RoadSample {
  const s = Math.max(0, Math.min(maxLen, sRaw));
  const fIdx = s / SAMPLE_STEP;
  const i0 = Math.min(count - 2, Math.floor(fIdx));
  const i1 = i0 + 1;
  const t = fIdx - i0;
  const a = arr[i0];
  const b = arr[i1];

  const theta = a.theta + (b.theta - a.theta) * t;
  const tx = Math.sin(theta);
  const tz = -Math.cos(theta);
  const rx = Math.cos(theta);
  const rz = Math.sin(theta);

  const res: RoadSample = out ?? {
    s: 0, x: 0, y: 0, z: 0, theta: 0, tx: 0, tz: -1, rx: 1, rz: 0, curvature: 0, slope: 0, doubleYellow: false,
  };
  res.s = s;
  res.x = a.x + (b.x - a.x) * t;
  res.y = a.y + (b.y - a.y) * t;
  res.z = a.z + (b.z - a.z) * t;
  res.theta = theta;
  res.tx = tx;
  res.tz = tz;
  res.rx = rx;
  res.rz = rz;
  res.curvature = a.curvature + (b.curvature - a.curvature) * t;
  res.slope = a.slope + (b.slope - a.slope) * t;
  res.doubleYellow = t < 0.5 ? a.doubleYellow : b.doubleYellow;
  return res;
}

export function getRoadFrame(sRaw: number, out?: RoadSample): RoadSample {
  return sampleFromArray(sh1Samples, SH1_SAMPLE_COUNT, SH1_LENGTH, sRaw, out);
}

export function getSh29Frame(sRaw: number, out?: RoadSample): RoadSample {
  return sampleFromArray(sh29Samples, SH29_SAMPLE_COUNT, SH29_LENGTH, sRaw, out);
}

export function getRouteFrame(route: 'sh1' | 'sh29', sRaw: number, out?: RoadSample): RoadSample {
  return route === 'sh29' ? getSh29Frame(sRaw, out) : getRoadFrame(sRaw, out);
}

export function isInsideAuckland(s: number): boolean {
  return s >= 0 && s <= AUCKLAND_END;
}

export function isInsideHamilton(s: number): boolean {
  return s >= HAMILTON_START - 40 && s <= HAMILTON_END;
}

export function isInsideTaupo(s: number): boolean {
  return s >= TAUPO_START && s <= SH1_LENGTH;
}

export function isInsideTauriko(sh29S: number): boolean {
  return sh29S >= TAURIKO_START && sh29S <= TAURIKO_END;
}

export function isInsideTaurangaCity(sh29S: number): boolean {
  return sh29S >= TAURANGA_CITY_START && sh29S <= SH29_LENGTH;
}

export function isWaikatoExpy(s: number, route: 'sh1' | 'sh29' = 'sh1'): boolean {
  return route === 'sh1' && s >= WAIKATO_EXPY_START && s <= WAIKATO_EXPY_END;
}

export function getRoadHalfWidth(s: number, route: 'sh1' | 'sh29' = 'sh1'): number {
  if (route !== 'sh1') return ROAD_HALF_WIDTH;
  if (s <= WAIKATO_EXPY_END - 80) return EXPY_HALF_WIDTH;
  if (s >= WAIKATO_EXPY_END) return ROAD_HALF_WIDTH;
  const exit = 1 - smoothstep(WAIKATO_EXPY_END - 80, WAIKATO_EXPY_END, s);
  return ROAD_HALF_WIDTH + (EXPY_HALF_WIDTH - ROAD_HALF_WIDTH) * exit;
}

export function isInsideUrbanZone(route: 'sh1' | 'sh29', s: number): boolean {
  if (route === 'sh1') {
    return isInsideAuckland(s) || isInsideHamilton(s) || isInsideTaupo(s) || Math.abs(s - ROUNDABOUT_S) < 42;
  }
  return s < 55 || isInsideTauriko(s) || isInsideTaurangaCity(s);
}

export function getLeftExtraWidth(s: number, route: 'sh1' | 'sh29' = 'sh1'): number {
  let maxExtra = 0;
  for (let i = 0; i < PASSING_LANES.length; i++) {
    const pl = PASSING_LANES[i];
    if (pl.route !== route) continue;
    if (s < pl.start - pl.taper || s > pl.end + pl.taper) continue;
    const enter = smoothstep(pl.start - pl.taper, pl.start, s);
    const exit = 1 - smoothstep(pl.end, pl.end + pl.taper, s);
    const extra = pl.extraLeftWidth * enter * exit;
    if (extra > maxExtra) maxExtra = extra;
  }
  return maxExtra;
}

export function isPassingLane(s: number, route: 'sh1' | 'sh29' = 'sh1'): boolean {
  for (let i = 0; i < PASSING_LANES.length; i++) {
    const pl = PASSING_LANES[i];
    if (pl.route === route && s >= pl.start && s <= pl.end) return true;
  }
  return false;
}

export function isFlushMedian(s: number, route: 'sh1' | 'sh29' = 'sh1'): boolean {
  const zones = route === 'sh29' ? SH29_FLUSH_MEDIAN_ZONES : SH1_FLUSH_MEDIAN_ZONES;
  for (let i = 0; i < zones.length; i++) {
    const [a, b] = zones[i];
    if (s >= a && s <= b) return true;
  }
  return false;
}

export interface NearestRoadResult {
  route: ActiveRoute;
  s: number;
  lateral: number; // positive = right (+rx, +rz), negative = left (-rx, -rz)
  distSq: number;
  frame: RoadSample;
}

const _tmpSh1Frame: RoadSample = {
  s: 0, x: 0, y: 0, z: 0, theta: 0, tx: 0, tz: -1, rx: 1, rz: 0, curvature: 0, slope: 0, doubleYellow: false,
};
const _tmpSh29Frame: RoadSample = {
  s: 0, x: 0, y: 0, z: 0, theta: 0, tx: 0, tz: -1, rx: 1, rz: 0, curvature: 0, slope: 0, doubleYellow: false,
};
const _tmpSh1JunctionFrame: RoadSample = {
  s: 0, x: 0, y: 0, z: 0, theta: 0, tx: 0, tz: -1, rx: 1, rz: 0, curvature: 0, slope: 0, doubleYellow: false,
};
const _tmpSh29JunctionFrame: RoadSample = {
  s: 0, x: 0, y: 0, z: 0, theta: 0, tx: 0, tz: -1, rx: 1, rz: 0, curvature: 0, slope: 0, doubleYellow: false,
};
const _tmpRbFrame: RoadSample = {
  s: ROUNDABOUT_S, x: 0, y: BASE_ELEVATION, z: ROUNDABOUT_CENTER_Z, theta: 0, tx: 0, tz: -1, rx: 1, rz: 0, curvature: 0, slope: 0, doubleYellow: false,
};

function findNearestOnArray(
  arr: RoadSample[],
  count: number,
  maxLen: number,
  x: number,
  z: number,
  hintS: number,
  searchRadius: number,
  outFrame: RoadSample,
): { s: number; lateral: number; distSq: number; frame: RoadSample } {
  const centerIdx = Math.max(0, Math.min(count - 1, Math.round(hintS / SAMPLE_STEP)));
  const span = Math.ceil(searchRadius / SAMPLE_STEP);
  const start = Math.max(0, centerIdx - span);
  const end = Math.min(count - 1, centerIdx + span);

  let bestIdx = centerIdx;
  let bestDistSq = Infinity;
  for (let i = start; i <= end; i++) {
    const p = arr[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }

  const best = arr[bestIdx];
  const along = (x - best.x) * best.tx + (z - best.z) * best.tz;
  const refinedS = Math.max(0, Math.min(maxLen, best.s + along));
  const frame = sampleFromArray(arr, count, maxLen, refinedS, outFrame);
  const rx = x - frame.x;
  const rz = z - frame.z;
  const lateral = rx * frame.rx + rz * frame.rz;
  return { s: refinedS, lateral, distSq: rx * rx + rz * rz, frame };
}

/** Finds nearest drivable surface across SH1, the Expressway Ends Roundabout, and SH29. */
export function findNearestRoad(
  x: number,
  z: number,
  hintS: number,
  searchRadius = 260,
  hintRoute: ActiveRoute = 'sh1',
): NearestRoadResult {
  const rbDx = x - ROUNDABOUT_CENTER_X;
  const rbDz = z - ROUNDABOUT_CENTER_Z;
  const rbDist = Math.hypot(rbDx, rbDz);

  // Inside the Expressway Ends roundabout apron (connects SH1 S, SH1 N, and SH29 E)
  if (rbDist <= ROUNDABOUT_OUTER_RADIUS + 0.5) {
    _tmpRbFrame.s = ROUNDABOUT_S;
    _tmpRbFrame.x = ROUNDABOUT_CENTER_X;
    _tmpRbFrame.y = BASE_ELEVATION;
    _tmpRbFrame.z = ROUNDABOUT_CENTER_Z;
    return {
      route: 'roundabout',
      s: ROUNDABOUT_S,
      lateral: rbDist,
      distSq: rbDist * rbDist,
      frame: _tmpRbFrame,
    };
  }

  const sh1Hit = findNearestOnArray(
    sh1Samples,
    SH1_SAMPLE_COUNT,
    SH1_LENGTH,
    x,
    z,
    hintRoute === 'sh1' ? hintS : ROUNDABOUT_S,
    hintRoute === 'sh1' ? searchRadius : 420,
    _tmpSh1Frame,
  );
  const sh29Hit = findNearestOnArray(
    sh29Samples,
    SH29_SAMPLE_COUNT,
    SH29_LENGTH,
    x,
    z,
    hintRoute === 'sh29' ? hintS : 0,
    hintRoute === 'sh29' ? searchRadius : 320,
    _tmpSh29Frame,
  );

  // Prefer SH29 once clearly east of the roundabout mouth
  if (x > 16 && sh29Hit.distSq <= sh1Hit.distSq + 4) {
    return { route: 'sh29', ...sh29Hit };
  }
  if (sh29Hit.distSq < sh1Hit.distSq) {
    return { route: 'sh29', ...sh29Hit };
  }
  return { route: 'sh1', ...sh1Hit };
}

/** Deterministic smooth value noise for natural NZ hills and pasture undulation. */
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number): number {
  return (
    noise2D(x, z) * 0.55 +
    noise2D(x * 2.03 + 11.4, z * 2.01 - 7.3) * 0.28 +
    noise2D(x * 4.11 - 5.1, z * 4.07 + 19.2) * 0.17
  );
}

/**
 * Exact continuous NZ terrain height around SH1, SH29, interchanges, cities, and the roundabout.
 * Depresses cleanly directly beneath every paved road surface so zero Z-fighting ever happens.
 */
export function getTerrainHeightAt(x: number, z: number, hintS: number, route: 'sh1' | 'sh29' = 'sh1'): number {
  const hit =
    route === 'sh29'
      ? findNearestOnArray(sh29Samples, SH29_SAMPLE_COUNT, SH29_LENGTH, x, z, hintS, 240, _tmpSh29Frame)
      : findNearestOnArray(sh1Samples, SH1_SAMPLE_COUNT, SH1_LENGTH, x, z, hintS, 240, _tmpSh1Frame);

  const halfW = getRoadHalfWidth(hit.s, route);
  const leftExtra = getLeftExtraWidth(hit.s, route);
  const latMin = -(halfW + leftExtra + SHOULDER_WIDTH);
  const latMax = halfW + SHOULDER_WIDTH;
  let distOutsideRoad =
    hit.lateral < latMin ? latMin - hit.lateral : hit.lateral > latMax ? hit.lateral - latMax : 0;
  let baseRoadY = hit.frame.y;

  // Junction-aware overlap zone around the Roundabout / SH29 East corridor so neither route's
  // terrain skirt can rise across or bury the intersecting highway
  if (Math.abs(z - ROUNDABOUT_CENTER_Z) < 180 && x > -140 && x < 280) {
    const otherHit =
      route === 'sh1'
        ? findNearestOnArray(
            sh29Samples,
            SH29_SAMPLE_COUNT,
            SH29_LENGTH,
            x,
            z,
            Math.max(0, x - ROUNDABOUT_CENTER_X),
            240,
            _tmpSh29JunctionFrame,
          )
        : findNearestOnArray(
            sh1Samples,
            SH1_SAMPLE_COUNT,
            SH1_LENGTH,
            x,
            z,
            ROUNDABOUT_S,
            240,
            _tmpSh1JunctionFrame,
          );
    const otherRoute = route === 'sh1' ? 'sh29' : 'sh1';
    const oHalf = getRoadHalfWidth(otherHit.s, otherRoute);
    const oLeft = getLeftExtraWidth(otherHit.s, otherRoute);
    const oMin = -(oHalf + oLeft + SHOULDER_WIDTH);
    const oMax = oHalf + SHOULDER_WIDTH;
    const otherDistOut =
      otherHit.lateral < oMin ? oMin - otherHit.lateral : otherHit.lateral > oMax ? otherHit.lateral - oMax : 0;
    if (otherDistOut < distOutsideRoad) {
      const roadBlend = 1 - smoothstep(2, 22, otherDistOut);
      baseRoadY = baseRoadY * (1 - roadBlend) + otherHit.frame.y * roadBlend;
      distOutsideRoad = otherDistOut;
    }
  }

  // Flat urban pads for Auckland, Interchanges, Hamilton, Roundabout, Taupō, Tauriko & Tauranga City
  const rbDist = Math.hypot(x - ROUNDABOUT_CENTER_X, z - ROUNDABOUT_CENTER_Z);
  const rbFlat = 1 - smoothstep(ROUNDABOUT_OUTER_RADIUS + 4, ROUNDABOUT_OUTER_RADIUS + 44, rbDist);
  const sh29MouthFlat =
    x >= -10 && x < 120
      ? (1 - smoothstep(32, 120, x)) * (1 - smoothstep(14, 42, Math.abs(z - ROUNDABOUT_CENTER_Z)))
      : 0;

  let cityFlat = Math.max(rbFlat, sh29MouthFlat);
  if (route === 'sh1') {
    if (hit.s < AUCKLAND_END + 60) cityFlat = Math.max(cityFlat, 1 - smoothstep(AUCKLAND_END - 40, AUCKLAND_END + 60, hit.s));
    if (Math.abs(hit.s - WAIKATO_INTERCHANGE_S) < 160) cityFlat = Math.max(cityFlat, 1 - smoothstep(70, 160, Math.abs(hit.s - WAIKATO_INTERCHANGE_S)));
    if (hit.s > HAMILTON_START - 120 && hit.s < HAMILTON_END + 100) {
      cityFlat = Math.max(
        cityFlat,
        smoothstep(HAMILTON_START - 120, HAMILTON_START, hit.s) * (1 - smoothstep(HAMILTON_END, HAMILTON_END + 100, hit.s)),
      );
    }
    if (hit.s > TAUPO_START - 100) cityFlat = Math.max(cityFlat, smoothstep(TAUPO_START - 100, TAUPO_START + 20, hit.s));
  } else {
    if (hit.s > TAURIKO_START - 100) cityFlat = Math.max(cityFlat, smoothstep(TAURIKO_START - 100, TAURIKO_START + 20, hit.s));
  }

  // Rolling Waikato / Kaimai hills outside flat city pads
  const nLarge = fbm2D(x * 0.0055, z * 0.0055) - 0.36;
  const nFine = (noise2D(x * 0.04, z * 0.04) - 0.5) * 1.8;
  const valleyScale = route === 'sh29' ? 1.15 : 0.72;
  const valleyWall = smoothstep(18, 125, distOutsideRoad) * (12 + 28 * fbm2D(x * 0.01 + 2.4, z * 0.01 - 1.9)) * valleyScale;
  const naturalOffset = (nLarge * 22 + nFine + valleyWall) * (1 - cityFlat * 0.94);

  const underRoadBlend = 1 - smoothstep(0.0, 0.95, distOutsideRoad);
  const shoulderBlend = smoothstep(0.3, 16.0, distOutsideRoad);
  const ditch = (1 - cityFlat) * -0.42 * Math.exp(-Math.pow((distOutsideRoad - 1.35) / 1.05, 2));

  let h = baseRoadY - 0.06 + ditch + naturalOffset * shoulderBlend;
  h = h * (1 - underRoadBlend) + (baseRoadY - 0.22) * underRoadBlend;

  if (cityFlat > 0.05) {
    const targetFlat = BASE_ELEVATION - 0.14;
    h = h * (1 - cityFlat) + targetFlat * cityFlat;
  }

  // Also keep SH29 mouth depressed cleanly when building SH1 chunks near the roundabout
  if (rbDist < ROUNDABOUT_OUTER_RADIUS + 2 || distOutsideRoad <= 0.05) {
    return Math.min(h, baseRoadY - 0.22);
  }

  return h;
}

export interface InterchangeSurfaceHit {
  onRoad: boolean;
  y: number;
  label: string;
  kind: 'bridge' | 'street' | 'apron' | 'ramp';
  clampX?: number;
  clampZ?: number;
}

/**
 * Evaluates exact drivable elevation & surface boundaries for the SH1 diamond interchanges
 * (Waikato Expy at s=1250 and Hamilton at s=3950) including all 4 ramps, overbridge, aprons, and side streets.
 */
export function sampleInterchangeSurface(
  x: number,
  z: number,
  playerY: number = BASE_ELEVATION,
): InterchangeSurfaceHit | null {
  const configs = [
    { sPos: WAIKATO_INTERCHANGE_S, nearRampZ: 145, farRampZ: 145, west: 'Pōkeno Rd', east: 'Rangiriri', area: 'Waikato Expy' },
    { sPos: HAMILTON_INTERCHANGE_S, nearRampZ: 140, farRampZ: 118, west: 'Te Rapa Rd', east: 'Greenwood St', area: 'Hamilton' },
  ];

  for (const cfg of configs) {
    const icCenterZ = -cfg.sPos;
    const dz = z - icCenterZ; // local interchange Z (+Z = south/approaching, -Z = north/departing)
    if (Math.abs(dz) > 220 || Math.abs(x) > 275) continue;

    const halfW = getRoadHalfWidth(cfg.sPos, 'sh1');
    const deckY = 7.4;
    const roadHalfZ = 4.6;
    const bridgeHalfX = halfW + 17.5;
    const rampJoinX = bridgeHalfX + 26.0;
    const plateauEndX = rampJoinX + 10.0;
    const slopeEndX = plateauEndX + 68.0;
    const sideStreetEndX = slopeEndX + 135.0;
    const crossStreetBranchX = slopeEndX + 54.0;
    const ax = Math.abs(x);
    const street = x < 0 ? cfg.west : cfg.east;

    const crossY = (absX: number): number => {
      if (absX <= plateauEndX) return deckY;
      if (absX >= slopeEndX) return 0.04;
      const t = (absX - plateauEndX) / (slopeEndX - plateauEndX);
      const ease = t * t * (3 - 2 * t);
      return deckY + (0.04 - deckY) * ease;
    };

    // 1. Overbridge deck (including span directly over SH1 when elevated), embankment approaches & cross side streets
    if (Math.abs(dz) <= roadHalfZ + 1.15 && ax <= sideStreetEndX) {
      if (ax > halfW + 0.45) {
        const yOff = crossY(ax) + 0.04;
        return {
          onRoad: true,
          y: BASE_ELEVATION + yOff,
          label: `${cfg.area} · ${street}`,
          kind: ax <= bridgeHalfX ? 'bridge' : 'street',
        };
      }
      if (playerY > BASE_ELEVATION + 3.0) {
        return {
          onRoad: true,
          y: BASE_ELEVATION + deckY + 0.04,
          label: `${cfg.area} · Overbridge`,
          kind: 'bridge',
        };
      }
    }

    // Bridge & embankment edge railing containment when elevated above SH1 (open across ramp apron!)
    const inRampApron = Math.abs(ax - rampJoinX) <= 10.2;
    if (playerY > BASE_ELEVATION + 3.2 && !inRampApron && ax <= plateauEndX && Math.abs(dz) > roadHalfZ + 1.15 && Math.abs(dz) <= 9.2) {
      const clampedDz = Math.sign(dz) * (roadHalfZ + 0.95);
      return {
        onRoad: true,
        y: BASE_ELEVATION + crossY(ax) + 0.04,
        label: `${cfg.area} · ${ax <= bridgeHalfX ? 'Overbridge' : street}`,
        kind: 'bridge',
        clampX: x,
        clampZ: icCenterZ + clampedDz,
      };
    }

    // 2. Top-of-ramp junction aprons (20m x 22m) connecting bridge, side streets, and ramp mouths
    if (Math.abs(ax - rampJoinX) <= 10.2 && Math.abs(dz) <= 11.2 && (playerY > BASE_ELEVATION + 2.5 || ax > halfW + 10)) {
      return {
        onRoad: true,
        y: BASE_ELEVATION + deckY + 0.04,
        label: `${cfg.area} · ${street}`,
        kind: 'apron',
      };
    }

    // 3. Perpendicular branching side streets (Waikato Expy has 1 per side; Hamilton town grid has 2 per side -> 10 Hamilton streets total)
    const branchXs =
      cfg.sPos === HAMILTON_INTERCHANGE_S
        ? [slopeEndX + 34, slopeEndX + 82]
        : [crossStreetBranchX];
    for (const bx of branchXs) {
      if (Math.abs(ax - bx) <= 5.2 && Math.abs(dz) <= 124) {
        return {
          onRoad: true,
          y: BASE_ELEVATION + 0.04,
          label: `${cfg.area} · ${street}`,
          kind: 'street',
        };
      }
    }

    // 4. Four sloping diamond on/off ramps (continuous point-to-segment distance)
    if (ax >= halfW - 1.2 && ax <= rampJoinX + 10.5) {
      const side = x >= 0 ? 1 : -1;
      const dir = dz >= 0 ? 1 : -1;
      const rStartZ = dir === 1 ? cfg.nearRampZ : cfg.farRampZ;
      if (Math.abs(dz) <= rStartZ + 10) {
        const steps = 32;
        let bestDistSq = Infinity;
        let bestCx = x;
        let bestCz = dz;
        let bestY = 0;
        let bestT = 0;

        let prevX = side * (halfW + 0.35);
        let prevZ = dir * rStartZ;
        let prevY = 0.03;

        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const ease = t * t * (3 - 2 * t);
          const rx = side * (halfW + 0.35 + (rampJoinX - (halfW + 0.35)) * ease);
          const rz = dir * (rStartZ * (1 - t) + (roadHalfZ + 1.2) * t);
          const ry = 0.03 + (deckY - 0.03) * ease;

          const vx = rx - prevX;
          const vz = rz - prevZ;
          const len2 = vx * vx + vz * vz;
          const u = len2 > 1e-6 ? Math.max(0, Math.min(1, ((x - prevX) * vx + (dz - prevZ) * vz) / len2)) : 0;
          const cx = prevX + vx * u;
          const cz = prevZ + vz * u;
          const d2 = (x - cx) * (x - cx) + (dz - cz) * (dz - cz);
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestCx = cx;
            bestCz = cz;
            bestY = prevY + (ry - prevY) * u;
            bestT = (i - 1 + u) / steps;
          }

          prevX = rx;
          prevZ = rz;
          prevY = ry;
        }

        const bestDist = Math.sqrt(bestDistSq);
        const alreadyOnRamp = playerY > BASE_ELEVATION + 0.45;
        // Wide flared diverge/merge zone near SH1 so steering onto/off the ramp never gets walled off
        const flareWidth = bestT < 0.3 ? 5.0 - bestT * 4.5 : 3.65;
        const engageRadius = alreadyOnRamp ? 10.5 : flareWidth;

        if (bestDist <= engageRadius) {
          // Don't prematurely hijack cars simply cruising straight inside the SH1 lanes at ground level
          if (!alreadyOnRamp && ax < halfW + 0.12 && bestT < 0.08) {
            continue;
          }
          // Prevent jumping from ground level onto the elevated upper ramp when crossing under nearby
          if (!alreadyOnRamp && bestY > 2.4) {
            continue;
          }

          const railLimit = 3.25;
          if (bestDist > railLimit && bestT >= 0.14 && bestT <= 0.88 && bestDist > 1e-4) {
            const nx = (x - bestCx) / bestDist;
            const nz = (dz - bestCz) / bestDist;
            return {
              onRoad: true,
              y: BASE_ELEVATION + bestY,
              label: `${cfg.area} · ${street} Ramp`,
              kind: 'ramp',
              clampX: bestCx + nx * railLimit,
              clampZ: icCenterZ + bestCz + nz * railLimit,
            };
          }

          return {
            onRoad: true,
            y: BASE_ELEVATION + bestY,
            label: `${cfg.area} · ${street} Ramp`,
            kind: 'ramp',
          };
        }
      }
    }
  }

  return null;
}

export interface TownSideStreetDef {
  id: string;
  town: 'Auckland' | 'Hamilton' | 'Taupō' | 'Tauriko' | 'Tauranga City';
  route: 'sh1' | 'sh29';
  s: number;
  hasTrafficLight: boolean;
  halfLen: number;
}

// 15 Auckland + 6 SH1 Hamilton (+4 on Hamilton interchange grid = 10 total) + 5 Taupō + 8 Tauranga
export const TOWN_SIDE_STREETS: TownSideStreetDef[] = [
  // Auckland City Centre (15 side streets, 5 signalised)
  ...[60, 102, 144, 186, 228, 270, 312, 354, 396, 438, 480, 522, 564, 606, 648].map((s, idx) => ({
    id: `akl-st-${idx}`,
    town: 'Auckland' as const,
    route: 'sh1' as const,
    s,
    hasTrafficLight: idx === 1 || idx === 4 || idx === 7 || idx === 10 || idx === 13,
    halfLen: 56,
  })),
  // Hamilton along SH1 (6 side streets here + 4 on Hamilton interchange Te Rapa / Greenwood St = 10 total)
  ...[3716, 3746, 3776, 3802, 4078, 4128].map((s, idx) => ({
    id: `ham-st-${idx}`,
    town: 'Hamilton' as const,
    route: 'sh1' as const,
    s,
    hasTrafficLight: idx === 0 || idx === 2 || idx === 4,
    halfLen: 54,
  })),
  // Taupō Township (5 side streets, 2 signalised)
  ...[7518, 7554, 7590, 7626, 7662].map((s, idx) => ({
    id: `tpo-st-${idx}`,
    town: 'Taupō' as const,
    route: 'sh1' as const,
    s,
    hasTrafficLight: idx === 1 || idx === 3,
    halfLen: 52,
  })),
  // Tauranga District: 4 Tauriko + 4 Tauranga City = 8 side streets, 3 signalised
  ...[2240, 2335, 2430, 2525].map((s, idx) => ({
    id: `trk-st-${idx}`,
    town: 'Tauriko' as const,
    route: 'sh29' as const,
    s,
    hasTrafficLight: idx === 1,
    halfLen: 54,
  })),
  ...[2650, 2730, 2810, 2890].map((s, idx) => ({
    id: `tga-st-${idx}`,
    town: 'Tauranga City' as const,
    route: 'sh29' as const,
    s,
    hasTrafficLight: idx === 0 || idx === 2,
    halfLen: 54,
  })),
];

export interface TrafficSignalSite {
  route: 'sh1' | 'sh29';
  s: number;
}

export const HIGHWAY_SIGNAL_SITES: TrafficSignalSite[] = [
  ...TOWN_SIDE_STREETS.filter((st) => st.hasTrafficLight).map((st) => ({ route: st.route, s: st.s })),
  { route: 'sh29', s: TAURIKO_START - 12 },
];

export interface TrafficLightPhase {
  main: 'green' | 'amber' | 'red';
  cross: 'green' | 'amber' | 'red';
}

export function getTrafficLightPhase(simTime: number): TrafficLightPhase {
  const phase = ((simTime % 16) + 16) % 16;
  return {
    main: phase < 9.0 ? 'green' : phase < 11.2 ? 'amber' : 'red',
    cross: phase >= 11.6 && phase < 14.8 ? 'green' : phase >= 14.8 ? 'amber' : 'red',
  };
}

export function sampleTownSideStreet(route: 'sh1' | 'sh29', s: number, lateral: number): TownSideStreetDef | null {
  for (let i = 0; i < TOWN_SIDE_STREETS.length; i++) {
    const st = TOWN_SIDE_STREETS[i];
    if (st.route === route && Math.abs(s - st.s) <= 4.6 && Math.abs(lateral) <= st.halfLen) {
      return st;
    }
  }
  return null;
}

export const AUCKLAND_ZEBRA_CROSSINGS: readonly number[] = [80, 165, 290, 415, 540];

export function getZebraPedestrianState(
  crossingIndex: number,
  simTime: number,
): { active: boolean; progress: number; dir: 1 | -1 } {
  const period = 14.0;
  const phase = (((simTime + crossingIndex * 2.9) % period) + period) % period;
  // Walk across during [2.0, 9.2], stand calmly on footpath otherwise
  if (phase >= 2.0 && phase <= 9.2) {
    const t = (phase - 2.0) / 7.2;
    const cycleFlip = Math.floor((simTime + crossingIndex * 2.9) / period) % 2 === 1;
    return { active: true, progress: cycleFlip ? 1 - t : t, dir: cycleFlip ? -1 : 1 };
  }
  const cycleFlip = Math.floor((simTime + crossingIndex * 2.9) / period) % 2 === 1;
  return { active: false, progress: cycleFlip ? 1 : 0, dir: cycleFlip ? -1 : 1 };
}

export function isAucklandZebraOccupied(sPos: number, simTime: number): boolean {
  for (let i = 0; i < AUCKLAND_ZEBRA_CROSSINGS.length; i++) {
    if (Math.abs(AUCKLAND_ZEBRA_CROSSINGS[i] - sPos) < 1.5) {
      return getZebraPedestrianState(i, simTime).active;
    }
  }
  return false;
}

export function isNearAucklandCrossing(s: number, margin = 7): boolean {
  for (let i = 0; i < AUCKLAND_ZEBRA_CROSSINGS.length; i++) {
    if (Math.abs(s - AUCKLAND_ZEBRA_CROSSINGS[i]) <= margin) return true;
  }
  return false;
}

export function isNearTownSideStreet(route: 'sh1' | 'sh29', s: number, margin = 10): boolean {
  for (let i = 0; i < TOWN_SIDE_STREETS.length; i++) {
    const st = TOWN_SIDE_STREETS[i];
    if (st.route === route && Math.abs(s - st.s) <= margin) return true;
  }
  return false;
}

export function getLocationInfo(route: ActiveRoute, s: number): { name: string; highwayLabel: string; speedLimit: number } {
  if (route === 'roundabout') {
    return { name: 'Expressway Ends · Roundabout', highwayLabel: 'SH 1 / SH 29', speedLimit: 50 };
  }
  const list = route === 'sh29' ? SH29_LANDMARKS : SH1_LANDMARKS;
  let current = list[0];
  for (let i = 0; i < list.length; i++) {
    if (s >= list[i].s) current = list[i];
    else break;
  }
  return {
    name: current.name,
    highwayLabel: route === 'sh29' ? 'SH 29' : 'SH 1',
    speedLimit: current.speedLimit,
  };
}

export interface BusStationDef {
  id: string;
  name: string;
  shortName: string;
  city: string;
  route: 'sh1' | 'sh29';
  s: number;
}

export const BUS_STATIONS: BusStationDef[] = [
  { id: 'akl-britomart', name: 'Auckland Britomart Hub', shortName: 'Britomart', city: 'Auckland', route: 'sh1', s: 38 },
  { id: 'akl-midtown', name: 'Auckland Midtown Stop', shortName: 'Midtown', city: 'Auckland', route: 'sh1', s: 333 },
  { id: 'akl-grafton', name: 'Auckland Grafton Terminal', shortName: 'Grafton', city: 'Auckland', route: 'sh1', s: 627 },
  { id: 'wko-pokeno', name: 'Pōkeno Express Bay', shortName: 'Pōkeno', city: 'Waikato Expy', route: 'sh1', s: 1090 },
  { id: 'ham-central', name: 'Hamilton Central Hub', shortName: 'Hamilton City', city: 'Hamilton', route: 'sh1', s: 4103 },
  { id: 'ham-south', name: 'Hamilton Roundabout Bay', shortName: 'Hamilton South', city: 'Hamilton', route: 'sh1', s: 4158 },
  { id: 'tpo-lake', name: 'Taupō Lakefront Terminal', shortName: 'Taupō', city: 'Taupō', route: 'sh1', s: 7608 },
  { id: 'sh29-kaimai', name: 'Kaimai Foothills Stop', shortName: 'Kaimai Gate', city: 'SH 29', route: 'sh29', s: 215 },
  { id: 'trk-crossing', name: 'Tauriko Crossing Hub', shortName: 'Tauriko', city: 'Tauriko', route: 'sh29', s: 2288 },
  { id: 'tga-strand', name: 'Tauranga Waterfront Terminal', shortName: 'Tauranga', city: 'Tauranga City', route: 'sh29', s: 2850 },
];

export function getBusStationWorldPose(st: BusStationDef): {
  x: number;
  y: number;
  z: number;
  bayX: number;
  bayZ: number;
  theta: number;
  rx: number;
  rz: number;
  halfW: number;
} {
  const f = getRouteFrame(st.route, st.s);
  const halfW = getRoadHalfWidth(st.s, st.route);
  const kerbOffset = -(halfW + 1.85);
  const bayOffset = -(halfW - 1.45);
  return {
    x: f.x + f.rx * kerbOffset,
    y: f.y,
    z: f.z + f.rz * kerbOffset,
    bayX: f.x + f.rx * bayOffset,
    bayZ: f.z + f.rz * bayOffset,
    theta: f.theta,
    rx: f.rx,
    rz: f.rz,
    halfW,
  };
}

export function isNearBusStation(route: 'sh1' | 'sh29', s: number, margin = 12): boolean {
  for (let i = 0; i < BUS_STATIONS.length; i++) {
    const st = BUS_STATIONS[i];
    if (st.route === route && Math.abs(s - st.s) <= margin) return true;
  }
  return false;
}

