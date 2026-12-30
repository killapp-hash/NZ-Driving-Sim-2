import * as THREE from 'three';
import type { TextureLibrary } from './textures';

export interface PlayerVehicle {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Group[]; // [FL, FR, RL, RR]
  wheelPivots: THREE.Group[]; // [FL, FR]
  steeringWheel: THREE.Mesh;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightSpotL: THREE.SpotLight;
  headlightSpotR: THREE.SpotLight;
  beamGroup: THREE.Group;
  paintMat: THREE.MeshPhysicalMaterial;
  setPaint: (hex: string) => void;
  setHeadlights: (on: boolean) => void;
  setBraking: (on: boolean) => void;
  setIndicators: (leftOn: boolean, rightOn: boolean) => void;
  setSiren: (on: boolean) => void;
  updateVisuals: (wheelSpin: number, steerAngle: number, wiperAngle: number, roll: number, pitch: number, simTime?: number) => void;
  dispose: () => void;
}

function createWheel(
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  rotorMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  // Tire rotated so rolling axis is local X
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.23, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  g.add(tire);

  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.24, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  g.add(rim);

  // Subtle alloy spokes so rotation reads crisply
  const spokeGeo = new THREE.BoxGeometry(0.25, 0.36, 0.045);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.rotation.x = (i * Math.PI) / 3;
    g.add(spoke);
  }

  const rotorGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.26, 12);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  g.add(rotor);

  return g;
}

/**
 * Composite multi-part NZ AWD touring wagon built with sculpted bevelled ExtrudeGeometry
 * hull, clearcoat PBR paint, dark matte cladding, spinning/steering wheels, glowing lights,
 * cockpit dashboard/steering wheel, and dual animated wipers. Forward direction is -Z.
 */
export function createPlayerVehicle(
  textures: TextureLibrary,
  initialHex: string,
  variant: 'car' | 'sport' | 'ute' | 'jeep' | 'lamborghini' | 'kia' = 'car',
): PlayerVehicle {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: initialHex,
    metalness: 0.62,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.45,
  });

  const claddingMat = new THREE.MeshStandardMaterial({
    color: '#1b1f23',
    metalness: 0.08,
    roughness: 0.78, // Strong >= 0.45 roughness contrast against clearcoat paint
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#cfd6dc',
    metalness: 0.94,
    roughness: 0.18,
    envMapIntensity: 1.6,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#18242e',
    metalness: 0.1,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.72,
    envMapIntensity: 1.8,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#151719',
    metalness: 0.04,
    roughness: 0.84,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: '#a8b0b7',
    metalness: 0.88,
    roughness: 0.24,
  });

  const rotorMat = new THREE.MeshStandardMaterial({
    color: '#3c4045',
    metalness: 0.72,
    roughness: 0.42,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff9eb',
    emissive: new THREE.Color('#fff2cf'),
    emissiveIntensity: 3.4,
    roughness: 0.1,
    metalness: 0.1,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#b81d24',
    emissive: new THREE.Color('#ff221d'),
    emissiveIntensity: 1.6,
    roughness: 0.15,
    metalness: 0.1,
  });

  const leftIndMat = new THREE.MeshStandardMaterial({
    color: '#4a2e08',
    emissive: new THREE.Color('#ff9d00'),
    emissiveIntensity: 0.0,
    roughness: 0.18,
    metalness: 0.08,
  });
  const rightIndMat = leftIndMat.clone();
  let sirenActive = false;

  const plateTex = textures.createSignTexture(
    'nz-plate-player',
    (ctx, w, h) => {
      ctx.fillStyle = '#e8ecf0';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#111827';
      ctx.font = '800 84px "Overpass", "Highway Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SH1AKL', w / 2, h / 2 + 5);
    },
    256,
    128,
  );
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.45, metalness: 0.15 });

  // Side profile sculpted hull extruded along X (-width/2 to +width/2)
  const profile = new THREE.Shape();
  if (variant === 'sport') {
    profile.moveTo(-2.14, 0.28);
    profile.lineTo(-2.22, 0.62);
    profile.lineTo(-2.12, 0.86);
    profile.lineTo(-1.35, 1.24); // Fastback roofline
    profile.lineTo(-0.08, 1.26);
    profile.lineTo(0.86, 0.84);  // Swept windshield
    profile.lineTo(2.04, 0.72);
    profile.lineTo(2.24, 0.44);
    profile.lineTo(2.14, 0.26);
    profile.lineTo(-2.14, 0.28);
  } else if (variant === 'ute') {
    profile.moveTo(-2.36, 0.44);
    profile.lineTo(-2.4, 0.94);  // High tailgate
    profile.lineTo(-0.36, 0.96); // Open rear cargo tray top
    profile.lineTo(-0.22, 1.62); // Upright rear cab wall
    profile.lineTo(0.68, 1.62);  // Double-cab roof
    profile.lineTo(1.2, 1.08);   // Windshield
    profile.lineTo(2.24, 0.98);  // Tall flat bonnet
    profile.lineTo(2.38, 0.68);
    profile.lineTo(2.28, 0.42);
    profile.lineTo(-2.36, 0.44);
  } else if (variant === 'jeep') {
    profile.moveTo(-2.06, 0.48);
    profile.lineTo(-2.12, 0.92);
    profile.lineTo(-2.02, 1.74); // Boxy upright Wrangler hardtop
    profile.lineTo(0.58, 1.74);  // Flat square roof
    profile.lineTo(0.98, 1.12);  // Steep off-road windshield
    profile.lineTo(2.18, 1.06);  // Tall flat bonnet
    profile.lineTo(2.28, 0.68);
    profile.lineTo(2.18, 0.46);
    profile.lineTo(-2.06, 0.48);
  } else if (variant === 'lamborghini') {
    profile.moveTo(-2.14, 0.23);
    profile.lineTo(-2.24, 0.58);
    profile.lineTo(-2.1, 0.78);  // Low rear engine deck
    profile.lineTo(-1.12, 0.88);
    profile.lineTo(-0.46, 1.10); // Razor-low mid-engine cabin
    profile.lineTo(0.28, 1.10);
    profile.lineTo(1.28, 0.64);  // Steeply raked wedge windshield
    profile.lineTo(2.24, 0.45);  // Sharp low supercar nose
    profile.lineTo(2.34, 0.24);
    profile.lineTo(2.22, 0.20);
    profile.lineTo(-2.14, 0.23);
  } else if (variant === 'kia') {
    profile.moveTo(-2.18, 0.33);
    profile.lineTo(-2.24, 0.72);
    profile.lineTo(-2.12, 1.02); // Ducktail fastback rear
    profile.lineTo(-1.5, 1.38);  // Aerodynamic crossover roofline
    profile.lineTo(0.22, 1.40);
    profile.lineTo(0.98, 0.94);  // Slept windshield
    profile.lineTo(2.12, 0.80);
    profile.lineTo(2.28, 0.50);
    profile.lineTo(2.16, 0.31);
    profile.lineTo(-2.18, 0.33);
  } else {
    profile.moveTo(-2.22, 0.34); // rear bumper bottom
    profile.lineTo(-2.28, 0.68); // rear bumper edge
    profile.lineTo(-2.2, 0.96);  // tailgate lower
    profile.lineTo(-1.82, 1.44); // sloping wagon hatch
    profile.lineTo(0.28, 1.47);  // roof rear->front
    profile.lineTo(0.95, 0.98);  // windshield slope
    profile.lineTo(2.06, 0.84);  // hood front edge
    profile.lineTo(2.26, 0.56);  // front nose
    profile.lineTo(2.18, 0.32);  // front lower lip
    profile.lineTo(-2.22, 0.34);
  }

  const extrudeDepth = variant === 'lamborghini' ? 1.82 : variant === 'ute' ? 1.74 : 1.66;
  const extrudeGeo = new THREE.ExtrudeGeometry(profile, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.08,
    bevelThickness: 0.08,
  });
  // Rotate so shape +X points forward (-Z) and extrude depth centers on X = 0
  extrudeGeo.translate(0, 0, -extrudeDepth * 0.5);
  extrudeGeo.rotateY(Math.PI / 2);

  const chassis = new THREE.Mesh(extrudeGeo, paintMat);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // Dark matte lower body cladding / side skirts / bumpers
  const skirtW = variant === 'lamborghini' ? 2.02 : variant === 'ute' ? 1.96 : variant === 'jeep' ? 1.92 : 1.88;
  const skirtLen = variant === 'ute' ? 4.74 : variant === 'lamborghini' ? 4.58 : variant === 'jeep' ? 4.4 : 4.46;
  const skirtGeo = new THREE.BoxGeometry(skirtW, variant === 'jeep' ? 0.22 : 0.18, skirtLen);
  const skirt = new THREE.Mesh(skirtGeo, claddingMat);
  skirt.position.set(
    0,
    variant === 'ute' ? 0.46 : variant === 'jeep' ? 0.51 : variant === 'lamborghini' ? 0.25 : variant === 'sport' ? 0.31 : 0.38,
    0.02,
  );
  skirt.castShadow = true;
  bodyGroup.add(skirt);

  // Wheel arch flares (4)
  const archX = variant === 'lamborghini' ? 0.96 : variant === 'ute' || variant === 'jeep' ? 0.94 : 0.89;
  const archRearZ = variant === 'ute' ? 1.52 : variant === 'jeep' ? 1.32 : 1.38;
  const archOffsets: [number, number][] = [
    [-archX, -1.36],
    [archX, -1.36],
    [-archX, archRearZ],
    [archX, archRearZ],
  ];
  const archGeo = new THREE.BoxGeometry(0.14, variant === 'jeep' ? 0.2 : 0.16, 0.86);
  for (const [ax, az] of archOffsets) {
    const arch = new THREE.Mesh(archGeo, claddingMat);
    arch.position.set(ax, variant === 'ute' ? 0.72 : variant === 'jeep' ? 0.78 : variant === 'lamborghini' ? 0.56 : 0.62, az);
    bodyGroup.add(arch);
  }

  // Glossy dark greenhouse cabin glass overlay (recessed cleanly)
  const glassProfile = new THREE.Shape();
  if (variant === 'sport') {
    glassProfile.moveTo(-1.3, 0.88);
    glassProfile.lineTo(-1.12, 1.2);
    glassProfile.lineTo(-0.1, 1.22);
    glassProfile.lineTo(0.76, 0.86);
    glassProfile.lineTo(-1.3, 0.88);
  } else if (variant === 'ute') {
    glassProfile.moveTo(-0.24, 1.04);
    glassProfile.lineTo(-0.18, 1.56);
    glassProfile.lineTo(0.62, 1.56);
    glassProfile.lineTo(1.12, 1.08);
    glassProfile.lineTo(-0.24, 1.04);
  } else if (variant === 'jeep') {
    glassProfile.moveTo(-1.88, 1.14);
    glassProfile.lineTo(-1.84, 1.66);
    glassProfile.lineTo(0.5, 1.66);
    glassProfile.lineTo(0.92, 1.14);
    glassProfile.lineTo(-1.88, 1.14);
  } else if (variant === 'lamborghini') {
    glassProfile.moveTo(-0.92, 0.82);
    glassProfile.lineTo(-0.44, 1.05);
    glassProfile.lineTo(0.22, 1.05);
    glassProfile.lineTo(1.16, 0.67);
    glassProfile.lineTo(-0.92, 0.82);
  } else if (variant === 'kia') {
    glassProfile.moveTo(-1.46, 1.02);
    glassProfile.lineTo(-1.26, 1.33);
    glassProfile.lineTo(0.18, 1.35);
    glassProfile.lineTo(0.88, 0.96);
    glassProfile.lineTo(-1.46, 1.02);
  } else {
    glassProfile.moveTo(-1.74, 1.02);
    glassProfile.lineTo(-1.54, 1.39);
    glassProfile.lineTo(0.24, 1.42);
    glassProfile.lineTo(0.84, 1.01);
    glassProfile.lineTo(-1.74, 1.02);
  }
  const glassDepth = variant === 'lamborghini' ? 1.78 : variant === 'ute' ? 1.8 : 1.72;
  const glassGeo = new THREE.ExtrudeGeometry(glassProfile, {
    depth: glassDepth,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 2,
  });
  glassGeo.translate(0, 0, -glassDepth * 0.5);
  glassGeo.rotateY(Math.PI / 2);
  const cabinGlass = new THREE.Mesh(glassGeo, glassMat);
  bodyGroup.add(cabinGlass);

  if (variant === 'car') {
    // Roof rails (touring wagon silhouette)
    const railGeo = new THREE.BoxGeometry(0.055, 0.055, 2.02);
    for (const sx of [-0.62, 0.62]) {
      const rail = new THREE.Mesh(railGeo, claddingMat);
      rail.position.set(sx, 1.56, 0.72);
      bodyGroup.add(rail);
    }
  } else if (variant === 'sport') {
    // GT Coupe rear wing spoiler & twin exhaust tips
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.05, 0.24), claddingMat);
    wing.position.set(0, 1.02, 2.06);
    bodyGroup.add(wing);
    for (const sx of [-0.56, 0.56]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.16), claddingMat);
      strut.position.set(sx, 0.94, 2.06);
      bodyGroup.add(strut);
    }
  } else if (variant === 'ute') {
    // Ute dark bedliner tray + black tubular sports roll bar behind cab
    const trayBed = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.12, 1.88), claddingMat);
    trayBed.position.set(0, 0.99, 1.34);
    bodyGroup.add(trayBed);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.09, 0.09), claddingMat);
    barTop.position.set(0, 1.62, 0.42);
    bodyGroup.add(barTop);
    for (const sx of [-0.78, 0.78]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.09), claddingMat);
      leg.position.set(sx, 1.32, 0.42);
      bodyGroup.add(leg);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.72), claddingMat);
      brace.position.set(sx, 1.32, 0.74);
      brace.rotation.x = 0.65;
      bodyGroup.add(brace);
    }
  } else if (variant === 'jeep') {
    // Jeep rugged roof rails + rear-mounted spare tire on tailgate
    const railGeo = new THREE.BoxGeometry(0.07, 0.07, 2.15);
    for (const sx of [-0.66, 0.66]) {
      const rail = new THREE.Mesh(railGeo, claddingMat);
      rail.position.set(sx, 1.84, 0.74);
      bodyGroup.add(rail);
    }
    const spare = new THREE.Group();
    const spareTireGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.24, 20);
    spareTireGeo.rotateX(Math.PI / 2);
    spare.add(new THREE.Mesh(spareTireGeo, tireMat));
    const spareRimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.25, 16);
    spareRimGeo.rotateX(Math.PI / 2);
    spare.add(new THREE.Mesh(spareRimGeo, rimMat));
    spare.position.set(0, 1.12, 2.24);
    bodyGroup.add(spare);
  } else if (variant === 'lamborghini') {
    // Aggressive carbon rear wing, V12 rear engine louvers, side intake blades & rear diffuser
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.055, 0.3), claddingMat);
    wing.position.set(0, 1.06, 2.08);
    bodyGroup.add(wing);
    for (const sx of [-0.58, 0.58]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.22), claddingMat);
      strut.position.set(sx, 0.92, 2.05);
      bodyGroup.add(strut);
      const sideScoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.72), claddingMat);
      sideScoop.position.set(Math.sign(sx) * 0.98, 0.54, 0.52);
      bodyGroup.add(sideScoop);
    }
    for (let lv = 0; lv < 5; lv++) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.035, 0.14), claddingMat);
      louver.position.set(0, 0.87 - lv * 0.02, 0.78 + lv * 0.24);
      louver.rotation.x = 0.2;
      bodyGroup.add(louver);
    }
    const frontLip = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.05, 0.22), claddingMat);
    frontLip.position.set(0, 0.23, -2.35);
    bodyGroup.add(frontLip);
  } else if (variant === 'kia') {
    // Sleek ducktail spoiler lip & dark upper roof accent
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.05, 0.22), claddingMat);
    spoiler.position.set(0, 1.41, 1.42);
    bodyGroup.add(spoiler);
  }

  const redStrobeMat = new THREE.MeshStandardMaterial({
    color: '#c8102e',
    emissive: new THREE.Color('#ff1a2e'),
    emissiveIntensity: 0.0,
    roughness: 0.15,
  });
  const blueStrobeMat = new THREE.MeshStandardMaterial({
    color: '#1060c8',
    emissive: new THREE.Color('#1aa3ff'),
    emissiveIntensity: 0.0,
    roughness: 0.15,
  });

  if (variant === 'lamborghini') {
    const strobeGeo = new THREE.BoxGeometry(0.24, 0.09, 0.16);
    const leftStrobe = new THREE.Mesh(strobeGeo, redStrobeMat);
    leftStrobe.position.set(-0.32, 1.15, -0.12);
    bodyGroup.add(leftStrobe);
    const rightStrobe = new THREE.Mesh(strobeGeo, blueStrobeMat);
    rightStrobe.position.set(0.32, 1.15, -0.12);
    bodyGroup.add(rightStrobe);
  }

  // Front grille + brand trim
  const noseZ = variant === 'ute' ? -2.38 : variant === 'lamborghini' ? -2.36 : variant === 'jeep' ? -2.30 : -2.29;
  const grilleY =
    variant === 'ute' ? 0.74 : variant === 'jeep' ? 0.84 : variant === 'lamborghini' ? 0.37 : variant === 'sport' ? 0.54 : 0.62;
  const grilleW = variant === 'lamborghini' ? 1.54 : variant === 'kia' ? 1.32 : 1.12;
  const grilleH = variant === 'jeep' ? 0.36 : variant === 'ute' ? 0.28 : variant === 'lamborghini' ? 0.18 : 0.22;
  const grille = new THREE.Mesh(new THREE.BoxGeometry(grilleW, grilleH, 0.08), claddingMat);
  grille.position.set(0, grilleY, noseZ);
  bodyGroup.add(grille);

  if (variant === 'jeep') {
    // Iconic Jeep 7-slot vertical slatted grille bars
    for (let slot = -3; slot <= 3; slot++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.28, 0.03), chromeMat);
      bar.position.set(slot * 0.145, grilleY, noseZ - 0.045);
      bodyGroup.add(bar);
    }
  } else {
    const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(grilleW * 0.92, 0.035, 0.09), chromeMat);
    chromeBar.position.set(0, grilleY + (variant === 'kia' ? 0.08 : 0.02), noseZ - 0.01);
    bodyGroup.add(chromeBar);
  }

  // Signature headlights per brand
  if (variant === 'jeep') {
    const roundHlGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.1, 16);
    roundHlGeo.rotateX(Math.PI / 2);
    for (const sx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(roundHlGeo, headlightMat);
      hl.position.set(sx, 0.84, -2.29);
      bodyGroup.add(hl);
    }
  } else if (variant === 'lamborghini') {
    const lamboHlGeo = new THREE.BoxGeometry(0.42, 0.075, 0.14);
    for (const sx of [-0.68, 0.68]) {
      const hl = new THREE.Mesh(lamboHlGeo, headlightMat);
      hl.position.set(sx, 0.49, -2.26);
      hl.rotation.y = Math.sign(sx) * -0.22;
      bodyGroup.add(hl);
    }
  } else {
    const hlGeo = new THREE.BoxGeometry(variant === 'kia' ? 0.42 : 0.36, variant === 'kia' ? 0.09 : 0.13, 0.12);
    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(hlGeo, headlightMat);
      hl.position.set(sx, variant === 'kia' ? 0.72 : 0.74, -2.26);
      bodyGroup.add(hl);
    }
  }

  // Rear tail light bar & brake clusters
  const rearZ = variant === 'lamborghini' ? 2.25 : 2.28;
  const rearLightY = variant === 'lamborghini' ? 0.70 : variant === 'jeep' ? 0.86 : variant === 'kia' ? 0.96 : 0.88;
  const tlGeo = new THREE.BoxGeometry(variant === 'jeep' ? 0.24 : 0.44, variant === 'lamborghini' ? 0.08 : 0.14, 0.08);
  for (const sx of [variant === 'jeep' ? -0.84 : -0.64, variant === 'jeep' ? 0.84 : 0.64]) {
    const tl = new THREE.Mesh(tlGeo, brakeLightMat);
    tl.position.set(sx, rearLightY, rearZ);
    bodyGroup.add(tl);
  }
  if (variant !== 'jeep') {
    const tlStrip = new THREE.Mesh(new THREE.BoxGeometry(variant === 'kia' ? 1.66 : 0.95, 0.045, 0.06), brakeLightMat);
    tlStrip.position.set(0, rearLightY, rearZ - 0.01);
    bodyGroup.add(tlStrip);
  }

  // Amber front, rear & mirror turn-signal indicators (left = -X, right = +X)
  const indGeo = new THREE.BoxGeometry(0.18, 0.11, 0.09);
  const mirrorIndGeo = new THREE.BoxGeometry(0.09, 0.04, 0.12);
  const indFrontY = variant === 'lamborghini' ? 0.46 : variant === 'jeep' ? 0.82 : 0.72;
  const indRearY = variant === 'lamborghini' ? 0.66 : 0.72;
  for (const [sx, indMat] of [
    [-1, leftIndMat],
    [1, rightIndMat],
  ] as const) {
    const fInd = new THREE.Mesh(indGeo, indMat);
    fInd.position.set(sx * 0.86, indFrontY, -2.25);
    bodyGroup.add(fInd);
    const rInd = new THREE.Mesh(indGeo, indMat);
    rInd.position.set(sx * 0.86, indRearY, rearZ);
    bodyGroup.add(rInd);
    const mInd = new THREE.Mesh(mirrorIndGeo, indMat);
    mInd.position.set(sx * 0.99, variant === 'lamborghini' ? 0.86 : 1.02, -0.52);
    bodyGroup.add(mInd);
  }

  const plateRear = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.14), plateMat);
  plateRear.position.set(variant === 'jeep' ? -0.58 : 0, variant === 'lamborghini' ? 0.46 : 0.66, 2.33);
  bodyGroup.add(plateRear);

  const plateFront = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.14), plateMat);
  plateFront.position.set(0, variant === 'lamborghini' ? 0.31 : 0.45, -2.36);
  plateFront.rotation.y = Math.PI;
  bodyGroup.add(plateFront);

  // Side wing mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.22, 0.12, 0.16);
  for (const sx of [-0.98, 0.98]) {
    const mirror = new THREE.Mesh(mirrorGeo, paintMat);
    mirror.position.set(sx, variant === 'lamborghini' ? 0.87 : variant === 'jeep' ? 1.15 : 1.03, -0.58);
    bodyGroup.add(mirror);
  }

  // Subtle exhaust tip(s)
  if (variant === 'lamborghini') {
    for (const ex of [-0.28, -0.14, 0.14, 0.28]) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 12), chromeMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(ex, 0.32, 2.30);
      bodyGroup.add(tip);
    }
  } else {
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 12), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0.56, variant === 'jeep' ? 0.42 : 0.3, 2.32);
    bodyGroup.add(exhaust);
  }

  // Interior cockpit detail (right-hand drive for New Zealand!)
  const dashMat = new THREE.MeshStandardMaterial({ color: '#1b1e22', roughness: 0.82, metalness: 0.08 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.28, 0.46), dashMat);
  dash.position.set(0, variant === 'lamborghini' ? 0.74 : variant === 'jeep' ? 1.05 : 0.92, -0.62);
  bodyGroup.add(dash);

  const wheelGeo = new THREE.TorusGeometry(0.17, 0.025, 10, 22);
  const steeringWheel = new THREE.Mesh(wheelGeo, dashMat);
  // Right-hand side (positive X when facing -Z!)
  steeringWheel.position.set(0.38, variant === 'lamborghini' ? 0.85 : variant === 'jeep' ? 1.18 : 1.05, -0.38);
  steeringWheel.rotation.x = -0.32;
  bodyGroup.add(steeringWheel);

  // Animated front windshield wipers
  const wiperGeo = new THREE.BoxGeometry(0.54, 0.022, 0.025);
  wiperGeo.translate(0.25, 0, 0);
  const wiperY = variant === 'lamborghini' ? 0.80 : variant === 'jeep' ? 1.12 : 1.02;
  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.56, wiperY, -0.94);
  wiperLeft.rotation.x = -0.55;
  wiperLeft.add(new THREE.Mesh(wiperGeo, claddingMat));
  bodyGroup.add(wiperLeft);

  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.08, wiperY, -0.94);
  wiperRight.rotation.x = -0.55;
  wiperRight.add(new THREE.Mesh(wiperGeo, claddingMat));
  bodyGroup.add(wiperRight);

  // 4 Composite wheels (front two sit inside steering pivots)
  const trackX = variant === 'lamborghini' ? 0.95 : variant === 'jeep' ? 0.92 : variant === 'ute' ? 0.91 : variant === 'sport' ? 0.89 : 0.86;
  const wheelY = variant === 'jeep' ? 0.415 : variant === 'ute' ? 0.39 : 0.34;
  const rearWheelZ = variant === 'ute' ? 1.52 : variant === 'jeep' ? 1.32 : 1.38;
  const wheelCoords: [number, number, number][] = [
    [-trackX, wheelY, -1.36], // FL
    [trackX, wheelY, -1.36],  // FR
    [-trackX, wheelY, rearWheelZ], // RL
    [trackX, wheelY, rearWheelZ],  // RR
  ];
  const wheels: THREE.Group[] = [];
  const wheelPivots: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const w = createWheel(tireMat, rimMat, rotorMat);
    if (variant === 'jeep') w.scale.setScalar(1.22);
    else if (variant === 'ute') w.scale.setScalar(1.14);
    else if (variant === 'lamborghini') w.scale.setScalar(1.03);
    if (i < 2) {
      const pivot = new THREE.Group();
      pivot.position.set(wheelCoords[i][0], wheelCoords[i][1], wheelCoords[i][2]);
      pivot.add(w);
      root.add(pivot);
      wheelPivots.push(pivot);
    } else {
      w.position.set(wheelCoords[i][0], wheelCoords[i][1], wheelCoords[i][2]);
      root.add(w);
    }
    wheels.push(w);
  }

  // Soft contact shadow grounded right below vehicle
  const shadowGeo = new THREE.PlaneGeometry(2.65, 5.15);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // Dual headlight SpotLights illuminating wet NZ chipseal ahead
  const headlightSpotL = new THREE.SpotLight('#fff1d4', 32, 65, Math.PI / 6.2, 0.58, 1.4);
  headlightSpotL.position.set(-0.62, 0.76, -2.25);
  const targetL = new THREE.Object3D();
  targetL.position.set(-0.45, -0.35, -24);
  bodyGroup.add(targetL);
  headlightSpotL.target = targetL;
  bodyGroup.add(headlightSpotL);

  const headlightSpotR = new THREE.SpotLight('#fff1d4', 32, 65, Math.PI / 6.2, 0.58, 1.4);
  headlightSpotR.position.set(0.62, 0.76, -2.25);
  const targetR = new THREE.Object3D();
  targetR.position.set(0.45, -0.35, -24);
  bodyGroup.add(targetR);
  headlightSpotR.target = targetR;
  bodyGroup.add(headlightSpotR);

  // Soft volumetric mist headlight cones
  const beamGroup = new THREE.Group();
  const beamGeo = new THREE.ConeGeometry(2.9, 18, 16, 1, true);
  beamGeo.translate(0, -9, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff4da',
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamL = new THREE.Mesh(beamGeo, beamMat);
  beamL.position.set(-0.62, 0.72, -2.35);
  beamL.rotation.x = 0.05;
  const beamR = new THREE.Mesh(beamGeo, beamMat);
  beamR.position.set(0.62, 0.72, -2.35);
  beamR.rotation.x = 0.05;
  beamGroup.add(beamL, beamR);
  bodyGroup.add(beamGroup);

  return {
    root,
    bodyGroup,
    wheels,
    wheelPivots,
    steeringWheel,
    wiperLeft,
    wiperRight,
    brakeLightMat,
    headlightMat,
    headlightSpotL,
    headlightSpotR,
    beamGroup,
    paintMat,
    setPaint: (hex: string) => {
      paintMat.color.set(hex);
    },
    setHeadlights: (on: boolean) => {
      headlightSpotL.visible = on;
      headlightSpotR.visible = on;
      beamGroup.visible = on;
      headlightMat.emissiveIntensity = on ? 3.4 : 0.15;
    },
    setBraking: (on: boolean) => {
      brakeLightMat.emissiveIntensity = on ? 4.2 : 1.4;
    },
    setIndicators: (leftOn: boolean, rightOn: boolean) => {
      leftIndMat.emissiveIntensity = leftOn ? 4.6 : 0.0;
      leftIndMat.color.set(leftOn ? '#ffb326' : '#4a2e08');
      rightIndMat.emissiveIntensity = rightOn ? 4.6 : 0.0;
      rightIndMat.color.set(rightOn ? '#ffb326' : '#4a2e08');
    },
    setSiren: (on: boolean) => {
      sirenActive = on;
      if (!on) {
        redStrobeMat.emissiveIntensity = 0.0;
        blueStrobeMat.emissiveIntensity = 0.0;
      }
    },
    updateVisuals: (wheelSpin: number, steerAngle: number, wiperAngle: number, roll: number, pitch: number, simTime = 0) => {
      for (let i = 0; i < 4; i++) {
        wheels[i].rotation.x = -wheelSpin;
      }
      wheelPivots[0].rotation.y = steerAngle;
      wheelPivots[1].rotation.y = steerAngle;
      steeringWheel.rotation.z = steerAngle * 5.2;
      wiperLeft.rotation.z = wiperAngle;
      wiperRight.rotation.z = wiperAngle;
      bodyGroup.rotation.z = roll;
      bodyGroup.rotation.x = pitch;

      if (sirenActive) {
        const flash = Math.sin(simTime * 24) > 0 ? 1 : 0;
        redStrobeMat.emissiveIntensity = flash * 7.0;
        blueStrobeMat.emissiveIntensity = (1 - flash) * 7.0;
      }
    },
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    },
  };
}

/** Lightweight multi-part oncoming NZ ute/sedan for narrow highway passing tension. */
export function createNpcVehicle(colorHex: string, textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.45,
    roughness: 0.3,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1b1e22', roughness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#18242c', metalness: 0.3, roughness: 0.08 });
  const hlMat = new THREE.MeshBasicMaterial({ color: '#fff3d4' });
  const tlMat = new THREE.MeshBasicMaterial({ color: '#e62420' });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.56, 4.3), bodyMat);
  lower.position.y = 0.62;
  lower.castShadow = true;
  g.add(lower);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.54, 2.05), bodyMat);
  cabin.position.set(0, 1.14, 0.25);
  cabin.castShadow = true;
  g.add(cabin);

  const wind = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.44, 2.1), glassMat);
  wind.position.set(0, 1.12, 0.25);
  g.add(wind);

  const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12);
  wGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-0.82, -1.28],
    [0.82, -1.28],
    [-0.82, 1.28],
    [0.82, 1.28],
  ]) {
    const w = new THREE.Mesh(wGeo, trimMat);
    w.position.set(wx, 0.32, wz);
    g.add(w);
  }

  for (const sx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), hlMat);
    hl.position.set(sx, 0.68, -2.16);
    g.add(hl);

    // Subtle glowing headlight flare sprite visible from afar in rain
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glowSprite,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.position.set(sx, 0.68, -2.28);
    glow.scale.set(1.5, 1.5, 1);
    g.add(glow);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), tlMat);
    tl.position.set(sx, 0.72, 2.16);
    g.add(tl);
  }

  // Contact shadow
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 4.8).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    }),
  );
  sh.position.y = 0.03;
  g.add(sh);

  return g;
}

/** Multi-part NZ rural coach bus matching the 3-circle (front/center/rear) collision model. Forward is -Z. */
export function createPlayerBus(textures: TextureLibrary, initialHex: string): PlayerVehicle {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: initialHex,
    metalness: 0.42,
    roughness: 0.28,
    clearcoat: 0.88,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.35,
  });
  const lowerTrimMat = new THREE.MeshStandardMaterial({ color: '#1b1f23', metalness: 0.1, roughness: 0.78 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#dde3e8', metalness: 0.18, roughness: 0.46 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#e6b82e', metalness: 0.25, roughness: 0.4 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#152029',
    metalness: 0.12,
    roughness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.82,
    envMapIntensity: 1.7,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#151719', metalness: 0.04, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#adb6be', metalness: 0.85, roughness: 0.25 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: '#3c4045', metalness: 0.72, roughness: 0.42 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff9eb',
    emissive: new THREE.Color('#fff2cf'),
    emissiveIntensity: 3.4,
    roughness: 0.1,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#b81d24',
    emissive: new THREE.Color('#ff221d'),
    emissiveIntensity: 1.6,
    roughness: 0.15,
  });
  const leftIndMat = new THREE.MeshStandardMaterial({
    color: '#4a2e08',
    emissive: new THREE.Color('#ff9d00'),
    emissiveIntensity: 0.0,
    roughness: 0.18,
  });
  const rightIndMat = leftIndMat.clone();

  // Main coach shell (9.4m long, 2.48m wide, 2.95m high)
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.35, 9.4), paintMat);
  lowerBody.position.set(0, 1.12, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  bodyGroup.add(lowerBody);

  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(2.42, 1.25, 9.32), roofMat);
  upperBody.position.set(0, 2.38, 0);
  upperBody.castShadow = true;
  upperBody.receiveShadow = true;
  bodyGroup.add(upperBody);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.18, 9.1), roofMat);
  roofCap.position.set(0, 3.06, 0);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // Subtle NZ InterCity accent stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.51, 0.14, 9.42), stripeMat);
  stripe.position.set(0, 1.48, 0);
  bodyGroup.add(stripe);

  // Dark matte skirt / bumpers
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.28, 9.48), lowerTrimMat);
  skirt.position.set(0, 0.42, 0);
  skirt.castShadow = true;
  bodyGroup.add(skirt);

  // Continuous panoramic coach side windows
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.94, 8.75), glassMat);
  sideGlass.position.set(0, 2.28, 0.08);
  bodyGroup.add(sideGlass);

  // Front windshield & rear window
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.18, 0.1), glassMat);
  frontGlass.position.set(0, 2.16, -4.68);
  bodyGroup.add(frontGlass);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.85, 0.1), glassMat);
  rearGlass.position.set(0, 2.24, 4.68);
  bodyGroup.add(rearGlass);

  // Destination sign board above windshield
  const destTex = textures.createSignTexture(
    'nz-bus-dest',
    (ctx, w, h) => {
      ctx.fillStyle = '#0e1318';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 66px "Overpass", "Highway Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SH1 TGA', w / 2, h / 2 + 4);
    },
    320,
    96,
  );
  const destBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 0.43),
    new THREE.MeshBasicMaterial({ map: destTex }),
  );
  destBoard.position.set(0, 2.86, -4.72);
  destBoard.rotation.y = Math.PI;
  bodyGroup.add(destBoard);

  // Roof AC pods
  const acGeo = new THREE.BoxGeometry(1.3, 0.24, 1.65);
  for (const az of [-1.6, 1.7]) {
    const ac = new THREE.Mesh(acGeo, roofMat);
    ac.position.set(0, 3.24, az);
    ac.castShadow = true;
    bodyGroup.add(ac);
  }

  // Headlights & rear tail lights
  const hlGeo = new THREE.BoxGeometry(0.42, 0.16, 0.12);
  for (const sx of [-0.88, 0.88]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(sx, 0.78, -4.72);
    bodyGroup.add(hl);

    const tl = new THREE.Mesh(hlGeo, brakeLightMat);
    tl.position.set(sx, 0.96, 4.72);
    bodyGroup.add(tl);
  }
  const busIndGeo = new THREE.BoxGeometry(0.22, 0.16, 0.14);
  for (const [sx, indMat] of [
    [-1, leftIndMat],
    [1, rightIndMat],
  ] as const) {
    const fInd = new THREE.Mesh(busIndGeo, indMat);
    fInd.position.set(sx * 1.15, 0.78, -4.72);
    bodyGroup.add(fInd);
    const rInd = new THREE.Mesh(busIndGeo, indMat);
    rInd.position.set(sx * 1.15, 0.72, 4.72);
    bodyGroup.add(rInd);
  }

  // RHD side mirrors
  const mirrorArmGeo = new THREE.BoxGeometry(0.32, 0.38, 0.16);
  for (const sx of [-1.36, 1.36]) {
    const m = new THREE.Mesh(mirrorArmGeo, lowerTrimMat);
    m.position.set(sx, 2.02, -4.45);
    bodyGroup.add(m);
  }

  // Interior steering wheel placeholder (for cockpit view compatibility)
  const steeringWheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.22, 0.03, 10, 22),
    lowerTrimMat,
  );
  steeringWheel.position.set(0.72, 1.56, -4.15);
  steeringWheel.rotation.x = -0.35;
  bodyGroup.add(steeringWheel);

  // Wipers
  const wiperGeo = new THREE.BoxGeometry(0.85, 0.025, 0.025);
  wiperGeo.translate(0.4, 0, 0);
  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.92, 1.62, -4.74);
  wiperLeft.add(new THREE.Mesh(wiperGeo, lowerTrimMat));
  bodyGroup.add(wiperLeft);

  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.08, 1.62, -4.74);
  wiperRight.add(new THREE.Mesh(wiperGeo, lowerTrimMat));
  bodyGroup.add(wiperRight);

  // 4 Coach wheels (scaled slightly larger than car)
  const wheelCoords: [number, number, number][] = [
    [-1.16, 0.44, -2.95], // FL
    [1.16, 0.44, -2.95],  // FR
    [-1.16, 0.44, 2.75],  // RL
    [1.16, 0.44, 2.75],   // RR
  ];
  const wheels: THREE.Group[] = [];
  const wheelPivots: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const w = createWheel(tireMat, rimMat, rotorMat);
    w.scale.setScalar(1.28);
    if (i < 2) {
      const pivot = new THREE.Group();
      pivot.position.set(wheelCoords[i][0], wheelCoords[i][1], wheelCoords[i][2]);
      pivot.add(w);
      root.add(pivot);
      wheelPivots.push(pivot);
    } else {
      w.position.set(wheelCoords[i][0], wheelCoords[i][1], wheelCoords[i][2]);
      root.add(w);
    }
    wheels.push(w);
  }

  // Soft contact shadow sized for the bus
  const shadowGeo = new THREE.PlaneGeometry(3.55, 10.6);
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // Dual headlight SpotLights
  const headlightSpotL = new THREE.SpotLight('#fff1d4', 36, 72, Math.PI / 6.0, 0.58, 1.35);
  headlightSpotL.position.set(-0.85, 0.85, -4.7);
  const targetL = new THREE.Object3D();
  targetL.position.set(-0.55, -0.4, -26);
  bodyGroup.add(targetL);
  headlightSpotL.target = targetL;
  bodyGroup.add(headlightSpotL);

  const headlightSpotR = new THREE.SpotLight('#fff1d4', 36, 72, Math.PI / 6.0, 0.58, 1.35);
  headlightSpotR.position.set(0.85, 0.85, -4.7);
  const targetR = new THREE.Object3D();
  targetR.position.set(0.55, -0.4, -26);
  bodyGroup.add(targetR);
  headlightSpotR.target = targetR;
  bodyGroup.add(headlightSpotR);

  const beamGroup = new THREE.Group();
  const beamGeo = new THREE.ConeGeometry(3.1, 19, 16, 1, true);
  beamGeo.translate(0, -9.5, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff4da',
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamL = new THREE.Mesh(beamGeo, beamMat);
  beamL.position.set(-0.85, 0.8, -4.8);
  beamL.rotation.x = 0.05;
  const beamR = new THREE.Mesh(beamGeo, beamMat);
  beamR.position.set(0.85, 0.8, -4.8);
  beamR.rotation.x = 0.05;
  beamGroup.add(beamL, beamR);
  bodyGroup.add(beamGroup);

  return {
    root,
    bodyGroup,
    wheels,
    wheelPivots,
    steeringWheel,
    wiperLeft,
    wiperRight,
    brakeLightMat,
    headlightMat,
    headlightSpotL,
    headlightSpotR,
    beamGroup,
    paintMat,
    setPaint: (hex: string) => {
      paintMat.color.set(hex);
    },
    setHeadlights: (on: boolean) => {
      headlightSpotL.visible = on;
      headlightSpotR.visible = on;
      beamGroup.visible = on;
      headlightMat.emissiveIntensity = on ? 3.4 : 0.15;
    },
    setBraking: (on: boolean) => {
      brakeLightMat.emissiveIntensity = on ? 4.2 : 1.4;
    },
    setIndicators: (leftOn: boolean, rightOn: boolean) => {
      leftIndMat.emissiveIntensity = leftOn ? 4.6 : 0.0;
      leftIndMat.color.set(leftOn ? '#ffb326' : '#4a2e08');
      rightIndMat.emissiveIntensity = rightOn ? 4.6 : 0.0;
      rightIndMat.color.set(rightOn ? '#ffb326' : '#4a2e08');
    },
    setSiren: () => {},
    updateVisuals: (wheelSpin: number, steerAngle: number, wiperAngle: number, roll: number, pitch: number) => {
      for (let i = 0; i < 4; i++) {
        wheels[i].rotation.x = -wheelSpin * 0.78;
      }
      wheelPivots[0].rotation.y = steerAngle;
      wheelPivots[1].rotation.y = steerAngle;
      steeringWheel.rotation.z = steerAngle * 5.2;
      wiperLeft.rotation.z = wiperAngle;
      wiperRight.rotation.z = wiperAngle;
      bodyGroup.rotation.z = roll * 1.15;
      bodyGroup.rotation.x = pitch * 0.85;
    },
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    },
  };
}

/** Lightweight multi-part oncoming NZ coach bus using 3-circle (front/center/rear) collision geometry. */
export function createNpcBus(colorHex: string, textures: TextureLibrary): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.35,
    roughness: 0.34,
    clearcoat: 0.8,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#dbe1e7', roughness: 0.5 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#1b1e22', roughness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#152029', metalness: 0.3, roughness: 0.08 });
  const hlMat = new THREE.MeshBasicMaterial({ color: '#fff3d4' });
  const tlMat = new THREE.MeshBasicMaterial({ color: '#e62420' });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.44, 1.32, 9.2), bodyMat);
  lower.position.y = 1.1;
  lower.castShadow = true;
  g.add(lower);

  const upper = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.24, 9.1), roofMat);
  upper.position.y = 2.34;
  upper.castShadow = true;
  g.add(upper);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.88, 8.6), glassMat);
  glass.position.y = 2.24;
  g.add(glass);

  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.22, 1.1, 0.1), glassMat);
  frontGlass.position.set(0, 2.12, -4.56);
  g.add(frontGlass);

  const wGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12);
  wGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-1.12, -2.85],
    [1.12, -2.85],
    [-1.12, 2.65],
    [1.12, 2.65],
  ]) {
    const w = new THREE.Mesh(wGeo, trimMat);
    w.position.set(wx, 0.42, wz);
    g.add(w);
  }

  for (const sx of [-0.86, 0.86]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), hlMat);
    hl.position.set(sx, 0.82, -4.62);
    g.add(hl);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glowSprite,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.position.set(sx, 0.82, -4.74);
    glow.scale.set(1.9, 1.9, 1);
    g.add(glow);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), tlMat);
    tl.position.set(sx, 0.94, 4.62);
    g.add(tl);
  }

  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 10.4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
    }),
  );
  sh.position.y = 0.03;
  g.add(sh);

  return g;
}
