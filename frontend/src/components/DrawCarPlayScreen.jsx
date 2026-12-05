import { useCallback, useEffect, useRef, useState } from 'react';
import { safeGetItem, safeSetItem } from '../utils/storage';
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
  sampleSurfaceAt,
  smoothRoadPoints,
  snapCoord,
  snapToRoadEndpoint,
  stepAsphaltWorld,
  stepCollectibles,
  stepInteractiveObjects,
  undoConstructPiece,
  validatePiecePlacement,
} from '../utils/drawCarModes';
import SettingsPopover from './SettingsPopover';
import HelpModal from './HelpModal';
import CommunityModal from './CommunityModal';
import PauseModal from './PauseModal';
import { triggerHaptic } from '../utils/roomLinks';
import { SIM_CONFIG } from '../config/gameConfig';
import { detectDefaultQualityTier } from '../graphics/GraphicsManager';
import { sanitizePieceList } from '../utils/pieceSanitizer';
import {
  STARTER_BLUEPRINTS,
  listSaveSlots,
  loadBlueprintFromStorage,
  saveBlueprintToStorage,
} from '../utils/drawCarCityPresets';
import { DrawCarArena3D } from '../utils/drawCarArena3D';
import { WORLD_LANDMARKS_META } from '../graphics/WorldLandmarks';
import { addTerrainSculpt, clearTerrainSculpts, getTerrainHeightAt } from '../utils/terrain';
import { sounds } from '../utils/audio';
import {
  getKeybinds,
  setKeybinds,
  useGameKeyboard,
  useInputMode,
} from '../utils/useInputMode';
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
    { id: 'garage', label: 'GARAGE', icon: '🅿️' },
    { id: 'evstation', label: 'EV STATION', icon: '🔋' },
    { id: 'house', label: 'VILLA HOUSE', icon: '🏡' },
    { id: 'tower', label: 'SPIRE TOWER', icon: '🗼' },
    { id: 'plaza', label: 'CITY PLAZA', icon: '🏛' },
    { id: 'park', label: 'NATURE PARK', icon: '🌲' },
    { id: 'fountain', label: 'FOUNTAIN', icon: '⛲' },
    { id: 'streetlight', label: 'STREETLIGHT', icon: '💡' },
    { id: 'grandstand', label: 'GRANDSTAND', icon: '🏟' },
    { id: 'paddock', label: 'PADDOCK TENT', icon: '⛺' },
    { id: 'sculpt_up', label: 'RAISE LAND', icon: '⛰️' },
    { id: 'sculpt_down', label: 'LOWER LAND', icon: '🕳️' },
  ],
  stunts: [
    { id: 'megaramp', label: 'MEGA RAMP', icon: '🚀' },
    { id: 'jumppad', label: 'JUMP PAD', icon: '💨' },
    { id: 'sweeper', label: 'SWEEPER', icon: '🔄' },
    { id: 'billboard', label: 'BILLBOARD', icon: '🪧' },
    { id: 'ring', label: 'SKY RING', icon: '⭕' },
    { id: 'crate', label: 'BARREL STACK', icon: '🛢' },
    { id: 'cone', label: 'CONES', icon: '🔺' },
    { id: 'hydrant', label: 'HYDRANT', icon: '🚒' },
    { id: 'glassgate', label: 'GLASS GATE', icon: '💎' },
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
  garage: '🅿️ Tap anywhere to place a Drivable Parking Garage with roof deck',
  evstation: '🔋 Tap anywhere to place an EV Nitro Recharge Station',
  house: '🏡 Tap anywhere to place a Neighborhood Villa House',
  billboard: '🪧 Tap anywhere to place a Smashable Neon Stunt Billboard (+150 pts)',
  cone: '🔺 Tap anywhere to place Smashable Traffic Cones (+75 pts)',
  hydrant: '🚒 Tap anywhere to place a Smashable Fire Hydrant (+100 pts)',
  glassgate: '💎 Tap anywhere to place a Smashable Glass Stunt Gate (+200 pts)',
  megaramp: '🚀 Tap anywhere to place a 16m Mega Launch Ramp',
  jumppad: '💨 Tap anywhere to place a Vertical Air Jump Pad (+250 pts)',
  sweeper: '🔄 Tap anywhere to place a Spinning Stunt Sweeper Hazard',
  tower: '🗼 Tap anywhere to build a Spire Tower',
  plaza: '🏛 Tap anywhere to place a City Plaza',
  park: '🌲 Tap anywhere to place a Pine Nature Park',
  fountain: '⛲ Tap anywhere to place a Water Fountain Plaza',
  sculpt_up: '⛰️ Tap terrain to raise a smooth hill mound',
  sculpt_down: '🕳️ Tap terrain to carve a smooth basin/valley',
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
  onBackToHub = null,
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
    handbrake: false,
    jump: false,
    moveX: 0,
    moveY: 0,
  });
  const knobRef = useRef(null);
  const joyDragRef = useRef({ active: false, cx: 0, cy: 0 });
  const buildModeRef = useRef(false);
  const photoModeRef = useRef(false);
  const photoDragRef = useRef({ active: false, lx: 0, ly: 0 });
  const walkModeRef = useRef(false);
  const walkDragRef = useRef({ active: false, lx: 0, ly: 0 });
  const walkerRef = useRef({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, speed: 0, turnRate: 0, stamina: 100, sprinting: false, grounded: true });
  const buildToolRef = useRef('road');
  const buildHeightRef = useRef(0);
  const yawStepRef = useRef(0);
  const snapRef = useRef(true);
  const allowStackRef = useRef(false);
  const drawPtsRef = useRef([]);
  const drawingRef = useRef(false);
  const sculptingRef = useRef(false);
  const lineBrushRef = useRef({ active: false, lx: 0, lz: 0 });
  const panDragRef = useRef({ active: false, mode: 'pan', lx: 0, ly: 0 });
  const flyKeysRef = useRef({ w: false, s: false, a: false, d: false, q: false, e: false, shift: false, ctrl: false });
  const driftRef = useRef({ charge: 0, tier: 0 });
  const driftBoostRef = useRef(0);
  const comboRef = useRef({ mult: 1, timer: 0 });

  const [buildMode, setBuildMode] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [walkMode, setWalkMode] = useState(false);
  const [ferrisRide, setFerrisRide] = useState(false);
  const [ferrisCamMode, setFerrisCamMode] = useState('inside');
  const [ferrisSpeed, setFerrisSpeed] = useState(1);
  const ferrisRideRef = useRef(false);
  const ferrisCabinRef = useRef(0);
  const ferrisDragRef = useRef({ active: false, lx: 0, ly: 0 });
  const [photoFov, setPhotoFov] = useState(50);
  const [underglow, setUnderglow] = useState(true);
  const [showGhost, setShowGhost] = useState(true);
  const showGhostRef = useRef(true);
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
  const [gridSize, setGridSize] = useState(4);
  const gridSizeRef = useRef(4);
  const [allowStack, setAllowStack] = useState(false);
  const [mirrorX, setMirrorX] = useState(false);
  const mirrorXRef = useRef(false);
  const [pieceScale, setPieceScale] = useState(1);
  const pieceScaleRef = useRef(1);
  const redoStackRef = useRef([]);
  const [timeOfDay, setTimeOfDay] = useState('noon');
  const [dayNightSpeed, setDayNightSpeed] = useState(0);
  const [weather, setWeather] = useState('clear');
  const [biome, setBiome] = useState('grassland');
  const [roadTheme, setRoadTheme] = useState('asphalt');
  const [quality, setQuality] = useState(() => safeGetItem('dc_quality_tier') || detectDefaultQualityTier());
  const [reduceMotion, setReduceMotion] = useState(() => safeGetItem('dc_reduce_motion') === 'true');
  const [colorblindMode, setColorblindMode] = useState(() => safeGetItem('dc_colorblind_mode') === 'true');
  const [keybinds, setKeybindsState] = useState(() => getKeybinds());
  const [rebindingAction, setRebindingAction] = useState(null);
  const [showTutorial, setShowTutorial] = useState(() => safeGetItem('dc_seen_tutorial') !== '1');
  const [saveSlots, setSaveSlots] = useState(() => listSaveSlots());
  const [showStats, setShowStats] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showCommunity, setShowCommunity] = useState(false);
  const [communityTracks, setCommunityTracks] = useState([]);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState('');
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishName, setPublishName] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [muted, setMuted] = useState(() => sounds.isMuted());
  const [physicsLoading, setPhysicsLoading] = useState(false);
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

  const sendConstruct = useCallback((action, pieces) => {
    if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action, pieces });
  }, [isOnline, onSendPacket]);

  const toggleFerrisRide = useCallback(() => {
    if (ferrisRideRef.current) {
      ferrisRideRef.current = false;
      setFerrisRide(false);
      Object.assign(walkerRef.current, { x: 126, y: 1.65, z: -102, vx: 0, vy: 0, vz: 0, grounded: true });
      setWalkMode(true);
      sounds.playPop();
      showToast('Stepped onto Ferris Pier');
      return;
    }
    const refPos = walkModeRef.current ? walkerRef.current : stateRef.current.player;
    const dist = Math.hypot((refPos.x || 0) - 126, (refPos.z || 0) - (-108));
    if (dist > 26) {
      showToast('Walk or drive to Ferris Pier to board!');
      return;
    }
    ferrisCabinRef.current = arenaRef.current?.getFerrisLowestCabinIndex?.() ?? 0;
    ferrisRideRef.current = true;
    setFerrisRide(true);
    setWalkMode(true);
    setBuildMode(false);
    setPhotoMode(false);
    sounds.stopCarAudio();
    sounds.playLockIn();
    triggerHaptic(18);
    showToast('🎡 Inside Giant Wheel · Drag 360° · C Panorama · G Exit');
  }, []);

  const onExtraKey = useCallback((e, k) => {
    if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
      setShowHelp((h) => !h);
      return;
    }
    if (e.key === 'Escape') {
      if (photoModeRef.current) {
        setPhotoMode(false);
      } else if (modalOpenRef.current) {
        setShowHelp(false);
        setShowSettings(false);
        setShowCommunity(false);
      } else {
        setPaused((p) => !p);
      }
      return;
    }
    if (modalOpenRef.current) return;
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
    if (e.key === 'Escape' && ferrisRideRef.current) {
      toggleFerrisRide();
      return;
    }
    if (k === 'g' && !buildModeRef.current && !photoModeRef.current) {
      toggleFerrisRide();
      return;
    }
    if (e.key === 'Escape' && photoModeRef.current) {
      setPhotoMode(false);
      return;
    }
    if (k === 'b' || e.key === 'Enter') {
      if (ferrisRideRef.current) toggleFerrisRide();
      setPhotoMode(false);
      setBuildMode((m) => !m);
      return;
    }
    if (k === 'h') {
      setCleanHud((c) => !c);
      return;
    }
    if (k === 'c' && !buildModeRef.current) {
      if (ferrisRideRef.current) {
        const fm = arenaRef.current?.cycleFerrisCam();
        if (fm) {
          setFerrisCamMode(fm);
          sounds.playClick();
          showToast(`Wheel View: ${fm === 'inside' ? 'INSIDE CABIN' : 'PANORAMA ORBIT'}`);
        }
        return;
      }
      const m = walkModeRef.current ? arenaRef.current?.cycleWalkCam() : arenaRef.current?.cycleDriveCam();
      sounds.playClick();
      if (m) showToast(`${walkModeRef.current ? 'Person' : 'Camera'}: ${m.toUpperCase()}`);
      return;
    }
    if (k === 'r') {
      if (photoModeRef.current) {
        showToast('Exit Photo Mode (Esc) to respawn');
      } else if (buildModeRef.current) {
        setYawDeg((d) => (d + (e.shiftKey ? 15 : 90)) % 360);
      } else if (walkModeRef.current) {
        const p = stateRef.current.player;
        Object.assign(walkerRef.current, { x: p.x - Math.cos(p.yaw) * 2.4, y: p.y + 0.5, z: p.z + Math.sin(p.yaw) * 2.4, vx: 0, vy: 0, vz: 0 });
        sounds.playClick();
        showToast('Returned beside car');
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

  useEffect(() => { gridSizeRef.current = gridSize; }, [gridSize]);
  useEffect(() => { showGhostRef.current = showGhost; }, [showGhost]);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  const modalOpenRef = useRef(false);
  useEffect(() => {
    modalOpenRef.current = showHelp || showSettings || showCommunity;
  }, [showHelp, showSettings, showCommunity]);

  useEffect(() => {
    if (!rebindingAction) return undefined;
    const onKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRebindingAction(null);
        return;
      }
      const nextKey = e.key.toLowerCase();
      setKeybindsState((prev) => setKeybinds({ ...prev, [rebindingAction]: nextKey }));
      setRebindingAction(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [rebindingAction]);

  useGameKeyboard(inputRef, { spaceField: 'boost', shiftField: 'handbrake', keybinds, onExtraKey });

  useEffect(() => {
    if (!isOnline || !packetListenerRef) return undefined;
    // Share our drawn car profile and request latest world snapshot (e.g. after returning from Draw Pad)
    onSendPacket?.({ type: 'DRAWCAR_CAR_PROFILE', carProfile, paintId });
    onSendPacket?.({ type: 'REQUEST_WORLD_SNAPSHOT' });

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
        if (Array.isArray(msg.sculpts)) {
          clearTerrainSculpts();
          for (const s of msg.sculpts) addTerrainSculpt(s.x, s.z, s.delta, s.radius);
          arenaRef.current?.refreshTerrainGeometry();
          rapierRef.current?.rebuildTerrainCollider();
        }
        rapierRef.current?.syncConstructs(st.constructs);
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
          stuntScore: msg.stuntScore ?? oppRef.current.stuntScore ?? 0,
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
          clearTerrainSculpts();
          arenaRef.current?.refreshTerrainGeometry();
          rapierRef.current?.rebuildTerrainCollider();
        } else if (msg.action === 'sculpt' && msg.stamp) {
          addTerrainSculpt(msg.stamp.x, msg.stamp.z, msg.stamp.delta, msg.stamp.radius);
          arenaRef.current?.refreshTerrainGeometry();
          rapierRef.current?.rebuildTerrainCollider();
        } else if (msg.action === 'undo') {
          undoConstructPiece(st);
        } else if (msg.action === 'remove' && msg.id != null) {
          st.constructs = st.constructs.filter((c) => c.id !== msg.id);
        } else if (msg.action === 'load_blueprint' && Array.isArray(msg.pieces)) {
          loadBlueprint(st, msg.pieces);
          respawnCar(st);
          rapierRef.current?.respawn(st.player.x, st.player.y + 1.1, st.player.z, 0);
        }
        rapierRef.current?.syncConstructs(st.constructs);
      } else if (msg.type === 'PARTNER_DISCONNECTED') {
        showToast(msg.message || 'Player disconnected — waiting for reconnect…');
      } else if (msg.type === 'PARTNER_RECONNECTED') {
        showToast('Player reconnected!');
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
    arena.setColorblindMode(safeGetItem('dc_colorblind_mode') === 'true');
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
    const prevHud = { speed: -1, nitro: -1, stuntScore: -1, oppScore: -1, lastStuntLabel: '', pieceCount: -1, stars: -1 };

    const loop = (now) => {
      rafId = requestAnimationFrame(loop);
      if (document.hidden || pausedRef.current) {
        lastTime = now;
        sounds.stopCarAudio();
        return;
      }
      const rawDt = Math.min(SIM_CONFIG.maxFrameDt, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const st = stateRef.current;

      if (photoModeRef.current || ferrisRideRef.current) {
        sounds.stopCarAudio();
        if (ferrisRideRef.current) {
          sounds.updateAltitudeWind(arena.getFerrisCabinAltitude?.(ferrisCabinRef.current) ?? 4);
        }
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
        w.turnRate = -turn * 2.8;
        w.yaw += w.turnRate * rawDt;
        const move = Math.max(-1, Math.min(1, (inp.forward ? 1 : 0) - (inp.backward ? 1 : 0) - (inp.moveY || 0)));
        const wantsSprint = Boolean(inp.handbrake || inp.boost) && Math.abs(move) > 0.1;
        if (wantsSprint && w.stamina > 2) {
          w.sprinting = true;
          w.stamina = Math.max(0, w.stamina - 24 * rawDt);
        } else {
          w.sprinting = false;
          w.stamina = Math.min(100, w.stamina + 18 * rawDt);
        }
        const maxSpd = w.sprinting ? 11.8 : 6.4;
        const fwdX = -Math.sin(w.yaw);
        const fwdZ = -Math.cos(w.yaw);
        const targetVx = fwdX * move * maxSpd;
        const targetVz = fwdZ * move * maxSpd;
        const accel = 1 - Math.exp(-(w.grounded ? 12 : 4) * rawDt);
        w.vx = (w.vx || 0) + (targetVx - (w.vx || 0)) * accel;
        w.vz = (w.vz || 0) + (targetVz - (w.vz || 0)) * accel;
        w.speed = Math.hypot(w.vx, w.vz);
        w.x += w.vx * rawDt;
        w.z += w.vz * rawDt;

        // Solid building pushout so person cannot walk through walls
        for (const c of st.constructs) {
          if (c.type !== 'skyscraper' && c.type !== 'tower' && c.type !== 'helipad' && c.type !== 'house') continue;
          const h = c.height || (c.type === 'house' ? 4.5 : c.type === 'helipad' ? 2.5 : 34);
          if (w.y >= (c.y || 0) + h - 0.5) continue;
          const hw = (c.width || 10) * 0.5 + 0.45;
          const hd = (c.depth || 10) * 0.5 + 0.45;
          const dx = w.x - c.x;
          const dz = w.z - c.z;
          if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
            if (hw - Math.abs(dx) < hd - Math.abs(dz)) w.x = c.x + Math.sign(dx || 1) * hw;
            else w.z = c.z + Math.sign(dz || 1) * hd;
          }
        }

        if (inp.jump && w.grounded) {
          w.vy = 8.4;
          w.grounded = false;
          sounds.playPop();
        }
        w.vy -= 22 * rawDt;
        w.y += w.vy * rawDt;
        const wasGrounded = w.grounded;
        const surf = sampleSurfaceAt(st.constructs, w.x, w.z, w.y);
        const groundY = Math.max(getTerrainHeightAt(w.x, w.z), surf.y);
        if (w.y <= groundY) {
          if (!wasGrounded && w.vy < -4.5) {
            sounds.playClick();
            triggerHaptic(10);
          }
          w.y = groundY;
          w.vy = 0;
          w.grounded = true;
        }
        if (w.grounded && w.speed > 1.2) {
          w.stepAcc = (w.stepAcc || 0) + w.speed * rawDt;
          if (w.stepAcc >= (w.sprinting ? 2.4 : 1.9)) {
            w.stepAcc = 0;
            sounds.playClick();
          }
        }
        if (w.sprinting && w.grounded && w.speed > 8 && Math.random() < 0.22) {
          arena.triggerImpactVfx(w.x, w.y + 0.08, w.z, '#cbd5e1', 1);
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
        const steerVal = typeof inputRef.current.moveX === 'number' && Math.abs(inputRef.current.moveX) > 0.05
          ? -inputRef.current.moveX
          : (inputRef.current.left ? 1 : 0) - (inputRef.current.right ? 1 : 0);
        const handbrakeHeld = Boolean(inputRef.current.handbrake || inputRef.current.backward);
        const isDrifting = st.player.grounded && st.player.speed > 10 && Math.abs(steerVal) > 0.25 && handbrakeHeld;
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
          stepInput = { ...inputRef.current, boost: true, forward: true };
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
          if (stepCollectibles(st) > 0) {
            sounds.playLockIn();
            triggerHaptic(18);
          }
          for (const ev of events) {
            if (rapierRef.current) {
              if (ev.type === 'ramp_launch' && ev.vy) {
                rapierRef.current.applyImpulse(0, ev.vy, 0);
              } else if (ev.type === 'boost_pad' && ev.fwdX != null) {
                rapierRef.current.applyImpulse(ev.fwdX * 12, 0, ev.fwdZ * 12);
              } else if (ev.type === 'smash_bonus' && ev.pushX != null) {
                rapierRef.current.applyImpulse(ev.pushX, 3.5, ev.pushZ);
              }
            }
            if (ev.type === 'boost_pad' || ev.type === 'ramp_launch' || ev.type === 'ring_bonus' || ev.type === 'loop_complete' || ev.type === 'lap_complete') {
              sounds.playLockIn();
              triggerHaptic(ev.type === 'lap_complete' ? [20, 40, 30] : 14);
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
          stuntScore: st.stuntScore || 0,
          paintId,
        });
      }

      if (now - lastHud >= 1000 / SIM_CONFIG.hudHz) {
        lastHud = now;
        const p = st.player;
        const gear = Math.min(5, Math.max(1, Math.floor((Math.min(1, p.speed / 34)) * 4.99) + 1));
        const w = walkerRef.current;
        const walkState = !w.grounded ? 'AIRBORNE' : w.sprinting && w.speed > 7.2 ? 'SPRINTING' : w.speed > 0.4 ? 'WALKING' : 'STANDING';
        const nearCar = Math.hypot((w.x || 0) - (p.x || 0), (w.z || 0) - (p.z || 0)) < 6.5;
        const refPos = walkModeRef.current ? w : p;
        const nearFerris = Math.hypot((refPos.x || 0) - 126, (refPos.z || 0) - (-108)) < 26;
        const ferrisAlt = ferrisRideRef.current
          ? Number((arena.getFerrisCabinAltitude?.(ferrisCabinRef.current) ?? 4).toFixed(1))
          : 0;
        const nextHud = {
          speed: Math.round(p.speed * 4.5),
          gear,
          driftTier: driftRef.current.tier,
          comboMult: comboRef.current.mult,
          nitro: Math.round(p.nitro),
          walkSpeed: Number((w.speed || 0).toFixed(1)),
          stamina: Math.round(w.stamina ?? 100),
          walkState,
          nearCar,
          nearFerris,
          ferrisAlt,
          distance: Math.round(st.distance),
          topSpeed: st.topSpeed,
          stuntScore: st.stuntScore,
          oppScore: oppRef.current.stuntScore || 0,
          lastStuntLabel: st.lastStuntLabel,
          pieceCount: st.constructs.length,
          stars: st.collectibles ? st.collectibles.filter((c) => c.collected).length : 0,
          lapMs: st.race?.active ? Math.round((st.time - st.race.lapStartTime) * 1000) : 0,
          bestLapMs: st.race?.bestLapMs || 0,
        };
        if (
          nextHud.speed !== prevHud.speed ||
          nextHud.gear !== prevHud.gear ||
          nextHud.driftTier !== prevHud.driftTier ||
          nextHud.comboMult !== prevHud.comboMult ||
          nextHud.nitro !== prevHud.nitro ||
          nextHud.walkSpeed !== prevHud.walkSpeed ||
          nextHud.stamina !== prevHud.stamina ||
          nextHud.walkState !== prevHud.walkState ||
          nextHud.nearCar !== prevHud.nearCar ||
          nextHud.nearFerris !== prevHud.nearFerris ||
          nextHud.ferrisAlt !== prevHud.ferrisAlt ||
          nextHud.stuntScore !== prevHud.stuntScore ||
          nextHud.oppScore !== prevHud.oppScore ||
          nextHud.lastStuntLabel !== prevHud.lastStuntLabel ||
          nextHud.pieceCount !== prevHud.pieceCount ||
          nextHud.stars !== prevHud.stars ||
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
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
          ctx.clip();

          // Subtle radar range rings & North indicator
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, cx * 0.48, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(186, 230, 253, 0.75)';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('N', cx, 11);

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

          // Uncollected Stunt Star dots on radar
          for (const star of st.collectibles || []) {
            if (star.collected) continue;
            const sx = cx + (star.x - p.x) * scale;
            const sz = cy + (star.z - p.z) * scale;
            const distFromCenter = Math.hypot(sx - cx, sz - cy);
            const maxR = cx - 6;
            const px = distFromCenter > maxR ? cx + ((sx - cx) / distFromCenter) * maxR : sx;
            const pz = distFromCenter > maxR ? cy + ((sz - cy) / distFromCenter) * maxR : sz;
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.arc(px, pz, 2.2, 0, Math.PI * 2);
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
        ferrisRide: ferrisRideRef.current,
        ferrisCabinIdx: ferrisCabinRef.current,
        walker: walkerRef.current,
        opponent: oppRef.current,
        showGhost: showGhostRef.current,
        dt: rawDt,
        debugBuffers,
      });
      if (!buildModeRef.current && !photoModeRef.current && !walkModeRef.current && !ferrisRideRef.current) {
        const slipping = Boolean(
          st.player.grounded &&
          st.player.speed > 10 &&
          (Math.abs(st.player.steer || 0) > 0.28 || inputRef.current.handbrake || inputRef.current.backward)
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
    setPhysicsLoading(true);
    import('../physics/rapierWorld')
      .then(async ({ initRapier, RapierVehicleWorld }) => {
        await initRapier();
        if (cancelled || rapierRef.current) return;
        const rw = new RapierVehicleWorld(carProfile);
        rw.syncConstructs(stateRef.current.constructs);
        rapierRef.current = rw;
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPhysicsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [buildMode, carProfile]);

  const makePieceAt = (tool, x, z) => {
    const step = gridSizeRef.current || 4;
    const sx = snapRef.current ? snapCoord(x, step) : x;
    const sz = snapRef.current ? snapCoord(z, step) : z;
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
    if (ferrisRide && arenaRef.current) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      ferrisDragRef.current = { active: true, lx: e.clientX, ly: e.clientY };
      return;
    }
    if (photoMode && arenaRef.current) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      photoDragRef.current = { active: true, lx: e.clientX, ly: e.clientY };
      return;
    }
    if (walkMode && !buildMode && arenaRef.current) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      walkDragRef.current = { active: true, lx: e.clientX, ly: e.clientY };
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

    if (tool === 'sculpt_up' || tool === 'sculpt_down') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      sculptingRef.current = true;
      const delta = tool === 'sculpt_up' ? 2.5 : -2.5;
      addTerrainSculpt(pt.x, pt.z, delta, 20);
      arenaRef.current?.refreshTerrainGeometry();
      if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'sculpt', x: pt.x, z: pt.z, delta, radius: 20 });
      sounds.playClick();
      showToast(tool === 'sculpt_up' ? '⛰️ Raised terrain' : '🕳️ Lowered terrain');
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
    if (ferrisRide && ferrisDragRef.current.active && arenaRef.current) {
      const dx = e.clientX - ferrisDragRef.current.lx;
      const dy = e.clientY - ferrisDragRef.current.ly;
      ferrisDragRef.current.lx = e.clientX;
      ferrisDragRef.current.ly = e.clientY;
      arenaRef.current.orbitFerrisCamera(-dx * 0.006, dy * 0.005);
      return;
    }
    if (photoMode && photoDragRef.current.active && arenaRef.current) {
      const dx = e.clientX - photoDragRef.current.lx;
      const dy = e.clientY - photoDragRef.current.ly;
      photoDragRef.current.lx = e.clientX;
      photoDragRef.current.ly = e.clientY;
      arenaRef.current.orbitPhotoCamera(-dx * 0.008, dy * 0.006);
      return;
    }
    if (walkMode && walkDragRef.current.active && arenaRef.current) {
      const dx = e.clientX - walkDragRef.current.lx;
      const dy = e.clientY - walkDragRef.current.ly;
      walkDragRef.current.lx = e.clientX;
      walkDragRef.current.ly = e.clientY;
      arenaRef.current.orbitWalkCamera(-dx * 0.007, dy * 0.005);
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
    if (tool === 'sculpt_up' || tool === 'sculpt_down') {
      if (!sculptingRef.current) return;
      const delta = tool === 'sculpt_up' ? 2.5 : -2.5;
      addTerrainSculpt(pt.x, pt.z, delta, 20);
      arenaRef.current?.refreshTerrainGeometry();
      if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'sculpt', x: pt.x, z: pt.z, delta, radius: 20 });
      return;
    }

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
    ferrisDragRef.current.active = false;
    walkDragRef.current.active = false;
    panDragRef.current.active = false;
    lineBrushRef.current.active = false;
    if (sculptingRef.current) {
      sculptingRef.current = false;
      rapierRef.current?.rebuildTerrainCollider();
    }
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
                  <span className="dc-match-score">
                    ★ {hud.stuntScore}{isOnline ? ` vs ${hud.oppScore || 0}` : ''}
                  </span>
                )}
                <span style={{ color: '#fde047', fontSize: '0.74rem', fontWeight: 700 }}>
                  ⭐ {hud.stars || 0}/12
                </span>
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
                      aria-label={walkMode ? 'Enter car' : 'Exit car and walk'}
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
                      {walkMode ? (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 17h14v-5l-2-5H7L5 12v5z" /><circle cx="7.5" cy="17" r="1.5" /><circle cx="16.5" cy="17" r="1.5" />
                        </svg>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="5" r="2" /><path d="M9 20l2-6 3 2v4" /><path d="M10 10l4 1 3 3" />
                        </svg>
                      )}
                    </button>
                  )}
                  {!buildMode && (
                    <button
                      type="button"
                      aria-label="Respawn car"
                      className="dc-nav-btn dc-nav-btn--icon"
                      title="Respawn (R)"
                      onClick={() => {
                        respawnCar(stateRef.current);
                        rapierRef.current?.respawn(stateRef.current.player.x, stateRef.current.player.y + 1.1, stateRef.current.player.z, 0);
                        sounds.playClick();
                        showToast('Respawned');
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
                      </svg>
                    </button>
                  )}
                  {!buildMode && (
                    <button
                      type="button"
                      aria-label="Cycle camera angle"
                      className="dc-nav-btn dc-nav-btn--icon"
                      title="Camera angle (C)"
                      onClick={() => {
                        const m = arenaRef.current?.cycleDriveCam();
                        sounds.playClick();
                        if (m) showToast(`Camera: ${m.toUpperCase()}`);
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M23 7l-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                      </svg>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Settings and environment controls"
                    className={`dc-nav-btn dc-nav-btn--icon ${showSettings ? 'dc-nav-btn--active' : ''}`}
                    title="Settings & Controls"
                    onClick={() => { sounds.playClick(); setShowSettings((s) => !s); }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label="Pause menu"
                    className={`dc-nav-btn dc-nav-btn--icon ${paused ? 'dc-nav-btn--active' : ''}`}
                    title="Pause (Esc)"
                    onClick={() => { sounds.playClick(); setPaused((p) => !p); }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label="Hide HUD for clean view"
                    className="dc-nav-btn dc-nav-btn--icon"
                    title="Clean view (H)"
                    onClick={() => { sounds.playClick(); setCleanHud(true); setShowSettings(false); }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" />
                    </svg>
                  </button>
                </div>

                {showSettings && (
                  <SettingsPopover
                    timeOfDay={timeOfDay}
                    setTimeOfDay={setTimeOfDay}
                    dayNightSpeed={dayNightSpeed}
                    setDayNightSpeed={setDayNightSpeed}
                    weather={weather}
                    setWeather={setWeather}
                    biome={biome}
                    setBiome={setBiome}
                    roadTheme={roadTheme}
                    setRoadTheme={setRoadTheme}
                    quality={quality}
                    setQuality={setQuality}
                    musicOn={musicOn}
                    setMusicOn={setMusicOn}
                    underglow={underglow}
                    setUnderglow={setUnderglow}
                    showGhost={showGhost}
                    setShowGhost={setShowGhost}
                    reduceMotion={reduceMotion}
                    setReduceMotion={setReduceMotion}
                    colorblindMode={colorblindMode}
                    setColorblindMode={setColorblindMode}
                    saveSlots={saveSlots}
                    setSaveSlots={setSaveSlots}
                    arenaRef={arenaRef}
                    stateRef={stateRef}
                    rapierRef={rapierRef}
                    sendConstruct={sendConstruct}
                    setShowSettings={setShowSettings}
                    setPhotoMode={setPhotoMode}
                    setShowHelp={setShowHelp}
                    showToast={showToast}
                  />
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

        {toast && <div role="status" aria-live="polite" className="dc-toast">{toast}</div>}
        {physicsLoading && !buildMode && !cleanHud && (
          <div className="dc-toast" style={{ top: toast ? 104 : 64, background: 'rgba(15, 23, 42, 0.88)', border: '1px solid rgba(56, 189, 248, 0.35)' }}>
            ⚡ Loading 3D Physics…
          </div>
        )}
        {showTutorial && !cleanHud && (
          <div
            className="dc-toast dc-tutorial-banner"
            style={{
              top: 64 + (toast ? 40 : 0) + (physicsLoading && !buildMode ? 40 : 0),
              background: 'rgba(15, 23, 42, 0.92)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              pointerEvents: 'auto',
            }}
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
          <div role="status" aria-live="polite" className="dc-stunt-banner">{hud.lastStuntLabel}</div>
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
              <div className="dc-builder-top">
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
                  className="dc-tool-btn"
                  title="Cycle grid snap size (2m / 4m / 8m)"
                  onClick={() => {
                    sounds.playClick();
                    setGridSize((g) => (g === 2 ? 4 : g === 4 ? 8 : 2));
                  }}
                >
                  {gridSize}m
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
                  className="dc-tool-btn"
                  title="Duplicate last placed piece"
                  onClick={() => {
                    const constructs = stateRef.current.constructs || [];
                    const last = [...constructs].reverse().find((c) => c.type !== 'road');
                    if (!last) {
                      showToast('Place a piece first to duplicate');
                      return;
                    }
                    const { id, vx, vy, vz, hit, ...rest } = last;
                    const step = gridSizeRef.current || 4;
                    const dup = { ...rest, x: (rest.x || 0) + step * 2, z: (rest.z || 0) + step * 2 };
                    sounds.playClick();
                    if (isOnline) onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'add', piece: dup });
                    else addConstructPiece(stateRef.current, dup);
                    showToast(`Duplicated ${dup.type}`);
                  }}
                >
                  Dup
                </button>
              </div>
              <div className="dc-builder-pinned">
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
                  {confirmClear ? 'Confirm?' : 'Clear'}
                </button>
                <button
                  type="button"
                  className="dc-drive-cta"
                  onClick={() => { sounds.playLockIn(); setBuildMode(false); }}
                >
                  ▶ Drive
                </button>
              </div>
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
                    onClick={() => {
                      sounds.playClick();
                      setPublishName(`City #${Math.floor(100 + Math.random() * 900)}`);
                      setPublishOpen((p) => !p);
                    }}
                  >
                    🌐 Publish
                  </button>
                  {publishOpen && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input
                        type="text"
                        value={publishName}
                        onChange={(e) => setPublishName(e.target.value)}
                        placeholder="Track name…"
                        aria-label="Publish track name"
                        style={{
                          width: 120,
                          padding: '4px 8px',
                          borderRadius: 8,
                          border: '1px solid rgba(56,189,248,0.45)',
                          background: 'rgba(15,23,42,0.9)',
                          color: '#f8fafc',
                          fontSize: '0.72rem',
                        }}
                      />
                      <button
                        type="button"
                        className="dc-drive-cta"
                        style={{ padding: '4px 10px' }}
                        onClick={async () => {
                          const trimmed = publishName.trim();
                          if (!trimmed) return;
                          try {
                            const res = await fetch('/api/tracks', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ name: trimmed, author: playerName, pieces: stateRef.current.constructs }),
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.error || 'Publish failed');
                            setPublishOpen(false);
                            sounds.playSparkle();
                            showToast(`🌐 Published "${data.track.name}"!`);
                          } catch (err) {
                            showToast(err.message || 'Could not publish track');
                          }
                        }}
                      >
                        Post
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    className="dc-tool-btn"
                    onClick={async () => {
                      sounds.playClick();
                      setShowCommunity(true);
                      setCommunityLoading(true);
                      setCommunityError('');
                      try {
                        const res = await fetch('/api/tracks');
                        if (!res.ok) throw new Error('Could not load community tracks');
                        const data = await res.json();
                        setCommunityTracks(Array.isArray(data.tracks) ? data.tracks : []);
                      } catch (err) {
                        setCommunityTracks([]);
                        setCommunityError(err.message || 'Could not load community tracks');
                      } finally {
                        setCommunityLoading(false);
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
        ) : ferrisRide && !cleanHud ? (
          <footer className="dc-ferris-wrap">
            <div className="dc-ferris-hud">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ fontSize: '0.68rem', color: '#fde047', fontWeight: 800, letterSpacing: '0.08em' }}>
                    🎡 GIANT WHEEL RIDE
                  </div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#f8fafc', fontVariantNumeric: 'tabular-nums' }}>
                    {hud.ferrisAlt ?? 4}m <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 600 }}>/ 33m PEAK · Drag 360°</span>
                  </div>
                </div>
                <div style={{ width: 90, height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(4, Math.round(((hud.ferrisAlt || 0) / 33) * 100)))}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #f59e0b, #fde047)',
                    }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => {
                    const order = [1, 2, 0];
                    const next = order[(order.indexOf(ferrisSpeed) + 1) % order.length];
                    setFerrisSpeed(next);
                    arenaRef.current?.setFerrisSpeed(next);
                    sounds.playClick();
                    showToast(next === 0 ? '⏸ Wheel Paused' : next === 2 ? '⚡ Wheel 2× Thrill' : '🎡 Wheel 1× Scenic');
                  }}
                >
                  {ferrisSpeed === 0 ? '▶ Resume' : ferrisSpeed === 2 ? '⚡ 2×' : '⏸ 1×'}
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => {
                    ferrisCabinRef.current = arenaRef.current?.getFerrisPeakCabinIndex?.() ?? 6;
                    sounds.playLockIn();
                    showToast('🔼 Jumped to 33m Peak Cabin!');
                  }}
                >
                  🔼 Peak
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => {
                    const order = ['noon', 'golden', 'sunset', 'night'];
                    const next = order[(order.indexOf(timeOfDay) + 1) % order.length];
                    setTimeOfDay(next);
                    arenaRef.current?.setTimeOfDay(next);
                    sounds.playClick();
                  }}
                >
                  {timeOfDay === 'night' ? '🌙 Night' : timeOfDay === 'sunset' ? '🌇 Sunset' : timeOfDay === 'golden' ? '🌤 Gold' : '☀ Day'}
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => {
                    const fm = arenaRef.current?.cycleFerrisCam();
                    if (fm) {
                      setFerrisCamMode(fm);
                      sounds.playClick();
                    }
                  }}
                >
                  👁 {ferrisCamMode === 'inside' ? 'Inside' : 'Orbit'} (C)
                </button>
                <button
                  type="button"
                  className="dc-tool-btn"
                  onClick={() => {
                    arenaRef.current?.takeScreenshot();
                    sounds.playSparkle();
                    showToast('📸 Giant Wheel snapshot saved!');
                  }}
                >
                  📸 Snap
                </button>
                <button
                  type="button"
                  className="dc-drive-cta"
                  style={{ background: '#ef4444' }}
                  onClick={toggleFerrisRide}
                >
                  ✕ Exit (G)
                </button>
              </div>
            </div>
          </footer>
        ) : !buildMode ? (
          <footer className="dcplay-bottom">
            {hud.nearFerris && !cleanHud && (
              <button
                type="button"
                className="dc-ferris-prompt"
                onClick={toggleFerrisRide}
              >
                {walkMode ? '🎡 Step Into Giant Wheel (G)' : '🎡 Board Giant Wheel (G)'}
              </button>
            )}
            {isLaptop ? (
              !cleanHud && (
                <>
                  <canvas ref={minimapRef} width={112} height={112} className="dc-minimap" />
                  <div className="dc-gauge">
                    {walkMode ? (
                      <>
                        <div className="dc-gauge-top">
                          <div>
                            <div className="dc-speed-num" style={{ fontSize: '1.45rem' }}>{hud.walkSpeed ?? 0}</div>
                            <div className="dc-speed-lbl">
                              M/S · <span style={{ color: hud.walkState === 'SPRINTING' ? '#34d399' : '#38bdf8' }}>{hud.walkState || 'STANDING'}</span>
                            </div>
                          </div>
                          {hud.nearCar && (
                            <button
                              type="button"
                              className="dc-drive-cta"
                              style={{ pointerEvents: 'auto', padding: '4px 10px', fontSize: '0.68rem' }}
                              onClick={() => {
                                setWalkMode(false);
                                sounds.playPop();
                                showToast('Entered Car');
                              }}
                            >
                              F · Enter Car
                            </button>
                          )}
                        </div>
                        <div className="dc-nitro-row">
                          <span>STAMINA</span>
                          <div className="dc-nitro-track">
                            <div
                              style={{
                                width: `${hud.stamina ?? 100}%`,
                                height: '100%',
                                background: 'linear-gradient(90deg, #10b981, #34d399)',
                              }}
                            />
                          </div>
                          <span>{hud.stamina ?? 100}%</span>
                        </div>
                      </>
                    ) : (
                      <>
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
                      </>
                    )}
                  </div>
                </>
              )
            ) : (
              <>
                {!cleanHud && (
                  <div className="dc-mobile-hud">
                    {walkMode ? (
                      <>
                        <span>{hud.walkSpeed ?? 0} m/s</span>
                        <span style={{ color: '#34d399' }}>🏃{hud.stamina ?? 100}%</span>
                      </>
                    ) : (
                      <>
                        <span>{hud.speed} KM/H</span>
                        <span style={{ color: '#38bdf8' }}>⚡{hud.nitro}%</span>
                      </>
                    )}
                  </div>
                )}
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
                  {walkMode ? (
                    <>
                      {hud.nearFerris && (
                        <button
                          type="button"
                          className="ff-btn ff-btn--nitro"
                          onClick={toggleFerrisRide}
                        >
                          <span>🎡 WHEEL</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="ff-btn"
                        onClick={() => {
                          setWalkMode(false);
                          sounds.playPop();
                          showToast('Entered Car');
                        }}
                      >
                        <span>CAR</span>
                      </button>
                      <button type="button" className="ff-btn ff-btn--nitro" {...bindBtn('handbrake')}>
                        <span>SPRINT</span>
                      </button>
                      <button
                        type="button"
                        className="ff-btn ff-btn--fire"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          if (walkerRef.current.grounded) {
                            walkerRef.current.vy = 8.4;
                            walkerRef.current.grounded = false;
                            sounds.playPop();
                          }
                        }}
                      >
                        <span>JUMP</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="ff-btn" {...bindBtn('handbrake')}>
                        <span>DRIFT</span>
                      </button>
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
                    </>
                  )}
                </div>
              </>
            )}
          </footer>
        ) : null}

        {showCommunity && (
          <CommunityModal
            communityTracks={communityTracks}
            loading={communityLoading}
            error={communityError}
            isOnline={isOnline}
            onSendPacket={onSendPacket}
            stateRef={stateRef}
            rapierRef={rapierRef}
            onClose={() => setShowCommunity(false)}
            showToast={showToast}
          />
        )}

        {showHelp && (
          <HelpModal
            keybinds={keybinds}
            setKeybindsState={setKeybindsState}
            rebindingAction={rebindingAction}
            setRebindingAction={setRebindingAction}
            onClose={() => setShowHelp(false)}
          />
        )}
        {paused && (
          <PauseModal
            muted={muted}
            onToggleMute={() => setMuted(sounds.toggleMute())}
            onOpenHelp={() => setShowHelp(true)}
            onResume={() => setPaused(false)}
            onExit={() => {
              setPaused(false);
              (onBackToHub || onBackToDraw)?.();
            }}
          />
        )}
      </div>
    </div>
  );
}
