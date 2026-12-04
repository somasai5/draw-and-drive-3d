import { useEffect, useRef, useState } from 'react';
import {
  CAR_LIVERIES,
  CAR_PAINTS,
  STARTER_STROKES,
  buildCarProfileFromStroke,
} from '../utils/drawCarGeometry';
import { DrawCarGarage3D } from '../utils/drawCar3D';
import DrawCarPlayScreen from './DrawCarPlayScreen';
import { sounds } from '../utils/audio';
import { triggerHaptic } from '../utils/roomLinks';
import './DrawCarScreen.css';

export default function DrawCarScreen({
  playerName = 'You',
  opponentName = '🤖 CYBER BOT',
  isHost = true,
  isOnline = false,
  packetListenerRef = null,
  onSendPacket = null,
  onBackToHub,
}) {
  const [stroke, setStroke] = useState(() => STARTER_STROKES.coupe);
  const [prevStroke, setPrevStroke] = useState(() => STARTER_STROKES.coupe);
  const [showGuide, setShowGuide] = useState(true);
  const [paintId, setPaintId] = useState('cobalt');
  const [liveryId, setLiveryId] = useState('stripe');
  const [presetKey, setPresetKey] = useState('coupe');
  const [muted, setMuted] = useState(() => sounds.isMuted());
  const [carProfile, setCarProfile] = useState(() => buildCarProfileFromStroke(STARTER_STROKES.coupe));
  const [playMode, setPlayMode] = useState(null); // null | 'asphalt' | 'robots'
  const [errorMsg, setErrorMsg] = useState('');

  const padRef = useRef(null);
  const drawingRef = useRef(false);
  const liveStrokeRef = useRef([]);
  const stage3DRef = useRef(null);
  const garage3DRef = useRef(null);
  const orbitRef = useRef({ active: false, x: 0 });

  // Draw 2D Blueprint Pad
  const renderPad = (pts) => {
    const canvas = padRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(160, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle blueprint grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 28) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 28) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Ground & Wheel axle guide
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.32)';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(w * 0.1, h * 0.68);
    ctx.lineTo(w * 0.9, h * 0.68);
    ctx.stroke();
    ctx.setLineDash([]);

    // Faint car silhouette template guide when enabled
    if (showGuide) {
      const guide = STARTER_STROKES[presetKey] || STARTER_STROKES.coupe;
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(guide[0].x * w, guide[0].y * h);
      for (let i = 1; i < guide.length; i++) {
        ctx.lineTo(guide[i].x * w, guide[i].y * h);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    if (pts.length > 1) {
      ctx.save();
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = '#7dd3fc';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0].x * w, pts[0].y * h);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * w, pts[i].y * h);
      }
      if (!drawingRef.current) ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };

  const applyProfile = (prof) => {
    setCarProfile(prof?.valid ? { ...prof, liveryId } : prof);
  };

  useEffect(() => {
    if (!playMode) renderPad(stroke);
  }, [stroke, playMode, showGuide]);

  useEffect(() => {
    if (playMode || !stage3DRef.current) return undefined;
    const g3d = new DrawCarGarage3D(stage3DRef.current);
    g3d.setCar(carProfile, paintId);
    garage3DRef.current = g3d;

    const onResize = () => {
      g3d.resize();
      renderPad(stroke);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const loop = () => {
      rafId = requestAnimationFrame(loop);
      if (document.hidden) return;
      g3d.render();
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      g3d.dispose();
      garage3DRef.current = null;
    };
  }, [playMode]);

  useEffect(() => {
    if (!playMode) {
      garage3DRef.current?.setCar(carProfile, paintId);
    }
  }, [carProfile, paintId, playMode]);

  const getPadPoint = (e) => {
    const rect = padRef.current.getBoundingClientRect();
    return {
      x: Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0.04, Math.min(0.94, (e.clientY - rect.top) / rect.height)),
    };
  };

  const onPadDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    setErrorMsg('');
    const pt = getPadPoint(e);
    liveStrokeRef.current = [pt];
    renderPad(liveStrokeRef.current);
  };

  const onPadMove = (e) => {
    if (!drawingRef.current) return;
    const pt = getPadPoint(e);
    const prev = liveStrokeRef.current[liveStrokeRef.current.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.015) {
      liveStrokeRef.current.push(pt);
      renderPad(liveStrokeRef.current);
    }
  };

  const onPadUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pts = liveStrokeRef.current;
    const built = buildCarProfileFromStroke(pts);
    if (built.valid) {
      sounds.playLockIn();
      triggerHaptic(12);
      setPrevStroke(stroke);
      setStroke(pts);
      setPresetKey('custom');
      applyProfile(built);
      setErrorMsg('');
    } else {
      setErrorMsg(built.reason);
      renderPad(stroke);
    }
  };

  if (playMode && carProfile.valid) {
    return (
      <DrawCarPlayScreen
        mode={playMode}
        carProfile={carProfile}
        paintId={paintId}
        playerName={playerName}
        opponentName={opponentName}
        isHost={isHost}
        isOnline={isOnline}
        packetListenerRef={packetListenerRef}
        onSendPacket={onSendPacket}
        onBackToDraw={() => setPlayMode(null)}
        onBackToHub={onBackToHub}
      />
    );
  }

  return (
    <div className="drawcar-shell">
      <header className="drawcar-header">
        <div className="drawcar-group">
          <button
            type="button"
            className="drawcar-pill"
            onClick={() => {
              sounds.playClick();
              onBackToHub?.();
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5" /><path d="M12 19l-7-7 7-7" />
            </svg>
            Hub
          </button>
          <button
            type="button"
            aria-pressed={presetKey === 'coupe'}
            className={`drawcar-pill ${presetKey === 'coupe' ? 'drawcar-pill--active' : ''}`}
            onClick={() => {
              sounds.playClick();
              setPresetKey('coupe');
              setStroke(STARTER_STROKES.coupe);
              applyProfile(buildCarProfileFromStroke(STARTER_STROKES.coupe));
              setErrorMsg('');
            }}
          >
            Coupe
          </button>
          <button
            type="button"
            aria-pressed={presetKey === 'truck'}
            className={`drawcar-pill ${presetKey === 'truck' ? 'drawcar-pill--active' : ''}`}
            onClick={() => {
              sounds.playClick();
              setPresetKey('truck');
              setStroke(STARTER_STROKES.truck);
              applyProfile(buildCarProfileFromStroke(STARTER_STROKES.truck));
              setErrorMsg('');
            }}
          >
            Truck
          </button>
        </div>

        <div className="drawcar-group">
          <div className="drawcar-pill" style={{ gap: 8 }}>
            {CAR_PAINTS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Select ${p.name || p.id} paint`}
                aria-pressed={paintId === p.id}
                className={`drawcar-paint ${paintId === p.id ? 'is-selected' : ''}`}
                style={{ background: p.hex }}
                onClick={() => {
                  sounds.playClick();
                  triggerHaptic(8);
                  setPaintId(p.id);
                }}
              />
            ))}
          </div>
          <div className="drawcar-pill" style={{ gap: 4 }}>
            {CAR_LIVERIES.map((lv) => (
              <button
                key={lv.id}
                type="button"
                aria-pressed={liveryId === lv.id}
                className={`drawcar-pill ${liveryId === lv.id ? 'drawcar-pill--active' : ''}`}
                style={{ padding: '4px 9px', fontSize: '0.72rem', border: 'none' }}
                onClick={() => {
                  sounds.playClick();
                  setLiveryId(lv.id);
                  setCarProfile((prev) => (prev?.valid ? { ...prev, liveryId: lv.id } : prev));
                }}
              >
                {lv.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="drawcar-pill"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={() => setMuted(sounds.toggleMute())}
          >
            {muted ? 'Muted' : 'Sound'}
          </button>
        </div>
      </header>

      <div className="drawcar-workspace">
        {/* Left: Freehand Draw Pad */}
        <div className="drawcar-pane">
          <div className="drawcar-pane-label">
            Sketch Side Profile (Front →)
          </div>
          <canvas
            ref={padRef}
            role="img"
            aria-label="Car side profile sketch pad"
            className="drawcar-pad-canvas"
            onPointerDown={onPadDown}
            onPointerMove={onPadMove}
            onPointerUp={onPadUp}
            onPointerCancel={onPadUp}
          />
          {errorMsg && (
            <div role="status" aria-live="polite" className="drawcar-error-banner">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Right: Live 3D Extruded Turntable */}
        <div
          className="drawcar-pane"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            orbitRef.current = { active: true, x: e.clientX };
          }}
          onPointerMove={(e) => {
            if (!orbitRef.current.active) return;
            garage3DRef.current?.orbitBy(-(e.clientX - orbitRef.current.x) * 0.01);
            orbitRef.current.x = e.clientX;
          }}
          onPointerUp={() => { orbitRef.current.active = false; }}
          onPointerCancel={() => { orbitRef.current.active = false; }}
        >
          <div ref={stage3DRef} style={{ width: '100%', height: '100%' }} />
          <div className="drawcar-pane-label">Live 3D Garage (Drag to Orbit)</div>
          {carProfile.valid && (
            <>
              {carProfile.carClass && (
                <div
                  style={{
                    position: 'absolute',
                    top: 12,
                    right: 12,
                    padding: '5px 11px',
                    borderRadius: 999,
                    background: 'rgba(10, 15, 30, 0.85)',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    color: '#e0f2fe',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    pointerEvents: 'none',
                  }}
                >
                  {carProfile.carClass.icon} {carProfile.carClass.label} · <span style={{ color: '#34d399' }}>{carProfile.carClass.perk}</span>
                </div>
              )}
              <div className="drawcar-stats-chip">
              <div className="drawcar-stat-item">
                <div className="drawcar-stat-top"><span>Speed</span><span>{carProfile.stats.topSpeed}</span></div>
                <div className="drawcar-stat-bar"><div className="drawcar-stat-fill" style={{ width: `${Math.min(100, carProfile.stats.topSpeed)}%` }} /></div>
              </div>
              <div className="drawcar-stat-item">
                <div className="drawcar-stat-top"><span>Armor</span><span>{carProfile.stats.armor}</span></div>
                <div className="drawcar-stat-bar"><div className="drawcar-stat-fill" style={{ width: `${Math.min(100, carProfile.stats.armor)}%`, background: 'linear-gradient(90deg, #10b981, #34d399)' }} /></div>
              </div>
              <div className="drawcar-stat-item">
                <div className="drawcar-stat-top"><span>Mass</span><span>{carProfile.stats.massKg}kg</span></div>
                <div className="drawcar-stat-bar"><div className="drawcar-stat-fill" style={{ width: `${Math.min(100, Math.round((carProfile.stats.massKg / 2400) * 100))}%`, background: 'linear-gradient(90deg, #f59e0b, #fde047)' }} /></div>
              </div>
            </div>
            </>
          )}
        </div>
      </div>

      <footer className="drawcar-footer">
        <div className="drawcar-group">
          <button
            type="button"
            className="drawcar-pill"
            onClick={() => {
              sounds.playClick();
              liveStrokeRef.current = [];
              renderPad([]);
              setCarProfile({ valid: false, stats: null });
              setErrorMsg('Pad cleared — draw a closed car shape from left to right!');
            }}
          >
            🧽 Clear Pad
          </button>
          <button
            type="button"
            className="drawcar-pill"
            onClick={() => {
              sounds.playClick();
              setShowGuide((g) => !g);
            }}
          >
            {showGuide ? '📐 Guide: ON' : '📐 Guide: OFF'}
          </button>
          <button
            type="button"
            className="drawcar-pill"
            onClick={() => {
              sounds.playClick();
              setStroke(prevStroke);
              setPresetKey('custom');
              setCarProfile(buildCarProfileFromStroke(prevStroke));
              setErrorMsg('');
            }}
          >
            Revert
          </button>
          <span className="drawcar-hint-text">Draw one smooth outline from rear to front</span>
        </div>

        <div className="drawcar-group">
          <button
            type="button"
            className="drawcar-cta"
            disabled={!carProfile.valid}
            onClick={() => {
              sounds.playLockIn();
              triggerHaptic(14);
              setPlayMode('asphalt');
            }}
          >
            Drive &amp; Build City →
          </button>
        </div>
      </footer>
    </div>
  );
}
