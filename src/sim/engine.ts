import * as THREE from 'three';
import {
  CAR_PAINTS,
  COLOR_GRADE_PRESETS,
  WEATHER_CONFIGS,
  type ActiveRoute,
  type CameraMode,
  type CarPaintId,
  type ColorGradePreset,
  type ColorGradePresetId,
  type GearMode,
  type GraphicMode,
  type HudSnapshot,
  type IndicatorMode,
  type InputMode,
  type RouteSectionId,
  type VehicleKind,
  type WeatherMode,
} from './types';
import {
  AUCKLAND_END,
  AUCKLAND_ZEBRA_CROSSINGS,
  BASE_ELEVATION,
  HAMILTON_START,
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
  TAURIKO_START,
  WAIKATO_EXPY_END,
  WAIKATO_EXPY_START,
  HIGHWAY_SIGNAL_SITES,
  BUS_STATIONS,
  getBusStationWorldPose,
  clampS,
  findNearestRoad,
  getLeftExtraWidth,
  getLocationInfo,
  getRoadHalfWidth,
  getRouteFrame,
  getTrafficLightPhase,
  isAucklandZebraOccupied,
  isInsideAuckland,
  isPassingLane,
  isWaikatoExpy,
  sampleInterchangeSurface,
  sampleTownSideStreet,
} from './worldMath';
import { createTextureLibrary } from './textures';
import { createSkyEnvSystem } from './skyEnv';
import { createPlanarReflection } from './planarReflection';
import { createWetRoadUniforms } from './roadMaterial';
import { createPlayerVehicle, createPlayerBus, createNpcVehicle, createNpcBus, type PlayerVehicle } from './vehicle';
import {
  VEHICLE_PROFILES,
  resolveTrafficCollisions,
  stepKinematicVehicle,
  type KinematicState,
  type TrafficCollider,
} from './physics';
import { createWorldBuilder } from './worldBuilder';
import { createRainSystem } from './rain';
import { createPostProcessing } from './postProcessing';
import { SimAudio } from './audio';

export interface SimController {
  startDrive: () => void;
  goHome: () => void;
  jumpToSection: (section: RouteSectionId) => void;
  setCameraMode: (mode: CameraMode) => void;
  setWeather: (weather: WeatherMode) => void;
  setGrade: (id: ColorGradePresetId) => void;
  setRainIntensity: (val: number) => void;
  setPlanarReflection: (enabled: boolean) => void;
  setCruiseControl: (enabled: boolean) => void;
  setHeadlights: (on: boolean) => void;
  toggleIndicator: (mode: Exclude<IndicatorMode, 'off'>) => void;
  setAudioEnabled: (enabled: boolean) => void;
  setTrafficEnabled: (enabled: boolean) => void;
  setCarPaint: (id: CarPaintId) => void;
  setInputMode: (mode: InputMode) => void;
  setGearMode: (mode: GearMode) => void;
  setWheelSteer: (val: number) => void;
  setVehicleKind: (kind: VehicleKind) => void;
  setBusMode: (enabled: boolean, jumpStart?: boolean) => void;
  jumpToStation: (stationId: string) => void;
  setSiren: (on: boolean) => void;
  setGraphicMode: (mode: GraphicMode) => void;
  setControlsOpen: (open: boolean) => void;
  setTouchInput: (input: { throttle?: boolean; brake?: boolean; left?: boolean; right?: boolean }) => void;
  dispose: () => void;
}

interface NpcCar {
  mesh: THREE.Group;
  kind: VehicleKind;
  dir: 1 | -1; // +1 = same direction as player (left lanes), -1 = oncoming (right lanes)
  laneSlot: 0 | 1; // 0 = outer/slow lane, 1 = inner/passing lane
  s: number;
  speed: number;
  baseSpeed: number;
  lateral: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

// Pre-allocated math helpers to keep render loop GC-free
const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _carPos = new THREE.Vector3();
const _carForward = new THREE.Vector3();
const _carRight = new THREE.Vector3();
const _currentLook = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createDrivingSim(
  container: HTMLDivElement,
  onHudUpdate: (snapshot: HudSnapshot) => void,
  onWebglError?: (msg: string) => void,
): SimController {
  const isSoftwareGl = detectSoftwareGl();

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
  } catch {
    onWebglError?.('WebGL could not be initialized on this device.');
    return {
      startDrive: () => {},
      goHome: () => {},
      jumpToSection: () => {},
      setCameraMode: () => {},
      setWeather: () => {},
      setGrade: () => {},
      setRainIntensity: () => {},
      setPlanarReflection: () => {},
      setCruiseControl: () => {},
      setHeadlights: () => {},
      toggleIndicator: () => {},
      setAudioEnabled: () => {},
      setTrafficEnabled: () => {},
      setCarPaint: () => {},
      setInputMode: () => {},
      setGearMode: () => {},
      setWheelSteer: () => {},
      setVehicleKind: () => {},
      setBusMode: () => {},
      jumpToStation: () => {},
      setSiren: () => {},
      setGraphicMode: () => {},
      setControlsOpen: () => {},
      setTouchInput: () => {},
      dispose: () => {},
    };
  }

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;
  const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = COLOR_GRADE_PRESETS['west-coast'].exposure;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const initialPreset = COLOR_GRADE_PRESETS['west-coast'];
  scene.fog = new THREE.FogExp2(initialPreset.fogColor, initialPreset.fogDensity);

  const camera = new THREE.PerspectiveCamera(58, width / height, 0.15, 1100);

  // Lighting rig: warm/cool key + hemisphere fill (same intensities on all GPUs)
  const keyLight = new THREE.DirectionalLight(initialPreset.sunColor, initialPreset.sunIntensity);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.width = 2048;
  keyLight.shadow.mapSize.height = 2048;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 160;
  keyLight.shadow.camera.left = -46;
  keyLight.shadow.camera.right = 46;
  keyLight.shadow.camera.top = 46;
  keyLight.shadow.camera.bottom = -46;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.03;
  keyLight.shadow.radius = 3.2;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const hemiLight = new THREE.HemisphereLight(
    initialPreset.hemiSky,
    initialPreset.hemiGround,
    initialPreset.hemiIntensity,
  );
  scene.add(hemiLight);

  // Build core rendering & world systems
  const textures = createTextureLibrary(renderer);
  const skyEnv = createSkyEnvSystem(renderer, scene, initialPreset);
  const planarRefl = createPlanarReflection(width, height, isSoftwareGl);
  const wetUniforms = createWetRoadUniforms(planarRefl.renderTarget.texture, planarRefl.textureMatrix);
  const world = createWorldBuilder(scene, textures, wetUniforms);
  const vehicles: Record<VehicleKind, PlayerVehicle> = {
    car: createPlayerVehicle(textures, CAR_PAINTS[0].hex, 'car'),
    sport: createPlayerVehicle(textures, CAR_PAINTS[0].hex, 'sport'),
    ute: createPlayerVehicle(textures, CAR_PAINTS[0].hex, 'ute'),
    jeep: createPlayerVehicle(textures, CAR_PAINTS[0].hex, 'jeep'),
    lamborghini: createPlayerVehicle(textures, CAR_PAINTS[0].hex, 'lamborghini'),
    kia: createPlayerVehicle(textures, CAR_PAINTS[0].hex, 'kia'),
    bus: createPlayerBus(textures, CAR_PAINTS[0].hex),
  };
  vehicles.sport.root.visible = false;
  vehicles.ute.root.visible = false;
  vehicles.jeep.root.visible = false;
  vehicles.lamborghini.root.visible = false;
  vehicles.kia.root.visible = false;
  vehicles.bus.root.visible = false;
  let vehicle: PlayerVehicle = vehicles.car;
  let sirenOn = false;
  scene.add(
    vehicles.car.root,
    vehicles.sport.root,
    vehicles.ute.root,
    vehicles.jeep.root,
    vehicles.lamborghini.root,
    vehicles.kia.root,
    vehicles.bus.root,
  );

  const rain = createRainSystem(scene);
  const audio = new SimAudio();
  const postProcess = isSoftwareGl
    ? null
    : createPostProcessing(renderer, scene, camera, width, height, initialPreset);

  // Regional two-way highway NPCs (outside Auckland's jammed CBD gridlock)
  const npcColors = ['#c9ced2', '#6d2e2d', '#2f493e', '#323a44', '#a89f8d', '#485d6e', '#7b4f3a', '#4f5a47'];
  const npcCars: NpcCar[] = [];
  const trafficColliders: TrafficCollider[] = [];
  for (let i = 0; i < 8; i++) {
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const laneSlot: 0 | 1 = (Math.floor(i / 2) % 2) as 0 | 1;
    const isBus = i === 2 || i === 5 || i === 7;
    const kind: VehicleKind = isBus ? 'bus' : 'car';
    const mesh = isBus
      ? createNpcBus(npcColors[i % npcColors.length], textures)
      : createNpcVehicle(npcColors[i % npcColors.length], textures);
    scene.add(mesh);
    const baseSpeed =
      dir === 1
        ? isBus
          ? 16.2
          : laneSlot === 1
            ? 22.5
            : 18.0
        : isBus
          ? 14.5
          : laneSlot === 1
            ? 19.5
            : 16.8;
    const defaultLat = dir === 1 ? (laneSlot === 0 ? -3.26 : -0.1) : 3.34;
    npcCars.push({
      mesh,
      kind,
      dir,
      laneSlot,
      s: AUCKLAND_END + 60 + i * 110,
      speed: baseSpeed,
      baseSpeed,
      lateral: defaultLat,
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
    });
    trafficColliders.push({ x: 0, y: 0, z: 0, heading: 0, kind });
  }

  // Dedicated Auckland CBD gridlock pool: 30 jammed cars in each Car Lane + 2 sparse buses in the outer Bus Lanes
  interface AucklandCityCar {
    mesh: THREE.Group;
    kind: VehicleKind;
    dir: 1 | -1;
    lane: 'car' | 'bus';
    initS: number;
    s: number;
    speed: number;
    baseSpeed: number;
    lateral: number;
  }
  const aucklandCars: AucklandCityCar[] = [];
  const aucklandColliders: TrafficCollider[] = [];
  const cityJamColors = ['#c9ced2', '#6d2e2d', '#2f493e', '#323a44', '#a89f8d', '#485d6e', '#7b4f3a', '#4f5a47', '#b8b2a6', '#283645'];

  const addAucklandCityCar = (kind: VehicleKind, dir: 1 | -1, lane: 'car' | 'bus', initS: number, idx: number) => {
    const colHex = cityJamColors[idx % cityJamColors.length];
    const mesh = kind === 'bus' ? createNpcBus(colHex, textures) : createNpcVehicle(colHex, textures);
    mesh.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = false;
    });
    scene.add(mesh);
    const lateral = lane === 'bus' ? (dir === 1 ? -6.22 : 6.22) : dir === 1 ? -2.72 : 2.72;
    const baseSpeed = lane === 'bus' ? 7.9 : 6.4 + (idx % 5) * 0.35; // 30 km/h urban cap (8.33 m/s max)
    aucklandCars.push({ mesh, kind, dir, lane, initS, s: initS, speed: baseSpeed * 0.5, baseSpeed, lateral });
    aucklandColliders.push({ x: 0, y: -9999, z: 0, heading: 0, kind });
  };

  // Southbound jammed Car Lane (skip a clean pocket [16..38] around player spawn s=25)
  for (let i = 0; i < 30; i++) {
    const sPos = i === 0 ? 11 : 39 + (i - 1) * 21.5;
    addAucklandCityCar('car', 1, 'car', sPos, i);
  }
  // Northbound jammed Car Lane
  for (let i = 0; i < 30; i++) {
    addAucklandCityCar('car', -1, 'car', 24 + i * 21.8, i + 3);
  }
  // Outer Bus Lanes: almost no vehicles (just 1 bus each way!)
  addAucklandCityCar('bus', 1, 'bus', 180, 1);
  addAucklandCityCar('bus', -1, 'bus', 460, 4);

  const allColliders: TrafficCollider[] = [...trafficColliders, ...aucklandColliders];

  function resetAucklandJam() {
    for (let i = 0; i < aucklandCars.length; i++) {
      aucklandCars[i].s = aucklandCars[i].initS;
      aucklandCars[i].speed = aucklandCars[i].baseSpeed * 0.5;
    }
  }

  // Simulation state
  let started = false;
  let finished = false;
  let elapsedSec = 0;
  let gradeId: ColorGradePresetId = 'west-coast';
  let weather: WeatherMode = 'sunny';
  let snowAmount = 0;
  let cameraMode: CameraMode = 'chase';
  let graphicMode: GraphicMode = 'normal';
  let rainIntensity = 0.78;
  let planarEnabled = true;
  let cruiseControl = false;
  let headlightsOn = false;
  let trafficEnabled = true;
  let paintId: CarPaintId = 'slate';
  let controlsOpen = true;
  let inputMode: InputMode = 'arrows';
  let gearMode: GearMode = 'D';
  let vehicleKind: VehicleKind = 'car';
  let wheelSteer = 0; // -1 (right) .. +1 (left) from on-screen wheel or hardware USB wheel

  // Lightweight 2D kinematic vehicle state (single source of truth for position, heading, speed, steering)
  const kinState: KinematicState = {
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    speed: 0,
    steerInput: 0,
    visualSteer: 0,
  };
  let carX = 0;
  let carY = 0;
  let carZ = 0;
  let carYaw = 0; // 0 = facing -Z
  let carSpeed = 0; // m/s forward
  let steerAngle = 0;
  let wheelSpin = 0;
  let bodyRoll = 0;
  let bodyPitch = 0;
  let hintS = 25;
  let playerLateral = -3.26;
  let activeRoute: ActiveRoute = 'sh1';
  let roadClosedHit = false;
  let wiperPhase = 0;
  let simTime = 0;
  let onShoulder = false;
  let interchangeLabel: string | null = null;
  let indicatorMode: IndicatorMode = 'off';
  let indicatorTimer = 0;
  let indicatorPhase = false;
  let indicatorTurnArmed = false;

  const STATION_DWELL_SEC = 1.4;
  const busStationTargets = BUS_STATIONS.map((st) => ({
    st,
    pose: getBusStationWorldPose(st),
  }));
  let busMode = false;
  const visitedStations = new Set<string>();
  const stationCooldowned = new Set<string>();
  let busPassengers = 14;
  let activeStationId: string | null = null;
  let activeStationName: string | null = null;
  let activeStationDistM: number | null = null;
  let stationDwellSec = 0;

  function applyVehicleKind(kind: VehicleKind) {
    if (vehicleKind === kind) return;
    vehicleKind = kind;
    (Object.keys(vehicles) as VehicleKind[]).forEach((k) => {
      vehicles[k].root.visible = k === kind;
    });
    vehicle = vehicles[kind];
    vehicle.root.position.set(carX, carY, carZ);
    vehicle.root.rotation.y = carYaw;
    vehicle.setHeadlights(headlightsOn);
    applyIndicatorLamps();
    camInited = false;
  }

  function applyIndicatorLamps() {
    const leftOn = indicatorPhase && (indicatorMode === 'left' || indicatorMode === 'hazard');
    const rightOn = indicatorPhase && (indicatorMode === 'right' || indicatorMode === 'hazard');
    (Object.values(vehicles) as PlayerVehicle[]).forEach((v) => v.setIndicators(leftOn, rightOn));
  }

  function setIndicatorMode(next: IndicatorMode) {
    indicatorMode = next;
    indicatorTurnArmed = false;
    indicatorTimer = 0;
    if (next === 'off') {
      indicatorPhase = false;
    } else {
      indicatorPhase = true;
      audio.playIndicatorTick(true);
    }
    applyIndicatorLamps();
    pushHud(true);
  }

  // Camera state
  let camInited = false;
  let currentFov = 58;

  // Keyboard & touch inputs
  const keys = new Set<string>();
  const touchState = { throttle: false, brake: false, left: false, right: false };

  function syncFromKinematic() {
    carX = kinState.x;
    carY = kinState.y;
    carZ = kinState.z;
    carYaw = kinState.heading;
    carSpeed = kinState.speed;
    steerAngle = kinState.visualSteer;
  }

  function placeCarOnRoad(sTarget: number, lateralOffset = -3.26, route: 'sh1' | 'sh29' = 'sh1') {
    const f = getRouteFrame(route, sTarget);
    kinState.x = f.x + f.rx * lateralOffset;
    kinState.z = f.z + f.rz * lateralOffset;
    kinState.y = f.y;
    kinState.heading = -f.theta;
    kinState.speed = 0;
    kinState.steerInput = 0;
    kinState.visualSteer = 0;
    syncFromKinematic();
    hintS = sTarget;
    playerLateral = lateralOffset;
    activeRoute = route;
    roadClosedHit = false;
    interchangeLabel = null;
    bodyRoll = 0;
    bodyPitch = 0;
    finished = false;
    camInited = false;
    world.update(hintS, new THREE.Vector3(carX, carY, carZ), activeRoute);

    // Spread same-side and oncoming regional traffic ahead of the player (outside Auckland CBD jam)
    let sameIdx = 0;
    let oppIdx = 0;
    const maxRouteS = route === 'sh29' ? SH29_LENGTH - 30 : TAUPO_CLOSED_S - 45;
    const minSh1Start = route === 'sh1' ? Math.max(sTarget, AUCKLAND_END + 24) : sTarget;
    for (let i = 0; i < npcCars.length; i++) {
      const npc = npcCars[i];
      if (npc.dir === 1) {
        let spawnS = clampS(minSh1Start + 46 + sameIdx * 92, route);
        if (route === 'sh1' && Math.abs(spawnS - ROUNDABOUT_S) < 36) spawnS = ROUNDABOUT_S + 42 + sameIdx * 35;
        npc.s = Math.min(maxRouteS, spawnS);
        sameIdx++;
      } else {
        let spawnS = clampS(minSh1Start + 135 + oppIdx * 165, route);
        if (route === 'sh1' && Math.abs(spawnS - ROUNDABOUT_S) < 36) spawnS = ROUNDABOUT_S - 44 - oppIdx * 35;
        npc.s = Math.min(maxRouteS, spawnS);
        oppIdx++;
      }
      npc.speed = npc.baseSpeed;
    }
    if (route === 'sh1' && sTarget < AUCKLAND_END) {
      resetAucklandJam();
    }
  }

  placeCarOnRoad(25, -2.72, 'sh1');
  world.update(25, new THREE.Vector3(carX, carY, carZ), 'sh1');

  // Pre-warm shaders on GPU
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  function buildEffectivePreset(id: ColorGradePresetId, w: WeatherMode): ColorGradePreset {
    const base = COLOR_GRADE_PRESETS[id];
    const wc = WEATHER_CONFIGS[w];
    if (w === 'rainy') {
      return base;
    }
    return {
      ...base,
      skyTop: wc.skyTop,
      skyMid: wc.skyMid,
      skyHorizon: wc.skyHorizon,
      fogColor: wc.fogColor,
      fogDensity: wc.fogDensity,
      sunColor: wc.sunColor,
      sunIntensity: wc.sunIntensity,
      hemiSky: wc.hemiSky,
      hemiGround: wc.hemiGround,
      hemiIntensity: wc.hemiIntensity,
      cloudDensity: wc.cloudDensity,
      lampIntensity: wc.lampFactor,
      sunElevation: wc.sunElevation,
      saturation: w === 'sunny' ? Math.max(base.saturation, 1.04) : Math.min(base.saturation, 0.86),
    };
  }

  function applyGrade(id: ColorGradePresetId) {
    gradeId = id;
    const p = buildEffectivePreset(id, weather);
    const isRelaxed = graphicMode === 'relaxed';
    skyEnv.applyPreset(p);
    keyLight.color.set(p.sunColor);
    keyLight.intensity = isRelaxed ? p.sunIntensity * 0.72 : p.sunIntensity;
    hemiLight.color.set(p.hemiSky);
    hemiLight.groundColor.set(p.hemiGround);
    hemiLight.intensity = isRelaxed ? p.hemiIntensity * 0.92 : p.hemiIntensity;
    renderer.toneMappingExposure = isRelaxed ? p.exposure * 0.94 : p.exposure;
    world.setLampIntensity(isRelaxed ? p.lampIntensity * 0.65 : p.lampIntensity);
    postProcess?.applyPreset(p, graphicMode);
    if (isSoftwareGl) {
      renderer.domElement.style.filter =
        graphicMode === 'retro'
          ? 'grayscale(1) contrast(1.16)'
          : graphicMode === 'relaxed'
            ? 'saturate(0.76) contrast(0.88)'
            : '';
    }
    pushHud(true);
  }

  function applyWeather(w: WeatherMode) {
    weather = w;
    if (w === 'sunny') {
      headlightsOn = false;
      (Object.values(vehicles) as PlayerVehicle[]).forEach((v) => v.setHeadlights(false));
    } else if (w === 'rainy' || w === 'snow') {
      headlightsOn = true;
      (Object.values(vehicles) as PlayerVehicle[]).forEach((v) => v.setHeadlights(true));
    }
    applyGrade(gradeId);
  }

  function updateLightsPosition() {
    const p = buildEffectivePreset(gradeId, weather);
    const lx = Math.sin(p.sunAzimuth) * Math.cos(p.sunElevation);
    const ly = Math.sin(p.sunElevation);
    const lz = -Math.cos(p.sunAzimuth) * Math.cos(p.sunElevation);

    // Snap directional shadow target lightly to car to prevent shadow shimmer
    keyLight.target.position.set(carX, carY, carZ);
    keyLight.position.set(carX + lx * 72, carY + Math.max(20, ly * 85), carZ + lz * 72);
    keyLight.target.updateMatrixWorld();
  }

  function stepPhysics(dt: number) {
    if (!started) {
      // Gentle idle animation on title screen
      carSpeed = 0;
      return;
    }

    let fwdKey = false;
    let brkKey = false;
    let rawSteer = 0;
    const handbrake = keys.has('Space');

    if (inputMode === 'arrows') {
      fwdKey = keys.has('ArrowUp') || touchState.throttle;
      brkKey = keys.has('ArrowDown') || touchState.brake;
      rawSteer = (keys.has('ArrowLeft') || touchState.left ? 1 : 0) - (keys.has('ArrowRight') || touchState.right ? 1 : 0);
    } else if (inputMode === 'wasd') {
      fwdKey = keys.has('KeyW') || touchState.throttle;
      brkKey = keys.has('KeyS') || touchState.brake;
      rawSteer = (keys.has('KeyA') || touchState.left ? 1 : 0) - (keys.has('KeyD') || touchState.right ? 1 : 0);
    } else {
      // Steering Wheel mode: on-screen rotary wheel + pedals OR hardware USB wheel via Gamepad API
      fwdKey = touchState.throttle;
      brkKey = touchState.brake;
      rawSteer = wheelSteer;
      const pads = navigator.getGamepads?.();
      if (pads) {
        for (let i = 0; i < pads.length; i++) {
          const gp = pads[i];
          if (!gp) continue;
          const ax0 = gp.axes[0] ?? 0;
          if (Math.abs(ax0) > 0.04) rawSteer = -THREE.MathUtils.clamp(ax0, -1, 1);
          const rt = gp.buttons[7]?.value ?? 0;
          const lt = gp.buttons[6]?.value ?? 0;
          if (rt > 0.08) fwdKey = true;
          if (lt > 0.08) brkKey = true;
          break;
        }
      }
    }

    if (brkKey && cruiseControl) {
      cruiseControl = false;
    }

    const loc = getLocationInfo(activeRoute, hintS);
    const targetCruiseMs = Math.min(loc.speedLimit, 80) / 3.6;
    const profile = VEHICLE_PROFILES[vehicleKind];

    // Step the custom lightweight 2D kinematic driving model
    const step = stepKinematicVehicle(
      kinState,
      {
        throttlePressed: fwdKey,
        brakePressed: brkKey,
        handbrake,
        rawSteer,
        gearMode,
        onShoulder,
        cruiseControl,
        cruiseTargetMs: targetCruiseMs,
      },
      profile,
      dt,
    );

    // SH1 / Roundabout / SH29 tracking & physical containment
    const nearest = findNearestRoad(kinState.x, kinState.z, hintS, 280, activeRoute);
    activeRoute = nearest.route;
    roadClosedHit = false;

    if (nearest.route === 'roundabout') {
      hintS = ROUNDABOUT_S;
      onShoulder = false;
      interchangeLabel = null;
      kinState.y = THREE.MathUtils.damp(kinState.y, BASE_ELEVATION, 18, dt);

      const dx = kinState.x - ROUNDABOUT_CENTER_X;
      const dz = kinState.z - ROUNDABOUT_CENTER_Z;
      const dist = Math.hypot(dx, dz);

      // Push clear of raised central landscaped island
      const minIsland = ROUNDABOUT_ISLAND_RADIUS + 0.9;
      if (dist < minIsland && dist > 1e-4) {
        kinState.x = ROUNDABOUT_CENTER_X + (dx / dist) * minIsland;
        kinState.z = ROUNDABOUT_CENTER_Z + (dz / dist) * minIsland;
        kinState.speed *= 0.85;
      }

      // Keep west closed edge bounded while leaving South (SH1), North (SH1), and East (SH29) open
      if (dx < -(ROAD_HALF_WIDTH + SHOULDER_WIDTH + 1.0) && Math.abs(dz) < ROUNDABOUT_OUTER_RADIUS - 2) {
        const outerMax = ROUNDABOUT_OUTER_RADIUS - 1.2;
        if (dist > outerMax) {
          kinState.x = ROUNDABOUT_CENTER_X + (dx / dist) * outerMax;
          kinState.z = ROUNDABOUT_CENTER_Z + (dz / dist) * outerMax;
          kinState.speed *= 0.88;
        }
      }
    } else {
      const roadRoute = nearest.route;
      hintS = nearest.s;
      playerLateral = nearest.lateral;
      const halfW = getRoadHalfWidth(nearest.s, roadRoute);
      const leftExtra = getLeftExtraWidth(nearest.s, roadRoute);
      const minLat = -(halfW + leftExtra + SHOULDER_WIDTH + 0.72);
      const maxLat = halfW + SHOULDER_WIDTH + 0.72;
      const nearInterchange =
        roadRoute === 'sh1' && (Math.abs(nearest.s - 1250) <= 225 || Math.abs(nearest.s - 3950) <= 225);
      const icHit =
        nearInterchange && (Math.abs(nearest.lateral) > halfW - 1.2 || kinState.y > BASE_ELEVATION + 2.2)
          ? sampleInterchangeSurface(kinState.x, kinState.z, kinState.y)
          : null;
      const sideStreet =
        !icHit && Math.abs(nearest.lateral) > halfW - 0.8
          ? sampleTownSideStreet(roadRoute, nearest.s, nearest.lateral)
          : null;

      if (icHit && icHit.onRoad) {
        interchangeLabel = icHit.label;
        onShoulder = false;
        kinState.y = THREE.MathUtils.damp(kinState.y, icHit.y, 18, dt);
        if (icHit.clampX !== undefined && icHit.clampZ !== undefined) {
          kinState.x = icHit.clampX;
          kinState.z = icHit.clampZ;
          kinState.speed *= 0.92;
        }
      } else if (sideStreet && Math.abs(nearest.lateral) > halfW + 1.0) {
        interchangeLabel = `${sideStreet.town} · Side Street`;
        onShoulder = false;
        kinState.y = THREE.MathUtils.damp(kinState.y, nearest.frame.y, 18, dt);

        const maxSideLat = sideStreet.halfLen - 2.0;
        let clampedLat = nearest.lateral;
        let bumpedSide = false;
        if (clampedLat < -maxSideLat) {
          clampedLat = -maxSideLat;
          bumpedSide = true;
        } else if (clampedLat > maxSideLat) {
          clampedLat = maxSideLat;
          bumpedSide = true;
        }

        const minSideS = sideStreet.s - 3.5;
        const maxSideS = sideStreet.s + 3.5;
        let clampedS = nearest.s;
        if (clampedS < minSideS) {
          clampedS = minSideS;
          bumpedSide = true;
        } else if (clampedS > maxSideS) {
          clampedS = maxSideS;
          bumpedSide = true;
        }

        if (bumpedSide) {
          const cf = getRouteFrame(roadRoute, clampedS);
          kinState.x = cf.x + cf.rx * clampedLat;
          kinState.z = cf.z + cf.rz * clampedLat;
          kinState.speed *= 0.9;
        }
      } else {
        interchangeLabel = null;
        kinState.y = THREE.MathUtils.damp(kinState.y, nearest.frame.y, 18, dt);
        onShoulder = sideStreet
          ? false
          : nearest.lateral < -(halfW + leftExtra) || nearest.lateral > halfW;

        // Soft guardrail barrier along the outer highway shoulders
        if (!sideStreet) {
          if (nearest.lateral < minLat) {
            kinState.x = nearest.frame.x + nearest.frame.rx * minLat;
            kinState.z = nearest.frame.z + nearest.frame.rz * minLat;
            kinState.speed *= 0.9;
          } else if (nearest.lateral > maxLat) {
            kinState.x = nearest.frame.x + nearest.frame.rx * maxLat;
            kinState.z = nearest.frame.z + nearest.frame.rz * maxLat;
            kinState.speed *= 0.9;
          }
        }
      }

      // Flexible median poles buffer along 4-lane Waikato Expressway (only when at ground level, not on overbridge above)
      if (
        roadRoute === 'sh1' &&
        nearest.s > WAIKATO_EXPY_START + 12 &&
        nearest.s < WAIKATO_EXPY_END - 80 &&
        kinState.y < BASE_ELEVATION + 2.0
      ) {
        const minMedianClear = 0.42;
        if (Math.abs(nearest.lateral) < minMedianClear) {
          const pushSide = nearest.lateral >= 0 ? 1 : -1;
          kinState.x = nearest.frame.x + nearest.frame.rx * pushSide * minMedianClear;
          kinState.z = nearest.frame.z + nearest.frame.rz * pushSide * minMedianClear;
          kinState.speed *= 0.95;
        }
      }

      // Hard physical ROAD CLOSED barrier at Taupō (SH1 s = TAUPO_CLOSED_S)
      if (roadRoute === 'sh1' && nearest.s >= TAUPO_CLOSED_S - 2.6) {
        const bf = getRouteFrame('sh1', TAUPO_CLOSED_S - 2.8);
        kinState.x = bf.x + bf.rx * Math.max(minLat + 0.2, Math.min(maxLat - 0.2, nearest.lateral));
        kinState.z = bf.z + bf.rz * Math.max(minLat + 0.2, Math.min(maxLat - 0.2, nearest.lateral));
        if (kinState.speed > 0) kinState.speed = 0;
        cruiseControl = false;
        roadClosedHit = true;
      }

      // Keep car inside Auckland start behind-gate
      if (roadRoute === 'sh1' && nearest.s <= 4) {
        const sf = getRouteFrame('sh1', 4);
        kinState.x = sf.x + sf.rx * nearest.lateral;
        kinState.z = sf.z + sf.rz * nearest.lateral;
        if (kinState.speed < 0) kinState.speed = 0;
      }

      // Hard physical ROAD CLOSED barrier at Tauranga Harbour waterfront (SH29 s = TAURANGA_CLOSED_S)
      if (roadRoute === 'sh29' && nearest.s >= TAURANGA_CLOSED_S - 2.6) {
        const ef = getRouteFrame('sh29', TAURANGA_CLOSED_S - 2.8);
        kinState.x = ef.x + ef.rx * Math.max(minLat + 0.2, Math.min(maxLat - 0.2, nearest.lateral));
        kinState.z = ef.z + ef.rz * Math.max(minLat + 0.2, Math.min(maxLat - 0.2, nearest.lateral));
        if (kinState.speed > 0) kinState.speed = 0;
        cruiseControl = false;
        roadClosedHit = true;
      }
    }

    syncFromKinematic();

    // Bus Mode station proximity, bay dwell & passenger boarding
    activeStationId = null;
    activeStationName = null;
    activeStationDistM = null;
    let nearestSt: (typeof busStationTargets)[number] | null = null;
    let nearestStDist = Infinity;
    for (let i = 0; i < busStationTargets.length; i++) {
      const item = busStationTargets[i];
      const d = Math.hypot(carX - item.pose.bayX, carZ - item.pose.bayZ);
      if (d < nearestStDist) {
        nearestStDist = d;
        nearestSt = item;
      }
      if (d > 26) {
        stationCooldowned.delete(item.st.id);
      }
    }

    if (busMode && nearestSt && nearestStDist < 36) {
      activeStationId = nearestSt.st.id;
      activeStationName = nearestSt.st.name;
      activeStationDistM = Math.round(nearestStDist);
      if (nearestStDist <= 14.5 && Math.abs(carSpeed) < 1.35 && !stationCooldowned.has(nearestSt.st.id)) {
        stationDwellSec = Math.min(STATION_DWELL_SEC, stationDwellSec + dt);
        if (stationDwellSec >= STATION_DWELL_SEC) {
          visitedStations.add(nearestSt.st.id);
          stationCooldowned.add(nearestSt.st.id);
          const deltaPax = (nearestSt.st.s % 5) - 1;
          busPassengers = Math.max(4, Math.min(46, busPassengers + deltaPax + 3));
          audio.playStationChime();
          stationDwellSec = 0;
          pushHud(true);
        }
      } else {
        stationDwellSec = Math.max(0, stationDwellSec - dt * 1.8);
      }
    } else {
      stationDwellSec = 0;
    }

    // Visual body dynamics
    wheelSpin += (carSpeed / 0.34) * dt;
    const targetRoll = THREE.MathUtils.clamp(-step.lateralAccel * 0.011, -0.055, 0.055);
    const targetPitch = step.brake > 0 ? -0.025 : step.throttle > 0 ? 0.018 : 0;
    bodyRoll = THREE.MathUtils.damp(bodyRoll, targetRoll, 9, dt);
    bodyPitch = THREE.MathUtils.damp(bodyPitch, targetPitch, 8, dt);

    // Track driving timer & finish banner at Tauranga City waterfront
    if (Math.abs(carSpeed) > 0.5 && !finished) {
      elapsedSec += dt;
    }
    if (activeRoute === 'sh29' && hintS >= TAURANGA_FINISH_S && !finished) {
      finished = true;
      cruiseControl = false;
      pushHud(true);
    }

    vehicle.setBraking(step.brake > 0.1);

    // Turn indicator auto-cancel after straightening out from a turn + relay blink cycle
    if (indicatorMode === 'left' || indicatorMode === 'right') {
      const steerDir = indicatorMode === 'left' ? 1 : -1;
      if (kinState.steerInput * steerDir > 0.42) indicatorTurnArmed = true;
      else if (indicatorTurnArmed && Math.abs(kinState.steerInput) < 0.14) {
        setIndicatorMode('off');
      }
    }
    if (indicatorMode !== 'off') {
      indicatorTimer += dt;
      if (indicatorTimer >= 0.38) {
        indicatorTimer -= 0.38;
        indicatorPhase = !indicatorPhase;
        applyIndicatorLamps();
        audio.playIndicatorTick(indicatorPhase);
        pushHud(true);
      }
    }

    audio.update(dt, carSpeed, Math.max(0, step.throttle), onShoulder, rainIntensity, weather);
  }

  function getNpcLaneLateral(npc: NpcCar, route: 'sh1' | 'sh29', sPos: number): number {
    if (isWaikatoExpy(sPos, route)) {
      const taperT = sPos > WAIKATO_EXPY_END - 80 ? (sPos - (WAIKATO_EXPY_END - 80)) / 80 : 0;
      if (npc.dir === 1) {
        const expyLat = npc.laneSlot === 0 ? -5.85 : -2.85;
        return expyLat + (-3.26 - expyLat) * taperT;
      }
      const expyLat = npc.laneSlot === 0 ? 5.85 : 2.85;
      return expyLat + (3.34 - expyLat) * taperT;
    }
    if (npc.dir === 1) {
      return isPassingLane(sPos, route) && npc.laneSlot === 1 ? -0.1 : -3.26;
    }
    return 3.34;
  }

  function stepAucklandTraffic(dt: number, signalState: 'green' | 'amber' | 'red') {
    const showAkl = trafficEnabled && activeRoute === 'sh1' && hintS < AUCKLAND_END + 360;
    for (let i = 0; i < aucklandCars.length; i++) {
      const akl = aucklandCars[i];
      const col = aucklandColliders[i];
      akl.mesh.visible = showAkl;
      if (!showAkl) {
        col.y = -9999;
        continue;
      }

      let targetSpeed = akl.baseSpeed;
      const noseHalfLen = akl.kind === 'bus' ? 5.3 : 2.45;

      // 1. Obey Auckland signalised intersections (stop bars at ±11.2m from intersection center)
      if (signalState !== 'green') {
        for (let k = 0; k < HIGHWAY_SIGNAL_SITES.length; k++) {
          const sig = HIGHWAY_SIGNAL_SITES[k];
          if (sig.route !== 'sh1' || sig.s > AUCKLAND_END) continue;
          const stopLineS = sig.s - akl.dir * 11.2;
          const stopCenterS = stopLineS - akl.dir * (noseHalfLen + 0.45);
          const distToStop = (stopCenterS - akl.s) * akl.dir;
          if (distToStop >= -0.6 && distToStop < 42) {
            if (signalState === 'red' || distToStop > 3.5 || akl.speed < 6.5) {
              const allowed = distToStop <= 0.35 ? 0 : Math.sqrt(Math.max(0, 2 * 6.5 * distToStop));
              targetSpeed = Math.min(targetSpeed, allowed);
            }
          }
        }
      }

      // 2. Yield to active pedestrians on Auckland Belisha zebra crossings
      for (let c = 0; c < AUCKLAND_ZEBRA_CROSSINGS.length; c++) {
        const cs = AUCKLAND_ZEBRA_CROSSINGS[c];
        if (!isAucklandZebraOccupied(cs, simTime)) continue;
        const stopLineS = cs - akl.dir * 2.4;
        const stopCenterS = stopLineS - akl.dir * (noseHalfLen + 0.5);
        const distToStop = (stopCenterS - akl.s) * akl.dir;
        if (distToStop >= -0.5 && distToStop < 32) {
          const allowed = distToStop <= 0.35 ? 0 : Math.sqrt(Math.max(0, 2 * 6.5 * distToStop));
          targetSpeed = Math.min(targetSpeed, allowed);
        }
      }

      // 3. Bumper-to-bumper queueing in the same lane
      for (let j = 0; j < aucklandCars.length; j++) {
        if (i === j) continue;
        const other = aucklandCars[j];
        if (other.dir !== akl.dir || other.lane !== akl.lane) continue;
        const gap = (other.s - akl.s) * akl.dir;
        const otherHalfLen = other.kind === 'bus' ? 5.3 : 2.45;
        const minCenterGap = noseHalfLen + otherHalfLen + 1.65;
        if (gap > 0 && gap < minCenterGap + 22) {
          const safeDist = Math.max(0, gap - minCenterGap);
          const followCap = safeDist <= 0.25 ? 0 : Math.min(other.speed + safeDist * 1.15, Math.sqrt(2 * 6.2 * safeDist));
          targetSpeed = Math.min(targetSpeed, followCap);
        }
      }

      // 4. Queue smoothly behind the player car if driving in the same Auckland lane
      if (activeRoute === 'sh1' && Math.abs(playerLateral - akl.lateral) < 2.0) {
        const gapToPlayer = (hintS - akl.s) * akl.dir;
        const playerHalfLen = vehicleKind === 'bus' ? 5.3 : 2.45;
        const minPlayerGap = noseHalfLen + playerHalfLen + 1.9;
        if (gapToPlayer > 0 && gapToPlayer < minPlayerGap + 22) {
          const safeDist = Math.max(0, gapToPlayer - minPlayerGap);
          const pFwdSpeed = akl.dir === 1 ? Math.max(0, carSpeed) : Math.max(0, -carSpeed);
          const followCap = safeDist <= 0.25 ? 0 : Math.min(pFwdSpeed + safeDist * 1.15, Math.sqrt(2 * 6.2 * safeDist));
          targetSpeed = Math.min(targetSpeed, followCap);
        }
      }

      if (targetSpeed < akl.speed) {
        akl.speed = Math.max(targetSpeed, akl.speed - 13.0 * dt);
      } else {
        akl.speed = Math.min(targetSpeed, akl.speed + 5.2 * dt);
      }

      akl.s += akl.dir * akl.speed * dt;

      // Wrap cleanly to the back of the Auckland queue only when entry space is free
      if (akl.dir === 1 && akl.s > 690) {
        const entryS = 10;
        const blockedByPlayer = Math.abs(hintS - entryS) < 13 && Math.abs(playerLateral - akl.lateral) < 2.2;
        const blockedByOther = aucklandCars.some((o, oi) => oi !== i && o.dir === 1 && o.lane === akl.lane && Math.abs(o.s - entryS) < 8.5);
        if (!blockedByPlayer && !blockedByOther) {
          akl.s = entryS;
          akl.speed = 0;
        } else {
          akl.s = 690;
          akl.speed = 0;
        }
      } else if (akl.dir === -1 && akl.s < 10) {
        const entryS = 690;
        const blockedByPlayer = Math.abs(hintS - entryS) < 13 && Math.abs(playerLateral - akl.lateral) < 2.2;
        const blockedByOther = aucklandCars.some((o, oi) => oi !== i && o.dir === -1 && o.lane === akl.lane && Math.abs(o.s - entryS) < 8.5);
        if (!blockedByPlayer && !blockedByOther) {
          akl.s = entryS;
          akl.speed = 0;
        } else {
          akl.s = 10;
          akl.speed = 0;
        }
      }

      const f = getRouteFrame('sh1', akl.s);
      const wx = f.x + f.rx * akl.lateral;
      const wy = f.y;
      const wz = f.z + f.rz * akl.lateral;
      const heading = akl.dir === 1 ? -f.theta : -f.theta + Math.PI;
      akl.mesh.position.set(wx, wy, wz);
      akl.mesh.rotation.y = heading;

      col.x = wx;
      col.y = wy;
      col.z = wz;
      col.heading = heading;
      col.kind = akl.kind;
    }
  }

  function stepNpcTraffic(dt: number) {
    const trafficRoute: 'sh1' | 'sh29' = activeRoute === 'sh29' ? 'sh29' : 'sh1';
    const maxLen = trafficRoute === 'sh29' ? SH29_LENGTH - 25 : TAUPO_CLOSED_S - 40;
    const minSh1S = AUCKLAND_END + 24;
    const signalState = getTrafficLightPhase(simTime).main;

    stepAucklandTraffic(dt, signalState);

    for (let i = 0; i < npcCars.length; i++) {
      const npc = npcCars[i];
      npc.mesh.visible = trafficEnabled && activeRoute !== 'roundabout';
      const col = trafficColliders[i];

      if (!trafficEnabled || activeRoute === 'roundabout') {
        col.y = -9999;
        continue;
      }

      const loc = getLocationInfo(trafficRoute, npc.s);
      const zoneSpeedCap = loc.speedLimit <= 35 ? 8.3 : loc.speedLimit <= 60 ? 13.8 : loc.speedLimit <= 80 ? 18.5 : 26.0;
      let targetSpeed = Math.min(npc.baseSpeed, zoneSpeedCap);
      const myLat = getNpcLaneLateral(npc, trafficRoute, npc.s);
      const noseHalfLen = npc.kind === 'bus' ? 5.3 : 2.45;

      // Obey highway traffic lights (stop cleanly behind stop bars on red/amber)
      if (signalState !== 'green') {
        for (let k = 0; k < HIGHWAY_SIGNAL_SITES.length; k++) {
          const sig = HIGHWAY_SIGNAL_SITES[k];
          if (sig.route !== trafficRoute) continue;
          const isGateOnly = sig.route === 'sh29' && Math.abs(sig.s - (TAURIKO_START - 12)) < 1;
          const stopBarOffset = isGateOnly ? 1.5 : 11.2;
          const stopLineS = sig.s - npc.dir * stopBarOffset;
          const stopCenterS = stopLineS - npc.dir * (noseHalfLen + 0.5);
          const distToStop = (stopCenterS - npc.s) * npc.dir;
          if (distToStop >= -0.6 && distToStop < 52) {
            if (signalState === 'red' || distToStop > 5.5 || npc.speed < 10.5) {
              const allowed = distToStop <= 0.4 ? 0 : Math.sqrt(Math.max(0, 2 * 7.2 * distToStop));
              targetSpeed = Math.min(targetSpeed, allowed);
            }
          }
        }
      }

      // Queue cleanly behind slower/stopped NPC vehicles in the same direction & lane
      for (let j = 0; j < npcCars.length; j++) {
        if (i === j) continue;
        const other = npcCars[j];
        if (other.dir !== npc.dir) continue;
        const otherLat = getNpcLaneLateral(other, trafficRoute, other.s);
        if (Math.abs(otherLat - myLat) > 2.0) continue;
        const gap = (other.s - npc.s) * npc.dir;
        const otherHalfLen = other.kind === 'bus' ? 5.3 : 2.45;
        const minCenterGap = noseHalfLen + otherHalfLen + 2.8;
        if (gap > 0 && gap < minCenterGap + 28) {
          const safeDist = Math.max(0, gap - minCenterGap);
          const followCap = safeDist <= 0.3 ? 0 : Math.min(other.speed + safeDist * 1.1, Math.sqrt(2 * 6.5 * safeDist));
          targetSpeed = Math.min(targetSpeed, followCap);
        }
      }

      // Same-side NPCs also yield/queue behind the player vehicle when stopped or driving slower ahead
      if (npc.dir === 1 && activeRoute === trafficRoute && Math.abs(playerLateral - myLat) < 2.1) {
        const gapToPlayer = hintS - npc.s;
        const playerHalfLen = vehicleKind === 'bus' ? 5.3 : 2.45;
        const minPlayerGap = noseHalfLen + playerHalfLen + 3.0;
        if (gapToPlayer > 0 && gapToPlayer < minPlayerGap + 26) {
          const safeDist = Math.max(0, gapToPlayer - minPlayerGap);
          const followCap =
            safeDist <= 0.3 ? 0 : Math.min(Math.max(0, carSpeed) + safeDist * 1.1, Math.sqrt(2 * 6.5 * safeDist));
          targetSpeed = Math.min(targetSpeed, followCap);
        }
      }

      if (targetSpeed < npc.speed) {
        npc.speed = Math.max(targetSpeed, npc.speed - 14.5 * dt);
      } else {
        npc.speed = Math.min(targetSpeed, npc.speed + 6.5 * dt);
      }

      npc.s += npc.dir * npc.speed * dt;

      // Recycle regional vehicles smoothly outside Auckland CBD's dedicated jam zone
      const anchorS = trafficRoute === 'sh1' ? Math.max(hintS, minSh1S) : hintS;
      const minBound = trafficRoute === 'sh1' ? minSh1S : 34;
      if (npc.dir === 1) {
        if (npc.s < anchorS - 130 || npc.s > anchorS + 420 || npc.s < minBound || npc.s > maxLen) {
          const baseSpawn =
            anchorS > maxLen - 240
              ? anchorS - 105 + Math.floor(i / 2) * 34
              : anchorS + 115 + Math.floor(i / 2) * 65 + Math.random() * 35;
          npc.s = Math.min(maxLen - Math.floor(i / 2) * 18, Math.max(minBound, clampS(baseSpawn, trafficRoute)));
          npc.speed = npc.baseSpeed * 0.8;
        }
        if (trafficRoute === 'sh1' && Math.abs(npc.s - ROUNDABOUT_S) < 34) {
          npc.s = ROUNDABOUT_S + 38 + Math.floor(i / 2) * 16;
        }
      } else {
        if (npc.s < anchorS - 150 || npc.s > anchorS + 480 || npc.s < minBound || npc.s > maxLen) {
          const baseSpawn =
            anchorS > maxLen - 260
              ? maxLen - Math.floor(i / 2) * 28
              : anchorS + 210 + Math.floor(i / 2) * 70 + Math.random() * 50;
          npc.s = Math.min(maxLen, Math.max(minBound, clampS(baseSpawn, trafficRoute)));
          npc.speed = npc.baseSpeed * 0.85;
        }
        if (trafficRoute === 'sh1' && Math.abs(npc.s - ROUNDABOUT_S) < 34) {
          npc.s = ROUNDABOUT_S - 42 - Math.floor(i / 2) * 16;
        }
      }

      const f = getRouteFrame(trafficRoute, npc.s);
      const npcLat = getNpcLaneLateral(npc, trafficRoute, npc.s);
      npc.lateral = npcLat;
      npc.x = f.x + f.rx * npcLat;
      npc.y = f.y;
      npc.z = f.z + f.rz * npcLat;
      npc.heading = npc.dir === 1 ? -f.theta : -f.theta + Math.PI;

      npc.mesh.position.set(npc.x, npc.y, npc.z);
      npc.mesh.rotation.y = npc.heading;

      col.x = npc.x;
      col.y = npc.y;
      col.z = npc.z;
      col.heading = npc.heading;
      col.kind = npc.kind;
    }

    // Multi-circle overlap check against same-elevation traffic (pushes player clear & cuts speed on bump)
    if (started && trafficEnabled && activeRoute !== 'roundabout') {
      const hit = resolveTrafficCollisions(kinState, vehicleKind, allColliders, 2.2);
      if (hit.collided) {
        syncFromKinematic();
      }
    }
  }

  function updateCamera(dt: number) {
    // Exact rotated local basis for vehicle facing -Z at rotation.y = carYaw
    const fwdX = -Math.sin(carYaw);
    const fwdZ = -Math.cos(carYaw);
    const rightX = Math.cos(carYaw);
    const rightZ = -Math.sin(carYaw);

    _carPos.set(carX, carY, carZ);
    _carForward.set(fwdX, 0, fwdZ);
    _carRight.set(rightX, 0, rightZ);

    if (!started) {
      // Cinematic hero title shot orbiting softly behind & beside the touring wagon on the wet road
      const drift = Math.sin(simTime * 0.22) * 1.4;
      _camTargetPos.set(
        carX - fwdX * 7.6 + rightX * (2.6 + drift),
        carY + 2.35 + Math.sin(simTime * 0.16) * 0.14,
        carZ - fwdZ * 7.6 + rightZ * (2.6 + drift),
      );
      _camLookTarget.set(carX + fwdX * 12, carY + 1.15, carZ + fwdZ * 12);
      camera.position.lerp(_camTargetPos, camInited ? 1 - Math.exp(-3 * dt) : 1);
      if (!camInited) _currentLook.copy(_camLookTarget);
      else _currentLook.lerp(_camLookTarget, 1 - Math.exp(-4 * dt));
      camera.lookAt(_currentLook);
      camInited = true;
      return;
    }

    // Slight speed-based FOV sensation scaled cleanly for 240 km/h
    const targetFov = cameraMode === 'chase' ? 56 + Math.min(16, Math.abs(carSpeed) * 0.24) : cameraMode === 'hood' ? 62 : 66;
    currentFov = THREE.MathUtils.damp(currentFov, targetFov, 5, dt);
    if (Math.abs(camera.fov - currentFov) > 0.05) {
      camera.fov = currentFov;
      camera.updateProjectionMatrix();
    }

    const isBus = vehicleKind === 'bus';
    const isLambo = vehicleKind === 'lamborghini';
    const isJeep = vehicleKind === 'jeep';
    if (cameraMode === 'chase') {
      const baseDist = isBus ? 11.4 : isLambo ? 6.1 : 6.3;
      const baseHeight = isBus ? 4.15 : isLambo ? 2.1 : isJeep ? 2.55 : 2.35;
      const dist = baseDist + Math.min(1.4, Math.abs(carSpeed) * 0.05);
      _camTargetPos.set(
        carX - fwdX * dist,
        carY + baseHeight,
        carZ - fwdZ * dist,
      );
      _camLookTarget.set(
        carX + fwdX * (isBus ? 14 : 11),
        carY + (isBus ? 2.15 : isLambo ? 1.05 : isJeep ? 1.38 : 1.25),
        carZ + fwdZ * (isBus ? 14 : 11),
      );
      const dampAmt = 1 - Math.exp(-9.5 * dt);
      if (!camInited) {
        camera.position.copy(_camTargetPos);
        _currentLook.copy(_camLookTarget);
        camInited = true;
      } else {
        camera.position.lerp(_camTargetPos, dampAmt);
        _currentLook.lerp(_camLookTarget, 1 - Math.exp(-13 * dt));
      }
      camera.lookAt(_currentLook);
      camera.rotateZ(bodyRoll * 0.14);
    } else if (cameraMode === 'hood') {
      const hoodY = isBus ? 2.15 : isLambo ? 0.96 : isJeep ? 1.42 : 1.22;
      camera.position.set(carX + fwdX * (isBus ? 3.8 : 1.15), carY + hoodY, carZ + fwdZ * (isBus ? 3.8 : 1.15));
      _camLookTarget.set(carX + fwdX * 26, carY + (isBus ? 1.55 : isLambo ? 0.78 : isJeep ? 1.14 : 0.95), carZ + fwdZ * 26);
      camera.lookAt(_camLookTarget);
      camInited = true;
    } else {
      // Authentic New Zealand right-hand-drive cockpit view
      const eyeY = isBus ? 2.02 : isLambo ? 1.02 : isJeep ? 1.44 : 1.24;
      camera.position.set(
        carX + fwdX * (isBus ? 4.0 : 0.14) + rightX * (isBus ? 0.68 : 0.36),
        carY + eyeY,
        carZ + fwdZ * (isBus ? 4.0 : 0.14) + rightZ * (isBus ? 0.68 : 0.36),
      );
      _camLookTarget.set(
        carX + fwdX * 22 + rightX * (isBus ? 0.28 : 0.18),
        carY + (isBus ? 1.55 : isLambo ? 0.88 : isJeep ? 1.22 : 1.05),
        carZ + fwdZ * 22 + rightZ * (isBus ? 0.28 : 0.18),
      );
      camera.lookAt(_camLookTarget);
      camInited = true;
    }
  }

  let lastHudPush = 0;
  function pushHud(force = false) {
    if (!force && simTime - lastHudPush < 0.085) return;
    lastHudPush = simTime;
    const loc = getLocationInfo(activeRoute, hintS);
    const speedKmh = Math.round(Math.abs(carSpeed) * 3.6);
    let gear = 'N';
    if (gearMode === 'P') {
      gear = 'P';
    } else if (gearMode === 'R') {
      gear = 'R';
    } else if (gearMode === 'N') {
      gear = 'N';
    } else {
      const pts = gearMode === 'S' ? [48, 92, 138, 184, 218] : [38, 76, 118, 162, 202];
      const num =
        speedKmh < pts[0] ? 1 : speedKmh < pts[1] ? 2 : speedKmh < pts[2] ? 3 : speedKmh < pts[3] ? 4 : speedKmh < pts[4] ? 5 : 6;
      gear = `${gearMode}${num}`;
    }

    let nextTarget: (typeof busStationTargets)[number] | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < busStationTargets.length; i++) {
      const item = busStationTargets[i];
      if (visitedStations.has(item.st.id)) continue;
      const worldDist = Math.hypot(carX - item.pose.bayX, carZ - item.pose.bayZ);
      const routeWeight =
        item.st.route === activeRoute && item.st.s >= hintS - 18 ? 0.45 : item.st.route === activeRoute ? 0.8 : 1.35;
      const score = worldDist * routeWeight;
      if (score < bestScore) {
        bestScore = score;
        nextTarget = item;
      }
    }
    if (!nextTarget && busStationTargets.length > 0) {
      let minFallback = Infinity;
      for (let i = 0; i < busStationTargets.length; i++) {
        const item = busStationTargets[i];
        if (item.st.id === activeStationId) continue;
        const d = Math.hypot(carX - item.pose.bayX, carZ - item.pose.bayZ);
        if (d < minFallback) {
          minFallback = d;
          nextTarget = item;
        }
      }
    }
    const nextDist = nextTarget ? Math.round(Math.hypot(carX - nextTarget.pose.bayX, carZ - nextTarget.pose.bayZ)) : null;

    const totalKm = activeRoute === 'sh29' ? SH29_LENGTH / 1000 : SH1_LENGTH / 1000;
    onHudUpdate({
      started,
      finished,
      roadClosed: roadClosedHit,
      route: activeRoute,
      highwayLabel: loc.highwayLabel,
      speedKmh,
      gear,
      gearMode,
      inputMode,
      vehicleKind,
      s: hintS,
      distanceKm: Math.min(totalKm, hintS / 1000),
      totalKm,
      elapsedSec,
      locationName: interchangeLabel ?? loc.name,
      speedLimit: loc.speedLimit,
      onShoulder,
      headlightsOn,
      indicator: indicatorMode,
      indicatorOn: indicatorPhase,
      cruiseControl,
      cameraMode,
      graphicMode,
      weather,
      gradeId,
      rainIntensity,
      planarReflection: planarEnabled,
      audioEnabled: audio.isEnabled(),
      trafficEnabled,
      paintId,
      controlsOpen,
      busMode,
      visitedStationIds: Array.from(visitedStations),
      busPassengers,
      activeStationId,
      activeStationName,
      activeStationDistM,
      stationDwellProgress: Math.min(1, stationDwellSec / STATION_DWELL_SEC),
      nextStationId: nextTarget?.st.id ?? null,
      nextStationName: nextTarget?.st.name ?? null,
      nextStationDistM: nextDist,
      playerX: carX,
      playerZ: carZ,
      playerHeading: carYaw,
      sirenOn,
    });
  }

  // Event listeners
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }
    keys.add(e.code);

    if (e.code === 'KeyC') {
      const order: CameraMode[] = ['chase', 'hood', 'cockpit'];
      cameraMode = order[(order.indexOf(cameraMode) + 1) % order.length];
      camInited = false;
      pushHud(true);
    } else if (e.code === 'KeyL') {
      headlightsOn = !headlightsOn;
      (Object.values(vehicles) as PlayerVehicle[]).forEach((v) => v.setHeadlights(headlightsOn));
      pushHud(true);
    } else if (e.code === 'KeyT' && started) {
      cruiseControl = !cruiseControl;
      pushHud(true);
    } else if (e.code === 'KeyP' && started && vehicleKind === 'lamborghini') {
      sirenOn = !sirenOn;
      audio.setSiren(sirenOn);
      vehicle.setSiren?.(sirenOn);
      pushHud(true);
    } else if (e.code === 'KeyG') {
      const order: ColorGradePresetId[] = ['west-coast', 'overcast', 'dusk', 'clearing'];
      applyGrade(order[(order.indexOf(gradeId) + 1) % order.length]);
    } else if (e.code === 'KeyH') {
      controlsOpen = !controlsOpen;
      pushHud(true);
    } else if (e.code === 'KeyQ' && started) {
      setIndicatorMode(indicatorMode === 'left' ? 'off' : 'left');
    } else if (e.code === 'KeyE' && started) {
      setIndicatorMode(indicatorMode === 'right' ? 'off' : 'right');
    } else if (e.code === 'KeyZ' && started) {
      setIndicatorMode(indicatorMode === 'hazard' ? 'off' : 'hazard');
    } else if (e.code === 'BracketLeft') {
      const order: GearMode[] = ['P', 'R', 'N', 'D', 'S'];
      const idx = order.indexOf(gearMode);
      if (idx > 0) {
        gearMode = order[idx - 1];
        pushHud(true);
      }
    } else if (e.code === 'BracketRight') {
      const order: GearMode[] = ['P', 'R', 'N', 'D', 'S'];
      const idx = order.indexOf(gearMode);
      if (idx < order.length - 1) {
        gearMode = order[idx + 1];
        pushHud(true);
      }
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h);
    planarRefl.resize(w, h);
    postProcess?.resize(w, h, pr);
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  // Main render loop with software-WebGL pacing via afterDraw
  let frameId = 0;
  let lastTs = performance.now();
  let disposed = false;

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function tick(now: number) {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    simTime += dt;

    stepPhysics(dt);
    stepNpcTraffic(dt);

    // Update vehicle transform & animated wipers
    vehicle.root.position.set(carX, carY, carZ);
    vehicle.root.rotation.y = carYaw;
    const wipersActive = weather !== 'sunny' && rainIntensity > 0.08;
    if (wipersActive) {
      wiperPhase += dt * (weather === 'snow' ? 1.5 + rainIntensity * 1.4 : 2.2 + rainIntensity * 3.8);
    }
    const wiperAngle = wipersActive ? Math.abs(Math.sin(wiperPhase)) * 1.18 - 0.1 : 0;
    vehicle.updateVisuals(wheelSpin, steerAngle, wiperAngle, bodyRoll, bodyPitch, simTime);

    // Smooth snow accumulation & road wetness per weather mode
    const targetSnow = weather === 'snow' ? 0.35 + rainIntensity * 0.65 : 0.0;
    snowAmount = THREE.MathUtils.damp(snowAmount, targetSnow, 2.2, dt);
    const effectiveWetness = weather === 'rainy' ? rainIntensity : weather === 'snow' ? 0.18 : 0.0;

    // Stream world chunks & update sky / lighting / precipitation / town traffic signals
    updateCamera(dt);
    world.update(hintS, camera.position, activeRoute, simTime);
    world.setSnowFrost(snowAmount);
    skyEnv.update(simTime, camera.position);
    updateLightsPosition();

    rain.update(dt, simTime, camera.position, _carPos, _carForward, _carRight, carSpeed, rainIntensity, weather);

    const allowReflections = planarEnabled && graphicMode !== 'relaxed';
    wetUniforms.uTime.value = simTime;
    wetUniforms.uRainIntensity.value = effectiveWetness;
    wetUniforms.uSnowAmount.value = snowAmount;
    wetUniforms.uReflectionEnabled.value = allowReflections ? 1.0 : 0.0;
    wetUniforms.uPlaneY.value = carY;

    // Render live planar reflection pass across the wet road plane
    if (allowReflections && effectiveWetness > 0.05) {
      planarRefl.render(renderer, scene, camera, carY, world.reflectionHiddenObjects, skyEnv.skyMesh);
    }

    // Main render pass (EffectComposer with bloom + NZ color grade on GPU, direct render on software WebGL)
    if (postProcess) {
      postProcess.update(simTime);
      postProcess.render();
    } else {
      renderer.render(scene, camera);
    }

    pushHud(false);

    if (isSoftwareGl) {
      afterDraw(() => tick(performance.now()));
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  applyWeather('sunny');
  frameId = requestAnimationFrame(tick);

  return {
    startDrive: () => {
      started = true;
      audio.initAndEnable();
      pushHud(true);
    },
    goHome: () => {
      started = false;
      busMode = false;
      stationDwellSec = 0;
      cruiseControl = false;
      wheelSteer = 0;
      touchState.throttle = false;
      touchState.brake = false;
      touchState.left = false;
      touchState.right = false;
      setIndicatorMode('off');
      elapsedSec = 0;
      placeCarOnRoad(25, -2.72, 'sh1');
      pushHud(true);
    },
    jumpToSection: (section: RouteSectionId) => {
      if (section === 'tauranga') {
        placeCarOnRoad(TAURANGA_CITY_START + 25, -3.26, 'sh29');
      } else if (section === 'tauriko') {
        placeCarOnRoad(TAURIKO_START + 25, -3.26, 'sh29');
      } else if (section === 'hamilton') {
        placeCarOnRoad(HAMILTON_START + 25, -3.26, 'sh1');
      } else if (section === 'roundabout') {
        placeCarOnRoad(ROUNDABOUT_S - 115, -3.26, 'sh1');
      } else if (section === 'taupo') {
        placeCarOnRoad(TAUPO_START - 40, -3.26, 'sh1');
      } else {
        placeCarOnRoad(25, -2.72, 'sh1');
      }
      started = true;
      audio.initAndEnable();
      pushHud(true);
    },
    setCameraMode: (mode: CameraMode) => {
      cameraMode = mode;
      camInited = false;
      pushHud(true);
    },
    setWeather: (w: WeatherMode) => {
      applyWeather(w);
    },
    setGrade: (id: ColorGradePresetId) => {
      applyGrade(id);
    },
    setRainIntensity: (val: number) => {
      rainIntensity = Math.max(0, Math.min(1, val));
      pushHud(true);
    },
    setPlanarReflection: (enabled: boolean) => {
      planarEnabled = enabled;
      pushHud(true);
    },
    setCruiseControl: (enabled: boolean) => {
      cruiseControl = enabled;
      pushHud(true);
    },
    setHeadlights: (on: boolean) => {
      headlightsOn = on;
      (Object.values(vehicles) as PlayerVehicle[]).forEach((v) => v.setHeadlights(on));
      pushHud(true);
    },
    toggleIndicator: (mode: Exclude<IndicatorMode, 'off'>) => {
      setIndicatorMode(indicatorMode === mode ? 'off' : mode);
    },
    setAudioEnabled: (enabled: boolean) => {
      audio.setEnabled(enabled);
      pushHud(true);
    },
    setTrafficEnabled: (enabled: boolean) => {
      trafficEnabled = enabled;
      pushHud(true);
    },
    setCarPaint: (id: CarPaintId) => {
      paintId = id;
      const opt = CAR_PAINTS.find((p) => p.id === id) ?? CAR_PAINTS[0];
      (Object.values(vehicles) as PlayerVehicle[]).forEach((v) => v.setPaint(opt.hex));
      pushHud(true);
    },
    setInputMode: (mode: InputMode) => {
      inputMode = mode;
      wheelSteer = 0;
      touchState.throttle = false;
      touchState.brake = false;
      touchState.left = false;
      touchState.right = false;
      pushHud(true);
    },
    setGearMode: (mode: GearMode) => {
      gearMode = mode;
      if (mode !== 'D') cruiseControl = false;
      pushHud(true);
    },
    setWheelSteer: (val: number) => {
      wheelSteer = Math.max(-1, Math.min(1, val));
    },
    setVehicleKind: (kind: VehicleKind) => {
      if (kind !== 'lamborghini' && sirenOn) {
        sirenOn = false;
        audio.setSiren(false);
        (Object.values(vehicles) as PlayerVehicle[]).forEach((v) => v.setSiren?.(false));
      }
      applyVehicleKind(kind);
      pushHud(true);
    },
    setSiren: (on: boolean) => {
      if (vehicleKind !== 'lamborghini') return;
      sirenOn = on;
      audio.setSiren(on);
      vehicle.setSiren?.(on);
      pushHud(true);
    },
    setBusMode: (enabled: boolean, jumpStart = false) => {
      busMode = enabled;
      stationDwellSec = 0;
      if (enabled) {
        applyVehicleKind('bus');
        if (!started || jumpStart) {
          visitedStations.clear();
          stationCooldowned.clear();
          busPassengers = 14;
          placeCarOnRoad(18, -6.22, 'sh1');
          started = true;
          audio.initAndEnable();
        }
      }
      pushHud(true);
    },
    jumpToStation: (stationId: string) => {
      const target = busStationTargets.find((item) => item.st.id === stationId) ?? busStationTargets[0];
      if (!target) return;
      busMode = true;
      stationDwellSec = 0;
      applyVehicleKind('bus');
      const startS = Math.max(8, target.st.s - 15);
      const lat = target.st.route === 'sh1' && startS < AUCKLAND_END ? -6.22 : -(target.pose.halfW - 1.45);
      placeCarOnRoad(startS, lat, target.st.route);
      started = true;
      audio.initAndEnable();
      pushHud(true);
    },
    setGraphicMode: (mode: GraphicMode) => {
      graphicMode = mode;
      applyGrade(gradeId);
    },
    setControlsOpen: (open: boolean) => {
      controlsOpen = open;
      pushHud(true);
    },
    setTouchInput: (input) => {
      if (input.throttle !== undefined) touchState.throttle = input.throttle;
      if (input.brake !== undefined) touchState.brake = input.brake;
      if (input.left !== undefined) touchState.left = input.left;
      if (input.right !== undefined) touchState.right = input.right;
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      world.dispose();
      (Object.values(vehicles) as PlayerVehicle[]).forEach((v) => v.dispose());
      rain.dispose();
      skyEnv.dispose();
      planarRefl.dispose();
      postProcess?.dispose();
      textures.dispose();
      audio.dispose();
      renderer.dispose();
    },
  };
}
