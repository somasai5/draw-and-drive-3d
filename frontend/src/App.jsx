import { useEffect, useRef, useState } from 'react';
import DrawCarScreen from './components/DrawCarScreen';

const WS_URL = import.meta.env.VITE_WS_URL || (
  typeof window !== 'undefined'
    ? (window.location.protocol === 'https:'
      ? `wss://${window.location.host}`
      : `ws://${window.location.hostname}:3001`)
    : 'ws://localhost:3001'
);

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

  const wsRef = useRef(null);
  const packetListenerRef = useRef(null);
  const sessionRef = useRef({ code: '', token: '' });
  const pendingOpenRef = useRef(null);
  const intentionalCloseRef = useRef(false);
  const reconnectTimerRef = useRef(null);
  const reconnectAttemptRef = useRef(0);

  const clearReconnectTimer = () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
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
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;
    ws.onopen = () => {
      const action = pendingOpenRef.current;
      pendingOpenRef.current = null;
      action?.(ws);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'ROOM_CREATED') {
          sessionRef.current = { code: msg.code, token: msg.token || '' };
          setRoomCode(msg.code);
          setIsHost(true);
          setIsOnline(true);
          setStatusMsg('');
          setMode('waiting');
        } else if (msg.type === 'DRAWCAR_GAME_START') {
          sessionRef.current = {
            code: msg.code || sessionRef.current.code,
            token: msg.token || sessionRef.current.token,
          };
          reconnectAttemptRef.current = 0;
          setOpponentName(msg.opponentName || 'Rival');
          setIsHost(Boolean(msg.isHost));
          setIsOnline(true);
          setStatusMsg('');
          setMode('play');
        } else if (msg.type === 'RECONNECTED') {
          reconnectAttemptRef.current = 0;
          setIsOnline(true);
          setStatusMsg('');
        } else if (msg.type === 'PARTNER_DISCONNECTED') {
          setStatusMsg(msg.message || 'Player disconnected — waiting for reconnect…');
          packetListenerRef.current?.(msg);
        } else if (msg.type === 'PARTNER_RECONNECTED') {
          setStatusMsg('');
          packetListenerRef.current?.(msg);
        } else if (msg.type === 'ERROR') {
          setStatusMsg(msg.message || 'Connection error');
        } else if (msg.type === 'ROOM_DISBANDED') {
          sessionRef.current = { code: '', token: '' };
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
    ws.onerror = () => setStatusMsg('Could not reach multiplayer server. You can still play Solo!');
    ws.onclose = () => {
      if (wsRef.current === ws) wsRef.current = null;
      if (intentionalCloseRef.current) return;
      const { code, token } = sessionRef.current;
      if (!code || !token) return;
      if (reconnectAttemptRef.current >= 6) {
        setStatusMsg('Connection lost. Return to hub or play Solo.');
        return;
      }
      const delay = Math.min(8000, 1000 * (2 ** reconnectAttemptRef.current));
      reconnectAttemptRef.current += 1;
      setStatusMsg('Connection lost — reconnecting…');
      reconnectTimerRef.current = setTimeout(() => {
        connectWs((sock) => sock.send(JSON.stringify({ type: 'RECONNECT', code, token })));
      }, delay);
    };
  };

  useEffect(() => () => {
    intentionalCloseRef.current = true;
    clearReconnectTimer();
    wsRef.current?.close();
  }, []);

  const sendPacket = (pkt) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ ...pkt, code: roomCode || sessionRef.current.code }));
    }
  };

  const leaveRoom = () => {
    intentionalCloseRef.current = true;
    clearReconnectTimer();
    sessionRef.current = { code: '', token: '' };
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    }
    wsRef.current?.close();
    wsRef.current = null;
    setIsOnline(false);
    setMode('menu');
  };

  if (mode === 'play') {
    return (
      <DrawCarScreen
        playerName={name}
        opponentName={opponentName}
        isHost={isHost}
        isOnline={isOnline}
        packetListenerRef={packetListenerRef}
        onSendPacket={sendPacket}
        onBackToHub={leaveRoom}
      />
    );
  }

  return (
    <div style={{
      minHeight: '100dvh',
      display: 'grid',
      placeItems: 'center',
      padding: 'max(16px, env(safe-area-inset-top, 16px)) max(16px, env(safe-area-inset-right, 16px)) max(16px, env(safe-area-inset-bottom, 16px)) max(16px, env(safe-area-inset-left, 16px))',
      overscrollBehavior: 'none',
      background: 'radial-gradient(circle at top, #0f172a 0%, #040711 70%)',
      boxSizing: 'border-box',
    }}>
      <div style={{
        width: '100%',
        maxWidth: 440,
        padding: 24,
        borderRadius: 20,
        background: 'rgba(15, 23, 42, 0.88)',
        border: '1px solid rgba(56, 189, 248, 0.35)',
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.6)',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}>
        <img
          src="/art/drawcar_hero.jpg"
          alt="Draw & Drive 3D"
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
          style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 12, background: '#0b1120' }}
        />
        <h1 style={{ margin: 0, fontSize: '1.5rem', color: '#38bdf8' }}>🏎️ Draw & Drive 3D</h1>
        <p style={{ margin: 0, fontSize: '0.88rem', color: '#94a3b8' }}>
          Sketch any 3D car, build stunt cities together, and drive with infinite time.
        </p>

        {mode === 'waiting' ? (
          <>
            <div style={{ padding: 14, borderRadius: 12, background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.25)', textAlign: 'center' }}>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8', letterSpacing: '0.08em' }}>SHARE ROOM CODE</div>
              <div style={{ fontSize: '1.9rem', fontWeight: 900, letterSpacing: '0.16em', color: '#fde047', margin: '4px 0' }}>{roomCode}</div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(roomCode);
                    setCopiedMsg('Code copied!');
                    setTimeout(() => setCopiedMsg(''), 1800);
                  }}
                  style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(56,189,248,0.45)', background: 'rgba(56,189,248,0.16)', color: '#bae6fd', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  📋 Copy Code
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
                    navigator.clipboard?.writeText(url);
                    setCopiedMsg('Invite link copied!');
                    setTimeout(() => setCopiedMsg(''), 1800);
                  }}
                  style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(16,185,129,0.45)', background: 'rgba(16,185,129,0.16)', color: '#a7f3d0', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  🔗 Copy Invite Link
                </button>
              </div>
              {copiedMsg && <div role="status" aria-live="polite" style={{ marginTop: 6, fontSize: '0.76rem', color: '#34d399', fontWeight: 700 }}>{copiedMsg}</div>}
              <div style={{ marginTop: 8, fontSize: '0.74rem', color: '#cbd5e1', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 8px #38bdf8' }} />
                Waiting for another player to join…
              </div>
            </div>
            <button
              type="button"
              onClick={leaveRoom}
              style={{ minHeight: 44, padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#e2e8f0', cursor: 'pointer', fontWeight: 600 }}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <input
              aria-label="Your driver name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={18}
              placeholder="Your driver name"
              style={{ minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.22)', background: '#090d1a', color: '#f8fafc', fontSize: '0.92rem' }}
            />
            <button
              type="button"
              onClick={() => {
                setIsOnline(false);
                setIsHost(true);
                setOpponentName('CYBER BOT');
                setMode('play');
              }}
              style={{ minHeight: 46, padding: '12px 16px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#10b981,#059669)', color: '#fff', fontWeight: 800, cursor: 'pointer', fontSize: '0.92rem' }}
            >
              Play Solo + Bot Rival
            </button>
            <button
              type="button"
              onClick={() => connectWs((ws) => ws.send(JSON.stringify({ type: 'CREATE_ROOM', name })))}
              style={{ minHeight: 46, padding: '12px 16px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#0ea5e9,#2563eb)', color: '#fff', fontWeight: 800, cursor: 'pointer', fontSize: '0.92rem' }}
            >
              Create Online Room
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                aria-label="Room code"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                placeholder="ROOM CODE"
                style={{ flex: 1, minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.22)', background: '#090d1a', color: '#f8fafc', fontSize: '0.92rem' }}
              />
              <button
                type="button"
                onClick={() => connectWs((ws) => {
                  const code = joinInput.trim().toUpperCase();
                  sessionRef.current = { code, token: '' };
                  ws.send(JSON.stringify({ type: 'JOIN_ROOM', code, name }));
                })}
                style={{ minHeight: 44, minWidth: 72, padding: '10px 16px', borderRadius: 10, border: '1px solid rgba(56,189,248,0.55)', background: 'rgba(56,189,248,0.18)', color: '#7dd3fc', fontWeight: 800, cursor: 'pointer' }}
              >
                Join
              </button>
            </div>
            {statusMsg && <div role="status" aria-live="polite" style={{ color: '#fda4af', fontSize: '0.84rem', fontWeight: 600 }}>{statusMsg}</div>}
          </>
        )}
      </div>
    </div>
  );
}
