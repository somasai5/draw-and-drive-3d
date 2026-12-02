/**
 * drawCar3D.js — Extruded Freehand 3D Car Builder & PBR Studio Turntable (Three.js)
 *
 * Takes any player-drawn 2D profile from `drawCarGeometry.js` and extrudes it into a
 * beveled, clearcoat-metallic 3D vehicle with 4 alloy wheels, glowing lights, nitro exhausts,
 * and a roof plasma blaster.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CAR_PAINTS } from './drawCarGeometry';

export function buildDrawStudioEnv() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#070d1f');

  // Overhead sky gradient dome for rich automotive clearcoat reflections
  const skyGeo = new THREE.SphereGeometry(24, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({ color: '#0f1f3d', side: THREE.BackSide });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  const strips = [
    { pos: [0, 9, 0], scale: [10, 0.25, 14], color: '#f8fafc', intensity: 3.4 },
    { pos: [-7.5, 4.0, 0], scale: [0.35, 0.9, 14], color: '#7dd3fc', intensity: 4.5 },
    { pos: [7.5, 4.0, 0], scale: [0.35, 0.9, 14], color: '#fde68a', intensity: 3.8 },
    { pos: [0, 3.8, -8], scale: [12, 0.6, 0.35], color: '#38bdf8', intensity: 3.2 },
    { pos: [0, 2.2, 8], scale: [10, 0.5, 0.35], color: '#fb7185', intensity: 2.6 },
  ];
  for (const s of strips) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(...s.scale),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(s.color).multiplyScalar(s.intensity) })
    );
    m.position.set(...s.pos);
    envScene.add(m);
  }
  return envScene;
}

function createContactShadowTex() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.4)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

let cachedShadowTex = null;

function createWheel(rubberMat, alloyMat, accentMat) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.32, 24), rubberMat);
  tire.rotation.z = Math.PI * 0.5;
  tire.castShadow = true;
  g.add(tire);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.34, 18), alloyMat);
  rim.rotation.z = Math.PI * 0.5;
  g.add(rim);

  // Visible brake disc + caliper
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.08, 16),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.9, roughness: 0.3 })
  );
  disc.rotation.z = Math.PI * 0.5;
  g.add(disc);
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.14, 0.18),
    new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.35, metalness: 0.4 })
  );
  caliper.position.set(0, 0.1, 0.12);
  g.add(caliper);

  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.48), accentMat);
    spoke.rotation.x = (i / 5) * Math.PI * 2;
    g.add(spoke);
  }
  return g;
}

/**
 * Build a complete 3D car Group from a valid `carProfile` + `paintId`.
 */
export function buildDrawnCarMesh(carProfile, paintId = 'cobalt', { turret = false } = {}) {
  const root = new THREE.Group();
  const paint = CAR_PAINTS.find((p) => p.id === paintId) || CAR_PAINTS[0];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paint.hex,
    metalness: 0.82,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.8,
  });
  const rubberMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.88, metalness: 0.1 });
  const alloyMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.92, roughness: 0.18 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.5, roughness: 0.4 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: paint.accent,
    emissive: paint.accent,
    emissiveIntensity: 0.55,
    metalness: 0.6,
    roughness: 0.25,
  });

  if (!cachedShadowTex) cachedShadowTex = createContactShadowTex();
  if (cachedShadowTex) {
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 4.4),
      new THREE.MeshBasicMaterial({ map: cachedShadowTex, transparent: true, opacity: 0.78, depthWrite: false })
    );
    sh.rotation.x = -Math.PI * 0.5;
    sh.position.y = 0.03;
    root.add(sh);
  }

  // Extrude player's exact freehand 2D profile!
  const pts = carProfile.profile2D;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, pts[i].y);
  }
  shape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.46,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 4,
  });
  bodyGeo.translate(0, 0, -0.73);
  // Rotate so draw-pad right (+x) faces -Z forward in 3D
  bodyGeo.rotateY(Math.PI * 0.5);
  bodyGeo.computeVertexNormals();

  const chassis = new THREE.Mesh(bodyGeo, bodyMat);
  chassis.position.y = 0.34;
  chassis.castShadow = true;
  root.add(chassis);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0b1324',
    metalness: 0.25,
    roughness: 0.05,
    clearcoat: 1.0,
    envMapIntensity: 2.0,
  });

  // Recessed tinted glass window band matched to the drawn silhouette
  const winShape = new THREE.Shape();
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  winShape.moveTo(cx + (pts[0].x - cx) * 0.58, cy + (pts[0].y - cy) * 0.62 + 0.08);
  for (let i = 1; i < pts.length; i++) {
    winShape.lineTo(cx + (pts[i].x - cx) * 0.58, cy + (pts[i].y - cy) * 0.62 + 0.08);
  }
  winShape.closePath();
  const winGeo = new THREE.ExtrudeGeometry(winShape, { depth: 1.54, bevelEnabled: false });
  winGeo.translate(0, 0, -0.77);
  winGeo.rotateY(Math.PI * 0.5);
  const cabin = new THREE.Mesh(winGeo, glassMat);
  cabin.position.y = 0.34;
  root.add(cabin);

  // Side mirrors
  for (const mx of [-0.86, 0.86]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.16), bodyMat);
    mirror.position.set(mx, 0.86, -0.58);
    root.add(mirror);
  }

  // Front grille + splitter & Rear diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.08, 0.32), darkMat);
  splitter.position.set(0, 0.3, -1.62);
  root.add(splitter);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 0.24), darkMat);
  diffuser.position.set(0, 0.32, 1.62);
  root.add(diffuser);

  // Underbody frame rail
  const rail = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.12, 2.7), darkMat);
  rail.position.y = 0.34;
  root.add(rail);

  // 4 Auto-mounted Alloy Wheels (front pair inside steering pivots)
  const wheels = [];
  const frontWheelPivots = [];
  for (const [idx, [wx, wz]] of [
    [-0.92, -carProfile.frontAxle],
    [0.92, -carProfile.frontAxle],
    [-0.92, -carProfile.rearAxle],
    [0.92, -carProfile.rearAxle],
  ].entries()) {
    const w = createWheel(rubberMat, alloyMat, accentMat);
    if (idx < 2) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.44, wz);
      pivot.add(w);
      root.add(pivot);
      frontWheelPivots.push(pivot);
    } else {
      w.position.set(wx, 0.44, wz);
      root.add(w);
    }
    wheels.push(w);
  }

  // (Soft contact shadow above keeps the car grounded cleanly without a flat neon rectangle)

  // Headlights + Volumetric Light Cones & Tail-lights
  const hlMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#38bdf8').multiplyScalar(2.2) });
  const coneMat = new THREE.MeshBasicMaterial({
    color: '#7dd3fc',
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const hx of [-0.46, 0.46]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.08), hlMat);
    hl.position.set(hx, 0.56, -1.62);
    root.add(hl);

    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.6, 14, 1, true), coneMat);
    beam.rotation.x = -Math.PI * 0.5;
    beam.position.set(hx, 0.45, -3.4);
    root.add(beam);
  }
  const tlMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f43f5e').multiplyScalar(2.0) });
  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.09, 0.08), tlMat);
  tl.position.set(0, 0.58, 1.62);
  root.add(tl);

  // Twin Rear Nitro Exhausts + Flame Cones
  const flames = [];
  const flameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#38bdf8').multiplyScalar(2.4),
    transparent: true,
    opacity: 0.9,
  });
  for (const ex of [-0.36, 0.36]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.32, 12), alloyMat);
    pipe.rotation.x = Math.PI * 0.5;
    pipe.position.set(ex, 0.44, 1.68);
    root.add(pipe);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.3, 10), flameMat);
    flame.rotation.x = Math.PI * 0.5;
    flame.position.set(ex, 0.44, 2.4);
    flame.visible = false;
    root.add(flame);
    flames.push(flame);
  }

  // Optional Roof Plasma Turret
  if (turret) {
    const turretGrp = new THREE.Group();
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.18, 14), darkMat);
    turretGrp.add(tBase);
    const tBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.72, 10), alloyMat);
    tBarrel.rotation.x = Math.PI * 0.5;
    tBarrel.position.set(0, 0.04, -0.38);
    turretGrp.add(tBarrel);
    turretGrp.position.set(0, 0.34 + carProfile.roofY + 0.08, 0);
    root.add(turretGrp);
  }

  root.userData.wheels = wheels;
  root.userData.frontWheelPivots = frontWheelPivots;
  root.userData.flames = flames;
  root.userData.taillightMat = tlMat;
  return root;
}

/**
 * 3D Turntable Studio Renderer for the Draw Screen.
 */
export class DrawCarGarage3D {
  constructor(container) {
    this.container = container;
    this.width = Math.max(260, container.clientWidth || 500);
    this.height = Math.max(220, container.clientHeight || 400);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#060913');
    this.scene.fog = new THREE.FogExp2('#060913', 0.045);

    this.camera = new THREE.PerspectiveCamera(40, this.width / this.height, 0.1, 60);
    this.camState = { azimuth: 0.72, elevation: 0.32, distance: 6.2 };

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(buildDrawStudioEnv(), 0.035);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), 0.35, 0.3, 0.86);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.turntable = new THREE.Group();
    this.carHolder = new THREE.Group();
    this.turntable.add(this.carHolder);
    this.scene.add(this.turntable);

    this._setupStage();
  }

  _setupStage() {
    const key = new THREE.DirectionalLight('#fff7ed', 2.2);
    key.position.set(5, 8, 6);
    key.castShadow = true;
    this.scene.add(key);

    const rim = new THREE.PointLight('#38bdf8', 3.2, 14);
    rim.position.set(-4, 3, -4);
    this.scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.MeshStandardMaterial({ color: '#090e1a', roughness: 0.25, metalness: 0.72 })
    );
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.85, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.85, roughness: 0.22 })
    );
    disc.position.y = 0.07;
    disc.receiveShadow = true;
    this.turntable.add(disc);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.62, 0.025, 10, 64),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#38bdf8').multiplyScalar(1.8) })
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.145;
    this.turntable.add(ring);
  }

  setCar(carProfile, paintId) {
    while (this.carHolder.children.length > 0) {
      this.carHolder.remove(this.carHolder.children[0]);
    }
    if (!carProfile?.valid) return;
    const mesh = buildDrawnCarMesh(carProfile, paintId);
    this.carHolder.add(mesh);
  }

  orbitBy(dx) {
    this.camState.azimuth += dx;
  }

  render() {
    this.turntable.rotation.y += 0.005;
    const r = this.camState.distance;
    this.camera.position.set(
      Math.sin(this.camState.azimuth) * Math.cos(this.camState.elevation) * r,
      0.7 + Math.sin(this.camState.elevation) * r,
      Math.cos(this.camState.azimuth) * Math.cos(this.camState.elevation) * r
    );
    this.camera.lookAt(0, 0.7, 0);
    this.composer.render();
  }

  resize() {
    if (!this.container) return;
    const w = Math.max(260, this.container.clientWidth || 500);
    const h = Math.max(220, this.container.clientHeight || 400);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  dispose() {
    this.envRT?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
  }
}
