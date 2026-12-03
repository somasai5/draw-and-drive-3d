/**
 * WorldLandmarks.js — Living waterfront landmarks & ambient world life:
 * Harbor Suspension Bridge, Waterfront Ferris Wheel, Coastal Lighthouse,
 * cruising bay boats, and an instanced flock of soaring coastal birds.
 */
import * as THREE from 'three';
import { getTerrainHeightAt } from '../utils/terrain';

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

  // 1. Harbor Suspension Bridge spanning the distant bay
  const bridge = new THREE.Group();
  bridge.position.set(-20, 0, -245);
  const deckGeo = track(new THREE.BoxGeometry(340, 2.4, 12));
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.y = 14;
  bridge.add(deck);

  const pylonGeo = track(new THREE.BoxGeometry(4.5, 52, 4.5));
  const crossGeo = track(new THREE.BoxGeometry(4.5, 2.6, 15));
  const beaconGeo = track(new THREE.SphereGeometry(1.1, 8, 8));
  const cableGeo = track(new THREE.CylinderGeometry(0.18, 0.18, 1, 5));

  for (const px of [-85, 85]) {
    for (const pz of [-6.5, 6.5]) {
      const pylon = new THREE.Mesh(pylonGeo, concreteMat);
      pylon.position.set(px, 26, pz);
      bridge.add(pylon);

      const beacon = new THREE.Mesh(beaconGeo, beaconRedMat);
      beacon.position.set(px, 53, pz);
      bridge.add(beacon);
    }
    const cross = new THREE.Mesh(crossGeo, steelMat);
    cross.position.set(px, 44, 0);
    bridge.add(cross);
  }
  // Fan of stay cables (single InstancedMesh = 1 draw call for all 24 cables)
  const cableInst = new THREE.InstancedMesh(cableGeo, steelMat, 24);
  const instDummy = new THREE.Object3D();
  let cIdx = 0;
  for (const px of [-85, 85]) {
    for (const dx of [-55, -35, -18, 18, 35, 55]) {
      for (const pz of [-6.2, 6.2]) {
        const len = Math.hypot(dx, 32);
        instDummy.position.set(px + dx * 0.5, 30, pz);
        instDummy.rotation.set(0, 0, Math.atan2(dx, 32));
        instDummy.scale.set(1, len, 1);
        instDummy.updateMatrix();
        cableInst.setMatrixAt(cIdx++, instDummy.matrix);
      }
    }
  }
  cableInst.computeBoundingSphere();
  bridge.add(cableInst);
  group.add(bridge);

  // 2. Waterfront Ferris Wheel on the right pier
  const ferris = new THREE.Group();
  ferris.position.set(126, 0, -108);
  ferris.rotation.y = -0.35;

  const legGeo = track(new THREE.CylinderGeometry(0.45, 0.65, 22, 6));
  for (const side of [-2.4, 2.4]) {
    for (const tilt of [-0.36, 0.36]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(Math.sin(tilt) * 5.5, 10, side);
      leg.rotation.z = -tilt;
      ferris.add(leg);
    }
  }

  const wheelSpinner = new THREE.Group();
  wheelSpinner.position.set(0, 19.5, 0);
  const rimGeo = track(new THREE.TorusGeometry(13.5, 0.38, 8, 28));
  for (const side of [-1.4, 1.4]) {
    const rim = new THREE.Mesh(rimGeo, steelMat);
    rim.position.z = side;
    wheelSpinner.add(rim);
  }
  const spokeGeo = track(new THREE.CylinderGeometry(0.14, 0.14, 27, 5));
  const cabinGeo = track(new THREE.BoxGeometry(2.0, 2.2, 2.4));
  const cabins = [];
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(spokeGeo, steelMat);
    spoke.rotation.z = (i / 6) * Math.PI;
    wheelSpinner.add(spoke);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const cabin = new THREE.Mesh(cabinGeo, warmGlowMat);
    cabin.position.set(Math.cos(a) * 13.5, Math.sin(a) * 13.5, 0);
    wheelSpinner.add(cabin);
    cabins.push(cabin);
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

  // 6. Hilltop Wind Farm (5 giant turbines on outer ridges)
  const turbineCoords = [
    [-240, 140], [-195, 220], [-120, 265], [-290, 45], [-265, -75],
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
  const rwyLineMat = track(new THREE.MeshBasicMaterial({ color: '#f8fafc' }));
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

  function update(time, isNight = false, isLow = false) {
    // Rotate Ferris wheel & keep cabins upright
    wheelSpinner.rotation.z = time * 0.14;
    for (const c of cabins) c.rotation.z = -wheelSpinner.rotation.z;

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

  function dispose() {
    for (const d of disposables) d.dispose?.();
  }

  return { group, update, dispose };
}
