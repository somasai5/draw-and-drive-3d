const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const compression = require('compression');
const WebSocket = require('ws');
const {
  MAX_PIECES_PER_ROOM,
  sanitizePiece,
  finiteNum,
} = require('./pieceSanitizer');

const PORT = process.env.PORT || 3001;
const TRACKS_FILE = path.join(__dirname, 'tracks.json');

function readCommunityTracks() {
  try {
    if (!fs.existsSync(TRACKS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(TRACKS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCommunityTracks(list) {
  try {
    fs.writeFileSync(TRACKS_FILE, JSON.stringify(list.slice(0, 50), null, 2));
  } catch {}
}

const app = express();
app.use(compression());
app.use(express.json({ limit: '512kb' }));
app.get('/health', (_req, res) => res.json({ ok: true, game: 'draw-and-drive-3d' }));

app.get('/api/tracks', (_req, res) => {
  res.json({ tracks: readCommunityTracks() });
});

const publishCooldowns = new Map();

app.post('/api/tracks', (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'anon';
  const now = Date.now();
  if (now - (publishCooldowns.get(ip) || 0) < 10000) {
    return res.status(429).json({ error: 'Please wait a few seconds before publishing again' });
  }
  publishCooldowns.set(ip, now);
  const rawName = String(req.body?.name || '').trim().slice(0, 36);
  const rawAuthor = String(req.body?.author || 'Builder').trim().slice(0, 20);
  const rawPieces = Array.isArray(req.body?.pieces) ? req.body.pieces : [];
  if (!rawName || rawPieces.length === 0) {
    return res.status(400).json({ error: 'Track name and at least 1 piece required' });
  }
  const cleanPieces = rawPieces.slice(0, MAX_PIECES_PER_ROOM).map(sanitizePiece).filter(Boolean);
  if (cleanPieces.length === 0) {
    return res.status(400).json({ error: 'No valid pieces in track' });
  }
  const track = {
    id: crypto.randomBytes(6).toString('hex'),
    name: rawName,
    author: rawAuthor || 'Builder',
    pieceCount: cleanPieces.length,
    createdAt: Date.now(),
    pieces: cleanPieces,
  };
  const next = [track, ...readCommunityTracks()].slice(0, 50);
  writeCommunityTracks(next);
  return res.json({ ok: true, track });
});

const distDir = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(distDir));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));

const server = http.createServer(app);
const wss = new WebSocket.Server({ server, maxPayload: 1024 * 1024 });

const rooms = new Map();

function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(out) ? genCode() : out;
}

function send(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function handleSocketClose(ws, roomsMap = rooms) {
  const room = roomsMap.get(ws.roomCode);
  if (!room) return false;
  let partnerWs = null;
  if (ws.isHost) {
    if (room.hostWs !== ws) return false;
    room.hostWs = null;
    partnerWs = room.guestWs;
  } else {
    if (room.guestWs !== ws) return false;
    room.guestWs = null;
    partnerWs = room.hostWs;
  }

  if (partnerWs && partnerWs.readyState === WebSocket.OPEN) {
    send(partnerWs, { type: 'PARTNER_DISCONNECTED', message: 'Partner disconnected — waiting for reconnect…' });
  }

  // Keep waiting rooms alive for 10 min (mobile app switch) and active rooms for 60s
  if (!room.hostWs && !room.guestWs) {
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
    const graceMs = room.status === 'waiting' ? 600000 : 60000;
    room.cleanupTimer = setTimeout(() => roomsMap.delete(room.code), graceMs);
  }
  return true;
}

// Sweep abandoned rooms every 5 minutes
const roomSweeperInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const idleMs = now - (room.lastActivityAt || now);
    const disconnected = !room.hostWs && !room.guestWs;
    if (idleMs > 30 * 60 * 1000 || (disconnected && idleMs > 10 * 60 * 1000)) {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      rooms.delete(code);
    }
  }
}, 5 * 60 * 1000);
if (roomSweeperInterval.unref) roomSweeperInterval.unref();

// Heartbeat every 10s to detect dead sockets
const heartbeatInterval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 10000);
if (heartbeatInterval.unref) heartbeatInterval.unref();

wss.on('close', () => clearInterval(heartbeatInterval));

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'PING') {
      return send(ws, { type: 'PONG', clientTime: Number(msg.clientTime) || Date.now() });
    }

    if (msg.type === 'CREATE_ROOM') {
      const code = genCode();
      const token = crypto.randomBytes(8).toString('hex');
      const room = {
        code,
        status: 'waiting',
        lastActivityAt: Date.now(),
        hostWs: ws,
        guestWs: null,
        hostToken: token,
        guestToken: null,
        hostName: String(msg.name || 'Host').slice(0, 18),
        guestName: '',
        hostProfile: null,
        guestProfile: null,
        pieces: [],
        nextPieceId: 1,
        worldVersion: 0,
        cleanupTimer: null,
      };
      rooms.set(code, room);
      ws.roomCode = code;
      ws.isHost = true;
      ws.playerToken = token;
      return send(ws, { type: 'ROOM_CREATED', code, token });
    }

    if (msg.type === 'JOIN_ROOM') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'ERROR', message: 'Room not found' });
      if (room.guestWs && room.guestWs.readyState === WebSocket.OPEN) {
        return send(ws, { type: 'ERROR', message: 'Room is full' });
      }
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }
      const token = crypto.randomBytes(8).toString('hex');
      room.guestWs = ws;
      room.guestToken = token;
      room.guestName = String(msg.name || 'Guest').slice(0, 18);
      room.status = 'playing';
      room.lastActivityAt = Date.now();
      ws.roomCode = code;
      ws.isHost = false;
      ws.playerToken = token;

      const seed = Math.floor(Math.random() * 999999);
      send(room.hostWs, { type: 'DRAWCAR_GAME_START', code, seed, opponentName: room.guestName, isHost: true, token: room.hostToken });
      send(room.guestWs, { type: 'DRAWCAR_GAME_START', code, seed, opponentName: room.hostName, isHost: false, token: room.guestToken });
      send(room.guestWs, { type: 'DRAWCAR_WORLD_SNAPSHOT', pieces: room.pieces, sculpts: room.sculpts || [], worldVersion: room.worldVersion });
      return;
    }

    if (msg.type === 'RECONNECT') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'ERROR', message: 'Room expired' });
      const isHost = msg.token && msg.token === room.hostToken;
      const isGuest = msg.token && msg.token === room.guestToken;
      if (!isHost && !isGuest) return send(ws, { type: 'ERROR', message: 'Invalid reconnect token' });

      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }
      ws.roomCode = code;
      ws.isHost = isHost;
      ws.playerToken = msg.token;
      if (isHost) room.hostWs = ws;
      else room.guestWs = ws;

      send(ws, {
        type: 'RECONNECTED',
        code,
        isHost,
        opponentName: isHost ? (room.guestName || 'Partner') : (room.hostName || 'Partner'),
      });
      send(ws, { type: 'DRAWCAR_WORLD_SNAPSHOT', pieces: room.pieces, sculpts: room.sculpts || [], worldVersion: room.worldVersion });
      const oppProfile = isHost ? room.guestProfile : room.hostProfile;
      if (oppProfile) send(ws, { type: 'DRAWCAR_OPP_PROFILE', ...oppProfile });
      const partnerWs = isHost ? room.guestWs : room.hostWs;
      if (partnerWs) send(partnerWs, { type: 'PARTNER_RECONNECTED' });
      return;
    }

    const room = rooms.get(ws.roomCode);
    if (!room) return;
    room.lastActivityAt = Date.now();
    const oppWs = ws.isHost ? room.guestWs : room.hostWs;

    if (msg.type === 'LEAVE_ROOM') {
      if (oppWs) send(oppWs, { type: 'ROOM_DISBANDED', message: 'Partner left the room.' });
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      rooms.delete(room.code);
      ws.roomCode = null;
      return;
    }

    if (msg.type === 'REQUEST_WORLD_SNAPSHOT') {
      send(ws, { type: 'DRAWCAR_WORLD_SNAPSHOT', pieces: room.pieces, sculpts: room.sculpts || [], worldVersion: room.worldVersion });
      const oppProfile = ws.isHost ? room.guestProfile : room.hostProfile;
      if (oppProfile) send(ws, { type: 'DRAWCAR_OPP_PROFILE', ...oppProfile });
      return;
    }

    if (msg.type === 'DRAWCAR_CAR_PROFILE') {
      const payload = {
        carProfile: msg.carProfile && msg.carProfile.valid ? msg.carProfile : null,
        paintId: typeof msg.paintId === 'string' ? msg.paintId.slice(0, 24) : 'cobalt',
      };
      if (ws.isHost) room.hostProfile = payload;
      else room.guestProfile = payload;
      send(oppWs, { type: 'DRAWCAR_OPP_PROFILE', ...payload });
    } else if (msg.type === 'DRAWCAR_POS') {
      send(oppWs, {
        type: 'DRAWCAR_OPP_POS',
        t: finiteNum(msg.t, Date.now(), 0, Number.MAX_SAFE_INTEGER),
        x: finiteNum(msg.x, 0, -2000, 2000),
        y: finiteNum(msg.y, 0, -50, 500),
        z: finiteNum(msg.z, 0, -2000, 2000),
        vx: finiteNum(msg.vx, 0, -400, 400),
        vz: finiteNum(msg.vz, 0, -400, 400),
        yaw: finiteNum(msg.yaw, 0, -100, 100),
        speed: finiteNum(msg.speed, 0, -400, 400),
        boosting: Boolean(msg.boosting),
        stuntScore: finiteNum(msg.stuntScore, 0, 0, 10000000),
        paintId: typeof msg.paintId === 'string' ? msg.paintId.slice(0, 24) : 'crimson',
      });
    } else if (msg.type === 'DRAWCAR_CONSTRUCT') {
      const action = msg.action;
      if (action === 'add') {
        if (room.pieces.length >= MAX_PIECES_PER_ROOM) return;
        const clean = sanitizePiece(msg.piece);
        if (!clean) return;
        clean.id = room.nextPieceId++;
        clean.owner = ws.isHost ? 'host' : 'guest';
        room.pieces.push(clean);
        room.worldVersion++;
        const out = { type: 'DRAWCAR_OPP_CONSTRUCT', action: 'add', piece: clean, worldVersion: room.worldVersion };
        send(room.hostWs, out);
        send(room.guestWs, out);
      } else if (action === 'remove' && msg.id != null) {
        const before = room.pieces.length;
        room.pieces = room.pieces.filter((p) => p.id !== msg.id);
        if (room.pieces.length !== before) {
          room.worldVersion++;
          const out = { type: 'DRAWCAR_OPP_CONSTRUCT', action: 'remove', id: msg.id, worldVersion: room.worldVersion };
          send(room.hostWs, out);
          send(room.guestWs, out);
        }
      } else if (action === 'undo') {
        const owner = ws.isHost ? 'host' : 'guest';
        for (let i = room.pieces.length - 1; i >= 0; i--) {
          if (room.pieces[i].owner === owner) {
            const [removed] = room.pieces.splice(i, 1);
            room.worldVersion++;
            const out = { type: 'DRAWCAR_OPP_CONSTRUCT', action: 'remove', id: removed.id, worldVersion: room.worldVersion };
            send(room.hostWs, out);
            send(room.guestWs, out);
            break;
          }
        }
      } else if (action === 'clear') {
        room.pieces = [];
        room.sculpts = [];
        room.worldVersion++;
        const out = { type: 'DRAWCAR_OPP_CONSTRUCT', action: 'clear', worldVersion: room.worldVersion };
        send(room.hostWs, out);
        send(room.guestWs, out);
      } else if (action === 'sculpt') {
        const now = Date.now();
        if (now - (ws.lastSculptAt || 0) < 55) return;
        ws.lastSculptAt = now;
        if (!Array.isArray(room.sculpts)) room.sculpts = [];
        if (room.sculpts.length >= 160) room.sculpts.shift();
        const stamp = {
          x: finiteNum(msg.x, 0, -900, 900),
          z: finiteNum(msg.z, 0, -900, 900),
          delta: finiteNum(msg.delta, 2.5, -12, 12),
          radius: finiteNum(msg.radius, 20, 6, 60),
        };
        room.sculpts.push(stamp);
        if (room.sculpts.length > 64) room.sculpts.shift();
        room.worldVersion++;
        send(oppWs, { type: 'DRAWCAR_OPP_CONSTRUCT', action: 'sculpt', stamp, worldVersion: room.worldVersion });
      } else if (action === 'load_blueprint' && Array.isArray(msg.pieces)) {
        room.pieces = [];
        for (const rawP of msg.pieces.slice(0, MAX_PIECES_PER_ROOM)) {
          const clean = sanitizePiece(rawP);
          if (clean) {
            clean.id = room.nextPieceId++;
            clean.owner = ws.isHost ? 'host' : 'guest';
            room.pieces.push(clean);
          }
        }
        room.worldVersion++;
        const snap = { type: 'DRAWCAR_WORLD_SNAPSHOT', pieces: room.pieces, sculpts: room.sculpts || [], worldVersion: room.worldVersion };
        send(room.hostWs, snap);
        send(room.guestWs, snap);
      }
    }
  });

  ws.on('close', () => {
    handleSocketClose(ws, rooms);
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Draw & Drive 3D server listening on :${PORT}`));
}

module.exports = {
  app,
  server,
  wss,
  rooms,
  sanitizePiece,
  handleSocketClose,
};
