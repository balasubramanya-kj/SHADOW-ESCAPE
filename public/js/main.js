// SHADOW ESCAPE V2.7 — UI, menus, lobby, progression screens, puzzle modals.
import { MAPS, MONSTERS, OUTFITS, ACHIEVEMENTS, VERSION, DIFFICULTIES, MODES, SURVIVORS, HAIRSTYLES, BACKPACKS, TORCH_SKINS, EMOTES, PERKS, perkById, perkSlotsForLevel, seasonalEvent, modeById, personalityOf, mapById, monsterById } from './data.js';
import { loadProfile, saveProfile, loadSettings, saveSettings, levelProgress, applyMatchResult, isOutfitUnlocked, missionProgress, applyMatchToMissions } from './progression.js';
import { Net, VoiceChat } from './network.js';
import { Game } from './game.js';
import { audio } from './audio.js';

const $ = id => document.getElementById(id);
window.__seBooted = true; clearTimeout(window.__seBootTimer);
let _lastErrAt = 0;
function showErrorBanner(code, msg) {
  const b = $('error-banner'); if (!b) return;
  b.textContent = '⚠️ Error ' + code + ' — game recovered. Screenshot this code if it repeats.';
  b.classList.remove('hidden');
  clearTimeout(showErrorBanner._t);
  showErrorBanner._t = setTimeout(() => b.classList.add('hidden'), 7000);
  console.error('[SHADOW ESCAPE ' + code + ']', msg);
}
window.addEventListener('error', e => {
  const now = Date.now(); if (now - _lastErrAt < 4000) return; _lastErrAt = now;
  const code = 'SE-' + Math.abs([...String(e.message || 'err')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) % 9000 + 1000);
  showErrorBanner(code, e.message);
});
window.addEventListener('unhandledrejection', e => {
  const now = Date.now(); if (now - _lastErrAt < 4000) return; _lastErrAt = now;
  showErrorBanner('SE-5001', String(e.reason?.message || e.reason || 'async error'));
});
const profile = loadProfile();
const settings = loadSettings();
let selectedMap = 'hospital', selectedMonster = 'shadow', selectedDifficulty = 'normal', selectedMode = 'classic';
let net = null, room = null, myId = null, myToken = null;
let game = null, voice = null, readyState = false, lastMatch = null;
let rotateDismissed = false, installPrompt = null;

function toast(msg, ms = 3400) {
  const t = $('toast');
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}
function show(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === screenId));
  updateRotateOverlay();
}
function playerName() {
  const name = $('player-name').value.trim() || profile.name || ('Survivor' + Math.floor(1000 + Math.random() * 9000));
  profile.name = name; saveProfile(profile);
  $('player-name').value = name;
  return name;
}
function refreshMenu() {
  $('player-name').value = profile.name || '';
  $('menu-level').textContent = 'Lv ' + levelProgress(profile).level + ' · ' + profile.xp + ' XP';
}

// ---------- Setup screen ----------
function renderSetup() {
  $('mode-grid').innerHTML = MODES.map(m => `
    <button class="card ${m.id === selectedMode ? 'selected' : ''}" data-mode="${m.id}">
      <div class="icon">${m.icon}</div><div class="cname">${m.name}</div><div class="cdesc">${m.desc}</div>
    </button>`).join('');
  document.querySelectorAll('[data-mode]').forEach(el => el.onclick = () => { selectedMode = el.dataset.mode; renderSetup(); });
  $('map-grid').innerHTML = MAPS.map(m => `
    <button class="card ${m.id === selectedMap ? 'selected' : ''}" data-map="${m.id}">
      <div class="icon">${m.icon}</div><div class="cname">${m.name}</div>
      <div class="cdesc">${m.desc}</div>
      <div class="cmeta">${m.keys} ${m.puzzle === 'sequence' ? 'fuses' : 'keys'} · ${m.puzzleName} · ${Math.round(m.time / 60)} min</div>
    </button>`).join('');
  $('monster-grid').innerHTML = MONSTERS.map(m => `
    <button class="card ${m.id === selectedMonster ? 'selected' : ''}" data-monster="${m.id}">
      <div class="icon">${m.icon}</div><div class="cname">${m.name}</div>
      <div class="cdesc">${m.desc}</div><div class="cmeta">${m.ability}<br>🧬 ${personalityOf(m).label}</div>
    </button>`).join('');
  $('difficulty-row').innerHTML = Object.values(DIFFICULTIES).map(d =>
    `<button class="mbtn small diff-btn ${d.id === selectedDifficulty ? 'active' : ''}" data-difficulty="${d.id}">${d.label}</button>`).join('');
  $('difficulty-desc').textContent = DIFFICULTIES[selectedDifficulty].desc;
  document.querySelectorAll('[data-difficulty]').forEach(el => el.onclick = () => { selectedDifficulty = el.dataset.difficulty; renderSetup(); });
  document.querySelectorAll('[data-map]').forEach(el => el.onclick = () => { selectedMap = el.dataset.map; renderSetup(); });
  document.querySelectorAll('[data-monster]').forEach(el => el.onclick = () => { selectedMonster = el.dataset.monster; renderSetup(); });
}

// ---------- Characters / inventory / leaderboard ----------
function renderCharacters() {
  const prog = levelProgress(profile);
  $('characters-hint').textContent = `Level ${prog.level} · ${prog.into}/${prog.needed} XP to next level. Earn XP by escaping, collecting keys and reviving teammates.`;
  $('outfit-grid').innerHTML = OUTFITS.map(o => {
    const unlocked = isOutfitUnlocked(profile, o);
    return `<button class="card ${profile.outfit === o.id ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-outfit="${o.id}">
      <div class="swatch" style="background:#${o.color.toString(16).padStart(6, '0')}"></div>
      <div class="cname">${o.name}</div><div class="cdesc">${o.desc}</div>
      <div class="cmeta">${unlocked ? (profile.outfit === o.id ? '✔ Equipped' : 'Tap to equip') : '🔒 Unlocks at level ' + o.unlockLevel}</div>
    </button>`;
  }).join('');
  const look = profile.look || (profile.look = { survivor:'default', hair:'cap', backpack:'none', torch:'classic' });
  const renderLookGrid = (elId, items, key, render) => {
    $(elId).innerHTML = items.map(it => {
      const unlocked = prog.level >= it.unlockLevel;
      return `<button class="card ${look[key] === it.id ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-look="${key}:${it.id}">
        <div class="icon">${it.icon}</div><div class="cname">${it.name}</div>
        <div class="cdesc">${it.desc || ''}</div>
        <div class="cmeta">${unlocked ? (look[key] === it.id ? '✔ Equipped' : 'Tap to equip') : '🔒 Level ' + it.unlockLevel}</div></button>`;
    }).join('');
  };
  renderLookGrid('survivor-grid', SURVIVORS, 'survivor');
  renderLookGrid('hair-grid', HAIRSTYLES, 'hair');
  renderLookGrid('backpack-grid', BACKPACKS, 'backpack');
  renderLookGrid('torch-grid', TORCH_SKINS, 'torch');
  $('emote-grid').innerHTML = EMOTES.map(e => {
    const unlocked = prog.level >= e.unlockLevel;
    return `<div class="card ${unlocked ? '' : 'locked'}"><div class="icon">${e.icon}</div><div class="cname">${e.name}</div>
      <div class="cmeta">${unlocked ? '✔ Unlocked — press N in game' : '🔒 Level ' + e.unlockLevel}</div></div>`;
  }).join('');
  document.querySelectorAll('[data-look]').forEach(el => el.onclick = () => {
    const [key, id] = el.dataset.look.split(':');
    const item = [...SURVIVORS, ...HAIRSTYLES, ...BACKPACKS, ...TORCH_SKINS].find(x => x.id === id);
    if (prog.level < item.unlockLevel) { toast(`🔒 ${item.name} unlocks at level ${item.unlockLevel}.`); return; }
    look[key] = id; saveProfile(profile);
    net?.emit('setLook', look);
    renderCharacters(); toast(item.name + ' equipped.');
  });
  const slots = perkSlotsForLevel(prog.level);
  profile.perks = (profile.perks || []).filter(id => perkById(id)).slice(0, slots);
  $('perk-hint').textContent = `Equip ${slots} perk${slots > 1 ? 's' : ''} (2nd slot unlocks at level 8). Perks are XP-unlocked only — no pay-to-win.`;
  $('perk-grid').innerHTML = PERKS.map(pk => {
    const unlocked = prog.level >= pk.unlockLevel, equipped = profile.perks.includes(pk.id);
    return `<button class="card ${equipped ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-perk="${pk.id}">
      <div class="icon">${pk.icon}</div><div class="cname">${pk.name}</div><div class="cdesc">${pk.desc}</div>
      <div class="cmeta">${unlocked ? (equipped ? '✔ Equipped — tap to remove' : 'Tap to equip') : '🔒 Unlocks at level ' + pk.unlockLevel}</div></button>`;
  }).join('');
  document.querySelectorAll('[data-perk]').forEach(el => el.onclick = () => {
    const pk = perkById(el.dataset.perk);
    if (prog.level < pk.unlockLevel) { toast(`🔒 ${pk.name} unlocks at level ${pk.unlockLevel}.`); return; }
    if (profile.perks.includes(pk.id)) profile.perks = profile.perks.filter(id => id !== pk.id);
    else {
      if (profile.perks.length >= slots) profile.perks.shift(); // replace oldest when full
      profile.perks.push(pk.id);
    }
    saveProfile(profile);
    net?.emit('setPerks', profile.perks);
    renderCharacters(); toast(pk.icon + ' ' + pk.name + (profile.perks.includes(pk.id) ? ' equipped.' : ' removed.'));
  });
  document.querySelectorAll('[data-outfit]').forEach(el => el.onclick = () => {
    const outfit = OUTFITS.find(o => o.id === el.dataset.outfit);
    if (!isOutfitUnlocked(profile, outfit)) { toast(`🔒 ${outfit.name} unlocks at level ${outfit.unlockLevel}. Keep escaping!`); return; }
    profile.outfit = outfit.id; saveProfile(profile);
    net?.emit('setOutfit', outfit.id);
    renderCharacters(); toast(outfit.name + ' equipped.');
  });
}
function renderInventory() {
  const prog = levelProgress(profile);
  const stats = [
    [prog.level, 'Level'], [profile.xp, 'Total XP'], [profile.matches, 'Matches'],
    [profile.escapes, 'Escapes'], [profile.keys, 'Keys found'], [profile.revives, 'Revives'],
    [Object.keys(profile.escapedMaps || {}).length + '/12', 'Maps escaped'],
    [profile.achievements.length + '/' + ACHIEVEMENTS.length, 'Achievements'],
  ];
  $('profile-stats').innerHTML = stats.map(([v, k]) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
  $('history-list').innerHTML = (profile.history || []).length
    ? profile.history.slice(0, 12).map(h => `<div class="lb-row"><span class="lname">${modeById(h.mode).icon} ${modeById(h.mode).name}</span><span>${mapById(h.map).name} · ${h.escaped ? '✅ Escaped' : '💀 Caught'}</span><b>${h.xp} XP</b><span class="hint">${new Date(h.at).toLocaleDateString()}</span></div>`).join('')
    : '<p class="hint">No matches yet.</p>';
  $('achievement-list').innerHTML = ACHIEVEMENTS.map(a => `
    <div class="ach ${profile.achievements.includes(a.id) ? 'unlocked' : ''}">
      <span style="font-size:24px">${profile.achievements.includes(a.id) ? '🏅' : '🔒'}</span>
      <div><b>${a.name}</b><div class="hint">${a.desc}</div></div>
    </div>`).join('');
}
async function renderLeaderboard() {
  $('lb-local').innerHTML = profile.localScores.length
    ? profile.localScores.map((s, i) => `<div class="lb-row"><span class="rank">#${i + 1}</span><span class="lname">${escapeHtml(s.name)}</span><span>${s.escaped ? '✅ Escaped' : '💀 Caught'} · ${mapById(s.map).name}</span><b>${s.xp} XP</b></div>`).join('')
    : '<p class="hint">No matches yet. Play your first escape!</p>';
  $('lb-server').innerHTML = '<p class="hint">Loading live session scores…</p>';
  try {
    const res = await fetch('/api/leaderboard');
    const data = await res.json();
    $('lb-server-title').textContent = 'Leaderboard — ' + data.scope;
    $('lb-server').innerHTML = data.scores.length
      ? data.scores.map((s, i) => `<div class="lb-row"><span class="rank">#${i + 1}</span><span class="lname">${escapeHtml(s.name)}</span><span>${s.escaped ? '✅ Escaped' : '💀 Caught'} · ${mapById(s.map).name}</span><b>${s.xp} XP</b></div>`).join('')
      : '<p class="hint">No scores on this server yet. Be the first to escape!</p>';
  } catch {
    $('lb-server').innerHTML = '<p class="hint">Server unreachable right now — your device scores below still work.</p>';
  }
}
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let friendOnline = {};
async function renderFriends() {
  const list = profile.friends || [];
  $('friends-list').innerHTML = list.length ? list.map(name => `
    <div class="player-row"><span>${friendOnline[name] ? '🟢' : '⚪'}</span>
      <span class="pname">${escapeHtml(name)}</span>
      <span class="ptag">${friendOnline[name] ? 'online now' : 'offline'}</span>
      <button class="icon-btn" data-invite-friend="${escapeHtml(name)}" title="Copy invite link">🔗 Invite</button>
      <button class="icon-btn" data-remove-friend="${escapeHtml(name)}" title="Remove friend">✖</button>
    </div>`).join('') : '<p class="hint">No friends yet. Add a survivor name above, or tap ⭐ next to a player in a lobby.</p>';
  $('recent-list').innerHTML = (profile.recentPlayers || []).length ? profile.recentPlayers.map(name => `
    <div class="player-row"><span>🧍</span><span class="pname">${escapeHtml(name)}</span>
      <button class="icon-btn" data-add-recent="${escapeHtml(name)}">⭐ Add</button></div>`).join('')
    : '<p class="hint">Players you meet in rooms will appear here.</p>';
  document.querySelectorAll('[data-remove-friend]').forEach(b => b.onclick = () => {
    profile.friends = profile.friends.filter(n => n !== b.dataset.removeFriend); saveProfile(profile); renderFriends();
  });
  document.querySelectorAll('[data-add-recent]').forEach(b => b.onclick = () => addFriend(b.dataset.addRecent));
  document.querySelectorAll('[data-invite-friend]').forEach(b => b.onclick = async () => {
    const link = location.origin + location.pathname + (room ? '?room=' + room.code : '');
    try { await navigator.clipboard.writeText(link); toast('🔗 Invite link copied — send it to ' + b.dataset.inviteFriend); }
    catch { toast('Invite link: ' + link, 6000); }
  });
  try {
    await ensureNet();
    net.emit('registerPresence', playerName());
    net.emit('friendStatus', list);
  } catch { /* offline: list still shows */ }
}
function addFriend(name) {
  name = String(name || '').trim().slice(0, 16);
  if (!name || name === profile.name) { toast("Enter a friend survivor name."); return; }
  profile.friends = profile.friends || [];
  if (!profile.friends.includes(name)) profile.friends.push(name);
  saveProfile(profile); toast('⭐ ' + name + ' added to friends.');
  renderFriends();
}
function noteRecentPlayers(players) {
  profile.recentPlayers = profile.recentPlayers || [];
  for (const pl of players || []) {
    if (pl.name && pl.name !== profile.name && !profile.recentPlayers.includes(pl.name)) profile.recentPlayers.unshift(pl.name);
  }
  profile.recentPlayers = profile.recentPlayers.slice(0, 12);
  saveProfile(profile);
}

function autoQuality() {
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  if (mem <= 2 || cores <= 2) return 'low';
  if (mobile && mem <= 4) return 'medium';
  return mobile ? 'medium' : 'high';
}
function renderMissions() {
  const { daily, weekly } = missionProgress(profile);
  const row = m => `<div class="player-row"><span>${m.claimed ? '✅' : '🎯'}</span>
    <span class="pname">${m.label}</span>
    <span class="ptag">${Math.min(m.progress, m.goal)}/${m.goal} · +${m.xp} XP${m.claimed ? ' claimed' : ''}</span></div>`;
  $('daily-missions').innerHTML = daily.map(row).join('');
  $('weekly-missions').innerHTML = weekly.map(row).join('');
  const ex = profile.statsExtra || {};
  const wins = Object.entries(ex.winsByMode || {}).map(([k, v]) => modeById(k).name + ' ×' + v).join(', ') || 'none yet';
  $('stats-page').innerHTML = [
    ['Matches', profile.matches], ['Escapes', profile.escapes],
    ['Escape rate', profile.matches ? Math.round(profile.escapes / profile.matches * 100) + '%' : '—'],
    ['Keys collected', profile.keys], ['Revives', profile.revives],
    ['Barricades', ex.barricades || 0], ['Bottles thrown', ex.bottles || 0],
    ['Pings sent', ex.pings || 0], ['Emotes', ex.emotes || 0],
    ['Daily missions done', ex.dailyDone || 0], ['Wins by mode', wins],
    ['Friends', (profile.friends || []).length],
  ].map(([k, v]) => `<div class="player-row"><span class="pname">${k}</span><b>${v}</b></div>`).join('');
  saveProfile(profile);
}
// ---- Replay-lite viewer ----
let replayData = null, replayIdx = 0, replayPlaying = false, replayTimer = null;
function drawReplay() {
  const cv = $('replay-canvas'); if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0a0e14'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.strokeStyle = '#1d2736';
  for (let x = 0; x < cv.width; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cv.height); ctx.stroke(); }
  for (let y = 0; y < cv.height; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cv.width, y); ctx.stroke(); }
  if (!replayData?.frames?.length) {
    ctx.fillStyle = '#8fa3bf'; ctx.font = '16px sans-serif';
    ctx.fillText('No replay yet — play a match first!', 30, 60); return;
  }
  const frames = replayData.frames;
  const scale = 7, cx = cv.width / 2, cy = cv.height / 2;
  // trail
  ctx.strokeStyle = 'rgba(106,200,255,.45)'; ctx.beginPath();
  frames.slice(0, replayIdx + 1).forEach((f, i) => {
    const x = cx + f.me[0] * scale, y = cy + f.me[1] * scale;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
  const f = frames[Math.min(replayIdx, frames.length - 1)];
  const dot = (pos, color, r, label) => {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.arc(cx + pos[0] * scale, cy + pos[1] * scale, r, 0, 7); ctx.fill();
    ctx.font = '12px sans-serif'; ctx.fillText(label, cx + pos[0] * scale + 8, cy + pos[1] * scale - 6);
  };
  if (f.mon) dot(f.mon, '#e23b4e', 9, '👹 Monster');
  (f.others || []).forEach(o => dot(o, o[2] ? '#e23b4e' : '#ffd34d', 6, o[2] ? '👹' : '🧍'));
  dot(f.me, '#6ac8ff', 8, 'You');
  ctx.fillStyle = '#cfe8d8'; ctx.font = '14px sans-serif';
  ctx.fillText(`t=${f.t}s  HP=${f.hp}  Keys=${f.keys}`, 14, 24);
  $('replay-time').textContent = f.t + 's / ' + frames[frames.length - 1].t + 's';
  $('replay-scrub').value = Math.round(replayIdx / Math.max(1, frames.length - 1) * 100);
}
function openReplay() {
  try { replayData = JSON.parse(localStorage.getItem('shadowEscape.replay') || 'null'); } catch { replayData = null; }
  replayIdx = 0;
  if (replayData) $('replay-meta').textContent =
    `Replay-lite (top-down ghost markers): ${modeById(replayData.mode).name} · ${mapById(replayData.map).name} · ${new Date(replayData.startedAt).toLocaleString()}`;
  show('screen-replay'); drawReplay();
}

// ---------- Networking / lobby ----------
async function ensureNet() {
  if (!net) {
    net = new Net();
    net.on('joined', onJoined);
    net.on('roomState', onRoomState);
    net.on('gameStarted', onGameStarted);
    net.on('backToLobby', r => { room = r; destroyGame(); renderLobby(); show('screen-lobby'); toast('Back in the lobby. Ready up to play again!'); });
    net.on('playerState', s => game?.handlePlayerState(s));
    net.on('hostState', s => game?.applyHostState(s));
    net.on('action', a => game?.handleAction(a));
    net.on('chat', onChat);
    net.on('errorMsg', msg => { toast('⚠️ ' + msg); $('multi-status').textContent = msg; if ($('screen-lobby').classList.contains('active')) renderLobby(); });
    net.on('reportAck', msg => toast('🛡️ ' + msg, 4500));
    net.on('friendStatus', d => { friendOnline = d || {}; if ($('screen-friends').classList.contains('active')) renderFriends(); });
    net.on('teamMissions', missions => { if (game) game.teamMissions = missions; });
  }
  await net.connect();
  return net;
}
function onJoined(d) {
  room = d.room; myId = d.playerId; myToken = d.token;
  noteRecentPlayers(room.players);
  net?.emit('registerPresence', playerName());
  try { localStorage.setItem('shadowEscape.session', JSON.stringify({ code: d.code, token: d.token })); } catch {}
  if (d.reconnected && room.state === 'playing') {
    toast('🔁 Reconnected to your match!');
    startGame({
      seed: room.seed, mapId: room.settings.map, monsterId: room.settings.monster, difficultyId: room.settings.difficulty || 'normal', modeId: room.settings.mode || 'classic',
      players: room.players, initialHostState: d.lastHostState, initialPlayerStates: d.playerStates,
    });
  } else {
    renderLobby(); show('screen-lobby');
    if (d.reconnected) toast('🔁 Reconnected to room ' + d.code);
  }
}
function onRoomState(r) {
  const wasHost = room?.hostId === myId;
  room = r;
  if (game && !wasHost && room.hostId === myId) {
    game.isHost = true;
    toast('👑 Host left — you are now hosting the monster & objectives.');
  }
  if ($('screen-lobby').classList.contains('active')) renderLobby();
  voice?.refreshBlockState();
}
function onGameStarted(d) {
  room = d.room;
  startGame({ seed: d.seed, mapId: d.settings.map, monsterId: d.settings.monster, difficultyId: d.settings.difficulty || 'normal', modeId: d.settings.mode || 'classic', players: d.room.players });
}
function renderLobby() {
  if (!room) return;
  $('lobby-code').textContent = room.code;
  const isHost = room.hostId === myId;
  $('lobby-players').innerHTML = room.players.map(p => `
    <div class="player-row">
      <span>${p.role === 'monster' ? '👹' : '🧍'}</span>
      <span class="pname">${escapeHtml(p.name)}${p.id === myId ? ' (you)' : ''}${room.hostId === p.id ? ' 👑' : ''}${(p.perks || []).map(id => ' ' + (perkById(id)?.icon || '')).join('')}</span>
      <span class="ptag">${p.connected ? '' : '📴 reconnecting…'}</span>
      <span class="${p.ready || room.hostId === p.id ? 'ready-yes' : 'ready-no'}">${room.hostId === p.id ? 'HOST' : p.ready ? '✔ READY' : '…'}</span>
      ${p.id !== myId ? `<button class="icon-btn" data-friend="${escapeHtml(p.name)}" title="Add friend">⭐</button><button class="icon-btn ${profile.blocked.includes(p.name) ? 'active' : ''}" data-block="${escapeHtml(p.name)}" title="Block/mute player">🚫</button>
      <button class="icon-btn" data-report="${escapeHtml(p.name)}" title="Report player">⚑</button>` : ''}
    </div>`).join('');
  document.querySelectorAll('[data-friend]').forEach(btn => btn.onclick = () => addFriend(btn.dataset.friend));
  document.querySelectorAll('[data-block]').forEach(btn => btn.onclick = () => {
    const name = btn.dataset.block;
    if (profile.blocked.includes(name)) { profile.blocked = profile.blocked.filter(n => n !== name); toast(name + ' unblocked.'); }
    else { profile.blocked.push(name); toast('🚫 ' + name + ' blocked — their chat & voice are muted for you.'); }
    saveProfile(profile); voice?.refreshBlockState(); renderLobby();
  });
  document.querySelectorAll('[data-report]').forEach(btn => btn.onclick = () => {
    const reason = prompt('Report ' + btn.dataset.report + ' — what happened? (teammates will not see this)', 'Abusive behaviour');
    if (reason) net?.emit('report', { targetName: btn.dataset.report, reason });
  });
  $('lobby-map').value = room.settings.map;
  $('lobby-monster').value = room.settings.monster;
  $('lobby-difficulty').value = room.settings.difficulty || 'normal';
  $('lobby-difficulty').disabled = !isHost;
  $('lobby-mode').value = room.settings.mode || 'classic';
  $('lobby-mode').disabled = !isHost;
  $('lobby-map').disabled = !isHost;
  $('lobby-monster').disabled = !isHost;
  const me = room.players.find(p => p.id === myId);
  if (me) $('lobby-role').value = me.role;
  readyState = !!me?.ready;
  $('btn-ready').textContent = readyState ? '✖ Not Ready' : '✔ Ready';
  $('btn-start-match').classList.toggle('hidden', !isHost);
  $('lobby-hint').textContent = isHost
    ? `You are the host: pick map, monster & difficulty, then Start. ${personalityOf(monsterById(room.settings.monster)).label}.`
    : 'Waiting for the host to start. Tap Ready when you are set!';
}
function onChat(m) {
  if (profile.blocked.includes(m.name)) return;
  const box = $('chat-messages');
  box.innerHTML += `<div><b>${escapeHtml(m.name)}:</b> ${escapeHtml(m.text)}</div>`;
  box.scrollTop = box.scrollHeight;
}
const joinPayload = extra => ({ name: playerName(), outfit: profile.outfit, look: profile.look, perks: profile.perks || [], ...extra });
async function joinFlow(action) {
  $('multi-status').textContent = 'Connecting…';
  try {
    await ensureNet();
    audio.init();
    action();
  } catch (e) {
    $('multi-status').textContent = e.message;
    toast('⚠️ ' + e.message);
  }
}

// ---------- Voice (opt-in) ----------
async function toggleVoice() {
  if (!net || !room) { toast('Join a multiplayer room first — voice works in rooms.'); return; }
  try {
    if (!voice) {
      voice = new VoiceChat(net, myId,
        () => room.players.map(p => p.id),
        id => { const p = room.players.find(pl => pl.id === id); return p ? profile.blocked.includes(p.name) : false; });
      net.voice = voice;
    }
    if (!voice.enabled) {
      await voice.enable();
      toast('🎙️ Voice on. Teammates who also enabled voice can hear you.');
    } else {
      voice.setMuted(!voice.muted);
      toast(voice.muted ? '🔇 Microphone muted.' : '🎙️ Microphone on.');
    }
    updateVoiceButtons();
  } catch (e) {
    toast('🎙️ Voice unavailable: ' + e.message);
  }
}
function updateVoiceButtons() {
  const label = !voice?.enabled ? '🎙️ Enable Voice (opt-in)' : voice.muted ? '🔇 Voice Muted (tap to unmute)' : '🎙️ Voice On (tap to mute)';
  $('btn-voice').textContent = label;
  $('btn-pause-voice').textContent = label;
}

// ---------- Game lifecycle ----------
function destroyGame() {
  if (game) { game.destroy(); game = null; }
  $('hud').classList.add('hidden');
  $('modal-end').classList.add('hidden');
  $('modal-pause').classList.add('hidden');
}
function startGame({ seed, mapId, monsterId, difficultyId = 'normal', modeId = 'classic', players, initialHostState = null, initialPlayerStates = null, multiplayer = true }) {
  destroyGame();
  $('loader').classList.remove('hidden');
  $('btn-loader-retry')?.classList.add('hidden');
  $('loader-text').textContent = 'Entering ' + mapById(mapId).name + '…';
  const bar = $('loader-bar'); if (bar) bar.style.width = '35%';
  show('screen-game');
  lastMatch = { seed, mapId, monsterId, difficultyId, modeId, players, multiplayer };
  // let loader paint before heavy world build
  setTimeout(() => {
    try {
      game = new Game({
        container: $('game-container'),
        map: mapById(mapId), monsterDef: monsterById(monsterId), seed, difficultyId, modeId, look: profile.look,
        unlockedEmotes: EMOTES.filter(e => levelProgress(profile).level >= e.unlockLevel).map(e => e.id),
        settings: { ...settings, quality: settings.quality === 'auto' ? autoQuality() : settings.quality }, outfit: profile.outfit, perks: profile.perks || [],
        isHost: multiplayer ? room?.hostId === myId : true,
        myId: multiplayer ? myId : 'solo',
        players, net: multiplayer ? net : null,
        initialHostState, initialPlayerStates,
        callbacks: {
          onHUD: updateHUD,
          onToast: msg => toast(msg),
          onDamage: () => {
            const f = $('damage-flash'); f.style.opacity = 1;
            setTimeout(() => f.style.opacity = 0, 220);
            if (navigator.vibrate) navigator.vibrate(120);
          },
          onPuzzle: openPuzzle,
          onNote: (code, done) => {
            $('note-code').textContent = code;
            $('modal-note').classList.remove('hidden');
            $('btn-note-close').onclick = () => { $('modal-note').classList.add('hidden'); done(); };
          },
          onPause: () => { if (game) { game.inputEnabled = false; $('modal-pause').classList.remove('hidden'); } },
          onRadio: openRadio,
          onChat: m => onChat(m),
          onEnd: onMatchEnd,
          onError: (code, msg) => showErrorBanner(code, msg),
          onFatal: code => { showErrorBanner(code, 'repeated frame errors'); toast('⚠️ Recovered to menu (error ' + code + '). Your progress is saved.', 6000); destroyGame(); show('screen-menu'); },
        },
      });
      if (bar) bar.style.width = '85%';
      game.start();
      if (bar) bar.style.width = '100%';
      $('hud').classList.remove('hidden');
      $('loader').classList.add('hidden');
      try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch {}
      updateRotateOverlay();
      if (!('ontouchstart' in window)) toast('Click the game to capture your mouse. WASD + mouse, E to interact.', 4200);
    } catch (e) {
      console.error(e);
      $('loader-text').textContent = '⚠️ Failed to start: ' + e.message;
      const rb = $('btn-loader-retry');
      if (rb) { rb.classList.remove('hidden'); rb.onclick = () => { $('loader').classList.add('hidden'); show('screen-menu'); }; }
      showErrorBanner('SE-6001', e.message);
    }
  }, 60);
}
const RADIO_MSGS = ['Monster near me!', 'I found a key!', 'Need help here!', 'Go to the exit!', 'Stay quiet…', 'Barricade this door!', 'Cure vial here!', 'Copy that.'];
function openRadio() {
  if (!game) return;
  game.inputEnabled = false; game.unlockPointer();
  $('radio-btns').innerHTML = RADIO_MSGS.map((m, i) => `<button class="mbtn small" data-radio="${i}">📻 ${m}</button>`).join('');
  document.querySelectorAll('[data-radio]').forEach(b => b.onclick = () => {
    game?.sendRadio(RADIO_MSGS[Number(b.dataset.radio)]);
    closeRadio();
  });
  $('modal-radio').classList.remove('hidden');
}
function closeRadio() {
  $('modal-radio').classList.add('hidden');
  if (game) { game.inputEnabled = true; game.lockPointer(); }
}
function updateHUD(h) {
  $('hud-objective').textContent = h.objective;
  const mins = Math.floor(h.timer / 60), secs = String(h.timer % 60).padStart(2, '0');
  $('hud-timer').textContent = `${mins}:${secs}`;
  $('hud-timer').classList.toggle('low', h.timer < 60);
  $('hud-keys').textContent = h.isMonster ? '' : `🔑 ${h.keys}/${h.keysNeeded}`;
  $('hud-prompt').textContent = h.prompt || '';
  $('bar-health').style.width = h.health + '%';
  $('bar-stamina').style.width = h.stamina + '%';
  $('bar-battery').style.width = h.battery + '%';
  $('row-battery').style.opacity = h.isMonster ? 0.25 : 1;
  $('hud-medkits').textContent = h.medkits ? '🧰×' + h.medkits : '';
  $('hud-uv').classList.toggle('hidden', !h.uv);
  $('bar-sanity').style.width = (h.sanity ?? 100) + '%';
  $('bar-noise').style.width = Math.round((h.noise || 0) * 100) + '%';
  $('hud-injury').textContent = h.injury > 5 ? '🩹' + h.injury + '%' : '';
  if (h.inv) $('hud-inventory').textContent = h.isMonster ? '' :
    `🎒 ${h.invUsed}/${h.invSlots}  🔋${h.inv.battery} 🩹${h.inv.bandage} 🧰${h.inv.medkit} 🍾${h.inv.bottle} 🪵${h.inv.plank}` + (h.torchMalfunction ? '  🔦⚠️ SHAKE!' : '');
  const fpsTxt = settings.fpsMeter ? h.fps + ' FPS' : '';
  if (updateHUD._fps !== fpsTxt) { updateHUD._fps = fpsTxt; $('hud-fps').textContent = fpsTxt; }
  const danger = $('hud-danger');
  danger.style.opacity = h.danger > 0.45 ? Math.min(1, h.danger) : 0;
  danger.textContent = h.chase ? '‼️' : '👁️';
  const missionsHtml = (h.teamMissions || []).map(m =>
    `<div>${m.progress >= m.goal ? '✅' : '⭐'} ${escapeHtml(m.label)} ${Math.min(m.progress, m.goal)}/${m.goal}</div>`).join('');
  if (updateHUD._missions !== missionsHtml) { updateHUD._missions = missionsHtml; $('hud-missions').innerHTML = missionsHtml; }
  const rw = $('revive-wrap');
  rw.classList.toggle('hidden', !(h.reviveProgress > 0));
  $('revive-fill').style.width = (h.reviveProgress * 100) + '%';
}
function onMatchEnd(result) {
  const map = mapById(lastMatch.mapId), monster = monsterById(lastMatch.monsterId);
  profile.statsExtra = profile.statsExtra || { barricades:0, bottles:0, pings:0, emotes:0, heals:0, winsByMode:{}, dailyDone:0 };
  profile.statsExtra.barricades += result.stats.barricades || 0;
  profile.statsExtra.bottles += result.stats.bottles || 0;
  profile.statsExtra.pings += result.stats.pings || 0;
  profile.statsExtra.emotes += result.stats.emotes || 0;
  profile.statsExtra.heals += result.stats.bandages || 0;
  if (result.escaped) profile.statsExtra.winsByMode[lastMatch.modeId] = (profile.statsExtra.winsByMode[lastMatch.modeId] || 0) + 1;
  if (result.replay) { try { localStorage.setItem('shadowEscape.replay', JSON.stringify(result.replay)); } catch {} }
  const missionRes = applyMatchToMissions(profile, result.stats, result.escaped);
  result.xp += missionRes.bonusXp;
  if (missionRes.completed.length) setTimeout(() => toast('🎯 Mission complete: ' + missionRes.completed.join(', '), 6000), 1200);
  const applied = applyMatchResult(profile, {
    xp: result.xp, escaped: result.escaped, mapId: lastMatch.mapId,
    keys: result.stats.keys, revives: result.stats.revives, mode: lastMatch.modeId, monster: lastMatch.monsterId,
  });
  if (lastMatch.multiplayer && net) net.emit('submitScore', { xp: result.xp, escaped: result.escaped, map: lastMatch.mapId, monster: lastMatch.monsterId, mode: lastMatch.modeId });
  refreshMenu();
  $('end-title').textContent = result.isMonster
    ? (result.reason === 'escaped' ? 'They Escaped…' : '👹 The Monster Wins!')
    : result.escaped ? '🎉 You Escaped!' : result.reason === 'time' ? '⏰ Time Ran Out' : '💀 It Caught You';
  $('end-desc').textContent = `${modeById(lastMatch.modeId).name} · ${map.name} · ${monster.name} · survived ${result.stats.survived}s`;
  $('end-stats').innerHTML = [
    ['+' + result.xp, 'XP earned'], [result.stats.keys, 'Keys'], [result.stats.revives, 'Revives'],
    [levelProgress(profile).level, 'Level'],
  ].map(([v, k]) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
  const unlocks = [];
  if (applied.newLevel) unlocks.push('⭐ Level up! You are now level ' + applied.newLevel);
  for (const o of applied.newOutfits) unlocks.push('👕 New outfit unlocked: ' + o.name);
  for (const pk of applied.newPerks || []) unlocks.push('⭐ New perk unlocked: ' + pk.icon + ' ' + pk.name + ' (equip in Characters)');
  for (const a of applied.newAchievements) unlocks.push('🏅 Achievement: ' + a.name);
  $('end-unlocks').textContent = unlocks.join('  ·  ');
  $('btn-end-lobby').classList.toggle('hidden', !lastMatch.multiplayer);
  $('btn-end-again').textContent = lastMatch.multiplayer ? '↻ Back to Lobby' : '↻ Play Again';
  setTimeout(() => $('modal-end').classList.remove('hidden'), 900);
}

// ---------- Puzzle modals ----------
const SEQ_SYMBOLS = ['▲', '●', '■', '◆'];
const SEQ_COLORS = ['#ff5a6e', '#ffd34d', '#2eff8a', '#6ac8ff'];
const WIRE_COLORS = [{ name: 'RED', css: '#e23b4e' }, { name: 'BLUE', css: '#3b82e2' }, { name: 'GREEN', css: '#2e9e5b' }, { name: 'YELLOW', css: '#e8c93a' }];
function openPuzzle(puzzle, done) {
  const modal = $('modal-puzzle'), body = $('puzzle-body');
  $('puzzle-title').textContent = puzzle.name;
  modal.classList.remove('hidden');
  let finished = false;
  const finish = solved => { if (finished) return; finished = true; modal.classList.add('hidden'); done(solved); };
  $('btn-puzzle-close').onclick = () => finish(false);

  if (puzzle.type === 'sequence') {
    $('puzzle-desc').textContent = 'Memorise the symbol sequence, then repeat it. Wrong symbol resets your progress!';
    body.innerHTML = `<div class="puzzle-seq-display" id="seq-display"></div>
      <div class="puzzle-btns">${SEQ_SYMBOLS.map((s, i) => `<button class="pbtn" data-seq="${i}" style="color:${SEQ_COLORS[i]}">${s}</button>`).join('')}</div>
      <p class="hint" id="seq-progress"></p>`;
    const display = body.querySelector('#seq-display');
    display.innerHTML = puzzle.sequence.map(i => `<span style="color:${SEQ_COLORS[i]}">${SEQ_SYMBOLS[i]}</span>`).join(' ');
    let progress = 0, accepting = false;
    setTimeout(() => { display.textContent = '? ? ? ?'; accepting = true; }, 2600);
    body.querySelectorAll('[data-seq]').forEach(btn => btn.onclick = () => {
      if (!accepting) return;
      const val = Number(btn.dataset.seq);
      if (val === puzzle.sequence[progress]) {
        progress++; audio.beep(true);
        body.querySelector('#seq-progress').textContent = '✔'.repeat(progress) + '·'.repeat(4 - progress);
        if (progress >= puzzle.sequence.length) { toast('⚡ Sequence correct!'); setTimeout(() => finish(true), 350); }
      } else {
        progress = 0; audio.beep(false);
        body.querySelector('#seq-progress').textContent = '✖ Wrong! Sequence shown again…';
        display.innerHTML = puzzle.sequence.map(i => `<span style="color:${SEQ_COLORS[i]}">${SEQ_SYMBOLS[i]}</span>`).join(' ');
        accepting = false;
        setTimeout(() => { display.textContent = '? ? ? ?'; accepting = true; }, 2000);
      }
    });
  } else if (puzzle.type === 'code') {
    $('puzzle-desc').textContent = 'Enter the 4-digit code from the note. (No note? Search near where you spawned.)';
    body.innerHTML = `<div class="keypad-display" id="kp-display">____</div>
      <div class="keypad">${[1,2,3,4,5,6,7,8,9,'C',0,'⌫'].map(k => `<button class="pbtn" data-key="${k}">${k}</button>`).join('')}</div>`;
    let entry = '';
    const render = () => body.querySelector('#kp-display').textContent = (entry + '____').slice(0, 4);
    body.querySelectorAll('[data-key]').forEach(btn => btn.onclick = () => {
      const k = btn.dataset.key;
      if (k === 'C') entry = '';
      else if (k === '⌫') entry = entry.slice(0, -1);
      else if (entry.length < 4) entry += k;
      audio.beep(true); render();
      if (entry.length === 4) {
        if (entry === puzzle.code) { toast('🔓 Code accepted!'); setTimeout(() => finish(true), 350); }
        else { audio.beep(false); toast('✖ Wrong code!'); entry = ''; setTimeout(render, 450); }
      }
    });
  } else { // wires
    $('puzzle-desc').textContent = 'Reconnect the wires in the order shown by the indicator lights:';
    body.innerHTML = `<div class="puzzle-seq-display">${puzzle.wireOrder.map(i => `<span style="color:${WIRE_COLORS[i].css}">●</span>`).join(' ')}</div>
      <div style="display:grid;gap:9px;width:100%">${[0,1,2,3].map(i => `<button class="wire-btn" data-wire="${i}" style="background:${WIRE_COLORS[i].css}">${WIRE_COLORS[i].name} WIRE</button>`).join('')}</div>
      <p class="hint" id="wire-progress"></p>`;
    let progress = 0;
    body.querySelectorAll('[data-wire]').forEach(btn => btn.onclick = () => {
      const val = Number(btn.dataset.wire);
      if (val === puzzle.wireOrder[progress]) {
        progress++; audio.beep(true); btn.style.opacity = 0.35; btn.disabled = true;
        body.querySelector('#wire-progress').textContent = `Connected ${progress}/4`;
        if (progress >= 4) { toast('⚡ Power restored!'); setTimeout(() => finish(true), 350); }
      } else {
        progress = 0; audio.beep(false);
        body.querySelector('#wire-progress').textContent = '✖ Spark! Wrong order — start again.';
        body.querySelectorAll('[data-wire]').forEach(b => { b.style.opacity = 1; b.disabled = false; });
      }
    });
  }
}

// ---------- Rotate overlay ----------
function updateRotateOverlay() {
  const inGame = $('screen-game').classList.contains('active');
  const portrait = window.innerHeight > window.innerWidth;
  const touch = 'ontouchstart' in window;
  $('rotate-overlay').classList.toggle('hidden', !(inGame && portrait && touch && !rotateDismissed));
}
window.addEventListener('resize', updateRotateOverlay);
$('rotate-overlay').addEventListener('click', () => { rotateDismissed = true; updateRotateOverlay(); });

// ---------- Wire up menu ----------
function init() {
  refreshMenu();
  renderSetup();
  $('lobby-map').innerHTML = MAPS.map(m => `<option value="${m.id}">${m.icon} ${m.name}</option>`).join('');
  $('lobby-monster').innerHTML = MONSTERS.map(m => `<option value="${m.id}">${m.icon} ${m.name}</option>`).join('');
  $('lobby-mode').innerHTML = MODES.map(m => `<option value="${m.id}">${m.icon} ${m.name}</option>`).join('');
  $('player-name').addEventListener('change', playerName);

  document.querySelectorAll('[data-back]').forEach(btn => btn.onclick = () => { refreshMenu(); show('screen-menu'); });
  $('btn-play').onclick = () => { playerName(); renderSetup(); show('screen-setup'); };
  $('btn-multiplayer').onclick = () => { playerName(); show('screen-multi'); };
  $('btn-create-room').onclick = () => { playerName(); show('screen-multi'); toast('Choose private or public room 👇'); };
  $('btn-join-room').onclick = () => { playerName(); show('screen-multi'); $('join-code').focus(); };
  $('btn-characters').onclick = () => { renderCharacters(); show('screen-characters'); };
  $('btn-inventory').onclick = () => { renderInventory(); show('screen-inventory'); };
  $('btn-leaderboard').onclick = () => { renderLeaderboard(); show('screen-leaderboard'); };
  $('btn-missions').onclick = () => { renderMissions(); show('screen-missions'); };
  $('btn-replay').onclick = openReplay;
  $('replay-scrub').oninput = e => {
    if (!replayData?.frames?.length) return;
    replayIdx = Math.round(e.target.value / 100 * (replayData.frames.length - 1));
    drawReplay();
  };
  $('btn-replay-play').onclick = () => {
    replayPlaying = !replayPlaying;
    $('btn-replay-play').textContent = replayPlaying ? '⏸ Pause' : '▶ Play';
    clearInterval(replayTimer);
    if (replayPlaying) replayTimer = setInterval(() => {
      if (!replayData?.frames?.length || replayIdx >= replayData.frames.length - 1) {
        replayPlaying = false; $('btn-replay-play').textContent = '▶ Play'; clearInterval(replayTimer); return;
      }
      replayIdx++; drawReplay();
    }, 220);
  };
  const sev = seasonalEvent();
  if (sev) $('seasonal-banner').textContent = sev.name + ' is active! ' + sev.desc;
  $('btn-friends').onclick = () => { playerName(); renderFriends(); show('screen-friends'); };
  $('btn-add-friend').onclick = () => { addFriend($('friend-name').value); $('friend-name').value = ''; };
  $('btn-join-spectator').onclick = () => {
    const code = $('join-code').value.trim().toUpperCase();
    if (code.length < 4) { toast('Enter the 5-letter room code first.'); return; }
    joinFlow(() => net.emit('joinRoom', joinPayload({ code, spectator: true, password: $('room-password').value.trim() || undefined })));
  };
  $('btn-settings').onclick = () => show('screen-settings');
  $('btn-help').onclick = () => show('screen-help');

  $('btn-random').onclick = () => {
    selectedMap = MAPS[Math.floor(Math.random() * MAPS.length)].id;
    selectedMonster = MONSTERS[Math.floor(Math.random() * MONSTERS.length)].id;
    renderSetup();
  };
  $('btn-start-solo').onclick = () => {
    audio.init();
    if (selectedMode === 'nightmare') {
      selectedMap = MAPS[Math.floor(Math.random() * MAPS.length)].id;
      selectedMonster = MONSTERS[Math.floor(Math.random() * MONSTERS.length)].id;
      selectedDifficulty = ['normal','hard','nightmare'][Math.floor(Math.random() * 3)];
      toast(`🎲 Random Nightmare: ${mapById(selectedMap).name} · ${monsterById(selectedMonster).name} · ${selectedDifficulty}`);
    }
    startGame({
      seed: Math.floor(Math.random() * 1e9), mapId: selectedMap, monsterId: selectedMonster,
      players: [{ id: 'solo', name: playerName(), outfit: profile.outfit, role: 'survivor', perks: profile.perks || [] }],
      difficultyId: selectedDifficulty, modeId: selectedMode, multiplayer: false,
    });
  };

  $('btn-quick-join').onclick = () => joinFlow(() => net.emit('quickJoin', joinPayload()));
  $('btn-create-private').onclick = () => joinFlow(() => net.emit('createRoom', joinPayload({ isPublic: false, password: $('room-password').value.trim() || undefined })));
  $('btn-create-public').onclick = () => joinFlow(() => net.emit('createRoom', joinPayload({ isPublic: true, password: $('room-password').value.trim() || undefined })));
  $('btn-join-code').onclick = () => {
    const code = $('join-code').value.trim().toUpperCase();
    if (code.length < 4) { toast('Enter the 5-letter room code.'); return; }
    joinFlow(() => net.emit('joinRoom', joinPayload({ code, password: $('room-password').value.trim() || undefined })));
  };
  $('join-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-join-code').click(); });

  $('btn-copy-code').onclick = async () => {
    const link = location.origin + location.pathname + '?room=' + room.code;
    try { await navigator.clipboard.writeText(link); toast('🔗 Invite link copied: ' + link); }
    catch { toast('Room code: ' + room.code + ' — link: ' + link, 6000); }
  };
  $('btn-leave-lobby').onclick = () => {
    net?.emit('leaveRoom');
    try { localStorage.removeItem('shadowEscape.session'); } catch {}
    room = null; voice?.disable(); voice = null; updateVoiceButtons();
    show('screen-menu');
  };
  $('btn-ready').onclick = () => net?.emit('setReady', !readyState);
  $('btn-start-match').onclick = () => net?.emit('startGame');
  $('btn-voice').onclick = toggleVoice;
  $('lobby-map').onchange = e => net?.emit('updateSettings', { map: e.target.value });
  $('lobby-monster').onchange = e => net?.emit('updateSettings', { monster: e.target.value });
  $('lobby-difficulty').onchange = e => net?.emit('updateSettings', { difficulty: e.target.value });
  $('lobby-mode').onchange = e => net?.emit('updateSettings', { mode: e.target.value });
  $('lobby-role').onchange = e => net?.emit('setRole', e.target.value);
  const sendChat = () => {
    const v = $('chat-input').value.trim();
    if (v) { net?.emit('chat', v); $('chat-input').value = ''; }
  };
  $('btn-chat-send').onclick = sendChat;
  $('chat-input').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });

  // Pause / end
  $('btn-radio-close').onclick = closeRadio;
  $('btn-pause').onclick = () => { if (game) { game.inputEnabled = false; game.unlockPointer(); $('modal-pause').classList.remove('hidden'); } };
  $('btn-resume').onclick = () => { $('modal-pause').classList.add('hidden'); if (game) { game.inputEnabled = true; game.lockPointer(); } };
  $('btn-pause-voice').onclick = toggleVoice;
  $('btn-quit-match').onclick = () => {
    destroyGame();
    if (net) { net.emit('leaveRoom'); try { localStorage.removeItem('shadowEscape.session'); } catch {} room = null; }
    refreshMenu(); show('screen-menu');
  };
  $('btn-end-menu').onclick = () => {
    destroyGame();
    if (net) { net.emit('leaveRoom'); try { localStorage.removeItem('shadowEscape.session'); } catch {} room = null; }
    refreshMenu(); show('screen-menu');
  };
  const backToLobby = () => {
    $('modal-end').classList.add('hidden');
    destroyGame();
    if (room?.hostId === myId) net?.emit('endGame');
    renderLobby(); show('screen-lobby');
  };
  $('btn-end-lobby').onclick = backToLobby;
  $('btn-end-again').onclick = () => {
    $('modal-end').classList.add('hidden');
    if (lastMatch.multiplayer) backToLobby();
    else startGame({ seed: Math.floor(Math.random() * 1e9), mapId: lastMatch.mapId, monsterId: lastMatch.monsterId, difficultyId: lastMatch.difficultyId, modeId: lastMatch.modeId, players: lastMatch.players, multiplayer: false });
  };

  // Settings
  $('set-quality').value = settings.quality;
  $('set-volume').value = settings.volume;
  $('set-sensitivity').value = settings.sensitivity;
  $('set-fps').checked = settings.fpsMeter;
  $('set-invert').checked = settings.invertY;
  $('set-hd').checked = settings.hd !== false;
  $('set-fpstarget').value = String(settings.fpsTarget || 60);
  $('set-resolution').value = settings.resolution || 100;
  $('res-label').textContent = (settings.resolution || 100) + '%';
  $('set-quality').onchange = e => { settings.quality = e.target.value; saveSettings(settings); toast('Graphics: ' + e.target.value + ' (applies next match)'); };
  $('set-volume').oninput = e => { settings.volume = Number(e.target.value); saveSettings(settings); audio.init(); audio.setVolume(settings.volume); audio.beep(true); };
  $('set-sensitivity').oninput = e => { settings.sensitivity = Number(e.target.value); saveSettings(settings); };
  $('set-fps').onchange = e => { settings.fpsMeter = e.target.checked; saveSettings(settings); };
  $('set-invert').onchange = e => { settings.invertY = e.target.checked; saveSettings(settings); };
  $('set-hd').onchange = e => { settings.hd = e.target.checked; saveSettings(settings); toast('HD effects ' + (settings.hd ? 'ON' : 'OFF') + ' (applies next match, auto-scales with FPS)'); };
  $('set-fpstarget').onchange = e => { settings.fpsTarget = Number(e.target.value); saveSettings(settings); toast('FPS target: ' + settings.fpsTarget); };
  $('set-resolution').oninput = e => { settings.resolution = Number(e.target.value); $('res-label').textContent = settings.resolution + '%'; saveSettings(settings); };
  $('set-hallucinations').checked = settings.hallucinations !== false;
  $('set-heartbeat').checked = settings.heartbeatPulse !== false;
  $('set-hallucinations').onchange = e => { settings.hallucinations = e.target.checked; saveSettings(settings); toast('Sanity hallucinations ' + (settings.hallucinations ? 'ON' : 'OFF')); };
  $('set-heartbeat').onchange = e => { settings.heartbeatPulse = e.target.checked; saveSettings(settings); toast('Visual heartbeat ' + (settings.heartbeatPulse ? 'ON' : 'OFF')); };
  // CCTV overlay buttons (touch + mouse)
  $('btn-cctv-prev').onclick = () => game?.cctvNext(-1);
  $('btn-cctv-next').onclick = () => game?.cctvNext(1);
  $('btn-cctv-ping').onclick = () => game?.cctvPingMonster();
  $('btn-cctv-exit').onclick = () => game?.closeCCTV();

  // PWA install
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); installPrompt = e;
    $('btn-install').classList.remove('hidden');
  });
  $('btn-install').onclick = async () => {
    if (!installPrompt) { toast('Use your browser menu → "Add to Home Screen" to install.'); return; }
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') $('btn-install').classList.add('hidden');
    installPrompt = null;
  };
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW registration failed', e));
  }

  // Invite link / reconnect
  const params = new URLSearchParams(location.search);
  const inviteRoom = params.get('room');
  if (inviteRoom) {
    $('join-code').value = inviteRoom.toUpperCase();
    show('screen-multi');
    toast('🔑 Invite to room ' + inviteRoom.toUpperCase() + ' — enter your name and tap Join!');
  } else {
    try {
      const session = JSON.parse(localStorage.getItem('shadowEscape.session') || 'null');
      if (session?.code && session?.token && profile.name) {
        joinFlow(() => net.emit('joinRoom', { code: session.code, name: profile.name, outfit: profile.outfit, token: session.token }));
      }
    } catch {}
  }
  console.log('SHADOW ESCAPE v' + VERSION + ' ready');
}
init();
