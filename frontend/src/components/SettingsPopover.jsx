import { useState } from 'react';
import { BIOME_PRESETS } from '../config/gameConfig';
import {
  deleteSaveSlot,
  listSaveSlots,
  loadSlotFromStorage,
  saveSlotToStorage,
} from '../utils/drawCarCityPresets';
import { loadBlueprint, respawnCar } from '../utils/drawCarModes';
import { sanitizePieceList } from '../utils/pieceSanitizer';
import { decodeTrackCode, encodeTrackCode, safeSetItem } from '../utils/storage';
import { clearTerrainSculpts } from '../utils/terrain';
import { sounds } from '../utils/audio';

export default function SettingsPopover({
  timeOfDay,
  setTimeOfDay,
  dayNightSpeed,
  setDayNightSpeed,
  weather,
  setWeather,
  biome,
  setBiome,
  roadTheme,
  setRoadTheme,
  quality,
  setQuality,
  musicOn,
  setMusicOn,
  underglow,
  setUnderglow,
  showGhost,
  setShowGhost,
  reduceMotion,
  setReduceMotion,
  colorblindMode,
  setColorblindMode,
  saveSlots,
  setSaveSlots,
  arenaRef,
  stateRef,
  rapierRef,
  sendConstruct,
  setShowSettings,
  setPhotoMode,
  setShowHelp,
  showToast,
}) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteCode, setPasteCode] = useState('');
  const [savingSlot, setSavingSlot] = useState(null);
  const [slotName, setSlotName] = useState('');

  return (
    <div className="dc-popover" role="dialog" aria-modal="true" aria-label="World & Graphics Settings" onClick={(e) => e.stopPropagation()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
        <span style={{ color: '#38bdf8', fontSize: '0.74rem', fontWeight: 800, letterSpacing: '0.06em' }}>SETTINGS</span>
        <button
          type="button"
          className="dc-pop-action"
          style={{ padding: '2px 8px', fontSize: '0.72rem' }}
          aria-label="Close settings"
          onClick={() => setShowSettings(false)}
        >
          ✕
        </button>
      </div>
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
        <span className="dc-pop-lbl">Biome</span>
        <div className="dc-seg" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
          {Object.entries(BIOME_PRESETS).map(([id, b]) => (
            <button
              key={id}
              type="button"
              className={`dc-seg-btn ${biome === id ? 'dc-seg-btn--active' : ''}`}
              onClick={() => {
                setBiome(id);
                arenaRef.current?.setBiome(id);
                sounds.playClick();
              }}
            >
              {b.label.split(' ')[1]}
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
            rapierRef?.current?.respawn(stateRef.current.player.x, stateRef.current.player.y + 1.1, stateRef.current.player.z, 0);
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
            const next = !showGhost;
            setShowGhost(next);
            sounds.playClick();
          }}
        >
          👻 Ghost: {showGhost ? 'ON' : 'OFF'}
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
          onClick={() => setPasteOpen((o) => !o)}
        >
          📥 Paste Track
        </button>
        <button
          type="button"
          className="dc-pop-action"
          onClick={() => {
            clearTerrainSculpts();
            arenaRef.current?.refreshTerrainGeometry();
            rapierRef?.current?.rebuildTerrainCollider();
            sounds.playClick();
            showToast('Terrain flattened');
          }}
        >
          🏞 Flat Land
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
        <button
          type="button"
          className="dc-pop-action"
          onClick={() => {
            const next = !colorblindMode;
            setColorblindMode(next);
            safeSetItem('dc_colorblind_mode', next);
            arenaRef.current?.setColorblindMode(next);
            sounds.playClick();
          }}
        >
          {colorblindMode ? '👁 Colors: Safe' : '👁 Colors: Std'}
        </button>
      </div>
      {pasteOpen && (
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <input
            type="text"
            value={pasteCode}
            onChange={(e) => setPasteCode(e.target.value)}
            placeholder="Paste track code…"
            aria-label="Track code"
            style={{
              flex: 1,
              minWidth: 0,
              padding: '5px 8px',
              borderRadius: 8,
              border: '1px solid rgba(56,189,248,0.4)',
              background: 'rgba(15,23,42,0.85)',
              color: '#f8fafc',
              fontSize: '0.72rem',
            }}
          />
          <button
            type="button"
            className="dc-pop-action"
            style={{ padding: '4px 10px' }}
            onClick={() => {
              if (!pasteCode.trim()) return;
              try {
                const { name: trackName, pieces } = decodeTrackCode(pasteCode.trim());
                const clean = sanitizePieceList(pieces);
                if (clean.length === 0) throw new Error('Empty');
                loadBlueprint(stateRef.current, clean);
                rapierRef.current?.syncConstructs(stateRef.current.constructs);
                rapierRef?.current?.respawn(stateRef.current.player.x, stateRef.current.player.y + 1.1, stateRef.current.player.z, 0);
                sendConstruct('load_blueprint', clean);
                sounds.playLockIn();
                setPasteCode('');
                setPasteOpen(false);
                setShowSettings(false);
                showToast(`Loaded "${trackName}" (${clean.length} pieces)!`);
              } catch {
                showToast('Invalid track code');
              }
            }}
          >
            Load
          </button>
        </div>
      )}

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
                  if (savingSlot === s.slot) {
                    saveSlotToStorage(s.slot, slotName.trim() || `Track ${s.slot + 1}`, stateRef.current.constructs || []);
                    setSaveSlots(listSaveSlots());
                    setSavingSlot(null);
                    sounds.playLockIn();
                    showToast(`Saved to Slot ${s.slot + 1}`);
                  } else {
                    setSavingSlot(s.slot);
                    setSlotName(s.pieceCount > 0 ? s.name : `Track ${s.slot + 1}`);
                  }
                }}
              >
                {savingSlot === s.slot ? 'Confirm' : 'Save'}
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
                      rapierRef?.current?.respawn(stateRef.current.player.x, stateRef.current.player.y + 1.1, stateRef.current.player.z, 0);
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
        {savingSlot !== null && (
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <input
              type="text"
              value={slotName}
              onChange={(e) => setSlotName(e.target.value)}
              placeholder={`Track ${savingSlot + 1}`}
              aria-label="Save slot name"
              style={{
                flex: 1,
                minWidth: 0,
                padding: '4px 8px',
                borderRadius: 8,
                border: '1px solid rgba(56,189,248,0.4)',
                background: 'rgba(15,23,42,0.85)',
                color: '#f8fafc',
                fontSize: '0.72rem',
              }}
            />
            <button
              type="button"
              className="dc-pop-action"
              style={{ padding: '4px 8px', fontSize: '0.68rem' }}
              onClick={() => setSavingSlot(null)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
