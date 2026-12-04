/**
 * VegetationBuilder.js — GPU-instanced wind-swaying grass tufts, multi-species trees,
 * and scattered boulders placed organically outside roads and water.
 */
import * as THREE from 'three';
import { getTerrainHeightAt } from '../utils/terrain';

function hash(i, salt) {
  const s = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function isValidLand(x, z) {
  if (z < -116 || x > 28) return false; // Stay out of harbor water & right pier
  if (x > -72 && x < 24 && z > -106 && z < 52) return false; // Stay off main circuit pad
  if (x < -122 && x > -285 && z > -155 && z < 115) return false; // Stay off West city streets & sidewalks
  const h = getTerrainHeightAt(x, z);
  return h >= 0 && h < 26;
}

export function buildVegetationSystem({ barkMat, foliageMat, concreteMat }) {
  const group = new THREE.Group();
  const uWindTime = { value: 0 };
  const uWindStrength = { value: 1.0 };

  // 1) GPU-instanced 3-way crossed grass tufts with vertex-color AO & wind sway
  const tuftPositions = [];
  const tuftNormals = [];
  const tuftColors = [];
  const tuftIndices = [];
  const baseCol = new THREE.Color('#1e3a1a');
  const tipCol = new THREE.Color('#6ba84f');
  for (let b = 0; b < 3; b++) {
    const ang = (b * Math.PI) / 3;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const hw = 0.28;
    const h = 0.72;
    const lean = 0.09;
    const vOff = b * 4;
    // bottom-left, bottom-right, top-right, top-left
    tuftPositions.push(
      -hw * cosA, 0, -hw * sinA,
      hw * cosA, 0, hw * sinA,
      hw * 0.55 * cosA - lean * sinA, h, hw * 0.55 * sinA + lean * cosA,
      -hw * 0.55 * cosA - lean * sinA, h, -hw * 0.55 * sinA + lean * cosA
    );
    for (let k = 0; k < 4; k++) tuftNormals.push(0, 1, 0);
    tuftColors.push(
      baseCol.r, baseCol.g, baseCol.b,
      baseCol.r, baseCol.g, baseCol.b,
      tipCol.r, tipCol.g, tipCol.b,
      tipCol.r, tipCol.g, tipCol.b
    );
    tuftIndices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
  }
  const bladeGeo = new THREE.BufferGeometry();
  bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(tuftPositions, 3));
  bladeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tuftNormals, 3));
  bladeGeo.setAttribute('color', new THREE.Float32BufferAttribute(tuftColors, 3));
  bladeGeo.setIndex(tuftIndices);
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uWindTime;
    shader.uniforms.uWindStrength = uWindStrength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uWindTime * 2.4 + wPos.x * 0.25 + wPos.z * 0.21) * 0.16 * uWindStrength;
        transformed.x += sway * (position.y * position.y);
        transformed.z += sway * 0.5 * (position.y * position.y);`
      );
  };

  const grassCount = 900;
  const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let placedGrass = 0;

  for (let i = 0; i < 2400 && placedGrass < grassCount; i++) {
    const r1 = hash(i, 1.1);
    const r2 = hash(i, 2.3);
    const r3 = hash(i, 3.7);
    const ang = r1 * Math.PI * 2;
    const rad = 45 + r2 * 240;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (!isValidLand(x, z)) continue;
    const y = getTerrainHeightAt(x, z);

    dummy.position.set(x, y, z);
    dummy.rotation.set(0, r3 * Math.PI * 2, 0);
    const sc = 0.75 + r3 * 0.85;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(placedGrass, dummy.matrix);
    col.set('#3b6e32').offsetHSL((r1 - 0.5) * 0.04, 0, (r2 - 0.5) * 0.08);
    grassMesh.setColorAt(placedGrass, col);
    placedGrass++;
  }
  grassMesh.count = placedGrass;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.computeBoundingSphere();
  group.add(grassMesh);

  // 2) Instanced foothill trees (trunk + layered canopy) & boulders
  const treeCount = 110;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.6, 7);
  trunkGeo.translate(0, 1.3, 0);
  const crownGeo = new THREE.DodecahedronGeometry(1.75, 1);
  crownGeo.translate(0, 3.2, 0);
  const rockGeo = new THREE.DodecahedronGeometry(1.1, 0);

  const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, foliageMat, treeCount);
  const rocks = new THREE.InstancedMesh(rockGeo, concreteMat, 60);
  trunks.castShadow = true;
  crowns.castShadow = true;

  let placedTrees = 0;
  let placedRocks = 0;
  for (let i = 0; i < 600 && placedTrees < treeCount; i++) {
    const r1 = hash(i + 500, 1.7);
    const r2 = hash(i + 500, 3.1);
    const r3 = hash(i + 500, 5.3);
    const ang = r1 * Math.PI * 2;
    const rad = 85 + r2 * 220;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (!isValidLand(x, z)) continue;
    const y = getTerrainHeightAt(x, z);
    const sc = 0.85 + r3 * 0.9;

    dummy.position.set(x, y, z);
    dummy.rotation.set(0, r1 * Math.PI * 2, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(placedTrees, dummy.matrix);
    crowns.setMatrixAt(placedTrees, dummy.matrix);
    col.set('#2d6a36').offsetHSL((r2 - 0.5) * 0.05, 0, (r3 - 0.5) * 0.08);
    crowns.setColorAt(placedTrees, col);
    placedTrees++;

    if (placedRocks < 60 && r3 > 0.55) {
      dummy.position.set(x + 2.4, y + 0.3, z - 1.8);
      dummy.scale.set(0.8 + r1 * 1.1, 0.5 + r2 * 0.7, 0.8 + r3 * 1.0);
      dummy.updateMatrix();
      rocks.setMatrixAt(placedRocks, dummy.matrix);
      placedRocks++;
    }
  }
  trunks.count = placedTrees;
  crowns.count = placedTrees;
  rocks.count = placedRocks;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  rocks.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  rocks.computeBoundingSphere();

  group.add(trunks);
  group.add(crowns);
  group.add(rocks);

  return {
    group,
    grassMesh,
    uWindTime,
    uWindStrength,
  };
}
