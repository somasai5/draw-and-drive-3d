const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { sanitizePiece } = require('./pieceSanitizer');
const { handleSocketClose } = require('./server');

test('sanitizePiece preserves explicit y: 0 on road points and defaults missing y to 0.16', () => {
  const clean = sanitizePiece({
    type: 'road',
    width: 6.5,
    points: [
      { x: 10, y: 0, z: 20 },
      { x: 30, z: 40 },
    ],
  });
  assert.ok(clean);
  assert.equal(clean.points[0].y, 0);
  assert.equal(clean.points[1].y, 0.16);
  assert.equal(clean.width, 6.5);
});

test('sanitizePiece rejects Infinity/NaN and clamps out-of-range coordinates', () => {
  const clean = sanitizePiece({
    type: 'road',
    width: 999,
    points: [
      { x: Infinity, y: -Infinity, z: 99999 },
      { x: -99999, y: NaN, z: 5 },
    ],
  });
  assert.ok(clean);
  assert.equal(clean.width, 16);
  assert.equal(clean.points[0].x, 0);
  assert.equal(clean.points[0].y, 0.16);
  assert.equal(clean.points[0].z, 2000);
  assert.equal(clean.points[1].x, -2000);
  assert.equal(clean.points[1].y, 0.16);
});

test('sanitizePiece rejects unknown types and short roads, clamps props', () => {
  assert.equal(sanitizePiece({ type: 'unknown_thing', x: 0, z: 0 }), null);
  assert.equal(sanitizePiece({ type: 'road', points: [{ x: 0, z: 0 }] }), null);

  const ramp = sanitizePiece({
    type: 'ramp',
    x: 5000,
    y: 0,
    z: -5000,
    yaw: Infinity,
    width: 0.01,
    scale: 99,
  });
  assert.ok(ramp);
  assert.equal(ramp.x, 2000);
  assert.equal(ramp.y, 0);
  assert.equal(ramp.z, -2000);
  assert.equal(ramp.yaw, 0);
  assert.equal(ramp.width, 0.2);
  assert.equal(ramp.scale, 4);
});

test('handleSocketClose ignores stale sockets after reconnect and notifies partner on active close', () => {
  const sentToGuest = [];
  const oldHostWs = { roomCode: 'ABC123', isHost: true, readyState: WebSocket.CLOSED };
  const newHostWs = { roomCode: 'ABC123', isHost: true, readyState: WebSocket.OPEN };
  const guestWs = {
    roomCode: 'ABC123',
    isHost: false,
    readyState: WebSocket.OPEN,
    send: (raw) => sentToGuest.push(JSON.parse(raw)),
  };

  const roomsMap = new Map();
  roomsMap.set('ABC123', {
    code: 'ABC123',
    hostWs: newHostWs,
    guestWs,
    cleanupTimer: null,
  });

  // Old socket timing out must NOT clear newHostWs or notify guest
  const staleResult = handleSocketClose(oldHostWs, roomsMap);
  assert.equal(staleResult, false);
  assert.equal(roomsMap.get('ABC123').hostWs, newHostWs);
  assert.equal(sentToGuest.length, 0);

  // Active socket closing clears hostWs and notifies guest
  const activeResult = handleSocketClose(newHostWs, roomsMap);
  assert.equal(activeResult, true);
  assert.equal(roomsMap.get('ABC123').hostWs, null);
  assert.equal(sentToGuest.length, 1);
  assert.equal(sentToGuest[0].type, 'PARTNER_DISCONNECTED');
});
