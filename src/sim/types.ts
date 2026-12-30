export type CameraMode = 'chase' | 'hood' | 'cockpit';

export type WeatherMode = 'sunny' | 'rainy' | 'snow';

export type InputMode = 'arrows' | 'wasd' | 'wheel';

export type GearMode = 'P' | 'R' | 'N' | 'D' | 'S';

export type VehicleKind = 'car' | 'sport' | 'ute' | 'jeep' | 'lamborghini' | 'kia' | 'bus';

export type GraphicMode = 'normal' | 'relaxed' | 'retro';

export type IndicatorMode = 'off' | 'left' | 'right' | 'hazard';

export type ActiveRoute = 'sh1' | 'sh29' | 'roundabout';

export type ColorGradePresetId = 'west-coast' | 'overcast' | 'dusk' | 'clearing';

export type RouteSectionId = 'auckland' | 'hamilton' | 'roundabout' | 'taupo' | 'tauriko' | 'tauranga';

export type CarPaintId = 'slate' | 'forest' | 'silver' | 'burgundy';

export interface ColorGradePreset {
  id: ColorGradePresetId;
  label: string;
  exposure: number;
  contrast: number;
  saturation: number;
  lift: [number, number, number];
  gamma: [number, number, number];
  gain: [number, number, number];
  vignette: number;
  fogColor: string;
  fogDensity: number;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sunElevation: number;
  sunAzimuth: number;
  lampIntensity: number;
  cloudDensity: number;
}

export const COLOR_GRADE_PRESETS: Record<ColorGradePresetId, ColorGradePreset> = {
  'west-coast': {
    id: 'west-coast',
    label: 'West Coast',
    exposure: 1.06,
    contrast: 1.12,
    saturation: 0.88,
    lift: [-0.015, 0.002, 0.018],
    gamma: [0.97, 1.01, 1.02],
    gain: [1.01, 1.01, 0.99],
    vignette: 0.34,
    fogColor: '#6d7c86',
    fogDensity: 0.0038,
    skyTop: '#2c3a47',
    skyMid: '#566876',
    skyHorizon: '#8a99a3',
    sunColor: '#d7e2ec',
    sunIntensity: 1.45,
    hemiSky: '#7d92a3',
    hemiGround: '#2f3a2e',
    hemiIntensity: 1.05,
    sunElevation: 0.42,
    sunAzimuth: -0.65,
    lampIntensity: 1.1,
    cloudDensity: 0.78,
  },
  overcast: {
    id: 'overcast',
    label: 'Overcast',
    exposure: 1.12,
    contrast: 1.04,
    saturation: 0.96,
    lift: [0.0, 0.0, 0.006],
    gamma: [1.0, 1.0, 1.01],
    gain: [1.0, 1.01, 1.02],
    vignette: 0.22,
    fogColor: '#8d98a1',
    fogDensity: 0.0032,
    skyTop: '#4f5c68',
    skyMid: '#7c8a96',
    skyHorizon: '#adb8bf',
    sunColor: '#eef2f5',
    sunIntensity: 1.65,
    hemiSky: '#a8b7c4',
    hemiGround: '#3e4838',
    hemiIntensity: 1.25,
    sunElevation: 0.62,
    sunAzimuth: -0.35,
    lampIntensity: 0.65,
    cloudDensity: 0.62,
  },
  dusk: {
    id: 'dusk',
    label: 'Dusk',
    exposure: 0.95,
    contrast: 1.18,
    saturation: 0.92,
    lift: [-0.018, -0.008, 0.025],
    gamma: [0.94, 0.97, 1.04],
    gain: [1.08, 0.98, 0.94],
    vignette: 0.42,
    fogColor: '#2d3b4d',
    fogDensity: 0.0044,
    skyTop: '#131d2b',
    skyMid: '#2a394e',
    skyHorizon: '#635d66',
    sunColor: '#f0b891',
    sunIntensity: 0.95,
    hemiSky: '#435873',
    hemiGround: '#1a201b',
    hemiIntensity: 0.78,
    sunElevation: 0.14,
    sunAzimuth: -0.95,
    lampIntensity: 2.2,
    cloudDensity: 0.85,
  },
  clearing: {
    id: 'clearing',
    label: 'Clearing',
    exposure: 1.14,
    contrast: 1.09,
    saturation: 1.05,
    lift: [0.004, 0.002, -0.006],
    gamma: [1.02, 1.01, 0.98],
    gain: [1.07, 1.03, 0.94],
    vignette: 0.24,
    fogColor: '#989fa3',
    fogDensity: 0.0026,
    skyTop: '#3e5a78',
    skyMid: '#778d9f',
    skyHorizon: '#c8c3b8',
    sunColor: '#ffe0b3',
    sunIntensity: 2.2,
    hemiSky: '#98b4cc',
    hemiGround: '#4a5239',
    hemiIntensity: 1.1,
    sunElevation: 0.34,
    sunAzimuth: -0.55,
    lampIntensity: 0.45,
    cloudDensity: 0.45,
  },
};

export interface CarPaintOption {
  id: CarPaintId;
  label: string;
  hex: string;
}

export const CAR_PAINTS: CarPaintOption[] = [
  { id: 'slate', label: 'Slate', hex: '#314659' },
  { id: 'forest', label: 'Forest', hex: '#283f36' },
  { id: 'silver', label: 'Silver', hex: '#9aa3aa' },
  { id: 'burgundy', label: 'Oxblood', hex: '#5a262a' },
];

export interface VehicleOption {
  id: VehicleKind;
  label: string;
  subtitle: string;
  topSpeed: string;
}

export const VEHICLE_OPTIONS: VehicleOption[] = [
  { id: 'car', label: 'Touring Wagon', subtitle: 'Balanced AWD estate', topSpeed: '240 km/h' },
  { id: 'sport', label: 'GT Coupe', subtitle: 'Sharp handling & low stance', topSpeed: '240 km/h' },
  { id: 'ute', label: 'NZ Ute', subtitle: 'Double-cab highway utility', topSpeed: '220 km/h' },
  { id: 'jeep', label: 'Jeep', subtitle: 'Rugged 4x4 trail rig', topSpeed: '205 km/h' },
  { id: 'lamborghini', label: 'Lamborghini', subtitle: 'V12 wedge supercar', topSpeed: '325 km/h' },
  { id: 'kia', label: 'KIA', subtitle: 'Fastback EV GT cruiser', topSpeed: '245 km/h' },
  { id: 'bus', label: 'Coach Bus', subtitle: 'InterCity 3-axle cruiser', topSpeed: '140 km/h' },
];

export interface GraphicModeOption {
  id: GraphicMode;
  label: string;
  hint: string;
}

export const GRAPHIC_MODES: GraphicModeOption[] = [
  { id: 'normal', label: 'Normal', hint: 'Full lighting & reflections' },
  { id: 'relaxed', label: 'Relaxed', hint: 'Softer eye-comfort graphics' },
  { id: 'retro', label: 'Retro B&W', hint: 'Monochrome film camera' },
];

export interface RouteLandmark {
  s: number;
  name: string;
  speedLimit: number;
}

export interface WeatherConfig {
  id: WeatherMode;
  label: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  cloudDensity: number;
  lampFactor: number;
  snowLineOffset: number;
  sunElevation: number;
}

export const WEATHER_CONFIGS: Record<WeatherMode, WeatherConfig> = {
  sunny: {
    id: 'sunny',
    label: 'Sunny',
    skyTop: '#2f65a3',
    skyMid: '#689ad0',
    skyHorizon: '#d3e1ec',
    fogColor: '#bccad6',
    fogDensity: 0.00115,
    sunColor: '#fff1d4',
    sunIntensity: 2.75,
    hemiSky: '#a8cbe8',
    hemiGround: '#495439',
    hemiIntensity: 1.18,
    cloudDensity: 0.22,
    lampFactor: 0.22,
    snowLineOffset: 8.0,
    sunElevation: 0.56,
  },
  rainy: {
    id: 'rainy',
    label: 'Rainy',
    skyTop: '#2c3a47',
    skyMid: '#566876',
    skyHorizon: '#8a99a3',
    fogColor: '#6d7c86',
    fogDensity: 0.0036,
    sunColor: '#d7e2ec',
    sunIntensity: 1.45,
    hemiSky: '#7d92a3',
    hemiGround: '#2f3a2e',
    hemiIntensity: 1.05,
    cloudDensity: 0.78,
    lampFactor: 1.1,
    snowLineOffset: 0.0,
    sunElevation: 0.42,
  },
  snow: {
    id: 'snow',
    label: 'Snow',
    skyTop: '#5b6f84',
    skyMid: '#8fa2b5',
    skyHorizon: '#d0dce6',
    fogColor: '#c3d0dc',
    fogDensity: 0.0032,
    sunColor: '#eef5ff',
    sunIntensity: 1.55,
    hemiSky: '#c7d9ec',
    hemiGround: '#7a8a98',
    hemiIntensity: 1.42,
    cloudDensity: 0.84,
    lampFactor: 1.25,
    snowLineOffset: -55.0,
    sunElevation: 0.36,
  },
};

export interface HudSnapshot {
  started: boolean;
  finished: boolean;
  roadClosed: boolean;
  route: ActiveRoute;
  highwayLabel: string;
  speedKmh: number;
  gear: string;
  gearMode: GearMode;
  inputMode: InputMode;
  vehicleKind: VehicleKind;
  s: number;
  distanceKm: number;
  totalKm: number;
  elapsedSec: number;
  locationName: string;
  speedLimit: number;
  onShoulder: boolean;
  headlightsOn: boolean;
  indicator: IndicatorMode;
  indicatorOn: boolean;
  cruiseControl: boolean;
  cameraMode: CameraMode;
  graphicMode: GraphicMode;
  weather: WeatherMode;
  gradeId: ColorGradePresetId;
  rainIntensity: number;
  planarReflection: boolean;
  audioEnabled: boolean;
  trafficEnabled: boolean;
  paintId: CarPaintId;
  controlsOpen: boolean;
  busMode: boolean;
  visitedStationIds: string[];
  busPassengers: number;
  activeStationId: string | null;
  activeStationName: string | null;
  activeStationDistM: number | null;
  stationDwellProgress: number;
  nextStationId: string | null;
  nextStationName: string | null;
  nextStationDistM: number | null;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  sirenOn: boolean;
}
