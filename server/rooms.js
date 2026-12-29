// Room management (in-memory; see persistence.js for optional DB adapters).
import { randomUUID } from 'node:crypto';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const MAX_PLAYERS = 6;
export const PERK_IDS = ['quiet', 'battery', 'revive'];
export const sanitizePerks = perks => Array.isArray(perks)
  ? [...new Set(perks.filter(id => PERK_IDS.includes(id)))].slice(0, 2) : [];
const RECONNECT_GRACE_MS = 90_000;

export class RoomManager {
  constructor() { this.rooms = new Map(); }

  makeCode() {
    let code;
    do { code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join(''); }
    while (this.rooms.has(code));
    return code;
  }

  create({ name, outfit, isPublic, password, look, perks }) {
    const code = this.makeCode();
    const room = {
      code, isPublic: !!isPublic, state: 'lobby', // lobby | playing
      settings: { map: 'hospital', monster: 'shadow', difficulty: 'normal', mode: 'classic' },
      hostId: null, players: new Map(), seed: null,
      password: password ? String(password).slice(0, 32) : null,
      teamMissions: [],
      lastHostState: null, createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    const player = this.addPlayer(room, { name, outfit, look, perks });
    room.hostId = player.id;
    return { room, player };
  }

  addPlayer(room, { name, outfit, look, spectator, perks }) {
    const player = {
      id: randomUUID().slice(0, 8), token: randomUUID(),
      name: String(name || 'Survivor').slice(0, 16) || 'Survivor',
      outfit: String(outfit || 'default').slice(0, 24),
      look: look && typeof look === 'object' ? { survivor: String(look.survivor||'default').slice(0,24), hair: String(look.hair||'cap').slice(0,24), backpack: String(look.backpack||'none').slice(0,24), torch: String(look.torch||'classic').slice(0,24) } : null,
      perks: sanitizePerks(perks),
      role: spectator ? 'spectator' : 'survivor', ready: !!spectator, connected: true, socketId: null,
      state: null, disconnectedAt: null,
    };
    room.players.set(player.id, player);
    return player;
  }

  join(code, { name, outfit, token, password, look, spectator, perks }) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) return { error: 'Room not found. Check the code.' };
    // Reconnect with token restores the same seat.
    if (token) {
      for (const p of room.players.values()) {
        if (p.token === token) { p.connected = true; p.disconnectedAt = null; return { room, player: p, reconnected: true }; }
      }
    }
    if (room.password && String(password || '') !== room.password) return { error: 'Wrong room password.' };
    if (room.state === 'playing' && !spectator) return { error: 'Match already in progress. Join as spectator, rejoin with your original device, or wait for the lobby.' };
    const active = [...room.players.values()].filter(p => p.role !== 'spectator').length;
    const specs = [...room.players.values()].filter(p => p.role === 'spectator').length;
    if (!spectator && active >= MAX_PLAYERS) return { error: 'Room is full (6 players).' };
    if (spectator && specs >= 6) return { error: 'Spectator seats full.' };
    const player = this.addPlayer(room, { name, outfit, look, spectator, perks });
    return { room, player };
  }

  quickJoin({ name, outfit, look, perks }) {
    for (const room of this.rooms.values()) {
      if (room.isPublic && !room.password && room.state === 'lobby' && [...room.players.values()].filter(p=>p.role!=='spectator').length < MAX_PLAYERS) {
        const player = this.addPlayer(room, { name, outfit, look, perks });
        return { room, player };
      }
    }
    return this.create({ name, outfit, look, perks, isPublic: true });
  }

  disconnect(room, player) {
    player.connected = false;
    player.socketId = null;
    player.disconnectedAt = Date.now();
    // Host migration: hand host to the longest-present connected player.
    if (room.hostId === player.id) {
      const next = [...room.players.values()].find(p => p.connected && p.id !== player.id);
      if (next) room.hostId = next.id;
    }
    // In lobby, drop the seat after a short grace; in game keep for reconnect.
    const grace = room.state === 'playing' ? RECONNECT_GRACE_MS : 15_000;
    setTimeout(() => {
      if (!player.connected && room.players.get(player.id) === player) {
        room.players.delete(player.id);
        if (room.players.size === 0) this.rooms.delete(room.code);
        else if (room.hostId === player.id) {
          const next = [...room.players.values()].find(p => p.connected) || [...room.players.values()][0];
          if (next) room.hostId = next.id;
        }
      }
    }, grace).unref?.();
  }

  leave(room, player) {
    room.players.delete(player.id);
    if (room.players.size === 0) { this.rooms.delete(room.code); return; }
    if (room.hostId === player.id) {
      const next = [...room.players.values()].find(p => p.connected) || [...room.players.values()][0];
      if (next) room.hostId = next.id;
    }
  }

  publicState(room) {
    return {
      code: room.code, isPublic: room.isPublic, hasPassword: !!room.password, state: room.state,
      teamMissions: room.teamMissions,
      settings: room.settings, hostId: room.hostId, seed: room.seed,
      players: [...room.players.values()].map(p => ({
        id: p.id, name: p.name, outfit: p.outfit, look: p.look, perks: p.perks || [], role: p.role,
        ready: p.ready, connected: p.connected,
      })),
    };
  }
}
