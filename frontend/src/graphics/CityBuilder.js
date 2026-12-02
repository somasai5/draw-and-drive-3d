/**
 * CityBuilder.js — Modular procedural city skyline with Downtown, Commercial,
 * and Residential/Waterfront districts rendered via low-draw-call InstancedMeshes.
 */
import * as THREE from 'three';

function seeded(i, salt) {
  const s = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

const DISTRICT_TINTS = {
  downtown: ['#cbd5e1', '#94a3b8', '#bae6fd', '#e2e8f0'],
  commercial: ['#d6d3d1', '#cbd5e1', '#fde68a', '#e5e7eb'],
  residential: ['#e7e5e4', '#fecdd3', '#fed7aa', '#d1d5db'],
};

export function buildProceduralCitySkyline({ glassMat, concreteMat, steelMat }) {
  const group = new THREE.Group();
  const count = 120;

  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const podiumGeo = new THREE.BoxGeometry(1, 1, 1);
  const crownGeo = new THREE.BoxGeometry(1, 1, 1);

  const bodies = new THREE.InstancedMesh(bodyGeo, glassMat, count);
  const podiums = new THREE.InstancedMesh(podiumGeo, concreteMat, count);
  const crowns = new THREE.InstancedMesh(crownGeo, steelMat, count);

  bodies.receiveShadow = true;
  podiums.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const r1 = seeded(i, 1.3);
    const r2 = seeded(i, 2.7);
    const r3 = seeded(i, 4.1);

    let bx, bz, district;
    if (i < 75) {
      // Waterfront Downtown & Commercial skyline wall across the harbor
      bx = -230 + (i / 75) * 440 + (r1 - 0.5) * 16;
      bz = -165 - r2 * 105;
      district = Math.abs(bx) < 95 ? 'downtown' : 'commercial';
    } else {
      // Left hillside Commercial & Residential district behind highway
      bx = -138 - r1 * 130;
      bz = -135 + ((i - 75) / 45) * 240;
      district = r3 > 0.45 ? 'residential' : 'commercial';
    }

    const w = 10 + r1 * 14;
    const d = 10 + r2 * 14;
    const baseH = district === 'downtown' ? 36 : district === 'commercial' ? 22 : 14;
    const h = baseH + r3 * (district === 'downtown' ? 48 : 22);
    const yaw = (r1 - 0.5) * 0.22;

    // 1) Ground-level podium lobby
    const podH = 3.8;
    dummy.position.set(bx, podH * 0.5, bz);
    dummy.scale.set(w * 1.08, podH, d * 1.08);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    podiums.setMatrixAt(i, dummy.matrix);

    // 2) Main tower facade
    dummy.position.set(bx, podH + (h - podH) * 0.5, bz);
    dummy.scale.set(w, h - podH, d);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    bodies.setMatrixAt(i, dummy.matrix);

    const palette = DISTRICT_TINTS[district];
    col.set(palette[Math.floor(r2 * palette.length) % palette.length]);
    bodies.setColorAt(i, col);

    // 3) Stepped setback crown / rooftop mechanical unit
    const crownH = 2.4 + r1 * 5.0;
    dummy.position.set(bx, h + crownH * 0.5, bz);
    dummy.scale.set(w * 0.68, crownH, d * 0.68);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);
  }

  bodies.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  podiums.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  bodies.computeBoundingSphere();
  podiums.computeBoundingSphere();
  crowns.computeBoundingSphere();

  group.add(podiums);
  group.add(bodies);
  group.add(crowns);
  return group;
}
