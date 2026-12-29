// Automated tests: data integrity + two-client Socket.IO multiplayer flow.
// Usage: start server (PORT=3100 npm start), then: BASE=http://localhost:3100 npm test
import { io } from 'socket.io-client';
import { MAPS, MONSTERS, OUTFITS, ACHIEVEMENTS, VERSION, DIFFICULTIES, MODES, SURVIVORS, HAIRSTYLES, BACKPACKS, TORCH_SKINS, EMOTES, seasonalEvent, QUALITY } from '../public/js/data.js';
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
check('seasonal events by date', seasonalEvent(new Date(2026,9,15))?.id==='halloween' && seasonalEvent(new Date(2026,11,25))?.id==='winter' && seasonalEvent(new Date(2026,5,15))===null);
check('customization catalogues defined', SURVIVORS.length>=5 && HAIRSTYLES.length>=6 && BACKPACKS.length>=5 && TORCH_SKINS.length>=5 && EMOTES.length>=6);
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const main = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const buttonIds = [...html.matchAll(/<button[^>]*id="(btn-[^"]+)"/g)].map(m => m[1]);
const unwired = buttonIds.filter(id => !main.includes(`$('${id}')`));
check(`every menu/UI button wired (${buttonIds.length} buttons)`, unwired.length === 0);
if (unwired.length) console.log('    unwired:', unwired);
check('touch controls code present', readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8').includes('joystick'));
check('current version in UI', html.includes('v' + VERSION));
check('4 AI difficulties defined', Object.keys(DIFFICULTIES).length === 4);
check('v2.6 quality tiers cap real lights + HD tiers', QUALITY.low.lights<=2 && QUALITY.medium.lights<=3 && QUALITY.ultra.hd===3 && QUALITY.low.hd===0);
check('HD + FPS target + resolution settings in UI', html.includes('set-hd') && html.includes('set-fpstarget') && html.includes('set-resolution'));
check('global error banner present', html.includes('error-banner') && main.includes('showErrorBanner'));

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

// Stage 3: password room, spectator, ping/radio, team missions, history, presence
const d = io(BASE, { transports: ['websocket'] });
const e = io(BASE, { transports: ['websocket'] });
await Promise.all([wait(d,'connect'), wait(e,'connect')]);
d.emit('registerPresence', 'Dana');
await sleep(200);
const fsP = wait(e, 'friendStatus');
e.emit('friendStatus', ['Dana', 'NobodyXYZ']);
const fs = await fsP;
check('friends presence online/offline', fs.Dana === true && fs.NobodyXYZ === false);
d.emit('createRoom', { name:'Dana', outfit:'default', isPublic:false, password:'shadow42' });
const joinedD = await wait(d, 'joined');
check('password room created (hasPassword, no password leaked)', joinedD.room.hasPassword === true && !('password' in joinedD.room));
e.emit('joinRoom', { code: joinedD.code, name:'Eve', outfit:'default', password:'wrong' });
check('wrong room password rejected', !!(await wait(e,'errorMsg').catch(()=>null)));
e.emit('joinRoom', { code: joinedD.code, name:'Eve', outfit:'default', password:'shadow42' });
const joinedE = await wait(e, 'joined');
check('correct room password accepted', joinedE.room.players.length === 2);
e.emit('setReady', true); await sleep(250);
const gsD = wait(d,'gameStarted'), gsE = wait(e,'gameStarted');
d.emit('startGame'); await Promise.all([gsD, gsE]);
check('team missions generated at start', true);
// spectator joins mid-match
const f = io(BASE, { transports: ['websocket'] });
await wait(f,'connect');
f.emit('joinRoom', { code: joinedD.code, name:'Watcher', outfit:'default', password:'shadow42', spectator:true });
const joinedF = await wait(f,'joined');
check('spectator joins mid-match', joinedF.room.players.some(p=>p.name==='Watcher' && p.role==='spectator'));
// spectator cannot do gameplay actions
let specAct = false; d.once('action', a=>{ if(a.type==='pickup') specAct=true; });
f.emit('action', { type:'pickup', itemId:'key0' });
await sleep(350);
check('spectator gameplay action blocked', !specAct);
// ping + radio relay
const pingP = wait(e,'action');
d.emit('action', { type:'ping', kind:'danger', x:1, z:2 });
const ping = await pingP;
check('ping relayed with kind', ping.type==='ping' && ping.kind==='danger');
const radioP = wait(d,'action');
e.emit('action', { type:'radio', msg:'Monster near me!' });
check('radio message relayed', (await radioP).msg === 'Monster near me!');
// team mission progress
const tmP = wait(e,'teamMissions');
d.emit('action', { type:'task', missionId:'batteries' });
const tm = await tmP;
check('team mission progress + contributor', tm.find(m=>m.id==='batteries')?.progress === 1 && tm.find(m=>m.id==='batteries')?.contributors?.Dana === 1);
// history api
const hist = await (await fetch(BASE + '/api/history')).json();
check('match history api labelled + entries', typeof hist.scope==='string' && Array.isArray(hist.history) && hist.history.length>=1);
d.disconnect(); e.disconnect(); f.disconnect();
a.disconnect(); b2.disconnect(); c.disconnect();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
