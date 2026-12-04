/**
 * GraphicsManager.js — Central render pipeline controller for quality tiers,
 * Cascaded Shadow Maps (CSM), dynamic resolution scaling, and GPU telemetry.
 */
import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { QUALITY_PRESETS } from '../config/gameConfig';
import { safeGetItem, safeSetItem } from '../utils/storage';

const QUALITY_STORAGE_KEY = 'dc_quality_tier';

export function detectDefaultQualityTier() {
  if (typeof window === 'undefined') return 'high';
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const mem = typeof navigator !== 'undefined' ? navigator.deviceMemory : undefined;
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
  if (coarse && ((mem && mem <= 4) || (cores && cores <= 4))) return 'low';
  if (coarse || (mem && mem <= 4) || (cores && cores <= 4)) return 'medium';
  return 'high';
}

export class GraphicsManager {
  constructor({ renderer, scene, camera, bloomPass, n8aoPass, smaaPass, composer }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.bloomPass = bloomPass;
    this.n8aoPass = n8aoPass;
    this.smaaPass = smaaPass;
    this.composer = composer;

    // Color management: sRGB output + ACES Filmic tone mapping
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const saved = safeGetItem(QUALITY_STORAGE_KEY);
    this.tier = QUALITY_PRESETS[saved] ? saved : detectDefaultQualityTier();
    this.renderScale = 1.0;
    this.dynamicScalingEnabled = true;

    // Rolling FPS / frame-time tracker for dynamic resolution scaling
    this._lowFpsTimer = 0;
    this._highFpsTimer = 0;
    this._fpsAccum = 0;
    this._fpsFrames = 0;
    this.currentFps = 60;
    this.currentFrameMs = 16.7;

    this.csm = null;
    this.fallbackLight = null;
    this.registeredMaterials = new Set();

    this._initLights();
    this.setTier(this.tier);
  }

  _initLights() {
    this.fallbackLight = new THREE.DirectionalLight('#fffbeb', 2.4);
    this.fallbackLight.position.set(35, 65, 28);
    this.fallbackLight.castShadow = false;
    this.scene.add(this.fallbackLight);
  }

  _rebuildCSM(cascades, shadowSize) {
    if (this.csm) {
      this.csm.dispose();
      this.csm = null;
    }
    if (cascades <= 0) {
      this.fallbackLight.visible = true;
      return;
    }
    this.fallbackLight.visible = false;
    this.csm = new CSM({
      maxFar: 260,
      cascades,
      mode: 'practical',
      parent: this.scene,
      shadowMapSize: shadowSize,
      lightDirection: new THREE.Vector3(-0.45, -0.8, -0.35).normalize(),
      camera: this.camera,
      lightIntensity: 2.5,
      shadowBias: -0.0002,
      shadowNormalBias: 0.03,
    });
    this.csm.fade = true;
    for (const l of this.csm.lights || []) {
      if (l.shadow) l.shadow.normalBias = 0.03;
    }
    for (const mat of this.registeredMaterials) {
      this.csm.setupMaterial(mat);
    }
  }

  setupMaterial(mat) {
    if (!mat || this.registeredMaterials.has(mat)) return;
    this.registeredMaterials.add(mat);
    if (this.csm) {
      this.csm.setupMaterial(mat);
    }
  }

  setupObject(obj) {
    if (!obj) return;
    obj.traverse((ch) => {
      if (ch.isMesh && ch.material) {
        if (Array.isArray(ch.material)) ch.material.forEach((m) => this.setupMaterial(m));
        else this.setupMaterial(ch.material);
      }
    });
  }

  setSunState({ direction, color, intensity }) {
    if (this.csm) {
      if (direction) this.csm.lightDirection.copy(direction).normalize();
      for (const l of this.csm.lights) {
        if (color) l.color.set(color);
        if (intensity != null) l.intensity = intensity;
      }
    }
    if (this.fallbackLight) {
      if (direction) this.fallbackLight.position.copy(direction).multiplyScalar(-80);
      if (color) this.fallbackLight.color.set(color);
      if (intensity != null) this.fallbackLight.intensity = intensity;
    }
  }

  setTier(tierKey) {
    const q = QUALITY_PRESETS[tierKey] || QUALITY_PRESETS.high;
    this.tier = QUALITY_PRESETS[tierKey] ? tierKey : 'high';
    safeSetItem(QUALITY_STORAGE_KEY, this.tier);

    this._applyPixelRatio();

    if (this.n8aoPass) {
      this.n8aoPass.enabled = Boolean(q.ao);
      this.n8aoPass.configuration.halfRes = this.tier === 'medium';
      this.n8aoPass.configuration.aoSamples = q.aoSamples || 12;
    }
    if (this.smaaPass) {
      this.smaaPass.enabled = Boolean(q.smaa);
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = Boolean(q.bloom);
      if (q.bloom) {
        this.bloomPass.strength = q.bloomStrength;
        this.bloomPass.threshold = q.bloomThreshold;
      }
    }

    this._rebuildCSM(q.cascades || 0, q.shadowSize || 1024);
  }

  _applyPixelRatio() {
    const q = QUALITY_PRESETS[this.tier] || QUALITY_PRESETS.high;
    const baseDpr = Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, q.maxPixelRatio);
    const effective = Math.max(0.55, baseDpr * this.renderScale);
    this.renderer.setPixelRatio(effective);
    if (this.composer) {
      this.composer.setPixelRatio(effective);
    }
  }

  update(dt) {
    if (this.csm) {
      this.csm.update();
    }

    // Track rolling FPS and adjust dynamic resolution scale
    this._fpsAccum += dt;
    this._fpsFrames++;
    if (this._fpsAccum >= 0.5) {
      this.currentFps = Math.round(this._fpsFrames / this._fpsAccum);
      this.currentFrameMs = Number(((this._fpsAccum / this._fpsFrames) * 1000).toFixed(1));
      this._fpsAccum = 0;
      this._fpsFrames = 0;

      if (this.dynamicScalingEnabled) {
        if (this.currentFps < 50) {
          this._lowFpsTimer += 0.5;
          this._highFpsTimer = 0;
          if (this._lowFpsTimer >= 2.0 && this.renderScale > 0.65) {
            this.renderScale = Math.max(0.65, Number((this.renderScale - 0.1).toFixed(2)));
            this._lowFpsTimer = 0;
            this._applyPixelRatio();
          }
        } else if (this.currentFps >= 57) {
          this._highFpsTimer += 0.5;
          this._lowFpsTimer = 0;
          if (this._highFpsTimer >= 3.0 && this.renderScale < 1.0) {
            this.renderScale = Math.min(1.0, Number((this.renderScale + 0.1).toFixed(2)));
            this._highFpsTimer = 0;
            this._applyPixelRatio();
          }
        } else {
          this._lowFpsTimer = 0;
          this._highFpsTimer = 0;
        }
      }
    }
  }

  getMetrics() {
    const render = this.renderer?.info?.render;
    const mem = this.renderer?.info?.memory;
    return {
      fps: this.currentFps,
      frameMs: this.currentFrameMs,
      drawCalls: render?.calls || 0,
      triangles: render?.triangles || 0,
      geometries: mem?.geometries || 0,
      textures: mem?.textures || 0,
      renderScale: this.renderScale,
      tier: this.tier,
    };
  }

  dispose() {
    if (this.csm) {
      this.csm.dispose();
      this.csm = null;
    }
    this.registeredMaterials.clear();
  }
}
