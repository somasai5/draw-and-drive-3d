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
  const [opponentName, setOpponentName] = useState('🤖 CYBER BOT');
  const [isOnline, setIsOnline] = useState(false);
  const [isHost, setIsHost] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');

  const wsRef = useRef(null);
  const packetListenerRef = useRef(null);

  const connectWs = (onOpen) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      onOpen(wsRef.current);
      return;
    }
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;
    ws.onopen = () => onOpen(ws);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'ROOM_CREATED') {
          setRoomCode(msg.code);
          setIsHost(true);
          setIsOnline(true);
          setMode('waiting');
        } else if (msg.type === 'DRAWCAR_GAME_START') {
          setOpponentName(msg.opponentName || 'Partner');
          setIsHost(Boolean(msg.isHost));
          setIsOnline(true);
          setMode('play');
        } else if (msg.type === 'ERROR') {
          setStatusMsg(msg.message || 'Connection error');
        } else if (msg.type === 'ROOM_DISBANDED') {
          setStatusMsg('Partner left the room.');
          setMode('menu');
        } else {
          packetListenerRef.current?.(msg);
        }
      } catch {}
    };
    ws.onerror = () => setStatusMsg('Could not reach multiplayer server. You can still play Solo!');
  };

  useEffect(() => () => { wsRef.current?.close(); }, []);

  const sendPacket = (pkt) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ ...pkt, code: roomCode }));
    }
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
        onBackToHub={() => {
          wsRef.current?.close();
          setIsOnline(false);
          setMode('menu');
        }}
      />
    );
  }

  return (
    <div style={{
      minHeight: '100dvh',
      display: 'grid',
      placeItems: 'center',
      padding: 20,
      background: 'radial-gradient(circle at top, #0f172a 0%, #040711 70%)',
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
          style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 12 }}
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
              {copiedMsg && <div style={{ marginTop: 6, fontSize: '0.76rem', color: '#34d399', fontWeight: 700 }}>{copiedMsg}</div>}
              <div style={{ marginTop: 8, fontSize: '0.74rem', color: '#94a3b8' }}>Waiting for your friend to join…</div>
            </div>
            <button
              type="button"
              onClick={() => { wsRef.current?.close(); setMode('menu'); }}
              style={{ padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={18}
              placeholder="Your driver name"
              style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', background: '#090d1a', color: '#f8fafc' }}
            />
            <button
              type="button"
              onClick={() => {
                setIsOnline(false);
                setIsHost(true);
                setOpponentName('🤖 CYBER BOT');
                setMode('play');
              }}
              style={{ padding: '12px 16px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#10b981,#059669)', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
            >
              🚀 Play Solo + Bot Rival
            </button>
            <button
              type="button"
              onClick={() => connectWs((ws) => ws.send(JSON.stringify({ type: 'CREATE_ROOM', name })))}
              style={{ padding: '12px 16px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#0ea5e9,#2563eb)', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
            >
              🌐 Create 2-Player Room
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                placeholder="ROOM CODE"
                style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.18)', background: '#090d1a', color: '#f8fafc' }}
              />
              <button
                type="button"
                onClick={() => connectWs((ws) => ws.send(JSON.stringify({ type: 'JOIN_ROOM', code: joinInput.trim(), name })))}
                style={{ padding: '10px 16px', borderRadius: 10, border: '1px solid rgba(56,189,248,0.5)', background: 'rgba(56,189,248,0.18)', color: '#38bdf8', fontWeight: 800, cursor: 'pointer' }}
              >
                Join
              </button>
            </div>
            {statusMsg && <div style={{ color: '#fb7185', fontSize: '0.82rem' }}>{statusMsg}</div>}
          </>
        )}
      </div>
    </div>
  );
}
