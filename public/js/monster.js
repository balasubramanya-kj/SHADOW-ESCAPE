// Monster AI: patrol / investigate / chase / search / ambush with per-monster
// abilities, personalities, difficulty scaling, sound detection, memory of
// hiding spots/routes and hiding-place checks. Host/solo authoritative.
import { difficultyById, personalityOf } from './data.js';
export class MonsterAI {
  constructor(def, world, opts = {}) {
    this.def = def; this.world = world;
    this.difficulty = difficultyById(opts.difficulty);
    this.personality = personalityOf(def);
    // small per-match variance so the same monster never plays identically
    const v = () => 0.92 + Math.random() * 0.16;
    this.speedMul = this.difficulty.speed * v() * (0.9 + this.personality.aggression * 0.2);
    this.senseMul = this.difficulty.sense * v();
    this.memory = { hideSpots: new Map(), routes: [], lastKnown: new Map() };
    this.prevVisible = new Map(); this.prevHidden = new Map(); this.searchQueue = []; this.searchTimer = 0;
    this.ambushTimer = 26 + Math.random() * 30; this.ambushPoint = null; this.silent = false;
    this.heardNoise = null; this.checkingHide = null; this.blind = !!opts.blind; // Silent Escape
    this.frozenByLook = true;
    const { W, D } = world.bounds;
    this.pos = { x: W / 2 - 6, z: -D / 2 + 6 }; // far from survivor spawn
    this.yaw = 0; this.state = 'patrol'; this.targetId = null;
    this.path = []; this.pathIdx = 0; this.repathTimer = 0;
    this.waypoint = null; this.lastSeen = null; this.loseTimer = 0;
    this.attackCooldown = 0; this.abilityTimer = 6; this.frozen = false;
    this.speedFactor = 0; this.detection = 0; // 0..1 highest current detection
    this.events = []; // {type:'fakeSound'|'teleport'|'vent'|'spotted', ...}
    this.senseTimer = 0; this._cachedBest = null; this._cachedDet = 0;
    this.uvSlowTimer = 0; this.uvCooldown = 0; // v2.7 UV slow (The Shadow)
    this._losCache = new Map();
    // Precomputed static blocked grid: A* cellBlocked was O(colliders) per
    // neighbour check (main CPU spike). Doors checked separately (few).
    this._cols = Math.floor(W); this._rows = Math.floor(D);
    this._grid = new Uint8Array(this._cols * this._rows);
    for (let cz = 0; cz < this._rows; cz++) for (let cx = 0; cx < this._cols; cx++) {
      const x = -W / 2 + cx + 0.5, z = -D / 2 + cz + 0.5;
      for (const c of world.colliders) {
        if (c.door) continue;
        if (x > c.minX - 0.5 && x < c.maxX + 0.5 && z > c.minZ - 0.5 && z < c.maxZ + 0.5) { this._grid[cz * this._cols + cx] = 1; break; }
      }
    }
  }
  los(ax, az, bx, bz) { // LOS cached per 0.1s sense tick, keyed by rounded cells
    const k = (ax|0)+','+(az|0)+'>'+(bx|0)+','+(bz|0);
    let v = this._losCache.get(k);
    if (v === undefined) { v = !this.world.losBlocked(ax, az, bx, bz); this._losCache.set(k, v); }
    return v;
  }

  cellBlocked(x, z) {
    const { W, D } = this.world.bounds;
    const cx = Math.floor(x + W / 2), cz = Math.floor(z + D / 2);
    if (cx >= 0 && cz >= 0 && cx < this._cols && cz < this._rows && this._grid[cz * this._cols + cx]) return true;
    for (const c of this.world.colliders) {
      if (!c.door) continue;
      if (c.door.open > 0.55 && !(c.door.barricadeHp > 0)) continue;
      if (x > c.minX - 0.5 && x < c.maxX + 0.5 && z > c.minZ - 0.5 && z < c.maxZ + 0.5) return true;
    }
    return false;
  }
  findPath(tx, tz) {
    const { W, D } = this.world.bounds;
    const cell = 1, cols = Math.floor(W / cell), rows = Math.floor(D / cell);
    const toCell = (x, z) => [Math.max(0, Math.min(cols - 1, Math.floor((x + W / 2) / cell))), Math.max(0, Math.min(rows - 1, Math.floor((z + D / 2) / cell)))];
    const center = (cx, cz) => ({ x: -W / 2 + (cx + 0.5) * cell, z: -D / 2 + (cz + 0.5) * cell });
    const [sx, sz] = toCell(this.pos.x, this.pos.z);
    let [gx, gz] = toCell(tx, tz);
    if (this.cellBlocked(center(gx, gz).x, center(gx, gz).z)) {
      // nudge goal to nearest free neighbour
      outer: for (let r = 1; r < 4; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        const nx = gx + dx, nz = gz + dz;
        if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
        const c = center(nx, nz);
        if (!this.cellBlocked(c.x, c.z)) { gx = nx; gz = nz; break outer; }
      }
    }
    const key = (x, z) => z * cols + x;
    const open = [{ x: sx, z: sz, g: 0, f: 0, parent: null }];
    const seen = new Map([[key(sx, sz), open[0]]]);
    const h = (x, z) => Math.abs(x - gx) + Math.abs(z - gz);
    let guard = 0;
    while (open.length && guard++ < 9000) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur.x === gx && cur.z === gz) {
        const path = [];
        let n = cur;
        while (n) { path.push(center(n.x, n.z)); n = n.parent; }
        path.reverse();
        path.push({ x: tx, z: tz });
        return path;
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = cur.x + dx, nz = cur.z + dz;
        if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
        const c = center(nx, nz);
        if (this.cellBlocked(c.x, c.z)) continue;
        const g = cur.g + (dx && dz ? 1.41 : 1);
        const ex = seen.get(key(nx, nz));
        if (ex && ex.g <= g) continue;
        const node = { x: nx, z: nz, g, f: g + h(nx, nz), parent: cur };
        seen.set(key(nx, nz), node);
        open.push(node);
      }
    }
    return [{ x: tx, z: tz }];
  }

  detectionOf(p) {
    if (p.dead || p.escaped || p.spectator) return 0;
    const dist = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    const los = this.los(this.pos.x, this.pos.z, p.x, p.z);
    const def = this.def;
    if (p.hidden) {
      // Seen entering this hiding spot? It will check it (fair telegraph).
      if (this.checkingHide && p.hideSpotId && this.checkingHide.id === p.hideSpotId && dist < 3) return 0.95;
      return (los && dist < 2.2 && this.state === 'chase') ? 0.6 : 0;
    }
    // Sound-based detection: noise 0..1 (sprint/jump/doors/barricade/throw).
    const noise = p.noise ?? (p.running && p.moving ? 0.85 : p.moving ? (p.crouch ? 0.12 : 0.45) : 0.03);
    const hearRange = noise * 34 * this.difficulty.hearing * (def.id === 'stalker' ? 1.5 : 1);
    if (this.blind) return dist < hearRange ? Math.min(1, 1.25 - dist / Math.max(1, hearRange)) : 0;
    if (!los && dist < hearRange && noise > 0.35) return Math.min(0.85, 1.1 - dist / Math.max(1, hearRange));
    let range = def.detect * this.senseMul;
    if (p.flashlight) range += 4;
    if (p.crouch) range *= 0.55;
    if (def.id === 'stalker') {
      if (p.running && p.moving) range = 26 * this.difficulty.hearing;               // hears running anywhere nearby
      else if (p.moving && !p.crouch) range = Math.max(range, 14 * this.difficulty.hearing);
      else if (p.crouch && p.moving) range = 4;
      const heard = dist < range && (p.running || dist < 5);
      if (heard && p.moving) return Math.min(1, 1.2 - dist / range);
      if (!los) return 0;
    }
    if (def.id === 'watcher') {
      if (!los) return 0;
      if (p.moving && dist < range) return Math.min(1, 1.25 - dist / range);
      if (dist < 4) return 0.9;
      return 0;
    }
    if (!los) {
      // muffled awareness through walls when very close / loud
      if (dist < 3.5) return 0.5;
      return 0;
    }
    if (dist > range) return 0;
    let d = 1.15 - dist / range;
    if (p.downed) d *= 0.7;
    return Math.max(0, Math.min(1, d));
  }

  isLookedAt(players) {
    for (const p of players) {
      if (p.dead || p.escaped || p.hidden) continue;
      const dx = this.pos.x - p.x, dz = this.pos.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 26 || dist < 0.1) continue;
      // player look dir from yaw: forward = (-sin yaw, -cos yaw)
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const dot = (fx * dx + fz * dz) / dist;
      if (dot > 0.92 && this.los(p.x, p.z, this.pos.x, this.pos.z)) return true;
    }
    return false;
  }

  applyUvSlow(duration = 2.4) { // host-validated; cooldown prevents permastun
    if (this.def.id !== 'shadow' || this.uvCooldown > 0 || this.uvSlowTimer > 0) return false;
    this.uvSlowTimer = duration; this.uvCooldown = 7;
    this.events.push({ type: 'uvSlowed' });
    return true;
  }
  get uvSlowed() { return this.uvSlowTimer > 0; }
  hearNoise(x, z, loudness = 1) {
    const dist = Math.hypot(x - this.pos.x, z - this.pos.z);
    const radius = 30 * loudness * this.difficulty.hearing * (this.def.id === 'stalker' ? 1.5 : 1);
    if (dist > radius || this.state === 'chase') return false;
    this.heardNoise = { x, z };
    this.state = 'investigate'; this.waypoint = { x, z }; this.repathTimer = 0;
    this.events.push({ type: 'heardNoise', x, z });
    return true;
  }
  rememberHide(spotId, x, z) {
    if (!spotId) return;
    const cur = this.memory.hideSpots.get(spotId) || { id: spotId, x, z, count: 0 };
    cur.count++; cur.x = x; cur.z = z;
    this.memory.hideSpots.set(spotId, cur);
  }
  rememberedSpot() {
    let best = null;
    for (const s of this.memory.hideSpots.values()) if (!best || s.count > best.count) best = s;
    return best && best.count * this.difficulty.memory >= 1 ? best : null;
  }
  startSearch(around) {
    this.state = 'search'; this.searchTimer = 7 * this.difficulty.searchTime * (0.6 + this.personality.patience);
    this.searchQueue = [];
    const spots = [...(this.world.hideSpots || [])]
      .sort((a, b) => Math.hypot(a.x - around.x, a.z - around.z) - Math.hypot(b.x - around.x, b.z - around.z))
      .slice(0, 3);
    for (const h of spots) this.searchQueue.push({ x: h.x, z: h.z, hideId: h.id });
    for (let i = 0; i < 3; i++) this.searchQueue.push({ x: around.x + (Math.random() - .5) * 14, z: around.z + (Math.random() - .5) * 14 });
    const mem = this.rememberedSpot();
    if (mem) this.searchQueue.unshift({ x: mem.x, z: mem.z, hideId: mem.id });
    this.waypoint = this.searchQueue.shift() || around;
    this.checkingHide = this.waypoint.hideId ? { id: this.waypoint.hideId } : null;
    this.repathTimer = 0;
  }
  maybeAmbush(dt, players) {
    if (this.state !== 'patrol' || this.difficulty.ambush <= 0) return;
    this.ambushTimer -= dt * this.difficulty.ambush * (0.5 + this.personality.patience);
    if (this.ambushTimer > 0) return;
    this.ambushTimer = 45 + Math.random() * 45;
    const anchors = [this.world.escapePos, this.world.puzzlePos].filter(Boolean);
    if (!anchors.length) return;
    const a = anchors[Math.floor(Math.random() * anchors.length)];
    // wait offset from the objective, not on top of it (fair)
    this.ambushPoint = { x: a.x + (Math.random() - .5) * 8, z: a.z + (Math.random() - .5) * 8 };
    if (this.cellBlocked(this.ambushPoint.x, this.ambushPoint.z)) return;
    this.state = 'ambush'; this.waypoint = this.ambushPoint; this.repathTimer = 0;
    this.events.push({ type: 'ambushSet' });
  }

  // players: [{id,x,z,yaw,crouch,hidden,hideSpotId,noise,running,moving,flashlight,downed,dead,escaped}]
  // returns attack target player or null
  update(dt, players) {
    this.events = [];
    this.senseTimer -= dt;
    const senseTick = this.senseTimer <= 0;
    if (senseTick) { this.senseTimer = 0.1; this._losCache.clear(); }
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.uvSlowTimer = Math.max(0, this.uvSlowTimer - dt);
    this.uvCooldown = Math.max(0, this.uvCooldown - dt);
    const alive = players.filter(p => !p.dead && !p.escaped && !p.spectator);
    // Observe hiding transitions: 10Hz sense tick, but a hide transition
    // is checked immediately so "seen hiding" never slips between ticks.
    const hideTransition = alive.some(p => p.hidden && !this.prevHidden.get(p.id));
    for (const p of (senseTick || hideTransition) ? alive : []) {
      this.prevHidden.set(p.id, !!p.hidden);
      const los = this.los(this.pos.x, this.pos.z, p.x, p.z);
      const distP = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      const visibleNow = !p.hidden && los && distP < 20 * this.senseMul && !this.blind;
      if (p.hidden && this.prevVisible.get(p.id) && p.hideSpotId) {
        this.rememberHide(p.hideSpotId, p.x, p.z);
        this.checkingHide = { id: p.hideSpotId };
        this.state = 'investigate'; this.waypoint = { x: p.x, z: p.z }; this.repathTimer = 0;
        this.events.push({ type: 'hideSeen', targetId: p.id });
      } else if (p.hidden && p.hideSpotId && Math.random() < dt * 0.02 * this.difficulty.memory) {
        this.rememberHide(p.hideSpotId, p.x, p.z); // occasional memory by difficulty
      }
      if (visibleNow) {
        this.memory.lastKnown.set(p.id, { x: p.x, z: p.z, at: Date.now() });
        if (Math.random() < dt * 0.25) { this.memory.routes.push({ x: p.x, z: p.z }); if (this.memory.routes.length > 24) this.memory.routes.shift(); }
      }
      this.prevVisible.set(p.id, visibleNow);
    }
    this.maybeAmbush(dt, alive);
    let best = this._cachedBest, bestDet = this._cachedDet;
    if (senseTick) {
      best = null; bestDet = 0;
      for (const p of alive) {
        const d = this.detectionOf(p);
        if (d > bestDet) { bestDet = d; best = p; }
      }
      // refresh cached ref to current player object (positions move)
      this._cachedBest = best; this._cachedDet = bestDet;
    } else if (best) {
      best = alive.find(p => p.id === best.id) || null;
      if (!best) bestDet = 0;
    }
    this.detection = bestDet;

    // Watcher freezes when looked at (unless already touching someone)
    if (senseTick) this._lookedAt = this.isLookedAt(alive);
    this.frozen = this.def.id === 'watcher' && this._lookedAt &&
      !alive.some(p => Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 1.6);

    if (best && bestDet > 0.55) {
      if (this.state !== 'chase') this.events.push({ type: 'spotted', targetId: best.id });
      this.state = 'chase'; this.targetId = best.id;
      this.lastSeen = { x: best.x, z: best.z }; this.loseTimer = 0;
    } else if (this.state === 'chase') {
      this.loseTimer += dt;
      if (best && bestDet > 0.2) { this.lastSeen = { x: best.x, z: best.z }; this.loseTimer = 0; }
      if (this.loseTimer > 3 + this.personality.patience * 2) this.startSearch(this.lastSeen || this.pos);
    } else if (best && bestDet > 0.25 && (this.state === 'patrol' || this.state === 'ambush')) {
      this.state = 'investigate'; this.waypoint = { x: best.x, z: best.z }; this.repathTimer = 0;
    }

    if (this.state === 'ambush') {
      this.silent = true;
      const near = alive.find(p => !p.hidden && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 9);
      if (near && this.waypoint && Math.hypot(this.waypoint.x - this.pos.x, this.waypoint.z - this.pos.z) < 2.5) {
        this.state = 'chase'; this.targetId = near.id; this.lastSeen = { x: near.x, z: near.z };
        this.events.push({ type: 'ambush', targetId: near.id });
      }
    } else this.silent = false;

    // Abilities on a timer
    this.abilityTimer -= dt;
    if (this.abilityTimer <= 0) {
      this.abilityTimer = (7 + Math.random() * 6) / (0.6 + this.personality.curiosity);
      const seenByAnyone = this._lookedAt || false;
      if (this.def.id === 'phantom' && this.state !== 'chase') {
        this.events.push({ type: 'fakeSound' });
        if (!seenByAnyone && alive.length) {
          const p = alive[Math.floor(Math.random() * alive.length)];
          const ang = Math.random() * Math.PI * 2, r = 12 + Math.random() * 6;
          const nx = p.x + Math.cos(ang) * r, nz = p.z + Math.sin(ang) * r;
          if (!this.cellBlocked(nx, nz)) { this.pos.x = nx; this.pos.z = nz; this.path = []; this.events.push({ type: 'teleport' }); }
        }
      }
      if (this.def.id === 'crawler' && this.state === 'patrol' && !seenByAnyone && this.world.vents.length) {
        const v = this.world.vents[Math.floor(Math.random() * this.world.vents.length)];
        this.pos.x = v.x; this.pos.z = v.z; this.path = [];
        this.events.push({ type: 'vent' });
      }
    }

    // Choose movement goal
    let goal = null, speed = this.def.speed;
    if (this.state === 'chase') {
      const t = alive.find(p => p.id === this.targetId) || best;
      goal = t ? { x: t.x, z: t.z } : this.lastSeen;
      speed = this.def.chaseSpeed;
      if (this.def.id === 'shadow') speed *= 1.12; // faster in darkness
    } else if (this.state === 'investigate' || this.state === 'search' || this.state === 'ambush') {
      goal = this.waypoint;
      speed = this.def.speed * (this.state === 'ambush' ? 1.05 : 1.15);
      if (this.state === 'search') {
        this.searchTimer -= dt;
        if (this.searchTimer <= 0) { this.state = 'patrol'; this.waypoint = null; this.checkingHide = null; }
      }
      if (goal && Math.hypot(goal.x - this.pos.x, goal.z - this.pos.z) < 1.6) {
        if (this.state === 'search' && this.searchQueue.length) {
          this.waypoint = this.searchQueue.shift();
          this.checkingHide = this.waypoint.hideId ? { id: this.waypoint.hideId } : null;
          this.repathTimer = 0; goal = this.waypoint;
        } else if (this.state !== 'ambush') { this.state = 'patrol'; this.waypoint = null; if (this.state !== 'search') this.checkingHide = null; }
      }
    }
    if (this.state === 'patrol' || !goal) {
      if (!this.waypoint || Math.hypot(this.waypoint.x - this.pos.x, this.waypoint.z - this.pos.z) < 1.8) {
        const { W, D } = this.world.bounds;
        const mem = this.rememberedSpot();
        if (mem && Math.random() < 0.3 * this.difficulty.memory) this.waypoint = { x: mem.x, z: mem.z };
        else if (this.memory.routes.length && Math.random() < 0.25) this.waypoint = { ...this.memory.routes[Math.floor(Math.random() * this.memory.routes.length)] };
        else for (let tries = 0; tries < 12; tries++) {
          const x = (Math.random() - 0.5) * (W - 8), z = (Math.random() - 0.5) * (D - 8);
          if (!this.cellBlocked(x, z)) { this.waypoint = { x, z }; break; }
        }
        this.repathTimer = 0;
      }
      goal = this.waypoint;
    }

    this.speedFactor = 0;
    if (!this.frozen && goal) {
      this.repathTimer -= dt;
      if (this.repathTimer <= 0 || !this.path.length) {
        // Clear line to goal = steer straight, no A* needed (big CPU saver).
        if (Math.hypot(goal.x - this.pos.x, goal.z - this.pos.z) < 16 && this.los(this.pos.x, this.pos.z, goal.x, goal.z)) {
          this.path = [{ x: goal.x, z: goal.z }]; this.pathIdx = 0;
        } else {
          this.path = this.findPath(goal.x, goal.z);
          this.pathIdx = this.path.length > 1 ? 1 : 0;
        }
        this.repathTimer = this.state === 'chase' ? 0.9 : 1.6;
      }
      const node = this.path[this.pathIdx];
      if (node) {
        const dx = node.x - this.pos.x, dz = node.z - this.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.7) this.pathIdx++;
        else {
          const step = Math.min(dist, speed * this.speedMul * (this.uvSlowTimer > 0 ? 0.42 : 1) * dt); // UV slow
          this.pos.x += dx / dist * step;
          this.pos.z += dz / dist * step;
          this.yaw = Math.atan2(-dx, -dz);
          this.speedFactor = speed / 5 * (this.uvSlowTimer > 0 ? 0.42 : 1);
          const p = { x: this.pos.x, z: this.pos.z };
          this.world.collide(p, 0.45);
          this.pos.x = p.x; this.pos.z = p.z;
        }
      }
    }

    // Attack
    if (this.attackCooldown <= 0 && !this.frozen) {
      for (const p of alive) {
        if (p.downed) continue;
        if (p.hidden && !(this.checkingHide && p.hideSpotId === this.checkingHide.id)) continue;
        if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 1.7) {
          this.attackCooldown = 1.6;
          return p;
        }
      }
    }
    return null;
  }

  serialize() {
    return { x: +this.pos.x.toFixed(2), z: +this.pos.z.toFixed(2), yaw: +this.yaw.toFixed(3), state: this.state, frozen: this.frozen, speed: +this.speedFactor.toFixed(2), detection: +this.detection.toFixed(2), silent: this.silent, uvSlowed: this.uvSlowTimer > 0 };
  }
  applyState(s) {
    this.pos.x = s.x; this.pos.z = s.z; this.yaw = s.yaw;
    this.state = s.state; this.frozen = s.frozen; this.speedFactor = s.speed; this.detection = s.detection || 0; this.silent = !!s.silent; this.uvSlowTimer = s.uvSlowed ? Math.max(this.uvSlowTimer, 0.4) : 0;
  }
}
