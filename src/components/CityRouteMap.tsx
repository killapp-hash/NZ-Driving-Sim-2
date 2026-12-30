import { useMemo, useState } from 'react';
import {
  Bus,
  Check,
  Compass,
  MapPin,
  Maximize2,
  Navigation,
  X,
} from 'lucide-react';
import {
  AUCKLAND_END,
  BUS_STATIONS,
  HAMILTON_END,
  HAMILTON_INTERCHANGE_S,
  HAMILTON_START,
  ROUNDABOUT_CENTER_X,
  ROUNDABOUT_CENTER_Z,
  ROUNDABOUT_ISLAND_RADIUS,
  ROUNDABOUT_OUTER_RADIUS,
  SH1_LENGTH,
  SH29_LENGTH,
  TAUPO_CLOSED_S,
  TAUPO_START,
  TAURANGA_CITY_START,
  TAURANGA_CLOSED_S,
  TAURIKO_START,
  TOWN_SIDE_STREETS,
  WAIKATO_EXPY_END,
  WAIKATO_EXPY_START,
  WAIKATO_INTERCHANGE_S,
  getBusStationWorldPose,
  getRoadHalfWidth,
  getRouteFrame,
  isNearTownSideStreet,
  type BusStationDef,
} from '../sim/worldMath';
import type { HudSnapshot } from '../sim/types';

interface Vec2 {
  x: number;
  z: number;
}

interface CityBlockRect {
  cx: number;
  cz: number;
  w: number;
  d: number;
  rotDeg: number;
  town: string;
}

interface InterchangeMapGeom {
  cx: number;
  cz: number;
  crossHalfSpan: number;
  ramps: string[];
  streetLeft: string;
  streetRight: string;
}

interface MapGeometryCache {
  sh1Path: string;
  aucklandPath: string;
  expyPath: string;
  sh29Path: string;
  sh29UrbanPath: string;
  sideStreets: { id: string; x1: number; z1: number; x2: number; z2: number; hasLight: boolean; town: string }[];
  cityBlocks: CityBlockRect[];
  interchanges: InterchangeMapGeom[];
  stations: (BusStationDef & { bayX: number; bayZ: number; kerbX: number; kerbZ: number })[];
  taupoLake: { x: number; z: number; rx: number; ry: number };
  taurangaHarbour: { x: number; z: number; rx: number; ry: number };
  skyTower: Vec2;
  taupoCenter: Vec2;
  taurikoCenter: Vec2;
  taurangaCenter: Vec2;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

function buildPolyline(route: 'sh1' | 'sh29', sStart: number, sEnd: number, step = 25): string {
  const pts: string[] = [];
  for (let s = sStart; s <= sEnd; s += step) {
    const f = getRouteFrame(route, Math.min(sEnd, s));
    pts.push(`${pts.length === 0 ? 'M' : 'L'}${f.x.toFixed(1)},${f.z.toFixed(1)}`);
  }
  const fEnd = getRouteFrame(route, sEnd);
  pts.push(`L${fEnd.x.toFixed(1)},${fEnd.z.toFixed(1)}`);
  return pts.join(' ');
}

function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedMapGeom: MapGeometryCache | null = null;

function getMapGeom(): MapGeometryCache {
  if (cachedMapGeom) return cachedMapGeom;

  const sh1Path = buildPolyline('sh1', 0, TAUPO_CLOSED_S, 30);
  const aucklandPath = buildPolyline('sh1', 0, AUCKLAND_END, 20);
  const expyPath = buildPolyline('sh1', WAIKATO_EXPY_START, WAIKATO_EXPY_END, 30);
  const sh29Path = buildPolyline('sh29', 0, TAURANGA_CLOSED_S, 25);
  const sh29UrbanPath = buildPolyline('sh29', TAURIKO_START, TAURANGA_CLOSED_S, 20);

  const sideStreets = TOWN_SIDE_STREETS.map((st) => {
    const f = getRouteFrame(st.route, st.s);
    const halfW = getRoadHalfWidth(st.s, st.route);
    const reach = st.halfLen;
    return {
      id: st.id,
      x1: f.x - f.rx * reach,
      z1: f.z - f.rz * reach,
      x2: f.x + f.rx * reach,
      z2: f.z + f.rz * reach,
      hasLight: st.hasTrafficLight,
      town: st.town,
      halfW,
    };
  });

  // Deterministic city block footprints matching 3D town corridors
  const cityBlocks: CityBlockRect[] = [];
  const addCorridorBlocks = (route: 'sh1' | 'sh29', s0: number, s1: number, step: number, town: string, seed: number) => {
    const rng = seededRand(seed);
    for (let s = s0; s <= s1; s += step) {
      if (isNearTownSideStreet(route, s, 11.5)) continue;
      if (route === 'sh1' && (Math.abs(s - WAIKATO_INTERCHANGE_S) < 145 || Math.abs(s - HAMILTON_INTERCHANGE_S) < 145)) continue;
      const f = getRouteFrame(route, s);
      const halfW = getRoadHalfWidth(s, route);
      const rotDeg = (-f.theta * 180) / Math.PI;
      for (const side of [-1, 1] as const) {
        const w = 13 + rng() * 9;
        const d = 12 + rng() * 8;
        const dist = halfW + 17 + rng() * 14;
        cityBlocks.push({
          cx: f.x + f.rx * side * dist,
          cz: f.z + f.rz * side * dist,
          w,
          d,
          rotDeg,
          town,
        });
        if (rng() > 0.35) {
          const dist2 = halfW + 40 + rng() * 18;
          cityBlocks.push({
            cx: f.x + f.rx * side * dist2,
            cz: f.z + f.rz * side * dist2,
            w: 15 + rng() * 12,
            d: 14 + rng() * 10,
            rotDeg,
            town,
          });
        }
      }
    }
  };

  addCorridorBlocks('sh1', 25, AUCKLAND_END - 20, 22, 'Auckland', 901);
  addCorridorBlocks('sh1', HAMILTON_START + 10, HAMILTON_END, 20, 'Hamilton', 902);
  addCorridorBlocks('sh1', TAUPO_START - 10, TAUPO_CLOSED_S - 20, 19, 'Taupō', 903);
  addCorridorBlocks('sh29', TAURIKO_START + 12, TAURANGA_CLOSED_S - 26, 22, 'Tauranga', 904);

  const interchanges: InterchangeMapGeom[] = [
    { s: WAIKATO_INTERCHANGE_S, near: 140, far: 140, span: 150 },
    { s: HAMILTON_INTERCHANGE_S, near: 140, far: 118, span: 165 },
  ].map((ic) => {
    const f = getRouteFrame('sh1', ic.s);
    const halfW = getRoadHalfWidth(ic.s, 'sh1');
    const rampJoinX = halfW + 11.5;
    const ramps: string[] = [];
    for (const side of [-1, 1] as const) {
      for (const dir of [-1, 1] as const) {
        const rStartZ = dir === -1 ? ic.near : ic.far;
        const p1x = f.x + side * (halfW + 1.5);
        const p1z = f.z + dir * rStartZ;
        const p2x = f.x + side * rampJoinX;
        const p2z = f.z + dir * 7;
        ramps.push(`M${p1x.toFixed(1)},${p1z.toFixed(1)} L${p2x.toFixed(1)},${p2z.toFixed(1)}`);
      }
    }
    return {
      cx: f.x,
      cz: f.z,
      crossHalfSpan: ic.span,
      ramps,
      streetLeft: `M${(f.x - ic.span).toFixed(1)},${f.z.toFixed(1)} L${(f.x + ic.span).toFixed(1)},${f.z.toFixed(1)}`,
      streetRight: `M${(f.x - rampJoinX).toFixed(1)},${(f.z - 55).toFixed(1)} M${(f.x + rampJoinX).toFixed(1)},${(f.z + 55).toFixed(1)}`,
    };
  });

  const stations = BUS_STATIONS.map((st) => {
    const p = getBusStationWorldPose(st);
    return { ...st, bayX: p.bayX, bayZ: p.bayZ, kerbX: p.x, kerbZ: p.z };
  });

  const fcTaupo = getRouteFrame('sh1', TAUPO_CLOSED_S);
  const fcTga = getRouteFrame('sh29', SH29_LENGTH);
  const taupoCenter = getRouteFrame('sh1', 7590);
  const taurikoCenter = getRouteFrame('sh29', 2360);
  const taurangaCenter = getRouteFrame('sh29', 2800);

  let minX = -320;
  let maxX = Math.max(fcTga.x + 280, 3100);
  let minZ = Math.min(fcTaupo.z - 280, -SH1_LENGTH - 220);
  let maxZ = 220;

  for (let s = 0; s <= SH29_LENGTH; s += 150) {
    const f = getRouteFrame('sh29', s);
    if (f.x - 160 < minX) minX = f.x - 160;
    if (f.x + 260 > maxX) maxX = f.x + 260;
    if (f.z - 160 < minZ) minZ = f.z - 160;
    if (f.z + 160 > maxZ) maxZ = f.z + 160;
  }

  cachedMapGeom = {
    sh1Path,
    aucklandPath,
    expyPath,
    sh29Path,
    sh29UrbanPath,
    sideStreets,
    cityBlocks,
    interchanges,
    stations,
    taupoLake: { x: fcTaupo.x + fcTaupo.tx * 170, z: fcTaupo.z + fcTaupo.tz * 170, rx: 220, ry: 150 },
    taurangaHarbour: { x: fcTga.x + fcTga.tx * 170, z: fcTga.z + fcTga.tz * 170, rx: 190, ry: 220 },
    skyTower: { x: -88, z: -165 },
    taupoCenter: { x: taupoCenter.x, z: taupoCenter.z },
    taurikoCenter: { x: taurikoCenter.x, z: taurikoCenter.z },
    taurangaCenter: { x: taurangaCenter.x, z: taurangaCenter.z },
    bounds: { minX, maxX, minZ, maxZ },
  };
  return cachedMapGeom;
}

type MapRegionId = 'network' | 'auckland' | 'waikato' | 'hamilton' | 'roundabout' | 'taupo' | 'tauranga';

interface RegionPreset {
  id: MapRegionId;
  label: string;
  sublabel: string;
  viewBox: string;
}

function buildRegions(geom: MapGeometryCache): RegionPreset[] {
  const b = geom.bounds;
  const hamF = getRouteFrame('sh1', 3960);
  const tpoF = getRouteFrame('sh1', 7590);
  const tgaF = getRouteFrame('sh29', 2600);
  return [
    {
      id: 'network',
      label: 'Full Network',
      sublabel: 'SH 1 & SH 29',
      viewBox: `${b.minX} ${b.minZ} ${b.maxX - b.minX} ${b.maxZ - b.minZ}`,
    },
    {
      id: 'auckland',
      label: 'Auckland City',
      sublabel: '4-Lane · 15 Streets',
      viewBox: `-185 -740 370 790`,
    },
    {
      id: 'waikato',
      label: 'Waikato Expy',
      sublabel: '4-Lane · Pōkeno IC',
      viewBox: `-310 -2150 620 1480`,
    },
    {
      id: 'hamilton',
      label: 'Hamilton',
      sublabel: '10 Streets · IC',
      viewBox: `${hamF.x - 240} ${hamF.z - 330} 480 650`,
    },
    {
      id: 'roundabout',
      label: 'Roundabout',
      sublabel: 'SH 1 / SH 29 Split',
      viewBox: `${ROUNDABOUT_CENTER_X - 240} ${ROUNDABOUT_CENTER_Z - 260} 580 520`,
    },
    {
      id: 'taupo',
      label: 'Taupō',
      sublabel: 'Lakefront · 5 Streets',
      viewBox: `${tpoF.x - 260} ${tpoF.z - 320} 520 520`,
    },
    {
      id: 'tauranga',
      label: 'Tauranga',
      sublabel: 'Tauriko & City · 8 Streets',
      viewBox: `${tgaF.x - 520} ${tgaF.z - 320} 1080 640`,
    },
  ];
}

export function CityMinimap({
  hud,
  onOpenAtlas,
  className = '',
}: {
  hud: HudSnapshot;
  onOpenAtlas: () => void;
  className?: string;
}) {
  const geom = useMemo(() => getMapGeom(), []);
  const radius = hud.s < AUCKLAND_END || hud.s > TAUPO_START - 40 || (hud.route === 'sh29' && hud.s > TAURIKO_START - 40) ? 145 : 230;
  const vx = hud.playerX - radius;
  const vz = hud.playerZ - radius;
  const size = radius * 2;
  const headingDeg = (-hud.playerHeading * 180) / Math.PI;
  const visitedSet = new Set(hud.visitedStationIds);

  return (
    <div
      className={`z-20 select-none bg-[#0b1118]/92 border border-white/18 rounded-xl shadow-2xl overflow-hidden ${className}`}
      style={{ width: 184 }}
    >
      <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-white/10 bg-[#101822]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="font-highway text-[11px] font-bold tracking-wider uppercase text-slate-100 truncate">
            {hud.route === 'sh29' ? 'SH 29 Map' : hud.route === 'roundabout' ? 'SH1 / SH29' : 'SH 1 Map'}
          </span>
        </div>
        <button
          onClick={onOpenAtlas}
          title="Open Full City & Bus Route Map (M)"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-amber-300 hover:text-slate-950 text-[10px] font-bold text-slate-200 transition-colors cursor-pointer shrink-0"
        >
          <Maximize2 className="w-2.5 h-2.5" />
          <span>M</span>
        </button>
      </div>

      <button
        onClick={onOpenAtlas}
        aria-label="Open City and Bus Route Map"
        className="block w-full aspect-square bg-[#0e1922] relative cursor-pointer group"
      >
        <svg viewBox={`${vx.toFixed(1)} ${vz.toFixed(1)} ${size} ${size}`} className="w-full h-full">
          {/* Water bodies */}
          <ellipse cx={geom.taupoLake.x} cy={geom.taupoLake.z} rx={geom.taupoLake.rx} ry={geom.taupoLake.ry} fill="#143a54" />
          <ellipse cx={geom.taurangaHarbour.x} cy={geom.taurangaHarbour.z} rx={geom.taurangaHarbour.rx} ry={geom.taurangaHarbour.ry} fill="#143a54" />

          {/* Nearby urban city block footprints */}
          {geom.cityBlocks.map((b, idx) =>
            Math.abs(b.cx - hud.playerX) < size && Math.abs(b.cz - hud.playerZ) < size ? (
              <rect
                key={idx}
                x={b.cx - b.w / 2}
                y={b.cz - b.d / 2}
                width={b.w}
                height={b.d}
                rx={2}
                fill="#1d2b38"
                stroke="#2d4052"
                strokeWidth={0.8}
                transform={`rotate(${b.rotDeg} ${b.cx} ${b.cz})`}
              />
            ) : null,
          )}

          {/* Side streets */}
          {geom.sideStreets.map((st) =>
            Math.abs(st.x1 - hud.playerX) < size + 80 && Math.abs(st.z1 - hud.playerZ) < size + 80 ? (
              <g key={st.id}>
                <line x1={st.x1} y1={st.z1} x2={st.x2} y2={st.z2} stroke="#4b5b6b" strokeWidth={7} strokeLinecap="round" />
                {st.hasLight && (
                  <circle cx={(st.x1 + st.x2) / 2} cy={(st.z1 + st.z2) / 2} r={2.8} fill="#f59e0b" />
                )}
              </g>
            ) : null,
          )}

          {/* Interchanges */}
          {geom.interchanges.map((ic, idx) => (
            <g key={idx}>
              <path d={ic.streetLeft} stroke="#506273" strokeWidth={9} strokeLinecap="round" fill="none" />
              {ic.ramps.map((r, ri) => (
                <path key={ri} d={r} stroke="#64748b" strokeWidth={5.5} strokeLinecap="round" fill="none" />
              ))}
            </g>
          ))}

          {/* Main Highways */}
          <path d={geom.sh1Path} stroke="#475569" strokeWidth={13} strokeLinecap="round" fill="none" />
          <path d={geom.expyPath} stroke="#64748b" strokeWidth={17} strokeLinecap="round" fill="none" />
          <path d={geom.aucklandPath} stroke="#166534" strokeWidth={18} strokeLinecap="round" fill="none" />
          <path d={geom.aucklandPath} stroke="#334155" strokeWidth={10} strokeLinecap="round" fill="none" />
          <path d={geom.sh29Path} stroke="#475569" strokeWidth={12} strokeLinecap="round" fill="none" />

          {/* Roundabout */}
          <circle cx={ROUNDABOUT_CENTER_X} cy={ROUNDABOUT_CENTER_Z} r={ROUNDABOUT_OUTER_RADIUS} fill="#475569" />
          <circle cx={ROUNDABOUT_CENTER_X} cy={ROUNDABOUT_CENTER_Z} r={ROUNDABOUT_ISLAND_RADIUS} fill="#1f4c36" />

          {/* Sky Tower landmark */}
          <circle cx={geom.skyTower.x} cy={geom.skyTower.z} r={6} fill="#cbd5e1" opacity={0.75} />

          {/* Bus Stops */}
          {geom.stations.map((st) => {
            const isVisited = visitedSet.has(st.id);
            const isActive = hud.activeStationId === st.id;
            const isNext = hud.nextStationId === st.id;
            return (
              <g key={st.id} transform={`translate(${st.kerbX}, ${st.kerbZ})`}>
                {(isActive || isNext) && (
                  <circle r={isActive ? 14 : 11} fill="none" stroke={isActive ? '#34d399' : '#fbbf24'} strokeWidth={2.2} />
                )}
                <circle r={6.2} fill={isVisited ? '#10b981' : '#0284c7'} stroke="#ffffff" strokeWidth={1.8} />
              </g>
            );
          })}

          {/* Player Vehicle Marker */}
          <g transform={`translate(${hud.playerX}, ${hud.playerZ}) rotate(${headingDeg})`}>
            <polygon points="0,-12 8.5,9 0,5 -8.5,9" fill="#fbbf24" stroke="#0f172a" strokeWidth={2} />
          </g>
        </svg>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 px-2 py-1 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-between text-[10px]">
          <span className="text-slate-200 font-medium truncate">
            {hud.busMode && hud.nextStationName ? `Next: ${hud.nextStationName.split(' ')[0]}` : hud.locationName}
          </span>
          <span className="text-sky-300 font-semibold shrink-0 group-hover:text-amber-300">
            Map
          </span>
        </div>
      </button>
    </div>
  );
}

export function RouteAtlasModal({
  hud,
  onClose,
  onJumpToStation,
  onEnableBusMode,
}: {
  hud: HudSnapshot;
  onClose: () => void;
  onJumpToStation: (stationId: string) => void;
  onEnableBusMode: () => void;
}) {
  const geom = useMemo(() => getMapGeom(), []);
  const regions = useMemo(() => buildRegions(geom), [geom]);
  const [regionId, setRegionId] = useState<MapRegionId>('network');
  const [selectedStationId, setSelectedStationId] = useState<string>(hud.nextStationId ?? BUS_STATIONS[0].id);

  const activeRegion = regions.find((r) => r.id === regionId) ?? regions[0];
  const visitedSet = new Set(hud.visitedStationIds);
  const selectedStation = geom.stations.find((s) => s.id === selectedStationId) ?? geom.stations[0];
  const headingDeg = (-hud.playerHeading * 180) / Math.PI;
  const isNetwork = regionId === 'network';

  const focusStation = (st: (typeof geom.stations)[number]) => {
    setSelectedStationId(st.id);
    if (st.route === 'sh1' && st.s < AUCKLAND_END) setRegionId('auckland');
    else if (st.route === 'sh1' && st.s < 2500) setRegionId('waikato');
    else if (st.route === 'sh1' && st.s < 4300) setRegionId('hamilton');
    else if (st.route === 'sh1') setRegionId('taupo');
    else if (st.s < 1000) setRegionId('roundabout');
    else setRegionId('tauranga');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-black/70 pointer-events-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[88vh] bg-[#0b1219] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden font-homepage"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Highway Sign Header */}
        <div className="px-5 py-3.5 bg-[#125433] border-b-2 border-white/75 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 rounded bg-[#c82026] text-white font-highway text-xs font-extrabold tracking-wider border border-white/70">
              SH 1 · SH 29
            </span>
            <div>
              <h2 className="font-highway text-lg sm:text-xl font-extrabold tracking-wider uppercase text-white leading-none">
                Aotearoa City &amp; Bus Route Atlas
              </h2>
              <p className="text-[11px] text-emerald-100/90 mt-0.5">
                Inspect city streets, 4-lane Auckland bus lanes, interchanges &amp; all {BUS_STATIONS.length} bus stations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!hud.busMode && (
              <button
                onClick={() => {
                  onEnableBusMode();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-400 text-slate-950 font-highway text-xs font-extrabold uppercase tracking-wider hover:bg-amber-300 cursor-pointer"
              >
                <Bus className="w-3.5 h-3.5" />
                <span>Start Bus Mode</span>
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close Route Atlas"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-black/30 hover:bg-black/50 text-white text-xs font-semibold border border-white/25 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Esc / M</span>
            </button>
          </div>
        </div>

        {/* District Zoom Bar */}
        <div className="px-4 py-2.5 bg-[#0f1721] border-b border-white/10 flex flex-wrap items-center gap-1.5">
          {regions.map((reg) => {
            const active = reg.id === regionId;
            return (
              <button
                key={reg.id}
                onClick={() => setRegionId(reg.id)}
                className={`px-3 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-300 border-amber-200 text-slate-950'
                    : 'bg-[#15202c] border-white/10 text-slate-200 hover:bg-[#1c2a3a]'
                }`}
              >
                <div className="font-highway text-xs font-extrabold tracking-wide leading-none">{reg.label}</div>
                <div className={`text-[10px] mt-0.5 ${active ? 'text-slate-800 font-semibold' : 'text-slate-400'}`}>
                  {reg.sublabel}
                </div>
              </button>
            );
          })}
        </div>

        {/* Main Body: Interactive City/Highway Vector Map + Station Directory */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Interactive SVG Map */}
          <div className="lg:col-span-8 relative bg-[#0c161f] flex flex-col min-h-[320px]">
            <svg viewBox={activeRegion.viewBox} className="w-full h-full flex-1" preserveAspectRatio="xMidYMid meet">
              <defs>
                <pattern id="atlasGrid" width="200" height="200" patternUnits="userSpaceOnUse">
                  <path d="M 200 0 L 0 0 0 200" fill="none" stroke="#172636" strokeWidth={isNetwork ? 4 : 1.2} />
                </pattern>
              </defs>
              <rect
                x={geom.bounds.minX - 600}
                y={geom.bounds.minZ - 600}
                width={geom.bounds.maxX - geom.bounds.minX + 1200}
                height={geom.bounds.maxZ - geom.bounds.minZ + 1200}
                fill="url(#atlasGrid)"
              />

              {/* Lake Taupō & Tauranga Harbour */}
              <ellipse cx={geom.taupoLake.x} cy={geom.taupoLake.z} rx={geom.taupoLake.rx} ry={geom.taupoLake.ry} fill="#123a55" stroke="#1f587c" strokeWidth={isNetwork ? 8 : 2} />
              <ellipse cx={geom.taurangaHarbour.x} cy={geom.taurangaHarbour.z} rx={geom.taurangaHarbour.rx} ry={geom.taurangaHarbour.ry} fill="#123a55" stroke="#1f587c" strokeWidth={isNetwork ? 8 : 2} />

              {/* Urban City Zones */}
              <ellipse cx={0} cy={-350} rx={120} ry={390} fill="#15232e" opacity={0.85} />
              <ellipse cx={0} cy={-3950} rx={180} ry={290} fill="#15232e" opacity={0.85} />
              <ellipse cx={geom.taupoCenter.x} cy={geom.taupoCenter.z} rx={135} ry={145} fill="#15232e" opacity={0.85} />
              <ellipse cx={(geom.taurikoCenter.x + geom.taurangaCenter.x) / 2} cy={(geom.taurikoCenter.z + geom.taurangaCenter.z) / 2} rx={480} ry={160} fill="#15232e" opacity={0.85} />

              {/* City Building Blocks */}
              {geom.cityBlocks.map((b, idx) => (
                <rect
                  key={idx}
                  x={b.cx - b.w / 2}
                  y={b.cz - b.d / 2}
                  width={b.w}
                  height={b.d}
                  rx={2}
                  fill="#233445"
                  stroke="#364c62"
                  strokeWidth={isNetwork ? 1.5 : 0.7}
                  transform={`rotate(${b.rotDeg} ${b.cx} ${b.cz})`}
                />
              ))}

              {/* Town Side Streets & Traffic Signal Dots */}
              {geom.sideStreets.map((st) => (
                <g key={st.id}>
                  <line
                    x1={st.x1}
                    y1={st.z1}
                    x2={st.x2}
                    y2={st.z2}
                    stroke="#5a6c7e"
                    strokeWidth={isNetwork ? 12 : 7.5}
                    strokeLinecap="round"
                  />
                  {st.hasLight && (
                    <circle
                      cx={(st.x1 + st.x2) / 2}
                      cy={(st.z1 + st.z2) / 2}
                      r={isNetwork ? 12 : 3.2}
                      fill="#f59e0b"
                      stroke="#0f172a"
                      strokeWidth={isNetwork ? 3 : 0.9}
                    />
                  )}
                </g>
              ))}

              {/* Diamond Interchanges */}
              {geom.interchanges.map((ic, idx) => (
                <g key={idx}>
                  <path d={ic.streetLeft} stroke="#64748b" strokeWidth={isNetwork ? 18 : 9} strokeLinecap="round" fill="none" />
                  {ic.ramps.map((r, ri) => (
                    <path key={ri} d={r} stroke="#94a3b8" strokeWidth={isNetwork ? 10 : 5.5} strokeLinecap="round" fill="none" />
                  ))}
                </g>
              ))}

              {/* Highways */}
              <path d={geom.sh1Path} stroke="#475569" strokeWidth={isNetwork ? 34 : 14} strokeLinecap="round" fill="none" />
              <path d={geom.expyPath} stroke="#94a3b8" strokeWidth={isNetwork ? 42 : 18} strokeLinecap="round" fill="none" />
              <path d={geom.aucklandPath} stroke="#166534" strokeWidth={isNetwork ? 48 : 19} strokeLinecap="round" fill="none" />
              <path d={geom.aucklandPath} stroke="#334155" strokeWidth={isNetwork ? 24 : 10} strokeLinecap="round" fill="none" />
              <path d={geom.sh29Path} stroke="#64748b" strokeWidth={isNetwork ? 32 : 13} strokeLinecap="round" fill="none" />
              <path d={geom.sh29UrbanPath} stroke="#94a3b8" strokeWidth={isNetwork ? 36 : 15} strokeLinecap="round" fill="none" />

              {/* Roundabout */}
              <circle cx={ROUNDABOUT_CENTER_X} cy={ROUNDABOUT_CENTER_Z} r={isNetwork ? 52 : ROUNDABOUT_OUTER_RADIUS} fill="#94a3b8" />
              <circle cx={ROUNDABOUT_CENTER_X} cy={ROUNDABOUT_CENTER_Z} r={isNetwork ? 22 : ROUNDABOUT_ISLAND_RADIUS} fill="#15803d" />

              {/* District Highway Sign Callouts */}
              {[
                { label: 'AUCKLAND CBD · 30 km/h', x: 165, z: -260 },
                { label: 'WAIKATO EXPY · 110 km/h', x: 175, z: -1850 },
                { label: 'HAMILTON · EXPY ENDS', x: 185, z: -3880 },
                { label: 'ROUNDABOUT · SH 1 / SH 29', x: -340, z: -4200 },
                { label: 'TAUPŌ · LAKEFRONT', x: geom.taupoCenter.x + 95, z: geom.taupoCenter.z - 40 },
                { label: 'TAURIKO', x: geom.taurikoCenter.x - 40, z: geom.taurikoCenter.z - 120 },
                { label: 'TAURANGA CITY', x: geom.taurangaCenter.x - 20, z: geom.taurangaCenter.z + 135 },
              ].map((lbl) => (
                <text
                  key={lbl.label}
                  x={lbl.x}
                  y={lbl.z}
                  fill="#e2e8f0"
                  fontSize={isNetwork ? 95 : 15}
                  fontWeight={800}
                  fontFamily="Overpass, sans-serif"
                  opacity={0.88}
                >
                  {lbl.label}
                </text>
              ))}

              {/* Sky Tower */}
              <circle cx={geom.skyTower.x} cy={geom.skyTower.z} r={isNetwork ? 24 : 7} fill="#f8fafc" stroke="#38bdf8" strokeWidth={isNetwork ? 6 : 2} />

              {/* Interactive Bus Stations */}
              {geom.stations.map((st, idx) => {
                const isVisited = visitedSet.has(st.id);
                const isSelected = selectedStation.id === st.id;
                const r = isNetwork ? 48 : 11;
                return (
                  <g
                    key={st.id}
                    transform={`translate(${st.kerbX}, ${st.kerbZ})`}
                    onClick={() => setSelectedStationId(st.id)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle r={r * 1.65} fill="none" stroke="#fbbf24" strokeWidth={isNetwork ? 12 : 3} />
                    )}
                    <circle
                      r={r}
                      fill={isVisited ? '#10b981' : '#0284c7'}
                      stroke="#ffffff"
                      strokeWidth={isNetwork ? 11 : 2.5}
                    />
                    <text
                      y={isNetwork ? 28 : 4.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={isNetwork ? 52 : 11}
                      fontWeight={800}
                      fontFamily="Overpass, sans-serif"
                    >
                      {idx + 1}
                    </text>
                    {!isNetwork && (
                      <text
                        x={-16}
                        y={4}
                        textAnchor="end"
                        fill="#f8fafc"
                        fontSize={12}
                        fontWeight={700}
                        fontFamily="Overpass, sans-serif"
                      >
                        {st.shortName}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Player Live Vehicle Beacon */}
              <g transform={`translate(${hud.playerX}, ${hud.playerZ}) rotate(${headingDeg})`}>
                <circle r={isNetwork ? 72 : 15} fill="#fbbf24" opacity={0.22} />
                <polygon
                  points={isNetwork ? '0,-88 58,52 0,24 -58,52' : '0,-18 12,12 0,6 -12,12'}
                  fill="#fbbf24"
                  stroke="#0f172a"
                  strokeWidth={isNetwork ? 12 : 2.5}
                />
              </g>
            </svg>

            {/* Map Legend Footer */}
            <div className="px-4 py-2 bg-[#0e1620] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500 border border-white" /> Bus Station
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white" /> Served Stop
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-2 rounded-sm bg-emerald-800 border border-emerald-400/50" /> Auckland Bus Lanes
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Signal Lights
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Navigation className="w-3 h-3 text-amber-300" /> Your Vehicle
                </span>
              </div>
              <span className="text-slate-400">Up = South SH 1 · Right = East SH 29</span>
            </div>
          </div>

          {/* Right Sidebar: Bus Station Directory & Direct Dispatch */}
          <div className="lg:col-span-4 bg-[#0d151e] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col min-h-0">
            <div className="p-3.5 border-b border-white/10 flex items-center justify-between">
              <div>
                <div className="font-highway text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Coach Bus Network · {hud.visitedStationIds.length} / {BUS_STATIONS.length} Served
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Select a stop to inspect or dispatch your bus directly there
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {geom.stations.map((st, idx) => {
                const isVisited = visitedSet.has(st.id);
                const isSelected = selectedStation.id === st.id;
                const distM = Math.round(Math.hypot(hud.playerX - st.bayX, hud.playerZ - st.bayZ));
                return (
                  <div
                    key={st.id}
                    onClick={() => focusStation(st)}
                    className={`p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#172636] border-amber-300/70'
                        : 'bg-[#111b25] border-white/8 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-highway font-extrabold shrink-0 ${
                            isVisited ? 'bg-emerald-500 text-slate-950' : 'bg-sky-600 text-white'
                          }`}
                        >
                          {isVisited ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-highway text-xs font-bold text-white truncate">{st.name}</div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                            <span>{st.city}</span>
                            <span aria-hidden="true">·</span>
                            <span>{st.route.toUpperCase()}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{(distM / 1000).toFixed(2)} km away</span>
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToStation(st.id);
                          onClose();
                        }}
                        className="px-2 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-highway font-extrabold uppercase tracking-wide shrink-0 cursor-pointer"
                      >
                        Drive Here
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedStation && (
              <div className="p-3 bg-[#101a24] border-t border-white/10 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-sky-400" /> Selected Stop
                  </div>
                  <div className="font-highway text-xs font-bold text-white truncate">{selectedStation.name}</div>
                </div>
                <button
                  onClick={() => {
                    onJumpToStation(selectedStation.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-highway font-extrabold uppercase tracking-wider cursor-pointer shrink-0"
                >
                  <Bus className="w-3.5 h-3.5" />
                  <span>Dispatch Bus</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
