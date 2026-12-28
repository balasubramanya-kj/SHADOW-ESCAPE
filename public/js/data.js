// SHADOW ESCAPE V2.1 — shared game data (original content only).
export const VERSION = '2.1.0';

export const MAPS = [
  { id: 'hospital', name: 'Abandoned Hospital', icon: '🏥', seed: 1101, size: [64, 48], keys: 3, time: 420,
    puzzle: 'sequence', puzzleName: 'Fuse Box Sequence', prop: 'bed', weather: 'none',
    desc: 'Flickering wards, empty beds, and something breathing behind the curtains.',
    floor: 0x3a4148, wall: 0x8a948c, accent: 0x9fd8c9, fog: 0x0a0f0e, fogDensity: 0.028, ambient: 0x2a3a38, light: 0xbfe8d8 },
  { id: 'forest', name: 'Haunted Forest', icon: '🌲', seed: 2202, size: [72, 56], keys: 3, time: 420,
    puzzle: 'wires', puzzleName: 'Generator Wires', prop: 'tree', weather: 'rain',
    desc: 'Rain, thunder and trees that seem to move when you are not looking.',
    floor: 0x24301f, wall: 0x3d4a33, accent: 0x7fae5a, fog: 0x0a120c, fogDensity: 0.034, ambient: 0x22331f, light: 0xcfe8ff },
  { id: 'school', name: 'Abandoned School', icon: '🏫', seed: 3303, size: [64, 48], keys: 3, time: 400,
    puzzle: 'code', puzzleName: 'Office Keypad', prop: 'desk', weather: 'none',
    desc: 'Lockers slam on their own. The bell still rings at midnight.',
    floor: 0x4a4038, wall: 0x9a8a72, accent: 0xe8c97a, fog: 0x100d08, fogDensity: 0.026, ambient: 0x38301f, light: 0xffe2b0 },
  { id: 'lab', name: 'Underground Laboratory', icon: '🧪', seed: 4404, size: [60, 44], keys: 4, time: 460,
    puzzle: 'sequence', puzzleName: 'Reactor Sequence', prop: 'crate', weather: 'none',
    desc: 'Cold steel, humming machines, and an experiment that never ended.',
    floor: 0x2c3540, wall: 0x6a7a8a, accent: 0x6ac8e8, fog: 0x08101a, fogDensity: 0.024, ambient: 0x1f2f42, light: 0xbfe4ff },
  { id: 'base', name: 'Abandoned Military Base', icon: '🪖', seed: 5505, size: [72, 52], keys: 4, time: 460,
    puzzle: 'code', puzzleName: 'Armory Keypad', prop: 'crate', weather: 'rain',
    desc: 'Floodlights sweep empty yards. Orders were left half-finished.',
    floor: 0x3d3d33, wall: 0x7a7d68, accent: 0xd8d88a, fog: 0x0e100a, fogDensity: 0.03, ambient: 0x2f3324, light: 0xf2ffc9 },
  { id: 'town', name: 'Ghost Town', icon: '🏚️', seed: 6606, size: [72, 56], keys: 3, time: 440,
    puzzle: 'wires', puzzleName: 'Power Station Wires', prop: 'house', weather: 'rain',
    desc: 'Empty streets, dark windows, and footsteps that are not yours.',
    floor: 0x33302c, wall: 0x8a7a66, accent: 0xe89a6a, fog: 0x0f0c0a, fogDensity: 0.032, ambient: 0x33291f, light: 0xffd9b0 },
];

export const MONSTERS = [
  { id: 'shadow', name: 'The Shadow', icon: '🌑', speed: 3.4, chaseSpeed: 4.6, detect: 13, scale: 1.15,
    color: 0x0a0a12, eye: 0xffffff, ability: 'Vanishes into darkness — only your flashlight beam reveals it. It hunts faster in the dark.',
    desc: 'A tall silhouette that melts into shadow. Keep your light on it.' },
  { id: 'stalker', name: 'The Stalker', icon: '👣', speed: 3.2, chaseSpeed: 4.8, detect: 11, scale: 1.05,
    color: 0x1a1410, eye: 0xffb347, ability: 'Hears your footsteps. Running draws it from far away; crouch-walking is nearly silent.',
    desc: 'It listens. Every loud step tells it exactly where you are.' },
  { id: 'crawler', name: 'The Crawler', icon: '🕷️', speed: 4.0, chaseSpeed: 5.4, detect: 12, scale: 0.62,
    color: 0x141a14, eye: 0x9dff57, ability: 'Fast and low. Slips through vents to appear where you least expect it.',
    desc: 'It moves on all fours, faster than you can run. Watch the vents.' },
  { id: 'watcher', name: 'The Watcher', icon: '👁️', speed: 3.6, chaseSpeed: 5.0, detect: 22, scale: 1.25,
    color: 0x100a16, eye: 0xff4d6d, ability: 'Detects movement from far away — but freezes solid while you look directly at it.',
    desc: 'Do not move. Or stare it down and back away slowly.' },
  { id: 'phantom', name: 'The Phantom', icon: '👻', speed: 3.3, chaseSpeed: 4.7, detect: 12, scale: 1.0,
    color: 0xcfd8e8, eye: 0x6ae8ff, ability: 'Creates fake sounds to lure you, and teleports when unseen.',
    desc: 'That whisper behind you? It wants you to turn around.' },
];

export const OUTFITS = [
  { id: 'default', name: 'Survivor Grey', color: 0x5a6472, unlockLevel: 1, desc: 'Standard issue.' },
  { id: 'medic', name: 'Medic White', color: 0xe8ecef, unlockLevel: 2, desc: 'For the one who revives everyone.' },
  { id: 'ranger', name: 'Forest Ranger', color: 0x3f6b3a, unlockLevel: 3, desc: 'Blends with the trees.' },
  { id: 'hazmat', name: 'Lab Hazmat', color: 0xe8b93a, unlockLevel: 4, desc: 'Safety first. Mostly.' },
  { id: 'night', name: 'Night Ops', color: 0x1c2233, unlockLevel: 5, desc: 'Darkness is a uniform.' },
  { id: 'crimson', name: 'Crimson Runner', color: 0x9e2434, unlockLevel: 7, desc: 'Fast enough to be seen escaping.' },
  { id: 'phantom', name: 'Phantom Pale', color: 0xb9c6d8, unlockLevel: 9, desc: 'Almost one of them.' },
  { id: 'void', name: 'Void Walker', color: 0x2a1450, unlockLevel: 12, desc: 'You have escaped the dark many times.' },
];

export const ACHIEVEMENTS = [
  { id: 'first_escape', name: 'First Escape', desc: 'Escape any map.', check: p => p.escapes >= 1 },
  { id: 'escape_5', name: 'Serial Survivor', desc: 'Escape 5 times.', check: p => p.escapes >= 5 },
  { id: 'escape_15', name: 'Shadow Veteran', desc: 'Escape 15 times.', check: p => p.escapes >= 15 },
  { id: 'keys_25', name: 'Keymaster', desc: 'Collect 25 keys/fuses.', check: p => p.keys >= 25 },
  { id: 'revive_5', name: 'Guardian', desc: 'Revive teammates 5 times.', check: p => p.revives >= 5 },
  { id: 'all_maps', name: 'Cartographer of Fear', desc: 'Escape from all 6 maps.', check: p => Object.keys(p.escapedMaps || {}).length >= 6 },
  { id: 'level_5', name: 'Seasoned', desc: 'Reach level 5.', check: p => p.level >= 5 },
  { id: 'level_10', name: 'Legend of the Dark', desc: 'Reach level 10.', check: p => p.level >= 10 },
  { id: 'matches_20', name: 'No Rest', desc: 'Play 20 matches.', check: p => p.matches >= 20 },
];

export const QUALITY = {
  low:    { label: 'Low',    pixelRatio: 0.75, shadows: false, particles: 200,  fog: true },
  medium: { label: 'Medium', pixelRatio: 1.0,  shadows: false, particles: 600,  fog: true },
  high:   { label: 'High',   pixelRatio: 1.5,  shadows: true,  particles: 1200, fog: true },
  ultra:  { label: 'Ultra',  pixelRatio: 2.0,  shadows: true,  particles: 2400, fog: true },
};

export const DIFFICULTIES = {
  easy:      { id:'easy', label:'Easy', sense:0.75, speed:0.88, hearing:0.7, memory:0.4, ambush:0, searchTime:0.7, barricadeDps:14, desc:'Slower, deafer monster. Learn the maps.' },
  normal:    { id:'normal', label:'Normal', sense:1, speed:1, hearing:1, memory:1, ambush:0.35, searchTime:1, barricadeDps:22, desc:'The intended nightmare.' },
  hard:      { id:'hard', label:'Hard', sense:1.22, speed:1.1, hearing:1.35, memory:1.6, ambush:0.65, searchTime:1.5, barricadeDps:32, desc:'Sharper senses, longer memory, real ambushes.' },
  nightmare: { id:'nightmare', label:'Nightmare', sense:1.45, speed:1.2, hearing:1.7, memory:2.4, ambush:1, searchTime:2.2, barricadeDps:45, desc:'It remembers everything. Good luck.' },
};
export const difficultyById = id => DIFFICULTIES[id] || DIFFICULTIES.normal;
// Personality traits (0..1): aggression, patience, curiosity. Shown in lobby.
export const PERSONALITIES = {
  shadow:  { aggression:0.7, patience:0.9, curiosity:0.4, label:'Patient hunter — waits in darkness' },
  stalker: { aggression:0.55, patience:0.6, curiosity:0.95, label:'Curious listener — investigates every sound' },
  crawler: { aggression:0.95, patience:0.2, curiosity:0.5, label:'Relentless — fast, direct, impatient' },
  watcher: { aggression:0.4, patience:1, curiosity:0.3, label:'Still sentinel — punishes movement' },
  phantom: { aggression:0.6, patience:0.5, curiosity:0.85, label:'Trickster — lures and ambushes' },
};
export const INVENTORY_SLOTS = 6;
export const mapById = id => MAPS.find(m => m.id === id) || MAPS[0];
export const monsterById = id => MONSTERS.find(m => m.id === id) || MONSTERS[0];
export const personalityOf = def => PERSONALITIES[def?.id] || { aggression:.6, patience:.6, curiosity:.6, label:'Unpredictable' };
export const outfitById = id => OUTFITS.find(o => o.id === id) || OUTFITS[0];

// Deterministic RNG so every client builds the identical map from the host seed.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
