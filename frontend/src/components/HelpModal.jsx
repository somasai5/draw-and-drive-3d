import { formatKeyLabel, resetKeybinds } from '../utils/useInputMode';

export default function HelpModal({
  keybinds,
  setKeybindsState,
  rebindingAction,
  setRebindingAction,
  onClose,
}) {
  return (
    <div className="dc-help-backdrop" role="dialog" aria-modal="true" aria-labelledby="dc-help-title" onClick={onClose}>
      <div className="dc-help-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong id="dc-help-title" style={{ color: '#38bdf8', fontSize: '1rem' }}>🎮 Controls & Shortcuts</strong>
          <button type="button" className="dc-tab-btn" onClick={onClose}>✕ Close</button>
        </div>
        <div className="dc-help-grid">
          <div>
            <strong style={{ color: '#fde047' }}>🚗 Drive & Walk Mode</strong><br />
            {formatKeyLabel(keybinds.forward)} / {formatKeyLabel(keybinds.backward)} / {formatKeyLabel(keybinds.left)} / {formatKeyLabel(keybinds.right)} — Drive<br />
            {formatKeyLabel(keybinds.boost)} — Nitro Boost<br />
            {formatKeyLabel(keybinds.handbrake)} — Handbrake / Drift<br />
            F — Exit / Enter Car (Space Jump)<br />
            R — Respawn · C — Camera · P — Photo<br />
            B / Enter — Build · H — Clean HUD · F3/F4 — Debug
          </div>
          <div>
            <strong style={{ color: '#34d399' }}>🛠 Build Mode</strong><br />
            WASD + Q/E — Free-Fly Camera<br />
            Shift / Ctrl — Fast / Slow Fly<br />
            Right-Drag — Pan · Alt-Drag — Orbit<br />
            Wheel / Alt+Wheel — Zoom / Height<br />
            R / Shift+R — Rotate 90° / 15°<br />
            M — Mirror · I — Pick · Ctrl+Z/Y — Undo/Redo<br />
            1 / 2 / 3 / Home — Top / Iso / Street / Frame
          </div>
        </div>
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.12)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong style={{ color: '#bae6fd', fontSize: '0.84rem' }}>⌨️ Rebind Driving Keys (click a key, then press new key)</strong>
            <button
              type="button"
              className="dc-tab-btn"
              onClick={() => setKeybindsState(resetKeybinds())}
            >
              Reset Defaults
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {[
              { id: 'forward', label: 'Forward' },
              { id: 'backward', label: 'Reverse' },
              { id: 'left', label: 'Steer Left' },
              { id: 'right', label: 'Steer Right' },
              { id: 'boost', label: 'Nitro Boost' },
              { id: 'handbrake', label: 'Handbrake' },
            ].map((act) => (
              <button
                key={act.id}
                type="button"
                className="dc-pop-action"
                style={{ justifyContent: 'space-between', padding: '5px 8px', fontSize: '0.74rem' }}
                onClick={() => setRebindingAction(act.id)}
              >
                <span>{act.label}</span>
                <strong style={{ color: rebindingAction === act.id ? '#fde047' : '#38bdf8' }}>
                  {rebindingAction === act.id ? 'Press key…' : formatKeyLabel(keybinds[act.id])}
                </strong>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
