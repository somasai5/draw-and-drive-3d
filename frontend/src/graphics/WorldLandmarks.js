/**
 * WorldLandmarks.js — Living waterfront landmarks & ambient world life:
 * Harbor Suspension Bridge, Waterfront Ferris Wheel, Coastal Lighthouse,
 * cruising bay boats, and an instanced flock of soaring coastal birds.
 */
import * as THREE from 'three';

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

    // Fan of stay cables
    for (const dx of [-55, -35, -18, 18, 35, 55]) {
      for (const pz of [-6.2, 6.2]) {
        const len = Math.hypot(dx, 32);
        const cable = new THREE.Mesh(cableGeo, steelMat);
        cable.scale.set(1, len, 1);
        cable.position.set(px + dx * 0.5, 14 + 16, pz);
        cable.rotation.z = Math.atan2(dx, 32);
        bridge.add(cable);
      }
    }
  }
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

  const dummy = new THREE.Object3D();

  function update(time, isNight = false, isLow = false) {
    // Rotate Ferris wheel & keep cabins upright
    wheelSpinner.rotation.z = time * 0.14;
    for (const c of cabins) c.rotation.z = -wheelSpinner.rotation.z;

    // Brighten beacons & wheel at night
    warmGlowMat.emissiveIntensity = isNight ? 2.4 : 0.6;
    beaconRedMat.emissiveIntensity = isNight ? 2.8 : 1.0;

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
