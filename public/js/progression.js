// Local progression (localStorage). Labelled honestly in UI as this-device data.
import { ACHIEVEMENTS, OUTFITS, PERKS } from './data.js';

const KEY = 'shadowEscape.profile.v2';
const SETTINGS_KEY = 'shadowEscape.settings.v2';

const DEFAULT_PROFILE = {
  name: '', xp: 0, level: 1, matches: 0, escapes: 0, keys: 0, revives: 0,
  outfit: 'default', achievements: [], escapedMaps: {}, localScores: [], blocked: [],
  friends: [], recentPlayers: [], history: [], look: { survivor:'default', hair:'cap', backpack:'none', torch:'classic' },
  perks: [], missions: {}, statsExtra: { barricades:0, bottles:0, pings:0, emotes:0, tasks:0, winsByMode:{} },
};
const DEFAULT_SETTINGS = { quality: 'auto', volume: 0.8, sensitivity: 1.0, fpsMeter: true, invertY: false, hd: true, fpsTarget: 60, resolution: 100, hallucinations: true, heartbeatPulse: true };

export function loadProfile() {
  try {
    const p = { ...DEFAULT_PROFILE, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    if (!Array.isArray(p.achievements)) p.achievements = [];
    if (!Array.isArray(p.blocked)) p.blocked = [];
    if (!Array.isArray(p.friends)) p.friends = [];
    if (!Array.isArray(p.history)) p.history = [];
    if (!Array.isArray(p.localScores)) p.localScores = [];
    if (!p.escapedMaps || typeof p.escapedMaps !== 'object') p.escapedMaps = {};
    if (!p.look || typeof p.look !== 'object') p.look = { ...DEFAULT_PROFILE.look };
    if (!Number.isFinite(p.xp) || p.xp < 0) p.xp = 0;
    const perkIds = PERKS.map(x => x.id);
    p.perks = Array.isArray(p.perks) ? [...new Set(p.perks.filter(id => perkIds.includes(id)))].slice(0, 2) : [];
    return p;
  } catch { return { ...DEFAULT_PROFILE }; }
}
export function saveProfile(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} }
export function loadSettings() {
  try {
    const s = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
    if (!['auto','low','medium','high','ultra'].includes(s.quality)) s.quality = 'auto';
    if (![30,60,120].includes(s.fpsTarget)) s.fpsTarget = 60;
    s.resolution = Math.max(50, Math.min(100, Number(s.resolution) || 100));
    s.volume = Math.max(0, Math.min(1, Number(s.volume) || 0.8));
    s.sensitivity = Math.max(0.4, Math.min(2, Number(s.sensitivity) || 1));
    s.hallucinations = s.hallucinations !== false;
    s.heartbeatPulse = s.heartbeatPulse !== false;
    return s;
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {} }

export const xpForLevel = level => 100 + (level - 1) * 75; // xp needed to go level -> level+1
export function levelProgress(p) {
  let level = 1, remaining = p.xp;
  while (remaining >= xpForLevel(level)) { remaining -= xpForLevel(level); level++; }
  return { level, into: remaining, needed: xpForLevel(level) };
}

// Apply match results; returns {gained, newLevel, newAchievements, newOutfits}
// ---- Daily / weekly missions (date-seeded, real tracking) ----
const MISSION_POOL = [
  { id:'escape1', label:'Escape 1 time', stat:'escapes', goal:1, xp:120 },
  { id:'keys5', label:'Collect 5 keys/fuses', stat:'keys', goal:5, xp:100 },
  { id:'hide3', label:'Hide 3 times', stat:'hides', goal:3, xp:80 },
  { id:'barricade2', label:'Barricade 2 doors', stat:'barricades', goal:2, xp:90 },
  { id:'bottle3', label:'Throw 3 noise bottles', stat:'bottles', goal:3, xp:90 },
  { id:'ping5', label:'Send 5 pings', stat:'pings', goal:5, xp:70 },
  { id:'revive1', label:'Revive a teammate', stat:'revives', goal:1, xp:150 },
  { id:'emote3', label:'Use 3 emotes', stat:'emotes', goal:3, xp:60 },
  { id:'heal2', label:'Use 2 bandages/medkits', stat:'heals', goal:2, xp:80 },
  { id:'play2', label:'Play 2 matches', stat:'matches', goal:2, xp:100 },
];
function seedPick(seedStr, n, scale = 1) {
  let h = 2166136261;
  for (const c of seedStr) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const pool = [...MISSION_POOL]; const out = [];
  while (out.length < n && pool.length) {
    h = Math.imul(h ^ (h >>> 13), 16777619);
    const idx = Math.abs(h) % pool.length;
    const m = pool.splice(idx, 1)[0];
    out.push({ ...m, goal: m.goal * scale, xp: m.xp * scale });
  }
  return out;
}
export function currentMissions(date = new Date()) {
  const day = date.toISOString().slice(0, 10);
  const weekStart = new Date(date); weekStart.setDate(date.getDate() - date.getDay());
  const week = weekStart.toISOString().slice(0, 10);
  return {
    dailyKey: 'daily:' + day, weeklyKey: 'weekly:' + week,
    daily: seedPick('d' + day, 3), weekly: seedPick('w' + week, 3, 4),
  };
}
export function missionProgress(p) {
  const { dailyKey, weeklyKey, daily, weekly } = currentMissions();
  p.missions = p.missions || {};
  for (const [key, defs] of [[dailyKey, daily], [weeklyKey, weekly]]) {
    if (!p.missions[key]) p.missions[key] = Object.fromEntries(defs.map(d => [d.id, { progress: 0, claimed: false }]));
  }
  const render = (defs, key) => defs.map(d => ({ ...d, ...(p.missions[key][d.id] || { progress: 0, claimed: false }) }));
  return { dailyKey, weeklyKey, daily: render(daily, dailyKey), weekly: render(weekly, weeklyKey) };
}
export function applyMatchToMissions(p, stats, escaped) {
  const { dailyKey, weeklyKey, daily, weekly } = missionProgress(p);
  const vals = {
    escapes: escaped ? 1 : 0, keys: stats.keys || 0, hides: stats.hides || 0,
    barricades: stats.barricades || 0, bottles: stats.bottles || 0, pings: stats.pings || 0,
    revives: stats.revives || 0, emotes: stats.emotes || 0,
    heals: (stats.bandages || 0) + (stats.medkitsUsed || 0), matches: 1,
  };
  let bonusXp = 0; const completed = [];
  for (const [key, defs] of [[dailyKey, daily], [weeklyKey, weekly]]) {
    for (const d of defs) {
      const rec = p.missions[key][d.id];
      if (!rec || rec.claimed) continue;
      rec.progress += vals[d.stat] || 0;
      if (rec.progress >= d.goal) {
        rec.claimed = true; bonusXp += d.xp; completed.push(d.label + ' (+' + d.xp + ' XP)');
        if (key.startsWith('daily')) p.statsExtra = { ...(p.statsExtra || {}), dailyDone: (p.statsExtra?.dailyDone || 0) + 1 };
      }
    }
  }
  return { bonusXp, completed };
}
export function applyMatchResult(p, { xp, escaped, mapId, keys, revives, mode = 'classic', monster = '' }) {
  p.history = p.history || [];
  p.history.unshift({ mode, map: mapId, monster, escaped: !!escaped, xp, at: Date.now() });
  p.history = p.history.slice(0, 40);
  const before = levelProgress(p).level;
  p.xp += xp; p.matches += 1; p.keys += keys || 0; p.revives += revives || 0;
  if (escaped) { p.escapes += 1; p.escapedMaps[mapId] = true; }
  const prog = levelProgress(p);
  p.level = prog.level;
  const newAchievements = [];
  for (const a of ACHIEVEMENTS) {
    if (!p.achievements.includes(a.id) && a.check(p)) { p.achievements.push(a.id); newAchievements.push(a); }
  }
  const newOutfits = OUTFITS.filter(o => o.unlockLevel > before && o.unlockLevel <= prog.level);
  const newPerks = PERKS.filter(pk => pk.unlockLevel > before && pk.unlockLevel <= prog.level);
  p.localScores.unshift({ name: p.name || 'Survivor', xp, escaped: !!escaped, map: mapId, at: Date.now() });
  p.localScores = p.localScores.slice(0, 30);
  saveProfile(p);
  return { gained: xp, newLevel: prog.level > before ? prog.level : null, newAchievements, newOutfits, newPerks };
}

export function isOutfitUnlocked(p, outfit) { return levelProgress(p).level >= outfit.unlockLevel; }
