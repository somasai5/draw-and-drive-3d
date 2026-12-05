import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import HomeScene3D from './components/HomeScene3D';
import { CAR_PAINTS } from './utils/drawCarGeometry';
import './App.css';

const loadDrawCarScreen = () => import('./components/DrawCarScreen');
const DrawCarScreen = lazy(loadDrawCarScreen);

const SHOWROOM_PRESETS = ['coupe', 'truck'];

const HUB_FEATURES = (
  <div className="hub-features" aria-hidden="true">
    <div className="hub-feature-pill">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 19l7-7 3 3-7 7-3-3z" /><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
      </svg>
      <span>Sketch Car</span>
    </div>
    <div className="hub-feature-pill">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 21h18M5 21V7l7-4 7 4v14" />
      </svg>
      <span>Build City</span>
    </div>
    <div className="hub-feature-pill">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" />
      </svg>
      <span>Free-Roam</span>
    </div>
  </div>
);

const WS_URL = import.meta.env.VITE_WS_URL || (
  typeof window !== 'undefined'
    ? (window.location.protocol === 'https:'
      ? `wss://${window.location.host}`
      : `ws://${window.location.hostname}:3001`)
    : 'ws://localhost:3001'
);

const SESSION_STORAGE_KEY = 'dc_online_session_v1';

function readSavedSession() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return { code: '', token: '' };
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return { code: '', token: '' };
    const parsed = JSON.parse(raw);
    return {
      code: typeof parsed?.code === 'string' ? parsed.code : '',
      token: typeof parsed?.token === 'string' ? parsed.token : '',
    };
  } catch {
    return { code: '', token: '' };
  }
}

function saveSession(session) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (session?.code && session?.token) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {}
}

export default function App() {
  const [mode, setMode] = useState('menu'); // 'menu' | 'waiting' | 'play'
  const [name, setName] = useState(() => `Driver_${Math.floor(100 + Math.random() * 900)}`);
  const [roomCode, setRoomCode] = useState('');
  const [joinInput, setJoinInput] = useState(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().slice(0, 8);
  });
  const [copiedMsg, setCopiedMsg] = useState('');
  const [opponentName, setOpponentName] = useState('CYBER BOT');
  const [isOnline, setIsOnline] = useState(false);
  const [isHost, setIsHost] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [pingMs, setPingMs] = useState(null);
  const [showroomPaint, setShowroomPaint] = useState('cobalt');
  const [showroomPreset, setShowroomPreset] = useState('coupe');

  const wsRef = useRef(null);
  const packetListenerRef = useRef(null);
  const sessionRef = useRef(readSavedSession());
  const pendingOpenRef = useRef(null);
  const msgQueueRef = useRef([]);
  const intentionalCloseRef = useRef(false);
  const reconnectTimerRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const lastMsgAtRef = useRef(Date.now());
  const heartbeatRef = useRef(null);

  const clearReconnectTimer = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  };

  const clearHeartbeat = () => {
    if (heartbeatRef.current) {
      clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
  };

  const flushQueue = (ws) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    while (msgQueueRef.current.length > 0) {
      const next = msgQueueRef.current.shift();
      ws.send(JSON.stringify(next));
    }
  };

  const connectWs = (onOpen) => {
    intentionalCloseRef.current = false;
    clearReconnectTimer();

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      onOpen(wsRef.current);
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.CONNECTING) {
      pendingOpenRef.current = onOpen;
      return;
    }

    pendingOpenRef.current = onOpen;
    setConnecting(true);
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;
    ws.onopen = () => {
      lastMsgAtRef.current = Date.now();
      clearHeartbeat();
      heartbeatRef.current = setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (Date.now() - lastMsgAtRef.current > 35000) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'PING', clientTime: Date.now() }));
      }, 12000);

      const action = pendingOpenRef.current;
      pendingOpenRef.current = null;
      action?.(ws);
      flushQueue(ws);
    };
    ws.onmessage = (ev) => {
      lastMsgAtRef.current = Date.now();
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'PONG') {
          if (typeof msg.clientTime === 'number') {
            setPingMs(Math.max(1, Date.now() - msg.clientTime));
          }
          return;
        }
        if (msg.type === 'ROOM_CREATED') {
          setConnecting(false);
          sessionRef.current = { code: msg.code, token: msg.token || '' };
          saveSession(sessionRef.current);
          setRoomCode(msg.code);
          setIsHost(true);
          setIsOnline(true);
          setStatusMsg('');
          setMode('waiting');
        } else if (msg.type === 'DRAWCAR_GAME_START') {
          setConnecting(false);
          sessionRef.current = {
            code: msg.code || sessionRef.current.code,
            token: msg.token || sessionRef.current.token,
          };
          saveSession(sessionRef.current);
          reconnectAttemptRef.current = 0;
          setOpponentName(msg.opponentName || 'Rival');
          setIsHost(Boolean(msg.isHost));
          setIsOnline(true);
          setStatusMsg('');
          setMode('play');
        } else if (msg.type === 'RECONNECTED') {
          setConnecting(false);
          reconnectAttemptRef.current = 0;
          setRoomCode(msg.code || sessionRef.current.code);
          setIsHost(Boolean(msg.isHost));
          if (msg.opponentName) setOpponentName(msg.opponentName);
          setIsOnline(true);
          setStatusMsg('');
          setMode('play');
          flushQueue(ws);
        } else if (msg.type === 'PARTNER_DISCONNECTED') {
          setStatusMsg(msg.message || 'Player disconnected — waiting for reconnect…');
          packetListenerRef.current?.(msg);
        } else if (msg.type === 'PARTNER_RECONNECTED') {
          setStatusMsg('');
          packetListenerRef.current?.(msg);
        } else if (msg.type === 'ERROR') {
          setConnecting(false);
          if (msg.message === 'Room expired' || msg.message === 'Invalid reconnect token') {
            sessionRef.current = { code: '', token: '' };
            saveSession(null);
          }
          setStatusMsg(msg.message || 'Connection error');
        } else if (msg.type === 'ROOM_DISBANDED') {
          sessionRef.current = { code: '', token: '' };
          saveSession(null);
          msgQueueRef.current = [];
          intentionalCloseRef.current = true;
          setStatusMsg(msg.message || 'Other player left the room.');
          setIsOnline(false);
          setMode('menu');
        } else {
          packetListenerRef.current?.(msg);
        }
      } catch (err) {
        console.warn('Malformed WebSocket message:', err);
      }
    };
    ws.onerror = () => {
      setConnecting(false);
      setStatusMsg('Could not reach multiplayer server. You can still play Solo!');
    };
    ws.onclose = () => {
      setConnecting(false);
      clearHeartbeat();
      if (wsRef.current === ws) wsRef.current = null;
      if (intentionalCloseRef.current) return;
      const { code, token } = sessionRef.current;
      if (!code || !token) return;
      if (reconnectAttemptRef.current >= 6) {
        setStatusMsg('Connection lost. Return to hub or play Solo.');
        return;
      }
      const jitter = Math.random() * 400;
      const delay = Math.min(8000, 1000 * (1.35 ** reconnectAttemptRef.current) + jitter);
      reconnectAttemptRef.current += 1;
      setStatusMsg('Connection lost — reconnecting…');
      reconnectTimerRef.current = setTimeout(() => {
        connectWs((sock) => sock.send(JSON.stringify({ type: 'RECONNECT', code, token })));
      }, delay);
    };
  };

  useEffect(() => {
    // Restore saved session after accidental reload
    const saved = sessionRef.current;
    if (saved.code && saved.token && !joinInput) {
      connectWs((sock) => sock.send(JSON.stringify({ type: 'RECONNECT', code: saved.code, token: saved.token })));
    }

    const triggerImmediateReconnect = () => {
      const { code, token } = sessionRef.current;
      if (!code || !token || intentionalCloseRef.current) return;
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        reconnectAttemptRef.current = 0;
        connectWs((sock) => sock.send(JSON.stringify({ type: 'RECONNECT', code, token })));
      }
    };

    const onVis = () => {
      if (document.visibilityState === 'visible') triggerImmediateReconnect();
    };
    window.addEventListener('online', triggerImmediateReconnect);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      window.removeEventListener('online', triggerImmediateReconnect);
      document.removeEventListener('visibilitychange', onVis);
      intentionalCloseRef.current = true;
      clearReconnectTimer();
      clearHeartbeat();
      wsRef.current?.close();
    };
  }, []);

  const sendPacket = (pkt) => {
    const payload = { ...pkt, code: roomCode || sessionRef.current.code };
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    } else if (pkt.type !== 'DRAWCAR_POS' && msgQueueRef.current.length < 25) {
      msgQueueRef.current.push(payload);
    }
  };

  const leaveRoom = () => {
    intentionalCloseRef.current = true;
    clearReconnectTimer();
    clearHeartbeat();
    msgQueueRef.current = [];
    sessionRef.current = { code: '', token: '' };
    saveSession(null);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    }
    wsRef.current?.close();
    wsRef.current = null;
    setPingMs(null);
    setIsOnline(false);
    setMode('menu');
  };

  if (mode === 'play') {
    return (
      <Suspense
        fallback={(
          <div className="hub-shell" style={{ display: 'grid', placeItems: 'center', color: '#e2e8f0' }}>
            <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '0.95rem', letterSpacing: '0.04em' }}>
              ⚡ Loading 3D Garage & World…
            </div>
          </div>
        )}
      >
        <DrawCarScreen
          playerName={name}
          opponentName={opponentName}
          isHost={isHost}
          isOnline={isOnline}
          packetListenerRef={packetListenerRef}
          onSendPacket={sendPacket}
          onBackToHub={leaveRoom}
        />
      </Suspense>
    );
  }

  return (
    <div className="hub-shell">
      <HomeScene3D paintId={showroomPaint} presetKey={showroomPreset} />
      <div className="hub-vignette" aria-hidden="true" />

      <div className="hub-stage">
        <section className="hub-showcase">
          <div className="hub-brand">
            <span className="hub-badge">WebGL 3D Engine · Real-Time Physics</span>
            <h1 className="hub-title">
              DRAW &amp; <span className="hub-title-accent">DRIVE 3D</span>
            </h1>
            <p className="hub-subtitle">
              Sketch any custom 3D vehicle, sculpt stunt cities with garages, loops, and jumps, and drive free-roam solo or online.
            </p>
          </div>

          <div className="hub-showroom-bar" role="group" aria-label="3D showroom preview controls">
            {SHOWROOM_PRESETS.map((key) => (
              <button
                key={key}
                type="button"
                className={`hub-chip-btn ${showroomPreset === key ? 'hub-chip-btn--active' : ''}`}
                onClick={() => setShowroomPreset(key)}
              >
                {key === 'coupe' ? 'Coupe' : 'Truck'}
              </button>
            ))}
            <span style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.14)' }} aria-hidden="true" />
            {CAR_PAINTS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Preview ${p.name} paint`}
                aria-pressed={showroomPaint === p.id}
                className={`hub-swatch ${showroomPaint === p.id ? 'hub-swatch--active' : ''}`}
                style={{ background: p.hex }}
                onClick={() => setShowroomPaint(p.id)}
              />
            ))}
          </div>
        </section>

        <main className="hub-card">
          {mode === 'waiting' ? (
            <>
              <div className="hub-wait-box">
                <div className="hub-field-label" style={{ marginBottom: 2 }}>Share Room Code</div>
                <div className="hub-room-code">{roomCode}</div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="hub-btn hub-btn--join"
                    onClick={() => {
                      navigator.clipboard?.writeText(roomCode)
                        ?.then(() => setCopiedMsg('Code copied!'))
                        ?.catch(() => setCopiedMsg('Copy failed — select code manually'));
                      setTimeout(() => setCopiedMsg(''), 1800);
                    }}
                  >
                    Copy Code
                  </button>
                  <button
                    type="button"
                    className="hub-btn hub-btn--join"
                    style={{ borderColor: 'rgba(16,185,129,0.5)', background: 'rgba(16,185,129,0.16)', color: '#a7f3d0' }}
                    onClick={() => {
                      const url = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
                      navigator.clipboard?.writeText(url)
                        ?.then(() => setCopiedMsg('Invite link copied!'))
                        ?.catch(() => setCopiedMsg('Copy failed — share code manually'));
                      setTimeout(() => setCopiedMsg(''), 1800);
                    }}
                  >
                    Copy Invite Link
                  </button>
                </div>
                {copiedMsg && (
                  <div role="status" aria-live="polite" style={{ marginTop: 8, fontSize: '0.78rem', color: '#34d399', fontWeight: 700 }}>
                    {copiedMsg}
                  </div>
                )}
                <div style={{ marginTop: 10, fontSize: '0.78rem', color: '#cbd5e1', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <span className="hub-pulse-dot" aria-hidden="true" />
                  Waiting for another player to join…{pingMs ? ` (${pingMs}ms)` : ''}
                </div>
              </div>
              <button type="button" className="hub-btn hub-btn--ghost" onClick={leaveRoom}>
                Cancel
              </button>
            </>
          ) : (
            <>
              {HUB_FEATURES}

              <div>
                <label htmlFor="dc-driver-name" className="hub-field-label">Driver Callsign</label>
                <input
                  id="dc-driver-name"
                  name="driverName"
                  className="hub-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={18}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Driver_123…"
                />
              </div>

              <button
                type="button"
                className="hub-btn hub-btn--solo"
                onMouseEnter={() => void loadDrawCarScreen()}
                onFocus={() => void loadDrawCarScreen()}
                onClick={() => {
                  setIsOnline(false);
                  setIsHost(true);
                  setOpponentName('CYBER BOT');
                  setMode('play');
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <polygon points="6,4 20,12 6,20" />
                </svg>
                Play Solo + Bot Rival
              </button>

              <div className="hub-online-box">
                <button
                  type="button"
                  disabled={connecting}
                  className="hub-btn hub-btn--online"
                  onMouseEnter={() => void loadDrawCarScreen()}
                  onFocus={() => void loadDrawCarScreen()}
                  onClick={() => connectWs((ws) => ws.send(JSON.stringify({ type: 'CREATE_ROOM', name })))}
                >
                  {connecting ? 'Connecting…' : 'Create Online Room'}
                </button>
                <div className="hub-join-row">
                  <input
                    aria-label="Room code"
                    name="roomCode"
                    className="hub-input"
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                    onFocus={() => void loadDrawCarScreen()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const code = joinInput.trim().toUpperCase();
                        if (!code) {
                          setStatusMsg('Enter a room code first.');
                          return;
                        }
                        connectWs((ws) => {
                          sessionRef.current = { code, token: '' };
                          ws.send(JSON.stringify({ type: 'JOIN_ROOM', code, name }));
                        });
                      }
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="ABC123…"
                    style={{ flex: 1, letterSpacing: '0.1em', fontVariantNumeric: 'tabular-nums' }}
                  />
                  <button
                    type="button"
                    disabled={connecting}
                    className="hub-btn hub-btn--join"
                    onClick={() => {
                      const code = joinInput.trim().toUpperCase();
                      if (!code) {
                        setStatusMsg('Enter a room code first.');
                        return;
                      }
                      connectWs((ws) => {
                        sessionRef.current = { code, token: '' };
                        ws.send(JSON.stringify({ type: 'JOIN_ROOM', code, name }));
                      });
                    }}
                  >
                    {connecting ? '…' : 'Join'}
                  </button>
                </div>
              </div>

              {statusMsg && (
                <div role="status" aria-live="polite" className="hub-status-error">
                  {statusMsg}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
