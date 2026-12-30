import type { GearMode, VehicleKind } from './types';

export interface KinematicProfile {
  kind: VehicleKind;
  /** Forward acceleration rate in m/s² */
  accelRate: number;
  /** Drive ('D') mode acceleration multiplier */
  driveAccelMultiplier: number;
  /** Sport ('S') mode acceleration multiplier */
  sportAccelMultiplier: number;
  /** Braking deceleration rate in m/s² */
  brakeRate: number;
  /** Rolling-friction deceleration rate when coasting on sealed road (m/s²) */
  rollingDecel: number;
  /** Extra rolling-friction deceleration when on gravel shoulder (m/s²) */
  shoulderRollingDecel: number;
  /** Forward top speed in m/s */
  maxSpeed: number;
  /** Reverse top speed magnitude in m/s */
  maxReverseSpeed: number;
  /** Reverse acceleration rate in m/s² */
  reverseAccelRate: number;
  /** Peak steering yaw rate in rad/s at optimal cornering speed */
  turnRate: number;
  /** Maximum steering responsiveness speed threshold (m/s) */
  turnRampSpeed: number;
  /** High-speed steering damping strength (higher = steadier at motorway speeds) */
  highSpeedDamping: number;
  /** Steering angle smoothing speed when turning in (1/s) */
  steerResponse: number;
  /** Steering angle return-to-center smoothing speed (1/s) */
  steerReturnResponse: number;
  /** Longitudinal center offsets (local Z, negative = front, positive = rear) for multi-circle collisions */
  circleOffsets: readonly number[];
  /** Radius of each collision circle (m) */
  circleRadius: number;
  /** Reference visual front wheel angle at full lock (rad) */
  maxVisualWheelAngle: number;
}

export const VEHICLE_PROFILES: Record<VehicleKind, KinematicProfile> = {
  car: {
    kind: 'car',
    accelRate: 10.6,
    driveAccelMultiplier: 1 / 3,
    sportAccelMultiplier: 1.32,
    brakeRate: 18.5,
    rollingDecel: 2.35,
    shoulderRollingDecel: 5.4,
    maxSpeed: 240 / 3.6, // 240 km/h (66.67 m/s)
    maxReverseSpeed: 11.5,
    reverseAccelRate: 7.2,
    turnRate: 1.48,
    turnRampSpeed: 6.5,
    highSpeedDamping: 0.048,
    steerResponse: 7.8,
    steerReturnResponse: 11.0,
    circleOffsets: [-1.25, 1.25], // Front and rear circles
    circleRadius: 1.02,
    maxVisualWheelAngle: 0.48,
  },
  sport: {
    kind: 'sport',
    accelRate: 12.8,
    driveAccelMultiplier: 1 / 3,
    sportAccelMultiplier: 1.42,
    brakeRate: 21.0,
    rollingDecel: 2.15,
    shoulderRollingDecel: 5.8,
    maxSpeed: 240 / 3.6, // 240 km/h (66.67 m/s)
    maxReverseSpeed: 12.0,
    reverseAccelRate: 7.8,
    turnRate: 1.62,
    turnRampSpeed: 6.0,
    highSpeedDamping: 0.045,
    steerResponse: 9.2,
    steerReturnResponse: 12.5,
    circleOffsets: [-1.2, 1.2],
    circleRadius: 1.0,
    maxVisualWheelAngle: 0.5,
  },
  ute: {
    kind: 'ute',
    accelRate: 9.4,
    driveAccelMultiplier: 1 / 3,
    sportAccelMultiplier: 1.26,
    brakeRate: 16.5,
    rollingDecel: 2.5,
    shoulderRollingDecel: 4.5, // Better gravel stability
    maxSpeed: 220 / 3.6, // 220 km/h (61.11 m/s)
    maxReverseSpeed: 11.0,
    reverseAccelRate: 6.8,
    turnRate: 1.32,
    turnRampSpeed: 7.0,
    highSpeedDamping: 0.052,
    steerResponse: 6.8,
    steerReturnResponse: 9.8,
    circleOffsets: [-1.45, 1.45],
    circleRadius: 1.08,
    maxVisualWheelAngle: 0.45,
  },
  jeep: {
    kind: 'jeep',
    accelRate: 9.8,
    driveAccelMultiplier: 1 / 3,
    sportAccelMultiplier: 1.28,
    brakeRate: 16.8,
    rollingDecel: 2.45,
    shoulderRollingDecel: 3.4, // Best rough-verge off-road grip
    maxSpeed: 205 / 3.6, // 205 km/h (56.94 m/s)
    maxReverseSpeed: 11.2,
    reverseAccelRate: 7.0,
    turnRate: 1.38,
    turnRampSpeed: 6.8,
    highSpeedDamping: 0.052,
    steerResponse: 7.2,
    steerReturnResponse: 10.2,
    circleOffsets: [-1.28, 1.28],
    circleRadius: 1.08,
    maxVisualWheelAngle: 0.47,
  },
  lamborghini: {
    kind: 'lamborghini',
    accelRate: 17.5,
    driveAccelMultiplier: 0.42,
    sportAccelMultiplier: 1.48,
    brakeRate: 26.0,
    rollingDecel: 2.0,
    shoulderRollingDecel: 6.2,
    maxSpeed: 325 / 3.6, // 325 km/h (90.28 m/s)
    maxReverseSpeed: 13.5,
    reverseAccelRate: 8.5,
    turnRate: 1.78,
    turnRampSpeed: 5.5,
    highSpeedDamping: 0.042,
    steerResponse: 10.5,
    steerReturnResponse: 13.5,
    circleOffsets: [-1.22, 1.22],
    circleRadius: 1.04,
    maxVisualWheelAngle: 0.5,
  },
  kia: {
    kind: 'kia',
    accelRate: 12.0,
    driveAccelMultiplier: 1 / 3,
    sportAccelMultiplier: 1.36,
    brakeRate: 19.5,
    rollingDecel: 2.2,
    shoulderRollingDecel: 5.2,
    maxSpeed: 245 / 3.6, // 245 km/h (68.06 m/s)
    maxReverseSpeed: 11.8,
    reverseAccelRate: 7.5,
    turnRate: 1.54,
    turnRampSpeed: 6.2,
    highSpeedDamping: 0.046,
    steerResponse: 8.4,
    steerReturnResponse: 11.6,
    circleOffsets: [-1.24, 1.24],
    circleRadius: 1.02,
    maxVisualWheelAngle: 0.48,
  },
  bus: {
    kind: 'bus',
    accelRate: 5.8,
    driveAccelMultiplier: 1 / 3,
    sportAccelMultiplier: 1.18,
    brakeRate: 11.8,
    rollingDecel: 1.85,
    shoulderRollingDecel: 4.1,
    maxSpeed: 140 / 3.6, // 140 km/h (38.89 m/s)
    maxReverseSpeed: 8.0,
    reverseAccelRate: 4.2,
    turnRate: 0.88, // Wider turning radius for the bus
    turnRampSpeed: 8.0,
    highSpeedDamping: 0.056,
    steerResponse: 4.6,
    steerReturnResponse: 6.8,
    circleOffsets: [-3.1, 0.0, 3.1], // Front, center, and rear circles
    circleRadius: 1.36,
    maxVisualWheelAngle: 0.42,
  },
};

export interface KinematicState {
  x: number;
  y: number;
  z: number;
  /** Heading angle in radians around +Y (0 = facing -Z, +CCW / left) */
  heading: number;
  /** Signed forward speed in m/s (negative = reversing) */
  speed: number;
  /** Smoothed steering input in [-1, 1] (+1 = left, -1 = right) */
  steerInput: number;
  /** Visual front wheel angle in radians (+ = left) */
  visualSteer: number;
}

export interface KinematicInput {
  throttlePressed: boolean;
  brakePressed: boolean;
  handbrake: boolean;
  /** Raw steering intent in [-1, 1] (+1 = left, -1 = right) */
  rawSteer: number;
  gearMode: GearMode;
  onShoulder: boolean;
  cruiseControl: boolean;
  cruiseTargetMs: number;
}

export interface KinematicStepResult {
  throttle: number;
  brake: number;
  yawRate: number;
  lateralAccel: number;
}

export interface CollisionCircle {
  x: number;
  z: number;
  r: number;
}

export interface TrafficCollider {
  x: number;
  y: number;
  z: number;
  heading: number;
  kind: VehicleKind;
}

export interface CollisionResult {
  collided: boolean;
  impactSpeed: number;
  pushX: number;
  pushZ: number;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Lightweight 2D kinematic driving step:
 * - Simple acceleration, braking, and rolling-friction deceleration rates
 * - Smooth speed-scaled steering with high-speed damping and reverse direction flipping
 * - Position integrated each frame from speed and heading angle
 */
export function stepKinematicVehicle(
  state: KinematicState,
  input: KinematicInput,
  profile: KinematicProfile,
  dt: number,
): KinematicStepResult {
  let throttle = 0;
  let brake = 0;

  if (input.gearMode === 'P') {
    brake = 1.6;
  } else if (input.gearMode === 'N') {
    if (input.brakePressed) brake = 1.0;
  } else if (input.gearMode === 'R') {
    if (input.throttlePressed) throttle = -1.0;
    if (input.brakePressed) brake = 1.0;
  } else {
    // Drive ('D') or Sport ('S')
    if (input.throttlePressed) {
      throttle = input.gearMode === 'S' ? profile.sportAccelMultiplier : 1.0;
    } else if (input.cruiseControl && input.gearMode === 'D') {
      const err = input.cruiseTargetMs - state.speed;
      if (err > 0.35) throttle = Math.min(0.7, err * 0.35);
      else if (err < -0.5) brake = Math.min(0.55, -err * 0.28);
    }
    if (input.brakePressed) brake = 1.0;
  }

  if (input.handbrake) {
    brake = Math.max(brake, 1.35);
  }

  // 1. Speed update using simple acceleration, braking, and rolling-friction deceleration rates
  const shoulderScale = input.onShoulder ? 0.72 : 1.0;
  const rollingRate = input.onShoulder ? profile.shoulderRollingDecel : profile.rollingDecel;

  if (input.gearMode === 'P') {
    state.speed = damp(state.speed, 0, 14, dt);
    if (Math.abs(state.speed) < 0.05) state.speed = 0;
  } else if (brake > 0) {
    const decel = profile.brakeRate * brake * (input.onShoulder ? 0.78 : 1.0);
    const step = Math.min(Math.abs(state.speed), decel * dt);
    state.speed -= Math.sign(state.speed) * step;
    if (Math.abs(state.speed) < 0.04) state.speed = 0;
  } else if (throttle > 0) {
    // If rolling backward while pressing throttle in D/S, brake cleanly toward zero first
    if (state.speed < -0.1) {
      state.speed += Math.min(Math.abs(state.speed), profile.brakeRate * dt);
    } else {
      const gearAccelScale = input.gearMode === 'D' ? profile.driveAccelMultiplier : 1.0;
      state.speed += profile.accelRate * gearAccelScale * throttle * shoulderScale * dt;
    }
  } else if (throttle < 0) {
    // Reverse throttle: brake forward motion first, then accelerate backward
    if (state.speed > 0.1) {
      state.speed -= Math.min(state.speed, profile.brakeRate * dt);
    } else {
      state.speed += throttle * profile.reverseAccelRate * shoulderScale * dt;
    }
  } else {
    // Rolling-friction deceleration when coasting
    const rollStep = Math.min(Math.abs(state.speed), rollingRate * dt);
    state.speed -= Math.sign(state.speed) * rollStep;
    if (Math.abs(state.speed) < 0.03) state.speed = 0;
  }

  state.speed = clamp(state.speed, -profile.maxReverseSpeed, profile.maxSpeed);

  // 2. Smooth steering input with high-speed damping for steadier motorway handling
  const targetSteer = clamp(input.rawSteer, -1, 1);
  const steerLambda = Math.abs(targetSteer) > 0.02 ? profile.steerResponse : profile.steerReturnResponse;
  state.steerInput = damp(state.steerInput, targetSteer, steerLambda, dt);

  const absSpeed = Math.abs(state.speed);
  // Ramp turn authority up from standstill so vehicle can't pivot in place
  const lowSpeedScale = clamp(absSpeed / profile.turnRampSpeed, 0, 1);
  // High-speed damping: steadier, calmer yaw rate at motorway speeds
  const highSpeedFactor = 1 / (1 + profile.highSpeedDamping * absSpeed);
  // Flip steering direction while reversing
  const directionSign = state.speed >= 0 ? 1 : -1;

  const yawRate = state.steerInput * profile.turnRate * lowSpeedScale * highSpeedFactor * directionSign;
  state.heading += yawRate * dt;

  // Visual wheel angle reflects actual front steering angle attenuated slightly at speed
  const visualAtten = clamp(1 / (1 + 0.025 * absSpeed), 0.25, 1.0);
  state.visualSteer = state.steerInput * profile.maxVisualWheelAngle * visualAtten;

  // 3. Position update from speed and heading angle (local -Z forward)
  const fwdX = -Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);
  state.x += fwdX * state.speed * dt;
  state.z += fwdZ * state.speed * dt;

  return {
    throttle,
    brake,
    yawRate,
    lateralAccel: state.speed * yawRate,
  };
}

/**
 * Populates world-space collision circles along a vehicle's heading axis.
 * Cars use 2 circles (front/rear); buses use 3 circles (front/center/rear).
 */
export function fillVehicleCircles(
  x: number,
  z: number,
  heading: number,
  kind: VehicleKind,
  out: CollisionCircle[],
): number {
  const profile = VEHICLE_PROFILES[kind];
  const sinH = Math.sin(heading);
  const cosH = Math.cos(heading);
  const count = profile.circleOffsets.length;

  for (let i = 0; i < count; i++) {
    // Local Z offset rotated around +Y by heading: worldX = x + localZ * sinH, worldZ = z + localZ * cosH
    const offset = profile.circleOffsets[i];
    if (!out[i]) {
      out[i] = { x: 0, z: 0, r: profile.circleRadius };
    }
    out[i].x = x + offset * sinH;
    out[i].z = z + offset * cosH;
    out[i].r = profile.circleRadius;
  }

  return count;
}

// Reusable scratch arrays to keep per-frame collision checks GC-free
const _playerCircles: CollisionCircle[] = [
  { x: 0, z: 0, r: 1 },
  { x: 0, z: 0, r: 1 },
  { x: 0, z: 0, r: 1 },
];
const _otherCircles: CollisionCircle[] = [
  { x: 0, z: 0, r: 1 },
  { x: 0, z: 0, r: 1 },
  { x: 0, z: 0, r: 1 },
];

/**
 * Multi-circle overlap check between the player and same-elevation traffic.
 * Pushes the player clear of any overlapping circle pair and cuts speed on impact.
 */
export function resolveTrafficCollisions(
  player: KinematicState,
  playerKind: VehicleKind,
  traffic: readonly TrafficCollider[],
  elevationTolerance = 2.2,
): CollisionResult {
  const pCount = fillVehicleCircles(player.x, player.z, player.heading, playerKind, _playerCircles);

  let collided = false;
  let totalPushX = 0;
  let totalPushZ = 0;
  let maxOverlap = 0;

  for (let t = 0; t < traffic.length; t++) {
    const npc = traffic[t];
    // Ignore traffic on a different elevation
    if (Math.abs(npc.y - player.y) > elevationTolerance) continue;

    // Quick broad-phase rejection before multi-circle narrow phase
    const broadDx = player.x - npc.x;
    const broadDz = player.z - npc.z;
    const broadMax = playerKind === 'bus' || npc.kind === 'bus' ? 9.5 : 5.8;
    if (broadDx * broadDx + broadDz * broadDz > broadMax * broadMax) continue;

    const oCount = fillVehicleCircles(npc.x, npc.z, npc.heading, npc.kind, _otherCircles);

    let bestOverlap = 0;
    let bestNx = 0;
    let bestNz = 0;

    for (let i = 0; i < pCount; i++) {
      const pc = _playerCircles[i];
      for (let j = 0; j < oCount; j++) {
        const oc = _otherCircles[j];
        const dx = pc.x - oc.x;
        const dz = pc.z - oc.z;
        const minDist = pc.r + oc.r;
        const distSq = dx * dx + dz * dz;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = minDist - dist;
          let nx = 0;
          let nz = 0;
          if (dist > 1e-4) {
            nx = dx / dist;
            nz = dz / dist;
          } else {
            // Degenerate coincident centers: push perpendicular to heading
            nx = Math.cos(player.heading);
            nz = -Math.sin(player.heading);
          }

          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            bestNx = nx;
            bestNz = nz;
          }
        }
      }
    }

    if (bestOverlap > 0) {
      collided = true;
      const pushDist = bestOverlap + 0.04;
      const px = bestNx * pushDist;
      const pz = bestNz * pushDist;
      totalPushX += px;
      totalPushZ += pz;
      if (bestOverlap > maxOverlap) maxOverlap = bestOverlap;
    }
  }

  let impactSpeed = 0;
  if (collided) {
    player.x += totalPushX;
    player.z += totalPushZ;
    impactSpeed = Math.abs(player.speed);

    // Cut speed proportionally when bumping into another vehicle
    const speedKeep = maxOverlap > 0.45 ? 0.35 : 0.52;
    player.speed *= speedKeep;
    if (Math.abs(player.speed) < 0.25) {
      player.speed = 0;
    }
  }

  return {
    collided,
    impactSpeed,
    pushX: totalPushX,
    pushZ: totalPushZ,
  };
}
