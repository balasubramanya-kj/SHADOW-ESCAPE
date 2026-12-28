// Automated tests: data integrity + two-client Socket.IO multiplayer flow.
// Usage: start server (PORT=3100 npm start), then: BASE=http://localhost:3100 npm test
import { io } from 'socket.io-client';
import { MAPS, MONSTERS, OUTFITS, ACHIEVEMENTS, VERSION, DIFFICULTIES, MODES } from '../public/js/data.js';
import { readFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3100';
let passed = 0, failed = 0;
const check = (name, cond) => { if (cond) { passed++; console.log('  ✔', name); } else { failed++; console.log('  ✖ FAIL:', name); } };
const wait = (socket, ev, timeout = 6000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('timeout waiting for ' + ev)), timeout);
  socket.once(ev, d => { clearTimeout(t); resolve(d); });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('== Data integrity ==');
check('12 maps defined', MAPS.length === 12);
check('map ids unique', new Set(MAPS.map(m => m.id)).size === 12);
check('11 modes defined (classic+9+training)', MODES.length === 11 && ['nightshift','silent','double','rescue','infection','lastsignal','nightmare','endless','betrayal'].every(id => MODES.some(m=>m.id===id)));
check('all maps have puzzle/keys/time', MAPS.every(m => m.puzzle && m.keys >= 3 && m.time > 0));
check('5 monsters defined', MONSTERS.length === 5);
check('monster ids', ['shadow', 'stalker', 'crawler', 'watcher', 'phantom'].every(id => MONSTERS.some(m => m.id === id)));
check('outfits + achievements defined', OUTFITS.length >= 6 && ACHIEVEMENTS.length >= 6);
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const buttonIds = [...html.matchAll(/<button[^>]*id="(btn-[^"]+)"/g)].map(m => m[1]);
const unwired = buttonIds.filter(id => !main.includes(`$('${id}')`));
check(`every menu/UI button wired (${buttonIds.length} buttons)`, unwired.length === 0);
if (unwired.length) console.log('    unwired:', unwired);
check('touch controls code present', readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8').includes('joystick'));
check('current version in UI', html.includes('v' + VERSION));
check('4 AI difficulties defined', Object.keys(DIFFICULTIES).length === 4);

console.log('== HTTP ==');
const health = await (await fetch(BASE + '/health')).json();
check('/health ok + version', health.ok && health.version === VERSION);
check('/health reports persistence mode honestly', typeof health.persistence === 'string');
const home = await (await fetch(BASE + '/')).text();
check('/ serves game page', home.includes('SHADOW') && home.includes('ESCAPE'));
const lb = await (await fetch(BASE + '/api/leaderboard')).json();
check('/api/leaderboard labelled scope', typeof lb.scope === 'string' && Array.isArray(lb.scores));

console.log('== Two-client multiplayer ==');
const a = io(BASE, { transports: ['websocket'] });
const b = io(BASE, { transports: ['websocket'] });
await Promise.all([wait(a, 'connect'), wait(b, 'connect')]);
check('both clients connected', a.connected && b.connected);

a.emit('createRoom', { name: 'Alice', outfit: 'default', isPublic: false });
const joinedA = await wait(a, 'joined');
check('host created room with code', /^[A-Z0-9]{5}$/.test(joinedA.code));
check('host received reconnect token', !!joinedA.token);

b.emit('joinRoom', { code: joinedA.code, name: 'Bob', outfit: 'medic' });
const joinedB = await wait(b, 'joined');
check('second player joined by code', joinedB.room.players.length === 2);

b.emit('joinRoom', { code: 'ZZZZZ', name: 'Eve', outfit: 'default' }); // wrong code on same socket? server errors
const err = await wait(b, 'errorMsg').catch(() => null);
check('bad room code rejected', !!err);

// chat + report
const chatP = wait(a, 'chat');
b.emit('chat', 'hello team');
const chat = await chatP;
check('chat relayed', chat.text === 'hello team' && chat.name === 'Bob');
const ackP = wait(b, 'reportAck');
b.emit('report', { targetName: 'Alice', reason: 'test report' });
check('report acknowledged', !!(await ackP));

// monster role conflict
b.emit('setRole', 'monster');
await sleep(250);
a.emit('setRole', 'monster');
const roleErr = await wait(a, 'errorMsg').catch(() => null);
check('second monster role rejected', !!roleErr);
b.emit('setRole', 'survivor');
await sleep(200);

// ready + settings + start
a.emit('updateSettings', { map: 'forest', monster: 'stalker', difficulty: 'hard', mode: 'double' });
b.emit('setReady', true);
await sleep(300);
const startA = wait(a, 'gameStarted'), startB = wait(b, 'gameStarted');
a.emit('startGame');
const [gsA, gsB] = await Promise.all([startA, startB]);
check('match started for both with same seed', gsA.seed === gsB.seed && gsA.settings.map === 'forest');
check('difficulty setting synced', gsA.settings.difficulty === 'hard');
check('mode setting synced', gsA.settings.mode === 'double');

// position sync A -> B
const posP = wait(b, 'playerState');
a.emit('playerState', { x: 5, y: 0, z: -3, yaw: 1.2, health: 90, flashlight: true });
const pos = await posP;
check('player position sync', pos.x === 5 && pos.z === -3 && pos.id === joinedA.playerId);

// host state (monster + objectives) A -> B
const hostP = wait(b, 'hostState');
a.emit('hostState', { monster: { x: 10, z: 4, yaw: 0, state: 'chase', speed: 1, frozen: false, detection: 0.9 }, objectives: { keysCollected: 1, keysNeeded: 3, timer: 400, takenItems: ['key0'], doors: {}, escapeUnlocked: false, puzzleSolved: false, ended: false } });
const hostState = await hostP;
check('host monster/objective state sync', hostState.monster.state === 'chase' && hostState.objectives.keysCollected === 1);

// non-host cannot broadcast hostState
let rogue = false;
a.once('hostState', () => rogue = true);
b.emit('hostState', { monster: { x: 0, z: 0 }, objectives: {} });
await sleep(400);
check('non-host hostState rejected', !rogue);

// action relay (pickup request B -> A)
const actP = wait(a, 'action');
b.emit('action', { type: 'pickup', itemId: 'key1' });
const act = await actP;
check('action relayed to host', act.type === 'pickup' && act.from === joinedB.playerId);

// noise / barricade action relay (Stage 1)
const noiseP = wait(a, 'action');
b.emit('action', { type: 'noise', x: 3, z: 4, loud: 1.2 });
const noiseAct = await noiseP;
check('noise action relayed to host', noiseAct.type === 'noise' && noiseAct.x === 3);
const barrP = wait(b, 'action');
a.emit('action', { type: 'barricade', doorId: 'door0', hp: 100 });
check('barricade action relayed', (await barrP).hp === 100);

// score submit + leaderboard
const scoreAck = wait(a, 'scoreAck');
a.emit('submitScore', { xp: 320, escaped: true, map: 'forest', monster: 'stalker' });
await scoreAck;
const lb2 = await (await fetch(BASE + '/api/leaderboard')).json();
check('score recorded on session leaderboard', lb2.scores.some(s => s.name === 'Alice' && s.xp === 320));

// disconnect + reconnect with token
const bobToken = joinedB.token, bobId = joinedB.playerId;
b.disconnect();
await sleep(500);
const b2 = io(BASE, { transports: ['websocket'] });
await wait(b2, 'connect');
b2.emit('joinRoom', { code: joinedA.code, name: 'Bob', outfit: 'medic', token: bobToken });
const rejoined = await wait(b2, 'joined');
check('reconnect restores same seat mid-match', rejoined.reconnected === true && rejoined.playerId === bobId);
check('reconnect receives last host state', rejoined.lastHostState?.objectives?.keysCollected === 1);

// quick match creates/joins public room
const c = io(BASE, { transports: ['websocket'] });
await wait(c, 'connect');
c.emit('quickJoin', { name: 'Carol', outfit: 'default' });
const joinedC = await wait(c, 'joined');
check('quick match placed player in a room', !!joinedC.code);

a.disconnect(); b2.disconnect(); c.disconnect();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
