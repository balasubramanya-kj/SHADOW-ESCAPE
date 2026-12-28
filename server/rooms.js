// Room management (in-memory; see persistence.js for optional DB adapters).
import { randomUUID } from 'node:crypto';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const MAX_PLAYERS = 6;
const RECONNECT_GRACE_MS = 90_000;

export class RoomManager {
  constructor() { this.rooms = new Map(); }

  makeCode() {
    let code;
    do { code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join(''); }
    while (this.rooms.has(code));
    return code;
  }

  create({ name, outfit, isPublic }) {
    const code = this.makeCode();
    const room = {
      code, isPublic: !!isPublic, state: 'lobby', // lobby | playing
      settings: { map: 'hospital', monster: 'shadow', difficulty: 'normal', mode: 'classic' },
      hostId: null, players: new Map(), seed: null,
      lastHostState: null, createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    const player = this.addPlayer(room, { name, outfit });
    room.hostId = player.id;
    return { room, player };
  }

  addPlayer(room, { name, outfit }) {
    const player = {
      id: randomUUID().slice(0, 8), token: randomUUID(),
      name: String(name || 'Survivor').slice(0, 16) || 'Survivor',
      outfit: String(outfit || 'default').slice(0, 24),
      role: 'survivor', ready: false, connected: true, socketId: null,
      state: null, disconnectedAt: null,
    };
    room.players.set(player.id, player);
    return player;
  }

  join(code, { name, outfit, token }) {
    const room = this.rooms.get(String(code || '').toUpperCase());
    if (!room) return { error: 'Room not found. Check the code.' };
    // Reconnect with token restores the same seat.
    if (token) {
      for (const p of room.players.values()) {
        if (p.token === token) { p.connected = true; p.disconnectedAt = null; return { room, player: p, reconnected: true }; }
      }
    }
    if (room.state === 'playing') return { error: 'Match already in progress. Rejoin with your original device, or wait for the lobby.' };
    if (room.players.size >= MAX_PLAYERS) return { error: 'Room is full (6 players).' };
    const player = this.addPlayer(room, { name, outfit });
    return { room, player };
  }

  quickJoin({ name, outfit }) {
    for (const room of this.rooms.values()) {
      if (room.isPublic && room.state === 'lobby' && room.players.size < MAX_PLAYERS) {
        const player = this.addPlayer(room, { name, outfit });
        return { room, player };
      }
    }
    return this.create({ name, outfit, isPublic: true });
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
      code: room.code, isPublic: room.isPublic, state: room.state,
      settings: room.settings, hostId: room.hostId, seed: room.seed,
      players: [...room.players.values()].map(p => ({
        id: p.id, name: p.name, outfit: p.outfit, role: p.role,
        ready: p.ready, connected: p.connected,
      })),
    };
  }
}
