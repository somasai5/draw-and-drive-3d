import { useState } from 'react';
import { sounds } from '../utils/audio';

export default function PauseModal({
  muted,
  onToggleMute,
  onOpenHelp,
  onResume,
  onExit,
}) {
  const [confirmExit, setConfirmExit] = useState(false);

  return (
    <div
      className="dc-help-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dc-pause-title"
      onClick={onResume}
    >
      <div className="dc-help-modal" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong id="dc-pause-title" style={{ color: '#38bdf8', fontSize: '1.05rem' }}>
            Paused
          </strong>
          <button
            type="button"
            className="dc-tab-btn"
            aria-label="Resume game"
            onClick={onResume}
          >
            Resume
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            className="dc-pop-action"
            style={{ minHeight: 44, justifyContent: 'center', fontSize: '0.86rem' }}
            onClick={() => {
              sounds.playClick();
              onResume();
            }}
          >
            Resume Driving
          </button>

          <button
            type="button"
            className="dc-pop-action"
            style={{ minHeight: 44, justifyContent: 'center', fontSize: '0.86rem' }}
            onClick={() => {
              onToggleMute();
              sounds.playClick();
            }}
          >
            {muted ? 'Audio: Muted (Tap to Unmute)' : 'Audio: On (Tap to Mute)'}
          </button>

          <button
            type="button"
            className="dc-pop-action"
            style={{ minHeight: 44, justifyContent: 'center', fontSize: '0.86rem' }}
            onClick={() => {
              sounds.playClick();
              onResume();
              onOpenHelp();
            }}
          >
            Controls & Keybinds
          </button>

          {!confirmExit ? (
            <button
              type="button"
              className="dc-pop-action"
              style={{
                minHeight: 44,
                justifyContent: 'center',
                fontSize: '0.86rem',
                borderColor: 'rgba(239, 68, 68, 0.45)',
                color: '#fca5a5',
              }}
              onClick={() => {
                sounds.playClick();
                setConfirmExit(true);
              }}
            >
              Exit to Hub
            </button>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="dc-pop-action"
                style={{ minHeight: 44, justifyContent: 'center' }}
                onClick={() => setConfirmExit(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="dc-pop-action"
                style={{
                  minHeight: 44,
                  justifyContent: 'center',
                  background: 'rgba(220, 38, 38, 0.4)',
                  borderColor: 'rgba(239, 68, 68, 0.7)',
                  color: '#fecaca',
                }}
                onClick={onExit}
              >
                Confirm Exit
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
