import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Volume2,
  VolumeX,
  Sun,
  CloudRain,
  Snowflake,
  Gauge,
  Waves,
  Car,
  Lightbulb,
  Settings,
  Home,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  X,
  ArrowRight,
  MapPin,
  Eye,
  Monitor,
  SlidersHorizontal,
  Bus,
  Map as MapIcon,
  Users,
  CheckCircle2,
} from 'lucide-react';
import { createDrivingSim, type SimController } from './sim/engine';
import {
  CAR_PAINTS,
  GRAPHIC_MODES,
  VEHICLE_OPTIONS,
  type GearMode,
  type HudSnapshot,
  type InputMode,
  type RouteSectionId,
  type WeatherMode,
} from './sim/types';
import {
  BUS_STATIONS,
  HAMILTON_START,
  ROUNDABOUT_S,
  SH1_LENGTH,
  SH29_LENGTH,
  TAURANGA_CITY_START,
  TAURIKO_START,
} from './sim/worldMath';
import { CityMinimap, RouteAtlasModal } from './components/CityRouteMap';

const INITIAL_HUD: HudSnapshot = {
  started: false,
  finished: false,
  roadClosed: false,
  route: 'sh1',
  highwayLabel: 'SH 1',
  speedKmh: 0,
  gear: 'D1',
  gearMode: 'D',
  inputMode: 'arrows',
  vehicleKind: 'car',
  s: 25,
  distanceKm: 0.02,
  totalKm: SH1_LENGTH / 1000,
  elapsedSec: 0,
  locationName: 'Auckland City Centre',
  speedLimit: 30,
  onShoulder: false,
  headlightsOn: false,
  indicator: 'off',
  indicatorOn: false,
  cruiseControl: false,
  cameraMode: 'chase',
  graphicMode: 'normal',
  weather: 'sunny',
  gradeId: 'west-coast',
  rainIntensity: 0.78,
  planarReflection: true,
  audioEnabled: false,
  trafficEnabled: true,
  paintId: 'slate',
  controlsOpen: true,
  busMode: false,
  visitedStationIds: [],
  busPassengers: 14,
  activeStationId: null,
  activeStationName: null,
  activeStationDistM: null,
  stationDwellProgress: 0,
  nextStationId: BUS_STATIONS[0].id,
  nextStationName: BUS_STATIONS[0].name,
  nextStationDistM: 13,
  playerX: -2.72,
  playerZ: -25,
  playerHeading: 0,
  sirenOn: false,
};

const WEATHER_MODES: { id: WeatherMode; label: string }[] = [
  { id: 'sunny', label: 'Sunny' },
  { id: 'rainy', label: 'Rainy' },
  { id: 'snow', label: 'Snow' },
];

const GEAR_ORDER: GearMode[] = ['P', 'R', 'N', 'D', 'S'];

const INPUT_MODES: { id: InputMode; label: string; hint: string }[] = [
  { id: 'arrows', label: 'Arrow Keys', hint: '↑ ↓ ← →' },
  { id: 'wasd', label: 'WASD', hint: 'W S A D' },
  { id: 'wheel', label: 'Steering Wheel', hint: 'On-screen / USB' },
];

const SPAWN_LOCATIONS: { id: RouteSectionId; name: string; route: string; tag: string; primary?: boolean }[] = [
  { id: 'auckland', name: 'Auckland CBD', route: 'SH 1', tag: '0.0 km · 4-Lane Bus Lanes', primary: true },
  { id: 'hamilton', name: 'Hamilton', route: 'SH 1', tag: '3.7 km · Expy Ends 60' },
  { id: 'roundabout', name: 'Roundabout', route: 'SH 1 / 29', tag: '4.2 km · Highway Split' },
  { id: 'taupo', name: 'Taupō', route: 'SH 1', tag: '7.5 km · Lakefront End' },
  { id: 'tauriko', name: 'Tauriko', route: 'SH 29', tag: 'Kaimai Descent · Gateway' },
  { id: 'tauranga', name: 'Tauranga City', route: 'SH 29', tag: 'Waterfront · Road Closed' },
];

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function SteeringWheelControl({ onSteer }: { onSteer: (val: number) => void }) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const startAngleRef = useRef(0);
  const [angleDeg, setAngleDeg] = useState(0);

  const getPointerAngle = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    startAngleRef.current = getPointerAngle(e.clientX, e.clientY) - angleDeg;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    let next = getPointerAngle(e.clientX, e.clientY) - startAngleRef.current;
    while (next > 180) next -= 360;
    while (next < -180) next += 360;
    const clamped = Math.max(-135, Math.min(135, next));
    setAngleDeg(clamped);
    onSteer(-clamped / 135);
  };

  const release = () => {
    draggingRef.current = false;
    setAngleDeg(0);
    onSteer(0);
  };

  return (
    <div
      ref={wheelRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={release}
      onPointerCancel={release}
      className="fixed bottom-16 left-16 z-20 w-32 h-32 touch-none select-none cursor-grab active:cursor-grabbing"
      aria-label="Steering wheel"
    >
      <svg
        viewBox="0 0 120 120"
        className="w-full h-full drop-shadow-xl"
        style={{ transform: `rotate(${angleDeg}deg)`, transition: draggingRef.current ? 'none' : 'transform 140ms ease-out' }}
      >
        <circle cx="60" cy="60" r="50" fill="none" stroke="#11161c" strokeWidth="14" />
        <circle cx="60" cy="60" r="50" fill="none" stroke="#36414d" strokeWidth="9" />
        <rect x="55" y="5" width="10" height="10" rx="2" fill="#f5c52b" />
        <path d="M18 62 L46 62 M74 62 L102 62 M60 72 L60 104" stroke="#2c3540" strokeWidth="10" strokeLinecap="round" />
        <circle cx="60" cy="60" r="16" fill="#182028" stroke="#475569" strokeWidth="2.5" />
        <text x="60" y="64" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontWeight="700" fontFamily="Overpass, sans-serif">
          SH 1
        </text>
      </svg>
    </div>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<SimController | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    if (!mountRef.current) return;
    const controller = createDrivingSim(
      mountRef.current,
      (snap) => setHud(snap),
      (err) => setWebglError(err),
    );
    simRef.current = controller;
    return () => {
      controller.dispose();
      simRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') {
        setMapOpen((prev) => !prev);
      } else if (e.code === 'Escape') {
        setMapOpen(false);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  const activeTotal = hud.route === 'sh29' ? SH29_LENGTH : SH1_LENGTH;
  const progressPct = Math.min(100, Math.max(0, (hud.s / activeTotal) * 100));
  const hamiltonPct = (HAMILTON_START / SH1_LENGTH) * 100;
  const roundaboutPct = (ROUNDABOUT_S / SH1_LENGTH) * 100;
  const taurikoPct = (TAURIKO_START / SH29_LENGTH) * 100;
  const taurangaCityPct = (TAURANGA_CITY_START / SH29_LENGTH) * 100;

  const activeVehicle = VEHICLE_OPTIONS.find((v) => v.id === hud.vehicleKind) ?? VEHICLE_OPTIONS[0];
  const activeGraphic = GRAPHIC_MODES.find((g) => g.id === hud.graphicMode) ?? GRAPHIC_MODES[0];

  if (webglError) {
    return (
      <div className="w-screen h-screen bg-[#0c1116] text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-3">
          <h1 className="font-highway text-3xl font-bold tracking-wide">SH 1 — Auckland to Taupō &amp; Tauranga</h1>
          <p className="text-sm text-slate-400">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0c1116] text-slate-100">
      {/* Isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top subtle scrim for crisp unboxed HUD contrast */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 to-transparent z-10" />

      {/* ==================== RELAXED WEBSITE HOMEPAGE (HIGHWAY GOTHIC + RALEWAY) ==================== */}
      {!hud.started && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between overflow-y-auto bg-gradient-to-br from-[#0e1b26]/92 via-[#122532]/76 to-[#10211c]/92 pointer-events-auto font-homepage">
          {/* Subtle highway lane & topographic website backdrop */}
          <svg
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 w-full h-full opacity-15"
            preserveAspectRatio="none"
          >
            <defs>
              <pattern id="homeRoadGrid" width="80" height="80" patternUnits="userSpaceOnUse">
                <path d="M 80 0 L 0 0 0 80" fill="none" stroke="#93c5fd" strokeWidth="0.6" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#homeRoadGrid)" />
            <path d="M -50 760 C 340 520, 620 620, 1280 280" fill="none" stroke="#facc15" strokeWidth="3" strokeDasharray="16 14" />
            <path d="M -50 778 C 340 538, 620 638, 1280 298" fill="none" stroke="#ffffff" strokeWidth="2" />
          </svg>

          {/* Website Top Navigation Bar */}
          <header className="relative z-10 w-full px-6 md:px-12 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/12 bg-[#0b151e]/90">
            <div className="flex items-center gap-3.5">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-highway text-base md:text-lg font-extrabold tracking-[0.12em] uppercase text-white leading-none">
                    Aotearoa Drive
                  </span>
                  <span className="font-highway text-[10px] font-bold tracking-[0.1em] text-amber-300 border border-amber-300/45 bg-amber-400/12 px-2 py-0.5 rounded leading-none">
                    V. Alpha 1.0
                  </span>
                </div>
                <div className="text-xs font-medium text-slate-300/85 mt-0.5 hidden sm:block">
                  North Island Highway &amp; Coach Transit Portal
                </div>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-2">
              <div className="hidden xl:flex items-center gap-2.5 mr-2 text-xs text-slate-300 bg-white/5 px-3 py-1.5 rounded-lg border border-white/10">
                <span className="font-semibold text-white">{activeVehicle.label}</span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="text-sky-300">{activeGraphic.label}</span>
              </div>

              <button
                onClick={() => setSettingsOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  settingsOpen
                    ? 'bg-white text-slate-950 border-white'
                    : 'bg-[#131f2a] border-white/20 text-slate-100 hover:bg-[#1b2b39]'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Settings</span>
              </button>

              <button
                onClick={() => {
                  setSettingsOpen(false);
                  simRef.current?.jumpToSection('auckland');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold rounded-lg bg-amber-400 text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer font-highway tracking-wider uppercase"
              >
                <span>Drive from Auckland</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </header>

          {/* Main Relaxed Website Body */}
          <main className="relative z-10 w-full max-w-7xl mx-auto px-6 md:px-10 py-6 space-y-6 my-auto">
            {/* Hero Row: Relaxed Copy & Primary Driving CTAs */}
            <div className="max-w-4xl space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#f2c11d] text-slate-950 border-2 border-slate-950 font-highway text-[11px] font-extrabold uppercase tracking-wider shadow">
                <span>AUCKLAND → WAIKATO EXPY → HAMILTON → TAUPŌ / TAURANGA</span>
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.06] text-white">
                Relaxed Open-Road Driving &amp; City Bus Routes
              </h1>
              <p className="text-sm sm:text-base text-slate-200/90 leading-relaxed font-normal">
                Cruise gently from Auckland City Centre’s four-lane streets and bus lanes down the Waikato Expressway to Hamilton, Taupō lakefront, and over the Kaimai Range into Tauranga — or hop into Coach Bus Mode to serve 10 regional stations at your own pace.
              </p>

              {/* Primary Hero CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  onClick={() => {
                    setSettingsOpen(false);
                    simRef.current?.jumpToSection('auckland');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-highway text-sm font-extrabold uppercase tracking-wider shadow-lg cursor-pointer transition-colors"
                >
                  <span>Drive From Auckland</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  onClick={() => setMapOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#11212c] hover:bg-[#193040] border border-white/25 text-slate-100 text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
                >
                  <MapIcon className="w-4 h-4 text-emerald-300" />
                  <span>Inspect City &amp; Route Maps</span>
                </button>
              </div>
            </div>

            {/* Bottom Two-Column Highway Signboard Cards: Destinations + Garage & Graphics */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Green NZ Highway Destination Signs */}
              <div className="lg:col-span-7 bg-[#0d1822]/95 border border-white/15 rounded-2xl p-4 space-y-3 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span className="font-highway text-xs font-extrabold uppercase tracking-[0.14em] text-slate-200 flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-emerald-400" /> Choose Highway Departure Sign
                  </span>
                  <span className="text-xs text-slate-400 hidden sm:inline">
                    6 Drivable Cities &amp; Interchanges
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {SPAWN_LOCATIONS.map((loc) => (
                    <button
                      key={loc.id}
                      onClick={() => {
                        setSettingsOpen(false);
                        simRef.current?.jumpToSection(loc.id);
                      }}
                      className={`group px-3.5 py-2.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                        loc.primary
                          ? 'bg-[#125433] border-white text-white hover:bg-[#16663e]'
                          : 'bg-[#103828] border-white/55 text-white hover:border-white hover:bg-[#134631]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-highway text-xs sm:text-sm font-extrabold tracking-wide uppercase">
                          {loc.name}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-amber-300 transition-transform group-hover:translate-x-0.5 shrink-0" />
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="font-highway text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/35 text-emerald-100">
                          {loc.route}
                        </span>
                        <span className="text-[10px] text-emerald-100/85 truncate">{loc.tag}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Garage & Relaxed Display Controls */}
              <div className="lg:col-span-5 bg-[#0d1822]/95 border border-white/15 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-2xl">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-highway text-xs font-extrabold uppercase tracking-[0.14em] text-slate-200 flex items-center gap-2">
                      <Car className="w-4 h-4 text-amber-300" /> Vehicle Fleet
                    </span>
                    <div className="flex items-center gap-1.5">
                      {CAR_PAINTS.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => simRef.current?.setCarPaint(p.id)}
                          title={`${p.label} paint`}
                          aria-label={`${p.label} paint`}
                          className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${
                            hud.paintId === p.id ? 'ring-2 ring-white scale-115' : 'opacity-75 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: p.hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {VEHICLE_OPTIONS.map((v) => {
                      const active = hud.vehicleKind === v.id;
                      return (
                        <button
                          key={v.id}
                          onClick={() => simRef.current?.setVehicleKind(v.id)}
                          className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-100 text-slate-950 border-white font-bold'
                              : 'bg-[#13202c] border-white/12 text-slate-200 hover:bg-[#1a2b3b]'
                          }`}
                        >
                          <div className="text-[11px] font-bold truncate">{v.label}</div>
                          <div className={`text-[10px] font-highway ${active ? 'text-slate-600' : 'text-amber-300/90'}`}>
                            {v.topSpeed}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="font-highway text-xs font-extrabold uppercase tracking-[0.14em] text-slate-200 flex items-center gap-2">
                      <Monitor className="w-3.5 h-3.5 text-sky-300" /> Visual Mode
                    </span>
                    <button
                      onClick={() => setSettingsOpen(true)}
                      className="text-xs font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      All Settings →
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {GRAPHIC_MODES.map((gm) => {
                      const active = hud.graphicMode === gm.id;
                      return (
                        <button
                          key={gm.id}
                          onClick={() => simRef.current?.setGraphicMode(gm.id)}
                          title={gm.hint}
                          className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-300 text-slate-950 border-amber-200 font-bold'
                              : 'bg-[#13202c] border-white/12 text-slate-200 hover:bg-[#1a2b3b]'
                          }`}
                        >
                          <div className="text-[11px] font-bold">{gm.label}</div>
                          <div className={`text-[9px] truncate ${active ? 'text-slate-800' : 'text-slate-400'}`}>{gm.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </main>

          {/* Calm Website Footer */}
          <footer className="relative z-10 w-full px-6 md:px-12 py-3 border-t border-white/10 bg-[#0a131b]/85 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>Controls: Arrows / WASD · Q / E Indicators · M Route Map · C Camera · L Headlights</span>
            <span className="font-highway tracking-wider text-slate-300">NZTA HIGHWAY GOTHIC &amp; RALEWAY EDITION</span>
          </footer>

          {/* Homepage Settings Modal */}
          {settingsOpen && (
            <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/60 pointer-events-auto">
              <div className="w-full max-w-2xl bg-[#0c141d] border border-white/15 rounded-xl p-6 shadow-2xl space-y-5 font-homepage max-h-[86vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <SlidersHorizontal className="w-4 h-4 text-amber-300" />
                    <h2 className="font-highway text-base font-extrabold tracking-wider uppercase text-white">
                      Drive &amp; Display Settings
                    </h2>
                  </div>
                  <button
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Close Settings"
                    className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Vehicle Chooser */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <Car className="w-3.5 h-3.5 text-amber-300" /> Choose Vehicle
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-400">Paint</span>
                      {CAR_PAINTS.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => simRef.current?.setCarPaint(p.id)}
                          title={`${p.label} paint`}
                          aria-label={`${p.label} paint`}
                          className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                            hud.paintId === p.id ? 'ring-2 ring-white scale-115' : 'opacity-75 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: p.hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {VEHICLE_OPTIONS.map((v) => {
                      const active = hud.vehicleKind === v.id;
                      return (
                        <button
                          key={v.id}
                          onClick={() => simRef.current?.setVehicleKind(v.id)}
                          className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-100 text-slate-950 border-white'
                              : 'bg-[#121c26] border-white/10 text-slate-100 hover:border-white/25 hover:bg-[#172432]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold">{v.label}</span>
                            <span className={`text-[11px] font-highway font-bold ${active ? 'text-slate-700' : 'text-amber-300'}`}>
                              {v.topSpeed}
                            </span>
                          </div>
                          <div className={`text-xs mt-0.5 ${active ? 'text-slate-700' : 'text-slate-400'}`}>
                            {v.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Graphic Mode Chooser */}
                <div className="space-y-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-sky-300" /> Graphics Camera Mode
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {GRAPHIC_MODES.map((gm) => {
                      const active = hud.graphicMode === gm.id;
                      return (
                        <button
                          key={gm.id}
                          onClick={() => simRef.current?.setGraphicMode(gm.id)}
                          className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-300 text-slate-950 border-amber-200'
                              : 'bg-[#121c26] border-white/10 text-slate-100 hover:border-white/25 hover:bg-[#172432]'
                          }`}
                        >
                          <div className="text-sm font-bold">{gm.label}</div>
                          <div className={`text-[11px] mt-0.5 ${active ? 'text-slate-800' : 'text-slate-400'}`}>
                            {gm.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Controls Chooser */}
                <div className="space-y-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-emerald-300" /> Driving Input
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {INPUT_MODES.map((im) => {
                      const active = hud.inputMode === im.id;
                      return (
                        <button
                          key={im.id}
                          onClick={() => simRef.current?.setInputMode(im.id)}
                          className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-100 text-slate-950 border-white'
                              : 'bg-[#121c26] border-white/10 text-slate-200 hover:border-white/25'
                          }`}
                        >
                          <div className="text-xs font-bold">{im.label}</div>
                          <div className={`text-[10px] mt-0.5 ${active ? 'text-slate-600' : 'text-slate-400'}`}>{im.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
                  <button
                    onClick={() => setSettingsOpen(false)}
                    className="px-4 py-2 text-xs font-semibold rounded-md bg-white/10 text-white hover:bg-white/15 cursor-pointer"
                  >
                    Done
                  </button>
                  <button
                    onClick={() => {
                      setSettingsOpen(false);
                      simRef.current?.jumpToSection('auckland');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold rounded-md bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer font-highway uppercase tracking-wider"
                  >
                    <span>Drive from Auckland</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== ACTIVE DRIVING HUD ==================== */}
      {hud.started && (
        <>
          {/* Top-Left: Home Button + Location + Active Highway + Bus Mode Card */}
          <div className="fixed top-5 left-6 z-20 space-y-2.5">
            <div className="flex items-center gap-3 hud-shadow">
              <button
                onClick={() => {
                  setSettingsOpen(false);
                  setMapOpen(false);
                  simRef.current?.goHome();
                }}
                title="Back to Homepage"
                aria-label="Back to Homepage"
                className="pointer-events-auto inline-flex items-center justify-center w-8 h-8 rounded-md bg-[#0e1318]/85 border border-white/20 text-slate-100 hover:bg-white hover:text-slate-950 transition-colors cursor-pointer shrink-0"
              >
                <Home className="w-4 h-4" />
              </button>
              <span className="pointer-events-none inline-flex items-center justify-center w-8 h-8 rounded-full bg-white text-slate-950 border-[3px] border-[#c82026] font-highway text-sm font-extrabold leading-none">
                {hud.speedLimit}
              </span>
              <div className="pointer-events-none">
                <div className="font-highway text-2xl font-bold leading-none tracking-wide text-white">
                  {hud.locationName}
                </div>
                <div className="text-xs text-slate-200/85 mt-0.5">
                  <span>{hud.highwayLabel}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{hud.onShoulder ? 'Gravel shoulder' : 'Keep left'}</span>
                </div>
              </div>
            </div>

            {hud.route === 'sh29' && hud.s >= TAURIKO_START - 120 && (
              <div className="text-[11px] text-slate-200/85 hud-shadow flex flex-wrap gap-x-2 gap-y-0.5 max-w-md pt-0.5">
                <span className={hud.s < TAURANGA_CITY_START ? 'text-amber-300 font-semibold' : 'text-slate-200/75'}>
                  Tauriko
                </span>
                <span className="text-slate-400/70" aria-hidden="true">·</span>
                <span className={hud.s >= TAURANGA_CITY_START ? 'text-amber-300 font-semibold' : 'text-slate-200/75'}>
                  City
                </span>
              </div>
            )}

            {/* Bus Mode Transit Signboard */}
            {hud.busMode && (
              <div className="pointer-events-auto w-72 bg-[#11314b]/95 border-2 border-sky-300/65 rounded-xl p-3 shadow-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-highway text-xs font-extrabold uppercase tracking-wider text-white">
                    <Bus className="w-3.5 h-3.5 text-amber-300" />
                    <span>Bus Mode</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] font-mono-num text-sky-100">
                    <span className="inline-flex items-center gap-1" title="Passengers onboard">
                      <Users className="w-3 h-3 text-amber-300" />
                      {hud.busPassengers}
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      {hud.visitedStationIds.length}/{BUS_STATIONS.length}
                    </span>
                  </div>
                </div>

                {hud.activeStationName ? (
                  <div className="bg-[#0b2133] border border-sky-400/40 rounded-lg p-2 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-highway font-bold text-amber-300 truncate">{hud.activeStationName}</span>
                      <span className="font-mono-num text-[11px] text-sky-200 shrink-0 ml-2">
                        {hud.activeStationDistM ?? 0} m
                      </span>
                    </div>
                    {hud.visitedStationIds.includes(hud.activeStationId ?? '') ? (
                      <div className="text-[11px] text-emerald-300 font-semibold">
                        Stop served — free to depart when ready
                      </div>
                    ) : hud.stationDwellProgress > 0.02 ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-sky-200">
                          <span>Boarding passengers...</span>
                          <span className="font-mono-num">{Math.round(hud.stationDwellProgress * 100)}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full bg-emerald-400 transition-all duration-75"
                            style={{ width: `${Math.round(hud.stationDwellProgress * 100)}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-200">
                        Pull into yellow kerb bay &amp; come to a stop
                      </div>
                    )}
                  </div>
                ) : hud.nextStationName ? (
                  <div className="flex items-center justify-between text-xs bg-black/25 rounded-lg px-2.5 py-1.5">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-sky-200/80">Next Stop</div>
                      <div className="font-highway font-bold text-white truncate">{hud.nextStationName}</div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <div className="font-mono-num font-bold text-amber-300">
                        {(hud.nextStationDistM ?? 0) >= 1000
                          ? `${((hud.nextStationDistM ?? 0) / 1000).toFixed(2)} km`
                          : `${hud.nextStationDistM ?? 0} m`}
                      </div>
                      <button
                        onClick={() => setMapOpen(true)}
                        className="text-[10px] text-sky-300 hover:text-white underline cursor-pointer"
                      >
                        View Map
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Left-Side PRNDS Gear Selector */}
          <div
            className="fixed left-5 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-1 bg-[#0e1318]/88 border border-white/15 rounded-lg p-1.5 shadow-xl"
            aria-label="Gear selector"
          >
            {GEAR_ORDER.map((g) => {
              const active = hud.gearMode === g;
              const activeClass =
                g === 'P'
                  ? 'bg-[#c82026] text-white'
                  : g === 'R'
                    ? 'bg-amber-400 text-slate-950'
                    : g === 'S'
                      ? 'bg-amber-300 text-slate-950'
                      : 'bg-slate-100 text-slate-950';
              return (
                <button
                  key={g}
                  onClick={() => simRef.current?.setGearMode(g)}
                  className={`w-9 h-9 rounded-md font-highway text-base font-extrabold leading-none transition-colors cursor-pointer ${
                    active ? activeClass : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                  aria-pressed={active}
                  title={`Gear ${g}`}
                >
                  {g}
                </button>
              );
            })}
          </div>

          {/* Top-Right: Speedometer & Route Progress */}
          <div className="fixed top-5 right-7 z-20 pointer-events-none text-right">
            <div className="flex items-center justify-end gap-2 hud-shadow whitespace-nowrap">
              {/* Blinking Dashboard Indicator Arrows */}
              <div className="flex items-center gap-1 mr-1">
                <ChevronLeft
                  className={`w-6 h-6 transition-colors ${
                    hud.indicatorOn && (hud.indicator === 'left' || hud.indicator === 'hazard')
                      ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                      : 'text-white/15'
                  }`}
                />
                <ChevronRight
                  className={`w-6 h-6 transition-colors ${
                    hud.indicatorOn && (hud.indicator === 'right' || hud.indicator === 'hazard')
                      ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                      : 'text-white/15'
                  }`}
                />
              </div>
              <span className="font-highway text-4xl md:text-5xl font-bold leading-none tracking-tight text-white tabular-nums">
                {hud.speedKmh}
              </span>
              <div className="text-left leading-tight">
                <div className="text-[11px] text-slate-300/90">km/h</div>
                <div className="font-mono-num text-xs text-amber-300 font-semibold">{hud.gear}</div>
              </div>
            </div>

            <div className="mt-1.5 flex items-center justify-end gap-2 text-[11px] md:text-xs text-slate-200/85 font-mono-num hud-shadow whitespace-nowrap">
              <span>{hud.distanceKm.toFixed(1)} / {hud.totalKm.toFixed(1)} km</span>
              <span className="text-slate-400/70" aria-hidden="true">·</span>
              <span>{formatTime(hud.elapsedSec)}</span>
            </div>

            <div className="mt-1.5 w-44 ml-auto h-[3px] bg-white/20 rounded-full relative overflow-hidden">
              {hud.route === 'sh29' ? (
                <>
                  <div className="absolute top-0 bottom-0 bg-amber-300/60" style={{ left: `${taurikoPct}%`, width: `${taurangaCityPct - taurikoPct}%` }} title="Tauriko" />
                  <div className="absolute top-0 bottom-0 bg-sky-300/75" style={{ left: `${taurangaCityPct}%`, width: `${100 - taurangaCityPct}%` }} title="Tauranga City" />
                </>
              ) : (
                <>
                  <div className="absolute top-0 bottom-0 w-1 bg-amber-300/80" style={{ left: `${hamiltonPct}%` }} title="Hamilton" />
                  <div className="absolute top-0 bottom-0 w-1.5 bg-emerald-300/85" style={{ left: `${roundaboutPct}%` }} title="Expressway Ends Roundabout" />
                </>
              )}
              <div
                className="absolute top-0 bottom-0 left-0 bg-white"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Live Street & City Minimap (positioned clear of Wheel pedals) */}
          <CityMinimap
            hud={hud}
            onOpenAtlas={() => setMapOpen(true)}
            className={`fixed ${hud.inputMode === 'wheel' ? 'top-28 right-7' : 'bottom-20 right-6'}`}
          />

          {/* On-Screen Steering Wheel & Pedals (Wheel mode only) */}
          {hud.inputMode === 'wheel' && (
            <>
              <SteeringWheelControl onSteer={(val) => simRef.current?.setWheelSteer(val)} />
              <div className="fixed bottom-16 right-6 z-20 flex items-end gap-3 touch-none select-none">
                <button
                  onPointerDown={() => simRef.current?.setTouchInput({ brake: true })}
                  onPointerUp={() => simRef.current?.setTouchInput({ brake: false })}
                  onPointerLeave={() => simRef.current?.setTouchInput({ brake: false })}
                  onPointerCancel={() => simRef.current?.setTouchInput({ brake: false })}
                  className="w-14 h-16 rounded-md bg-[#182028]/90 border border-white/20 text-[11px] font-highway font-bold tracking-wide text-slate-200 active:bg-rose-600/80 active:text-white cursor-pointer"
                >
                  BRK
                </button>
                <button
                  onPointerDown={() => simRef.current?.setTouchInput({ throttle: true })}
                  onPointerUp={() => simRef.current?.setTouchInput({ throttle: false })}
                  onPointerLeave={() => simRef.current?.setTouchInput({ throttle: false })}
                  onPointerCancel={() => simRef.current?.setTouchInput({ throttle: false })}
                  className="w-14 h-24 rounded-md bg-[#182028]/90 border border-white/20 text-[11px] font-highway font-bold tracking-wide text-amber-200 active:bg-amber-400 active:text-slate-950 cursor-pointer"
                >
                  GAS
                </button>
              </div>
            </>
          )}

          {/* Road Closed Notice (Taupō or Tauranga Waterfront) */}
          {hud.roadClosed && !hud.finished && (
            <div className="fixed top-1/4 left-1/2 -translate-x-1/2 z-30 bg-[#7a171b]/95 border-2 border-white/80 rounded-lg px-7 py-4 text-center space-y-2 shadow-2xl">
              <div className="font-highway text-xs font-bold tracking-wider uppercase text-amber-200">
                {hud.highwayLabel} · {hud.locationName}
              </div>
              <h2 className="font-highway text-3xl font-extrabold text-white tracking-wide">ROAD CLOSED</h2>
              <p className="text-xs text-slate-100/90 max-w-xs">
                {hud.route === 'sh29'
                  ? 'You have reached the end of Tauranga waterfront. Turn back or open the Route Map to continue.'
                  : 'You cannot drive further south past Taupō. Turn back to the roundabout and take SH 29 right to Tauranga.'}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  onClick={() => simRef.current?.jumpToSection('roundabout')}
                  className="px-4 py-1.5 text-xs font-semibold rounded-md bg-white text-slate-950 hover:bg-slate-100 cursor-pointer"
                >
                  Back to Roundabout
                </button>
                <button
                  onClick={() => setMapOpen(true)}
                  className="px-4 py-1.5 text-xs font-semibold rounded-md bg-[#125433] border border-white/50 text-white hover:bg-[#176840] cursor-pointer"
                >
                  Route Map
                </button>
              </div>
            </div>
          )}

          {/* Arrival Banner (Tauranga City Waterfront) */}
          {hud.finished && (
            <div className="fixed top-1/3 left-1/2 -translate-x-1/2 z-30 bg-[#10161d]/95 border border-white/15 rounded-lg px-7 py-5 text-center space-y-3 shadow-2xl">
              <div className="text-xs text-amber-300 tracking-wide">SH 29 · Tauranga (Tauriko &amp; City)</div>
              <h2 className="font-highway text-4xl font-bold text-white">Welcome to Tauranga</h2>
              <div className="text-xs text-slate-300 font-mono-num">
                {formatTime(hud.elapsedSec)} elapsed
              </div>
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  onClick={() => simRef.current?.jumpToSection('auckland')}
                  className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-100 text-slate-950 hover:bg-white cursor-pointer"
                >
                  Drive from Auckland
                </button>
                <button
                  onClick={() => simRef.current?.jumpToSection('taupo')}
                  className="px-4 py-2 text-xs font-medium rounded-md border border-white/20 text-slate-100 hover:bg-white/10 cursor-pointer"
                >
                  Visit Taupō
                </button>
              </div>
            </div>
          )}

          {/* Minimal Bottom Control Dock (Zero backdrop-filter over WebGL!) */}
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[96vw]">
            {/* Settings Popover: Controls + Vehicles + Graphics */}
            {settingsOpen && hud.controlsOpen && (
              <div className="mb-2 bg-[#0e1318]/96 border border-white/15 rounded-xl p-3.5 shadow-2xl w-80 space-y-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wider uppercase text-slate-400">
                    Graphics Mode
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {GRAPHIC_MODES.map((gm) => {
                      const active = hud.graphicMode === gm.id;
                      return (
                        <button
                          key={gm.id}
                          onClick={() => simRef.current?.setGraphicMode(gm.id)}
                          title={gm.hint}
                          className={`px-2 py-1.5 rounded-md text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-300 text-slate-950 font-semibold'
                              : 'bg-white/5 text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <div className="text-[11px] font-bold">{gm.label}</div>
                          <div className={`text-[9px] truncate ${active ? 'text-slate-800' : 'text-slate-400'}`}>
                            {gm.id === 'relaxed' ? 'Eye comfort' : gm.id === 'retro' ? 'B&W cam' : 'Full detail'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wider uppercase text-slate-400">
                    Vehicle
                  </div>
                  <div className="grid grid-cols-2 gap-1 max-h-48 overflow-y-auto pr-0.5">
                    {VEHICLE_OPTIONS.map((v) => {
                      const active = hud.vehicleKind === v.id;
                      return (
                        <button
                          key={v.id}
                          onClick={() => simRef.current?.setVehicleKind(v.id)}
                          className={`px-2.5 py-1.5 rounded-md text-left text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-100 text-slate-950 font-semibold'
                              : 'bg-white/5 text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <div>{v.label}</div>
                          <div className={`text-[10px] ${active ? 'text-slate-600' : 'text-slate-400'}`}>{v.topSpeed}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wider uppercase text-slate-400">
                    Driving Controls
                  </div>
                  <div className="flex flex-col gap-1">
                    {INPUT_MODES.map((im) => {
                      const active = hud.inputMode === im.id;
                      return (
                        <button
                          key={im.id}
                          onClick={() => {
                            simRef.current?.setInputMode(im.id);
                            setSettingsOpen(false);
                          }}
                          className={`flex items-center justify-between px-3 py-1.5 rounded-md text-left text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-100 text-slate-950 font-semibold'
                              : 'text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <span>{im.label}</span>
                          <span className={`text-[10px] ${active ? 'text-slate-700' : 'text-slate-400'}`}>
                            {im.hint}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <button
              onClick={() => {
                if (hud.controlsOpen) setSettingsOpen(false);
                simRef.current?.setControlsOpen(!hud.controlsOpen);
              }}
              className="mb-1.5 flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium text-slate-200 bg-[#0e1318]/85 border border-white/15 rounded-md hover:bg-[#182029] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {hud.controlsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span>{hud.controlsOpen ? 'Hide Controls' : 'Show Controls'}</span>
            </button>

            {hud.controlsOpen && (
              <div className="bg-[#0e1318]/90 border border-white/15 rounded-lg px-3.5 py-2 shadow-2xl flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2">
                {/* Weather Mode: Sunny / Rainy / Snow */}
                <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-md">
                  {WEATHER_MODES.map((wm) => (
                    <button
                      key={wm.id}
                      onClick={() => simRef.current?.setWeather(wm.id)}
                      className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        hud.weather === wm.id
                          ? wm.id === 'sunny'
                            ? 'bg-amber-300 text-slate-950'
                            : wm.id === 'snow'
                              ? 'bg-sky-100 text-slate-950'
                              : 'bg-sky-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {wm.id === 'sunny' && <Sun className="w-3 h-3" />}
                      {wm.id === 'rainy' && <CloudRain className="w-3 h-3" />}
                      {wm.id === 'snow' && <Snowflake className="w-3 h-3" />}
                      <span>{wm.label}</span>
                    </button>
                  ))}
                </div>

                <div className="h-4 w-px bg-white/15 hidden sm:block" />

                {/* Feature Toggles */}
                <div className="flex items-center flex-wrap gap-1.5">
                  <button
                    onClick={() => simRef.current?.setBusMode(!hud.busMode, false)}
                    title="Toggle Bus Mode (Drive Coach Bus from stop to stop)"
                    className={`flex items-center gap-1 px-2 py-1 text-xs font-bold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 font-highway ${
                      hud.busMode
                        ? 'bg-[#1b4768] border-sky-300/75 text-white'
                        : 'border-white/15 text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Bus className="w-3.5 h-3.5 text-amber-300" />
                    <span>Bus Mode</span>
                  </button>

                  <button
                    onClick={() => setMapOpen(true)}
                    title="Open City & Bus Route Map (M)"
                    className={`flex items-center gap-1 px-2 py-1 text-xs font-bold rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 font-highway ${
                      mapOpen
                        ? 'bg-[#125433] border-white text-white'
                        : 'border-white/15 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <MapIcon className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Map</span>
                  </button>

                  <button
                    onClick={() => simRef.current?.setPlanarReflection(!hud.planarReflection)}
                    title="Toggle Planar Wet-Road Reflections"
                    className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      hud.planarReflection
                        ? 'bg-sky-400/20 border-sky-300/40 text-sky-200'
                        : 'border-white/15 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Waves className="w-3.5 h-3.5" />
                    <span>Reflect</span>
                  </button>

                  <button
                    onClick={() => simRef.current?.setCruiseControl(!hud.cruiseControl)}
                    title="Toggle Cruise Control (T)"
                    className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      hud.cruiseControl
                        ? 'bg-amber-300/20 border-amber-300/45 text-amber-200'
                        : 'border-white/15 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    <span>Cruise</span>
                  </button>

                  {/* Turn Indicators & Hazards (Q / Z / E) */}
                  <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-md border border-white/10">
                    <button
                      onClick={() => simRef.current?.toggleIndicator('left')}
                      title="Left Indicator (Q)"
                      aria-label="Left Indicator"
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        hud.indicator === 'left' || hud.indicator === 'hazard'
                          ? hud.indicatorOn
                            ? 'bg-emerald-400 text-slate-950'
                            : 'bg-emerald-400/25 text-emerald-200'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => simRef.current?.toggleIndicator('hazard')}
                      title="Hazard Lights (Z)"
                      aria-label="Hazard Lights"
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        hud.indicator === 'hazard'
                          ? hud.indicatorOn
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-amber-400/25 text-amber-200'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => simRef.current?.toggleIndicator('right')}
                      title="Right Indicator (E)"
                      aria-label="Right Indicator"
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        hud.indicator === 'right' || hud.indicator === 'hazard'
                          ? hud.indicatorOn
                            ? 'bg-emerald-400 text-slate-950'
                            : 'bg-emerald-400/25 text-emerald-200'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    onClick={() => simRef.current?.setHeadlights(!hud.headlightsOn)}
                    title="Toggle Headlights (L)"
                    className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      hud.headlightsOn
                        ? 'bg-white/15 border-white/30 text-slate-100'
                        : 'border-white/15 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => simRef.current?.setTrafficEnabled(!hud.trafficEnabled)}
                    title="Toggle Oncoming Traffic"
                    className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      hud.trafficEnabled
                        ? 'bg-white/15 border-white/30 text-slate-100'
                        : 'border-white/15 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Car className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => simRef.current?.setAudioEnabled(!hud.audioEnabled)}
                    title="Toggle Rain & Engine Audio"
                    className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      hud.audioEnabled
                        ? 'bg-white/15 border-white/30 text-slate-100'
                        : 'border-white/15 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {hud.audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    onClick={() => setSettingsOpen((prev) => !prev)}
                    title="Settings (Vehicle, Graphics & Controls)"
                    className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      settingsOpen
                        ? 'bg-slate-100 border-slate-100 text-slate-950'
                        : 'border-white/15 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Settings</span>
                  </button>
                </div>

                {/* Car Paint Swatches */}
                <div className="flex items-center gap-1.5 pl-1">
                  {CAR_PAINTS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => simRef.current?.setCarPaint(p.id)}
                      title={`${p.label} paint`}
                      aria-label={`${p.label} paint`}
                      className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                        hud.paintId === p.id ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: p.hex }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Interactive Full City & Bus Route Atlas Modal (Accessible from Homepage or HUD via M) */}
      {mapOpen && (
        <RouteAtlasModal
          hud={hud}
          onClose={() => setMapOpen(false)}
          onJumpToStation={(stationId) => {
            setSettingsOpen(false);
            simRef.current?.jumpToStation(stationId);
          }}
          onEnableBusMode={() => {
            setSettingsOpen(false);
            simRef.current?.setBusMode(true, !hud.started);
          }}
        />
      )}
    </div>
  );
}
