// SHADOW ESCAPE V2.7 — shared game data (original content only).
export const VERSION = '2.7.0';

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
  { id: 'subway', name: 'Abandoned Subway', icon: '🚇', seed: 7707, size: [76, 44], keys: 3, time: 430,
    puzzle: 'wires', puzzleName: 'Signal Relay Wires', prop: 'train', weather: 'none',
    desc: 'Flooded tunnels, dead trains, and echoes that answer back.',
    floor: 0x2c2f33, wall: 0x5f6a66, accent: 0xe8c93a, fog: 0x090b0a, fogDensity: 0.03, ambient: 0x24302c, light: 0xd8ffe8 },
  { id: 'hotel', name: 'Haunted Hotel', icon: '🏨', seed: 8808, size: [64, 52], keys: 3, time: 430,
    puzzle: 'code', puzzleName: 'Reception Safe Keypad', prop: 'bed', weather: 'none',
    desc: 'Room 13 is always occupied. The elevator stops on floors that do not exist.',
    floor: 0x4a2f33, wall: 0x8a6a5f, accent: 0xe8b93a, fog: 0x120a0c, fogDensity: 0.027, ambient: 0x38242a, light: 0xffd9c9 },
  { id: 'mountain', name: 'Frozen Mountain', icon: '🏔️', seed: 9909, size: [72, 56], keys: 3, time: 450,
    puzzle: 'sequence', puzzleName: 'Weather Station Sequence', prop: 'tree', weather: 'snow',
    desc: 'A blizzard, a dead weather station, and tracks that circle your cabin.',
    floor: 0x9fb4c4, wall: 0x6a7d8a, accent: 0xbfe8ff, fog: 0x101820, fogDensity: 0.036, ambient: 0x2c3d4d, light: 0xe8f4ff },
  { id: 'park', name: 'Abandoned Amusement Park', icon: '🎡', seed: 1111, size: [72, 56], keys: 3, time: 440,
    puzzle: 'wires', puzzleName: 'Ferris Wheel Generator', prop: 'ride', weather: 'rain',
    desc: 'The carousel still turns. The music still plays. Nobody is riding.',
    floor: 0x38303d, wall: 0x7a5f7d, accent: 0xff7ad9, fog: 0x0e0a14, fogDensity: 0.03, ambient: 0x2e2438, light: 0xffd9f2 },
  { id: 'underwater', name: 'Underwater Research Facility', icon: '🌊', seed: 1212, size: [64, 48], keys: 4, time: 470,
    puzzle: 'sequence', puzzleName: 'Airlock Sequence', prop: 'tank', weather: 'none',
    desc: 'Glass tunnels under black water. Something swims past the lights.',
    floor: 0x1f3238, wall: 0x4a6a72, accent: 0x57e8d8, fog: 0x061418, fogDensity: 0.026, ambient: 0x16303a, light: 0xbff2ff },
  { id: 'prison', name: 'Abandoned Prison', icon: '⛓️', seed: 1313, size: [68, 52], keys: 4, time: 460,
    puzzle: 'code', puzzleName: 'Warden Office Keypad', prop: 'cell', weather: 'none',
    desc: 'Every cell door is open. One of them should not be.',
    floor: 0x33363b, wall: 0x6d7278, accent: 0xe87a4a, fog: 0x0b0c0e, fogDensity: 0.028, ambient: 0x2a2e33, light: 0xffe0c9 },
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

export const MODES = [
  { id:'classic', name:'Classic Escape', icon:'🔑', desc:'Find keys, solve the puzzle, escape. The original nightmare.' },
  { id:'nightshift', name:'Night Shift', icon:'🌙', desc:'Survive the shift: complete tasks each hour while it gets faster and angrier.' },
  { id:'silent', name:'Silent Escape', icon:'🤫', desc:'The monster is BLIND. It hunts purely by sound. Crouch. Breathe quietly.' },
  { id:'double', name:'Double Trouble', icon:'👹👹', desc:'Two monsters. Two personalities. One exit.' },
  { id:'rescue', name:'Rescue Mission', icon:'🆘', desc:'Find the injured survivor and escort them to the escape door.' },
  { id:'infection', name:'Infection Mode', icon:'🦠', desc:'Caught players turn into infected hunters. Cure items can save them.' },
  { id:'lastsignal', name:'The Last Signal', icon:'📻', desc:'Collect radio parts, send the signal, then defend the transmitter.' },
  { id:'nightmare', name:'Random Nightmare', icon:'🎲', desc:'Random map, monster, difficulty and modifiers. No two runs alike.' },
  { id:'endless', name:'Endless Darkness', icon:'♾️', desc:'Escape, then do it again — faster monster, more score, endless rounds.' },
  { id:'betrayal', name:'Betrayal Night', icon:'🗡️', desc:'One of you secretly serves the monster. Sabotage, clues, and a vote.' },
  { id:'training', name:'Training Mode', icon:'🎓', desc:'Safe practice: movement, flashlight, hiding, puzzles, monster behaviour. No death.' },
];
export const modeById = id => MODES.find(m => m.id === id) || MODES[0];

export const OUTFITS = [
  { id: 'default', name: 'Survivor Grey', color: 0x5a6472, unlockLevel: 1, desc: 'Standard issue.' },
  { id: 'medic', name: 'Medic White', color: 0xe8ecef, unlockLevel: 2, desc: 'For the one who revives everyone.' },
  { id: 'ranger', name: 'Forest Ranger', color: 0x3f6b3a, unlockLevel: 3, desc: 'Blends with the trees.' },
  { id: 'hazmat', name: 'Lab Hazmat', color: 0xe8b93a, unlockLevel: 4, desc: 'Safety first. Mostly.' },
  { id: 'night', name: 'Night Ops', color: 0x1c2233, unlockLevel: 5, desc: 'Darkness is a uniform.' },
  { id: 'crimson', name: 'Crimson Runner', color: 0x9e2434, unlockLevel: 7, desc: 'Fast enough to be seen escaping.' },
  { id: 'phantom', name: 'Phantom Pale', color: 0xb9c6d8, unlockLevel: 9, desc: 'Almost one of them.' },
  { id: 'void', name: 'Void Walker', color: 0x2a1450, unlockLevel: 12, desc: 'You have escaped the dark many times.' },
  { id: 'frost', name: 'Frozen Peak', color: 0x9fd8e8, unlockLevel: 6, desc: 'For the mountain nights.' },
  { id: 'carnival', name: 'Carnival Neon', color: 0xd94a9e, unlockLevel: 8, desc: 'The park remembers you.' },
  { id: 'warden', name: 'Warden Grey', color: 0x3d434b, unlockLevel: 10, desc: 'Keys to every cell but one.' },
  { id: 'golden', name: 'Golden Signal', color: 0xd8a41c, unlockLevel: 15, desc: 'The rescue light found you.' },
];
export const SURVIVORS = [
  { id:'default', name:'Alex', icon:'🧍', skin:0xc9a186, unlockLevel:1, desc:'Balanced survivor.', speed:1, stamina:1, sanity:1 },
  { id:'maya', name:'Maya', icon:'🏃‍♀️', skin:0x8a5a3c, unlockLevel:2, desc:'Fast feet: +6% speed.', speed:1.06, stamina:0.95, sanity:1 },
  { id:'rohan', name:'Rohan', icon:'🧗', skin:0xa8744c, unlockLevel:3, desc:'Marathon lungs: +20% stamina.', speed:0.98, stamina:1.2, sanity:1 },
  { id:'lena', name:'Lena', icon:'🧘‍♀️', skin:0xe8c4a8, unlockLevel:5, desc:'Calm mind: sanity drains slower.', speed:1, stamina:1, sanity:0.65 },
  { id:'kai', name:'Kai', icon:'🥷', skin:0xd8a878, unlockLevel:8, desc:'Quiet steps: -30% noise.', speed:1.02, stamina:1.05, sanity:1, quiet:0.7 },
];
export const HAIRSTYLES = [
  { id:'cap', name:'Cap', icon:'🧢', unlockLevel:1 }, { id:'short', name:'Short', icon:'💇', unlockLevel:1 },
  { id:'long', name:'Long', icon:'👩', unlockLevel:2 }, { id:'mohawk', name:'Mohawk', icon:'🦔', unlockLevel:4 },
  { id:'hood', name:'Hood', icon:'🥷', unlockLevel:6 }, { id:'crown', name:'Shadow Crown', icon:'👑', unlockLevel:12 },
];
export const BACKPACKS = [
  { id:'none', name:'No Backpack', icon:'🚫', unlockLevel:1, color:0x333333 },
  { id:'canvas', name:'Canvas Pack', icon:'🎒', unlockLevel:1, color:0x7a6a4a },
  { id:'medic', name:'Medic Pack', icon:'⛑️', unlockLevel:3, color:0xe8ecef },
  { id:'neon', name:'Neon Pack', icon:'💜', unlockLevel:7, color:0x8a3ae2 },
  { id:'void', name:'Void Pack', icon:'🌌', unlockLevel:11, color:0x1c1033 },
];
export const TORCH_SKINS = [
  { id:'classic', name:'Classic Warm', icon:'🔦', unlockLevel:1, color:0xfff0d0 },
  { id:'cold', name:'Cold White', icon:'❄️', unlockLevel:2, color:0xd8ecff },
  { id:'amber', name:'Amber', icon:'🟠', unlockLevel:4, color:0xffb347 },
  { id:'violet', name:'Violet Beam', icon:'💜', unlockLevel:7, color:0xc49aff },
  { id:'emerald', name:'Emerald Beam', icon:'💚', unlockLevel:10, color:0x7affb0 },
];
export const EMOTES = [
  { id:0, name:'Wave', icon:'👋', unlockLevel:1 }, { id:1, name:'Point', icon:'👉', unlockLevel:1 },
  { id:2, name:'Clap', icon:'👏', unlockLevel:3 }, { id:3, name:'Dance', icon:'💃', unlockLevel:5 },
  { id:4, name:'Scared Shake', icon:'😱', unlockLevel:2 }, { id:5, name:'Thumbs Up', icon:'👍', unlockLevel:1 },
];
export const survivorById = id => SURVIVORS.find(x=>x.id===id) || SURVIVORS[0];
export const torchById = id => TORCH_SKINS.find(x=>x.id===id) || TORCH_SKINS[0];
export const WEATHERS = ['clear','rain','storm','fog','snow'];
export function seasonalEvent(date = new Date()) {
  const m = date.getMonth() + 1, d = date.getDate();
  if (m === 10) return { id:'halloween', name:'🎃 Halloween Haunt', desc:'Pumpkins glow in the dark. Monster eyes burn orange.', eye:0xff7b1c };
  if (m === 12 || m === 1) return { id:'winter', name:'❄️ Winter Dread', desc:'Snow drifts and icy blue eyes.', eye:0x9fdcff };
  if (m === 2 && d <= 14) return { id:'voidvalentine', name:'💜 Void Hearts', desc:'Purple lights in the dark.', eye:0xc49aff };
  return null;
}

export const ACHIEVEMENTS = [
  { id: 'first_escape', name: 'First Escape', desc: 'Escape any map.', check: p => p.escapes >= 1 },
  { id: 'escape_5', name: 'Serial Survivor', desc: 'Escape 5 times.', check: p => p.escapes >= 5 },
  { id: 'escape_15', name: 'Shadow Veteran', desc: 'Escape 15 times.', check: p => p.escapes >= 15 },
  { id: 'keys_25', name: 'Keymaster', desc: 'Collect 25 keys/fuses.', check: p => p.keys >= 25 },
  { id: 'revive_5', name: 'Guardian', desc: 'Revive teammates 5 times.', check: p => p.revives >= 5 },
  { id: 'all_maps', name: 'Cartographer of Fear', desc: 'Escape from all 12 maps.', check: p => Object.keys(p.escapedMaps || {}).length >= 12 },
  { id: 'level_5', name: 'Seasoned', desc: 'Reach level 5.', check: p => p.level >= 5 },
  { id: 'level_10', name: 'Legend of the Dark', desc: 'Reach level 10.', check: p => p.level >= 10 },
  { id: 'matches_20', name: 'No Rest', desc: 'Play 20 matches.', check: p => p.matches >= 20 },
  { id: 'barricader', name: 'Barricader', desc: 'Barricade 10 doors total.', check: p => (p.statsExtra?.barricades || 0) >= 10 },
  { id: 'distractor', name: 'Distractor', desc: 'Throw 15 noise bottles total.', check: p => (p.statsExtra?.bottles || 0) >= 15 },
  { id: 'teamplayer', name: 'Team Player', desc: 'Send 25 pings.', check: p => (p.statsExtra?.pings || 0) >= 25 },
  { id: 'medic', name: 'Field Medic', desc: 'Revive + heal 10 times.', check: p => p.revives + (p.statsExtra?.heals || 0) >= 10 },
  { id: 'mode_master', name: 'Mode Master', desc: 'Win in 5 different modes.', check: p => Object.keys(p.statsExtra?.winsByMode || {}).length >= 5 },
  { id: 'daily_devotee', name: 'Daily Devotee', desc: 'Complete 7 daily missions.', check: p => (p.statsExtra?.dailyDone || 0) >= 7 },
];

// v2.6 perf/HD presets. lights = max REAL point lights in world (rest are
// cheap additive glow sprites); hd = HD effect tier 0..3; tex = texture px.
export const QUALITY = {
  low:    { label: 'Low',    pixelRatio: 0.7,  shadows: false, particles: 140,  fog: true, lod: 24, lights: 2, hd: 0, tex: 128, fogPlanes: 0 },
  medium: { label: 'Medium', pixelRatio: 1.0,  shadows: false, particles: 340,  fog: true, lod: 36, lights: 3, hd: 1, tex: 256, fogPlanes: 3 },
  high:   { label: 'High',   pixelRatio: 1.35, shadows: true,  particles: 700,  fog: true, lod: 55, lights: 5, hd: 2, tex: 512, fogPlanes: 5 },
  ultra:  { label: 'Ultra',  pixelRatio: 1.75, shadows: true,  particles: 1100, fog: true, lod: 80, lights: 6, hd: 3, tex: 1024, fogPlanes: 7 },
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
// v2.7 Survivor Perks: XP/level-unlocked, equippable (1 slot, 2 from level 8).
export const PERKS = [
  { id:'quiet',   name:'Quiet Step',    icon:'🤫', unlockLevel:2, desc:'-45% movement noise. The Stalker hears you much later.' },
  { id:'battery', name:'Battery Saver', icon:'🔋', unlockLevel:3, desc:'Flashlight + UV drain 40% slower.' },
  { id:'revive',  name:'Fast Revive',   icon:'⛑️', unlockLevel:5, desc:'Revive 40% faster; revived teammate regains +25 sanity.' },
];
export const perkById = id => PERKS.find(p => p.id === id) || null;
export const perkSlotsForLevel = level => level >= 8 ? 2 : 1;
export const CCTV_MAPS = ['hospital', 'lab', 'prison'];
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
