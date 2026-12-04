/**
 * drawCarArena3D.js — Clean Obsidian Infinite Space + Real-Estate City & Stunt Constructor Renderer
 *
 * Features:
 * - Clean obsidian reflective grid floor + starry night sky + floating sapphire orbital rings
 * - Real-estate Skyscrapers, Stepped Towers & City Plazas with procedural lit-window glass atlas
 * - 360° Stunt Loops, Ramps, Elevated Bridges, Auto-Pillared Roads, Jump Rings & Smashable Crates
 * - Live Translucent Ghost Placement Preview + Raycast Picking at active elevation
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { N8AOPass } from 'n8ao';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { buildDrawnCarMesh } from './drawCar3D';
import { CAR_PAINTS } from './drawCarGeometry';
import { sampleGhostPose } from './drawCarModes';
import {
  createAsphaltTextures,
  createCheckerTexture,
  createConcreteTextures,
  createGateSignTexture,
  createRacingCurbTexture,
  createSkyscraperTextures,
} from './drawCarCityPresets';
import { CAMERA_CONFIG, QUALITY_PRESETS, TIME_OF_DAY_PRESETS } from '../config/gameConfig';
import { TERRAIN_SEGS, TERRAIN_SIZE, getTerrainHeightAt } from './terrain';
import { GraphicsManager } from '../graphics/GraphicsManager';
import { createHarborWaterMaterial, createWaterNormalTexture } from '../graphics/WaterMaterial';
import { buildProceduralCitySkyline } from '../graphics/CityBuilder';
import { buildVegetationSystem } from '../graphics/VegetationBuilder';
import { createFinishPass } from '../graphics/FinishPass';
import { buildWorldLandmarks } from '../graphics/WorldLandmarks';
import { sounds } from './audio';

const SPARK_CAP = 140;
const SKID_CAP = 360;

function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
  });
}

function loadPBRTextures(loader, prefix, repeatX = 1, repeatY = 1) {
  const prep = (tex, isColor = false) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    map: prep(loader.load(`/textures/${prefix}_diff.jpg`), true),
    normalMap: prep(loader.load(`/textures/${prefix}_nor.jpg`), false),
    roughnessMap: prep(loader.load(`/textures/${prefix}_rough.jpg`), false),
  };
}

function createTerrainTextures() {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  // Realistic sunlit grass / earth base with subtle organic variation
  ctx.fillStyle = '#3b572d';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * size;
    const y = (Math.sin(i * 78.233) * 43758.5453 % 1 + 1) % 1 * size;
    const r = 1 + (i % 4);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(84, 118, 60, 0.28)' : i % 2 === 0 ? 'rgba(42, 68, 30, 0.32)' : 'rgba(104, 130, 74, 0.18)';
    ctx.fillRect(x, y, r * 2, r);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(96, 96);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1500; i++) {
    const x = (Math.sin(i * 21.3) * 19283.1 % 1 + 1) % 1 * size;
    const y = (Math.sin(i * 54.7) * 19283.1 % 1 + 1) % 1 * size;
    rctx.fillStyle = i % 2 === 0 ? '#bfbfbf' : '#e2e2e2';
    rctx.fillRect(x, y, 4, 4);
  }
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(96, 96);
  roughnessMap.anisotropy = 8;

  return { map, roughnessMap };
}

function buildConstructMesh(c, mats, gltfModels = null) {
  const grp = new THREE.Group();

  if (c.type === 'ramp' || c.type === 'megaramp') {
    const isMega = c.type === 'megaramp';
    const w = c.width || (isMega ? 9.0 : 5.5);
    const len = c.length || (isMega ? 16 : 10);
    const h = c.height || (isMega ? 6.2 : 3.4);

    const shape = new THREE.Shape();
    shape.moveTo(-len * 0.5, 0);
    shape.lineTo(len * 0.5, 0);
    shape.lineTo(len * 0.5, h);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    geo.translate(0, 0, -w * 0.5);
    geo.rotateY(Math.PI * 0.5);
    geo.computeVertexNormals();

    const wedge = new THREE.Mesh(geo, mats.asphalt);
    wedge.castShadow = true;
    wedge.receiveShadow = true;
    grp.add(wedge);

    const slopeLen = Math.hypot(len, h);
    const slopeAng = Math.atan2(h, len);
    for (const sx of [-w * 0.5 + 0.16, w * 0.5 - 0.16]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, slopeLen), mats.steel);
      rail.position.set(sx, h * 0.5 + 0.08, 0);
      rail.rotation.x = slopeAng;
      grp.add(rail);
    }

    const lip = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.14, 0.52), mats.amber);
    lip.position.set(0, h - 0.02, -len * 0.5 + 0.28);
    grp.add(lip);

    // Concrete side walls / abutments + launch chevron stripes
    for (const sx of [-w * 0.5 - 0.12, w * 0.5 + 0.12]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.28, h * 0.45, len * 0.42), mats.concrete);
      wall.position.set(sx, h * 0.225, -len * 0.28);
      wall.castShadow = true;
      grp.add(wall);
    }
    for (let ci = -1; ci <= 1; ci++) {
      const chev = new THREE.Mesh(new THREE.BoxGeometry(w * 0.46, 0.08, 0.45), mats.amber);
      chev.position.set(0, h * (0.35 + ci * 0.22), -ci * len * 0.22);
      chev.rotation.x = slopeAng;
      grp.add(chev);
    }

    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'bridge') {
    const w = c.width || 5.5;
    const len = c.length || 14;
    const h = c.height || 3.2;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, len), mats.asphalt);
    deck.position.y = h - 0.25;
    deck.castShadow = true;
    deck.receiveShadow = true;
    grp.add(deck);

    // Center dashed lane stripe + side guardrails with posts
    for (let dz = -len * 0.36; dz <= len * 0.36; dz += 2.6) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 1.3), mats.amber);
      dash.position.set(0, h + 0.01, dz);
      grp.add(dash);
    }
    for (const sx of [-w * 0.5 + 0.16, w * 0.5 - 0.16]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, len), mats.steel);
      rail.position.set(sx, h + 0.48, 0);
      grp.add(rail);
      for (let pz = -len * 0.44; pz <= len * 0.44; pz += len * 0.22) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.18), mats.concrete);
        post.position.set(sx, h + 0.25, pz);
        grp.add(post);
      }
    }
    for (const pz of [-len * 0.38, len * 0.38]) {
      for (const px of [-w * 0.4, w * 0.4]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, h, 10), mats.concrete);
        leg.position.set(px, h * 0.5, pz);
        leg.castShadow = true;
        grp.add(leg);
      }
    }

    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'jumppad') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.2, 0.28, 12), mats.steel);
    base.position.y = 0.14;
    grp.add(base);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.34, 12), mats.cyanStrip);
    pad.position.y = 0.16;
    grp.add(pad);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.14, 8, 20), mats.cyanStrip);
    halo.rotation.x = Math.PI * 0.5;
    halo.position.y = 0.75;
    grp.add(halo);
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'sweeper') {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 2.2, 12), mats.concrete);
    hub.position.y = 1.1;
    hub.castShadow = true;
    grp.add(hub);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.78, 10, 8), mats.amber);
    cap.position.y = 2.3;
    grp.add(cap);
    const armGroup = new THREE.Group();
    armGroup.position.y = 1.05;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.55, 0.55), mats.amber);
    arm.castShadow = true;
    armGroup.add(arm);
    for (const sx of [-4.4, 4.4]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.75, 0.75), mats.cyanStrip);
      tip.position.x = sx;
      armGroup.add(tip);
    }
    grp.add(armGroup);
    grp.userData.spinnerArm = armGroup;
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'boost') {
    const bw = c.width || 4.5;
    const bl = c.length || 6.5;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.1, bl), mats.steel);
    frame.position.y = 0.05;
    grp.add(frame);
    for (let z = -bl * 0.32; z <= bl * 0.32; z += bl * 0.32) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.72, 0.13, 0.75), mats.cyanStrip);
      strip.position.set(0, 0.07, z);
      grp.add(strip);
    }
    for (const sx of [-bw * 0.46, bw * 0.46]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, bl), mats.amber);
      curb.position.set(sx, 0.08, 0);
      grp.add(curb);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'loop') {
    const rad = c.radius || 9.5;
    const segs = 36;
    const lw = c.width || 6;
    for (let i = 0; i < segs; i++) {
      const theta = (i / segs) * Math.PI * 2;
      const nextTheta = ((i + 1) / segs) * Math.PI * 2;
      const mid = (theta + nextTheta) * 0.5;
      const segLen = (Math.PI * 2 * rad) / segs + 0.25;
      const offset = (mid / (Math.PI * 2) - 0.5) * 4.2;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.34, segLen), mats.asphalt);
      seg.position.set(offset, rad * (1 - Math.cos(mid)), Math.sin(mid) * rad);
      seg.rotation.x = mid;
      seg.castShadow = true;
      grp.add(seg);

      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, segLen), side > 0 ? mats.amber : mats.cyanStrip);
        rail.position.set(offset + side * lw * 0.48, rad * (1 - Math.cos(mid)), Math.sin(mid) * rad);
        rail.rotation.x = mid;
        grp.add(rail);
      }
    }
    // Base anchor pedestals
    for (const sx of [-3.2, 3.2]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 3.6), mats.concrete);
      ped.position.set(sx, 0.35, 0);
      grp.add(ped);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'skyscraper' || c.type === 'helipad') {
    const w = c.width || (c.type === 'helipad' ? 14 : 10);
    const d = c.depth || (c.type === 'helipad' ? 14 : 10);
    const h = c.height || (c.type === 'helipad' ? 38 : 34);

    // Real paved sidewalk apron around building base
    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(w + 4.8, 0.24, d + 4.8), mats.concrete);
    sidewalk.position.y = 0.12;
    sidewalk.receiveShadow = true;
    grp.add(sidewalk);

    // Ground-level lobby podium + entrance canopy
    const podium = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 3.6, d + 0.8), mats.concrete);
    podium.position.y = 1.8;
    podium.castShadow = true;
    podium.receiveShadow = true;
    grp.add(podium);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.28, 2.2), mats.steel);
    canopy.position.set(0, 3.2, d * 0.5 + 1.0);
    grp.add(canopy);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h - 3.6, d), mats.glassBuilding);
    body.position.y = 3.6 + (h - 3.6) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    // Corner structural mullions
    for (const cx of [-w * 0.49, w * 0.49]) {
      for (const cz of [-d * 0.49, d * 0.49]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, 0.45), mats.steel);
        col.position.set(cx, h * 0.5, cz);
        grp.add(col);
      }
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.9, d * 0.9), mats.concrete);
    roof.position.y = h + 0.45;
    grp.add(roof);

    if (c.type === 'helipad') {
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(w * 0.28, 0.26, 8, 24), mats.cyanStrip);
      padRing.rotation.x = Math.PI * 0.5;
      padRing.position.y = h + 0.96;
      grp.add(padRing);
      const hBar1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, w * 0.34), mats.cyanStrip);
      hBar1.position.set(-w * 0.1, h + 0.96, 0);
      const hBar2 = hBar1.clone();
      hBar2.position.x = w * 0.1;
      const hCross = new THREE.Mesh(new THREE.BoxGeometry(w * 0.2, 0.12, 0.6), mats.cyanStrip);
      hCross.position.set(0, h + 0.96, 0);
      grp.add(hBar1, hBar2, hCross);
    }

    // Rooftop HVAC unit + comms mast + beacon
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, 1.3, d * 0.28), mats.steel);
    hvac.position.set(-w * 0.2, h + 1.5, -d * 0.18);
    grp.add(hvac);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 4.5, 8), mats.steel);
    mast.position.set(w * 0.15, h + 3.0, d * 0.15);
    grp.add(mast);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), mats.amber);
    beacon.position.set(w * 0.15, h + 5.3, d * 0.15);
    grp.add(beacon);

    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'tower') {
    const w = c.width || 9;
    const d = c.depth || 9;
    const h = c.height || 40;
    const podium = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 3.4, d + 1.0), mats.concrete);
    podium.position.y = 1.7;
    podium.castShadow = true;
    grp.add(podium);

    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.52, d), mats.glassBuilding);
    base.position.y = 3.4 + h * 0.26;
    base.castShadow = true;
    grp.add(base);

    // Observation deck ring
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.62, w * 0.56, 1.6, 16), mats.steel);
    deck.position.y = h * 0.62;
    grp.add(deck);

    const mid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, h * 0.3, d * 0.66), mats.glassBuilding);
    mid.position.y = h * 0.78;
    mid.castShadow = true;
    grp.add(mid);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.45, h * 0.24, 10), mats.steel);
    spire.position.y = h * 1.04;
    grp.add(spire);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), mats.cyanStrip);
    tip.position.y = h * 1.16;
    grp.add(tip);

    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'plaza') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(14, 0.36, 14), mats.concrete);
    deck.position.y = 0.18;
    deck.receiveShadow = true;
    grp.add(deck);

    // Central stone monument + benches
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.6, 2.6), mats.steel);
    plinth.position.y = 0.66;
    grp.add(plinth);
    const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.7, 3.2, 4), mats.glassBuilding);
    obelisk.position.y = 2.55;
    grp.add(obelisk);

    // Layered deciduous corner trees
    for (const [tx, tz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) {
      const planter = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.45, 10), mats.concrete);
      planter.position.set(tx, 0.55, tz);
      grp.add(planter);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.0, 8), mats.bark);
      trunk.position.set(tx, 1.55, tz);
      trunk.castShadow = true;
      grp.add(trunk);
      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 1), mats.foliage);
      crown1.position.set(tx, 2.9, tz);
      crown1.castShadow = true;
      grp.add(crown1);
      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 1), mats.foliage);
      crown2.position.set(tx + 0.4, 3.6, tz - 0.3);
      grp.add(crown2);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'park') {
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(16, 0.24, 16), mats.grass);
    lawn.position.y = 0.12;
    lawn.receiveShadow = true;
    grp.add(lawn);

    const path = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 16), mats.concrete);
    path.position.y = 0.14;
    grp.add(path);

    // Park benches along walkway
    for (const bz of [-3.5, 3.5]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 1.8), mats.bark);
      bench.position.set(1.9, 0.48, bz);
      grp.add(bench);
    }

    for (const [tx, tz, sc] of [[-5.2, -5.2, 1.15], [5.2, -4.5, 0.95], [-4.8, 4.8, 1.0], [5.4, 5.2, 1.25], [-5.5, 0, 0.85]]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * sc, 0.32 * sc, 2.4 * sc, 8), mats.bark);
      trunk.position.set(tx, 1.2 * sc, tz);
      trunk.castShadow = true;
      grp.add(trunk);
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6 * sc, 1), mats.foliage);
      c1.position.set(tx, 2.8 * sc, tz);
      c1.castShadow = true;
      grp.add(c1);
      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15 * sc, 1), mats.foliage);
      c2.position.set(tx - 0.45 * sc, 3.55 * sc, tz + 0.35 * sc);
      grp.add(c2);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'fountain') {
    const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.8, 0.65, 28), mats.concrete);
    outerRim.position.y = 0.325;
    outerRim.receiveShadow = true;
    grp.add(outerRim);

    const water = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 5.8, 0.48, 28), mats.water);
    water.position.y = 0.44;
    grp.add(water);

    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.7, 1.9, 16), mats.concrete);
    tier1.position.y = 1.15;
    grp.add(tier1);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 1.1, 0.55, 20), mats.concrete);
    bowl.position.y = 2.05;
    grp.add(bowl);
    const upperWater = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.14, 20), mats.water);
    upperWater.position.y = 2.3;
    grp.add(upperWater);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.2, 12), mats.water);
    spire.position.y = 3.35;
    grp.add(spire);

    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'streetlight') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 1.0, 10), mats.concrete);
    base.position.y = 0.5;
    grp.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 6.8, 10), mats.steel);
    pole.position.y = 4.2;
    pole.castShadow = true;
    grp.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.4), mats.steel);
    arm.position.set(0, 7.5, -1.0);
    arm.rotation.x = 0.12;
    grp.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.9), mats.steel);
    head.position.set(0, 7.64, -2.1);
    grp.add(head);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.72), mats.warmLamp);
    bulb.position.set(0, 7.52, -2.1);
    grp.add(bulb);
    if (mats.lampPool) {
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), mats.lampPool);
      pool.rotation.x = -Math.PI * 0.5;
      pool.position.set(0, 0.22, -2.1);
      grp.add(pool);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'tunnel') {
    const len = 18;
    const w = 7.4;
    const h = 5.4;
    const road = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, len), mats.asphalt);
    road.position.y = 0.12;
    road.receiveShadow = true;
    grp.add(road);
    for (const sx of [-w * 0.5 + 0.35, w * 0.5 - 0.35]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.7, h, len), mats.concrete);
      wall.position.set(sx, h * 0.5, 0);
      wall.castShadow = true;
      grp.add(wall);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.32, len), mats.steel);
      curb.position.set(sx - Math.sign(sx) * 0.45, 0.28, 0);
      grp.add(curb);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, len), mats.concrete);
    roof.position.set(0, h + 0.3, 0);
    roof.castShadow = true;
    grp.add(roof);
    for (const lz of [-6, 0, 6]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.6), mats.warmLamp);
      strip.position.set(0, h - 0.1, lz);
      grp.add(strip);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'barrier') {
    if (gltfModels?.barrier) {
      const m = gltfModels.barrier.clone();
      grp.add(m);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 0.9), mats.concrete);
      base.position.y = 0.175;
      base.castShadow = true;
      grp.add(base);
      const jersey = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.7, 0.52), mats.concrete);
      jersey.position.y = 0.65;
      jersey.castShadow = true;
      grp.add(jersey);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.24, 0.18, 0.56), mats.amber);
      stripe.position.y = 0.88;
      grp.add(stripe);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'paddock') {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 8), mats.concrete);
    pad.position.y = 0.1;
    pad.receiveShadow = true;
    grp.add(pad);
    const tentMat = mats.checker ? mats.steel : mats.concrete;
    const whiteMat = mats.whiteCanvas || mats.steel;
    for (const tx of [-3.2, 3.2]) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 5.2), whiteMat);
      body.position.set(tx, 1.3, 0);
      body.castShadow = true;
      grp.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.6, 4), whiteMat);
      roof.position.set(tx, 3.2, 0);
      roof.rotation.y = Math.PI * 0.25;
      roof.castShadow = true;
      grp.add(roof);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'grandstand') {
    const w = 20;
    const tiers = 5;
    for (let t = 0; t < tiers; t++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 1.6), mats.concrete);
      step.position.set(0, 0.45 + t * 0.9, -2.8 + t * 1.4);
      step.castShadow = true;
      step.receiveShadow = true;
      grp.add(step);
    }
    for (const sx of [-w * 0.44, 0, w * 0.44]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 8.2, 8), mats.steel);
      post.position.set(sx, 4.1, 3.2);
      grp.add(post);
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.28, 7.6), mats.steel);
    canopy.position.set(0, 8.2, 0.2);
    canopy.rotation.x = -0.08;
    canopy.castShadow = true;
    grp.add(canopy);
    // Trackside floodlight mast on grandstand corner
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 12.5, 8), mats.steel);
    mast.position.set(w * 0.48, 6.25, 3.6);
    grp.add(mast);
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 0.45), mats.warmLamp);
    lightBar.position.set(w * 0.48, 12.4, 3.4);
    grp.add(lightBar);
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'startline' || c.type === 'checkpoint') {
    const isStart = c.type === 'startline';
    const halfW = 4.6;
    const colH = 2.6;

    // Left & right concrete base blocks + checkered racing pillars
    for (const sx of [-halfW, halfW]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.7, 2.0), mats.concrete);
      base.position.set(sx, 0.35, 0);
      base.castShadow = true;
      base.receiveShadow = true;
      grp.add(base);

      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.3, colH, 1.45), mats.checker || mats.steel);
      pillar.position.set(sx, 0.7 + colH * 0.5, 0);
      pillar.castShadow = true;
      grp.add(pillar);
    }

    // Curved brushed-steel arch connecting the two pillars
    const archPts = [];
    const archCurvePts = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = Math.PI * (1 - t); // Pi -> 0 (left to right)
      const ax = Math.cos(ang) * halfW;
      const ay = 3.3 + Math.sin(ang) * 3.1;
      archPts.push(new THREE.Vector3(ax, ay, 0));
      archCurvePts.push(new THREE.Vector3(Math.cos(ang) * (halfW - 0.52), 3.3 + Math.sin(ang) * 2.65, 0));
    }
    const archCurve = new THREE.CatmullRomCurve3(archPts);
    const archTube = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.62, 10, false), mats.steel);
    archTube.castShadow = true;
    grp.add(archTube);

    // Glowing dual cyan neon strips along the inner arch
    const neonCurve = new THREE.CatmullRomCurve3(archCurvePts);
    const neonMat = mats.neonArch || mats.cyanStrip;
    for (const nz of [-0.28, 0.28]) {
      const neon = new THREE.Mesh(new THREE.TubeGeometry(neonCurve, 28, 0.085, 8, false), neonMat);
      neon.position.z = nz;
      grp.add(neon);
    }

    // Overhead digital LED signboard (front & back faces)
    const signBox = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.08, 0.52), mats.concrete);
    signBox.position.set(0, 6.45, 0);
    grp.add(signBox);
    const signMat = isStart ? mats.startSign : mats.checkpointSign;
    if (signMat) {
      for (const sz of [0.27, -0.27]) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(5.55, 0.94), signMat);
        face.position.set(0, 6.45, sz);
        if (sz < 0) face.rotation.y = Math.PI;
        grp.add(face);
      }
    }

    // Subtle ground start/checkpoint stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.04, 0.9), isStart ? mats.cyanStrip : mats.amber);
    stripe.position.set(0, 0.04, 0);
    grp.add(stripe);

    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'ring') {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.24, 12, 32), mats.amber);
    grp.add(hoop);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.09, 8, 32), mats.cyanStrip);
    grp.add(inner);
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 5.5, 8), mats.steel);
    pylon.position.y = -4.5;
    grp.add(pylon);
    grp.position.set(c.x, c.y || 5.5, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'crate') {
    if (gltfModels?.barrel) {
      for (const [cx, cy, cz] of [[-0.6, 0, 0], [0.6, 0, 0], [0, 0, 0.72]]) {
        const b = gltfModels.barrel.clone();
        b.position.set(cx, cy, cz);
        grp.add(b);
      }
    } else {
      for (const [cx, cy, cz] of [[-0.65, 0.55, 0], [0.65, 0.55, 0], [0, 1.65, 0]]) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), mats.crate);
        box.position.set(cx, cy, cz);
        box.castShadow = true;
        grp.add(box);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.14, 1.14), mats.bark);
        brace.position.set(cx, cy, cz);
        grp.add(brace);
      }
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'road' && Array.isArray(c.points) && c.points.length >= 2) {
    const w = c.width || 5.8;
    const hw = w * 0.5;
    let pts = c.points;
    if (c.points.length >= 3) {
      const vecs = c.points.map((pt) => new THREE.Vector3(pt.x, pt.y || 0.16, pt.z));
      const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.4);
      const samples = Math.min(180, Math.max(c.points.length * 3, Math.floor(curve.getLength() / 1.8)));
      pts = curve.getPoints(samples).map((v) => ({ x: v.x, y: v.y, z: v.z }));
    }

    // Build ONE continuous smooth ribbon mesh (zero overlapping box seams)
    const n = pts.length;
    const pos = new Float32Array(n * 2 * 3);
    const uvs = new Float32Array(n * 2 * 2);
    const idx = [];
    let cumLen = 0;

    for (let i = 0; i < n; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      const rx = -tz / tLen;
      const rz = tx / tLen;

      if (i > 0) cumLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      const y = pts[i].y || 0.16;

      pos[i * 6] = pts[i].x - rx * hw;
      pos[i * 6 + 1] = y;
      pos[i * 6 + 2] = pts[i].z - rz * hw;
      pos[i * 6 + 3] = pts[i].x + rx * hw;
      pos[i * 6 + 4] = y;
      pos[i * 6 + 5] = pts[i].z + rz * hw;

      uvs[i * 4] = 0;
      uvs[i * 4 + 1] = cumLen / 6;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = cumLen / 6;

      if (i < n - 1) {
        const a = i * 2;
        const b = a + 1;
        const c2 = a + 2;
        const d = a + 3;
        idx.push(a, b, c2, b, d, c2);
      }

      // Dashed center lane marking & support pillars
      if (i < n - 1 && i % 2 === 0) {
        const segLen = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
        if (segLen > 0.2) {
          const dash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, segLen * 0.65), mats.amber);
          dash.position.set((pts[i].x + pts[i + 1].x) * 0.5, y + 0.03, (pts[i].z + pts[i + 1].z) * 0.5);
          dash.rotation.y = Math.atan2(-(pts[i + 1].x - pts[i].x), -(pts[i + 1].z - pts[i].z));
          grp.add(dash);
        }
      }
      if (y > 0.8 && i % 4 === 0) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, y, 10), mats.concrete);
        pillar.position.set(pts[i].x, y * 0.5, pts[i].z);
        pillar.castShadow = true;
        grp.add(pillar);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    roadGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    roadGeo.setIndex(idx);
    roadGeo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(roadGeo, mats.asphalt);
    roadMesh.receiveShadow = true;
    grp.add(roadMesh);

    // Red & white striped racing curbs along both road edges
    if (mats.curb) {
      for (const side of [-1, 1]) {
        const cPos = new Float32Array(n * 2 * 3);
        const cUvs = new Float32Array(n * 2 * 2);
        const cIdx = [];
        const innerOff = hw;
        const outerOff = hw + 0.55;
        let cLen = 0;
        for (let i = 0; i < n; i++) {
          const prev = pts[Math.max(0, i - 1)];
          const next = pts[Math.min(n - 1, i + 1)];
          const tx = next.x - prev.x;
          const tz = next.z - prev.z;
          const tLen = Math.hypot(tx, tz) || 1;
          const rx = (-tz / tLen) * side;
          const rz = (tx / tLen) * side;
          if (i > 0) cLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
          const y = (pts[i].y || 0.16) + 0.02;
          cPos[i * 6] = pts[i].x + rx * innerOff;
          cPos[i * 6 + 1] = y;
          cPos[i * 6 + 2] = pts[i].z + rz * innerOff;
          cPos[i * 6 + 3] = pts[i].x + rx * outerOff;
          cPos[i * 6 + 4] = y;
          cPos[i * 6 + 5] = pts[i].z + rz * outerOff;
          cUvs[i * 4] = 0;
          cUvs[i * 4 + 1] = cLen / 3.2;
          cUvs[i * 4 + 2] = 1;
          cUvs[i * 4 + 3] = cLen / 3.2;
          if (i < n - 1) {
            const a = i * 2;
            if (side > 0) cIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
            else cIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          }
        }
        const curbGeo = new THREE.BufferGeometry();
        curbGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
        curbGeo.setAttribute('uv', new THREE.BufferAttribute(cUvs, 2));
        curbGeo.setIndex(cIdx);
        curbGeo.computeVertexNormals();
        const curbMesh = new THREE.Mesh(curbGeo, mats.curb);
        curbMesh.receiveShadow = true;
        grp.add(curbMesh);
      }
    }
  }

  return grp;
}

export class DrawCarArena3D {
  constructor(container) {
    this.container = container;
    this.width = Math.max(320, container.clientWidth || 800);
    this.height = Math.max(280, container.clientHeight || 540);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#bfe0ff');
    this.scene.fog = new THREE.Fog('#bfe0ff', 240, 1100);

    this.camera = new THREE.PerspectiveCamera(58, this.width / this.height, 0.1, 1400);
    this.camPos = new THREE.Vector3(0, 7, 14);
    this.camLook = new THREE.Vector3(0, 1, 0);
    this._tmpTargetPos = new THREE.Vector3();
    this._tmpTargetLook = new THREE.Vector3();
    this._tmpOppPos = new THREE.Vector3();
    this._tmpCamPos = new THREE.Vector3();
    this.camRoll = 0;
    this.prevYaw = 0;

    // Independent Build Camera (no longer pinned to car position)
    this.buildDist = 52;
    this.buildTargetX = 0;
    this.buildTargetY = 0;
    this.buildTargetZ = 0;
    this.buildCamYaw = 0;
    this.buildCamPitch = 0.78;
    this.driveCamMode = 'chase'; // 'chase' | 'far' | 'hood'
    this.timeOfDay = 'noon';
    this.dayNightSpeed = 0; // 0 = off, 1 = slow, 3 = fast
    this.cyclePhase = 0.35; // 0..1 normalized sun cycle
    this.qualityKey = 'high';

    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_PRESETS.high.maxPixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = null;

    // samples: 0 required for N8AOPass depth sampling; SMAAPass handles crisp anti-aliasing
    const hdrRT = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    this.composer = new EffectComposer(this.renderer, hdrRT);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.n8aoPass = new N8AOPass(this.scene, this.camera, this.width, this.height);
    this.n8aoPass.configuration.aoRadius = 2.8;
    this.n8aoPass.configuration.intensity = 2.2;
    this.n8aoPass.configuration.aoSamples = 12;
    this.n8aoPass.configuration.denoiseSamples = 6;
    this.n8aoPass.configuration.gammaCorrection = false;
    this.n8aoPass.configuration.halfRes = false;
    this.composer.addPass(this.n8aoPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      QUALITY_PRESETS.high.bloomStrength,
      0.24,
      QUALITY_PRESETS.high.bloomThreshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.finishPass = createFinishPass();
    this.composer.addPass(this.finishPass);
    this.smaaPass = new SMAAPass(this.width, this.height);
    this.composer.addPass(this.smaaPass);

    this.photoCam = { active: false, yaw: 0.6, pitch: 0.25, dist: 10, fov: 50 };
    this.camShake = 0;
    this.underglowEnabled = true;

    this.carMesh = null;
    this.oppCarMesh = null;
    this.ghostCarMesh = null;
    this.oppSignature = '';
    this.underLight = null;
    this.sky = null;
    this.sunVec = new THREE.Vector3();
    this.floorMesh = null;
    this.floorTextures = null;
    this.buildGrid = null;
    this.horizonRing = null;

    this.constructGroup = new THREE.Group();
    this.scene.add(this.constructGroup);
    this.renderedIds = new Map();

    this.texLoader = new THREE.TextureLoader();
    this.pbrSets = {
      asphalt: loadPBRTextures(this.texLoader, 'asphalt', 1, 2),
      concrete: loadPBRTextures(this.texLoader, 'concrete', 2, 2),
      grass: loadPBRTextures(this.texLoader, 'grass', 110, 110),
      wood: loadPBRTextures(this.texLoader, 'wood', 1, 1),
    };
    this.hdrEquirect = null;
    this.hdrEnvRT = null;
    new HDRLoader().load('/env/sky_1k.hdr', (hdrTex) => {
      if (!this.pmrem) {
        hdrTex.dispose();
        return;
      }
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      this.hdrEquirect = hdrTex;
      this.hdrEnvRT = this.pmrem.fromEquirectangular(hdrTex);
      if (this.timeOfDay === 'noon' || this.timeOfDay === 'day') {
        this.scene.environment = this.hdrEnvRT.texture;
        this.scene.environmentIntensity = 0.55;
        this.scene.background = this.hdrEquirect;
        if (this.sky) this.sky.visible = false;
      }
    });

    this.cityTex = createSkyscraperTextures();
    this.asphaltTex = createAsphaltTextures();
    this.concreteTex = createConcreteTextures();
    this.checkerTex = createCheckerTexture();
    this.curbTex = createRacingCurbTexture();
    this.startSignTex = createGateSignTexture('START / FINISH', '#38bdf8');
    this.checkpointSignTex = createGateSignTexture('CHECKPOINT', '#f59e0b');
    const asphaltMat = new THREE.MeshStandardMaterial({
      map: this.pbrSets.asphalt.map,
      normalMap: this.pbrSets.asphalt.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: this.pbrSets.asphalt.roughnessMap,
      roughness: 0.92,
      metalness: 0.06,
      envMapIntensity: 0.32,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    asphaltMat.userData.uWetness = { value: 0 };
    asphaltMat.userData.uRoadTheme = { value: 0 };
    asphaltMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWetness = asphaltMat.userData.uWetness;
      shader.uniforms.uRoadTheme = asphaltMat.userData.uRoadTheme;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWorldPos;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uWetness;\nuniform float uRoadTheme;\nvarying vec3 vRoadWorldPos;')
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float puddleNoise = sin(vRoadWorldPos.x * 0.17) * cos(vRoadWorldPos.z * 0.19) + 0.5 * sin((vRoadWorldPos.x + vRoadWorldPos.z) * 0.37);
          float puddleMask = smoothstep(0.15, 0.75, puddleNoise) * uWetness;
          if (uRoadTheme > 1.5 && uRoadTheme < 2.5) roughnessFactor = 0.38;
          else if (uRoadTheme > 2.5) roughnessFactor = 0.96;
          roughnessFactor = mix(roughnessFactor, 0.05, puddleMask);`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float laneU = fract(vMapUv.x);
          float laneWear = exp(-pow((laneU - 0.28) * 7.0, 2.0)) + exp(-pow((laneU - 0.72) * 7.0, 2.0));
          float edgeLine = smoothstep(0.055, 0.04, laneU) + smoothstep(0.945, 0.96, laneU);
          float dashMask = step(0.42, fract(vMapUv.y * 0.65));
          float centerLine = smoothstep(0.022, 0.012, abs(laneU - 0.5)) * dashMask;

          if (uRoadTheme > 0.5 && uRoadTheme < 1.5) {
            // Neon Synthwave Grid
            float gridX = smoothstep(0.03, 0.0, abs(fract(laneU * 4.0) - 0.5) - 0.46);
            float gridY = smoothstep(0.04, 0.0, abs(fract(vMapUv.y * 0.8) - 0.5) - 0.45);
            diffuseColor.rgb = vec3(0.04, 0.06, 0.12);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.32, 0.48), max(gridX, gridY) * 0.55);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.78, 0.98), clamp(edgeLine, 0.0, 1.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.28, 0.62), clamp(centerLine, 0.0, 1.0));
          } else if (uRoadTheme > 1.5 && uRoadTheme < 2.5) {
            // Stunt Track Orange
            diffuseColor.rgb = vec3(0.86, 0.34, 0.06) * (0.94 + 0.06 * sin(vRoadWorldPos.x * 0.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.96, 0.92), clamp(edgeLine + centerLine, 0.0, 1.0) * 0.9);
          } else if (uRoadTheme > 2.5) {
            // Rally Dirt / Gravel
            diffuseColor.rgb = mix(vec3(0.45, 0.33, 0.20), vec3(0.32, 0.23, 0.14), clamp(laneWear, 0.0, 1.0));
          } else {
            // Classic PBR Asphalt
            diffuseColor.rgb *= (1.0 - clamp(laneWear, 0.0, 1.0) * 0.16);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.96, 0.98), clamp(edgeLine, 0.0, 1.0) * 0.85);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.78, 0.22), clamp(centerLine, 0.0, 1.0) * 0.9);
          }
          float puddleDark = smoothstep(0.15, 0.75, sin(vRoadWorldPos.x * 0.17) * cos(vRoadWorldPos.z * 0.19) + 0.5 * sin((vRoadWorldPos.x + vRoadWorldPos.z) * 0.37)) * uWetness;
          diffuseColor.rgb *= (1.0 - puddleDark * 0.35);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          if (uRoadTheme > 0.5 && uRoadTheme < 1.5) {
            float eU = fract(vMapUv.x);
            float eEdge = smoothstep(0.055, 0.04, eU) + smoothstep(0.945, 0.96, eU);
            float eDash = step(0.42, fract(vMapUv.y * 0.65));
            float eCenter = smoothstep(0.022, 0.012, abs(eU - 0.5)) * eDash;
            totalEmissiveRadiance += vec3(0.15, 0.72, 0.98) * clamp(eEdge, 0.0, 1.0) * 0.75;
            totalEmissiveRadiance += vec3(0.95, 0.25, 0.58) * clamp(eCenter, 0.0, 1.0) * 0.75;
          }`
        );
    };

    this.constructMats = {
      asphalt: asphaltMat,
      lampPool: (() => {
        const lc = document.createElement('canvas');
        lc.width = 64;
        lc.height = 64;
        const lctx = lc.getContext('2d');
        const g = lctx.createRadialGradient(32, 32, 2, 32, 32, 30);
        g.addColorStop(0, 'rgba(253, 224, 71, 0.45)');
        g.addColorStop(0.45, 'rgba(251, 191, 36, 0.18)');
        g.addColorStop(1, 'rgba(251, 191, 36, 0.0)');
        lctx.fillStyle = g;
        lctx.fillRect(0, 0, 64, 64);
        const ltex = new THREE.CanvasTexture(lc);
        return new THREE.MeshBasicMaterial({
          map: ltex,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
      })(),
      steel: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.26, metalness: 0.88 }),
      concrete: new THREE.MeshStandardMaterial({
        map: this.pbrSets.concrete.map,
        normalMap: this.pbrSets.concrete.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: this.pbrSets.concrete.roughnessMap,
        roughness: 0.9,
        metalness: 0.04,
      }),
      foliage: new THREE.MeshStandardMaterial({ color: '#2d6a36', roughness: 0.82, metalness: 0.02 }),
      bark: new THREE.MeshStandardMaterial({
        map: this.pbrSets.wood.map,
        normalMap: this.pbrSets.wood.normalMap,
        roughnessMap: this.pbrSets.wood.roughnessMap,
        color: '#8b6a4e',
        roughness: 0.92,
        metalness: 0.02,
      }),
      grass: new THREE.MeshStandardMaterial({
        map: this.pbrSets.grass.map,
        normalMap: this.pbrSets.grass.normalMap,
        roughnessMap: this.pbrSets.grass.roughnessMap,
        roughness: 0.94,
        metalness: 0.02,
      }),
      water: new THREE.MeshPhysicalMaterial({
        color: '#0ea5e9',
        roughness: 0.08,
        metalness: 0.15,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.85,
      }),
      warmLamp: new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#f59e0b', emissiveIntensity: 1.8 }),
      crate: new THREE.MeshStandardMaterial({
        map: this.pbrSets.wood.map,
        normalMap: this.pbrSets.wood.normalMap,
        roughnessMap: this.pbrSets.wood.roughnessMap,
        roughness: 0.82,
        metalness: 0.06,
      }),
      amber: new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.55, roughness: 0.3 }),
      cyanStrip: new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.25, roughness: 0.2 }),
      neonArch: new THREE.MeshStandardMaterial({ color: '#7dd3fc', emissive: '#38bdf8', emissiveIntensity: 2.8, roughness: 0.15 }),
      checker: new THREE.MeshStandardMaterial({ map: this.checkerTex, roughness: 0.65, metalness: 0.15 }),
      whiteCanvas: new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.85, metalness: 0.02 }),
      curb: new THREE.MeshStandardMaterial({ map: this.curbTex, roughness: 0.72, metalness: 0.05 }),
      startSign: new THREE.MeshBasicMaterial({ map: this.startSignTex }),
      checkpointSign: new THREE.MeshBasicMaterial({ map: this.checkpointSignTex }),
      glassBuilding: new THREE.MeshStandardMaterial({
        map: this.cityTex.map,
        emissiveMap: this.cityTex.emissiveMap,
        roughnessMap: this.cityTex.roughnessMap,
        emissive: '#ffffff',
        emissiveIntensity: 0.88,
        roughness: 0.9,
        metalness: 0.82,
        envMapIntensity: 1.5,
      }),
    };

    this.previewLine = null;
    this.ghostMesh = null;
    this.ghostGuide = null;
    this.ghostMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.38,
      wireframe: false,
    });
    this.raycaster = new THREE.Raycaster();
    this.pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.sparkData = [];
    this.sparkCursor = 0;
    this.sparkMesh = null;
    this.dummy = new THREE.Object3D();
    this.tmpColor = new THREE.Color();

    this.gltfModels = { barrier: null, barrel: null };
    const gltfLoader = new GLTFLoader();
    const loadNormalized = (key, url, targetWidth) => {
      gltfLoader.load(url, (gltf) => {
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = targetWidth / Math.max(0.01, size.x);
        root.scale.setScalar(scale);
        box.setFromObject(root);
        const center = new THREE.Vector3();
        box.getCenter(center);
        root.position.set(-center.x, -box.min.y, -center.z);
        root.traverse((ch) => {
          if (ch.isMesh) {
            ch.castShadow = true;
            ch.receiveShadow = true;
          }
        });
        const wrapper = new THREE.Group();
        wrapper.add(root);
        this.gfx?.setupObject(wrapper);
        this.gltfModels[key] = wrapper;
        // Refresh existing placed pieces of this type
        for (const [id, mesh] of this.renderedIds.entries()) {
          if ((key === 'barrier' && mesh.userData.type === 'barrier') || (key === 'barrel' && mesh.userData.type === 'crate')) {
            this.constructGroup.remove(mesh);
            disposeObject3D(mesh);
            this.renderedIds.delete(id);
          }
        }
      });
    };
    loadNormalized('barrier', '/models/concrete_road_barrier/model.gltf', 4.2);
    loadNormalized('barrel', '/models/Barrel_01/model.gltf', 0.9);

    this._setupLights();
    this._setupCleanSpace();
    this._setupDistantSkyline();
    this._setupHarborBoats();
    this._setupPanelBProps();
    this.vegetation = buildVegetationSystem({
      barkMat: this.constructMats.bark,
      foliageMat: this.constructMats.foliage,
      concreteMat: this.constructMats.concrete,
    });
    this.scene.add(this.vegetation.group);
    this.worldLandmarks = buildWorldLandmarks();
    this.scene.add(this.worldLandmarks.group);
    this._setupSparkPool();
    this._setupSkidPool();
    this._setupTrafficPool();
    this.weather = 'clear';

    // Initialize shared GraphicsManager (Quality Tiers, CSM shadows, Dynamic Res Scaling)
    this.gfx = new GraphicsManager({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      bloomPass: this.bloomPass,
      n8aoPass: this.n8aoPass,
      smaaPass: this.smaaPass,
      composer: this.composer,
    });
    Object.values(this.constructMats).forEach((m) => this.gfx.setupMaterial(m));
    if (this.horizonRing?.material) this.gfx.setupMaterial(this.horizonRing.material);
    if (this.harborWater?.material) this.gfx.setupMaterial(this.harborWater.material);
    if (this.panelBGroup) this.gfx.setupObject(this.panelBGroup);
    if (this.distantSkyline) this.gfx.setupObject(this.distantSkyline);
    if (this.vegetation?.group) this.gfx.setupObject(this.vegetation.group);
    if (this.worldLandmarks?.group) this.gfx.setupObject(this.worldLandmarks.group);
    if (this.trafficCars) this.trafficCars.forEach((t) => this.gfx.setupObject(t.mesh));
    this.setTimeOfDay('noon');
    this._setupCloudsAndNightSky();
  }

  _setupCloudsAndNightSky() {
    // Drifting procedural cloud dome high overhead
    const cloudGeo = new THREE.PlaneGeometry(1600, 1600);
    cloudGeo.rotateX(Math.PI * 0.5);
    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#ffffff') },
        uOpacity: { value: 0.45 },
        uCoverage: { value: 0.48 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uCoverage;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 uv = (vUv - 0.5) * 6.0 + vec2(uTime * 0.015, uTime * 0.008);
          float n = fbm(uv);
          float alpha = smoothstep(uCoverage, uCoverage + 0.28, n) * uOpacity;
          float edge = 1.0 - smoothstep(0.32, 0.5, length(vUv - 0.5));
          gl_FragColor = vec4(uColor, alpha * edge);
        }
      `,
    });
    this.cloudPlane = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudPlane.position.y = 220;
    this.scene.add(this.cloudPlane);

    // High-altitude stars + moon (visible ONLY at Night, well above camera view)
    const starCount = 240;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = (i * 2.39996) % (Math.PI * 2);
      const r = 180 + (i % 7) * 55;
      starPos[i * 3] = Math.cos(th) * r;
      starPos[i * 3 + 1] = 160 + ((i * 19) % 140);
      starPos[i * 3 + 2] = Math.sin(th) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.nightStars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: '#e2e8f0', size: 1.4, sizeAttenuation: true, transparent: true, opacity: 0.85 })
    );
    this.nightStars.visible = false;
    this.scene.add(this.nightStars);

    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#e2e8f0' })
    );
    this.moonMesh.position.set(-280, 260, -420);
    this.moonMesh.visible = false;
    this.scene.add(this.moonMesh);
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight('#e0f2fe', '#3f5a36', 0.5);
    this.scene.add(this.hemiLight);

    this.underLight = new THREE.PointLight('#38bdf8', 0.4, 7, 2.0);
    this.underLight.position.set(0, 0.4, 0);
    this.scene.add(this.underLight);

    // Real Car Headlight SpotLight (bright at Sunset/Night)
    this.headLight = new THREE.SpotLight('#f8fafc', 0, 82, 0.5, 0.65, 1.3);
    this.headLight.position.set(0, 0.85, -1.6);
    this.headLightTarget = new THREE.Object3D();
    this.headLightTarget.position.set(0, 0.15, -22);
    this.headLight.target = this.headLightTarget;
  }

  _setupCleanSpace() {
    this.sky = new Sky();
    this.sky.scale.setScalar(2000);
    this.scene.add(this.sky);

    this.floorTextures = createTerrainTextures();
    this.floorMesh = null;

    // Build-mode-only subtle grid overlay
    this.buildGrid = new THREE.GridHelper(480, 120, '#38bdf8', '#475569');
    this.buildGrid.position.y = 0.04;
    if (Array.isArray(this.buildGrid.material)) {
      this.buildGrid.material.forEach((m) => { m.transparent = true; m.opacity = 0.16; });
    } else {
      this.buildGrid.material.transparent = true;
      this.buildGrid.material.opacity = 0.16;
    }
    this.buildGrid.visible = false;
    this.scene.add(this.buildGrid);

    // 3D Displaced Rolling Hills & Mountain Perimeter outside the flat 260m city basin
    const hillsGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGS, TERRAIN_SEGS);
    hillsGeo.rotateX(-Math.PI * 0.5);
    const hPos = hillsGeo.attributes.position;
    const hColors = new Float32Array(hPos.count * 3);
    const colGrass = new THREE.Color('#ffffff');
    const colRock = new THREE.Color('#8492a6');
    const colPeak = new THREE.Color('#e2e8f0');
    const tmpC = new THREE.Color();

    for (let i = 0; i < hPos.count; i++) {
      const x = hPos.getX(i);
      const z = hPos.getZ(i);
      const y = getTerrainHeightAt(x, z);
      hPos.setY(i, y);

      if (y > 46) tmpC.copy(colGrass).lerp(colPeak, Math.min(1, (y - 46) / 36));
      else if (y > 16) tmpC.copy(colGrass).lerp(colRock, Math.min(1, (y - 16) / 30));
      else tmpC.copy(colGrass);

      hColors[i * 3] = tmpC.r;
      hColors[i * 3 + 1] = tmpC.g;
      hColors[i * 3 + 2] = tmpC.b;
    }
    hillsGeo.setAttribute('color', new THREE.BufferAttribute(hColors, 3));
    hillsGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: this.pbrSets.grass.map,
      normalMap: this.pbrSets.grass.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: this.pbrSets.grass.roughnessMap,
      vertexColors: false,
      roughness: 0.94,
      metalness: 0.02,
    });

    // Triplanar 4-layer splat shader (grass / dirt / rock / peak) + macro variation + distance anti-moiré
    terrainMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNorm;')
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTerrainWorldNorm = normalize(mat3(modelMatrix) * objectNormal);'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNorm;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float slope = 1.0 - clamp(vTerrainWorldNorm.y, 0.0, 1.0);
          float h = vTerrainWorldPos.y;
          float macro = 0.86 + 0.24 * sin(vTerrainWorldPos.x * 0.014) * cos(vTerrainWorldPos.z * 0.014);
          vec3 colDirt = vec3(0.48, 0.37, 0.25);
          vec3 colRock = vec3(0.36, 0.40, 0.46);
          vec3 colSnow = vec3(0.86, 0.90, 0.95);
          float dirtW = smoothstep(0.14, 0.36, slope) * (1.0 - smoothstep(18.0, 36.0, h));
          float rockW = smoothstep(0.34, 0.58, slope) + smoothstep(22.0, 44.0, h) * 0.7;
          rockW = clamp(rockW, 0.0, 1.0);
          float snowW = smoothstep(50.0, 74.0, h) * (1.0 - smoothstep(0.45, 0.75, slope));
          float camDist = length(vTerrainWorldPos - cameraPosition);
          float detailFade = 1.0 - smoothstep(160.0, 520.0, camDist);
          diffuseColor.rgb = mix(vec3(0.28, 0.42, 0.22), diffuseColor.rgb, 0.45 + 0.55 * detailFade);
          diffuseColor.rgb = mix(diffuseColor.rgb, colDirt, dirtW * 0.75);
          diffuseColor.rgb = mix(diffuseColor.rgb, colRock, rockW);
          diffuseColor.rgb = mix(diffuseColor.rgb, colSnow, snowW);
          diffuseColor.rgb *= macro;`
        );
    };

    this.horizonRing = new THREE.Mesh(hillsGeo, terrainMat);
    this.horizonRing.receiveShadow = true;
    this.scene.add(this.horizonRing);

    // Outer low-LOD mountain skirt extending to 2800m so horizon never clips
    const outerGeo = new THREE.RingGeometry(860, 1600, 48, 4);
    outerGeo.rotateX(-Math.PI * 0.5);
    const oPos = outerGeo.attributes.position;
    for (let i = 0; i < oPos.count; i++) {
      const x = oPos.getX(i);
      const z = oPos.getZ(i);
      oPos.setY(i, getTerrainHeightAt(x, z) - 0.5);
    }
    outerGeo.computeVertexNormals();
    this.outerTerrain = new THREE.Mesh(
      outerGeo,
      new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.96, metalness: 0.02 })
    );
    this.scene.add(this.outerTerrain);

    this.cityPad = null;
    // Harbor Bay Water with animated normal maps, Fresnel reflection, & shoreline foam
    this.waterNormalTex = createWaterNormalTexture();
    const harborWaterMat = createHarborWaterMaterial(this.waterNormalTex);
    this.harborWater = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 320),
      harborWaterMat
    );
    this.harborWater.rotation.x = -Math.PI * 0.5;
    this.harborWater.position.set(-20, 0.03, -280);
    this.scene.add(this.harborWater);

    this.harborQuay = new THREE.Mesh(
      new THREE.BoxGeometry(900, 0.9, 3.2),
      this.constructMats.concrete
    );
    this.harborQuay.position.set(-20, 0.35, -120);
    this.harborQuay.receiveShadow = true;
    this.scene.add(this.harborQuay);

    // Right-side pier water + quay cleanly east of the Cargo Port (x > 136)
    this.harborWaterRight = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 900),
      this.harborWater.material
    );
    this.harborWaterRight.rotation.x = -Math.PI * 0.5;
    this.harborWaterRight.position.set(298, 0.03, 0);
    this.scene.add(this.harborWaterRight);

    this.harborQuayRight = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.9, 900),
      this.constructMats.concrete
    );
    this.harborQuayRight.position.set(136, 0.35, 0);
    this.harborQuayRight.receiveShadow = true;
    this.scene.add(this.harborQuayRight);

    this.setTimeOfDay('noon');
    this._setupCloudsAndNightSky();
  }

  _setupCloudsAndNightSky() {
    // Drifting procedural cloud dome high overhead
    const cloudGeo = new THREE.PlaneGeometry(1600, 1600);
    cloudGeo.rotateX(Math.PI * 0.5);
    this.cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#ffffff') },
        uOpacity: { value: 0.45 },
        uCoverage: { value: 0.48 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uCoverage;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 uv = (vUv - 0.5) * 6.0 + vec2(uTime * 0.015, uTime * 0.008);
          float n = fbm(uv);
          float alpha = smoothstep(uCoverage, uCoverage + 0.28, n) * uOpacity;
          float edge = 1.0 - smoothstep(0.32, 0.5, length(vUv - 0.5));
          gl_FragColor = vec4(uColor, alpha * edge);
        }
      `,
    });
    this.cloudPlane = new THREE.Mesh(cloudGeo, this.cloudMat);
    this.cloudPlane.position.y = 220;
    this.scene.add(this.cloudPlane);

    // High-altitude stars + moon (visible ONLY at Night, well above camera view)
    const starCount = 240;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = (i * 2.39996) % (Math.PI * 2);
      const r = 180 + (i % 7) * 55;
      starPos[i * 3] = Math.cos(th) * r;
      starPos[i * 3 + 1] = 160 + ((i * 19) % 140);
      starPos[i * 3 + 2] = Math.sin(th) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.nightStars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: '#e2e8f0', size: 1.4, sizeAttenuation: true, transparent: true, opacity: 0.85 })
    );
    this.nightStars.visible = false;
    this.scene.add(this.nightStars);

    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#e2e8f0' })
    );
    this.moonMesh.position.set(-280, 260, -420);
    this.moonMesh.visible = false;
    this.scene.add(this.moonMesh);
  }

  setTimeOfDay(presetKey = 'day') {
    const tod = TIME_OF_DAY_PRESETS[presetKey] || TIME_OF_DAY_PRESETS.day;
    this.timeOfDay = presetKey;

    if (this.sky) {
      const u = this.sky.material.uniforms;
      u.turbidity.value = tod.turbidity;
      u.rayleigh.value = tod.rayleigh;
      u.mieCoefficient.value = tod.mieCoefficient;
      u.mieDirectionalG.value = tod.mieDirectionalG;
      const phi = THREE.MathUtils.degToRad(90 - tod.elevation);
      const theta = THREE.MathUtils.degToRad(tod.azimuth);
      this.sunVec.setFromSphericalCoords(1, phi, theta);
      u.sunPosition.value.copy(this.sunVec);

      // Update real-time sky IBL environment so cars & glass reflect actual sky/sun
      if (this.pmrem) {
        if (this.envRT) this.envRT.dispose();
        const envScene = new THREE.Scene();
        const skyClone = new Sky();
        skyClone.scale.setScalar(100);
        Object.keys(u).forEach((k) => {
          skyClone.material.uniforms[k].value = u[k].value?.clone ? u[k].value.clone() : u[k].value;
        });
        envScene.add(skyClone);
        this.envRT = this.pmrem.fromScene(envScene, 0.04);
        this.scene.environment = (presetKey === 'day' && this.hdrEnvRT) ? this.hdrEnvRT.texture : this.envRT.texture;
        skyClone.geometry.dispose();
        skyClone.material.dispose();
      }
    }

    if ((presetKey === 'noon' || presetKey === 'day') && this.hdrEquirect && this.hdrEnvRT) {
      if (this.sky) this.sky.visible = false;
      this.scene.background = this.hdrEquirect;
      this.scene.environment = this.hdrEnvRT.texture;
    } else {
      if (this.sky) this.sky.visible = true;
      this.scene.background = new THREE.Color(tod.fogColor);
    }
    this.scene.fog.color.set(tod.fogColor);
    this.scene.fog.near = tod.fogNear;
    this.scene.fog.far = tod.fogFar;
    this.renderer.toneMappingExposure = tod.exposure;

    this.hemiLight.color.set(tod.hemiSky);
    this.hemiLight.groundColor.set(tod.hemiGround);
    this.hemiLight.intensity = tod.hemiIntensity;
    if (this.gfx) {
      const dir = this.sunVec.clone().negate().normalize();
      this.gfx.setSunState({ direction: dir, color: tod.sunColor, intensity: tod.sunIntensity });
    }
    this.headLight.intensity = tod.headlightIntensity;
    this.constructMats.glassBuilding.emissiveIntensity = tod.windowEmissive;
    this.constructMats.warmLamp.emissiveIntensity = tod.lampEmissive;

    if (this.cloudMat) {
      this.cloudMat.uniforms.uColor.value.set(tod.cloudTint || '#ffffff');
      this.cloudMat.uniforms.uOpacity.value = tod.cloudOpacity ?? 0.45;
    }
    if (this.finishPass) {
      const w = this.finishPass.uniforms.uWarmth.value;
      if (presetKey === 'sunrise' || presetKey === 'golden') w.set(1.06, 1.0, 0.92);
      else if (presetKey === 'sunset') w.set(1.08, 0.96, 0.94);
      else if (presetKey === 'night') w.set(0.92, 0.96, 1.08);
      else w.set(1.0, 1.0, 1.0);
    }
    const isNight = presetKey === 'night';
    if (this.constructMats.lampPool) {
      this.constructMats.lampPool.opacity = isNight ? 0.85 : (presetKey === 'sunset' || presetKey === 'sunrise') ? 0.45 : 0;
    }
    this.distantSkyline?.userData?.setNightGlow?.(isNight ? 1.15 : (presetKey === 'sunset' ? 0.55 : 0.15));
    if (this.nightStars) this.nightStars.visible = isNight;
    if (this.moonMesh) this.moonMesh.visible = isNight;
  }

  setDayNightSpeed(speed = 0) {
    this.dayNightSpeed = speed;
  }

  setWeather(weather = 'clear') {
    this.weather = weather;
    const isRain = weather === 'rain';
    const isOvercast = weather === 'overcast' || isRain;
    const isFog = weather === 'fog';

    this.constructMats.asphalt.roughness = isRain ? 0.35 : 0.92;
    this.constructMats.asphalt.metalness = isRain ? 0.22 : 0.06;
    this.constructMats.asphalt.envMapIntensity = isRain ? 0.85 : 0.32;
    if (this.constructMats.asphalt.userData?.uWetness) {
      this.constructMats.asphalt.userData.uWetness.value = isRain ? 1.0 : 0.0;
    }
    if (this.vegetation) {
      this.vegetation.uWindStrength.value = isRain ? 1.85 : 1.0;
    }

    if (this.cloudMat) {
      this.cloudMat.uniforms.uCoverage.value = isOvercast ? 0.34 : 0.5;
      this.cloudMat.uniforms.uOpacity.value = isOvercast ? 0.72 : (TIME_OF_DAY_PRESETS[this.timeOfDay]?.cloudOpacity ?? 0.45);
    }
    if (this.scene.fog) {
      const base = TIME_OF_DAY_PRESETS[this.timeOfDay] || TIME_OF_DAY_PRESETS.noon;
      this.scene.fog.near = isFog ? 40 : isRain ? 130 : base.fogNear;
      this.scene.fog.far = isFog ? 340 : isRain ? 680 : base.fogFar;
    }
  }

  setRoadTheme(theme = 'asphalt') {
    const map = { asphalt: 0, neon: 1, orange: 2, dirt: 3 };
    if (this.constructMats?.asphalt?.userData?.uRoadTheme) {
      this.constructMats.asphalt.userData.uRoadTheme.value = map[theme] ?? 0;
    }
  }

  setQuality(presetKey = 'high') {
    this.qualityKey = presetKey;
    this.gfx?.setTier(presetKey);
    if (this.finishPass) {
      this.finishPass.enabled = presetKey !== 'low';
    }
  }

  triggerShake(amount = 0.35) {
    this.camShake = Math.min(0.6, Math.max(this.camShake, amount));
  }

  setUnderglow(enabled) {
    this.underglowEnabled = Boolean(enabled);
  }

  triggerImpactVfx(x, y, z, color = '#fbbf24', count = 10) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.0;
      this._emitSpark(
        x + (Math.random() - 0.5) * 0.8,
        y + 0.15,
        z + (Math.random() - 0.5) * 0.8,
        Math.cos(a) * spd,
        1.5 + Math.random() * 3.5,
        Math.sin(a) * spd,
        color
      );
    }
  }

  triggerFireworks(x = 126, y = 44, z = -108) {
    const palette = ['#f43f5e', '#38bdf8', '#fbbf24', '#a855f7', '#34d399'];
    for (let i = 0; i < 28; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spd = 6 + Math.random() * 10;
      this._emitSpark(
        x,
        y,
        z,
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd + 3,
        Math.sin(phi) * Math.sin(theta) * spd,
        palette[i % palette.length]
      );
    }
  }

  checkWorldStars(x, y, z) {
    return this.worldLandmarks?.checkStars(x, y, z) || null;
  }

  orbitPhotoCamera(dYaw = 0, dPitch = 0) {
    this.photoCam.yaw += dYaw;
    this.photoCam.pitch = Math.max(-0.05, Math.min(1.4, this.photoCam.pitch + dPitch));
  }

  zoomPhotoCamera(delta = 0) {
    this.photoCam.dist = Math.max(3.5, Math.min(45, this.photoCam.dist * (1 + delta)));
  }

  captureScreenshot() {
    this.composer.render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  getStats() {
    if (this.gfx) return this.gfx.getMetrics();
    const info = this.renderer?.info?.render;
    return {
      fps: 60,
      frameMs: 16.7,
      drawCalls: info?.calls || 0,
      triangles: info?.triangles || 0,
      geometries: 0,
      textures: 0,
      renderScale: 1,
      tier: this.qualityKey,
    };
  }

  _setupDistantSkyline() {
    this.distantSkyline = buildProceduralCitySkyline({
      glassMat: this.constructMats.glassBuilding,
      concreteMat: this.constructMats.concrete,
      steelMat: this.constructMats.steel,
    });
    this.scene.add(this.distantSkyline);
  }

  _setupPanelBProps() {
    // Infield sculpted dirt/earth mounds & paddock support trailers from Panel B
    this.panelBGroup = new THREE.Group();
    const dirtMat = new THREE.MeshStandardMaterial({
      map: this.pbrSets.wood.map,
      color: '#9c7a54',
      roughness: 0.96,
      metalness: 0.02,
    });
    for (const [mx, mz, sx, sz] of [[-26, -54, 14, 22], [-42, -74, 12, 16]]) {
      const mound = new THREE.Mesh(new THREE.CylinderGeometry(sx * 0.65, sx, 1.35, 16), dirtMat);
      mound.scale.set(1, 1, sz / sx);
      mound.position.set(mx, 0.62, mz);
      mound.receiveShadow = true;
      this.panelBGroup.add(mound);
    }

    // Paddock support trucks/trailers lined up behind the right-side grandstand pier (instanced = 2 draw calls)
    const trailerGeo = new THREE.BoxGeometry(2.6, 2.4, 6.8);
    const cabGeo = new THREE.BoxGeometry(2.4, 2.0, 2.2);
    const trailerMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.55, metalness: 0.15 });
    const cabMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.4 });
    const trailerInst = new THREE.InstancedMesh(trailerGeo, trailerMat, 6);
    const cabInst = new THREE.InstancedMesh(cabGeo, cabMat, 6);
    trailerInst.castShadow = true;
    cabInst.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 6; i++) {
      const tx = 44 + i * 8.5;
      dummy.position.set(tx, 1.35, 86);
      dummy.updateMatrix();
      trailerInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tx, 1.15, 81.6);
      dummy.updateMatrix();
      cabInst.setMatrixAt(i, dummy.matrix);
    }
    trailerInst.computeBoundingSphere();
    cabInst.computeBoundingSphere();
    this.panelBGroup.add(trailerInst, cabInst);

    // Instanced red/white pit-lane tire stacks (1 draw call)
    const tireGeo = new THREE.TorusGeometry(0.42, 0.2, 6, 12);
    tireGeo.rotateX(Math.PI * 0.5);
    const tireMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0.05 });
    const tireInst = new THREE.InstancedMesh(tireGeo, tireMat, 24);
    const tCol = new THREE.Color();
    for (let i = 0; i < 24; i++) {
      const stack = Math.floor(i / 3);
      const layer = i % 3;
      dummy.position.set(10.5, 0.22 + layer * 0.36, 12 + stack * 3.2);
      dummy.updateMatrix();
      tireInst.setMatrixAt(i, dummy.matrix);
      tireInst.setColorAt(i, tCol.set(stack % 2 === 0 ? '#ef4444' : '#f8fafc'));
    }
    tireInst.computeBoundingSphere();
    this.panelBGroup.add(tireInst);
    this.scene.add(this.panelBGroup);
  }

  _setupHarborBoats() {
    this.harborBoats = [];
    const hullGeo = new THREE.BoxGeometry(3.2, 1.1, 8.5);
    const cabinGeo = new THREE.BoxGeometry(2.2, 1.3, 3.2);
    const hullMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.7 });
    const cabMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
    for (let i = 0; i < 6; i++) {
      const grp = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo, hullMat);
      hull.position.y = 0.45;
      grp.add(hull);
      const cab = new THREE.Mesh(cabinGeo, cabMat);
      cab.position.set(0, 1.5, -0.8);
      grp.add(cab);
      const bx = i < 3 ? -80 + i * 55 : 65 + (i - 3) * 38;
      const bz = i < 3 ? -138 - i * 18 : -50 + (i - 3) * 45;
      grp.position.set(bx, 0.05, bz);
      grp.rotation.y = i < 3 ? Math.PI * 0.45 : 0.15;
      this.scene.add(grp);
      this.harborBoats.push({ mesh: grp, baseX: bx, baseZ: bz, phase: i * 1.1, speed: 2.2 + (i % 3) * 0.8 });
    }
  }

  _setupTrafficPool() {
    this.trafficCars = [];
    const colors = ['#e11d48', '#f59e0b', '#10b981', '#6366f1'];
    const bodyGeo = new THREE.BoxGeometry(1.75, 0.72, 3.6);
    const cabinGeo = new THREE.BoxGeometry(1.45, 0.52, 1.8);
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#0f172a', roughness: 0.08, clearcoat: 1.0 });
    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, new THREE.MeshPhysicalMaterial({
        color: colors[i],
        metalness: 0.7,
        roughness: 0.2,
        clearcoat: 1.0,
      }));
      body.position.y = 0.55;
      body.castShadow = true;
      grp.add(body);
      const cab = new THREE.Mesh(cabinGeo, glassMat);
      cab.position.set(0, 1.08, -0.15);
      grp.add(cab);
      grp.visible = false;
      this.scene.add(grp);
      this.trafficCars.push({ mesh: grp, progress: i * 0.25, dir: i % 2 === 0 ? 1 : -1 });
    }
  }

  _updateTraffic(constructs, dt) {
    if (!this.trafficCars?.length) return;
    const roads = constructs.filter((c) => c.type === 'road' && Array.isArray(c.points) && c.points.length >= 2);
    if (!roads.length) {
      this.trafficCars.forEach((t) => { t.mesh.visible = false; });
      return;
    }
    this.trafficCars.forEach((tc, idx) => {
      const road = roads[idx % roads.length];
      const pts = road.points;
      tc.progress += tc.dir * dt * (9 / Math.max(12, pts.length * 4));
      if (tc.progress > 1) { tc.progress = 1; tc.dir = -1; }
      if (tc.progress < 0) { tc.progress = 0; tc.dir = 1; }
      const f = tc.progress * (pts.length - 1);
      const i0 = Math.min(pts.length - 2, Math.floor(f));
      const t = f - i0;
      const a = pts[i0];
      const b = pts[i0 + 1];
      const x = a.x + (b.x - a.x) * t;
      const y = (a.y || 0.16) + ((b.y || 0.16) - (a.y || 0.16)) * t;
      const z = a.z + (b.z - a.z) * t;
      const yaw = Math.atan2(-(b.x - a.x) * tc.dir, -(b.z - a.z) * tc.dir);
      tc.mesh.visible = true;
      tc.mesh.position.set(x, y, z);
      tc.mesh.rotation.y = yaw;
    });
  }

  _setupSkidPool() {
    const geo = new THREE.PlaneGeometry(0.32, 1.05);
    geo.rotateX(-Math.PI * 0.5);
    const mat = new THREE.MeshBasicMaterial({
      color: '#090d16',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.skidMesh = new THREE.InstancedMesh(geo, mat, SKID_CAP);
    this.skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skidMesh.frustumCulled = false;
    this.skidCursor = 0;
    for (let i = 0; i < SKID_CAP; i++) {
      this.dummy.position.set(0, -99, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.scene.add(this.skidMesh);
  }

  _emitSkid(x, y, z, yaw) {
    this.dummy.position.set(x, y + 0.04, z);
    this.dummy.rotation.set(0, yaw, 0);
    this.dummy.scale.setScalar(1);
    this.dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, this.dummy.matrix);
    this.skidCursor = (this.skidCursor + 1) % SKID_CAP;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  _setupSparkPool() {
    const geo = new THREE.SphereGeometry(0.14, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.42, depthWrite: false });
    this.sparkMesh = new THREE.InstancedMesh(geo, mat, SPARK_CAP);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;

    for (let i = 0; i < SPARK_CAP; i++) {
      this.sparkData.push({ life: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, color: '#94a3b8' });
      this.dummy.position.set(0, -99, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.tmpColor.set('#94a3b8'));
    }
    this.scene.add(this.sparkMesh);
  }

  _emitSpark(x, y, z, vx, vy, vz, color) {
    // Cull particles too close to the camera so nothing flashes in the player's face
    if (this._tmpCamPos.set(x, y, z).distanceTo(this.camera.position) < 2.6) return;
    const sp = this.sparkData[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % SPARK_CAP;
    sp.life = 1.0;
    sp.x = x;
    sp.y = y;
    sp.z = z;
    sp.vx = vx;
    sp.vy = vy;
    sp.vz = vz;
    sp.color = color;
  }

  zoomBuildCamera(deltaFactor) {
    this.buildDist = Math.max(
      CAMERA_CONFIG.buildMinDist,
      Math.min(CAMERA_CONFIG.buildMaxDist, this.buildDist * (1 + deltaFactor))
    );
  }

  // Camera-relative panning so dragging always moves along screen right/up regardless of yaw
  panBuildCamera(screenRightDelta, screenForwardDelta) {
    const cos = Math.cos(this.buildCamYaw);
    const sin = Math.sin(this.buildCamYaw);
    const scale = Math.max(0.35, this.buildDist * 0.018);
    this.buildTargetX += (cos * screenRightDelta + sin * screenForwardDelta) * scale;
    this.buildTargetZ += (-sin * screenRightDelta + cos * screenForwardDelta) * scale;
  }

  flyBuildCamera(fwd, right, up, dt, mult = 1) {
    const spd = CAMERA_CONFIG.buildFlySpeed * mult * dt * Math.max(0.6, Math.min(3.5, this.buildDist / 50));
    const sin = Math.sin(this.buildCamYaw);
    const cos = Math.cos(this.buildCamYaw);
    this.buildTargetX += (-sin * fwd + cos * right) * spd;
    this.buildTargetZ += (-cos * fwd - sin * right) * spd;
    this.buildTargetY = Math.max(0, Math.min(240, this.buildTargetY + up * spd));
  }

  resetBuildCamera(x = 0, z = 0) {
    this.buildTargetX = x;
    this.buildTargetY = 0;
    this.buildTargetZ = z;
    this.buildDist = 52;
    this.buildCamYaw = 0;
    this.buildCamPitch = 0.78;
  }

  frameCity(constructs = []) {
    if (!constructs.length) {
      this.resetBuildCamera(0, 0);
      return;
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const c of constructs) {
      if (typeof c.x === 'number' && typeof c.z === 'number') {
        minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
        minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z);
      } else if (Array.isArray(c.points)) {
        for (const pt of c.points) {
          minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
          minZ = Math.min(minZ, pt.z); maxZ = Math.max(maxZ, pt.z);
        }
      }
    }
    if (!Number.isFinite(minX)) return;
    this.buildTargetX = (minX + maxX) * 0.5;
    this.buildTargetZ = (minZ + maxZ) * 0.5;
    this.buildTargetY = 0;
    const span = Math.max(40, Math.hypot(maxX - minX, maxZ - minZ));
    this.buildDist = Math.min(CAMERA_CONFIG.buildMaxDist, span * 0.95);
  }

  orbitBuildCamera(dYaw = 0, dPitch = 0) {
    this.buildCamYaw += dYaw;
    this.buildCamPitch = Math.max(
      CAMERA_CONFIG.buildMinPitch,
      Math.min(CAMERA_CONFIG.buildMaxPitch, this.buildCamPitch + dPitch)
    );
  }

  setBuildAnglePreset(preset) {
    if (preset === 'top') {
      this.buildCamPitch = 1.46;
    } else if (preset === 'street') {
      this.buildCamPitch = 0.24;
      this.buildDist = Math.min(this.buildDist, 32);
    } else {
      this.buildCamPitch = 0.78;
    }
  }

  cycleDriveCam() {
    const modes = ['chase', 'far', 'hood'];
    const idx = modes.indexOf(this.driveCamMode);
    this.driveCamMode = modes[(idx + 1) % modes.length];
    return this.driveCamMode;
  }

  screenToFloorPoint(clientX, clientY, elevationY = 0) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    // First check if cursor hits an existing 3D construct so stacking works from any camera angle
    const hits = this.raycaster.intersectObjects(this.constructGroup.children, true);
    if (hits.length > 0 && hits[0].point) {
      return { x: hits[0].point.x, z: hits[0].point.z, hitY: hits[0].point.y };
    }
    this.pickPlane.constant = -elevationY;
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.pickPlane, hit)) {
      return { x: hit.x, z: hit.z, hitY: elevationY };
    }
    return null;
  }

  setPreviewStroke(points = []) {
    if (this.previewLine) {
      this.scene.remove(this.previewLine);
      this.previewLine.geometry.dispose();
      this.previewLine.material.dispose();
      this.previewLine = null;
    }
    if (points.length < 2) return;
    const vecs = points.map((pt) => new THREE.Vector3(pt.x, (pt.y || 0.25) + 0.25, pt.z));
    const geo = new THREE.BufferGeometry().setFromPoints(vecs);
    const mat = new THREE.LineBasicMaterial({ color: '#38bdf8' });
    this.previewLine = new THREE.Line(geo, mat);
    this.scene.add(this.previewLine);
  }

  setGhostPreview(piece, isValid = true) {
    if (this.ghostMesh) {
      this.scene.remove(this.ghostMesh);
      disposeObject3D(this.ghostMesh);
      this.ghostMesh = null;
    }
    if (this.ghostGuide) {
      this.scene.remove(this.ghostGuide);
      disposeObject3D(this.ghostGuide);
      this.ghostGuide = null;
    }
    if (!piece) return;
    this.ghostMat.color.set(isValid ? '#22c55e' : '#ef4444');
    const ghostMats = {
      asphalt: this.ghostMat,
      steel: this.ghostMat,
      concrete: this.ghostMat,
      foliage: this.ghostMat,
      crate: this.ghostMat,
      amber: this.ghostMat,
      cyanStrip: this.ghostMat,
      glassBuilding: this.ghostMat,
      bark: this.ghostMat,
      grass: this.ghostMat,
      water: this.ghostMat,
      warmLamp: this.ghostMat,
    };
    this.ghostMesh = buildConstructMesh(piece, ghostMats);
    this.scene.add(this.ghostMesh);

    // Ground drop-line + ring guide so elevated placement is always clear
    const py = piece.y || 0;
    if (py > 0.15 && typeof piece.x === 'number' && typeof piece.z === 'number') {
      const guideGrp = new THREE.Group();
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(piece.x, 0.05, piece.z),
        new THREE.Vector3(piece.x, py, piece.z),
      ]);
      guideGrp.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: isValid ? '#22c55e' : '#ef4444' })));
      const ringGeo = new THREE.RingGeometry(1.1, 1.35, 24);
      ringGeo.rotateX(-Math.PI * 0.5);
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: isValid ? '#22c55e' : '#ef4444', side: THREE.DoubleSide }));
      ring.position.set(piece.x, 0.06, piece.z);
      guideGrp.add(ring);
      this.ghostGuide = guideGrp;
      this.scene.add(this.ghostGuide);
    }
  }

  _syncConstructs(constructs = []) {
    const activeIds = new Set(constructs.map((c) => c.id));
    for (const [id, mesh] of this.renderedIds.entries()) {
      if (!activeIds.has(id)) {
        this.constructGroup.remove(mesh);
        disposeObject3D(mesh);
        this.renderedIds.delete(id);
      }
    }
    for (const c of constructs) {
      let mesh = this.renderedIds.get(c.id);
      if (!mesh) {
        mesh = buildConstructMesh(c, this.constructMats, this.gltfModels);
        mesh.userData.type = c.type;
        this.constructGroup.add(mesh);
        this.renderedIds.set(c.id, mesh);
      }
      if (c.type === 'crate' && c.hit) {
        mesh.position.set(c.x, c.y || 0, c.z);
        mesh.rotation.x += 0.14;
        mesh.rotation.z += 0.1;
      }
      if (c.type === 'sweeper' && mesh.userData.spinnerArm) {
        mesh.userData.spinnerArm.rotation.y += 0.045;
      }
    }
  }

  _buildDriverAvatar(accent = '#38bdf8') {
    const grp = new THREE.Group();
    const suitMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.45, metalness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.75 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.2, metalness: 0.3 });
    const visorMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.08, metalness: 0.9 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.68, 0.3), suitMat);
    torso.position.y = 1.08;
    torso.castShadow = true;
    grp.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), helmetMat);
    head.position.y = 1.64;
    head.castShadow = true;
    grp.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.18), visorMat);
    visor.position.set(0, 1.65, -0.15);
    grp.add(visor);

    const legGeo = new THREE.BoxGeometry(0.18, 0.68, 0.2);
    legGeo.translate(0, -0.34, 0);
    const leftLeg = new THREE.Mesh(legGeo, darkMat);
    leftLeg.position.set(-0.14, 0.74, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, darkMat);
    rightLeg.position.set(0.14, 0.74, 0);
    rightLeg.castShadow = true;

    const armGeo = new THREE.BoxGeometry(0.15, 0.56, 0.16);
    armGeo.translate(0, -0.26, 0);
    const leftArm = new THREE.Mesh(armGeo, suitMat);
    leftArm.position.set(-0.36, 1.36, 0);
    const rightArm = new THREE.Mesh(armGeo, suitMat);
    rightArm.position.set(0.36, 1.36, 0);

    grp.add(leftLeg, rightLeg, leftArm, rightArm);
    grp.userData = { leftLeg, rightLeg, leftArm, rightArm };
    return grp;
  }

  renderState(state, { buildMode = false, photoMode = false, walkMode = false, walker = null, opponent = null, dt = 1 / 60, debugBuffers = null } = {}) {
    const safeDt = Math.min(0.1, Math.max(0.001, dt));
    const p = state.player;
    if (!this.carMesh) {
      this.carMesh = buildDrawnCarMesh(p.carProfile, p.paintId, { turret: false });
      this.gfx?.setupObject(this.carMesh);
      this.carMesh.add(this.headLight);
      this.carMesh.add(this.headLightTarget);
      // Night headlight ground projection cone (1 lightweight additive mesh)
      const coneGeo = new THREE.PlaneGeometry(5.2, 16);
      coneGeo.rotateX(-Math.PI * 0.5);
      const coneCanvas = document.createElement('canvas');
      coneCanvas.width = 64;
      coneCanvas.height = 128;
      const cctx = coneCanvas.getContext('2d');
      const grad = cctx.createLinearGradient(0, 128, 0, 0);
      grad.addColorStop(0, 'rgba(224, 242, 254, 0.42)');
      grad.addColorStop(0.55, 'rgba(224, 242, 254, 0.14)');
      grad.addColorStop(1, 'rgba(224, 242, 254, 0.0)');
      cctx.fillStyle = grad;
      cctx.beginPath();
      cctx.moveTo(22, 128);
      cctx.lineTo(42, 128);
      cctx.lineTo(64, 0);
      cctx.lineTo(0, 0);
      cctx.closePath();
      cctx.fill();
      const coneTex = new THREE.CanvasTexture(coneCanvas);
      const coneMat = new THREE.MeshBasicMaterial({
        map: coneTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.headlightCone = new THREE.Mesh(coneGeo, coneMat);
      this.headlightCone.position.set(0, 0.08, -9.8);
      this.headlightCone.visible = this.timeOfDay === 'night';
      this.carMesh.add(this.headlightCone);
      this.scene.add(this.carMesh);
      const paint = CAR_PAINTS.find((cp) => cp.id === p.paintId) || CAR_PAINTS[0];
      this.underLight.color.set(paint.accent);
    }
    if (this.headlightCone) {
      this.headlightCone.visible = this.timeOfDay === 'night';
    }

    if (!buildMode && state.race) {
      const gp = sampleGhostPose(state.race, state.time);
      if (gp) {
        if (!this.ghostCarMesh) {
          this.ghostCarMesh = buildDrawnCarMesh(p.carProfile, 'cobalt', { turret: false });
          this.ghostCarMesh.traverse((ch) => {
            if (ch.isMesh) {
              ch.castShadow = false;
              ch.material = new THREE.MeshBasicMaterial({
                color: '#38bdf8',
                transparent: true,
                opacity: 0.32,
                depthWrite: false,
              });
            }
          });
          this.scene.add(this.ghostCarMesh);
        }
        this.ghostCarMesh.visible = true;
        this.ghostCarMesh.position.set(gp.x, gp.y, gp.z);
        this.ghostCarMesh.rotation.set(0, gp.yaw, 0);
      } else if (this.ghostCarMesh) {
        this.ghostCarMesh.visible = false;
      }
    } else if (this.ghostCarMesh) {
      this.ghostCarMesh.visible = false;
    }

    if (opponent) {
      const oppProf = opponent.carProfile && opponent.carProfile.valid ? opponent.carProfile : p.carProfile;
      const sig = `${opponent.paintId || 'crimson'}_${oppProf?.stats?.massKg || 0}_${oppProf?.profile2D?.length || 0}`;
      if (!this.oppCarMesh || this.oppSignature !== sig) {
        if (this.oppCarMesh) {
          this.scene.remove(this.oppCarMesh);
          disposeObject3D(this.oppCarMesh);
        }
        this.oppCarMesh = buildDrawnCarMesh(oppProf, opponent.paintId || 'crimson', { turret: false });
        this.gfx?.setupObject(this.oppCarMesh);
        this.oppSignature = sig;
        this.scene.add(this.oppCarMesh);
      }
      this.oppCarMesh.visible = true;
      const oppAlpha = 1 - Math.exp(-16 * safeDt);
      const dtSincePacket = opponent.lastPacketAt
        ? Math.min(0.25, Math.max(0, (performance.now() - opponent.lastPacketAt) / 1000))
        : 0;
      const predX = (opponent.x || 0) + (opponent.vx || 0) * dtSincePacket;
      const predZ = (opponent.z || 0) + (opponent.vz || 0) * dtSincePacket;
      this._tmpOppPos.set(predX, opponent.y || 0, predZ);
      this.oppCarMesh.position.lerp(this._tmpOppPos, oppAlpha);

      const targetYaw = opponent.yaw || 0;
      let yawDiff = (targetYaw - this.oppCarMesh.rotation.y) % (Math.PI * 2);
      if (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.oppCarMesh.rotation.y += yawDiff * oppAlpha;
      for (const w of this.oppCarMesh.userData.wheels || []) w.rotation.x -= (opponent.speed || 0) * 1.9 * safeDt;
      for (const f of this.oppCarMesh.userData.flames || []) {
        f.visible = Boolean(opponent.boosting);
        if (f.visible) f.scale.set(1, 0.85 + Math.sin(state.time * 40) * 0.25, 1);
      }
    } else if (this.oppCarMesh) {
      this.oppCarMesh.visible = false;
    }

    const focusX = buildMode ? this.buildTargetX : p.x;
    const focusZ = buildMode ? this.buildTargetZ : p.z;

    this._syncConstructs(state.constructs || []);
    this._updateTraffic(state.constructs || [], safeDt);
    if (this.harborBoats) {
      for (const b of this.harborBoats) {
        const t = state.time * 0.25 + b.phase;
        b.mesh.position.y = 0.05 + Math.sin(t * 2.2) * 0.12;
        b.mesh.position.x = b.baseX + Math.sin(t * 0.35) * 18;
      }
    }

    // Pulse boost pad & arch cyan emissive strips
    if (this.constructMats?.cyanStrip) {
      this.constructMats.cyanStrip.emissiveIntensity = 1.2 + Math.sin(state.time * 5.5) * 0.45;
    }

    if (this.vegetation) {
      this.vegetation.grassMesh.visible = this.qualityKey !== 'low';
      this.vegetation.uWindTime.value = state.time;
      this.vegetation.uWindStrength.value = this.weather === 'rain' ? 1.85 : 1.0;
    }

    if (this.cloudMat) {
      this.cloudPlane.visible = this.qualityKey !== 'low';
      this.cloudMat.uniforms.uTime.value = state.time;
      this.cloudPlane.position.set(focusX, 220, focusZ);
    }
    if (this.dayNightSpeed > 0) {
      this.cyclePhase = (this.cyclePhase + safeDt * 0.012 * this.dayNightSpeed) % 1;
      const order = ['sunrise', 'noon', 'golden', 'sunset', 'night'];
      const scaled = this.cyclePhase * order.length;
      const i0 = Math.floor(scaled) % order.length;
      const i1 = (i0 + 1) % order.length;
      const frac = scaled - Math.floor(scaled);
      const a = TIME_OF_DAY_PRESETS[order[i0]];
      const b = TIME_OF_DAY_PRESETS[order[i1]];
      if (a && b) {
        const elev = a.elevation + (b.elevation - a.elevation) * frac;
        const azim = a.azimuth + (b.azimuth - a.azimuth) * frac;
        const phi = THREE.MathUtils.degToRad(90 - elev);
        const theta = THREE.MathUtils.degToRad(azim);
        this.sunVec.setFromSphericalCoords(1, phi, theta);
        if (this.sky) {
          this.sky.visible = true;
          this.sky.material.uniforms.sunPosition.value.copy(this.sunVec);
        }
        this.tmpColor.set(a.fogColor).lerp(new THREE.Color(b.fogColor), frac);
        this.scene.background = this.tmpColor.clone();
        this.scene.fog.color.copy(this.tmpColor);
        this.renderer.toneMappingExposure = a.exposure + (b.exposure - a.exposure) * frac;
        this.hemiLight.intensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * frac;
        this.constructMats.glassBuilding.emissiveIntensity = a.windowEmissive + (b.windowEmissive - a.windowEmissive) * frac;
        this.constructMats.warmLamp.emissiveIntensity = a.lampEmissive + (b.lampEmissive - a.lampEmissive) * frac;
        this.headLight.intensity = a.headlightIntensity + (b.headlightIntensity - a.headlightIntensity) * frac;
        if (this.gfx) {
          this.gfx.setSunState({
            direction: this.sunVec.clone().negate().normalize(),
            intensity: a.sunIntensity + (b.sunIntensity - a.sunIntensity) * frac,
          });
        }
        const isNightNow = elev < 0;
        if (this.constructMats.lampPool) {
          this.constructMats.lampPool.opacity = isNightNow ? 0.85 : elev < 10 ? 0.4 : 0;
        }
        this.distantSkyline?.userData?.setNightGlow?.(isNightNow ? 1.15 : elev < 10 ? 0.55 : 0.15);
        if (this.nightStars) this.nightStars.visible = isNightNow;
        if (this.moonMesh) this.moonMesh.visible = isNightNow;
      }
    }

    // Night storm lightning flash
    if (this.weather === 'rain' && (this.timeOfDay === 'night' || (this.dayNightSpeed > 0 && this.sunVec.y < 0))) {
      if (Math.random() < 0.004) {
        this.lightningFlash = 1.0;
        sounds.playThunder();
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - safeDt * 5.0);
        this.hemiLight.intensity = 0.65 + this.lightningFlash * 2.4;
      }
    }

    if (this.waterNormalTex && this.harborWater?.material) {
      const isLow = this.qualityKey === 'low';
      this.harborWater.material.userData.uQuality.value = isLow ? 0 : 1;
      if (!isLow) {
        this.harborWater.material.userData.uTime.value = state.time;
        this.waterNormalTex.offset.set(state.time * 0.035, state.time * -0.022);
      }
    }
    this.worldLandmarks?.update(state.time, this.timeOfDay === 'night', this.qualityKey === 'low');

    // Car water splash particles when driving through harbor water
    if (!photoMode && (p.z < -121 || p.x > 137) && p.y < 0.6 && p.speed > 4 && Math.random() < 0.65) {
      this._emitSpark(
        p.x + (Math.random() - 0.5) * 1.4,
        0.15,
        p.z + (Math.random() - 0.5) * 1.4,
        (Math.random() - 0.5) * 3,
        1.8 + Math.random() * 1.6,
        (Math.random() - 0.5) * 3,
        '#e0f2fe'
      );
    }

    // Off-road tan dust kick-up when driving fast on hills/beach
    if (!photoMode && this.qualityKey !== 'low' && p.grounded && p.speed > 10 && p.y > 0.3 && Math.random() < 0.35) {
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      this._emitSpark(
        p.x - fwdX * 1.6 + (Math.random() - 0.5) * 1.2,
        p.y + 0.15,
        p.z - fwdZ * 1.6 + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 1.2,
        0.7 + Math.random() * 0.7,
        (Math.random() - 0.5) * 1.2,
        '#d6b88d'
      );
    }

    // Road-level rain splashes only (never in front of the camera)
    if (this.weather === 'rain' && Math.random() < 0.7) {
      const rx = focusX + (Math.random() - 0.5) * 34;
      const rz = focusZ + (Math.random() - 0.5) * 34;
      this._emitSpark(rx, 0.08, rz, 0, 1.4, 0, '#bae6fd');
    }

    this.carMesh.position.set(p.x, p.y, p.z);
    const yawRate = Math.max(-0.12, Math.min(0.12, p.yaw - this.prevYaw));
    this.prevYaw = p.yaw;
    if (p.quat) {
      this.carMesh.quaternion.set(p.quat.x, p.quat.y, p.quat.z, p.quat.w);
    } else {
      this.carMesh.rotation.order = 'YXZ';
      this.carMesh.rotation.set((p.pitch || 0) + (p.suspPitch || 0), p.yaw, yawRate * 1.45);
    }

    for (const w of this.carMesh.userData.wheels || []) w.rotation.x -= p.speed * 1.9 * safeDt;
    const wheelTurnAlpha = 1 - Math.exp(-16 * safeDt);
    for (const piv of this.carMesh.userData.frontWheelPivots || []) {
      piv.rotation.y += (Math.max(-0.45, Math.min(0.45, yawRate * 6.5)) - piv.rotation.y) * wheelTurnAlpha;
    }
    for (const f of this.carMesh.userData.flames || []) {
      f.visible = Boolean(p.boosting);
      if (f.visible) f.scale.set(1, 0.85 + Math.sin(state.time * 40) * 0.25, 1);
    }

    // Dynamic brake light flare
    if (this.carMesh.userData.taillightMat) {
      const braking = p.speed > 1.5 && (p.suspPitch || 0) > 0.012;
      this.carMesh.userData.taillightMat.color.set('#f43f5e').multiplyScalar(braking ? 3.8 : 1.6);
    }

    // Tire skidmarks + subtle drift smoke when cornering hard or braking at speed
    if (!photoMode && p.grounded && p.speed > 10 && (Math.abs(yawRate) > 0.032 || (p.suspPitch || 0) > 0.025)) {
      const rx = Math.cos(p.yaw);
      const rz = -Math.sin(p.yaw);
      const bx = -Math.sin(p.yaw) * -1.1;
      const bz = -Math.cos(p.yaw) * -1.1;
      this._emitSkid(p.x + bx - rx * 0.85, p.y, p.z + bz - rz * 0.85, p.yaw);
      this._emitSkid(p.x + bx + rx * 0.85, p.y, p.z + bz + rz * 0.85, p.yaw);
      if (this.qualityKey !== 'low' && Math.random() < 0.45) {
        const side = Math.random() < 0.5 ? -0.85 : 0.85;
        this._emitSpark(
          p.x + bx + rx * side,
          p.y + 0.18,
          p.z + bz + rz * side,
          (Math.random() - 0.5) * 0.8,
          0.9 + Math.random() * 0.7,
          (Math.random() - 0.5) * 0.8,
          '#e2e8f0'
        );
      }
    }

    this.underLight.position.set(p.x, p.y + 0.45, p.z);
    if (!this.underglowEnabled) {
      this.underLight.intensity = 0;
    } else {
      this.underLight.intensity = this.timeOfDay === 'night' ? (p.boosting ? 2.2 : 1.15) : (p.boosting ? 1.1 : 0.4);
    }

    // Tiny nitro-only exhaust sparks behind the car (no gray smoke)
    if (!photoMode && p.boosting && p.grounded && Math.random() < 0.35) {
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      this._emitSpark(
        p.x - fwdX * 2.1 + (Math.random() - 0.5) * 0.4,
        p.y + 0.25,
        p.z - fwdZ * 2.1 + (Math.random() - 0.5) * 0.4,
        -fwdX * 3.0,
        0.3 + Math.random() * 0.5,
        -fwdZ * 3.0,
        '#38bdf8'
      );
    }

    for (let i = 0; i < SPARK_CAP; i++) {
      const sp = this.sparkData[i];
      if (sp.life <= 0) {
        this.dummy.position.set(0, -99, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      sp.x += sp.vx * safeDt;
      sp.y += sp.vy * safeDt;
      sp.z += sp.vz * safeDt;
      sp.life -= 3.8 * safeDt;
      this.dummy.position.set(sp.x, sp.y, sp.z);
      this.dummy.scale.setScalar(Math.max(0.01, sp.life * 0.45));
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.tmpColor.set(sp.color));
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;

    this.buildGrid.visible = buildMode;
    if (buildMode && !photoMode) {
      this.buildGrid.position.set(Math.round(focusX / 4) * 4, 0.04, Math.round(focusZ / 4) * 4);
    }

    if (walkMode && walker) {
      if (!this.driverMesh) {
        const paint = CAR_PAINTS.find((cp) => cp.id === p.paintId) || CAR_PAINTS[0];
        this.driverMesh = this._buildDriverAvatar(paint.accent);
        this.gfx?.setupObject(this.driverMesh);
        this.scene.add(this.driverMesh);
      }
      this.driverMesh.visible = true;
      this.driverMesh.position.set(walker.x, walker.y, walker.z);
      this.driverMesh.rotation.set(0, walker.yaw, 0);
      const swing = walker.speed > 0.25 ? Math.sin(state.time * (walker.speed > 7 ? 14 : 9)) * Math.min(0.65, walker.speed * 0.08) : 0;
      const u = this.driverMesh.userData;
      if (u.leftLeg) {
        u.leftLeg.rotation.x = swing;
        u.rightLeg.rotation.x = -swing;
        u.leftArm.rotation.x = -swing * 0.85;
        u.rightArm.rotation.x = swing * 0.85;
      }
    } else if (this.driverMesh) {
      this.driverMesh.visible = false;
    }

    if (photoMode) {
      const px = p.x + Math.sin(this.photoCam.yaw) * Math.cos(this.photoCam.pitch) * this.photoCam.dist;
      const py = p.y + 1.0 + Math.sin(this.photoCam.pitch) * this.photoCam.dist;
      const pz = p.z + Math.cos(this.photoCam.yaw) * Math.cos(this.photoCam.pitch) * this.photoCam.dist;
      this.camera.position.set(px, Math.max(0.5, py), pz);
      this.camera.lookAt(p.x, p.y + 0.9, p.z);
      if (Math.abs(this.camera.fov - this.photoCam.fov) > 0.2) {
        this.camera.fov = this.photoCam.fov;
        this.camera.updateProjectionMatrix();
      }
    } else if (buildMode) {
      const camY = this.buildTargetY + Math.sin(this.buildCamPitch) * this.buildDist;
      const horiz = Math.cos(this.buildCamPitch) * this.buildDist;
      const camX = this.buildTargetX + Math.sin(this.buildCamYaw) * horiz;
      const camZ = this.buildTargetZ + Math.cos(this.buildCamYaw) * horiz;
      const posAlpha = 1 - Math.exp(-CAMERA_CONFIG.buildPosDamping * safeDt);
      const lookAlpha = 1 - Math.exp(-CAMERA_CONFIG.buildLookDamping * safeDt);
      this._tmpTargetPos.set(camX, Math.max(1.2, camY), camZ);
      this._tmpTargetLook.set(this.buildTargetX, this.buildTargetY, this.buildTargetZ);
      this.camPos.lerp(this._tmpTargetPos, posAlpha);
      this.camLook.lerp(this._tmpTargetLook, lookAlpha);
      if (Math.abs(this.camera.fov - 56) > 0.2) {
        this.camera.fov += (56 - this.camera.fov) * (1 - Math.exp(-CAMERA_CONFIG.driveFovDamping * safeDt));
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    } else if (walkMode && walker) {
      const fwdX = -Math.sin(walker.yaw);
      const fwdZ = -Math.cos(walker.yaw);
      const posAlpha = 1 - Math.exp(-10 * safeDt);
      const lookAlpha = 1 - Math.exp(-14 * safeDt);
      this._tmpTargetPos.set(walker.x - fwdX * 5.2, walker.y + 2.55, walker.z - fwdZ * 5.2);
      this._tmpTargetLook.set(walker.x + fwdX * 3.5, walker.y + 1.45, walker.z + fwdZ * 3.5);
      this.camPos.lerp(this._tmpTargetPos, posAlpha);
      this.camLook.lerp(this._tmpTargetLook, lookAlpha);
      if (Math.abs(this.camera.fov - 60) > 0.2) {
        this.camera.fov += (60 - this.camera.fov) * (1 - Math.exp(-8 * safeDt));
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    } else {
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const speedRatio = Math.min(1, p.speed / 28);
      let dist = p.boosting ? 11.2 : 9.0;
      let height = p.boosting ? 4.3 : 3.85;
      let lookFwd = 4.8;
      if (this.driveCamMode === 'far') {
        dist = p.boosting ? 15.5 : 13.5;
        height = 5.8;
      } else if (this.driveCamMode === 'hood') {
        dist = -0.35;
        height = 1.55;
        lookFwd = 14;
      }

      const posAlpha = 1 - Math.exp(-CAMERA_CONFIG.drivePosDamping * safeDt);
      const lookAlpha = 1 - Math.exp(-CAMERA_CONFIG.driveLookDamping * safeDt);
      this._tmpTargetPos.set(p.x - fwdX * dist, p.y + height, p.z - fwdZ * dist);
      this._tmpTargetLook.set(p.x + fwdX * lookFwd, p.y + 0.9, p.z + fwdZ * lookFwd);
      this.camPos.lerp(this._tmpTargetPos, posAlpha);
      this.camLook.lerp(this._tmpTargetLook, lookAlpha);

      const targetFov = p.boosting ? 72 : 58 + speedRatio * 5;
      if (Math.abs(this.camera.fov - targetFov) > 0.2) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-CAMERA_CONFIG.driveFovDamping * safeDt));
        this.camera.updateProjectionMatrix();
      }

      this.camera.position.copy(this.camPos);
      if (this.camShake > 0.002) {
        this.camera.position.x += (Math.random() - 0.5) * this.camShake;
        this.camera.position.y += (Math.random() - 0.5) * this.camShake * 0.7;
        this.camShake *= Math.exp(-9 * safeDt);
      }
      this.camera.lookAt(this.camLook);
      this.camRoll += (yawRate * 0.9 - this.camRoll) * (1 - Math.exp(-CAMERA_CONFIG.driveRollDamping * safeDt));
      this.camera.rotation.z += this.camRoll;
    }

    if (this.finishPass) {
      this.finishPass.uniforms.uTime.value = state.time;
      this.finishPass.uniforms.uSpeedRatio.value = (buildMode || photoMode || walkMode) ? 0 : Math.min(1, p.speed / 36);
    }

    if (debugBuffers && debugBuffers.vertices?.length) {
      if (!this.debugLines) {
        this.debugLines = new THREE.LineSegments(
          new THREE.BufferGeometry(),
          new THREE.LineBasicMaterial({ vertexColors: true })
        );
        this.debugLines.frustumCulled = false;
        this.scene.add(this.debugLines);
      }
      this.debugLines.visible = true;
      this.debugLines.geometry.setAttribute('position', new THREE.BufferAttribute(debugBuffers.vertices, 3));
      this.debugLines.geometry.setAttribute('color', new THREE.BufferAttribute(debugBuffers.colors, 4));
    } else if (this.debugLines) {
      this.debugLines.visible = false;
    }

    this.gfx?.update(safeDt);
    this.composer.render();
  }

  resize() {
    if (!this.container) return;
    const w = Math.max(320, this.container.clientWidth || 800);
    const h = Math.max(280, this.container.clientHeight || 540);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.n8aoPass?.setSize(w, h);
    this.bloomPass.setSize(w, h);
    this.finishPass?.setSize?.(w, h);
    this.smaaPass?.setSize(w, h);
  }

  dispose() {
    this.floorTextures?.map?.dispose();
    this.floorTextures?.roughnessMap?.dispose();
    this.cityTex?.map?.dispose();
    this.cityTex?.emissiveMap?.dispose();
    this.cityTex?.roughnessMap?.dispose();
    this.asphaltTex?.map?.dispose();
    this.asphaltTex?.bumpMap?.dispose();
    this.concreteTex?.map?.dispose();
    this.checkerTex?.dispose();
    this.curbTex?.dispose();
    this.harborWaterRight?.geometry?.dispose();
    this.harborQuayRight?.geometry?.dispose();
    if (this.distantSkyline) disposeObject3D(this.distantSkyline);
    if (this.panelBGroup) disposeObject3D(this.panelBGroup);
    if (this.vegetation?.group) disposeObject3D(this.vegetation.group);
    this.worldLandmarks?.dispose();
    this.startSignTex?.dispose();
    this.checkpointSignTex?.dispose();
    this.cityPad?.geometry?.dispose();
    this.cityPad?.material?.dispose();
    this.harborWater?.geometry?.dispose();
    this.harborWater?.material?.dispose();
    this.waterNormalTex?.dispose();
    this.harborQuay?.geometry?.dispose();
    this.pmrem?.dispose();
    this.sky?.geometry?.dispose();
    this.sky?.material?.dispose();
    this.floorMesh?.geometry?.dispose();
    this.floorMesh?.material?.dispose();
    this.horizonRing?.geometry?.dispose();
    this.horizonRing?.material?.dispose();
    this.outerTerrain?.geometry?.dispose();
    this.outerTerrain?.material?.dispose();
    this.buildGrid?.geometry?.dispose();
    if (Array.isArray(this.buildGrid?.material)) this.buildGrid.material.forEach((m) => m.dispose());
    else this.buildGrid?.material?.dispose();
    for (const mesh of this.renderedIds.values()) disposeObject3D(mesh);
    this.renderedIds.clear();
    this.sparkMesh?.geometry?.dispose();
    this.sparkMesh?.material?.dispose();
    this.skidMesh?.geometry?.dispose();
    this.skidMesh?.material?.dispose();
    this.gfx?.dispose();
    this.cloudMat?.dispose();
    this.cloudPlane?.geometry?.dispose();
    this.nightStars?.geometry?.dispose();
    this.nightStars?.material?.dispose();
    this.moonMesh?.geometry?.dispose();
    this.moonMesh?.material?.dispose();
    if (this.carMesh) disposeObject3D(this.carMesh);
    if (this.driverMesh) disposeObject3D(this.driverMesh);
    if (this.oppCarMesh) disposeObject3D(this.oppCarMesh);
    if (this.ghostCarMesh) disposeObject3D(this.ghostCarMesh);
    this.debugLines?.geometry?.dispose();
    this.debugLines?.material?.dispose();
    this.n8aoPass?.dispose?.();
    this.bloomPass?.dispose?.();
    this.finishPass?.dispose?.();
    this.smaaPass?.dispose?.();
    this.ghostMat?.dispose();
    this.constructMats.lampPool?.map?.dispose?.();
    Object.values(this.constructMats).forEach((m) => m.dispose());
    this.hdrEnvRT?.dispose();
    this.hdrEquirect?.dispose();
    if (this.pbrSets) {
      Object.values(this.pbrSets).forEach((s) => {
        s.map?.dispose();
        s.normalMap?.dispose();
        s.roughnessMap?.dispose();
      });
    }
    this.envRT?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
  }
}
