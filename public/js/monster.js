// Monster AI: patrol / investigate / chase / search with per-monster abilities.
// Runs on the host (or solo). Grid A* navigation around walls/props/closed doors.
export class MonsterAI {
  constructor(def, world) {
    this.def = def; this.world = world;
    const { W, D } = world.bounds;
    this.pos = { x: W / 2 - 6, z: -D / 2 + 6 }; // far from survivor spawn
    this.yaw = 0; this.state = 'patrol'; this.targetId = null;
    this.path = []; this.pathIdx = 0; this.repathTimer = 0;
    this.waypoint = null; this.lastSeen = null; this.loseTimer = 0;
    this.attackCooldown = 0; this.abilityTimer = 6; this.frozen = false;
    this.speedFactor = 0; this.detection = 0; // 0..1 highest current detection
    this.events = []; // {type:'fakeSound'|'teleport'|'vent'|'spotted', ...}
  }

  cellBlocked(x, z) {
    for (const c of this.world.colliders) {
      if (c.door && c.door.open > 0.55) continue;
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
    if (p.dead || p.escaped) return 0;
    const dist = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    const los = !this.world.losBlocked(this.pos.x, this.pos.z, p.x, p.z);
    const def = this.def;
    if (p.hidden) return (los && dist < 2.2 && this.state === 'chase') ? 0.6 : 0;
    let range = def.detect;
    if (p.flashlight) range += 4;
    if (p.crouch) range *= 0.55;
    if (def.id === 'stalker') {
      if (p.running && p.moving) range = 26;               // hears running anywhere nearby
      else if (p.moving && !p.crouch) range = Math.max(range, 14);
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
      if (dot > 0.92 && !this.world.losBlocked(p.x, p.z, this.pos.x, this.pos.z)) return true;
    }
    return false;
  }

  // players: [{id,x,z,yaw,crouch,hidden,running,moving,flashlight,downed,dead,escaped}]
  // returns attack target player or null
  update(dt, players) {
    this.events = [];
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    const alive = players.filter(p => !p.dead && !p.escaped);
    let best = null, bestDet = 0;
    for (const p of alive) {
      const d = this.detectionOf(p);
      if (d > bestDet) { bestDet = d; best = p; }
    }
    this.detection = bestDet;

    // Watcher freezes when looked at (unless already touching someone)
    this.frozen = this.def.id === 'watcher' && this.isLookedAt(alive) &&
      !alive.some(p => Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 1.6);

    if (best && bestDet > 0.55) {
      if (this.state !== 'chase') this.events.push({ type: 'spotted', targetId: best.id });
      this.state = 'chase'; this.targetId = best.id;
      this.lastSeen = { x: best.x, z: best.z }; this.loseTimer = 0;
    } else if (this.state === 'chase') {
      this.loseTimer += dt;
      if (best && bestDet > 0.2) { this.lastSeen = { x: best.x, z: best.z }; this.loseTimer = 0; }
      if (this.loseTimer > 4) { this.state = 'search'; this.waypoint = this.lastSeen; this.repathTimer = 0; }
    } else if (best && bestDet > 0.25 && this.state === 'patrol') {
      this.state = 'investigate'; this.waypoint = { x: best.x, z: best.z }; this.repathTimer = 0;
    }

    // Abilities on a timer
    this.abilityTimer -= dt;
    if (this.abilityTimer <= 0) {
      this.abilityTimer = 7 + Math.random() * 6;
      const seenByAnyone = this.isLookedAt(alive);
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
    } else if (this.state === 'investigate' || this.state === 'search') {
      goal = this.waypoint;
      speed = this.def.speed * 1.15;
      if (goal && Math.hypot(goal.x - this.pos.x, goal.z - this.pos.z) < 1.6) {
        this.state = 'patrol'; this.waypoint = null;
      }
    }
    if (this.state === 'patrol' || !goal) {
      if (!this.waypoint || Math.hypot(this.waypoint.x - this.pos.x, this.waypoint.z - this.pos.z) < 1.8) {
        const { W, D } = this.world.bounds;
        for (let tries = 0; tries < 12; tries++) {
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
        this.path = this.findPath(goal.x, goal.z);
        this.pathIdx = this.path.length > 1 ? 1 : 0;
        this.repathTimer = this.state === 'chase' ? 0.6 : 1.4;
      }
      const node = this.path[this.pathIdx];
      if (node) {
        const dx = node.x - this.pos.x, dz = node.z - this.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.7) this.pathIdx++;
        else {
          const step = Math.min(dist, speed * dt);
          this.pos.x += dx / dist * step;
          this.pos.z += dz / dist * step;
          this.yaw = Math.atan2(-dx, -dz);
          this.speedFactor = speed / 5;
          const p = { x: this.pos.x, z: this.pos.z };
          this.world.collide(p, 0.45);
          this.pos.x = p.x; this.pos.z = p.z;
        }
      }
    }

    // Attack
    if (this.attackCooldown <= 0 && !this.frozen) {
      for (const p of alive) {
        if (p.downed || p.hidden) continue;
        if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 1.7) {
          this.attackCooldown = 1.6;
          return p;
        }
      }
    }
    return null;
  }

  serialize() {
    return { x: +this.pos.x.toFixed(2), z: +this.pos.z.toFixed(2), yaw: +this.yaw.toFixed(3), state: this.state, frozen: this.frozen, speed: +this.speedFactor.toFixed(2), detection: +this.detection.toFixed(2) };
  }
  applyState(s) {
    this.pos.x = s.x; this.pos.z = s.z; this.yaw = s.yaw;
    this.state = s.state; this.frozen = s.frozen; this.speedFactor = s.speed; this.detection = s.detection || 0;
  }
}
