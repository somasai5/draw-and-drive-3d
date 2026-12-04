import { loadBlueprint } from '../utils/drawCarModes';
import { sanitizePieceList } from '../utils/pieceSanitizer';
import { sounds } from '../utils/audio';

export default function CommunityModal({
  communityTracks,
  loading = false,
  error = '',
  isOnline,
  onSendPacket,
  stateRef,
  rapierRef,
  onClose,
  showToast,
}) {
  return (
    <div className="dc-help-backdrop" role="dialog" aria-modal="true" aria-labelledby="dc-comm-title" onClick={onClose}>
      <div className="dc-help-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <strong id="dc-comm-title" style={{ color: '#38bdf8', fontSize: '1rem' }}>🗂️ Community Tracks</strong>
          <button type="button" className="dc-tab-btn" onClick={onClose}>✕ Close</button>
        </div>
        {loading ? (
          <p style={{ color: '#94a3b8', fontSize: '0.84rem', margin: '12px 0' }}>
            ⏳ Loading community tracks…
          </p>
        ) : error ? (
          <p role="status" style={{ color: '#fca5a5', fontSize: '0.84rem', margin: '12px 0' }}>
            {error}
          </p>
        ) : communityTracks.length === 0 ? (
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
                    const clean = sanitizePieceList(tr.pieces || []);
                    if (isOnline) {
                      onSendPacket?.({ type: 'DRAWCAR_CONSTRUCT', action: 'load_blueprint', pieces: clean });
                    } else {
                      loadBlueprint(stateRef.current, clean);
                      rapierRef.current?.syncConstructs(stateRef.current.constructs);
                      rapierRef?.current?.respawn(stateRef.current.player.x, stateRef.current.player.y + 1.1, stateRef.current.player.z, 0);
                    }
                    sounds.playLockIn();
                    onClose();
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
  );
}
