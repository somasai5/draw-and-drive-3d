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
import { BIOME_PRESETS, CAMERA_CONFIG, QUALITY_PRESETS, TIME_OF_DAY_PRESETS } from '../config/gameConfig';
import { TERRAIN_SEGS, TERRAIN_SIZE, getTerrainHeightAt } from './terrain';
import { GraphicsManager } from '../graphics/GraphicsManager';
import { createHarborWaterMaterial, createWaterNormalTexture } from '../graphics/WaterMaterial';
import { buildProceduralCitySkyline } from '../graphics/CityBuilder';
import { buildVegetationSystem } from '../graphics/VegetationBuilder';
import { createFinishPass } from '../graphics/FinishPass';
import { buildWorldLandmarks } from '../graphics/WorldLandmarks';
import { sounds } from './audio';
import { buildConstructMesh, createTerrainTextures, disposeObject3D, loadPBRTextures } from '../graphics/constructMeshes';

const SPARK_CAP = 140;
const SKID_CAP = 360;


export class DrawCarArena3D {
  constructor(container) {
    this.container = container;
    this.width = Math.max(320, container.clientWidth || 800);
    this.height = Math.max(280, container.clientHeight || 540);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#bfe0ff');
    this.scene.fog = new THREE.Fog('#bfe0ff', 240, 1100);

    this.camera = new THREE.PerspectiveCamera(58, this.width / this.height, 0.1, 1400);
    this.reduceMotion = false;
    this.colorblindMode = false;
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
    this._onContextLost = (e) => {
      e.preventDefault();
      this._contextLost = true;
    };
    this._onContextRestored = () => {
      this._contextLost = false;
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this._onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this._onContextRestored);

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
    this.camLandingDip = 0;
    this._wasPlayerGrounded = true;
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
    this._setupPedestrians();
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
    Object.values(this.constructMats).forEach((m) => {
      m.userData.sharedMaterial = true;
      this.gfx.setupMaterial(m);
    });
    if (this.ghostMat) this.ghostMat.userData.sharedMaterial = true;
    if (this.horizonRing?.material) this.gfx.setupMaterial(this.horizonRing.material);
    if (this.harborWater?.material) this.gfx.setupMaterial(this.harborWater.material);
    if (this.panelBGroup) this.gfx.setupObject(this.panelBGroup);
    if (this.distantSkyline) this.gfx.setupObject(this.distantSkyline);
    if (this.vegetation?.group) this.gfx.setupObject(this.vegetation.group);
    if (this.worldLandmarks?.group) this.gfx.setupObject(this.worldLandmarks.group);
    if (this.trafficCars) this.trafficCars.forEach((t) => this.gfx.setupObject(t.mesh));
    this.tmpColor2 = new THREE.Color();
    this._tmpSunDir = new THREE.Vector3();
    this._camRaycaster = new THREE.Raycaster();
    this._camOrigin = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
    this._ferrisPos = new THREE.Vector3();
    this.ferrisCamMode = 'inside';
    this.ferrisCamYaw = -0.35;
    this.ferrisCamPitch = -0.06;
    this.ferrisSpeedMult = 1;
    this.setTimeOfDay('noon');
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

    this.terrainMat = terrainMat;
    this.biome = 'grassland';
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

    // Right-side pier water + quay cleanly east of Cargo Port (x > 136, z >= -120, non-overlapping)
    this.harborWaterRight = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 570),
      this.harborWater.material
    );
    this.harborWaterRight.rotation.x = -Math.PI * 0.5;
    this.harborWaterRight.position.set(298, 0.03, 165);
    this.scene.add(this.harborWaterRight);

    this.harborQuayRight = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.9, 568.4),
      this.constructMats.concrete
    );
    this.harborQuayRight.position.set(136, 0.35, 165.8);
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
      const dir = (this._tmpSunDir || new THREE.Vector3()).set(
        -this.sunVec.x,
        -Math.max(0.22, this.sunVec.y),
        -this.sunVec.z
      ).normalize();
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

  setBiome(biomeKey = 'grassland') {
    const preset = BIOME_PRESETS[biomeKey] || BIOME_PRESETS.grassland;
    this.biome = BIOME_PRESETS[biomeKey] ? biomeKey : 'grassland';
    if (this.terrainMat) {
      this.terrainMat.color.set(preset.terrainTint);
    }
    if (preset.fogTint && this.scene.fog) {
      this.scene.fog.color.set(preset.fogTint);
      this.scene.background = new THREE.Color(preset.fogTint);
    } else {
      this.setTimeOfDay(this.timeOfDay || 'noon');
    }
    if (this.vegetation) {
      this.vegetation.grassMesh.visible = Boolean(preset.grassVisible) && this.qualityKey !== 'low';
    }
  }

  setColorblindMode(enabled) {
    this.colorblindMode = Boolean(enabled);
  }

  refreshTerrainGeometry() {
    if (!this.horizonRing?.geometry) return;
    const pos = this.horizonRing.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, getTerrainHeightAt(pos.getX(i), pos.getZ(i)));
    }
    pos.needsUpdate = true;
    this.horizonRing.geometry.computeVertexNormals();
  }

  setReduceMotion(enabled) {
    this.reduceMotion = Boolean(enabled);
    if (this.reduceMotion) {
      this.camShake = 0;
      this.camRoll = 0;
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
    const hullGeo = new THREE.BoxGeometry(3.2, 1.1, 7.2);
    const bowGeo = new THREE.ConeGeometry(1.65, 2.8, 4);
    bowGeo.rotateY(Math.PI * 0.25);
    bowGeo.rotateX(Math.PI * 0.5);
    const cabinGeo = new THREE.BoxGeometry(2.2, 1.3, 3.2);
    const winGeo = new THREE.BoxGeometry(2.28, 0.45, 2.2);
    const mastGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6);
    const hullMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.7 });
    const cabMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
    const winMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const grp = new THREE.Group();
      const hull = new THREE.Mesh(hullGeo, hullMat);
      hull.position.y = 0.45;
      const bow = new THREE.Mesh(bowGeo, hullMat);
      bow.scale.set(1.2, 0.52, 1);
      bow.position.set(0, 0.45, 4.9);
      const cab = new THREE.Mesh(cabinGeo, cabMat);
      cab.position.set(0, 1.5, -0.8);
      const win = new THREE.Mesh(winGeo, winMat);
      win.position.set(0, 1.65, -0.5);
      const mast = new THREE.Mesh(mastGeo, hullMat);
      mast.position.set(0, 2.8, -1.2);
      grp.add(hull, bow, cab, win, mast);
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
    const bodyGeo = new THREE.BoxGeometry(1.75, 0.68, 3.6);
    const cabinGeo = new THREE.BoxGeometry(1.45, 0.5, 1.75);
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const hlGeo = new THREE.BoxGeometry(0.32, 0.14, 0.1);
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#0f172a', roughness: 0.08, clearcoat: 1.0 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 });
    const hlMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe' });
    const tlMat = new THREE.MeshBasicMaterial({ color: '#f43f5e' });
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
      for (const [wx, wz] of [[-0.86, -1.15], [0.86, -1.15], [-0.86, 1.15], [0.86, 1.15]]) {
        const w = new THREE.Mesh(wheelGeo, tireMat);
        w.position.set(wx, 0.32, wz);
        grp.add(w);
      }
      for (const hx of [-0.55, 0.55]) {
        const hl = new THREE.Mesh(hlGeo, hlMat);
        hl.position.set(hx, 0.54, -1.8);
        const tl = new THREE.Mesh(hlGeo, tlMat);
        tl.position.set(hx, 0.56, 1.8);
        grp.add(hl, tl);
      }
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
    if (!this._tmpTrafficPos) {
      this._tmpTrafficPos = new THREE.Vector3();
      this._tmpTrafficTan = new THREE.Vector3();
    }
    this.trafficCars.forEach((tc, idx) => {
      const road = roads[idx % roads.length];
      const pts = road.points;
      if (pts.length >= 3 && !road._trafficCurve) {
        road._trafficCurve = new THREE.CatmullRomCurve3(
          pts.map((pt) => new THREE.Vector3(pt.x, pt.y || 0.16, pt.z)),
          false,
          'centripetal'
        );
      }
      tc.progress += tc.dir * dt * (9 / Math.max(12, pts.length * 4));
      if (tc.progress > 1) { tc.progress = 1; tc.dir = -1; }
      if (tc.progress < 0) { tc.progress = 0; tc.dir = 1; }
      if (road._trafficCurve) {
        road._trafficCurve.getPointAt(tc.progress, this._tmpTrafficPos);
        road._trafficCurve.getTangentAt(tc.progress, this._tmpTrafficTan);
        tc.mesh.visible = true;
        tc.mesh.position.copy(this._tmpTrafficPos);
        tc.mesh.rotation.y = Math.atan2(-this._tmpTrafficTan.x * tc.dir, -this._tmpTrafficTan.z * tc.dir);
      } else {
        const a = pts[0];
        const b = pts[1];
        const x = a.x + (b.x - a.x) * tc.progress;
        const y = (a.y || 0.16) + ((b.y || 0.16) - (a.y || 0.16)) * tc.progress;
        const z = a.z + (b.z - a.z) * tc.progress;
        tc.mesh.visible = true;
        tc.mesh.position.set(x, y, z);
        tc.mesh.rotation.y = Math.atan2(-(b.x - a.x) * tc.dir, -(b.z - a.z) * tc.dir);
      }
    });
  }

  _setupPedestrians() {
    const count = 40;
    const bodyGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.68, 8);
    const legGeo = new THREE.BoxGeometry(0.14, 0.48, 0.16);
    const headGeo = new THREE.SphereGeometry(0.18, 10, 8);
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
    const legMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.75 });
    const headMat = new THREE.MeshStandardMaterial({ color: '#fed7aa', roughness: 0.55 });
    this.pedBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    this.pedLegs = new THREE.InstancedMesh(legGeo, legMat, count * 2);
    this.pedHeads = new THREE.InstancedMesh(headGeo, headMat, count);
    this.pedBodies.frustumCulled = false;
    this.pedLegs.frustumCulled = false;
    this.pedHeads.frustumCulled = false;
    this.pedBodies.castShadow = true;

    const colors = ['#38bdf8', '#f59e0b', '#10b981', '#ec4899', '#a855f7', '#ef4444', '#f8fafc'];
    const col = new THREE.Color();
    this.pedSeeds = [];
    for (let i = 0; i < count; i++) {
      col.set(colors[i % colors.length]);
      this.pedBodies.setColorAt(i, col);
      this.pedSeeds.push({
        phase: i * 1.37,
        speed: 0.45 + (i % 5) * 0.12,
        radius: 5.5 + (i % 4) * 2.2,
      });
    }
    if (this.pedBodies.instanceColor) this.pedBodies.instanceColor.needsUpdate = true;
    this.scene.add(this.pedBodies, this.pedLegs, this.pedHeads);
  }

  _updatePedestrians(constructs, time) {
    if (!this.pedBodies || !this.pedHeads || !this.pedSeeds) return;
    const hubs = constructs.filter((c) =>
      c.type === 'plaza' || c.type === 'park' || c.type === 'fountain' ||
      c.type === 'house' || c.type === 'grandstand' || c.type === 'skyscraper'
    );
    const fallbackHubs = [
      { x: 0, y: 0, z: -24 },
      { x: 126, y: 0, z: -108 },
      { x: -92, y: 0, z: 128 },
      { x: 64, y: 0, z: 60 },
    ];
    const activeHubs = hubs.length ? hubs : fallbackHubs;

    for (let i = 0; i < this.pedSeeds.length; i++) {
      const s = this.pedSeeds[i];
      const hub = activeHubs[i % activeHubs.length];
      const angle = time * s.speed + s.phase;
      const minRadius = Math.max(hub.width || 10, hub.depth || 10) * 0.5 + 2.5;
      const orbitR = Math.max(s.radius, minRadius);
      const px = Math.min(132, (hub.x || 0) + Math.cos(angle) * orbitR);
      const pz = Math.max(-116, (hub.z || 0) + Math.sin(angle) * orbitR);
      const stride = Math.sin(time * 7 + s.phase);
      const py = (hub.y || 0) + getTerrainHeightAt(px, pz) + Math.abs(stride) * 0.04;
      const yaw = -angle;

      this.dummy.position.set(px, py + 0.82, pz);
      this.dummy.rotation.set(0, yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.pedBodies.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(px, py + 1.36, pz);
      this.dummy.updateMatrix();
      this.pedHeads.setMatrixAt(i, this.dummy.matrix);

      if (this.pedLegs) {
        const rx = Math.cos(yaw) * 0.1;
        const rz = -Math.sin(yaw) * 0.1;
        this.dummy.position.set(px + rx, py + 0.25, pz + rz);
        this.dummy.rotation.set(stride * 0.48, yaw, 0);
        this.dummy.updateMatrix();
        this.pedLegs.setMatrixAt(i * 2, this.dummy.matrix);

        this.dummy.position.set(px - rx, py + 0.25, pz - rz);
        this.dummy.rotation.set(-stride * 0.48, yaw, 0);
        this.dummy.updateMatrix();
        this.pedLegs.setMatrixAt(i * 2 + 1, this.dummy.matrix);
      }
    }
    this.pedBodies.instanceMatrix.needsUpdate = true;
    this.pedHeads.instanceMatrix.needsUpdate = true;
    if (this.pedLegs) this.pedLegs.instanceMatrix.needsUpdate = true;
  }

  _setupSkidPool() {
    const geo = new THREE.PlaneGeometry(0.34, 1.5);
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

  _clampCameraOcclusion(ox, oy, oz, camVec) {
    if (!this._camRaycaster || !this.constructGroup?.children?.length) return;
    this._camOrigin.set(ox, oy, oz);
    this._camDir.subVectors(camVec, this._camOrigin);
    const dist = this._camDir.length();
    if (dist < 0.8) return;
    this._camDir.divideScalar(dist);
    this._camRaycaster.set(this._camOrigin, this._camDir);
    this._camRaycaster.near = 0.4;
    this._camRaycaster.far = dist;
    const hits = this._camRaycaster.intersectObjects(this.constructGroup.children, true);
    if (hits.length > 0 && hits[0].distance < dist - 0.25) {
      const safeDist = Math.max(1.1, hits[0].distance - 0.35);
      camVec.copy(this._camOrigin).addScaledVector(this._camDir, safeDist);
    }
  }

  cycleDriveCam() {
    const modes = ['chase', 'far', 'hood'];
    const idx = modes.indexOf(this.driveCamMode);
    this.driveCamMode = modes[(idx + 1) % modes.length];
    return this.driveCamMode;
  }

  cycleWalkCam() {
    const modes = ['follow', 'wide', 'first'];
    const idx = modes.indexOf(this.walkCamMode || 'follow');
    this.walkCamMode = modes[(idx + 1) % modes.length];
    return this.walkCamMode;
  }

  orbitWalkCamera(dYaw = 0, dPitch = 0) {
    this.walkCamYaw = (this.walkCamYaw || 0) + dYaw;
    this.walkCamPitch = Math.max(-0.35, Math.min(0.95, (this.walkCamPitch ?? 0.22) + dPitch));
  }

  getFerrisLowestCabinIndex() {
    return this.worldLandmarks?.getFerrisLowestCabinIndex?.() ?? 0;
  }

  getFerrisPeakCabinIndex() {
    return this.worldLandmarks?.getFerrisPeakCabinIndex?.() ?? 6;
  }

  setFerrisSpeed(mult = 1) {
    this.ferrisSpeedMult = mult;
  }

  getFerrisCabinAltitude(cabinIdx = 0) {
    if (!this.worldLandmarks?.getFerrisCabinWorldPos) return 4;
    return this.worldLandmarks.getFerrisCabinWorldPos(cabinIdx, this._ferrisPos).y;
  }

  cycleFerrisCam() {
    this.ferrisCamMode = this.ferrisCamMode === 'inside' ? 'orbit' : 'inside';
    return this.ferrisCamMode;
  }

  orbitFerrisCamera(dYaw = 0, dPitch = 0) {
    this.ferrisCamYaw = (this.ferrisCamYaw || 0) + dYaw;
    this.ferrisCamPitch = Math.max(-0.75, Math.min(0.75, (this.ferrisCamPitch ?? -0.06) + dPitch));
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
    const validCol = this.colorblindMode ? '#38bdf8' : '#22c55e';
    const invalidCol = this.colorblindMode ? '#f97316' : '#ef4444';
    this.ghostMat.color.set(isValid ? validCol : invalidCol);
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
      guideGrp.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: isValid ? validCol : invalidCol })));
      const ringGeo = new THREE.RingGeometry(1.1, 1.35, 24);
      ringGeo.rotateX(-Math.PI * 0.5);
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: isValid ? validCol : invalidCol, side: THREE.DoubleSide }));
      ring.position.set(piece.x, 0.06, piece.z);
      guideGrp.add(ring);
      this.ghostGuide = guideGrp;
      this.scene.add(this.ghostGuide);
    }
  }

  _syncCollectibles(collectibles = [], time = 0) {
    if (!collectibles.length) return;
    if (!this.collectibleMeshes) {
      this.collectibleMeshes = new Map();
      this._starGeo = new THREE.OctahedronGeometry(0.95, 0);
      this._starMat = new THREE.MeshStandardMaterial({
        color: '#fde047',
        emissive: '#f59e0b',
        emissiveIntensity: 1.35,
        roughness: 0.2,
        metalness: 0.7,
      });
    }
    for (let i = 0; i < collectibles.length; i++) {
      const star = collectibles[i];
      let mesh = this.collectibleMeshes.get(star.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this._starGeo, this._starMat);
        this.collectibleMeshes.set(star.id, mesh);
        this.scene.add(mesh);
      }
      mesh.visible = !star.collected;
      if (mesh.visible) {
        const yGround = getTerrainHeightAt(star.x, star.z);
        mesh.position.set(star.x, yGround + (star.y || 1.5) + Math.sin(time * 3 + star.id) * 0.35, star.z);
        mesh.rotation.y = time * 2.2 + star.id;
      }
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
      if ((c.type === 'crate' || c.type === 'cone' || c.type === 'hydrant') && c.hit) {
        mesh.position.set(c.x, c.y || 0, c.z);
        if (mesh.userData.hitSpin == null) mesh.userData.hitSpin = 1.0;
        if (mesh.userData.hitSpin > 0.02) {
          mesh.rotation.x += 0.14 * mesh.userData.hitSpin;
          mesh.rotation.z += 0.1 * mesh.userData.hitSpin;
          mesh.userData.hitSpin *= 0.94;
        }
      }
      if (c.type === 'glassgate' && c.hit) {
        const pane = mesh.getObjectByName('glassPane');
        if (pane) pane.visible = false;
      }
      if (c.type === 'billboard' && c.hit) {
        mesh.rotation.x = Math.min(Math.PI * 0.45, mesh.rotation.x + 0.12);
      }
      if (c.type === 'sweeper' && mesh.userData.spinnerArm) {
        mesh.userData.spinnerArm.rotation.y += 0.045;
      }
    }
  }

  _buildDriverAvatar(accent = '#38bdf8') {
    const grp = new THREE.Group();
    const suitMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.42, metalness: 0.18 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.55, metalness: 0.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72 });
    const bootMat = new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.6, metalness: 0.2 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.18, metalness: 0.35 });
    const visorMat = new THREE.MeshPhysicalMaterial({ color: '#020617', roughness: 0.05, metalness: 0.85, clearcoat: 1.0 });

    // Soft ground contact shadow under feet
    const shCanvas = document.createElement('canvas');
    shCanvas.width = 64;
    shCanvas.height = 64;
    const sctx = shCanvas.getContext('2d');
    const sgrad = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    sgrad.addColorStop(0, 'rgba(0,0,0,0.45)');
    sgrad.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = sgrad;
    sctx.fillRect(0, 0, 64, 64);
    const shadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCanvas), transparent: true, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI * 0.5;
    shadowDisc.position.y = 0.025;
    grp.add(shadowDisc);

    const hips = new THREE.Group();
    hips.position.y = 0.78;
    grp.add(hips);

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.24), darkMat);
    hips.add(pelvis);

    const torso = new THREE.Group();
    torso.position.y = 0.08;
    hips.add(torso);

    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.54, 10), suitMat);
    chest.scale.set(1.15, 1, 0.72);
    chest.position.y = 0.27;
    chest.castShadow = true;
    torso.add(chest);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.26), trimMat);
    belt.position.y = 0.03;
    torso.add(belt);

    const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.28), trimMat);
    chestStripe.position.y = 0.28;
    torso.add(chestStripe);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 8), darkMat);
    neck.position.y = 0.58;
    torso.add(neck);

    const headGrp = new THREE.Group();
    headGrp.position.y = 0.72;
    torso.add(headGrp);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), helmetMat);
    helmet.scale.set(0.95, 1.04, 1.08);
    helmet.castShadow = true;
    headGrp.add(helmet);

    // Curved wrap-around tinted visor
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.215, 0.215, 0.12, 14, 1, false, Math.PI * 0.68, Math.PI * 0.64),
      visorMat
    );
    visor.position.set(0, 0.02, -0.02);
    headGrp.add(visor);

    const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.16), trimMat);
    chinGuard.position.set(0, -0.1, -0.14);
    headGrp.add(chinGuard);

    // Articulated arms (shoulder -> upperArm -> elbow -> forearm + glove)
    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.31, 0.48, 0);
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), trimMat);
      shoulder.add(pad);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.28, 8), suitMat);
      upper.position.y = -0.14;
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -0.28;
      shoulder.add(elbow);
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.25, 8), suitMat);
      forearm.position.y = -0.12;
      forearm.castShadow = true;
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), gloveMat);
      glove.position.y = -0.26;
      elbow.add(forearm, glove);
      torso.add(shoulder);
      return { shoulder, elbow };
    };
    const leftArmObj = makeArm(-1);
    const rightArmObj = makeArm(1);

    // Articulated legs (hip -> thigh -> knee -> shin + boot)
    const makeLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.12, -0.04, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.08, 0.36, 8), darkMat);
      thigh.position.y = -0.18;
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.36;
      hip.add(knee);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.062, 0.34, 8), darkMat);
      shin.position.y = -0.17;
      shin.castShadow = true;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.24), bootMat);
      boot.position.set(0, -0.35, -0.04);
      boot.castShadow = true;
      knee.add(shin, boot);
      hips.add(hip);
      return { hip, knee };
    };
    const leftLegObj = makeLeg(-1);
    const rightLegObj = makeLeg(1);

    grp.userData = {
      hips,
      torso,
      headGrp,
      leftLeg: leftLegObj.hip,
      leftShin: leftLegObj.knee,
      rightLeg: rightLegObj.hip,
      rightShin: rightLegObj.knee,
      leftArm: leftArmObj.shoulder,
      leftForearm: leftArmObj.elbow,
      rightArm: rightArmObj.shoulder,
      rightForearm: rightArmObj.elbow,
    };
    return grp;
  }

  renderState(state, { buildMode = false, photoMode = false, walkMode = false, ferrisRide = false, ferrisCabinIdx = 0, walker = null, opponent = null, showGhost = true, dt = 1 / 60, debugBuffers = null } = {}) {
    if (this._contextLost) return;
    const safeDt = Math.min(0.1, Math.max(0.001, dt));
    const p = state.player;
    if (!this.carMesh) {
      this.carMesh = buildDrawnCarMesh(p.carProfile, p.paintId, { turret: false });
      this.gfx?.setupObject(this.carMesh);
      this.carMesh.add(this.headLight);
      this.carMesh.add(this.headLightTarget);
      // 3D volumetric dual headlight beam cones with smooth distance & edge attenuation
      const beamGeo = new THREE.ConeGeometry(1.75, 13.5, 16, 1, true);
      beamGeo.translate(0, -6.75, 0);
      beamGeo.rotateX(Math.PI * 0.52);
      const beamMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mvPos.xyz;
            vNormalV = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          varying vec3 vNormalV;
          varying vec3 vViewPos;
          void main() {
            float distFade = pow(clamp(vUv.y, 0.0, 1.0), 1.7);
            float rim = abs(dot(normalize(vNormalV), normalize(vViewPos)));
            float alpha = distFade * pow(rim, 1.4) * 0.22;
            gl_FragColor = vec4(0.86, 0.95, 1.0, alpha);
          }
        `,
      });
      this.headlightCone = new THREE.Group();
      for (const hx of [-0.52, 0.52]) {
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.set(hx, 0.56, -1.75);
        this.headlightCone.add(beam);
      }
      this.headlightCone.visible = this.timeOfDay === 'night';
      this.carMesh.add(this.headlightCone);
      this.scene.add(this.carMesh);
      const paint = CAR_PAINTS.find((cp) => cp.id === p.paintId) || CAR_PAINTS[0];
      this.underLight.color.set(paint.accent);
    }
    const isNightOrDusk = this.timeOfDay === 'night' || this.timeOfDay === 'sunset' || (this.dayNightSpeed > 0 && this.sunVec.y < 0.08);
    const isNightLights = this.timeOfDay === 'night' || (this.dayNightSpeed > 0 && this.sunVec.y < 0);
    if (this.headlightCone) {
      this.headlightCone.visible = isNightLights;
    }
    if (this.carMesh?.userData?.headlightBeams) {
      for (const beam of this.carMesh.userData.headlightBeams) {
        beam.visible = isNightOrDusk;
      }
    }

    if (!buildMode && showGhost && state.race) {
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
      const oppAlpha = 1 - Math.exp(-12 * safeDt);
      const dtSincePacket = opponent.lastPacketAt
        ? Math.min(0.18, Math.max(0, (performance.now() - opponent.lastPacketAt) / 1000))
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
    this._syncCollectibles(state.collectibles || [], state.time || 0);
    this._updateTraffic(state.constructs || [], safeDt);
    this._updatePedestrians(state.constructs || [], state.time || 0);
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
      const biomePreset = BIOME_PRESETS[this.biome] || BIOME_PRESETS.grassland;
      this.vegetation.grassMesh.visible = Boolean(biomePreset.grassVisible) && this.qualityKey !== 'low';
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
        this.tmpColor2.set(b.fogColor);
        this.tmpColor.set(a.fogColor).lerp(this.tmpColor2, frac);
        const biomeFogTint = BIOME_PRESETS[this.biome]?.fogTint;
        if (biomeFogTint) {
          this.tmpColor2.set(biomeFogTint);
          this.tmpColor.lerp(this.tmpColor2, elev > 0 ? 0.45 : 0.14);
        }
        if (!(this.scene.background instanceof THREE.Color)) {
          this.scene.background = new THREE.Color();
        }
        this.scene.background.copy(this.tmpColor);
        this.scene.fog.color.copy(this.tmpColor);
        this.renderer.toneMappingExposure = a.exposure + (b.exposure - a.exposure) * frac;
        this.hemiLight.intensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * frac;
        this.constructMats.glassBuilding.emissiveIntensity = a.windowEmissive + (b.windowEmissive - a.windowEmissive) * frac;
        this.constructMats.warmLamp.emissiveIntensity = a.lampEmissive + (b.lampEmissive - a.lampEmissive) * frac;
        this.headLight.intensity = a.headlightIntensity + (b.headlightIntensity - a.headlightIntensity) * frac;
        if (this.gfx) {
          this._tmpSunDir.set(-this.sunVec.x, -Math.max(0.22, this.sunVec.y), -this.sunVec.z).normalize();
          this.gfx.setSunState({
            direction: this._tmpSunDir,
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
    this.worldLandmarks?.update(state.time, this.timeOfDay === 'night', this.qualityKey === 'low', this.ferrisSpeedMult ?? 1);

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

    let anySparkActive = false;
    for (let i = 0; i < SPARK_CAP; i++) {
      const sp = this.sparkData[i];
      if (sp.life <= 0) {
        this.dummy.position.set(0, -99, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      anySparkActive = true;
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
    if (anySparkActive && this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;

    this.buildGrid.visible = buildMode;
    if (buildMode && !photoMode) {
      this.buildGrid.position.set(Math.round(focusX / 4) * 4, 0.04, Math.round(focusZ / 4) * 4);
    }

    if (ferrisRide && this.worldLandmarks?.getFerrisCabinWorldPos) {
      this.worldLandmarks.getFerrisCabinWorldPos(ferrisCabinIdx, this._ferrisPos);
      if (!this.driverMesh) {
        const paint = CAR_PAINTS.find((cp) => cp.id === p.paintId) || CAR_PAINTS[0];
        this.driverMesh = this._buildDriverAvatar(paint.accent);
        this.gfx?.setupObject(this.driverMesh);
        this.scene.add(this.driverMesh);
      }
      this.driverMesh.visible = this.ferrisCamMode === 'orbit';
      this.driverMesh.position.set(this._ferrisPos.x, this._ferrisPos.y - 1.28, this._ferrisPos.z);
      this.driverMesh.rotation.set(0, this.ferrisCamYaw || 0, 0);
      const u = this.driverMesh.userData;
      if (u.hips) {
        const breath = Math.sin(state.time * 2.0);
        u.hips.position.y = 0.78 + breath * 0.008;
        u.hips.rotation.z = 0;
        u.torso.rotation.x = breath * 0.02;
        u.leftLeg.rotation.x = 0;
        u.rightLeg.rotation.x = 0;
        u.leftShin.rotation.x = 0.04;
        u.rightShin.rotation.x = 0.04;
        u.leftArm.rotation.x = breath * 0.03;
        u.rightArm.rotation.x = -breath * 0.03;
        u.leftForearm.rotation.x = -0.18;
        u.rightForearm.rotation.x = -0.18;
      }
    } else if (walkMode && walker) {
      if (!this.driverMesh) {
        const paint = CAR_PAINTS.find((cp) => cp.id === p.paintId) || CAR_PAINTS[0];
        this.driverMesh = this._buildDriverAvatar(paint.accent);
        this.gfx?.setupObject(this.driverMesh);
        this.scene.add(this.driverMesh);
      }
      const isFirstPerson = this.walkCamMode === 'first';
      this.driverMesh.visible = !isFirstPerson;
      this.driverMesh.position.set(walker.x, walker.y, walker.z);
      this.driverMesh.rotation.set(0, walker.yaw, 0);
      const u = this.driverMesh.userData;
      const isMoving = walker.speed > 0.35;
      const isSprinting = walker.sprinting && walker.speed > 7.2;
      const freq = isSprinting ? 13.5 : 8.5;
      const phase = state.time * freq;
      const amp = isMoving ? Math.min(0.75, walker.speed * 0.072) : 0;
      const swing = isMoving ? Math.sin(phase) * amp : 0;

      if (u.hips) {
        if (!walker.grounded) {
          // Airborne jump tuck pose
          u.hips.position.y = 0.78;
          u.torso.rotation.x = -0.14;
          u.leftLeg.rotation.x = -0.48;
          u.leftShin.rotation.x = 0.85;
          u.rightLeg.rotation.x = 0.22;
          u.rightShin.rotation.x = 0.45;
          u.leftArm.rotation.x = -0.55;
          u.leftArm.rotation.z = -0.28;
          u.leftForearm.rotation.x = -0.4;
          u.rightArm.rotation.x = 0.35;
          u.rightArm.rotation.z = 0.28;
          u.rightForearm.rotation.x = -0.4;
        } else if (isMoving) {
          // Realistic walk / sprint cycle with knee & elbow flexion + hip bob + lean
          u.hips.position.y = 0.78 + Math.abs(Math.sin(phase)) * (isSprinting ? 0.06 : 0.032);
          u.hips.rotation.z = Math.max(-0.16, Math.min(0.16, (walker.turnRate || 0) * 0.05));
          u.torso.rotation.x = isSprinting ? -0.22 : -0.07;
          u.leftLeg.rotation.x = swing;
          u.rightLeg.rotation.x = -swing;
          u.leftShin.rotation.x = Math.max(0.06, -Math.sin(phase) * (isSprinting ? 0.95 : 0.55));
          u.rightShin.rotation.x = Math.max(0.06, Math.sin(phase) * (isSprinting ? 0.95 : 0.55));
          u.leftArm.rotation.x = -swing * 0.88;
          u.rightArm.rotation.x = swing * 0.88;
          u.leftArm.rotation.z = -0.06;
          u.rightArm.rotation.z = 0.06;
          u.leftForearm.rotation.x = isSprinting ? -0.95 : -0.35 - Math.max(0, Math.sin(phase)) * 0.35;
          u.rightForearm.rotation.x = isSprinting ? -0.95 : -0.35 - Math.max(0, -Math.sin(phase)) * 0.35;
        } else {
          // Relaxed idle breathing
          const breath = Math.sin(state.time * 2.2);
          u.hips.position.y = 0.78 + breath * 0.008;
          u.hips.rotation.z = 0;
          u.torso.rotation.x = breath * 0.02;
          u.leftLeg.rotation.x = 0;
          u.rightLeg.rotation.x = 0;
          u.leftShin.rotation.x = 0.04;
          u.rightShin.rotation.x = 0.04;
          u.leftArm.rotation.x = breath * 0.03;
          u.rightArm.rotation.x = -breath * 0.03;
          u.leftArm.rotation.z = -0.08;
          u.rightArm.rotation.z = 0.08;
          u.leftForearm.rotation.x = -0.18;
          u.rightForearm.rotation.x = -0.18;
        }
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
    } else if (ferrisRide && this.worldLandmarks?.getFerrisCabinWorldPos) {
      this.worldLandmarks.getFerrisCabinWorldPos(ferrisCabinIdx, this._ferrisPos);
      const lookYaw = this.ferrisCamYaw || 0;
      const lookPitch = this.ferrisCamPitch ?? -0.06;
      if (this.ferrisCamMode === 'orbit') {
        const dist = 7.4;
        this._tmpTargetPos.set(
          this._ferrisPos.x + Math.sin(lookYaw) * Math.cos(lookPitch) * dist,
          this._ferrisPos.y + Math.sin(lookPitch) * dist + 0.6,
          this._ferrisPos.z + Math.cos(lookYaw) * Math.cos(lookPitch) * dist
        );
        this._tmpTargetLook.copy(this._ferrisPos);
        this.camPos.lerp(this._tmpTargetPos, 1 - Math.exp(-12 * safeDt));
        this.camLook.lerp(this._tmpTargetLook, 1 - Math.exp(-14 * safeDt));
      } else {
        // Inside the swinging glass gondola looking out 360° over the bay & city!
        this.camPos.copy(this._ferrisPos);
        this.camLook.set(
          this._ferrisPos.x - Math.sin(lookYaw) * Math.cos(lookPitch) * 14,
          this._ferrisPos.y + Math.sin(lookPitch) * 14,
          this._ferrisPos.z - Math.cos(lookYaw) * Math.cos(lookPitch) * 14
        );
      }
      if (Math.abs(this.camera.fov - 68) > 0.2) {
        this.camera.fov += (68 - this.camera.fov) * (1 - Math.exp(-8 * safeDt));
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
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
      this.camPos.y = Math.max(this.camPos.y, getTerrainHeightAt(this.camPos.x, this.camPos.z) + 1.4);
      this.camLook.lerp(this._tmpTargetLook, lookAlpha);
      if (Math.abs(this.camera.fov - 56) > 0.2) {
        this.camera.fov += (56 - this.camera.fov) * (1 - Math.exp(-CAMERA_CONFIG.driveFovDamping * safeDt));
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    } else if (walkMode && walker) {
      const camYaw = walker.yaw + (this.walkCamYaw || 0);
      const fwdX = -Math.sin(camYaw);
      const fwdZ = -Math.cos(camYaw);
      const rightX = Math.cos(camYaw);
      const rightZ = -Math.sin(camYaw);
      const mode = this.walkCamMode || 'follow';
      if (mode === 'first') {
        const eyeY = walker.y + 1.62;
        this._tmpTargetPos.set(walker.x + fwdX * 0.15, eyeY, walker.z + fwdZ * 0.15);
        this._tmpTargetLook.set(walker.x + fwdX * 8, eyeY - (this.walkCamPitch ?? 0.05) * 4, walker.z + fwdZ * 8);
        this.camPos.lerp(this._tmpTargetPos, 1 - Math.exp(-20 * safeDt));
        this.camLook.lerp(this._tmpTargetLook, 1 - Math.exp(-20 * safeDt));
      } else {
        const dist = mode === 'wide' ? 6.4 : 4.2;
        const pitch = this.walkCamPitch ?? 0.22;
        const height = 1.65 + Math.sin(pitch) * dist * 0.72;
        const horizDist = Math.cos(pitch) * dist;
        const shoulderOff = mode === 'follow' ? 0.55 : 0;
        const posAlpha = 1 - Math.exp(-12 * safeDt);
        const lookAlpha = 1 - Math.exp(-16 * safeDt);
        this._tmpTargetPos.set(
          walker.x - fwdX * horizDist + rightX * shoulderOff,
          walker.y + height,
          walker.z - fwdZ * horizDist + rightZ * shoulderOff
        );
        this._tmpTargetLook.set(walker.x + fwdX * 3.0 + rightX * shoulderOff * 0.5, walker.y + 1.38, walker.z + fwdZ * 3.0 + rightZ * shoulderOff * 0.5);
        this._clampCameraOcclusion(walker.x, walker.y + 1.45, walker.z, this._tmpTargetPos);
        this.camPos.lerp(this._tmpTargetPos, posAlpha);
        this.camPos.y = Math.max(this.camPos.y, getTerrainHeightAt(this.camPos.x, this.camPos.z) + 0.9);
        this.camLook.lerp(this._tmpTargetLook, lookAlpha);
      }
      const targetWalkFov = walker.sprinting && walker.speed > 7.2 ? 66 : 60;
      if (Math.abs(this.camera.fov - targetWalkFov) > 0.2) {
        this.camera.fov += (targetWalkFov - this.camera.fov) * (1 - Math.exp(-8 * safeDt));
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    } else {
      if (!this._wasPlayerGrounded && p.grounded && !this.reduceMotion) {
        this.camLandingDip = Math.min(0.45, Math.max(this.camLandingDip, 0.22 + Math.min(0.23, Math.abs(p.vy || 0) * 0.025)));
      }
      this._wasPlayerGrounded = Boolean(p.grounded);

      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const rightX = Math.cos(p.yaw);
      const rightZ = -Math.sin(p.yaw);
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
      const turnLead = this.reduceMotion ? 0 : Math.max(-2.2, Math.min(2.2, yawRate * 14)) * speedRatio;
      this._tmpTargetPos.set(p.x - fwdX * dist, p.y + height, p.z - fwdZ * dist);
      this._tmpTargetLook.set(p.x + fwdX * lookFwd + rightX * turnLead, p.y + 0.9, p.z + fwdZ * lookFwd + rightZ * turnLead);
      if (this.driveCamMode !== 'hood') {
        this._clampCameraOcclusion(p.x, p.y + 1.15, p.z, this._tmpTargetPos);
      }
      this.camPos.lerp(this._tmpTargetPos, posAlpha);
      this.camPos.y = Math.max(this.camPos.y, getTerrainHeightAt(this.camPos.x, this.camPos.z) + 1.4);
      this.camLook.lerp(this._tmpTargetLook, lookAlpha);

      const targetFov = this.reduceMotion ? 58 : (p.boosting ? 72 : 58 + speedRatio * 5);
      if (Math.abs(this.camera.fov - targetFov) > 0.2) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-CAMERA_CONFIG.driveFovDamping * safeDt));
        this.camera.updateProjectionMatrix();
      }

      this.camera.position.copy(this.camPos);
      if (!this.reduceMotion && this.camLandingDip > 0.002) {
        this.camera.position.y -= this.camLandingDip;
        this.camLandingDip *= Math.exp(-12 * safeDt);
      } else {
        this.camLandingDip = 0;
      }
      if (!this.reduceMotion && this.camShake > 0.002) {
        this.camera.position.x += (Math.random() - 0.5) * this.camShake;
        this.camera.position.y += (Math.random() - 0.5) * this.camShake * 0.7;
        this.camShake *= Math.exp(-9 * safeDt);
      }
      this.camera.lookAt(this.camLook);
      if (this.reduceMotion) {
        this.camRoll = 0;
      } else {
        this.camRoll += (yawRate * 0.9 - this.camRoll) * (1 - Math.exp(-CAMERA_CONFIG.driveRollDamping * safeDt));
        this.camera.rotation.z += this.camRoll;
      }
    }

    if (this.finishPass) {
      this.finishPass.uniforms.uTime.value = state.time;
      this.finishPass.uniforms.uSpeedRatio.value = (this.reduceMotion || buildMode || photoMode || walkMode) ? 0 : Math.min(1, p.speed / 36);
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
    if (this.renderer?.domElement) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this._onContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this._onContextRestored);
    }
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
    this.pedBodies?.geometry?.dispose();
    this.pedBodies?.material?.dispose();
    this.pedHeads?.geometry?.dispose();
    this.pedHeads?.material?.dispose();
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
