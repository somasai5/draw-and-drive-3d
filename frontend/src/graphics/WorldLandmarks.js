/**
 * WorldLandmarks.js — Living waterfront landmarks & ambient world life:
 * Harbor Suspension Bridge, Waterfront Ferris Wheel, Coastal Lighthouse,
 * cruising bay boats, and an instanced flock of soaring coastal birds.
 */
import * as THREE from 'three';
import { getTerrainHeightAt } from '../utils/terrain';

export const WORLD_LANDMARKS_META = [
  { id: 'airport', label: 'Airport', x: -152, z: 62, color: '#38bdf8' },
  { id: 'ferris', label: 'Ferris Pier', x: 126, z: -108, color: '#f59e0b' },
  { id: 'lighthouse', label: 'Lighthouse', x: -165, z: -155, color: '#ef4444' },
  { id: 'port', label: 'Cargo Port', x: 64, z: 60, color: '#10b981' },
  { id: 'beach', label: 'Palm Beach', x: -92, z: 128, color: '#fde047' },
  { id: 'observatory', label: 'Observatory', x: -40, z: 235, color: '#a855f7' },
  { id: 'skyline', label: 'Skyline Island', x: -20, z: -380, color: '#38bdf8' },
];

export function buildWorldLandmarks() {
  const group = new THREE.Group();
  const disposables = [];

  const track = (obj) => {
    if (obj) disposables.push(obj);
    return obj;
  };

  // Shared materials
  const steelMat = track(new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.42, metalness: 0.72 }));
  const concreteMat = track(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85, metalness: 0.05 }));
  const deckMat = track(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88, metalness: 0.08 }));
  const beaconRedMat = track(new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#ef4444',
    emissiveIntensity: 1.8,
    roughness: 0.3,
  }));
  const warmGlowMat = track(new THREE.MeshStandardMaterial({
    color: '#fde68a',
    emissive: '#f59e0b',
    emissiveIntensity: 1.4,
    roughness: 0.35,
  }));
  const boatHullMat = track(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.15 }));
  const boatAccentMat = track(new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.45, metalness: 0.25 }));

  // 1. Drivable North-South Harbor Suspension Bridge + Distant Skyline Island
  const bridge = new THREE.Group();
  bridge.position.set(-20, 0, -230);
  // Main elevated span: z = -302..-158 (local -72..+72), top at y = 14.0
  const deckGeo = track(new THREE.BoxGeometry(14, 2.2, 144));
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.y = 12.9;
  deck.receiveShadow = true;
  bridge.add(deck);

  // Guardrails + dashed centerline along main span
  const railGeo = track(new THREE.BoxGeometry(0.45, 0.9, 144));
  for (const rx of [-6.8, 6.8]) {
    const gr = new THREE.Mesh(railGeo, steelMat);
    gr.position.set(rx, 14.45, 0);
    bridge.add(gr);
  }
  const bDashGeo = track(new THREE.PlaneGeometry(0.45, 4.5));
  bDashGeo.rotateX(-Math.PI * 0.5);
  const bDashInst = new THREE.InstancedMesh(bDashGeo, warmGlowMat, 14);
  const bDummy = new THREE.Object3D();
  for (let i = 0; i < 14; i++) {
    bDummy.position.set(0, 14.03, -65 + i * 10);
    bDummy.updateMatrix();
    bDashInst.setMatrixAt(i, bDummy.matrix);
  }
  bDashInst.computeBoundingSphere();
  bridge.add(bDashInst);

  // Approach ramps: South (local z +72..+112) & North (local z -112..-72)
  const rampLen = Math.hypot(40, 13.75);
  const rampPitch = Math.atan2(13.75, 40);
  const bRampGeo = track(new THREE.BoxGeometry(14, 1.4, rampLen));
  const southRamp = new THREE.Mesh(bRampGeo, deckMat);
  southRamp.position.set(0, 6.42, 92);
  southRamp.rotation.x = rampPitch;
  southRamp.receiveShadow = true;
  const northRamp = new THREE.Mesh(bRampGeo, deckMat);
  northRamp.position.set(0, 6.42, -92);
  northRamp.rotation.x = -rampPitch;
  northRamp.receiveShadow = true;
  bridge.add(southRamp, northRamp);

  const pylonGeo = track(new THREE.BoxGeometry(3.8, 52, 3.8));
  const crossGeo = track(new THREE.BoxGeometry(17.5, 2.6, 3.8));
  const beaconGeo = track(new THREE.SphereGeometry(1.1, 8, 8));
  const cableGeo = track(new THREE.CylinderGeometry(0.18, 0.18, 1, 5));

  for (const pz of [-36, 36]) {
    for (const px of [-8.2, 8.2]) {
      const pylon = new THREE.Mesh(pylonGeo, concreteMat);
      pylon.position.set(px, 26, pz);
      bridge.add(pylon);

      const beacon = new THREE.Mesh(beaconGeo, beaconRedMat);
      beacon.position.set(px, 53, pz);
      bridge.add(beacon);
    }
    const cross = new THREE.Mesh(crossGeo, steelMat);
    cross.position.set(0, 44, pz);
    bridge.add(cross);
  }
  // Fan of stay cables (single InstancedMesh = 1 draw call for all 24 cables)
  const cableInst = new THREE.InstancedMesh(cableGeo, steelMat, 24);
  const instDummy = new THREE.Object3D();
  let cIdx = 0;
  for (const pz of [-36, 36]) {
    for (const dz of [-32, -20, -10, 10, 20, 32]) {
      for (const px of [-7.6, 7.6]) {
        const len = Math.hypot(dz, 30);
        instDummy.position.set(px, 29, pz + dz * 0.5);
        instDummy.rotation.set(-Math.atan2(dz, 30), 0, 0);
        instDummy.scale.set(1, len, 1);
        instDummy.updateMatrix();
        cableInst.setMatrixAt(cIdx++, instDummy.matrix);
      }
    }
  }
  cableInst.computeBoundingSphere();
  bridge.add(cableInst);
  group.add(bridge);

  // 1B. Distant Skyline Island across the bay (x: -110..70, z: -440..-340, top y = 0.25)
  const skyIsland = new THREE.Group();
  skyIsland.position.set(-20, 0, -390);
  const islandBase = new THREE.Mesh(track(new THREE.BoxGeometry(180, 1.4, 100)), concreteMat);
  islandBase.position.y = -0.45;
  islandBase.receiveShadow = true;
  const islandPlaza = new THREE.Mesh(track(new THREE.BoxGeometry(168, 0.14, 88)), deckMat);
  islandPlaza.position.y = 0.28;
  islandPlaza.receiveShadow = true;
  skyIsland.add(islandBase, islandPlaza);
  const islTowerMat = track(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.65 }));
  // Glowing Gateway Arch at bridge exit
  for (const ax of [-8.5, 8.5]) {
    const archCol = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 9.5, 1.4)), steelMat);
    archCol.position.set(ax, 5.0, 42);
    skyIsland.add(archCol);
  }
  const archTop = new THREE.Mesh(track(new THREE.BoxGeometry(18.6, 1.2, 1.6)), warmGlowMat);
  archTop.position.set(0, 9.8, 42);
  skyIsland.add(archTop);
  for (const [tx, tz, th] of [
    [-68, -24, 52], [-34, -30, 68], [34, -28, 62], [68, -22, 48], [-64, 24, 38], [64, 24, 42],
  ]) {
    const tw = new THREE.Mesh(track(new THREE.BoxGeometry(16, th, 16)), islTowerMat);
    tw.position.set(tx, th * 0.5 + 0.25, tz);
    const crown = new THREE.Mesh(track(new THREE.BoxGeometry(16.6, 1.1, 16.6)), warmGlowMat);
    crown.position.set(tx, th + 0.5, tz);
    skyIsland.add(tw, crown);
  }
  group.add(skyIsland);

  // 2. Waterfront Giant Ferris Wheel on the right pier
  const ferris = new THREE.Group();
  ferris.position.set(126, 0, -108);
  ferris.rotation.y = -0.35;

  // Pier plaza foundation + boarding deck + steps
  const ferrisBase = new THREE.Mesh(track(new THREE.CylinderGeometry(15.5, 17, 0.75, 16)), concreteMat);
  ferrisBase.position.y = 0.375;
  ferrisBase.receiveShadow = true;
  ferris.add(ferrisBase);

  const boardDeck = new THREE.Mesh(track(new THREE.BoxGeometry(10.5, 1.3, 6.8)), deckMat);
  boardDeck.position.set(0, 1.0, 0);
  boardDeck.receiveShadow = true;
  ferris.add(boardDeck);

  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 0.32, 0.65)), concreteMat);
    step.position.set(0, 0.55 + s * 0.32, 4.1 - s * 0.5);
    ferris.add(step);
  }
  for (const rx of [-4.8, 4.8]) {
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.9, 6.6)), steelMat);
    rail.position.set(rx, 2.05, 0);
    ferris.add(rail);
  }

  // Heavy A-frame steel towers + concrete footings + central axle hub
  const legGeo = track(new THREE.CylinderGeometry(0.45, 0.72, 22.5, 8));
  const footingGeo = track(new THREE.BoxGeometry(1.9, 1.4, 1.9));
  for (const side of [-2.6, 2.6]) {
    for (const tilt of [-0.36, 0.36]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(Math.sin(tilt) * 5.6, 10.2, side);
      leg.rotation.z = -tilt;
      leg.castShadow = true;
      ferris.add(leg);

      const foot = new THREE.Mesh(footingGeo, concreteMat);
      foot.position.set(Math.sin(tilt) * 9.4, 1.05, side);
      ferris.add(foot);
    }
    const brace = new THREE.Mesh(track(new THREE.BoxGeometry(9.0, 0.45, 0.45)), steelMat);
    brace.position.set(0, 8.5, side);
    ferris.add(brace);
  }
  const axle = new THREE.Mesh(track(new THREE.CylinderGeometry(1.05, 1.05, 6.4, 14)), steelMat);
  axle.rotation.x = Math.PI * 0.5;
  axle.position.set(0, 19.5, 0);
  ferris.add(axle);

  const wheelSpinner = new THREE.Group();
  wheelSpinner.position.set(0, 19.5, 0);

  // Dual outer rims + inner tension rings + glowing hub rings
  const rimGeo = track(new THREE.TorusGeometry(13.5, 0.36, 10, 48));
  const innerRimGeo = track(new THREE.TorusGeometry(7.2, 0.22, 8, 36));
  const hubRingGeo = track(new THREE.TorusGeometry(2.1, 0.24, 8, 24));
  for (const side of [-1.45, 1.45]) {
    const rim = new THREE.Mesh(rimGeo, steelMat);
    rim.position.z = side;
    const inner = new THREE.Mesh(innerRimGeo, steelMat);
    inner.position.z = side * 0.65;
    const hubRing = new THREE.Mesh(hubRingGeo, warmGlowMat);
    hubRing.position.z = side * 1.1;
    wheelSpinner.add(rim, inner, hubRing);
  }

  // 12 paired radial spokes (front + rear) connecting every gondola mount
  const spokeGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 27, 6));
  for (let i = 0; i < 6; i++) {
    for (const side of [-1.35, 1.35]) {
      const spoke = new THREE.Mesh(spokeGeo, steelMat);
      spoke.rotation.z = (i / 6) * Math.PI;
      spoke.position.z = side;
      wheelSpinner.add(spoke);
    }
  }

  // 24 animated carnival perimeter LED bulbs
  const ferrisLedGeo = track(new THREE.SphereGeometry(0.28, 8, 8));
  const ferrisLedMat = track(new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fbbf24',
    emissiveIntensity: 1.5,
    roughness: 0.25,
  }));
  const ferrisLeds = new THREE.InstancedMesh(ferrisLedGeo, ferrisLedMat, 48);
  const ledCol = new THREE.Color();
  const ledPalette = ['#38bdf8', '#fbbf24', '#f43f5e', '#34d399'];
  let ledIdx = 0;
  for (let i = 0; i < 24; i++) {
    const la = (i / 24) * Math.PI * 2;
    for (const side of [-1.55, 1.55]) {
      instDummy.position.set(Math.cos(la) * 13.5, Math.sin(la) * 13.5, side);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.setScalar(1);
      instDummy.updateMatrix();
      ferrisLeds.setMatrixAt(ledIdx, instDummy.matrix);
      ferrisLeds.setColorAt(ledIdx, ledCol.set(ledPalette[i % ledPalette.length]));
      ledIdx++;
    }
  }
  if (ferrisLeds.instanceColor) ferrisLeds.instanceColor.needsUpdate = true;
  wheelSpinner.add(ferrisLeds);

  // 12 Articulated 3D Gondolas with hanger, painted tub, glass cabin, interior glow, & roof canopy
  const hangerGeo = track(new THREE.CylinderGeometry(0.08, 0.08, 1.15, 6));
  const crossbarGeo = track(new THREE.CylinderGeometry(0.1, 0.1, 2.9, 6));
  crossbarGeo.rotateX(Math.PI * 0.5);
  const tubGeo = track(new THREE.CylinderGeometry(1.12, 0.88, 1.05, 8));
  const glassCabGeo = track(new THREE.CylinderGeometry(1.04, 1.04, 0.85, 8));
  const roofCapGeo = track(new THREE.ConeGeometry(1.3, 0.52, 8));
  const glowCoreGeo = track(new THREE.BoxGeometry(0.46, 0.1, 0.46));
  const cabGlassMat = track(new THREE.MeshPhysicalMaterial({
    color: '#93c5fd',
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.FrontSide,
  }));
  const podMats = ['#0ea5e9', '#f43f5e', '#f59e0b', '#10b981'].map((hex) =>
    track(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35, metalness: 0.25 }))
  );

  const cabins = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const mount = new THREE.Group();
    mount.position.set(Math.cos(a) * 13.5, Math.sin(a) * 13.5, 0);

    const crossbar = new THREE.Mesh(crossbarGeo, steelMat);
    mount.add(crossbar);

    const gondola = new THREE.Group();
    const hanger = new THREE.Mesh(hangerGeo, steelMat);
    hanger.position.y = -0.58;
    const roofCap = new THREE.Mesh(roofCapGeo, podMats[i % podMats.length]);
    roofCap.position.y = -1.15;
    const glassCab = new THREE.Mesh(glassCabGeo, cabGlassMat);
    glassCab.position.y = -1.78;
    glassCab.renderOrder = 2;
    const glowCore = new THREE.Mesh(glowCoreGeo, warmGlowMat);
    glowCore.position.y = -1.38;
    const tub = new THREE.Mesh(tubGeo, podMats[i % podMats.length]);
    tub.position.y = -2.62;
    gondola.add(hanger, roofCap, glassCab, glowCore, tub);
    mount.add(gondola);

    wheelSpinner.add(mount);
    cabins.push(gondola);
  }
  ferris.add(wheelSpinner);
  group.add(ferris);

  // 3. Coastal Lighthouse on the left bay point
  const lighthouse = new THREE.Group();
  lighthouse.position.set(-165, 0, -155);
  const rockGeo = track(new THREE.DodecahedronGeometry(9, 1));
  const rockMat = track(new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.94 }));
  const rock = new THREE.Mesh(rockGeo, rockMat);
  rock.scale.set(1.3, 0.45, 1.3);
  rock.position.y = 1.5;
  lighthouse.add(rock);

  const lhBodyGeo = track(new THREE.CylinderGeometry(1.9, 3.1, 22, 12));
  const lhBody = new THREE.Mesh(lhBodyGeo, concreteMat);
  lhBody.position.y = 12.5;
  lighthouse.add(lhBody);

  const lhBandGeo = track(new THREE.CylinderGeometry(2.35, 2.65, 5.5, 12));
  const lhBand = new THREE.Mesh(lhBandGeo, beaconRedMat);
  lhBand.position.y = 13;
  lighthouse.add(lhBand);

  const lhLampGeo = track(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 10));
  const lhLamp = new THREE.Mesh(lhLampGeo, warmGlowMat);
  lhLamp.position.y = 24.8;
  lighthouse.add(lhLamp);
  group.add(lighthouse);

  // 4. Cruising Harbor Boats
  const boatConfigs = [
    { cx: -35, cz: -178, rx: 68, rz: 14, speed: 0.14, phase: 0.2, scale: 1.15 },
    { cx: 30, cz: -205, rx: 85, rz: 18, speed: -0.11, phase: 2.1, scale: 1.4 },
    { cx: 185, cz: -35, rx: 16, rz: 62, speed: 0.13, phase: 4.0, scale: 1.0 },
  ];
  const hullGeo = track(new THREE.BoxGeometry(3.2, 1.3, 8.5));
  const cabinBoatGeo = track(new THREE.BoxGeometry(2.2, 1.4, 3.6));
  const boats = boatConfigs.map((cfg) => {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(hullGeo, boatHullMat);
    hull.position.y = 0.45;
    const cab = new THREE.Mesh(cabinBoatGeo, boatAccentMat);
    cab.position.set(0, 1.55, -0.5);
    b.add(hull, cab);
    b.scale.setScalar(cfg.scale);
    group.add(b);
    return { mesh: b, ...cfg };
  });

  // 5. Soaring Coastal Birds (single InstancedMesh)
  const BIRD_COUNT = 16;
  const birdGeo = track(new THREE.ConeGeometry(0.45, 1.4, 3));
  birdGeo.rotateX(Math.PI * 0.5);
  const birdMat = track(new THREE.MeshBasicMaterial({ color: '#1e293b', side: THREE.DoubleSide }));
  const birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, BIRD_COUNT);
  birdMesh.frustumCulled = false;
  const birdSeeds = Array.from({ length: BIRD_COUNT }, (_, i) => ({
    cx: -40 + (i % 4) * 35,
    cz: -140 + Math.floor(i / 4) * 45,
    r: 22 + (i % 5) * 9,
    y: 38 + (i % 4) * 5,
    speed: 0.22 + (i % 3) * 0.06,
    phase: i * 0.9,
  }));
  group.add(birdMesh);

  // 6. Outer Ridge Wind Farm (14 turbines encircling the valley hills)
  const turbineCoords = [
    [-210, -110], [-195, -55], [-210, 5], [-225, 65], [-205, 130], [-165, 180],
    [185, -105], [205, -45], [215, 25], [205, 95], [175, 155],
    [-115, 225], [0, 245], [115, 220],
  ];
  const mastGeo = track(new THREE.CylinderGeometry(0.65, 1.35, 34, 8));
  const hubGeo = track(new THREE.SphereGeometry(1.4, 8, 8));
  const bladeGeo = track(new THREE.BoxGeometry(0.9, 14, 0.25));
  bladeGeo.translate(0, 7, 0);
  const turbineRotors = [];
  for (let i = 0; i < turbineCoords.length; i++) {
    const [tx, tz] = turbineCoords[i];
    const ty = Math.max(0, getTerrainHeightAt(tx, tz));
    const turb = new THREE.Group();
    turb.position.set(tx, ty, tz);
    turb.rotation.y = 0.65;
    const mast = new THREE.Mesh(mastGeo, concreteMat);
    mast.position.y = 17;
    turb.add(mast);

    const rotor = new THREE.Group();
    rotor.position.set(0, 34, 1.2);
    rotor.add(new THREE.Mesh(hubGeo, boatHullMat));
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(bladeGeo, boatHullMat);
      blade.rotation.z = (b / 3) * Math.PI * 2;
      rotor.add(blade);
    }
    turb.add(rotor);
    group.add(turb);
    turbineRotors.push({ rotor, phase: i * 1.3 });
  }

  // 7. Cruising Stadium Blimp
  const blimp = new THREE.Group();
  const blimpBodyGeo = track(new THREE.SphereGeometry(6.5, 16, 12));
  blimpBodyGeo.scale(1.0, 0.85, 2.5);
  const blimpMat = track(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4, metalness: 0.2 }));
  blimp.add(new THREE.Mesh(blimpBodyGeo, blimpMat));
  const neonBandGeo = track(new THREE.TorusGeometry(6.1, 0.45, 6, 20));
  const neonCyanMat = track(new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0ea5e9',
    emissiveIntensity: 1.8,
    roughness: 0.3,
  }));
  const band = new THREE.Mesh(neonBandGeo, neonCyanMat);
  band.rotation.y = Math.PI * 0.5;
  blimp.add(band);
  const gondola = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 1.8, 6.2)), deckMat);
  gondola.position.y = -6.0;
  blimp.add(gondola);
  group.add(blimp);

  // 8. Harbor Airport & Stunt Runway (flat SW apron)
  const airport = new THREE.Group();
  airport.position.set(-152, 0.06, 62);
  const runway = new THREE.Mesh(track(new THREE.BoxGeometry(24, 0.14, 128)), deckMat);
  airport.add(runway);
  const rwyLineGeo = track(new THREE.PlaneGeometry(1.0, 6.0));
  rwyLineGeo.rotateX(-Math.PI * 0.5);
  const rwyLineMat = track(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85 }));
  const dashZs = [];
  for (let z = -54; z <= 54; z += 14) dashZs.push(z);
  const dashInst = new THREE.InstancedMesh(rwyLineGeo, rwyLineMat, dashZs.length);
  instDummy.rotation.set(0, 0, 0);
  instDummy.scale.set(1, 1, 1);
  dashZs.forEach((z, idx) => {
    instDummy.position.set(0, 0.09, z);
    instDummy.updateMatrix();
    dashInst.setMatrixAt(idx, instDummy.matrix);
  });
  dashInst.computeBoundingSphere();
  airport.add(dashInst);

  const edgeLightGeo = track(new THREE.BoxGeometry(0.45, 0.35, 0.45));
  const edgeZs = [];
  for (let z = -58; z <= 58; z += 16) edgeZs.push(z);
  const edgeInst = new THREE.InstancedMesh(edgeLightGeo, neonCyanMat, edgeZs.length * 2);
  let eIdx = 0;
  for (const z of edgeZs) {
    for (const sx of [-11.5, 11.5]) {
      instDummy.position.set(sx, 0.25, z);
      instDummy.updateMatrix();
      edgeInst.setMatrixAt(eIdx++, instDummy.matrix);
    }
  }
  edgeInst.computeBoundingSphere();
  airport.add(edgeInst);
  // ATC Control Tower + rotating radar
  const atcBase = new THREE.Mesh(track(new THREE.CylinderGeometry(2.4, 3.2, 24, 8)), concreteMat);
  atcBase.position.set(-20, 12, -14);
  airport.add(atcBase);
  const atcCab = new THREE.Mesh(track(new THREE.CylinderGeometry(5.2, 3.4, 4.2, 8)), neonCyanMat);
  atcCab.position.set(-20, 25, -14);
  airport.add(atcCab);
  const radarDish = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 1.1, 0.5)), steelMat);
  radarDish.position.set(-20, 28.4, -14);
  airport.add(radarDish);

  // Drive-through Stunt Hangar
  const hangarRoof = new THREE.Mesh(
    track(new THREE.CylinderGeometry(11, 11, 24, 12, 1, true, 0, Math.PI)),
    steelMat
  );
  hangarRoof.rotation.z = Math.PI * 0.5;
  hangarRoof.rotation.y = Math.PI * 0.5;
  hangarRoof.position.set(22, 0, 12);
  airport.add(hangarRoof);
  group.add(airport);

  // 9. Neon Roadside Billboards
  const makeBillboard = (text, accent, x, z, yaw) => {
    const bb = new THREE.Group();
    bb.position.set(x, 0, z);
    bb.rotation.y = yaw;
    const post = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 11, 1.1)), steelMat);
    post.position.y = 5.5;
    bb.add(post);

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 176);
    ctx.fillStyle = accent;
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 96);
    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    const screenMat = track(new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: '#ffffff',
      emissiveIntensity: 0.95,
      roughness: 0.3,
    }));
    const board = new THREE.Mesh(track(new THREE.BoxGeometry(16, 6, 0.8)), screenMat);
    board.position.y = 12.5;
    bb.add(board);
    group.add(bb);
    return screenMat;
  };
  const billboardMats = [
    makeBillboard('DRAW & DRIVE', '#38bdf8', 22, -62, -0.7),
    makeBillboard('CYBER GP', '#f43f5e', -78, -28, 1.1),
    makeBillboard('NITRO ZONE', '#fbbf24', -26, 56, 0.15),
  ];

  const dummy = new THREE.Object3D();

  // 10. Floating Harbor Channel Buoys (single InstancedMesh)
  const BUOY_COUNT = 8;
  const buoyGeo = track(new THREE.CylinderGeometry(0.45, 0.85, 2.2, 8));
  const buoyMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, metalness: 0.1 }));
  const buoyMesh = new THREE.InstancedMesh(buoyGeo, buoyMat, BUOY_COUNT);
  const bCol = new THREE.Color();
  const buoySpots = [
    [-115, -148, '#ef4444'], [-65, -142, '#22c55e'], [-15, -145, '#ef4444'], [35, -142, '#22c55e'],
    [148, -95, '#ef4444'], [152, -45, '#22c55e'], [155, 5, '#ef4444'], [158, 55, '#22c55e'],
  ];
  for (let i = 0; i < BUOY_COUNT; i++) {
    buoyMesh.setColorAt(i, bCol.set(buoySpots[i][2]));
  }
  buoyMesh.computeBoundingSphere();
  group.add(buoyMesh);

  // 11. Industrial Container Port & Gantry Cranes (east terminal apron)
  const portApron = new THREE.Mesh(track(new THREE.BoxGeometry(62, 0.14, 96)), deckMat);
  portApron.position.set(102, 0.06, 0);
  group.add(portApron);

  const containerGeo = track(new THREE.BoxGeometry(2.6, 2.7, 6.4));
  const containerMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0.25 }));
  const containerColors = ['#ef4444', '#0ea5e9', '#f59e0b', '#10b981', '#6366f1'];
  const CONT_COUNT = 36;
  const contInst = new THREE.InstancedMesh(containerGeo, containerMat, CONT_COUNT);
  const cCol = new THREE.Color();
  for (let i = 0; i < CONT_COUNT; i++) {
    const row = Math.floor(i / 6);
    const col = i % 6;
    const stackH = (i % 3 === 0) ? 4.1 : 1.35;
    dummy.position.set(78 + row * 7.4, stackH, -36 + col * 13.5);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    contInst.setMatrixAt(i, dummy.matrix);
    contInst.setColorAt(i, cCol.set(containerColors[i % containerColors.length]));
  }
  contInst.computeBoundingSphere();
  group.add(contInst);

  // 3 Port Gantry Cranes
  const craneLegGeo = track(new THREE.BoxGeometry(1.1, 22, 1.1));
  const craneBoomGeo = track(new THREE.BoxGeometry(28, 1.4, 2.2));
  for (const cz of [-28, 2, 32]) {
    const crane = new THREE.Group();
    crane.position.set(118, 0, cz);
    for (const lx of [-4, 4]) {
      for (const lz of [-3.5, 3.5]) {
        const leg = new THREE.Mesh(craneLegGeo, beaconRedMat);
        leg.position.set(lx, 11, lz);
        crane.add(leg);
      }
    }
    const boom = new THREE.Mesh(craneBoomGeo, beaconRedMat);
    boom.position.set(4, 22, 0);
    crane.add(boom);
    group.add(crane);
  }

  // 11B. Monumental Glowing Obelisk Plaza (center-right district)
  const obeliskPlaza = new THREE.Group();
  obeliskPlaza.position.set(28, 0.08, -10);
  obeliskPlaza.add(new THREE.Mesh(track(new THREE.CylinderGeometry(16, 17, 0.35, 24)), concreteMat));
  const step2 = new THREE.Mesh(track(new THREE.CylinderGeometry(10, 11, 0.65, 24)), concreteMat);
  step2.position.y = 0.5;
  obeliskPlaza.add(step2);
  const spire = new THREE.Mesh(track(new THREE.CylinderGeometry(0.65, 2.4, 28, 4)), warmGlowMat);
  spire.position.y = 14.5;
  spire.rotation.y = Math.PI * 0.25;
  obeliskPlaza.add(spire);
  group.add(obeliskPlaza);

  // 11C. South-East Logistics & Paddock Depot Yard
  const depotGroup = new THREE.Group();
  depotGroup.position.set(66, 0.06, 78);
  depotGroup.add(new THREE.Mesh(track(new THREE.BoxGeometry(56, 0.14, 34)), deckMat));
  const depotHall = new THREE.Mesh(track(new THREE.BoxGeometry(16, 4.8, 7)), boatHullMat);
  depotHall.position.set(0, 2.5, 0);
  depotGroup.add(depotHall);
  const pitGantry = new THREE.Mesh(track(new THREE.BoxGeometry(12, 0.9, 1.2)), beaconRedMat);
  pitGantry.position.set(16, 6.2, -12);
  depotGroup.add(pitGantry);
  for (const px of [10.5, 21.5]) {
    const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 6.4, 0.8)), beaconRedMat);
    leg.position.set(px, 3.2, -12);
    depotGroup.add(leg);
  }
  group.add(depotGroup);

  // 11D. Crisp White Zebra Crosswalks at main Grand City intersections (single InstancedMesh)
  const cwCenters = [[0, 54], [0, -48], [64, 54], [64, -48]];
  const cwGeo = track(new THREE.PlaneGeometry(0.75, 3.2));
  cwGeo.rotateX(-Math.PI * 0.5);
  const cwMat = track(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3 }));
  const cwInst = new THREE.InstancedMesh(cwGeo, cwMat, cwCenters.length * 10);
  let cwIdx = 0;
  for (const [ix, iz] of cwCenters) {
    for (let s = -2; s <= 2; s++) {
      dummy.position.set(ix + s * 1.5, 0.21, iz + 6.4);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      cwInst.setMatrixAt(cwIdx++, dummy.matrix);
      dummy.position.set(ix + s * 1.5, 0.21, iz - 6.4);
      dummy.updateMatrix();
      cwInst.setMatrixAt(cwIdx++, dummy.matrix);
    }
  }
  cwInst.computeBoundingSphere();
  group.add(cwInst);

  // 12. Palm Beach Cove & Boardwalk (SW shoreline)
  const beachGroup = new THREE.Group();
  beachGroup.position.set(-92, 0.05, 128);
  const sandGeo = track(new THREE.BoxGeometry(58, 0.14, 34));
  const sandMat = track(new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.95 }));
  beachGroup.add(new THREE.Mesh(sandGeo, sandMat));
  // Wooden boardwalk ramp
  const pierGeo = track(new THREE.BoxGeometry(8, 0.5, 22));
  const pierMat = track(new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.88 }));
  const pier = new THREE.Mesh(pierGeo, pierMat);
  pier.position.set(0, 0.8, 14);
  pier.rotation.x = -0.14;
  beachGroup.add(pier);

  // Instanced Palm Trees (8) with arched 6-frond 3D crowns
  const palmTrunkGeo = track(new THREE.CylinderGeometry(0.26, 0.48, 7.5, 7));
  const frondPos = [];
  const frondIdx = [];
  for (let f = 0; f < 6; f++) {
    const a = (f / 6) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa;
    const pz = ca;
    const base = f * 6;
    frondPos.push(
      px * 0.22, 0, pz * 0.22,
      -px * 0.22, 0, -pz * 0.22,
      ca * 1.9 + px * 0.55, 0.55, sa * 1.9 + pz * 0.55,
      ca * 1.9 - px * 0.55, 0.55, sa * 1.9 - pz * 0.55,
      ca * 3.6 + px * 0.14, -0.55, sa * 3.6 + pz * 0.14,
      ca * 3.6 - px * 0.14, -0.55, sa * 3.6 - pz * 0.14
    );
    frondIdx.push(
      base, base + 1, base + 2, base + 1, base + 3, base + 2,
      base + 2, base + 3, base + 4, base + 3, base + 5, base + 4
    );
  }
  const palmCrownGeo = track(new THREE.BufferGeometry());
  palmCrownGeo.setAttribute('position', new THREE.Float32BufferAttribute(frondPos, 3));
  palmCrownGeo.setIndex(frondIdx);
  palmCrownGeo.computeVertexNormals();
  const palmTrunkMat = track(new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.92 }));
  const palmCrownMat = track(new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.78, side: THREE.DoubleSide }));
  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, 8);
  const palmCrowns = new THREE.InstancedMesh(palmCrownGeo, palmCrownMat, 8);
  for (let i = 0; i < 8; i++) {
    const px = -22 + i * 6.2;
    const pz = -10 + (i % 2) * 8;
    dummy.position.set(px, 3.7, pz);
    dummy.rotation.set(0.08 * (i % 2 ? 1 : -1), i, 0.1);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(px + 0.4, 7.5, pz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.updateMatrix();
    palmCrowns.setMatrixAt(i, dummy.matrix);
  }
  palmTrunks.computeBoundingSphere();
  palmCrowns.computeBoundingSphere();
  beachGroup.add(palmTrunks, palmCrowns);
  group.add(beachGroup);

  // 13. Northern Mountain Summit Observatory
  const obsY = Math.max(0, getTerrainHeightAt(-40, 235));
  const obsGroup = new THREE.Group();
  obsGroup.position.set(-40, obsY, 235);
  const obsBase = new THREE.Mesh(track(new THREE.CylinderGeometry(9, 10.5, 8, 12)), concreteMat);
  obsBase.position.y = 4;
  obsGroup.add(obsBase);
  const obsDome = new THREE.Mesh(track(new THREE.SphereGeometry(8.6, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), boatHullMat);
  obsDome.position.y = 8;
  obsGroup.add(obsDome);
  const obsRing = new THREE.Mesh(track(new THREE.TorusGeometry(8.8, 0.35, 6, 20)), neonCyanMat);
  obsRing.rotation.x = Math.PI * 0.5;
  obsRing.position.y = 8.1;
  obsGroup.add(obsRing);
  group.add(obsGroup);

  // 14. Landing & Takeoff Cargo Plane
  const plane = new THREE.Group();
  plane.rotation.order = 'YXZ';
  const fuse = new THREE.Mesh(track(new THREE.CylinderGeometry(1.1, 0.85, 11, 12)), boatHullMat);
  fuse.rotation.x = Math.PI * 0.5;
  plane.add(fuse);
  const nose = new THREE.Mesh(track(new THREE.ConeGeometry(1.1, 2.6, 12)), boatHullMat);
  nose.rotation.x = Math.PI * 0.5;
  nose.position.z = 6.8;
  plane.add(nose);
  const cockpitWin = new THREE.Mesh(track(new THREE.BoxGeometry(1.3, 0.55, 1.1)), deckMat);
  cockpitWin.position.set(0, 0.68, 5.2);
  plane.add(cockpitWin);
  const wings = new THREE.Mesh(track(new THREE.BoxGeometry(15, 0.25, 2.4)), boatAccentMat);
  plane.add(wings);
  for (const ex of [-3.6, 3.6]) {
    const pod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.42, 2.2, 10)), steelMat);
    pod.rotation.x = Math.PI * 0.5;
    pod.position.set(ex, -0.45, 0.4);
    plane.add(pod);
  }
  const tail = new THREE.Mesh(track(new THREE.BoxGeometry(4.6, 0.22, 1.4)), boatAccentMat);
  tail.position.set(0, 0.3, -4.6);
  plane.add(tail);
  const vTail = new THREE.Mesh(track(new THREE.BoxGeometry(0.25, 2.4, 1.6)), beaconRedMat);
  vTail.position.set(0, 1.3, -4.5);
  plane.add(vTail);
  const leftStrobe = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 6, 6)), beaconRedMat);
  leftStrobe.position.set(-7.5, 0.1, 0);
  const rightStrobe = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 6, 6)), neonCyanMat);
  rightStrobe.position.set(7.5, 0.1, 0);
  plane.add(leftStrobe, rightStrobe);
  group.add(plane);

  // 15. Collectible Golden Stunt Stars (8 exploration spots)
  const starSpots = [
    { x: -152, y: 2.2, z: 62, label: 'Airport Runway' },
    { x: 126, y: 2.2, z: -96, label: 'Ferris Pier' },
    { x: -154, y: 2.2, z: -145, label: 'Lighthouse Point' },
    { x: 64, y: 2.2, z: 60, label: 'Cargo Port' },
    { x: -92, y: 2.2, z: 128, label: 'Palm Beach' },
    { x: -40, y: obsY + 2.2, z: 222, label: 'Summit Observatory' },
    { x: -240, y: Math.max(0, getTerrainHeightAt(-240, 140)) + 2.2, z: 132, label: 'Wind Farm Ridge' },
    { x: 0, y: 2.2, z: -88, label: 'Harbor North Bend' },
    { x: -20, y: 2.5, z: -390, label: 'Skyline Island' },
  ];
  const starGeo = track(new THREE.OctahedronGeometry(1.45, 0));
  const starMat = track(new THREE.MeshStandardMaterial({
    color: '#fde047',
    emissive: '#f59e0b',
    emissiveIntensity: 1.5,
    metalness: 0.7,
    roughness: 0.2,
  }));
  const starMeshes = starSpots.map((s) => {
    const m = new THREE.Mesh(starGeo, starMat);
    m.position.set(s.x, s.y, s.z);
    group.add(m);
    return { mesh: m, collected: false, ...s };
  });

  // 16. Perimeter Railway Track Loop, Central Station & 3-Car Express Train
  const RAIL_SEGS = 140;
  const RAIL_RX = 158;
  const RAIL_RZ = 120;
  const railPointAt = (u) => {
    const a = u * Math.PI * 2;
    const x = Math.cos(a) * RAIL_RX;
    const rawZ = Math.sin(a) * RAIL_RZ;
    const z = rawZ < -94 ? -94 : rawZ;
    return { x, z };
  };
  const tieGeo = track(new THREE.BoxGeometry(3.4, 0.16, 0.45));
  const tieMat = track(new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.92 }));
  const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, RAIL_SEGS);
  const railSegGeo = track(new THREE.BoxGeometry(0.18, 0.22, 6.2));
  const railInst = new THREE.InstancedMesh(railSegGeo, steelMat, RAIL_SEGS * 2);
  for (let i = 0; i < RAIL_SEGS; i++) {
    const p0 = railPointAt(i / RAIL_SEGS);
    const p1 = railPointAt((i + 1) / RAIL_SEGS);
    const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    dummy.position.set(p0.x, 0.1, p0.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    tieInst.setMatrixAt(i, dummy.matrix);

    for (let side = 0; side < 2; side++) {
      const off = side === 0 ? -0.9 : 0.9;
      dummy.position.set((p0.x + p1.x) * 0.5 + rx * off, 0.22, (p0.z + p1.z) * 0.5 + rz * off);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      railInst.setMatrixAt(i * 2 + side, dummy.matrix);
    }
  }
  tieInst.computeBoundingSphere();
  railInst.computeBoundingSphere();
  group.add(tieInst, railInst);

  // Harbor Central Train Station (south loop)
  const station = new THREE.Group();
  station.position.set(0, 0, RAIL_RZ);
  const plat = new THREE.Mesh(track(new THREE.BoxGeometry(26, 0.6, 8)), concreteMat);
  plat.position.set(0, 0.3, 5.5);
  const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(24, 0.4, 7)), boatAccentMat);
  canopy.position.set(0, 4.6, 5.5);
  const signStrip = new THREE.Mesh(track(new THREE.BoxGeometry(14, 0.6, 0.4)), neonCyanMat);
  signStrip.position.set(0, 4.8, 2.0);
  station.add(plat, canopy, signStrip);
  group.add(station);

  // 3-Car Express Train
  const trainCars = [];
  const locoGeo = track(new THREE.BoxGeometry(2.6, 2.8, 9.5));
  const coachGeo = track(new THREE.BoxGeometry(2.5, 2.6, 8.8));
  for (let i = 0; i < 3; i++) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(i === 0 ? locoGeo : coachGeo, i === 0 ? beaconRedMat : boatHullMat);
    body.position.y = 1.8;
    car.add(body);
    if (i === 0) {
      const noseSlope = new THREE.Mesh(track(new THREE.BoxGeometry(2.5, 1.6, 2.2)), beaconRedMat);
      noseSlope.position.set(0, 1.1, 5.1);
      noseSlope.rotation.x = 0.42;
      const cabWin = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.75, 0.3)), deckMat);
      cabWin.position.set(0, 2.25, 4.78);
      const hl = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.45, 0.3)), warmGlowMat);
      hl.position.set(0, 1.25, 6.0);
      car.add(noseSlope, cabWin, hl);
    } else {
      const winBand = new THREE.Mesh(track(new THREE.BoxGeometry(2.56, 0.85, 7.2)), deckMat);
      winBand.position.y = 2.1;
      car.add(winBand);
    }
    for (const bz of [-2.8, 2.8]) {
      const bogie = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.55, 1.6)), steelMat);
      bogie.position.set(0, 0.35, bz);
      car.add(bogie);
    }
    group.add(car);
    trainCars.push(car);
  }

  // 17. Animated City Patrol Helicopter
  const heli = new THREE.Group();
  const hBody = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 1.8, 5.2)), boatAccentMat);
  const hCanopy = new THREE.Mesh(track(new THREE.SphereGeometry(1.18, 12, 8)), deckMat);
  hCanopy.scale.set(0.9, 0.72, 1.35);
  hCanopy.position.set(0, 0.15, 2.1);
  const hTail = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.6, 4.2)), boatHullMat);
  hTail.position.set(0, 0.4, -4.2);
  const hFin = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 1.5, 0.95)), beaconRedMat);
  hFin.position.set(0, 0.9, -5.8);
  const hMast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.28, 0.6, 8)), steelMat);
  hMast.position.set(0, 1.0, 0);
  const hSkidGeo = track(new THREE.BoxGeometry(0.2, 0.2, 4.4));
  for (const sx of [-1.0, 1.0]) {
    const skid = new THREE.Mesh(hSkidGeo, steelMat);
    skid.position.set(sx, -1.2, 0);
    heli.add(skid);
  }
  const mainRotor = new THREE.Mesh(track(new THREE.BoxGeometry(9.5, 0.12, 0.45)), steelMat);
  mainRotor.position.y = 1.25;
  const tailRotor = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 1.8, 0.25)), steelMat);
  tailRotor.position.set(0.35, 0.6, -6.1);
  const hLight = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 6, 6)), warmGlowMat);
  hLight.position.set(0, -0.95, 2.2);
  heli.add(hBody, hCanopy, hTail, hFin, hMast, mainRotor, tailRotor, hLight);
  group.add(heli);

  // 18. Solar Panel Farm, Municipal Water Tower & Power Transmission Pylons
  const solarGeo = track(new THREE.BoxGeometry(5.5, 0.2, 3.6));
  const solarMat = track(new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.2, metalness: 0.75 }));
  const solarInst = new THREE.InstancedMesh(solarGeo, solarMat, 18);
  let sIdx = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const sx = -205 + row * 8.5;
      const sz = -28 + col * 6.5;
      const sy = Math.max(0, getTerrainHeightAt(sx, sz));
      dummy.position.set(sx, sy + 1.4, sz);
      dummy.rotation.set(0.35, 0.3, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      solarInst.setMatrixAt(sIdx++, dummy.matrix);
    }
  }
  solarInst.computeBoundingSphere();
  group.add(solarInst);

  // Municipal Water Tower (SW residential district)
  const waterTower = new THREE.Group();
  waterTower.position.set(-116, 0, 96);
  const wtLegGeo = track(new THREE.CylinderGeometry(0.25, 0.35, 16, 6));
  for (const lx of [-2.2, 2.2]) {
    for (const lz of [-2.2, 2.2]) {
      const leg = new THREE.Mesh(wtLegGeo, steelMat);
      leg.position.set(lx, 8, lz);
      waterTower.add(leg);
    }
  }
  const wtTank = new THREE.Mesh(track(new THREE.CylinderGeometry(4.2, 4.2, 5.2, 14)), boatHullMat);
  wtTank.position.y = 18;
  const wtCap = new THREE.Mesh(track(new THREE.ConeGeometry(4.5, 2.4, 14)), boatAccentMat);
  wtCap.position.y = 21.8;
  waterTower.add(wtTank, wtCap);
  group.add(waterTower);

  // High-Voltage Power Pylons (4 instanced towers)
  const pylonBodyGeo = track(new THREE.CylinderGeometry(0.5, 2.2, 24, 4));
  const pylonInst = new THREE.InstancedMesh(pylonBodyGeo, steelMat, 4);
  for (let i = 0; i < 4; i++) {
    const px = -195 + i * 24;
    const pz = -58;
    const py = Math.max(0, getTerrainHeightAt(px, pz));
    dummy.position.set(px, py + 12, pz);
    dummy.rotation.set(0, Math.PI * 0.25, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    pylonInst.setMatrixAt(i, dummy.matrix);
  }
  pylonInst.computeBoundingSphere();
  group.add(pylonInst);

  let wheelAngle = 0;
  let lastWheelTime = null;

  function update(time, isNight = false, isLow = false, ferrisSpeedMult = 1) {
    // Rotate Ferris wheel smoothly with variable speed & keep gondolas upright with gentle wind sway
    const dt = lastWheelTime == null ? 0 : Math.min(0.1, Math.max(0, time - lastWheelTime));
    lastWheelTime = time;
    wheelAngle += dt * 0.14 * ferrisSpeedMult;
    wheelSpinner.rotation.z = wheelAngle;
    for (let i = 0; i < cabins.length; i++) {
      cabins[i].rotation.z = -wheelSpinner.rotation.z + Math.sin(time * 1.4 + i) * 0.025;
    }
    ferrisLedMat.emissiveIntensity = isNight ? (2.2 + Math.sin(time * 4.5) * 0.6) : 0.45;

    // Brighten beacons & wheel at night
    warmGlowMat.emissiveIntensity = isNight ? 2.4 : 0.6;
    beaconRedMat.emissiveIntensity = isNight ? 2.8 : 1.0;
    neonCyanMat.emissiveIntensity = isNight ? 2.4 : 0.9;
    for (const bm of billboardMats) bm.emissiveIntensity = isNight ? 1.8 : 0.7;

    // Wind turbines + ATC radar + cruising blimp
    for (const t of turbineRotors) t.rotor.rotation.z = -(time * 0.95 + t.phase);
    radarDish.rotation.y = time * 1.4;
    const ba = time * 0.065;
    blimp.position.set(Math.cos(ba) * 95 - 20, 72 + Math.sin(time * 0.7) * 1.8, Math.sin(ba) * 75 - 45);
    blimp.rotation.y = Math.atan2(-Math.sin(ba) * 95, Math.cos(ba) * 75);

    // Boats cruising & bobbing
    for (const b of boats) {
      const a = time * b.speed + b.phase;
      const x = b.cx + Math.cos(a) * b.rx;
      const z = b.cz + Math.sin(a) * b.rz;
      const dx = -Math.sin(a) * b.rx * b.speed;
      const dz = Math.cos(a) * b.rz * b.speed;
      b.mesh.position.set(x, 0.12 + Math.sin(time * 2.1 + b.phase) * 0.14, z);
      b.mesh.rotation.y = Math.atan2(dx, dz);
      b.mesh.rotation.z = Math.sin(time * 1.8 + b.phase) * 0.04;
    }

    // Bobbing harbor channel buoys
    for (let i = 0; i < BUOY_COUNT; i++) {
      const [bx, bz] = buoySpots[i];
      dummy.position.set(bx, 0.45 + Math.sin(time * 2.4 + i) * 0.16, bz);
      dummy.rotation.set(Math.sin(time * 1.9 + i) * 0.08, 0, Math.cos(time * 2.1 + i) * 0.08);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      buoyMesh.setMatrixAt(i, dummy.matrix);
    }
    buoyMesh.instanceMatrix.needsUpdate = true;

    // Cargo Plane landing/takeoff & bay circuit (24s loop)
    const pt = (time % 24) / 24;
    if (pt < 0.42) {
      // Touchdown & takeoff roll along runway (x=-152, z=115 -> -15)
      const u = pt / 0.42;
      const pz = 115 - u * 130;
      const py = u < 0.25 ? (1 - u / 0.25) * 18 + 1.8 : u > 0.72 ? ((u - 0.72) / 0.28) * 22 + 1.8 : 1.8;
      const pitch = u < 0.25 ? -0.14 : u > 0.72 ? 0.22 : 0;
      plane.position.set(-152, py, pz);
      plane.rotation.set(pitch, Math.PI, 0);
    } else {
      // Wide banking oval over the harbor & mountains
      const u = (pt - 0.42) / 0.58;
      const ang = u * Math.PI * 2;
      const px = -152 + Math.sin(ang) * 95;
      const pz = -15 - Math.cos(ang) * 110;
      const py = 24 + Math.sin(u * Math.PI) * 32;
      plane.position.set(px, py, pz);
      plane.rotation.set(0, Math.atan2(Math.cos(ang) * 95, Math.sin(ang) * 110), -0.35);
    }

    // Spin uncollected Golden Stunt Stars
    for (let i = 0; i < starMeshes.length; i++) {
      const sm = starMeshes[i];
      if (sm.collected) continue;
      sm.mesh.rotation.y = time * 2.2 + i;
      sm.mesh.position.y = sm.y + Math.sin(time * 3.0 + i) * 0.45;
    }

    // Move 3-Car Express Train smoothly around perimeter railway
    const trainU = (time * 0.025) % 1;
    for (let c = 0; c < trainCars.length; c++) {
      const cu = (trainU - c * 0.013 + 1) % 1;
      const p0 = railPointAt(cu);
      const p1 = railPointAt((cu + 0.004) % 1);
      trainCars[c].position.set(p0.x, 0.25, p0.z);
      trainCars[c].rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    }

    // Patrol Helicopter figure-8 over city, port, and airport
    const ha = time * 0.22;
    const hx = Math.sin(ha) * 95;
    const hz = Math.sin(ha * 2) * 55 - 10;
    const hdx = Math.cos(ha) * 95 * 0.22;
    const hdz = Math.cos(ha * 2) * 55 * 0.44;
    heli.position.set(hx, 38 + Math.sin(time * 1.3) * 2.0, hz);
    heli.rotation.set(0.14, Math.atan2(hdx, hdz), 0);
    mainRotor.rotation.y = time * 22;
    tailRotor.rotation.x = time * 28;

    // Birds circling overhead
    birdMesh.visible = !isLow;
    if (!isLow) {
      for (let i = 0; i < BIRD_COUNT; i++) {
        const bs = birdSeeds[i];
        const a = time * bs.speed + bs.phase;
        const x = bs.cx + Math.cos(a) * bs.r;
        const z = bs.cz + Math.sin(a) * bs.r;
        const y = bs.y + Math.sin(time * 2.6 + bs.phase) * 1.2;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), Math.sin(time * 6 + bs.phase) * 0.18);
        dummy.scale.set(1.4, 0.35, 1.0);
        dummy.updateMatrix();
        birdMesh.setMatrixAt(i, dummy.matrix);
      }
      birdMesh.instanceMatrix.needsUpdate = true;
    }
  }

  function checkStars(px, py, pz) {
    for (let i = 0; i < starMeshes.length; i++) {
      const sm = starMeshes[i];
      if (sm.collected) continue;
      const d = Math.hypot(px - sm.x, pz - sm.z);
      if (d < 6.5 && Math.abs(py - sm.y) < 5.5) {
        sm.collected = true;
        sm.mesh.visible = false;
        const totalCollected = starMeshes.filter((s) => s.collected).length;
        return { label: sm.label, x: sm.x, y: sm.y, z: sm.z, totalCollected, totalStars: starMeshes.length };
      }
    }
    return null;
  }

  function getFerrisCabinWorldPos(index = 0, outVec = new THREE.Vector3()) {
    const c = cabins[((index % cabins.length) + cabins.length) % cabins.length];
    if (!c) return outVec.set(126, 4, -108);
    c.updateWorldMatrix(true, false);
    return outVec.set(0, -1.72, 0).applyMatrix4(c.matrixWorld);
  }

  function getFerrisLowestCabinIndex() {
    let bestIdx = 0;
    let bestY = Infinity;
    for (let i = 0; i < cabins.length; i++) {
      cabins[i].updateWorldMatrix(true, false);
      const y = cabins[i].matrixWorld.elements[13];
      if (y < bestY) {
        bestY = y;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function getFerrisPeakCabinIndex() {
    let bestIdx = 0;
    let bestY = -Infinity;
    for (let i = 0; i < cabins.length; i++) {
      cabins[i].updateWorldMatrix(true, false);
      const y = cabins[i].matrixWorld.elements[13];
      if (y > bestY) {
        bestY = y;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function dispose() {
    for (const d of disposables) d.dispose?.();
  }

  return { group, update, checkStars, getFerrisCabinWorldPos, getFerrisLowestCabinIndex, getFerrisPeakCabinIndex, dispose };
}
