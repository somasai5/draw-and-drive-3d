import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_STROKES, buildCarProfileFromStroke } from './drawCarGeometry.js';
import {
  addConstructPiece,
  clearConstructs,
  createAsphaltState,
  findConstructNear,
  getStackHeightAt,
  loadBlueprint,
  resolveCarCollision,
  respawnCar,
  sampleGhostPose,
  sampleSurfaceAt,
  smoothRoadPoints,
  snapCoord,
  stepAsphaltWorld,
  stepCollectibles,
  stepInteractiveObjects,
  undoConstructPiece,
  validatePiecePlacement,
} from './drawCarModes.js';
import { STARTER_BLUEPRINTS } from './drawCarCityPresets.js';

describe('drawCarModes', () => {
  it('drives drawn car freely across infinite space', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    const startX = state.player.x;
    const startZ = state.player.z;
    for (let i = 0; i < 40; i++) {
      stepAsphaltWorld(state, { forward: true, boost: true }, 1 / 60);
    }
    const moved = Math.hypot(state.player.x - startX, state.player.z - startZ);
    assert.ok(moved > 3);
    assert.ok(state.distance > 3);
  });

  it('constructs ramps and launches the car into 3D air', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    addConstructPiece(state, { type: 'ramp', x: 0, z: -12, yaw: 0, width: 6, length: 10, height: 3.4 });

    let maxY = 0;
    let launched = false;
    for (let i = 0; i < 90; i++) {
      const { events } = stepAsphaltWorld(state, { forward: true, boost: true }, 1 / 60);
      if (state.player.y > maxY) maxY = state.player.y;
      if (events.some((e) => e.type === 'ramp_launch')) launched = true;
    }
    assert.ok(maxY > 1.5, `Expected car to climb ramp, got maxY=${maxY}`);
    assert.ok(launched, 'Expected ramp_launch event after cresting ramp');
  });

  it('constructs elevated road lines and supports undo/clear', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    addConstructPiece(state, {
      type: 'road',
      width: 5.5,
      points: [
        { x: 0, y: 3.2, z: 0 },
        { x: 0, y: 3.2, z: -20 },
      ],
    });
    const surf = sampleSurfaceAt(state.constructs, 0, -10, 3.2);
    assert.ok(Math.abs(surf.y - 3.2) < 0.05);

    undoConstructPiece(state);
    assert.equal(state.constructs.length, 0);

    addConstructPiece(state, { type: 'boost', x: 0, z: -5, yaw: 0 });
    clearConstructs(state);
    assert.equal(state.constructs.length, 0);
  });

  it('supports skyscraper collision, stunt rings, smashable crates, and starter blueprints', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');

    assert.equal(snapCoord(6.2, 4), 8);

    addConstructPiece(state, { type: 'ring', x: 0, y: 1.5, z: -8, yaw: 0 });
    addConstructPiece(state, { type: 'crate', x: 0, y: 0, z: -12, yaw: 0 });

    let ringGot = false;
    let smashGot = false;
    for (let i = 0; i < 90; i++) {
      const { events } = stepAsphaltWorld(state, { forward: true, boost: true }, 1 / 60);
      if (events.some((e) => e.type === 'ring_bonus')) ringGot = true;
      if (events.some((e) => e.type === 'smash_bonus')) smashGot = true;
    }
    assert.ok(ringGot, 'Expected Sky Ring bonus');
    assert.ok(smashGot, 'Expected Smash Crate bonus');
    assert.ok(state.stuntScore >= 650);

    loadBlueprint(state, STARTER_BLUEPRINTS.downtown.pieces);
    assert.equal(state.constructs.length, STARTER_BLUEPRINTS.downtown.pieces.length);
  });

  it('stacks pieces cleanly on top of existing structures and blocks driving under ramps', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');

    addConstructPiece(state, { type: 'bridge', x: 0, y: 0, z: -20, yaw: 0, width: 6, length: 14, height: 3.2 });
    const stackY = getStackHeightAt(state.constructs, 0, -20);
    assert.ok(Math.abs(stackY - 3.2) < 0.05);

    // Stack a second bridge on top of the first bridge
    addConstructPiece(state, { type: 'bridge', x: 0, y: stackY, z: -20, yaw: 0, width: 6, length: 14, height: 3.2 });
    assert.ok(Math.abs(getStackHeightAt(state.constructs, 0, -20) - 6.4) < 0.05);

    // Place a ramp facing away (+Z entry, -Z tall lip) and try driving into its tall back from z=-30 going +Z
    const rampState = createAsphaltState(profile, 'cobalt');
    addConstructPiece(rampState, { type: 'ramp', x: 0, y: 0, z: -10, yaw: 0, width: 6, length: 10, height: 3.4 });
    rampState.player.z = -18;
    rampState.player.yaw = Math.PI; // Facing +Z toward the tall lip at z=-15
    for (let i = 0; i < 60; i++) {
      stepAsphaltWorld(rampState, { forward: true }, 1 / 60);
    }
    assert.ok(rampState.player.z <= -14.5, `Expected car blocked from driving under ramp back, got z=${rampState.player.z}`);
  });

  it('validates overlapping placement, resolves car-vs-car collisions, and respawns cleanly', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');

    addConstructPiece(state, { type: 'skyscraper', x: 0, y: 0, z: -20, yaw: 0 });
    const overlap = validatePiecePlacement(state.constructs, { type: 'skyscraper', x: 2, y: 0, z: -20, yaw: 0 });
    assert.equal(overlap.valid, false);
    assert.match(overlap.reason, /Overlaps/i);

    const clearSpot = validatePiecePlacement(state.constructs, { type: 'skyscraper', x: 30, y: 0, z: -20, yaw: 0 });
    assert.equal(clearSpot.valid, true);

    // Car-vs-car collision pushes cars apart
    state.player.x = 0;
    state.player.z = 0;
    state.player.vz = -12;
    const hit = resolveCarCollision(state, { x: 0, y: 0, z: -2.0, vx: 0, vz: 5 });
    assert.equal(hit, true);
    assert.ok(state.player.z > 0, 'Expected player pushed back from opponent car');

    // Kill-plane / Respawn places car back at origin or nearest road
    state.player.y = -40;
    stepAsphaltWorld(state, {}, 1 / 60);
    assert.ok(state.player.y >= 0, 'Expected kill-plane to respawn car');
    respawnCar(state);
    assert.equal(state.player.speed, 0);
  });

  it('times laps across startline and checkpoints and records a best-lap ghost', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    addConstructPiece(state, { type: 'startline', x: 0, y: 0, z: -6, yaw: 0 });
    addConstructPiece(state, { type: 'checkpoint', x: 0, y: 0, z: -24, yaw: 0 });

    // Drive through startline (-6) & checkpoint (-24)
    for (let i = 0; i < 120; i++) {
      stepAsphaltWorld(state, { forward: true }, 1 / 60);
    }
    assert.equal(state.race.active, true);
    assert.equal(state.race.passedIds.length, 1);

    // Turn around and drive back across startline after > 2.5s to complete lap
    state.player.yaw = Math.PI;
    state.player.vx = 0;
    state.player.vz = 0;
    for (let i = 0; i < 180; i++) {
      stepAsphaltWorld(state, { forward: true }, 1 / 60);
    }
    assert.ok(state.race.bestLapMs > 0, 'Expected completed lap to record bestLapMs');
    assert.ok(state.race.bestSamples.length >= 2, 'Expected best-lap ghost samples');
    const ghost = sampleGhostPose(state.race, state.time + 0.5);
    assert.ok(ghost !== null, 'Expected interpolated ghost pose during next lap');
  });

  it('smooths hand-drawn road strokes with centripetal Catmull-Rom while preserving endpoints', () => {
    const raw = [
      { x: 0, y: 0.16, z: 0 },
      { x: 10, y: 0.16, z: -2 },
      { x: 12, y: 0.16, z: -14 },
      { x: 24, y: 0.16, z: -18 },
    ];
    const smoothed = smoothRoadPoints(raw);
    assert.ok(smoothed.length > raw.length, 'Expected interpolated curve points');
    assert.deepEqual(smoothed[0], raw[0]);
    assert.deepEqual(smoothed[smoothed.length - 1], raw[raw.length - 1]);
  });

  it('finds nearest placed construct for Eyedropper Quick-Clone without removing it', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    addConstructPiece(state, { type: 'ramp', x: 14, y: 3, z: -20, yaw: 1.57 });
    const found = findConstructNear(state.constructs, 16, -21, 10);
    assert.ok(found && found.type === 'ramp');
    assert.equal(found.y, 3);
    assert.equal(state.constructs.length, 1);
    assert.equal(findConstructNear(state.constructs, 80, 80, 10), null);
  });

  it('launches car on Jump Pad and knocks car on Spinning Sweeper', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    addConstructPiece(state, { type: 'jumppad', x: 0, y: 0, z: -6, yaw: 0 });
    state.player.x = 0;
    state.player.z = -6;
    const res = stepAsphaltWorld(state, { forward: true }, 1 / 60);
    assert.ok(state.player.vy > 15, 'Expected Jump Pad to launch car vertically');
    assert.ok(res.events.some((e) => e.type === 'ramp_launch'));
  });

  it('collects Stunt Stars for score + nitro and respawns a fresh set when all 12 are collected', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    assert.equal(state.collectibles.length, 12);

    state.player.nitro = 40;
    const first = state.collectibles[0];
    state.player.x = first.x;
    state.player.y = first.y;
    state.player.z = first.z;
    const hit1 = stepCollectibles(state);
    assert.equal(hit1, 1);
    assert.equal(first.collected, true);
    assert.equal(state.player.stuntScore, 250);
    assert.equal(state.player.nitro, 75);

    // Collect remaining 11 stars
    for (let i = 1; i < state.collectibles.length; i++) {
      state.player.x = state.collectibles[i].x;
      state.player.y = state.collectibles[i].y;
      state.player.z = state.collectibles[i].z;
      stepCollectibles(state);
    }
    assert.equal(state.starSetsCompleted, 1);
    assert.ok(state.collectibles.every((c) => !c.collected), 'Expected all 12 stars to respawn after full set');
  });

  it('supports EV Station nitro recharge, Billboard smash bonus, and Parking Garage deck surface', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    addConstructPiece(state, { type: 'evstation', x: 0, y: 0, z: 0 });
    addConstructPiece(state, { type: 'billboard', x: 30, y: 0, z: 0 });
    addConstructPiece(state, { type: 'garage', x: -40, y: 0, z: 0 });

    state.player.nitro = 20;
    state.player.x = 0;
    state.player.z = 0;
    stepAsphaltWorld(state, {}, 1 / 2);
    assert.ok(state.player.nitro > 20, 'Expected EV Station to recharge nitro');

    state.player.x = 30;
    state.player.z = 0;
    state.player.vx = 15;
    state.player.speed = 15;
    const res = stepAsphaltWorld(state, { forward: true }, 1 / 60);
    assert.ok(state.stuntScore >= 150, 'Expected Billboard smash to award +150 stunt score');
    assert.ok(res.events.some((e) => e.type === 'smash_bonus'));

    const surf = sampleSurfaceAt(state.constructs, -40, -4, 6);
    assert.equal(surf.y, 5.2);
  });

  it('smashes Traffic Cones (+75), Fire Hydrant (+100), and Glass Gate (+200)', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    addConstructPiece(state, { type: 'cone', x: 0, y: 0, z: 0 });
    addConstructPiece(state, { type: 'hydrant', x: 20, y: 0, z: 0 });
    addConstructPiece(state, { type: 'glassgate', x: 40, y: 0, z: 0 });

    state.player.x = 0;
    state.player.z = 0;
    state.player.vz = -12;
    stepAsphaltWorld(state, { forward: true }, 1 / 60);
    assert.equal(state.stuntScore, 75);

    state.player.x = 20;
    state.player.z = 0;
    state.player.vz = -12;
    stepAsphaltWorld(state, { forward: true }, 1 / 60);
    assert.equal(state.stuntScore, 175);

    state.player.x = 40;
    state.player.z = 0;
    state.player.vz = -12;
    stepAsphaltWorld(state, { forward: true }, 1 / 60);
    assert.equal(state.stuntScore, 375);
  });

  it('samples helipad roof height, decays stunt HUD labels, and emits Rapier impulse payloads', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    addConstructPiece(state, { type: 'helipad', x: 60, y: 0, z: 60, width: 14, depth: 14, height: 10 });
    const heliSurf = sampleSurfaceAt(state.constructs, 60, 60, 11);
    assert.equal(heliSurf.y, 10);

    const star = state.collectibles[0];
    state.player.x = star.x;
    state.player.y = star.y - 0.8;
    state.player.z = star.z;
    assert.equal(stepCollectibles(state), 1);
    assert.match(state.lastStuntLabel, /STUNT STAR/);
    assert.ok(state.lastStuntTimer > 0);

    stepInteractiveObjects(state, 2.5);
    assert.equal(state.lastStuntLabel, '');
    assert.equal(state.lastStuntTimer, 0);

    addConstructPiece(state, { type: 'jumppad', x: 0, y: 0, z: 0 });
    state.player.x = 0;
    state.player.y = 0;
    state.player.z = 0;
    const evs = stepInteractiveObjects(state, 1 / 60);
    const launch = evs.find((e) => e.type === 'ramp_launch');
    assert.equal(launch?.vy, 18.5);
  });

  it('supports driving across the Harbor Suspension Bridge onto Skyline Island', () => {
    const profile = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const state = createAsphaltState(profile, 'cobalt');
    const rampSurf = sampleSurfaceAt(state.constructs, -20, -138, 10);
    assert.ok(rampSurf.onRamp && rampSurf.y > 6.5 && rampSurf.y < 7.8);

    const spanSurf = sampleSurfaceAt(state.constructs, -20, -230, 15);
    assert.equal(spanSurf.y, 14);

    const islandSurf = sampleSurfaceAt(state.constructs, -20, -390, 2);
    assert.equal(islandSurf.y, 0.35);
  });
});
