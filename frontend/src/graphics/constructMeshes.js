import * as THREE from 'three';

export function disposeObject3D(obj) {
  if (!obj) return;
  const disposeMat = (m) => {
    if (!m || m.userData?.sharedMaterial) return;
    for (const key of Object.keys(m)) {
      const val = m[key];
      if (val && typeof val === 'object' && val.isTexture) {
        val.dispose();
      }
    }
    m.dispose();
  };
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material && !child.userData?.sharedMaterial) {
      if (Array.isArray(child.material)) child.material.forEach(disposeMat);
      else disposeMat(child.material);
    }
  });
}

export function loadPBRTextures(loader, prefix, repeatX = 1, repeatY = 1) {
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

export function createTerrainTextures() {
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

export function buildConstructMesh(c, mats, gltfModels = null) {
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
    // Base anchor pedestals + exterior steel support struts
    for (const sx of [-3.2, 3.2]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 3.6), mats.concrete);
      ped.position.set(sx, 0.35, 0);
      grp.add(ped);
      for (const ang of [Math.PI * 0.35, Math.PI * 0.65, Math.PI * 1.35, Math.PI * 1.65]) {
        const py = rad * (1 - Math.cos(ang));
        const pz = Math.sin(ang) * rad;
        const strutLen = Math.hypot(py, 0.4);
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, strutLen, 6), mats.steel);
        strut.position.set(sx, py * 0.5, pz);
        strut.castShadow = true;
        grp.add(strut);
      }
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
  } else if (c.type === 'garage') {
    const w = c.width || 16;
    const d = c.depth || 18;
    const h = c.height || 5.2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), mats.asphalt);
    base.position.y = 0.15;
    base.receiveShadow = true;
    grp.add(base);

    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d * 0.65), mats.concrete);
    roofDeck.position.set(0, h - 0.22, -d * 0.175);
    roofDeck.castShadow = true;
    roofDeck.receiveShadow = true;
    grp.add(roofDeck);

    // Side ramp leading up to the upper deck
    const rampLen = Math.hypot(d * 0.35, h);
    const rampAngle = Math.atan2(h, d * 0.35);
    const rampSlab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.35, rampLen), mats.concrete);
    rampSlab.position.set(-w * 0.25, h * 0.5, d * 0.325);
    rampSlab.rotation.x = rampAngle;
    rampSlab.castShadow = true;
    rampSlab.receiveShadow = true;
    grp.add(rampSlab);

    for (const px of [-w * 0.46, 0, w * 0.46]) {
      for (const pz of [-d * 0.46, 0.1 * d]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, h, 0.65), mats.steel);
        col.position.set(px, h * 0.5, pz);
        col.castShadow = true;
        grp.add(col);
      }
    }
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.25, 0.25), mats.cyanStrip);
    trim.position.set(0, h + 0.15, d * 0.15);
    grp.add(trim);
    // Upper deck perimeter safety parapet
    for (const [px, pz, pw, pd] of [
      [0, -d * 0.5 + 0.25, w, 0.35],
      [-w * 0.5 + 0.25, -d * 0.175, 0.35, d * 0.65],
      [w * 0.5 - 0.25, -d * 0.175, 0.35, d * 0.65],
    ]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.85, pd), mats.steel);
      wall.position.set(px, h + 0.42, pz);
      wall.castShadow = true;
      grp.add(wall);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'evstation') {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(10, 0.22, 12), mats.concrete);
    pad.position.y = 0.11;
    pad.receiveShadow = true;
    grp.add(pad);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.55, 8.4), mats.steel);
    roof.position.y = 4.6;
    roof.castShadow = true;
    grp.add(roof);
    const neonTrim = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.22, 8.6), mats.cyanStrip);
    neonTrim.position.y = 4.6;
    grp.add(neonTrim);
    for (const px of [-4.2, 4.2]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.5, 0.6), mats.steel);
      pillar.position.set(px, 2.25, 0);
      pillar.castShadow = true;
      const charger = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.8, 0.5), mats.cyanStrip);
      charger.position.set(px * 0.85, 0.9, 1.5);
      grp.add(pillar, charger);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'house') {
    const w = c.width || 9;
    const d = c.depth || 9;
    const yard = new THREE.Mesh(new THREE.BoxGeometry(w + 4, 0.2, d + 4), mats.grass);
    yard.position.y = 0.1;
    yard.receiveShadow = true;
    grp.add(yard);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, 4.4, d), mats.concrete);
    walls.position.y = 2.2;
    walls.castShadow = true;
    walls.receiveShadow = true;
    grp.add(walls);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.78, 3.2, 4), mats.amber);
    roof.position.y = 6.0;
    roof.rotation.y = Math.PI * 0.25;
    roof.castShadow = true;
    grp.add(roof);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 1.1), mats.steel);
    chimney.position.set(w * 0.22, 6.2, -d * 0.18);
    chimney.castShadow = true;
    grp.add(chimney);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.2), mats.bark);
    door.position.set(0, 1.2, d * 0.5 + 0.05);
    grp.add(door);
    for (const side of [-1, 1]) {
      const winF = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 0.16), mats.warmLamp);
      winF.position.set(side * w * 0.28, 2.7, d * 0.5 + 0.04);
      const winB = winF.clone();
      winB.position.z = -d * 0.5 - 0.04;
      grp.add(winF, winB);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'billboard') {
    for (const px of [-3.2, 3.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 5.5, 8), mats.steel);
      post.position.set(px, 2.75, 0);
      post.castShadow = true;
      grp.add(post);
    }
    const board = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.6, 0.35), mats.steel);
    board.position.y = 4.2;
    board.castShadow = true;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(7.8, 3.2, 0.42), mats.cyanStrip);
    sign.position.y = 4.2;
    grp.add(board, sign);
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
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4, 7.2, 16, 1, true), mats.lampPool);
      cone.position.set(0, 3.9, -2.1);
      grp.add(cone);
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
  } else if (c.type === 'cone') {
    for (const [cx, cz] of [[-0.55, 0], [0.55, 0], [0, 0.7]]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.58), mats.asphalt);
      base.position.set(cx, 0.04, cz);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.78, 10), mats.amber);
      cone.position.set(cx, 0.43, cz);
      cone.castShadow = true;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.145, 0.18, 10), mats.whiteStrip || mats.concrete);
      collar.position.set(cx, 0.52, cz);
      grp.add(base, cone, collar);
    }
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'hydrant') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.05, 10), mats.amber);
    body.position.y = 0.52;
    body.castShadow = true;
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.1, 10), mats.steel);
    flange.position.y = 0.08;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), mats.steel);
    cap.position.y = 1.08;
    const topNut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.12, 6), mats.steel);
    topNut.position.y = 1.32;
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.76, 8), mats.steel);
    nozzle.rotation.z = Math.PI * 0.5;
    nozzle.position.y = 0.72;
    grp.add(body, flange, cap, topNut, nozzle);
    grp.position.set(c.x, c.y || 0, c.z);
    grp.rotation.y = c.yaw || 0;
  } else if (c.type === 'glassgate') {
    for (const px of [-3.6, 3.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.2, 0.45), mats.steel);
      post.position.set(px, 2.6, 0);
      post.castShadow = true;
      grp.add(post);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(7.7, 0.45, 0.45), mats.steel);
    header.position.y = 5.2;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.4, 0.14), mats.cyanStrip);
    pane.position.y = 2.6;
    pane.name = 'glassPane';
    grp.add(header, pane);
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
