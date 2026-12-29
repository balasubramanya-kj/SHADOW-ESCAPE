// Monster AI logic test with a stub world (no browser needed).
import { MonsterAI } from '../public/js/monster.js';
import { MONSTERS } from '../public/js/data.js';

let passed = 0, failed = 0;
const check = (name, cond) => { if (cond) { passed++; console.log('  ✔', name); } else { failed++; console.log('  ✖ FAIL:', name); } };

function stubWorld(walls = []) {
  return {
    bounds: { W: 64, D: 48 },
    colliders: walls, wallColliders: walls, hideSpots: [], escapePos:{x:28,z:-20}, puzzlePos:{x:28,z:20}, vents: [{ x: -20, z: -20 }, { x: 20, z: 20 }],
    collide(pos, r) {
      pos.x = Math.max(-31, Math.min(31, pos.x)); pos.z = Math.max(-23, Math.min(23, pos.z));
      for (const c of walls) {
        const nx = Math.max(c.minX, Math.min(c.maxX, pos.x)), nz = Math.max(c.minZ, Math.min(c.maxZ, pos.z));
        const dx = pos.x - nx, dz = pos.z - nz, d = Math.hypot(dx, dz);
        if (d < r && d > 1e-6) { pos.x = nx + dx / d * r; pos.z = nz + dz / d * r; }
      }
    },
    losBlocked(ax, az, bx, bz) {
      const steps = 40;
      for (let i = 1; i < steps; i++) {
        const t = i / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        for (const c of walls) if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
      }
      return false;
    },
  };
}
const player = (x, z, extra = {}) => ({ id: 'p1', x, z, yaw: 0, crouch: false, hidden: false, running: false, moving: false, flashlight: false, downed: false, dead: false, escaped: false, ...extra });
const def = id => MONSTERS.find(m => m.id === id);

console.log('== Monster AI ==');
// Chase + attack: shadow next to visible player
{
  const ai = new MonsterAI(def('shadow'), stubWorld());
  ai.pos = { x: 0, z: 0 };
  let attacked = null;
  for (let i = 0; i < 200 && !attacked; i++) attacked = ai.update(0.05, [player(3, 0, { flashlight: true })]);
  check('shadow chases and attacks visible player', ai.state === 'chase' && attacked?.id === 'p1');
}
// Hidden player not detected
{
  const ai = new MonsterAI(def('shadow'), stubWorld());
  ai.pos = { x: 0, z: 0 };
  for (let i = 0; i < 40; i++) ai.update(0.05, [player(4, 0, { hidden: true })]);
  check('hidden player not detected', ai.state !== 'chase');
}
// Wall blocks detection
{
  const wall = [{ minX: 1.8, maxX: 2.2, minZ: -10, maxZ: 10 }];
  const ai = new MonsterAI(def('shadow'), stubWorld(wall));
  ai.pos = { x: 0, z: 0 };
  const det = ai.detectionOf(player(6, 0, { flashlight: true }));
  check('wall blocks line-of-sight detection', det === 0);
}
// Stalker hears running through distance, not crouch-walking
{
  const ai = new MonsterAI(def('stalker'), stubWorld());
  ai.pos = { x: 0, z: 0 };
  check('stalker hears running at 20m', ai.detectionOf(player(20, 0, { running: true, moving: true })) > 0.2);
  check('stalker ignores crouch-walk at 12m', ai.detectionOf(player(12, 0, { crouch: true, moving: true })) === 0);
}
// Watcher: detects movement far, freezes when looked at
{
  const ai = new MonsterAI(def('watcher'), stubWorld());
  ai.pos = { x: 0, z: -10 };
  check('watcher detects movement at 18m', ai.detectionOf(player(0, 8, { moving: true })) > 0.3);
  check('watcher ignores still player at 18m', ai.detectionOf(player(0, 8, { moving: false })) === 0);
  // player at origin looking toward -z (yaw 0 => forward -z) at monster
  ai.pos = { x: 0, z: -8 };
  const before = { ...ai.pos };
  for (let i = 0; i < 20; i++) ai.update(0.05, [player(0, 0, { yaw: 0, moving: true })]);
  check('watcher freezes when looked at', ai.frozen && Math.hypot(ai.pos.x - before.x, ai.pos.z - before.z) < 0.01);
}
// A* path goes around a wall with a gap
{
  const walls = [{ minX: -0.3, maxX: 0.3, minZ: -24, maxZ: 6 }]; // gap at z>6
  const ai = new MonsterAI(def('crawler'), stubWorld(walls));
  ai.pos = { x: -10, z: 0 };
  const path = ai.findPath(10, 0);
  check('A* finds path around wall', path.length > 3 && path.some(p => p.z > 6));
  // walk the chase to the other side
  let reached = false;
  for (let i = 0; i < 1200; i++) {
    ai.update(0.05, [player(10, 0, { flashlight: true, moving: true })]);
    if (Math.hypot(ai.pos.x - 10, ai.pos.z) < 2) { reached = true; break; }
  }
  check('monster navigates around wall to player', reached);
}
// Serialize round-trip (host -> client sync shape)
{
  const ai = new MonsterAI(def('phantom'), stubWorld());
  ai.pos = { x: 3, z: -4 }; ai.state = 'search';
  const s = ai.serialize();
  const ai2 = new MonsterAI(def('phantom'), stubWorld());
  ai2.applyState(s);
  check('monster state serialize/apply round-trip', ai2.pos.x === 3 && ai2.pos.z === -4 && ai2.state === 'search');
}
// Stage 1: noise hearing, difficulty, hiding memory, ambush
{
  const wall=[{minX:1.8,maxX:2.2,minZ:-10,maxZ:10}];
  const ai=new MonsterAI(def('shadow'),stubWorld(wall)); ai.pos={x:0,z:0};
  check('loud noise heard through wall', ai.detectionOf(player(12,0,{noise:1,moving:true}))>0.2);
  check('quiet crouch not heard through wall', ai.detectionOf(player(12,0,{noise:0.1,crouch:true,moving:true}))===0);
  check('hearNoise triggers investigation', ai.hearNoise(10,5,1) && ai.state==='investigate');
}
{
  const easy=new MonsterAI(def('shadow'),stubWorld(),{difficulty:'easy'});
  const night=new MonsterAI(def('shadow'),stubWorld(),{difficulty:'nightmare'});
  check('nightmare senses/speed > easy', night.senseMul>easy.senseMul && night.speedMul>easy.speedMul);
  check('personality loaded', !!night.personality.label);
}
{
  const ai=new MonsterAI(def('shadow'),stubWorld()); ai.pos={x:0,z:0};
  ai.update(0.05,[player(6,0,{flashlight:true,hideSpotId:'locker0'})]); // seen
  ai.update(0.05,[player(6,0,{hidden:true,hideSpotId:'locker0'})]); // slips in
  check('seen hiding -> checks spot + memory', ai.checkingHide?.id==='locker0' && ai.memory.hideSpots.get('locker0')?.count>=1);
  let attacked=null;
  for(let i=0;i<400 && !attacked;i++) attacked=ai.update(0.05,[player(6,0,{hidden:true,hideSpotId:'locker0'})]);
  check('monster pulls seen hider out (attack)', attacked?.id==='p1');
}
{
  const w=stubWorld(); w.escapePos={x:20,z:20}; w.puzzlePos={x:-20,z:20}; w.hideSpots=[];
  const ai=new MonsterAI(def('phantom'),w,{difficulty:'nightmare'}); ai.pos={x:0,z:0}; ai.ambushTimer=0.01;
  ai.update(0.05,[player(-25,-20)]);
  check('ambush state sets near objective', ai.state==='ambush' || ai.events.some(e=>e.type==='ambushSet'));
}
{
  const ai=new MonsterAI(def('shadow'),stubWorld(),{blind:true}); ai.pos={x:0,z:0};
  check('blind monster ignores silent visible player', ai.detectionOf(player(3,0,{noise:0.02,flashlight:true}))===0);
  check('blind monster hears loud player', ai.detectionOf(player(10,0,{noise:1,moving:true,running:true}))>0.3);
}
// v2.7: UV slow on The Shadow (apply, speed cut, cooldown, serialize)
{
  const ai = new MonsterAI(def('shadow'), stubWorld()); ai.pos = { x: 0, z: 0 };
  check('UV slow applies to The Shadow', ai.applyUvSlow() === true && ai.uvSlowed);
  check('UV slow cannot re-trigger during cooldown (no permastun)', ai.applyUvSlow() === false);
  const s = ai.serialize();
  check('UV slowed state serializes for co-op', s.uvSlowed === true);
  // chase speed while slowed vs after expiry
  const mk = () => { const a = new MonsterAI(def('shadow'), stubWorld()); a.pos = { x: 0, z: 0 }; a.speedMul = 1; return a; };
  const slowed = mk(); slowed.applyUvSlow();
  const fast = mk();
  for (let i = 0; i < 20; i++) { slowed.update(0.05, [player(14, 0, { flashlight: true })]); fast.update(0.05, [player(14, 0, { flashlight: true })]); }
  check('UV-slowed Shadow covers much less ground', slowed.pos.x < fast.pos.x * 0.65);
  for (let i = 0; i < 200; i++) slowed.update(0.05, [player(-25, -20)]); // 10s: slow+cooldown expire
  check('UV slow + cooldown expire, can apply again', slowed.applyUvSlow() === true);
  const other = new MonsterAI(def('stalker'), stubWorld());
  check('UV slow does NOT affect other monsters', other.applyUvSlow() === false && !other.uvSlowed);
}
// v2.7: Quiet Step perk noise reduction respected by hearing
{
  const wall = [{ minX: 1.8, maxX: 2.2, minZ: -10, maxZ: 10 }];
  const ai = new MonsterAI(def('stalker'), stubWorld(wall)); ai.pos = { x: 0, z: 0 };
  const loud = ai.detectionOf(player(14, 0, { noise: 0.9, running: true, moving: true }));
  const quiet = ai.detectionOf(player(14, 0, { noise: 0.9 * 0.55, running: true, moving: true })); // Quiet Step x0.55
  check('Quiet Step noise heard much less through wall', loud > 0.2 && quiet < loud);
  const blind = new MonsterAI(def('shadow'), stubWorld(), { blind: true }); blind.pos = { x: 0, z: 0 };
  check('Quiet Step can drop below blind-monster hearing', blind.detectionOf(player(18, 0, { noise: 0.9, moving: true })) > 0
    && blind.detectionOf(player(18, 0, { noise: 0.9 * 0.55, moving: true })) === 0);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
