import { useCallback, useEffect, useRef, useState } from 'react';
import { decodeTrackCode, encodeTrackCode, safeGetItem, safeSetItem } from '../utils/storage';
import {
  addConstructPiece,
  autoDecorateCity,
  clearConstructs,
  createAsphaltState,
  findConstructNear,
  generateProceduralTrack,
  getStackHeightAt,
  loadBlueprint,
  removeConstructNear,
  resolveCarCollision,
  respawnCar,
  smoothRoadPoints,
  snapCoord,
  snapToRoadEndpoint,
  stepAsphaltWorld,
  stepInteractiveObjects,
  undoConstructPiece,
  validatePiecePlacement,
} from '../utils/drawCarModes';
import { SIM_CONFIG } from '../config/gameConfig';
import { detectDefaultQualityTier } from '../graphics/GraphicsManager';
import { sanitizePieceList } from '../utils/pieceSanitizer';
import {
  STARTER_BLUEPRINTS,
  deleteSaveSlot,
  listSaveSlots,
  loadBlueprintFromStorage,
  loadSlotFromStorage,
  saveBlueprintToStorage,
  saveSlotToStorage,
} from '../utils/drawCarCityPresets';
import { DrawCarArena3D } from '../utils/drawCarArena3D';
import { WORLD_LANDMARKS_META } from '../graphics/WorldLandmarks';
import { getTerrainHeightAt } from '../utils/terrain';
import { sounds } from '../utils/audio';
import { useGameKeyboard, useInputMode } from '../utils/useInputMode';
import './DrawCarPlayScreen.css';

const TOOL_TABS = {
  roads: [
    { id: 'road', label: 'DRAW ROAD', icon: '✏️' },
    { id: 'ramp', label: 'RAMP', icon: '📐' },
    { id: 'bridge', label: 'BRIDGE', icon: '🌉' },
    { id: 'boost', label: 'BOOST', icon: '⚡' },
    { id: 'loop', label: '360° LOOP', icon: '🌀' },
    { id: 'tunnel', label: 'TUNNEL', icon: '🚇' },
  ],
  city: [
    { id: 'skyscraper', label: 'SKYSCRAPER', icon: '🏢' },
    { id: 'helipad', label: 'HELIPAD', icon: '🚁' },
    { id: 'tower', label: 'SPIRE TOWER', icon: '🗼' },
    { id: 'plaza', label: 'CITY PLAZA', icon: '🏛' },
    { id: 'park', label: 'NATURE PARK', icon: '🌲' },
    { id: 'fountain', label: 'FOUNTAIN', icon: '⛲' },
    { id: 'streetlight', label: 'STREETLIGHT', icon: '💡' },
    { id: 'grandstand', label: 'GRANDSTAND', icon: '🏟' },
    { id: 'paddock', label: 'PADDOCK TENT', icon: '⛺' },
  ],
  stunts: [
    { id: 'megaramp', label: 'MEGA RAMP', icon: '🚀' },
    { id: 'jumppad', label: 'JUMP PAD', icon: '💨' },
    { id: 'sweeper', label: 'SWEEPER', icon: '🔄' },
    { id: 'ring', label: 'SKY RING', icon: '⭕' },
    { id: 'crate', label: 'BARREL STACK', icon: '🛢' },
    { id: 'barrier', label: 'BARRIER', icon: '🚧' },
    { id: 'startline', label: 'START/FINISH', icon: '🏁' },
    { id: 'checkpoint', label: 'CHECKPOINT', icon: '🚩' },
  ],
};

const TOOL_HINTS = {
  road: '✏️ Drag on the floor to draw a 3D road (or tap Templates for a starter city!)',
  ramp: '📐 Tap anywhere to place a Launch Ramp — tap ↻ Rotate to aim it',
  bridge: '🌉 Tap anywhere to place an Elevated Bridge',
  boost: '⚡ Tap anywhere to place a Nitro Boost Strip',
  loop: '🌀 Tap anywhere to place a 360° Stunt Loop',
  tunnel: '🚇 Tap anywhere to place a Concrete Highway Tunnel',
  skyscraper: '🏢 Tap anywhere to build a Glass Skyscraper',
  helipad: '🚁 Tap anywhere to place a Helipad Skyscraper (land on top!)',
  megaramp: '🚀 Tap anywhere to place a 16m Mega Launch Ramp',
  jumppad: '💨 Tap anywhere to place a Vertical Air Jump Pad (+250 pts)',
  sweeper: '🔄 Tap anywhere to place a Spinning Stunt Sweeper Hazard',
  tower: '🗼 Tap anywhere to build a Spire Tower',
  plaza: '🏛 Tap anywhere to place a City Plaza',
  park: '🌲 Tap anywhere to place a Pine Nature Park',
  fountain: '⛲ Tap anywhere to place a Water Fountain Plaza',
  streetlight: '💡 Tap anywhere to place a City Streetlight',
  grandstand: '🏟 Tap anywhere to place a Stadium Grandstand',
  paddock: '⛺ Tap anywhere to place a Racing Paddock Tent Cluster',
  ring: '⭕ Tap anywhere to place a Sky Jump Ring (+500 pts)',
  crate: '📦 Tap anywhere to place Smashable Crates (+150 pts)',
  barrier: '🚧 Tap anywhere to place a Concrete Highway Barrier',
  startline: '🏁 Place a Start/Finish Gate to time laps and race your Ghost!',
  checkpoint: '🚩 Place Checkpoints along your track before crossing Start/Finish',
  pan: '✋ Drag anywhere to move the camera across your city',
  pick: '💉 Tap any placed piece (or Alt+Click) to clone its type, height & angle',
  erase: '🧹 Tap any road, building, or ramp to erase it',
};

export default function DrawCarPlayScreen({
  carProfile,
  paintId,
  playerName = 'You',
  opponentName = '🤖 CYBER BOT',
  isHost = true,
  isOnline = false,
  packetListenerRef = null,
  onSendPacket = null,
  onBackToDraw,
}) {
  const hostRef = useRef(null);
  const arenaRef = useRef(null);
  const rapierRef = useRef(null);
  const debugPhysicsRef = useRef(false);
  const minimapRef = useRef(null);
  const stateRef = useRef(createAsphaltState(carProfile, paintId));
  const oppRef = useRef({
    x: isHost ? 6 : -6,
    y: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    boosting: false,
    paintId: isHost ? 'crimson' : 'cobalt',
  });
  const inputRef = useRef({
    forward: false,
    backward: false,
    left: false,
    right: false,
    boost: false,
    moveX: 0,
    moveY: 0,
  });
  const knobRef = useRef(null);
  const joyDragRef = useRef({ active: false, cx: 0, cy: 0 });
  const buildModeRef = useRef(false);
  const photoModeRef = useRef(false);
  const photoDragRef = useRef({ active: false, lx: 0, ly: 0 });
  const walkModeRef = useRef(false);
  const walkerRef = useRef({ x: 0, y: 0, z: 0, vy: 0, yaw: 0, speed: 0, grounded: true });
  const buildToolRef = useRef('road');
  const buildHeightRef = useRef(0);
  const yawStepRef = useRef(0);
  const snapRef = useRef(true);
  const allowStackRef = useRef(false);
  const drawPtsRef = useRef([]);
  const drawingRef = useRef(false);
  const lineBrushRef = useRef({ active: false, lx: 0, lz: 0 });
  const panDragRef = useRef({ active: false, mode: 'pan', lx: 0, ly: 0 });
  const flyKeysRef = useRef({ w: false, s: false, a: false, d: false, q: false, e: false, shift: false, ctrl: false });
  const driftRef = useRef({ charge: 0, tier: 0 });
  const driftBoostRef = useRef(0);
  const comboRef = useRef({ mult: 1, timer: 0 });

  const [buildMode, setBuildMode] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [walkMode, setWalkMode] = useState(false);
  const [photoFov, setPhotoFov] = useState(50);
  const [underglow, setUnderglow] = useState(true);
  const [musicOn, setMusicOn] = useState(() => sounds.isMusicEnabled());
  const [activeTab, setActiveTab] = useState('roads');
  const [buildTool, setBuildTool] = useState('road');
  const [roadWidth, setRoadWidth] = useState(6.4);
  const roadWidthRef = useRef(6.4);
  const [smoothRoads, setSmoothRoads] = useState(true);
  const smoothRoadsRef = useRef(true);
  const [buildHeight, setBuildHeight] = useState(0);
  const [yawDeg, setYawDeg] = useState(0);
  const [snapGrid, setSnapGrid] = useState(true);
  const [allowStack, setAllowStack] = useState(false);
  const [mirrorX, setMirrorX] = useState(false);
  const mirrorXRef = useRef(false);
  const [pieceScale, setPieceScale] = useState(1);
  const pieceScaleRef = useRef(1);
  const redoStackRef = useRef([]);
  const [timeOfDay, setTimeOfDay] = useState('noon');
  const [dayNightSpeed, setDayNightSpeed] = useState(0);
  const [weather, setWeather] = useState('clear');
  const [roadTheme, setRoadTheme] = useState('asphalt');
  const [quality, setQuality] = useState(() => safeGetItem('dc_quality_tier') || detectDefaultQualityTier());
  const [reduceMotion, setReduceMotion] = useState(() => safeGetItem('dc_reduce_motion') === 'true');
  const [showTutorial, setShowTutorial] = useState(() => safeGetItem('dc_seen_tutorial') !== '1');
  const [saveSlots, setSaveSlots] = useState(() => listSaveSlots());
  const [showStats, setShowStats] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showCommunity, setShowCommunity] = useState(false);
  const [communityTracks, setCommunityTracks] = useState([]);
  const [showSettings, setShowSettings] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [perfStats, setPerfStats] = useState({
    fps: 60,
    frameMs: 16.7,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    renderScale: 1,
    tier: 'high',
  });
  const [placeStatus, setPlaceStatus] = useState({ valid: true, reason: '' });
  const [cleanHud, setCleanHud] = useState(false);
  const [toast, setToast] = useState('');
  const { isLaptop } = useInputMode();
  const [hud, setHud] = useState({
    speed: 0,
    nitro: 100,
    distance: 0,
    topSpeed: 0,
    stuntScore: 0,
    lastStuntLabel: '',
    pieceCount: 0,
    lapMs: 0,
    bestLapMs: 0,
  });

  useEffect(() => {
    buildModeRef.current = buildMode;
    if (!buildMode) {
      arenaRef.current?.setGhostPreview(null);
      rapierRef.current?.syncConstructs(stateRef.current.constructs);
      const p = stateRef.current.player;
      const trapped = !validatePiecePlacement(stateRef.current.constructs, {
        type: 'crate',
        x: p.x,
        y: p.y + 0.2,
        z: p.z,
      }).valid;
      if (trapped) {
        respawnCar(stateRef.current);
        rapierRef.current?.respawn(stateRef.current.player.x, stateRef.current.player.y + 1.1, stateRef.current.player.z, 0);
        showToast('Moved car clear of placed structure');
      }
    }
  }, [buildMode]);

  useEffect(() => {
    photoModeRef.current = photoMode;
    photoDragRef.current.active = false;
    if (photoMode) sounds.stopCarAudio();
  }, [photoMode]);

  useEffect(() => {
    walkModeRef.current = walkMode;
    if (walkMode) sounds.stopCarAudio();
  }, [walkMode]);

  useEffect(() => {
    buildToolRef.current = buildTool;
    if (buildTool === 'road' || buildTool === 'pan' || buildTool === 'erase' || buildTool === 'pick') {
      arenaRef.current?.setGhostPreview(null);
    }
  }, [buildTool]);

  useEffect(() => {
    buildHeightRef.current = buildHeight;
  }, [buildHeight]);

  useEffect(() => {
    yawStepRef.current = (yawDeg * Math.PI) / 180;
  }, [yawDeg]);

  useEffect(() => {
    snapRef.current = snapGrid;
  }, [snapGrid]);

  useEffect(() => {
    allowStackRef.current = allowStack;
  }, [allowStack]);

  useEffect(() => {
    mirrorXRef.current = mirrorX;
  }, [mirrorX]);

  useEffect(() => {
    pieceScaleRef.current = pieceScale;
  }, [pieceScale]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2000);
  };

  const onExtraKey = useCallback((e, k) => {
    if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
      setShowHelp((h) => !h);
      return;
    }
    if (e.key === 'Escape') {
      setShowHelp(false);
      setShowSettings(false);
      return;
    }
    if (e.key === 'F3') {
      e.preventDefault();
      setShowStats((s) => !s);
      return;
    }
    if (e.key === 'F4') {
      e.preventDefault();
      debugPhysicsRef.current = !debugPhysicsRef.current;
      showToast(`Physics Debug: ${debugPhysicsRef.current ? 'ON' : 'OFF'}`);
      return;
    }
    if (k === 'p') {
      setPhotoMode((pm) => !pm);
      setShowSettings(false);
      return;
    }
    if (k === 'f' && !buildModeRef.current && !photoModeRef.current) {
      if (walkModeRef.current) {
        setWalkMode(false);
        sounds.playPop();
        showToast('Entered Car');
      } else {
        const p = stateRef.current.player;
        if (p.speed > 9) {
          showToast('Slow down to exit car!');
          return;
        }
        walkerRef.current = {
          x: p.x - Math.cos(p.yaw) * 2.4,
          y: p.y,
          z: p.z + Math.sin(p.yaw) * 2.4,
          vy: 0,
          yaw: p.yaw,
          speed: 0,
          grounded: true,
        };
        setWalkMode(true);
        sounds.stopCarAudio();
        sounds.playPop();
        showToast('On Foot (WASD Walk · Shift Sprint · Space Jump · F Enter)');
      }
      return;
    }
    if (e.code === 'Space' && walkModeRef.current && walkerRef.current.grounded) {
      e.preventDefault();
      walkerRef.current.vy = 8.2;
      walkerRef.current.grounded = false;
      sounds.playPop();
      return;
    }
    if (e.key === 'Escape' && photoModeRef.current) {
      setPhotoMode(false);
      return;
    }
    if (k === 'b' || e.key === 'Enter') {
      setPhotoMode(false);
      setBuildMode((m) => !m);
      return;
    }
    if (k === 'h') {
      setCleanHud((c) => !c);
      return;
    }
    if (k === 'c' && !buildModeRef.current) {
      const m = arenaRef.current?.cycleDriveCam();
      sounds.playClick();
      if (m) showToast(`Camera: ${m.toUpperCase()}`);
      return;
    }
    if (k === 'r') {
      if (photoModeRef.current) {
        sounds.stopCarAudio();
      sounds.stopMusic();
      } else if (buildModeRef.current) {
        setYawDeg((d) => (d + (e.shiftKey ? 15 : 90)) % 360);
      } else {
        respawnCar(stateRef.current);
        rapierRef.current?.respawn(stateRef.current.player.x, stateRef.current.player.y + 1.1, stateRef.current.player.z, 0);
        sounds.playClick();
        showToast('Respawned');
      }
      return;
    }
    if (buildModeRef.current) {
      if (k === 'i') { setBuildTool('pick'); sounds.playClick(); return; }
      if (k === 'm') {
        setMirrorX((m) => {
          showToast(`🪞 Mirror X: ${!m ? 'ON' : 'OFF'}`);
          return !m;
        });
        sounds.playClick();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'undo' });
        else {
          const popped = undoConstructPiece(stateRef.current);
          if (popped) {
            const { id, ...clean } = popped;
            redoStackRef.current.push(clean);
          }
        }
        sounds.playClick();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault();
        const nextPiece = redoStackRef.current.pop();
        if (nextPiece) {
          if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'add', piece: nextPiece });
          else addConstructPiece(stateRef.current, nextPiece);
          sounds.playClick();
        }
        return;
      }
      if (e.key === 'PageUp') setBuildHeight((h) => Math.min(80, Number((h + 0.5).toFixed(1))));
      if (e.key === 'PageDown') setBuildHeight((h) => Math.max(0, Number((h - 0.5).toFixed(1))));
      if (k === '1') arenaRef.current?.setBuildAnglePreset('top');
      if (k === '2') arenaRef.current?.setBuildAnglePreset('iso');
      if (k === '3') arenaRef.current?.setBuildAnglePreset('street');
      if (e.key === 'Home') arenaRef.current?.frameCity(stateRef.current.constructs);
    }
  }, []);

  // Track WASD + Q/E for smooth free-fly build camera
  useEffect(() => {
    const onKey = (down) => (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      const fk = flyKeysRef.current;
      if (k === 'w' || e.key === 'ArrowUp') fk.w = down;
      if (k === 's' || e.key === 'ArrowDown') fk.s = down;
      if (k === 'a' || e.key === 'ArrowLeft') fk.a = down;
      if (k === 'd' || e.key === 'ArrowRight') fk.d = down;
      if (k === 'q') fk.q = down;
      if (k === 'e') fk.e = down;
      fk.shift = e.shiftKey;
      fk.ctrl = e.ctrlKey;
    };
    const kd = onKey(true);
    const ku = onKey(false);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);

  useGameKeyboard(inputRef, { spaceField: 'boost', shiftField: 'boost', onExtraKey });

  useEffect(() => {
    if (!isOnline || !packetListenerRef) return undefined;
    // Share our drawn car profile with the friend immediately
    onSendPacket?.({ type: 'DRAWCAR_CAR_PROFILE', carProfile, paintId });

    packetListenerRef.current = (msg) => {
      if (msg.type === 'DRAWCAR_OPP_PROFILE') {
        oppRef.current.carProfile = msg.carProfile || oppRef.current.carProfile;
        oppRef.current.paintId = msg.paintId || oppRef.current.paintId;
      } else if (msg.type === 'DRAWCAR_WORLD_SNAPSHOT') {
        const st = stateRef.current;
        clearConstructs(st);
        for (const piece of msg.pieces || []) {
          addConstructPiece(st, piece);
        }
      } else if (msg.type === 'DRAWCAR_OPP_POS') {
        Object.assign(oppRef.current, {
          x: msg.x ?? oppRef.current.x,
          y: msg.y ?? oppRef.current.y,
          z: msg.z ?? oppRef.current.z,
          vx: msg.vx ?? 0,
          vz: msg.vz ?? 0,
          yaw: msg.yaw ?? oppRef.current.yaw,
          speed: msg.speed ?? 0,
          boosting: Boolean(msg.boosting),
          paintId: msg.paintId || oppRef.current.paintId,
          lastPacketAt: performance.now(),
        });
      } else if (msg.type === 'DRAWCAR_OPP_CONSTRUCT') {
        const st = stateRef.current;
        if (msg.action === 'add' && msg.piece) {
          if (!st.constructs.some((c) => c.id === msg.piece.id)) {
            addConstructPiece(st, msg.piece);
          }
        } else if (msg.action === 'clear') {
          clearConstructs(st);
        } else if (msg.action === 'undo') {
          undoConstructPiece(st);
        } else if (msg.action === 'remove' && msg.id != null) {
          st.constructs = st.constructs.filter((c) => c.id !== msg.id);
        }
      } else if (msg.type === 'PARTNER_DISCONNECTED') {
        showToast(msg.message || 'Partner disconnected — waiting for reconnect…');
      } else if (msg.type === 'PARTNER_RECONNECTED') {
        showToast('Partner reconnected!');
      }
    };
    return () => {
      if (packetListenerRef) packetListenerRef.current = null;
    };
  }, [isOnline, packetListenerRef, carProfile, paintId, onSendPacket]);

  useEffect(() => {
    if (!hostRef.current) return undefined;
    const arena = new DrawCarArena3D(hostRef.current);
    arena.setReduceMotion(safeGetItem('dc_reduce_motion') === 'true');
    arenaRef.current = arena;
    if (!isOnline && stateRef.current.constructs.length === 0) {
      loadBlueprint(stateRef.current, STARTER_BLUEPRINTS.overdrive.pieces);
    }
    const onResize = () => arena.resize();
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let lastNet = 0;
    let lastHud = 0;
    let fpsFrames = 0;
    let fpsTimer = lastTime;
    const prevHud = { speed: -1, nitro: -1, stuntScore: -1, lastStuntLabel: '', pieceCount: -1 };

    const loop = (now) => {
      rafId = requestAnimationFrame(loop);
      const rawDt = Math.min(SIM_CONFIG.maxFrameDt, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const st = stateRef.current;

      if (photoModeRef.current) {
        sounds.stopCarAudio();
      } else if (buildModeRef.current) {
        sounds.stopCarAudio();
        const fk = flyKeysRef.current;
        const fwd = (fk.w ? 1 : 0) - (fk.s ? 1 : 0);
        const right = (fk.d ? 1 : 0) - (fk.a ? 1 : 0);
        const up = (fk.e ? 1 : 0) - (fk.q ? 1 : 0);
        if (fwd !== 0 || right !== 0 || up !== 0) {
          const mult = fk.shift ? 2.5 : fk.ctrl ? 0.35 : 1;
          arena.flyBuildCamera(fwd, right, up, rawDt, mult);
        }
      } else if (walkModeRef.current) {
        sounds.stopCarAudio();
        const w = walkerRef.current;
        const inp = inputRef.current;
        const turn = (inp.right ? 1 : 0) - (inp.left ? 1 : 0) + (inp.moveX || 0);
        w.yaw -= turn * 2.8 * rawDt;
        const move = (inp.forward ? 1 : 0) - (inp.backward ? 1 : 0) - (inp.moveY || 0);
        const maxSpd = inp.boost ? 12.0 : 6.6;
        w.speed = Math.min(1, Math.abs(move)) * maxSpd;
        const fwdX = -Math.sin(w.yaw);
        const fwdZ = -Math.cos(w.yaw);
        w.x += fwdX * Math.max(-1, Math.min(1, move)) * maxSpd * rawDt;
        w.z += fwdZ * Math.max(-1, Math.min(1, move)) * maxSpd * rawDt;
        if (inp.jump && w.grounded) {
          w.vy = 8.4;
          w.grounded = false;
          sounds.playPop();
        }
        w.vy -= 22 * rawDt;
        w.y += w.vy * rawDt;
        const groundY = Math.max(0, getTerrainHeightAt(w.x, w.z));
        if (w.y <= groundY) {
          w.y = groundY;
          w.vy = 0;
          w.grounded = true;
        }
        const star = arena.checkWorldStars(w.x, w.y, w.z);
        if (star) {
          st.stuntScore += 500;
          st.player.nitro = Math.min(100, st.player.nitro + 35);
          sounds.playSparkle();
          arena.triggerImpactVfx(star.x, star.y, star.z, '#fde047', 16);
          if (star.totalCollected === star.totalStars) arena.triggerFireworks();
          showToast(`⭐ ${star.label} (${star.totalCollected}/${star.totalStars}) +500!`);
        }
      } else {
        if (comboRef.current.timer > 0) {
          comboRef.current.timer = Math.max(0, comboRef.current.timer - rawDt);
          if (comboRef.current.timer === 0) comboRef.current.mult = 1;
        }
        // Drift charge & Mini-Turbo release
        const isDrifting = st.player.grounded && st.player.speed > 10 && Math.abs(inputRef.current.steer || 0) > 0.25 && inputRef.current.brake;
        if (isDrifting) {
          driftRef.current.charge += rawDt;
          const c = driftRef.current.charge;
          const tier = c >= 1.55 ? 3 : c >= 0.95 ? 2 : c >= 0.4 ? 1 : 0;
          driftRef.current.tier = tier;
          if (tier > 0 && Math.random() < 0.22) {
            const col = tier === 3 ? '#c084fc' : tier === 2 ? '#fb923c' : '#38bdf8';
            arena.triggerImpactVfx(st.player.x, st.player.y + 0.15, st.player.z, col, 2);
          }
        } else if (driftRef.current.tier > 0) {
          const tier = driftRef.current.tier;
          driftBoostRef.current = 0.45 * tier;
          comboRef.current.mult = Math.min(5, comboRef.current.mult + 1);
          comboRef.current.timer = 4.5;
          st.player.nitro = Math.min(100, st.player.nitro + 12 * tier);
          st.stuntScore += 45 * tier * comboRef.current.mult;
          arena.triggerShake(0.16 + tier * 0.06);
          arena.triggerImpactVfx(
            st.player.x,
            st.player.y + 0.2,
            st.player.z,
            tier === 3 ? '#c084fc' : tier === 2 ? '#fb923c' : '#38bdf8',
            12
          );
          sounds.playLockIn();
          showToast(tier === 3 ? '🟣 ULTRA DRIFT BOOST!' : tier === 2 ? '🟠 SUPER DRIFT BOOST!' : '🔵 DRIFT BOOST!');
          driftRef.current = { charge: 0, tier: 0 };
        } else {
          driftRef.current.charge = Math.max(0, driftRef.current.charge - rawDt * 2);
        }

        let stepInput = inputRef.current;
        if (driftBoostRef.current > 0) {
          driftBoostRef.current = Math.max(0, driftBoostRef.current - rawDt);
          stepInput = { ...inputRef.current, boost: true, throttle: Math.max(0.85, inputRef.current.throttle) };
        }

        accumulator += rawDt;
        while (accumulator >= SIM_CONFIG.fixedDt) {
          let events = [];
          if (rapierRef.current) {
            rapierRef.current.step(stepInput, SIM_CONFIG.fixedDt, st, oppRef.current);
            events = stepInteractiveObjects(st, SIM_CONFIG.fixedDt);
          } else {
            const res = stepAsphaltWorld(st, stepInput, SIM_CONFIG.fixedDt);
            events = res.events;
            resolveCarCollision(st, oppRef.current);
          }
          for (const ev of events) {
            if (ev.type === 'boost_pad' || ev.type === 'ramp_launch' || ev.type === 'ring_bonus' || ev.type === 'loop_complete' || ev.type === 'lap_complete') {
              sounds.playLockIn();
              if (ev.type === 'ramp_launch' || ev.type === 'ring_bonus' || ev.type === 'loop_complete') {
                const prevMult = comboRef.current.mult;
                comboRef.current.mult = Math.min(5, prevMult + 1);
                comboRef.current.timer = 4.5;
                st.stuntScore += 25 * (comboRef.current.mult - 1);
                if (prevMult < 5 && comboRef.current.mult === 5) arena.triggerFireworks();
              }
              if (ev.type === 'lap_complete') arena.triggerFireworks();
              if (ev.type === 'ramp_launch' || ev.type === 'loop_complete') arena.triggerShake(0.28);
            } else if (ev.type === 'smash_bonus' || ev.type === 'checkpoint' || ev.type === 'lap_start') {
              sounds.playClick();
              if (ev.type === 'smash_bonus') {
                comboRef.current.mult = Math.min(5, comboRef.current.mult + 1);
                comboRef.current.timer = 4.5;
                st.stuntScore += 20 * (comboRef.current.mult - 1);
                arena.triggerShake(0.24);
                arena.triggerImpactVfx(st.player.x, st.player.y, st.player.z, '#fbbf24', 10);
                sounds.playCrash(0.65);
              }
            } else if (ev.type === 'land') {
              arena.triggerShake(0.32);
              arena.triggerImpactVfx(st.player.x, st.player.y, st.player.z, '#fde047', 8);
              sounds.playCrash(0.5);
            }
          }
          accumulator -= SIM_CONFIG.fixedDt;
        }
        const star = arena.checkWorldStars(st.player.x, st.player.y, st.player.z);
        if (star) {
          st.stuntScore += 500;
          st.player.nitro = Math.min(100, st.player.nitro + 35);
          sounds.playSparkle();
          arena.triggerImpactVfx(star.x, star.y, star.z, '#fde047', 16);
          if (star.totalCollected === star.totalStars) arena.triggerFireworks();
          showToast(`⭐ ${star.label} (${star.totalCollected}/${star.totalStars}) +500!`);
        }
      }

      if (!isOnline) {
        // Friendly Bot Rival cruising around the city ring in solo mode
        const t = now * 0.00055;
        const r = 34;
        oppRef.current.x = Math.cos(t) * r;
        oppRef.current.z = Math.sin(t) * r;
        oppRef.current.vx = -Math.sin(t) * r * 0.00055 * 1000;
        oppRef.current.vz = Math.cos(t) * r * 0.00055 * 1000;
        oppRef.current.yaw = -t;
        oppRef.current.speed = 14;
        oppRef.current.boosting = Math.sin(t * 2) > 0.65;
      } else if (now - lastNet > 45) {
        lastNet = now;
        const p = st.player;
        onSendPacket?.({
          type: 'DRAWCAR_POS',
          t: now,
          x: Number(p.x.toFixed(2)),
          y: Number(p.y.toFixed(2)),
          z: Number(p.z.toFixed(2)),
          vx: Number(p.vx.toFixed(2)),
          vz: Number(p.vz.toFixed(2)),
          yaw: Number(p.yaw.toFixed(2)),
          speed: Number(p.speed.toFixed(1)),
          boosting: Boolean(p.boosting),
          paintId,
        });
      }

      if (now - lastHud >= 1000 / SIM_CONFIG.hudHz) {
        lastHud = now;
        const p = st.player;
        const gear = Math.min(5, Math.max(1, Math.floor((Math.min(1, p.speed / 34)) * 4.99) + 1));
        const nextHud = {
          speed: Math.round(p.speed * 4.5),
          gear,
          driftTier: driftRef.current.tier,
          comboMult: comboRef.current.mult,
          nitro: Math.round(p.nitro),
          distance: Math.round(st.distance),
          topSpeed: st.topSpeed,
          stuntScore: st.stuntScore,
          lastStuntLabel: st.lastStuntLabel,
          pieceCount: st.constructs.length,
          lapMs: st.race?.active ? Math.round((st.time - st.race.lapStartTime) * 1000) : 0,
          bestLapMs: st.race?.bestLapMs || 0,
        };
        if (
          nextHud.speed !== prevHud.speed ||
          nextHud.gear !== prevHud.gear ||
          nextHud.driftTier !== prevHud.driftTier ||
          nextHud.comboMult !== prevHud.comboMult ||
          nextHud.nitro !== prevHud.nitro ||
          nextHud.stuntScore !== prevHud.stuntScore ||
          nextHud.lastStuntLabel !== prevHud.lastStuntLabel ||
          nextHud.pieceCount !== prevHud.pieceCount ||
          Math.floor(nextHud.lapMs / 100) !== Math.floor((prevHud.lapMs || 0) / 100) ||
          nextHud.bestLapMs !== prevHud.bestLapMs
        ) {
          Object.assign(prevHud, nextHud);
          setHud(nextHud);
        }

        // Render compact 10 Hz Mini-Map
        const mm = minimapRef.current;
        if (mm) {
          const ctx = mm.getContext('2d');
          const w = mm.width;
          const h = mm.height;
          ctx.clearRect(0, 0, w, h);
          const scale = 0.65;
          const cx = w * 0.5;
          const cy = h * 0.5;

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.lineWidth = 2;
          for (const c of st.constructs) {
            if (c.type === 'road' && Array.isArray(c.points) && c.points.length >= 2) {
              ctx.beginPath();
              c.points.forEach((pt, idx) => {
                const mx = cx + (pt.x - p.x) * scale;
                const my = cy + (pt.z - p.z) * scale;
                if (idx === 0) ctx.moveTo(mx, my);
                else ctx.lineTo(mx, my);
              });
              ctx.stroke();
            } else if (typeof c.x === 'number' && typeof c.z === 'number') {
              ctx.fillStyle = c.type === 'skyscraper' || c.type === 'tower' ? '#64748b' : '#38bdf8';
              ctx.fillRect(cx + (c.x - p.x) * scale - 2, cy + (c.z - p.z) * scale - 2, 4, 4);
            }
          }

          // World Landmark compass dots (clamped to mini-map edge)
          for (const lm of WORLD_LANDMARKS_META) {
            const lx = Math.max(5, Math.min(w - 5, cx + (lm.x - p.x) * scale));
            const lz = Math.max(5, Math.min(h - 5, cy + (lm.z - p.z) * scale));
            ctx.fillStyle = lm.color;
            ctx.beginPath();
            ctx.arc(lx, lz, 2.6, 0, Math.PI * 2);
            ctx.fill();
          }

          // Opponent dot
          const ox = cx + ((oppRef.current.x || 0) - p.x) * scale;
          const oz = cy + ((oppRef.current.z || 0) - p.z) * scale;
          ctx.fillStyle = '#fb7185';
          ctx.beginPath();
          ctx.arc(Math.max(4, Math.min(w - 4, ox)), Math.max(4, Math.min(h - 4, oz)), 3.5, 0, Math.PI * 2);
          ctx.fill();

          // Player directional arrow at center
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(-p.yaw);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(0, -5);
          ctx.lineTo(4, 4);
          ctx.lineTo(-4, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      fpsFrames++;
      if (now - fpsTimer >= 500) {
        fpsFrames = 0;
        fpsTimer = now;
        const stats = arena.getStats();
        setPerfStats(stats);
      }

      const debugBuffers = debugPhysicsRef.current && rapierRef.current ? rapierRef.current.getDebugBuffers() : null;
      arena.renderState(st, {
        buildMode: buildModeRef.current,
        photoMode: photoModeRef.current,
        walkMode: walkModeRef.current,
        walker: walkerRef.current,
        opponent: oppRef.current,
        dt: rawDt,
        debugBuffers,
      });
      if (!buildModeRef.current && !photoModeRef.current && !walkModeRef.current) {
        const slipping = Boolean(
          st.player.grounded &&
          st.player.speed > 10 &&
          (Math.abs(st.player.steer || 0) > 0.35 || inputRef.current.brake)
        );
        sounds.updateCarAudio({ speed: st.player.speed, boosting: st.player.boosting, active: true, slipping });
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      rapierRef.current?.dispose();
      rapierRef.current = null;
      sounds.stopCarAudio();
      sounds.stopMusic();
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      arena.dispose();
      arenaRef.current = null;
    };
  }, []);

  // Lazy-load Rapier3D physics only when driving starts
  useEffect(() => {
    if (buildMode || rapierRef.current) return undefined;
    let cancelled = false;
    import('../physics/rapierWorld')
      .then(async ({ initRapier, RapierVehicleWorld }) => {
        await initRapier();
        if (cancelled || rapierRef.current) return;
        const rw = new RapierVehicleWorld(carProfile);
        rw.syncConstructs(stateRef.current.constructs);
        rapierRef.current = rw;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [buildMode, carProfile]);

  const makePieceAt = (tool, x, z) => {
    const sx = snapRef.current ? snapCoord(x, 4) : x;
    const sz = snapRef.current ? snapCoord(z, 4) : z;
    const stackY = allowStackRef.current ? getStackHeightAt(stateRef.current.constructs, sx, sz) : 0;
    const elevY = stackY + buildHeightRef.current;
    const yaw = yawStepRef.current;
    const sc = pieceScaleRef.current || 1;
    const scaleProps = () => {
      if (sc === 1) return {};
      if (tool === 'skyscraper') return { width: Number((10 * sc).toFixed(1)), depth: Number((10 * sc).toFixed(1)), height: Number((34 * sc).toFixed(1)) };
      if (tool === 'helipad') return { width: Number((14 * sc).toFixed(1)), depth: Number((14 * sc).toFixed(1)), height: Number((38 * sc).toFixed(1)) };
      if (tool === 'tower') return { width: Number((9 * sc).toFixed(1)), depth: Number((9 * sc).toFixed(1)), height: Number((40 * sc).toFixed(1)) };
      if (tool === 'ramp') return { width: Number((5.5 * sc).toFixed(1)), length: Number((10 * sc).toFixed(1)), height: Number((3.4 * sc).toFixed(1)) };
      if (tool === 'megaramp') return { width: Number((9 * sc).toFixed(1)), length: Number((16 * sc).toFixed(1)), height: Number((6.2 * sc).toFixed(1)) };
      if (tool === 'loop') return { radius: Number((9.5 * sc).toFixed(1)), width: Number((6 * sc).toFixed(1)) };
      return {};
    };

    if (tool === 'ring') {
      return { type: 'ring', x: sx, y: elevY + 5.5, z: sz, yaw };
    }
    if (tool === 'bridge') {
      return {
        type: 'bridge',
        x: sx,
        y: stackY,
        z: sz,
        yaw,
        height: buildHeightRef.current > 0 ? buildHeightRef.current : 3.2,
        ...(sc !== 1 ? { width: Number((5.5 * sc).toFixed(1)), length: Number((14 * sc).toFixed(1)) } : {}),
      };
    }
    return { type: tool, x: sx, y: elevY, z: sz, yaw, ...scaleProps() };
  };

  const onCanvasPointerDown = (e) => {
    if (photoMode && arenaRef.current) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      photoDragRef.current = { active: true, lx: e.clientX, ly: e.clientY };
      return;
    }
    if (!buildMode || !arenaRef.current) return;
    const tool = buildToolRef.current;

    if (e.button === 1 || (e.button === 2 && e.altKey)) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      panDragRef.current = { active: true, mode: 'orbit', lx: e.clientX, ly: e.clientY };
      return;
    }

    if (tool === 'pan' || e.button === 2) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      panDragRef.current = { active: true, mode: 'pan', lx: e.clientX, ly: e.clientY };
      return;
    }

    const elevY = buildHeightRef.current;
    const pt = arenaRef.current.screenToFloorPoint(e.clientX, e.clientY, elevY);
    if (!pt) return;

    const st = stateRef.current;

    if (tool === 'erase') {
      const removed = removeConstructNear(st, pt.x, pt.z, 8);
      if (removed) {
        if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'remove', id: removed.id });
        sounds.playClick();
        showToast('Piece erased');
      }
      return;
    }

    if (tool === 'pick' || e.altKey) {
      const found = findConstructNear(st.constructs, pt.x, pt.z, 10);
      if (found) {
        for (const [tabKey, list] of Object.entries(TOOL_TABS)) {
          if (list.some((item) => item.id === found.type)) {
            setActiveTab(tabKey);
            break;
          }
        }
        setBuildTool(found.type);
        setBuildHeight(Number((found.y || 0).toFixed(1)));
        const deg = ((Math.round(((found.yaw || 0) * 180) / Math.PI) % 360) + 360) % 360;
        setYawDeg(deg);
        sounds.playLockIn();
        showToast(`💉 Cloned ${found.type} (${Number((found.y || 0).toFixed(1))}m · ${deg}°)`);
      } else {
        showToast('No piece near cursor to clone');
      }
      return;
    }

    if (tool === 'road') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      drawingRef.current = true;
      const sx = snapRef.current ? snapCoord(pt.x, 2) : pt.x;
      const sz = snapRef.current ? snapCoord(pt.z, 2) : pt.z;
      const snapped = snapToRoadEndpoint(st.constructs, { x: sx, y: elevY + 0.16, z: sz }, 7.5);
      drawPtsRef.current = [snapped];
      arenaRef.current.setPreviewStroke(drawPtsRef.current);
    } else {
      const piece = makePieceAt(tool, pt.x, pt.z);
      const check = validatePiecePlacement(st.constructs, piece, { allowStack: allowStackRef.current });
      if (!check.valid) {
        showToast(`Blocked: ${check.reason}`);
        return;
      }
      if (isOnline) {
        onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'add', piece });
      } else {
        addConstructPiece(st, piece);
      }
      redoStackRef.current.length = 0;
      if (mirrorXRef.current && Math.abs(piece.x) >= 2) {
        const mir = { ...piece, x: -piece.x, yaw: -(piece.yaw || 0) };
        const mCheck = validatePiecePlacement(st.constructs, mir, { allowStack: allowStackRef.current });
        if (mCheck.valid) {
          if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'add', piece: mir });
          else addConstructPiece(st, mir);
        }
      }
      if (tool === 'barrier' || tool === 'streetlight' || tool === 'crate') {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        lineBrushRef.current = { active: true, lx: piece.x, lz: piece.z };
      }
      sounds.playClick();
    }
  };

  const onCanvasPointerMove = (e) => {
    if (photoMode && photoDragRef.current.active && arenaRef.current) {
      const dx = e.clientX - photoDragRef.current.lx;
      const dy = e.clientY - photoDragRef.current.ly;
      photoDragRef.current.lx = e.clientX;
      photoDragRef.current.ly = e.clientY;
      arenaRef.current.orbitPhotoCamera(-dx * 0.008, dy * 0.006);
      return;
    }
    if (!buildMode || !arenaRef.current) return;
    if (panDragRef.current.active) {
      const dx = e.clientX - panDragRef.current.lx;
      const dy = e.clientY - panDragRef.current.ly;
      panDragRef.current.lx = e.clientX;
      panDragRef.current.ly = e.clientY;
      if (panDragRef.current.mode === 'orbit') {
        arenaRef.current.orbitBuildCamera(-dx * 0.008, dy * 0.006);
      } else {
        arenaRef.current.panBuildCamera(-dx * 0.14, -dy * 0.14);
      }
      return;
    }

    const elevY = buildHeightRef.current;
    const pt = arenaRef.current.screenToFloorPoint(e.clientX, e.clientY, elevY);
    if (!pt) return;

    const tool = buildToolRef.current;
    if (tool === 'erase' || tool === 'pan' || tool === 'pick') return;
    if (tool === 'road') {
      if (!drawingRef.current) return;
      const pts = drawPtsRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.z - last.z) >= 2.2) {
        pts.push({ x: pt.x, y: elevY + 0.16, z: pt.z });
        arenaRef.current.setPreviewStroke(smoothRoadsRef.current ? smoothRoadPoints(pts) : pts);
      }
    } else {
      if (lineBrushRef.current.active && (tool === 'barrier' || tool === 'streetlight' || tool === 'crate')) {
        const spacing = tool === 'crate' ? 4.5 : 7.0;
        const dx = pt.x - lineBrushRef.current.lx;
        const dz = pt.z - lineBrushRef.current.lz;
        if (Math.hypot(dx, dz) >= spacing) {
          const piece = makePieceAt(tool, pt.x, pt.z);
          piece.yaw = Number(Math.atan2(-dx, -dz).toFixed(2));
          const check = validatePiecePlacement(stateRef.current.constructs, piece, { allowStack: allowStackRef.current });
          if (check.valid) {
            if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'add', piece });
            else addConstructPiece(stateRef.current, piece);
            lineBrushRef.current.lx = piece.x;
            lineBrushRef.current.lz = piece.z;
            sounds.playClick();
          }
        }
        return;
      }
      const piece = makePieceAt(tool, pt.x, pt.z);
      const check = validatePiecePlacement(stateRef.current.constructs, piece, { allowStack: allowStackRef.current });
      setPlaceStatus(check);
      arenaRef.current.setGhostPreview(piece, check.valid);
    }
  };

  const onCanvasPointerUp = () => {
    photoDragRef.current.active = false;
    panDragRef.current.active = false;
    lineBrushRef.current.active = false;
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pts = drawPtsRef.current;
    arenaRef.current?.setPreviewStroke([]);
    if (pts.length >= 2) {
      pts[pts.length - 1] = snapToRoadEndpoint(stateRef.current.constructs, pts[pts.length - 1], 7.5, pts);
      const finalPts = smoothRoadsRef.current ? smoothRoadPoints(pts) : pts;
      const road = { type: 'road', points: finalPts, width: roadWidthRef.current };
      if (isOnline) {
        onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'add', piece: road });
      } else {
        addConstructPiece(stateRef.current, road);
      }
      sounds.playLockIn();
    }
    drawPtsRef.current = [];
  };

  const onCanvasWheel = (e) => {
    if (photoMode && arenaRef.current) {
      arenaRef.current.zoomPhotoCamera(e.deltaY > 0 ? 0.1 : -0.1);
      return;
    }
    if (!buildMode || !arenaRef.current) return;
    if (e.altKey) {
      const step = e.deltaY > 0 ? -0.5 : 0.5;
      setBuildHeight((h) => Math.max(0, Math.min(80, Number((h + step).toFixed(1)))));
    } else {
      arenaRef.current.zoomBuildCamera(e.deltaY > 0 ? 0.12 : -0.12);
    }
  };

  const onJoyDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyDragRef.current = {
      active: true,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    };
  };

  const onJoyMove = (e) => {
    if (!joyDragRef.current.active) return;
    const dx = e.clientX - joyDragRef.current.cx;
    const dy = e.clientY - joyDragRef.current.cy;
    const maxR = 38;
    const clamped = Math.min(maxR, Math.hypot(dx, dy));
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    if (knobRef.current) {
      knobRef.current.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    }
    inputRef.current.moveX = kx / maxR;
    inputRef.current.moveY = -ky / maxR;
  };

  const onJoyUp = () => {
    joyDragRef.current.active = false;
    inputRef.current.moveX = 0;
    inputRef.current.moveY = 0;
    if (knobRef.current) {
      knobRef.current.style.transform = 'translate(-50%, -50%)';
    }
  };

  const bindBtn = (key) => ({
    onPointerDown: (e) => { e.preventDefault(); inputRef.current[key] = true; },
    onPointerUp: () => { inputRef.current[key] = false; },
    onPointerCancel: () => { inputRef.current[key] = false; },
    onPointerLeave: () => { inputRef.current[key] = false; },
  });

  const handleLoadStarter = (key) => {
    const bp = STARTER_BLUEPRINTS[key];
    if (!bp) return;
    if (isOnline) {
      onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'load_blueprint', pieces: bp.pieces });
    } else {
      loadBlueprint(stateRef.current, bp.pieces);
    }
    sounds.playLockIn();
    showToast(`Loaded "${bp.name}"!`);
  };

  const cycleTimeOfDay = () => {
    const order = ['day', 'sunset', 'night'];
    const next = order[(order.indexOf(timeOfDay) + 1) % order.length];
    setTimeOfDay(next);
    arenaRef.current?.setTimeOfDay(next);
    sounds.playClick();
  };

  const cycleQuality = () => {
    const order = ['high', 'medium', 'low'];
    const next = order[(order.indexOf(quality) + 1) % order.length];
    setQuality(next);
    arenaRef.current?.setQuality(next);
    sounds.playClick();
    showToast(`Quality: ${next.toUpperCase()}`);
  };

  return (
    <div className="dcplay-shell" onContextMenu={(e) => e.preventDefault()}>
      <div
        ref={hostRef}
        className={`dcplay-viewport ${buildMode ? 'dcplay-viewport--build' : ''}`}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onPointerCancel={onCanvasPointerUp}
        onWheel={onCanvasWheel}
      />

      <div className="dcplay-hud">
        <header className="dcplay-top">
          {!cleanHud ? (
            <>
              <div className="dc-glass-pill">
                <button type="button" className="dc-nav-btn" onClick={onBackToDraw}>
                  ← Pad
                </button>
                <span className="dc-divider" />
                <button
                  type="button"
                  className={`dc-nav-btn ${!buildMode ? 'dc-nav-btn--active' : ''}`}
                  onClick={() => { sounds.playClick(); setBuildMode(false); }}
                >
                  Drive
                </button>
                <button
                  type="button"
                  className={`dc-nav-btn ${buildMode ? 'dc-nav-btn--active' : ''}`}
                  onClick={() => { sounds.playClick(); setBuildMode(true); }}
                >
                  Build ({hud.pieceCount})
                </button>
              </div>

              <div className="dc-match-chip">
                <span className="dc-match-name">vs {opponentName}</span>
                {hud.lapMs > 0 ? (
                  <span className="dc-match-score">🏁 {(hud.lapMs / 1000).toFixed(1)}s</span>
                ) : (
                  <span className="dc-match-score">★ {hud.stuntScore}</span>
                )}
                {hud.comboMult > 1 && (
                  <span style={{ color: '#fbbf24', fontSize: '0.74rem', fontWeight: 800 }}>
                    x{hud.comboMult} COMBO
                  </span>
                )}
                {hud.bestLapMs > 0 && (
                  <span style={{ color: '#34d399', fontSize: '0.72rem', fontWeight: 700 }}>
                    BEST {(hud.bestLapMs / 1000).toFixed(2)}s
                  </span>
                )}
              </div>

              <div className="dc-settings-wrap">
                <div className="dc-glass-pill">
                  {!buildMode && (
                    <button
                      type="button"
                      className={`dc-nav-btn dc-nav-btn--icon ${walkMode ? 'dc-nav-btn--active' : ''}`}
                      title="Walk / Enter Car (F)"
                      onClick={() => {
                        if (walkMode) {
                          setWalkMode(false);
                          sounds.playPop();
                          showToast('Entered Car');
                        } else {
                          const p = stateRef.current.player;
                          if (p.speed > 9) {
                            showToast('Slow down to exit car!');
                            return;
                          }
                          walkerRef.current = {
                            x: p.x - Math.cos(p.yaw) * 2.4,
                            y: p.y,
                            z: p.z + Math.sin(p.yaw) * 2.4,
                            vy: 0,
                            yaw: p.yaw,
                            speed: 0,
                            grounded: true,
                          };
                          setWalkMode(true);
                          sounds.stopCarAudio();
                          sounds.playPop();
                          showToast('On Foot (WASD · Shift Sprint · Space Jump · F Enter)');
                        }
                      }}
                    >
                      {walkMode ? '🏎️' : '🚶'}
                    </button>
                  )}
                  {!buildMode && (
                    <button
                      type="button"
                      className="dc-nav-btn dc-nav-btn--icon"
                      title="Camera angle (C)"
                      onClick={() => {
                        const m = arenaRef.current?.cycleDriveCam();
                        sounds.playClick();
                        if (m) showToast(`Camera: ${m.toUpperCase()}`);
                      }}
                    >
                      🎥
                    </button>
                  )}
                  <button
                    type="button"
                    className={`dc-nav-btn dc-nav-btn--icon ${showSettings ? 'dc-nav-btn--active' : ''}`}
                    title="Settings & Controls"
                    onClick={() => { sounds.playClick(); setShowSettings((s) => !s); }}
                  >
                    ⚙
                  </button>
                  <button
                    type="button"
                    className="dc-nav-btn dc-nav-btn--icon"
                    title="Clean view (H)"
                    onClick={() => { sounds.playClick(); setCleanHud(true); setShowSettings(false); }}
                  >
                    👁
                  </button>
                </div>

                {showSettings && (
                  <div className="dc-popover" onClick={(e) => e.stopPropagation()}>
                    <div className="dc-pop-row">
                      <span className="dc-pop-lbl">Time of Day</span>
                      <div className="dc-seg" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
                        {[
                          { id: 'sunrise', lbl: 'Dawn' },
                          { id: 'noon', lbl: 'Noon' },
                          { id: 'golden', lbl: 'Gold' },
                          { id: 'sunset', lbl: 'Dusk' },
                          { id: 'night', lbl: 'Night' },
                        ].map((tod) => (
                          <button
                            key={tod.id}
                            type="button"
                            className={`dc-seg-btn ${timeOfDay === tod.id ? 'dc-seg-btn--active' : ''}`}
                            onClick={() => {
                              setTimeOfDay(tod.id);
                              arenaRef.current?.setTimeOfDay(tod.id);
                              sounds.playClick();
                            }}
                          >
                            {tod.lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="dc-pop-row">
                      <span className="dc-pop-lbl">Day/Night Cycle</span>
                      <div className="dc-seg">
                        {[
                          { val: 0, lbl: 'Off' },
                          { val: 1, lbl: 'Slow' },
                          { val: 3, lbl: 'Fast' },
                        ].map((sp) => (
                          <button
                            key={sp.val}
                            type="button"
                            className={`dc-seg-btn ${dayNightSpeed === sp.val ? 'dc-seg-btn--active' : ''}`}
                            onClick={() => {
                              setDayNightSpeed(sp.val);
                              arenaRef.current?.setDayNightSpeed(sp.val);
                              sounds.playClick();
                            }}
                          >
                            {sp.lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="dc-pop-row">
                      <span className="dc-pop-lbl">Weather</span>
                      <div className="dc-seg" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                        {[
                          { id: 'clear', lbl: 'Clear' },
                          { id: 'overcast', lbl: 'Cloud' },
                          { id: 'rain', lbl: 'Rain' },
                          { id: 'fog', lbl: 'Fog' },
                        ].map((w) => (
                          <button
                            key={w.id}
                            type="button"
                            className={`dc-seg-btn ${weather === w.id ? 'dc-seg-btn--active' : ''}`}
                            onClick={() => {
                              setWeather(w.id);
                              stateRef.current.weather = w.id;
                              arenaRef.current?.setWeather(w.id);
                              sounds.playClick();
                            }}
                          >
                            {w.lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="dc-pop-row">
                      <span className="dc-pop-lbl">Road Surface</span>
                      <div className="dc-seg" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                        {[
                          { id: 'asphalt', lbl: 'Asphalt' },
                          { id: 'neon', lbl: 'Neon' },
                          { id: 'orange', lbl: 'Stunt' },
                          { id: 'dirt', lbl: 'Dirt' },
                        ].map((rt) => (
                          <button
                            key={rt.id}
                            type="button"
                            className={`dc-seg-btn ${roadTheme === rt.id ? 'dc-seg-btn--active' : ''}`}
                            onClick={() => {
                              setRoadTheme(rt.id);
                              arenaRef.current?.setRoadTheme(rt.id);
                              sounds.playClick();
                            }}
                          >
                            {rt.lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="dc-pop-row">
                      <span className="dc-pop-lbl">Graphics</span>
                      <div className="dc-seg" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                        {['low', 'medium', 'high', 'ultra'].map((q) => (
                          <button
                            key={q}
                            type="button"
                            className={`dc-seg-btn ${quality === q ? 'dc-seg-btn--active' : ''}`}
                            onClick={() => {
                              setQuality(q);
                              arenaRef.current?.setQuality(q);
                              sounds.playClick();
                            }}
                          >
                            {q === 'low' ? 'Low' : q === 'medium' ? 'Med' : q === 'high' ? 'High' : 'Ultra'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="dc-pop-actions">
                      <button
                        type="button"
                        className="dc-pop-action"
                        onClick={() => {
                          respawnCar(stateRef.current);
                          sounds.playClick();
                          setShowSettings(false);
                          showToast('Respawned');
                        }}
                      >
                        ↺ Respawn
                      </button>
                      <button
                        type="button"
                        className="dc-pop-action"
                        onClick={() => {
                          const next = sounds.toggleMusic();
                          setMusicOn(next);
                          sounds.playClick();
                        }}
                      >
                        🎵 Music: {musicOn ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        className="dc-pop-action"
                        onClick={() => {
                          const next = !underglow;
                          setUnderglow(next);
                          arenaRef.current?.setUnderglow(next);
                          sounds.playClick();
                        }}
                      >
                        ✨ Glow: {underglow ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        className="dc-pop-action"
                        onClick={() => {
                          try {
                            const code = encodeTrackCode(stateRef.current.constructs || []);
                            navigator.clipboard?.writeText(code);
                            sounds.playLockIn();
                            showToast('Track code copied!');
                          } catch {
                            showToast('Could not copy track');
                          }
                        }}
                      >
                        📋 Copy Track
                      </button>
                      <button
                        type="button"
                        className="dc-pop-action"
                        onClick={() => {
                          const code = window.prompt('Paste Track Code:');
                          if (!code) return;
                          try {
                            const { name: trackName, pieces } = decodeTrackCode(code);
                            const clean = sanitizePieceList(pieces);
                            if (clean.length === 0) throw new Error('Empty');
                            loadBlueprint(stateRef.current, clean);
                            rapierRef.current?.syncConstructs(stateRef.current.constructs);
                            sendConstruct('load_blueprint', clean);
                            sounds.playLockIn();
                            setShowSettings(false);
                            showToast(`Loaded "${trackName}" (${clean.length} pieces)!`);
                          } catch {
                            showToast('Invalid track code');
                          }
                        }}
                      >
                        📥 Paste Track
                      </button>
                      <button
                        type="button"
                        className="dc-pop-action"
                        onClick={() => {
                          setShowSettings(false);
                          setPhotoMode(true);
                        }}
                      >
                        📷 Photo (P)
                      </button>
                      <button
                        type="button"
                        className="dc-pop-action"
                        onClick={() => {
                          setShowSettings(false);
                          setShowHelp(true);
                        }}
                      >
                        ? Keys
                      </button>
                      <button
                        type="button"
                        className="dc-pop-action"
                        onClick={() => {
                          const next = !reduceMotion;
                          setReduceMotion(next);
                          safeSetItem('dc_reduce_motion', next);
                          arenaRef.current?.setReduceMotion(next);
                          sounds.playClick();
                        }}
                      >
                        {reduceMotion ? '🧘 Motion: Reduced' : '🎥 Motion: Full'}
                      </button>
                    </div>
                    <div className="dc-pop-section" style={{ marginTop: 8 }}>
                      <div className="dc-pop-label">LOCAL SAVE SLOTS</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {saveSlots.map((s) => (
                          <div key={s.slot} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.72rem' }}>
                            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#e2e8f0' }}>
                              {s.pieceCount > 0 ? `${s.name} (${s.pieceCount})` : s.name}
                            </span>
                            <button
                              type="button"
                              className="dc-pop-action"
                              style={{ padding: '3px 7px', fontSize: '0.68rem' }}
                              onClick={() => {
                                const label = window.prompt('Name for this save slot:', s.pieceCount > 0 ? s.name : `Track ${s.slot + 1}`);
                                if (label === null) return;
                                saveSlotToStorage(s.slot, label, stateRef.current.constructs || []);
                                setSaveSlots(listSaveSlots());
                                sounds.playLockIn();
                                showToast(`Saved to Slot ${s.slot + 1}`);
                              }}
                            >
                              Save
                            </button>
                            {s.pieceCount > 0 && (
                              <>
                                <button
                                  type="button"
                                  className="dc-pop-action"
                                  style={{ padding: '3px 7px', fontSize: '0.68rem' }}
                                  onClick={() => {
                                    const loaded = loadSlotFromStorage(s.slot);
                                    const clean = sanitizePieceList(loaded?.pieces || []);
                                    if (clean.length === 0) return;
                                    loadBlueprint(stateRef.current, clean);
                                    rapierRef.current?.syncConstructs(stateRef.current.constructs);
                                    sendConstruct('load_blueprint', clean);
                                    sounds.playLockIn();
                                    setShowSettings(false);
                                    showToast(`Loaded ${loaded.name}`);
                                  }}
                                >
                                  Load
                                </button>
                                <button
                                  type="button"
                                  className="dc-pop-action"
                                  style={{ padding: '3px 6px', fontSize: '0.68rem' }}
                                  title="Delete slot"
                                  onClick={() => {
                                    deleteSaveSlot(s.slot);
                                    setSaveSlots(listSaveSlots());
                                  }}
                                >
                                  ✕
                                </button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="dc-glass-pill" style={{ marginLeft: 'auto' }}>
              <button
                type="button"
                className="dc-nav-btn"
                title="Show HUD (H)"
                onClick={() => { sounds.playClick(); setCleanHud(false); }}
              >
                👁 Show HUD
              </button>
            </div>
          )}
        </header>

        {toast && <div className="dc-toast">{toast}</div>}
        {showTutorial && !cleanHud && (
          <div
            className="dc-toast"
            style={{ top: 64, background: 'rgba(15, 23, 42, 0.92)', border: '1px solid rgba(56, 189, 248, 0.45)', display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'auto' }}
          >
            <span>Tip: Press <b>B</b> to Build/Drive, <b>Ctrl+Z</b> to Undo, and save your tracks in <b>Settings → Local Save Slots</b>.</span>
            <button
              type="button"
              onClick={() => {
                setShowTutorial(false);
                safeSetItem('dc_seen_tutorial', '1');
              }}
              style={{ border: 'none', background: 'rgba(56, 189, 248, 0.25)', color: '#e0f2fe', borderRadius: 6, padding: '2px 8px', cursor: 'pointer', fontWeight: 700 }}
            >
              Got it
            </button>
          </div>
        )}
        {showStats && (
          <div className="dc-perf-badge">
            {perfStats.fps} FPS ({perfStats.frameMs}ms) · {perfStats.drawCalls} draws · {Math.round(perfStats.triangles / 1000)}k tris · {perfStats.geometries}G/{perfStats.textures}T · {Math.round((perfStats.renderScale || 1) * 100)}% · {String(perfStats.tier || quality).toUpperCase()}
          </div>
        )}
        {!buildMode && !cleanHud && hud.lastStuntLabel && (
          <div className="dc-stunt-banner">{hud.lastStuntLabel}</div>
        )}

        {photoMode ? (
          <footer className="dc-builder-wrap">
            <div className="dc-builder-dock">
              <div className="dc-builder-row">
                <span style={{ fontSize: '0.74rem', color: '#bae6fd', fontWeight: 700, padding: '0 6px' }}>
                  📷 Photo Mode (Drag Orbit · Scroll Zoom)
                </span>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', color: '#cbd5e1' }}>
                  FOV {photoFov}°
                  <input
                    type="range"
                    min="28"
                    max="95"
                    value={photoFov}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setPhotoFov(v);
                      if (arenaRef.current) arenaRef.current.photoCam.fov = v;
                    }}
                    style={{ width: 80 }}
                  />
                </label>
                <button
                  type="button"
                  className="dc-drive-cta"
                  onClick={() => {
                    const url = arenaRef.current?.captureScreenshot();
                    if (url) {
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `draw-and-drive-${Date.now()}.png`;
                      a.click();
                      showToast('Screenshot saved!');
                    }
                  }}
                >
                  📸 Save PNG
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => setPhotoMode(false)}
                >
                  ✕ Exit (P)
                </button>
              </div>
            </div>
          </footer>
        ) : buildMode && !cleanHud ? (
          <footer className="dc-builder-wrap">
            {!placeStatus.valid && (
              <div className="dc-builder-hint" style={{ borderColor: 'rgba(239,68,68,0.6)', color: '#fecaca' }}>
                ⛔ {placeStatus.reason}
              </div>
            )}

            <div className="dc-builder-dock">
              <div className="dc-builder-row">
                {[
                  { id: 'roads', label: 'Roads' },
                  { id: 'city', label: 'City' },
                  { id: 'stunts', label: 'Stunts' },
                  { id: 'blueprints', label: 'Templates' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`dc-tab-btn ${activeTab === tab.id ? 'dc-tab-btn--active' : ''}`}
                    onClick={() => { sounds.playClick(); setActiveTab(tab.id); }}
                  >
                    {tab.label}
                  </button>
                ))}
                <span className="dc-divider" />
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => { sounds.playClick(); setYawDeg((d) => (d + 90) % 360); }}
                >
                  ↻ {yawDeg}°
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => { sounds.playClick(); setBuildHeight((v) => Math.max(0, Number((v - 0.5).toFixed(1)))); }}
                >
                  −0.5m
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => { sounds.playClick(); setBuildHeight((v) => Math.min(80, Number((v + 0.5).toFixed(1)))); }}
                >
                  +{buildHeight}m
                </button>
                <button
                  type="button"
                  className={`dc-tool-btn ${snapGrid ? 'dc-tool-btn--active' : ''}`}
                  onClick={() => { sounds.playClick(); setSnapGrid((s) => !s); }}
                >
                  Snap
                </button>
                <button
                  type="button"
                  className={`dc-tool-btn ${allowStack ? 'dc-tool-btn--active' : ''}`}
                  onClick={() => { sounds.playClick(); setAllowStack((s) => !s); }}
                >
                  Stack
                </button>
                <button
                  type="button"
                  className={`dc-tool-btn ${mirrorX ? 'dc-tool-btn--active' : ''}`}
                  onClick={() => { sounds.playClick(); setMirrorX((m) => !m); }}
                >
                  🪞 Mirror
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => {
                    sounds.playClick();
                    const steps = [0.75, 1, 1.5, 2];
                    setPieceScale((cur) => steps[(steps.indexOf(cur) + 1) % steps.length]);
                  }}
                >
                  ⚖ {pieceScale}×
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => {
                    sounds.playClick();
                    if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'undo' });
                    else {
                      const popped = undoConstructPiece(stateRef.current);
                      if (popped) {
                        const { id, ...clean } = popped;
                        redoStackRef.current.push(clean);
                      }
                    }
                  }}
                >
                  Undo
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => {
                    const nextPiece = redoStackRef.current.pop();
                    if (!nextPiece) {
                      showToast('Nothing to redo');
                      return;
                    }
                    sounds.playClick();
                    if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'add', piece: nextPiece });
                    else addConstructPiece(stateRef.current, nextPiece);
                  }}
                >
                  Redo
                </button>
                <button
                  type="button"
                  className={`dc-tool-btn ${confirmClear ? 'dc-tool-btn--danger' : ''}`}
                  onClick={() => {
                    sounds.playClick();
                    if (!confirmClear) {
                      setConfirmClear(true);
                      setTimeout(() => setConfirmClear(false), 3000);
                      return;
                    }
                    setConfirmClear(false);
                    if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'clear' });
                    else clearConstructs(stateRef.current);
                    showToast('City cleared');
                  }}
                >
                  {confirmClear ? 'Confirm Clear?' : 'Clear'}
                </button>
                <button
                  type="button"
                  className="dc-drive-cta"
                  onClick={() => { sounds.playLockIn(); setBuildMode(false); }}
                >
                  ▶ Drive
                </button>
              </div>

              {activeTab === 'blueprints' ? (
                <div className="dc-builder-row">
                  <button type="button" className="dc-tool-btn" onClick={() => handleLoadStarter('downtown')}>
                    Harbor Circuit
                  </button>
                  <button type="button" className="dc-tool-btn" onClick={() => handleLoadStarter('skyline')}>
                    Skyline Loop
                  </button>
                  <button type="button" className="dc-tool-btn" onClick={() => handleLoadStarter('stuntpark')}>
                    Sky Stunt Park
                  </button>
                  <button type="button" className="dc-tool-btn" onClick={() => handleLoadStarter('figure8')}>
                    Figure-8 Overpass
                  </button>
                  <button type="button" className="dc-tool-btn" onClick={() => handleLoadStarter('overdrive')}>
                    🏙️ Overdrive City
                  </button>
                  <button
                    type="button"
                    className="dc-tool-btn"
                    onClick={() => {
                      const pieces = generateProceduralTrack(Date.now());
                      if (isOnline) {
                        onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'load_blueprint', pieces });
                      } else {
                        loadBlueprint(stateRef.current, pieces);
                      }
                      sounds.playLockIn();
                      showToast('Generated New Track!');
                    }}
                  >
                    🎲 Generate Track
                  </button>
                  <button
                    type="button"
                    className="dc-tool-btn"
                    onClick={() => {
                      const added = autoDecorateCity(stateRef.current.constructs);
                      if (added.length === 0) {
                        showToast('Draw a road first to auto-decorate!');
                        return;
                      }
                      for (const p of added) {
                        if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'add', piece: p });
                        else addConstructPiece(stateRef.current, p);
                      }
                      sounds.playLockIn();
                      showToast(`Added ${added.length} city props!`);
                    }}
                  >
                    ✨ Auto-Decorate
                  </button>
                  <button
                    type="button"
                    className="dc-tool-btn"
                    onClick={() => {
                      saveBlueprintToStorage(stateRef.current.constructs);
                      sounds.playLockIn();
                      showToast('City Saved');
                    }}
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    className="dc-tool-btn"
                    onClick={() => {
                      const saved = loadBlueprintFromStorage();
                      if (saved) {
                        loadBlueprint(stateRef.current, saved);
                        sounds.playLockIn();
                        showToast('Loaded Saved City');
                      } else {
                        showToast('No saved city yet');
                      }
                    }}
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    className="dc-tool-btn"
                    onClick={async () => {
                      const name = window.prompt('Name your track to publish:', `City #${Math.floor(100 + Math.random() * 900)}`);
                      if (!name) return;
                      try {
                        const res = await fetch('/api/tracks', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ name, author: playerName, pieces: stateRef.current.constructs }),
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Publish failed');
                        sounds.playSparkle();
                        showToast(`🌐 Published "${data.track.name}"!`);
                      } catch (err) {
                        showToast(err.message || 'Could not publish track');
                      }
                    }}
                  >
                    🌐 Publish
                  </button>
                  <button
                    type="button"
                    className="dc-tool-btn"
                    onClick={async () => {
                      sounds.playClick();
                      setShowCommunity(true);
                      try {
                        const res = await fetch('/api/tracks');
                        const data = await res.json();
                        setCommunityTracks(Array.isArray(data.tracks) ? data.tracks : []);
                      } catch {
                        setCommunityTracks([]);
                      }
                    }}
                  >
                    🗂️ Community
                  </button>
                  <button
                    type="button"
                    className="dc-tool-btn"
                    onClick={() => { sounds.playClick(); arenaRef.current?.frameCity(stateRef.current.constructs); }}
                  >
                    Frame City
                  </button>
                </div>
              ) : (
                <div className="dc-builder-row">
                  {TOOL_TABS[activeTab].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`dc-tool-btn ${buildTool === t.id ? 'dc-tool-btn--active' : ''}`}
                      onClick={() => { sounds.playClick(); setBuildTool(t.id); }}
                    >
                      <span>{t.icon}</span>
                      <span>{t.label}</span>
                    </button>
                  ))}
                  {buildTool === 'road' && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {[
                        { w: 4.5, lbl: 'Narrow' },
                        { w: 6.4, lbl: '2-Lane' },
                        { w: 9.2, lbl: 'Highway' },
                      ].map((rw) => (
                        <button
                          key={rw.w}
                          type="button"
                          className={`dc-tool-btn ${roadWidth === rw.w ? 'dc-tool-btn--active' : ''}`}
                          onClick={() => {
                            sounds.playClick();
                            setRoadWidth(rw.w);
                            roadWidthRef.current = rw.w;
                          }}
                        >
                          {rw.lbl}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={`dc-tool-btn ${smoothRoads ? 'dc-tool-btn--active' : ''}`}
                        onClick={() => {
                          sounds.playClick();
                          setSmoothRoads((s) => {
                            const next = !s;
                            smoothRoadsRef.current = next;
                            return next;
                          });
                        }}
                      >
                        〰 Smooth
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    className={`dc-tool-btn ${buildTool === 'pan' ? 'dc-tool-btn--active' : ''}`}
                    onClick={() => { sounds.playClick(); setBuildTool('pan'); }}
                  >
                    ✋ Pan
                  </button>
                  <button
                    type="button"
                    className={`dc-tool-btn ${buildTool === 'pick' ? 'dc-tool-btn--active' : ''}`}
                    onClick={() => { sounds.playClick(); setBuildTool('pick'); }}
                  >
                    💉 Pick
                  </button>
                  <button
                    type="button"
                    className={`dc-tool-btn ${buildTool === 'erase' ? 'dc-tool-btn--active' : ''}`}
                    onClick={() => { sounds.playClick(); setBuildTool('erase'); }}
                  >
                    🧹 Erase
                  </button>
                </div>
              )}
            </div>
          </footer>
        ) : !buildMode ? (
          <footer className="dcplay-bottom">
            {isLaptop ? (
              !cleanHud && (
                <>
                  <canvas ref={minimapRef} width={112} height={112} className="dc-minimap" />
                  <div className="dc-gauge">
                    <div className="dc-gauge-top">
                      <div>
                        <div className="dc-speed-num">{hud.speed}</div>
                        <div className="dc-speed-lbl">
                          KM/H · G{hud.gear || 1}
                          {hud.driftTier > 0 && (
                            <span style={{
                              marginLeft: 6,
                              color: hud.driftTier === 3 ? '#e879f9' : hud.driftTier === 2 ? '#fb923c' : '#38bdf8',
                              fontWeight: 800,
                            }}>
                              DRIFT x{hud.driftTier}
                            </span>
                          )}
                        </div>
                      </div>
                      <svg width="46" height="28" viewBox="0 0 56 34">
                        <path d="M 6 30 A 22 22 0 0 1 50 30" fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="5" strokeLinecap="round" />
                        <path
                          d="M 6 30 A 22 22 0 0 1 50 30"
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={`${Math.min(1, hud.speed / 160) * 69.1} 69.1`}
                        />
                      </svg>
                    </div>
                    <div className="dc-nitro-row">
                      <span>NITRO</span>
                      <div className="dc-nitro-track">
                        <div
                          style={{
                            width: `${hud.nitro}%`,
                            height: '100%',
                            background: 'linear-gradient(90deg, #06b6d4, #38bdf8)',
                          }}
                        />
                      </div>
                      <span>{hud.nitro}%</span>
                    </div>
                  </div>
                </>
              )
            ) : (
              <>
                <div
                  className="ff-joystick-zone"
                  onPointerDown={onJoyDown}
                  onPointerMove={onJoyMove}
                  onPointerUp={onJoyUp}
                  onPointerCancel={onJoyUp}
                >
                  <div ref={knobRef} className="ff-joystick-knob" />
                </div>

                <div className="ff-actions">
                  <button type="button" className="ff-btn" {...bindBtn('backward')}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <rect x="6" y="6" width="12" height="12" rx="2" />
                    </svg>
                    <span>BRAKE</span>
                  </button>
                  <button type="button" className="ff-btn ff-btn--nitro" {...bindBtn('boost')}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
                    </svg>
                    <span>NITRO</span>
                  </button>
                  <button type="button" className="ff-btn ff-btn--fire" {...bindBtn('forward')}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
                      <path d="M12 19V5M5 12l7-7 7 7" />
                    </svg>
                    <span>GAS</span>
                  </button>
                </div>
              </>
            )}
          </footer>
        ) : null}

        {showCommunity && (
          <div className="dc-help-backdrop" onClick={() => setShowCommunity(false)}>
            <div className="dc-help-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong style={{ color: '#38bdf8', fontSize: '1rem' }}>🗂️ Community Tracks</strong>
                <button type="button" className="dc-tab-btn" onClick={() => setShowCommunity(false)}>✕ Close</button>
              </div>
              {communityTracks.length === 0 ? (
                <p style={{ color: '#94a3b8', fontSize: '0.84rem', margin: '12px 0' }}>
                  No community tracks published yet — click 🌐 Publish to share yours!
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                  {communityTracks.map((tr) => (
                    <div
                      key={tr.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: '1px solid rgba(148, 163, 184, 0.2)',
                      }}
                    >
                      <div>
                        <div style={{ color: '#f8fafc', fontWeight: 700, fontSize: '0.85rem' }}>{tr.name}</div>
                        <div style={{ color: '#94a3b8', fontSize: '0.72rem' }}>by {tr.author} · {tr.pieceCount} pieces</div>
                      </div>
                      <button
                        type="button"
                        className="dc-drive-cta"
                        onClick={() => {
                          if (isOnline) {
                            onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'load_blueprint', pieces: tr.pieces });
                          } else {
                            loadBlueprint(stateRef.current, tr.pieces);
                            rapierRef.current?.syncConstructs(stateRef.current.constructs);
                          }
                          sounds.playLockIn();
                          setShowCommunity(false);
                          showToast(`Loaded "${tr.name}"!`);
                        }}
                      >
                        Load
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {showHelp && (
          <div className="dc-help-backdrop" onClick={() => setShowHelp(false)}>
            <div className="dc-help-modal" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: '#38bdf8', fontSize: '1rem' }}>🎮 Controls & Shortcuts</strong>
                <button type="button" className="dc-tab-btn" onClick={() => setShowHelp(false)}>✕ Close</button>
              </div>
              <div className="dc-help-grid">
                <div>
                  <strong style={{ color: '#fde047' }}>🚗 Drive Mode</strong><br />
                  WASD / Arrows — Steer & Drive<br />
                  Space / Shift — Nitro Boost<br />
                  R — Respawn Car<br />
                  C — Switch Camera Angle<br />
                  B / Enter — Switch to Build<br />
                  H — Toggle Clean View<br />
                  F3 — FPS & Draw Calls
                </div>
                <div>
                  <strong style={{ color: '#34d399' }}>🛠 Build Mode</strong><br />
                  WASD + Q/E — Free-Fly Camera<br />
                  Shift / Ctrl — Fast / Slow Fly<br />
                  Right-Drag — Pan Camera<br />
                  Middle / Alt-Drag — Orbit<br />
                  Wheel / Alt+Wheel — Zoom / Height<br />
                  R / Shift+R — Rotate 90° / 15°<br />
                  1 / 2 / 3 / Home — Top / Iso / Street / Frame
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
