/**
 * rapierWorld.js — Real 3D rigid-body & raycast-vehicle physics powered by @dimforge/rapier3d-compat.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { SIM_CONFIG } from '../config/gameConfig';
import { TERRAIN_SEGS, TERRAIN_SIZE, getTerrainHeightAt } from '../utils/terrain';

let initPromise = null;
export function initRapier() {
  if (!initPromise) initPromise = RAPIER.init();
  return initPromise;
}

export class RapierVehicleWorld {
  constructor(carProfile) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.carProfile = carProfile;
    this.constructBodies = new Map();
    this._syncedIds = new Set();
    this.steerAngle = 0;

    this.groundBody = null;
    this.rebuildTerrainCollider();
    this._buildStaticWorldColliders();

    // Kinematic opponent car collider for real car-vs-car collisions
    this.oppBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(6, -50, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.95, 0.55, 1.9).setFriction(0.3).setRestitution(0.35), this.oppBody);

    this._createVehicle(carProfile);
  }

  rebuildTerrainCollider() {
    if (this.groundBody) {
      this.world.removeRigidBody(this.groundBody);
      this.groundBody = null;
    }
    const n = TERRAIN_SEGS + 1;
    const verts = new Float32Array(n * n * 3);
    const half = TERRAIN_SIZE * 0.5;
    const step = TERRAIN_SIZE / TERRAIN_SEGS;
    for (let iz = 0; iz < n; iz++) {
      const z = -half + iz * step;
      for (let ix = 0; ix < n; ix++) {
        const x = -half + ix * step;
        const idx = (iz * n + ix) * 3;
        verts[idx] = x;
        verts[idx + 1] = getTerrainHeightAt(x, z);
        verts[idx + 2] = z;
      }
    }
    const indices = [];
    for (let iz = 0; iz < TERRAIN_SEGS; iz++) {
      for (let ix = 0; ix < TERRAIN_SEGS; ix++) {
        const a = iz * n + ix;
        const b = a + 1;
        const c = a + n;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    this.groundBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(verts, new Uint32Array(indices)).setFriction(1.0).setRestitution(0.05),
      this.groundBody
    );
  }

  _buildStaticWorldColliders() {
    // Drivable North-South Harbor Suspension Bridge (x = -20, z = -118..-342) + Skyline Island
    const bridgeBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    // Main elevated bridge deck (y = 14.0 top)
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(7, 1.1, 72).setTranslation(-20, 12.9, -230).setFriction(1.0),
      bridgeBody
    );
    // Bridge side guardrails
    for (const rx of [-26.8, -13.2]) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.25, 0.7, 72).setTranslation(rx, 14.5, -230),
        bridgeBody
      );
    }
    // South approach ramp (z -118 -> -158 rising 0.25 -> 14.0)
    const southVerts = new Float32Array([
      -27, 0.25, -118, -13, 0.25, -118,
      -27, 0, -158, -13, 0, -158,
      -27, 14.0, -158, -13, 14.0, -158,
    ]);
    const southCol = RAPIER.ColliderDesc.convexHull(southVerts);
    if (southCol) this.world.createCollider(southCol.setFriction(1.0), bridgeBody);
    // North island ramp (z -302 -> -342 descending 14.0 -> 0.25)
    const northVerts = new Float32Array([
      -27, 0.25, -342, -13, 0.25, -342,
      -27, 0, -302, -13, 0, -302,
      -27, 14.0, -302, -13, 14.0, -302,
    ]);
    const northCol = RAPIER.ColliderDesc.convexHull(northVerts);
    if (northCol) this.world.createCollider(northCol.setFriction(1.0), bridgeBody);
    // Skyline Island plaza deck (x = -110..70, z = -440..-340, top y = 0.35)
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(90, 0.7, 50).setTranslation(-20, -0.35, -390).setFriction(1.0),
      bridgeBody
    );
  }

  _createVehicle(carProfile) {
    const massKg = Math.max(650, Math.min(2400, carProfile?.stats?.massKg || 1100));
    this.chassisBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 1.1, 8)
        .setLinearDamping(0.06)
        .setAngularDamping(0.62)
    );

    const chassisCol = RAPIER.ColliderDesc.cuboid(0.88, 0.42, 1.85)
      .setMass(massKg)
      .setCenterOfMass({ x: 0, y: -0.32, z: -0.1 })
      .setFriction(0.35)
      .setRestitution(0.08);
    this.world.createCollider(chassisCol, this.chassisBody);

    this.vehicle = this.world.createVehicleController(this.chassisBody);

    const frontZ = -(carProfile?.frontAxle ?? 1.15);
    const rearZ = -(carProfile?.rearAxle ?? -1.15);
    const wheelPositions = [
      { x: -0.9, y: 0.15, z: frontZ },
      { x: 0.9, y: 0.15, z: frontZ },
      { x: -0.9, y: 0.15, z: rearZ },
      { x: 0.9, y: 0.15, z: rearZ },
    ];

    const dir = { x: 0, y: -1, z: 0 };
    const axle = { x: -1, y: 0, z: 0 };

    wheelPositions.forEach((wp, i) => {
      this.vehicle.addWheel(wp, dir, axle, 0.36, 0.44);
      this.vehicle.setWheelMaxSuspensionTravel(i, 0.24);
      this.vehicle.setWheelSuspensionStiffness(i, 42);
      this.vehicle.setWheelSuspensionCompression(i, 5.4);
      this.vehicle.setWheelSuspensionRelaxation(i, 6.2);
      this.vehicle.setWheelMaxSuspensionForce(i, massKg * 30);
      this.vehicle.setWheelFrictionSlip(i, 2.3);
      this.vehicle.setWheelSideFrictionStiffness(i, 1.45);
    });
  }

  respawn(x = 0, y = 1.2, z = 8, yaw = 0) {
    this.chassisBody.setTranslation({ x, y, z }, true);
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    const half = yaw * 0.5;
    this.chassisBody.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
  }

  syncConstructs(constructs = []) {
    let changed = constructs.length !== this._syncedIds.size;
    if (!changed) {
      for (let i = 0; i < constructs.length; i++) {
        if (!this._syncedIds.has(constructs[i].id)) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;

    this._syncedIds.clear();
    for (let i = 0; i < constructs.length; i++) {
      this._syncedIds.add(constructs[i].id);
    }

    for (const [id, entry] of this.constructBodies.entries()) {
      if (!this._syncedIds.has(id)) {
        this.world.removeRigidBody(entry.body);
        this.constructBodies.delete(id);
      }
    }

    for (const c of constructs) {
      if (this.constructBodies.has(c.id)) continue;
      const body = this._buildConstructBody(c);
      if (body) this.constructBodies.set(c.id, { body, type: c.type });
    }
  }

  _buildConstructBody(c) {
    const y = c.y || 0;
    const yaw = c.yaw || 0;
    const rot = { x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) };

    if (c.type === 'skyscraper' || c.type === 'tower' || c.type === 'helipad' || c.type === 'house') {
      const defW = c.type === 'helipad' ? 14 : (c.type === 'tower' || c.type === 'house') ? 9 : 10;
      const defH = c.type === 'helipad' ? 38 : c.type === 'tower' ? 40 : c.type === 'house' ? 4.4 : 34;
      const hw = (c.width || defW) * 0.5;
      const hd = (c.depth || defW) * 0.5;
      const h = c.height || defH;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, y + h * 0.5, c.z).setRotation(rot)
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hw, h * 0.5, hd).setRestitution(0.1), body);
      return body;
    }

    if (c.type === 'grandstand' || c.type === 'paddock') {
      const hw = c.type === 'grandstand' ? 10 : 6;
      const hd = c.type === 'grandstand' ? 4.5 : 4;
      const h = c.type === 'grandstand' ? 8.5 : 4.2;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, y + h * 0.5, c.z).setRotation(rot)
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hw, h * 0.5, hd).setRestitution(0.1), body);
      return body;
    }

    if (c.type === 'garage') {
      const w = c.width || 16;
      const d = c.depth || 18;
      const h = c.height || 5.2;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, y, c.z).setRotation(rot)
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(w * 0.5, 0.15, d * 0.5).setTranslation(0, 0.15, 0), body);
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(w * 0.5, 0.22, d * 0.325).setTranslation(0, h - 0.22, -d * 0.175), body);
      const rampVerts = new Float32Array([
        -w * 0.45, 0, d * 0.5,
        0, 0, d * 0.5,
        -w * 0.45, 0, d * 0.15,
        0, 0, d * 0.15,
        -w * 0.45, h, d * 0.15,
        0, h, d * 0.15,
      ]);
      const rampCol = RAPIER.ColliderDesc.convexHull(rampVerts);
      if (rampCol) this.world.createCollider(rampCol.setFriction(1.0), body);
      return body;
    }

    if (c.type === 'bridge') {
      const hw = (c.width || 5.5) * 0.5;
      const hl = (c.length || 14) * 0.5;
      const h = c.height || 3.2;
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, y, c.z).setRotation(rot)
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hw, 0.25, hl).setTranslation(0, h - 0.25, 0),
        body
      );
      return body;
    }

    if (c.type === 'ramp' || c.type === 'megaramp') {
      const isMega = c.type === 'megaramp';
      const hw = (c.width || (isMega ? 9.0 : 5.5)) * 0.5;
      const hl = (c.length || (isMega ? 16 : 10)) * 0.5;
      const h = c.height || (isMega ? 6.2 : 3.4);
      const verts = new Float32Array([
        -hw, 0, hl,
        hw, 0, hl,
        -hw, 0, -hl,
        hw, 0, -hl,
        -hw, h, -hl,
        hw, h, -hl,
      ]);
      const col = RAPIER.ColliderDesc.convexHull(verts);
      if (col) {
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, y, c.z).setRotation(rot)
        );
        this.world.createCollider(col.setFriction(1.0), body);
        return body;
      }
    }

    if (c.type === 'tunnel') {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, y, c.z).setRotation(rot)
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(3.7, 0.12, 9).setTranslation(0, 0.12, 0), body);
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.35, 2.7, 9).setTranslation(-3.35, 2.7, 0), body);
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.35, 2.7, 9).setTranslation(3.35, 2.7, 0), body);
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(3.7, 0.35, 9).setTranslation(0, 5.7, 0), body);
      return body;
    }

    if (c.type === 'barrier') {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, y + 0.5, c.z).setRotation(rot)
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(2.1, 0.5, 0.45).setRestitution(0.25), body);
      return body;
    }

    if (c.type === 'fountain') {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, y + 0.5, c.z)
      );
      this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.5, 6.5), body);
      return body;
    }

    if (c.type === 'crate') {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, y + 0.65, c.z).setRotation(rot)
      );
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.65, 1.1).setMass(22).setRestitution(0.25), body);
      return body;
    }

    if (c.type === 'road' && Array.isArray(c.points) && c.points.length >= 2) {
      const hw = (c.width || 5.8) * 0.5;
      const pts = c.points;
      const n = pts.length;
      const verts = new Float32Array(n * 2 * 3);
      const indices = [];
      for (let i = 0; i < n; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(n - 1, i + 1)];
        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const len = Math.hypot(tx, tz) || 1;
        const rx = -tz / len;
        const rz = tx / len;
        const py = pts[i].y || 0.16;
        verts[i * 6] = pts[i].x - rx * hw;
        verts[i * 6 + 1] = py;
        verts[i * 6 + 2] = pts[i].z - rz * hw;
        verts[i * 6 + 3] = pts[i].x + rx * hw;
        verts[i * 6 + 4] = py;
        verts[i * 6 + 5] = pts[i].z + rz * hw;
        if (i < n - 1) {
          const a = i * 2;
          indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      this.world.createCollider(RAPIER.ColliderDesc.trimesh(verts, new Uint32Array(indices)).setFriction(1.0), body);
      return body;
    }

    return null;
  }

  step(input, dt, state, opponent) {
    this.syncConstructs(state.constructs || []);

    if (opponent && typeof opponent.x === 'number') {
      const oy = opponent.yaw || 0;
      this.oppBody.setNextKinematicTranslation({ x: opponent.x, y: (opponent.y || 0) + 0.55, z: opponent.z });
      this.oppBody.setNextKinematicRotation({ x: 0, y: Math.sin(oy * 0.5), z: 0, w: Math.cos(oy * 0.5) });
    }

    const r = state.player;
    const throttle = typeof input.moveY === 'number' && Math.abs(input.moveY) > 0.05
      ? input.moveY
      : (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const rawSteer = typeof input.moveX === 'number' && Math.abs(input.moveX) > 0.05
      ? -input.moveX
      : (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const boost = Boolean(input.boost) && r.nitro > 4;

    r.boosting = boost;
    if (boost) r.nitro = Math.max(0, r.nitro - 22 * dt);
    else r.nitro = Math.min(r.maxNitro, r.nitro + 14 * dt);

    const vel = this.chassisBody.linvel();
    const speed = Math.hypot(vel.x, vel.z);
    const maxSpd = 26 + (this.carProfile?.stats?.topSpeed || 60) * 0.14;
    const speedRatio = Math.min(1, speed / maxSpd);

    // Speed-sensitive steering with smooth ramp
    const targetSteer = rawSteer * (0.58 - speedRatio * 0.36);
    this.steerAngle += (targetSteer - this.steerAngle) * (1 - Math.exp(-12 * dt));
    this.vehicle.setWheelSteering(0, this.steerAngle);
    this.vehicle.setWheelSteering(1, this.steerAngle);

    // Torque curve fading near top speed + nitro boost
    const mass = this.chassisBody.mass();
    const torqueFade = Math.max(0.12, 1 - speedRatio * 0.78);
    const engineForce = throttle * mass * 16.5 * torqueFade * (boost ? 1.55 : 1.0);
    const brakeForce = Math.abs(throttle) < 0.05 ? mass * 0.45 : 0;

    const baseSlip = state.weather === 'rain' ? 1.45 : 2.3;
    const drifting = Boolean(input.handbrake) && speed > 6;
    for (let i = 0; i < 4; i++) {
      this.vehicle.setWheelEngineForce(i, engineForce);
      this.vehicle.setWheelBrake(i, brakeForce);
      this.vehicle.setWheelFrictionSlip(i, drifting && i >= 2 ? 0.92 : baseSlip);
    }

    // Extra forward push when boosting
    if (boost) {
      const q = this.chassisBody.rotation();
      const fwdX = -2 * (q.x * q.z + q.w * q.y);
      const fwdZ = -(1 - 2 * (q.x * q.x + q.y * q.y));
      this.chassisBody.applyImpulse({ x: fwdX * mass * 14 * dt, y: 0, z: fwdZ * mass * 14 * dt }, true);
    }

    this.vehicle.updateVehicle(dt);
    this.world.step();

    const pos = this.chassisBody.translation();
    // Apply water resistance when driving in the harbor bay (excluding bridge & Skyline Island)
    if (((pos.z < -122 && pos.z > -338) || pos.x > 136) && pos.y < 0.8) {
      const lv = this.chassisBody.linvel();
      const damp = Math.exp(-2.4 * dt);
      this.chassisBody.setLinvel({ x: lv.x * damp, y: lv.y, z: lv.z * damp }, true);
    }
    const q = this.chassisBody.rotation();
    const newVel = this.chassisBody.linvel();

    r.x = pos.x;
    r.y = Math.max(0, pos.y - 0.35);
    r.z = pos.z;
    r.vx = newVel.x;
    r.vy = newVel.y;
    r.vz = newVel.z;
    r.speed = Math.hypot(newVel.x, newVel.z);
    r.quat = q;
    r.yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
    r.grounded = [0, 1, 2, 3].some((i) => this.vehicle.wheelIsInContact(i));
    r.steer = this.steerAngle;

    // Sync dynamic crate rigid bodies back to renderable construct positions
    if (Array.isArray(state.constructs)) {
      for (const c of state.constructs) {
        if (c.type !== 'crate') continue;
        const entry = this.constructBodies.get(c.id);
        if (!entry) continue;
        const t = entry.body.translation();
        c.x = t.x;
        c.y = Math.max(0, t.y - 0.65);
        c.z = t.z;
      }
    }

    // Kill-plane safety
    if (pos.y < SIM_CONFIG.killPlaneY || Math.abs(pos.x) > SIM_CONFIG.worldBounds || Math.abs(pos.z) > SIM_CONFIG.worldBounds) {
      this.respawn(0, 1.2, 8, 0);
    }

    state.distance += r.speed * dt;
    state.topSpeed = Math.max(state.topSpeed, Math.round(r.speed * 4.5));
  }

  applyImpulse(ix = 0, iy = 0, iz = 0) {
    if (!this.chassisBody) return;
    const mass = this.chassisBody.mass();
    this.chassisBody.applyImpulse({ x: ix * mass, y: iy * mass, z: iz * mass }, true);
  }

  getDebugBuffers() {
    return this.world.debugRender();
  }

  dispose() {
    this.world.free();
  }
}
