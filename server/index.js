// SHADOW ESCAPE V2.7 server — Express static + Socket.IO multiplayer.
// Host-authoritative gameplay: the room host runs monster AI + objectives and
// broadcasts state; the server validates room rules and relays transforms.
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { RoomManager, MAX_PLAYERS, sanitizePerks } from './rooms.js';
import { persistence } from './persistence.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
export const VERSION = '2.7.0';

const app = express();
app.use(express.json({ limit: '64kb' }));
app.use(express.static(join(__dirname, '..', 'public'), {
  setHeaders(res, path) {
    if (path.endsWith('sw.js') || path.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
  },
}));

app.get('/health', (req, res) => {
  res.json({ ok: true, game: 'SHADOW ESCAPE', version: VERSION, persistence: persistence.mode, rooms: rooms.rooms.size, uptime: Math.round(process.uptime()) });
});
app.get('/api/history', (req, res) => {
  res.json({ scope: persistence.mongo ? 'global (MongoDB)' : 'live server session only (in-memory, resets on restart)',
    history: persistence.matchHistory.slice(0, 30) });
});
app.get('/api/leaderboard', async (req, res) => {
  const scores = await persistence.topScores(20);
  res.json({
    scope: persistence.mongo ? 'global (MongoDB)' : 'live server session only (in-memory, resets on restart)',
    scores: scores.map(s => ({ name: s.name, xp: s.xp, escaped: !!s.escaped, map: s.map, monster: s.monster, at: s.at })),
  });
});

const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: '*' } });
const rooms = new RoomManager();
const presence = new Map(); // survivor name -> socket id (session friends presence, no accounts)
const TEAM_MISSIONS = [
  { id:'batteries', label:'Collect 3 batteries as a team', goal:3 },
  { id:'barricade', label:'Barricade 2 doors', goal:2 },
  { id:'bottles', label:'Throw 3 noise bottles', goal:3 },
  { id:'heals', label:'Use 2 bandages/medkits', goal:2 },
  { id:'hides', label:'Hide from the monster 3 times', goal:3 },
];

const BAD_WORDS = ['fuck', 'shit', 'bitch', 'nigger', 'faggot', 'rape'];
function cleanChat(text) {
  let t = String(text || '').slice(0, 200);
  for (const w of BAD_WORDS) t = t.replace(new RegExp(w, 'gi'), '*'.repeat(w.length));
  return t.trim();
}
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));

io.on('connection', (socket) => {
  let room = null, player = null;

  const sendRoom = () => { if (room) io.to(room.code).emit('roomState', rooms.publicState(room)); };
  const fail = (msg) => socket.emit('errorMsg', msg);

  function enter(result) {
    if (result.error) return fail(result.error);
    room = result.room; player = result.player;
    player.socketId = socket.id; player.connected = true;
    socket.join(room.code);
    socket.emit('joined', {
      code: room.code, playerId: player.id, token: player.token,
      reconnected: !!result.reconnected,
      room: rooms.publicState(room),
      lastHostState: room.lastHostState,
      playerStates: [...room.players.values()].filter(p => p.state).map(p => ({ id: p.id, ...p.state })),
    });
    sendRoom();
  }

  socket.on('createRoom', (d = {}) => enter(rooms.create({ name: d.name, outfit: d.outfit, look: d.look, perks: d.perks, isPublic: d.isPublic, password: d.password })));
  socket.on('registerPresence', (name) => { const n = String(name||'').slice(0,16); if (n) presence.set(n, socket.id); });
  socket.on('friendStatus', (names) => {
    const list = Array.isArray(names) ? names.slice(0, 50).map(n => String(n).slice(0,16)) : [];
    socket.emit('friendStatus', Object.fromEntries(list.map(n => [n, presence.has(n)])));
  });
  socket.on('joinRoom', (d = {}) => enter(rooms.join(d.code, d)));
  socket.on('quickJoin', (d = {}) => enter(rooms.quickJoin(d)));

  socket.on('leaveRoom', () => {
    if (!room || !player) return;
    socket.leave(room.code);
    rooms.leave(room, player);
    sendRoom();
    room = null; player = null;
  });

  socket.on('setReady', (ready) => { if (player) { player.ready = !!ready; sendRoom(); } });
  socket.on('setOutfit', (outfit) => { if (player) { player.outfit = String(outfit).slice(0, 24); sendRoom(); } });
  socket.on('setPerks', (perks) => { if (player) { player.perks = sanitizePerks(perks); sendRoom(); } });
  socket.on('setLook', (look) => { if (player && look && typeof look === 'object') { player.look = { survivor:String(look.survivor||'default').slice(0,24), hair:String(look.hair||'cap').slice(0,24), backpack:String(look.backpack||'none').slice(0,24), torch:String(look.torch||'classic').slice(0,24) }; sendRoom(); } });

  socket.on('setRole', (role) => {
    if (!room || !player) return;
    if (role === 'monster') {
      const taken = [...room.players.values()].some(p => p.role === 'monster' && p.id !== player.id);
      if (taken) return fail('Monster role already taken in this room.');
      if (room.players.size < 2) return fail('Monster-vs-survivors needs at least 2 players.');
    }
    player.role = role === 'monster' ? 'monster' : role === 'spectator' ? 'spectator' : 'survivor';
    player.ready = player.role === 'spectator' ? true : player.ready;
    sendRoom();
  });

  socket.on('updateSettings', (s = {}) => {
    if (!room || !player || room.hostId !== player.id || room.state !== 'lobby') return;
    if (s.map) room.settings.map = String(s.map).slice(0, 24);
    if (s.monster) room.settings.monster = String(s.monster).slice(0, 24);
    if (s.difficulty && ['easy','normal','hard','nightmare'].includes(s.difficulty)) room.settings.difficulty = s.difficulty;
    if (s.mode && ['classic','nightshift','silent','double','rescue','infection','lastsignal','nightmare','endless','betrayal','training'].includes(s.mode)) room.settings.mode = s.mode;
    sendRoom();
  });

  socket.on('startGame', () => {
    if (!room || !player) return;
    if (room.hostId !== player.id) return fail('Only the host can start the match.');
    if (room.players.size > MAX_PLAYERS) return fail('Too many players.');
    const unready = [...room.players.values()].filter(p => p.connected && p.id !== player.id && !p.ready && p.role !== 'spectator');
    if (unready.length) return fail('Waiting for: ' + unready.map(p => p.name).join(', ') + ' to ready up.');
    room.state = 'playing';
    room.teamMissions = TEAM_MISSIONS.map(m => ({ ...m, progress: 0, contributors: {} }));
    room.seed = Math.floor(Math.random() * 1e9);
    room.lastHostState = null;
    for (const p of room.players.values()) { p.ready = false; p.state = null; }
    io.to(room.code).emit('gameStarted', { seed: room.seed, settings: room.settings, room: rooms.publicState(room) });
    sendRoom();
  });

  socket.on('endGame', () => { // host returns everyone to lobby
    if (!room || !player || room.hostId !== player.id) return;
    room.state = 'lobby'; room.lastHostState = null;
    io.to(room.code).emit('backToLobby', rooms.publicState(room));
    sendRoom();
  });

  // Transform sync (validated/clamped, relayed to room).
  socket.on('playerState', (s = {}) => {
    if (!room || !player || player.role === 'spectator') return;
    player.state = {
      x: clampNum(s.x, -200, 200), y: clampNum(s.y, -5, 20), z: clampNum(s.z, -200, 200),
      yaw: clampNum(s.yaw, -Math.PI * 2, Math.PI * 2),
      crouch: !!s.crouch, hidden: !!s.hidden, downed: !!s.downed, escaped: !!s.escaped,
      dead: !!s.dead, flashlight: !!s.flashlight, moving: !!s.moving, running: !!s.running,
      health: clampNum(s.health, 0, 100),
      noise: clampNum(s.noise, 0, 1), hideSpotId: s.hideSpotId ? String(s.hideSpotId).slice(0, 32) : null,
      sanity: clampNum(s.sanity ?? 100, 0, 100), injury: clampNum(s.injury, 0, 100),
      spectator: !!s.spectator, infected: !!s.infected, uv: !!s.uv, perks: sanitizePerks(s.perks),
      emote: clampNum(s.emote, 0, 9), emoteAt: clampNum(s.emoteAt, 0, 1e15),
      look: s.look && typeof s.look === 'object' ? { survivor: String(s.look.survivor||'default').slice(0,24), hair: String(s.look.hair||'cap').slice(0,24), backpack: String(s.look.backpack||'none').slice(0,24), torch: String(s.look.torch||'classic').slice(0,24) } : null,
    };
    socket.to(room.code).emit('playerState', { id: player.id, ...player.state });
  });

  // Host-authoritative monster + objectives + doors + timer.
  socket.on('hostState', (s = {}) => {
    if (!room || !player || room.hostId !== player.id) return;
    room.lastHostState = s;
    socket.to(room.code).emit('hostState', s);
  });

  // Gameplay actions (pickup request, door, puzzle, revive, monster hit, escape...).
  // Relayed to the whole room; the host arbitrates objective-changing ones.
  socket.on('action', (a = {}) => {
    if (!room || !player) return;
    if (player.role === 'spectator' && !['ping','radio','emote'].includes(a.type)) return; // spectators cannot affect gameplay
    if (a.type === 'task' && String(a.missionId||'').startsWith('__')) {
      socket.to(room.code).emit('action', { ...a, from: player.id, fromName: player.name });
      return;
    }
    if (a.type === 'task') {
      const m = room.teamMissions.find(x => x.id === a.missionId);
      if (m && m.progress < m.goal) {
        m.progress++; m.contributors[player.name] = (m.contributors[player.name] || 0) + 1;
        io.to(room.code).emit('teamMissions', room.teamMissions);
        if (m.progress >= m.goal) io.to(room.code).emit('chat', { from:'sys', name:'⭐ TEAM', text:'Mission complete: ' + m.label, at: Date.now() });
      }
      return;
    }
    if (a.type === 'ping') {
      const now = Date.now();
      if (now - (player.lastPingAt || 0) < 1200) return;
      player.lastPingAt = now;
      a = { type:'ping', kind:['danger','objective','help','here'].includes(a.kind)?a.kind:'here',
            x: clampNum(a.x,-200,200), z: clampNum(a.z,-200,200) };
    }
    if (a.type === 'radio') {
      a = { type:'radio', msg: cleanChat(a.msg).slice(0, 60) };
      if (!a.msg) return;
    }
    if (a.type === 'uvSlow') a = { type: 'uvSlow', which: a.which === 1 ? 1 : 0 }; // host validates beam
    if (a.type === 'revive') a = { type: 'revive', targetId: String(a.targetId || '').slice(0, 32), sanityBonus: clampNum(a.sanityBonus, 0, 40) };
    const allowed = ['pickup','pickupDenied','door','puzzleSolved','revive','monsterHit','escape','downed','fakeSound','note','noise','barricade','push','ping','radio','emote','vote','sabotage','cure','rescue','signal','task','infect','traitorReveal','uvSlow'];
    if (!allowed.includes(a.type)) return;
    socket.to(room.code).emit('action', { ...a, from: player.id, fromName: player.name });
  });

  socket.on('chat', (text) => {
    if (!room || !player) return;
    const t = cleanChat(text);
    if (t) io.to(room.code).emit('chat', { from: player.id, name: player.name, text: t, at: Date.now() });
  });

  socket.on('report', async (d = {}) => {
    if (!player) return;
    await persistence.addReport({ from: player.name, target: String(d.targetName || '').slice(0, 16), reason: String(d.reason || 'unspecified').slice(0, 120), room: room?.code || null });
    socket.emit('reportAck', 'Report received. Thank you — a moderator can review it from server records.');
  });

  // Opt-in WebRTC voice signaling relay (media flows peer-to-peer).
  socket.on('voiceSignal', (d = {}) => {
    if (!room || !player || !d.to) return;
    const target = room.players.get(d.to);
    if (target?.socketId) io.to(target.socketId).emit('voiceSignal', { from: player.id, signal: d.signal });
  });

  socket.on('submitScore', async (s = {}) => {
    if (!player) return;
    await persistence.addScore({
      name: player.name, xp: clampNum(s.xp, 0, 5000), escaped: !!s.escaped,
      map: String(s.map || '').slice(0, 24), monster: String(s.monster || '').slice(0, 24),
    });
    await persistence.addHistory({ name: player.name, xp: clampNum(s.xp,0,5000), escaped: !!s.escaped,
      map: String(s.map||'').slice(0,24), monster: String(s.monster||'').slice(0,24), mode: String(s.mode||'classic').slice(0,32) });
    socket.emit('scoreAck', true);
  });

  socket.on('disconnect', () => {
    for (const [n, id] of presence) if (id === socket.id) presence.delete(n);
    if (room && player) { rooms.disconnect(room, player); sendRoom(); }
  });
});

await persistence.init();
httpServer.listen(PORT, () => console.log(`SHADOW ESCAPE v${VERSION} listening on http://localhost:${PORT} (persistence: ${persistence.mode})`));
