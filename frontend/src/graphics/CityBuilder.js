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
  const count = 91; // 75 bay skyline + 16 non-overlapping West district blocks

  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const podiumGeo = new THREE.BoxGeometry(1, 1, 1);
  const crownGeo = new THREE.BoxGeometry(1, 1, 1);

  // World-space procedural architectural facade (crisp windows regardless of instance scale)
  const uNightGlow = { value: 0.25 };
  const cleanFacadeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.32,
    metalness: 0.42,
  });
  cleanFacadeMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightGlow = uNightGlow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBldWorldPos;\nvarying vec3 vBldNormal;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 bwp = vec4(transformed, 1.0);
        vec3 bwn = objectNormal;
        #ifdef USE_INSTANCING
          bwp = instanceMatrix * bwp;
          bwn = mat3(instanceMatrix) * bwn;
        #endif
        bwp = modelMatrix * bwp;
        vBldWorldPos = bwp.xyz;
        vBldNormal = normalize(mat3(modelMatrix) * bwn);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNightGlow;\nvarying vec3 vBldWorldPos;\nvarying vec3 vBldNormal;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float isRoof = step(0.75, abs(vBldNormal.y));
        float horiz = abs(vBldNormal.x) > abs(vBldNormal.z) ? vBldWorldPos.z : vBldWorldPos.x;
        float gx = fract(horiz * 0.42);
        float gy = fract(vBldWorldPos.y * 0.34);
        float winMask = step(0.18, gx) * step(gx, 0.82) * step(0.22, gy) * step(gy, 0.80) * (1.0 - isRoof);
        float cellHash = fract(sin(floor(horiz * 0.42) * 12.9898 + floor(vBldWorldPos.y * 0.34) * 78.233) * 43758.5453);
        float isLit = step(0.74, cellHash);
        vec3 concreteCol = diffuseColor.rgb * vec3(0.32, 0.36, 0.42);
        vec3 glassCol = mix(vec3(0.06, 0.14, 0.26), vec3(0.95, 0.78, 0.42), isLit * (0.35 + uNightGlow));
        diffuseColor.rgb = mix(concreteCol, glassCol, winMask);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float eRoof = step(0.75, abs(vBldNormal.y));
        float eHoriz = abs(vBldNormal.x) > abs(vBldNormal.z) ? vBldWorldPos.z : vBldWorldPos.x;
        float egx = fract(eHoriz * 0.42);
        float egy = fract(vBldWorldPos.y * 0.34);
        float eWin = step(0.18, egx) * step(egx, 0.82) * step(0.22, egy) * step(egy, 0.80) * (1.0 - eRoof);
        float eHash = fract(sin(floor(eHoriz * 0.42) * 12.9898 + floor(vBldWorldPos.y * 0.34) * 78.233) * 43758.5453);
        totalEmissiveRadiance += vec3(0.98, 0.76, 0.35) * eWin * step(0.74, eHash) * uNightGlow;`
      );
  };
  const storefrontMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    emissive: '#38bdf8',
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.25,
  });
  group.userData.setNightGlow = (v) => {
    uNightGlow.value = v;
    storefrontMat.emissiveIntensity = 0.25 + v * 1.1;
  };

  const bodies = new THREE.InstancedMesh(bodyGeo, cleanFacadeMat, count);
  const podiums = new THREE.InstancedMesh(podiumGeo, concreteMat, count);
  const crowns = new THREE.InstancedMesh(crownGeo, steelMat, count);
  const spires = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.45, 1, 6), steelMat, count);
  const hvacUnits = new THREE.InstancedMesh(bodyGeo, steelMat, count);
  const storefronts = new THREE.InstancedMesh(bodyGeo, storefrontMat, count);
  const dtSidewalks = new THREE.InstancedMesh(bodyGeo, concreteMat, 75);

  bodies.receiveShadow = true;
  podiums.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let spireIdx = 0;
  let hvacIdx = 0;
  let storeIdx = 0;
  let dtSwIdx = 0;

  for (let i = 0; i < count; i++) {
    const r1 = seeded(i, 1.3);
    const r2 = seeded(i, 2.7);
    const r3 = seeded(i, 4.1);

    let bx, bz, district;
    if (i < 75) {
      // Far-shore Downtown & Commercial skyline cleanly across the harbor bay (never in water)
      bx = -230 + (i / 75) * 440 + (r1 - 0.5) * 16;
      bz = -345 - r2 * 70;
      district = Math.abs(bx) < 95 ? 'downtown' : 'commercial';
    } else {
      // West landside Commercial & Residential district (1 clean building per paved block, no overlap)
      const cell = i - 75;
      const gx = cell % 4;
      const gz = Math.floor(cell / 4) % 4;
      bx = -150 - gx * 36;
      bz = -110 + gz * 60;
      district = r3 > 0.45 ? 'residential' : 'commercial';
    }

    const w = i < 75 ? (10 + r1 * 14) : (14 + r1 * 6);
    const d = i < 75 ? (10 + r2 * 14) : (18 + r2 * 10);
    const baseH = district === 'downtown' ? 36 : district === 'commercial' ? 22 : 14;
    const h = baseH + r3 * (district === 'downtown' ? 48 : 22);
    const yaw = i < 75 ? (r1 - 0.5) * 0.22 : 0;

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

    // 4) Ground-level illuminated storefront canopy trim
    dummy.position.set(bx, 3.5, bz);
    dummy.scale.set(w * 1.09, 0.45, d * 1.09);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    storefronts.setMatrixAt(storeIdx++, dummy.matrix);

    // 5) Rooftop spire on tall towers OR HVAC unit on mid-rise
    if (h > 42) {
      const spireH = 8 + r2 * 10;
      dummy.position.set(bx, h + crownH + spireH * 0.5, bz);
      dummy.scale.set(1, spireH, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      spires.setMatrixAt(spireIdx++, dummy.matrix);
    } else {
      dummy.position.set(bx + (r1 - 0.5) * w * 0.3, h + crownH + 0.7, bz + (r2 - 0.5) * d * 0.3);
      dummy.scale.set(w * 0.24, 1.4, d * 0.24);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      hvacUnits.setMatrixAt(hvacIdx++, dummy.matrix);
    }

    // 6) Paved sidewalk apron under bay-side downtown buildings
    if (i < 75) {
      dummy.position.set(bx, 0.16, bz);
      dummy.scale.set(w + 5.5, 0.32, d + 5.5);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      dtSidewalks.setMatrixAt(dtSwIdx++, dummy.matrix);
    }
  }

  bodies.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  podiums.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  spires.count = spireIdx;
  spires.instanceMatrix.needsUpdate = true;
  hvacUnits.count = hvacIdx;
  hvacUnits.instanceMatrix.needsUpdate = true;
  storefronts.count = storeIdx;
  storefronts.instanceMatrix.needsUpdate = true;
  dtSidewalks.count = dtSwIdx;
  dtSidewalks.instanceMatrix.needsUpdate = true;
  bodies.computeBoundingSphere();
  podiums.computeBoundingSphere();
  crowns.computeBoundingSphere();
  spires.computeBoundingSphere();
  hvacUnits.computeBoundingSphere();
  storefronts.computeBoundingSphere();
  dtSidewalks.computeBoundingSphere();

  group.add(podiums);
  group.add(bodies);
  group.add(crowns);
  group.add(spires);
  group.add(hvacUnits);
  group.add(storefronts);
  group.add(dtSidewalks);

  // Paved city street pads & sidewalks underneath the surrounding Downtown & West districts
  const roadSlabMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.9, metalness: 0.06 });
  const sidewalkGeo = new THREE.BoxGeometry(1, 0.35, 1);
  const blockCount = 16;
  const sidewalks = new THREE.InstancedMesh(sidewalkGeo, concreteMat, blockCount);
  const roadStrips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 1), roadSlabMat, 12);
  let swIdx = 0;
  for (let gx = 0; gx < 4; gx++) {
    for (let gz = 0; gz < 4; gz++) {
      dummy.position.set(-150 - gx * 36, 0.18, -110 + gz * 60);
      dummy.scale.set(28, 1, 50);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      sidewalks.setMatrixAt(swIdx++, dummy.matrix);
    }
  }
  sidewalks.instanceMatrix.needsUpdate = true;
  sidewalks.computeBoundingSphere();

  let rdIdx = 0;
  for (let gx = 0; gx < 5; gx++) {
    dummy.position.set(-132 - gx * 36, 0.06, -20);
    dummy.scale.set(8.5, 1, 240);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    roadStrips.setMatrixAt(rdIdx++, dummy.matrix);
  }
  for (let gz = 0; gz < 5; gz++) {
    dummy.position.set(-204, 0.06, -140 + gz * 60);
    dummy.scale.set(160, 1, 8.5);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    roadStrips.setMatrixAt(rdIdx++, dummy.matrix);
  }
  roadStrips.count = rdIdx;
  roadStrips.instanceMatrix.needsUpdate = true;
  roadStrips.computeBoundingSphere();
  group.add(roadStrips, sidewalks);
  return group;
}
