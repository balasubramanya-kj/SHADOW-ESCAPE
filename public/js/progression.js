// Local progression (localStorage). Labelled honestly in UI as this-device data.
import { ACHIEVEMENTS, OUTFITS } from './data.js';

const KEY = 'shadowEscape.profile.v2';
const SETTINGS_KEY = 'shadowEscape.settings.v2';

const DEFAULT_PROFILE = {
  name: '', xp: 0, level: 1, matches: 0, escapes: 0, keys: 0, revives: 0,
  outfit: 'default', achievements: [], escapedMaps: {}, localScores: [], blocked: [],
  friends: [], recentPlayers: [], history: [], look: { survivor:'default', hair:'cap', backpack:'none', torch:'classic' },
  missions: {}, statsExtra: { barricades:0, bottles:0, pings:0, emotes:0, tasks:0, winsByMode:{} },
};
const DEFAULT_SETTINGS = { quality: 'medium', volume: 0.8, sensitivity: 1.0, fpsMeter: true, invertY: false };

export function loadProfile() {
  try { return { ...DEFAULT_PROFILE, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULT_PROFILE }; }
}
export function saveProfile(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} }
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; }
  catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {} }

export const xpForLevel = level => 100 + (level - 1) * 75; // xp needed to go level -> level+1
export function levelProgress(p) {
  let level = 1, remaining = p.xp;
  while (remaining >= xpForLevel(level)) { remaining -= xpForLevel(level); level++; }
  return { level, into: remaining, needed: xpForLevel(level) };
}

// Apply match results; returns {gained, newLevel, newAchievements, newOutfits}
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
  p.localScores.unshift({ name: p.name || 'Survivor', xp, escaped: !!escaped, map: mapId, at: Date.now() });
  p.localScores = p.localScores.slice(0, 30);
  saveProfile(p);
  return { gained: xp, newLevel: prog.level > before ? prog.level : null, newAchievements, newOutfits };
}

export function isOutfitUnlocked(p, outfit) { return levelProgress(p).level >= outfit.unlockLevel; }
