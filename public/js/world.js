// Procedural 3D world building. All geometry/textures are original and
// code-generated (no licensed models). GLB hook: drop licensed files into
// public/models/ (monster.glb / player.glb) and they replace procedural figures.
import * as THREE from 'three';
import { mulberry32, CCTV_MAPS } from './data.js';

function canvasTexture(base, speck, tiles = 6, grout = 'rgba(0,0,0,0.35)', size = 256) {
  const S = size, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  const speckN = Math.round(2600 * (S / 256) ** 2);
  for (let i = 0; i < speckN; i++) {
    g.fillStyle = `rgba(${speck},${Math.random() * 0.16})`;
    g.fillRect(Math.random() * S, Math.random() * S, Math.max(1, S / 128), Math.max(1, S / 128));
  }
  if (S >= 512) { // HD detail: cracks, chips, grime blotches
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = Math.max(1, S / 512);
    for (let i = 0; i < 26; i++) {
      let x = Math.random() * S, y = Math.random() * S;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (Math.random() - .5) * S / 6; y += (Math.random() - .5) * S / 6; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 40; i++) {
      const r = 6 + Math.random() * S / 9, x = Math.random() * S, y = Math.random() * S;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(0,0,0,${0.05 + Math.random() * 0.12})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  }
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.1})`;
    const x = Math.random() * S; g.fillRect(x, Math.random() * S / 2, (3 + Math.random() * 10) * S / 256, (60 + Math.random() * 160) * S / 256);
  }
  g.strokeStyle = grout; g.lineWidth = Math.max(1, S / 128);
  const step = S / tiles;
  for (let i = 0; i <= tiles; i++) {
    g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, S); g.stroke();
    g.beginPath(); g.moveTo(0, i * step); g.lineTo(S, i * step); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = S >= 512 ? 8 : S >= 256 ? 4 : 1;
  return tex;
}
// Cheap additive glow sprite (fake bloom) — replaces per-item PointLights,
// which were the #1 phone lag source (~22 real lights in every map).
let _glowTex = null;
export function glowSprite(color, scale = 1.6, opacity = 0.55) {
  if (!_glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    _glowTex = new THREE.CanvasTexture(c);
  }
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: _glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  spr.scale.set(scale, scale, 1);
  return spr;
}
const hex = n => '#' + n.toString(16).padStart(6, '0');

export async function tryLoadGLB(url) {
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok) return null;
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(url);
    return gltf.scene;
  } catch { return null; }
}

export function buildSurvivor(color, look = {}, shadows = false) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.9 });
  const skin = new THREE.MeshStandardMaterial({ color: look.skin || 0xc9a186, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.62, 4, 10), mat); body.position.y = 1.05; grp.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), skin); head.position.y = 1.72; grp.add(head);
  const hairMat = new THREE.MeshStandardMaterial({ color: look.hairColor || 0x2a2018, roughness: .95 });
  const hair = look.hair || 'cap';
  if (hair === 'cap' || hair === 'hood') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.235, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hair === 'hood' ? mat : dark);
    cap.position.y = 1.76; grp.add(cap);
    if (hair === 'cap') { const brim = new THREE.Mesh(new THREE.BoxGeometry(.34,.04,.24), dark); brim.position.set(0,1.8,-0.26); grp.add(brim); }
  } else if (hair === 'long') {
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 10), hairMat); top.position.y = 1.78; grp.add(top);
    const back = new THREE.Mesh(new THREE.BoxGeometry(.36,.72,.12), hairMat); back.position.set(0,1.38,0.17); grp.add(back);
  } else if (hair === 'mohawk') {
    const moh = new THREE.Mesh(new THREE.BoxGeometry(.07,.34,.44), new THREE.MeshStandardMaterial({ color: 0xe23b4e, roughness: .8 }));
    moh.position.y = 2.02; grp.add(moh);
  } else if (hair === 'crown') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(.23,.23,.12,12,1,true), new THREE.MeshStandardMaterial({ color: 0xd8a41c, metalness:.85, roughness:.3, emissive:0x443300 }));
    band.position.y = 1.92; grp.add(band);
    for (let i=0;i<5;i++){ const spike=new THREE.Mesh(new THREE.ConeGeometry(.045,.2,6), band.material);
      const a=i/5*Math.PI*2; spike.position.set(Math.sin(a)*.2,2.06,Math.cos(a)*.2); grp.add(spike); }
  } else { // short
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.225, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairMat);
    top.position.y = 1.78; grp.add(top);
  }
  if (look.backpack && look.backpack !== 'none') {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(.46,.62,.26),
      new THREE.MeshStandardMaterial({ color: look.backpackColor || 0x7a6a4a, roughness:.9 }));
    pack.position.set(0,1.12,0.36); grp.add(pack);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(.4,.2,.05), dark); flap.position.set(0,1.32,0.5); grp.add(flap);
  }
  const mkLimb = (x, y, len, r, m) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 8), m); limb.position.y = -len / 2 - r; pivot.add(limb);
    grp.add(pivot); return pivot;
  };
  const armL = mkLimb(-0.42, 1.42, 0.52, 0.09, mat), armR = mkLimb(0.42, 1.42, 0.52, 0.09, mat);
  const legL = mkLimb(-0.16, 0.78, 0.55, 0.11, dark), legR = mkLimb(0.16, 0.78, 0.55, 0.11, dark);
  // flashlight in right hand + fake light cone
  const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.16, 8), dark);
  torch.rotation.x = Math.PI / 2; torch.position.set(0, -0.62, -0.08); armR.add(torch);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 7, 18, 1, true),
    new THREE.MeshBasicMaterial({ color: look.torchColor || 0xfff2c9, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
  cone.rotation.x = -Math.PI / 2; cone.position.set(0, -0.62, -3.6); cone.visible = false; armR.add(cone);
  grp.userData = { armL, armR, legL, legR, head, body, cone };
  if (shadows) grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return grp;
}

export function buildMonsterMesh(def, shadows = false, hd = 1) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.95, transparent: def.id === 'phantom', opacity: def.id === 'phantom' ? 0.82 : 1 });
  const s = def.scale;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34 * s, 0.95 * s, 4, 10), mat);
  body.position.y = (def.id === 'crawler' ? 0.55 : 1.15) * s;
  if (def.id === 'crawler') body.rotation.x = Math.PI / 2.4;
  grp.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24 * s, 14, 12), mat);
  head.position.set(0, (def.id === 'crawler' ? 0.75 : 2.0) * s, def.id === 'crawler' ? -0.55 * s : 0);
  head.scale.y = 1.25; grp.add(head);
  const eyeMat = new THREE.MeshBasicMaterial({ color: def.eye });
  for (const dx of [-0.09, 0.09]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035 * s, 8, 8), eyeMat);
    eye.position.set(dx * s, head.position.y + 0.03, head.position.z - 0.2 * s);
    grp.add(eye);
  }
  const mkArm = (x, len) => {
    const pivot = new THREE.Group(); pivot.position.set(x, (def.id === 'crawler' ? 0.7 : 1.62) * s, def.id === 'crawler' ? -0.4 * s : 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08 * s, len * s, 3, 8), mat);
    arm.position.y = -len * s / 2; pivot.add(arm);
    // claws
    for (let i = -1; i <= 1; i++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.02 * s, 0.22 * s, 6), new THREE.MeshStandardMaterial({ color: 0xd8d8d8 }));
      claw.position.set(i * 0.05 * s, -len * s - 0.12 * s, 0); claw.rotation.x = Math.PI; pivot.add(claw);
    }
    grp.add(pivot); return pivot;
  };
  const armL = mkArm(-0.48 * s, def.id === 'crawler' ? 0.7 : 1.05);
  const armR = mkArm(0.48 * s, def.id === 'crawler' ? 0.7 : 1.05);
  const legL = mkArm(-0.2 * s, 0.7); legL.position.y = (def.id === 'crawler' ? 0.6 : 0.85) * s; legL.position.z = def.id === 'crawler' ? 0.45 * s : 0;
  const legR = mkArm(0.2 * s, 0.7); legR.position.y = legL.position.y; legR.position.z = legL.position.z;
  // Eye glow = additive sprite (fake bloom), NOT a real point light.
  const glow = glowSprite(def.eye, hd >= 2 ? 1.5 : 1.0, 0.5);
  glow.position.set(0, head.position.y + 0.03, head.position.z - 0.22 * s); grp.add(glow);
  if (hd >= 2) { // rim light sprite behind body for HD silhouette pop
    const rim = glowSprite(def.eye, 3.4, 0.16); rim.position.set(0, 1.4 * s, 0.5); grp.add(rim);
  }
  grp.userData = { armL, armR, legL, legR, head, body, mat, glow };
  if (shadows) grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return grp;
}

export function animateFigure(grp, t, speedFactor, crouch = false, downed = false, emote = -1, emoteT = 0) {
  const u = grp.userData; if (!u.armL) return;
  const swing = Math.sin(t * (4 + speedFactor * 5)) * 0.55 * Math.min(1, speedFactor);
  const breathe = speedFactor < 0.05 ? Math.sin(t * 1.6) * 0.05 : 0;
  u.armL.rotation.x = swing + breathe; u.armR.rotation.x = -swing - breathe;
  u.armL.rotation.z = 0.08; u.armR.rotation.z = -0.08;
  u.legL.rotation.x = -swing * 0.9; u.legR.rotation.x = swing * 0.9;
  if (u.head) { u.head.rotation.z = Math.sin(t * 0.7) * 0.06; u.head.rotation.x = crouch ? 0.25 : 0; }
  if (u.body) u.body.position.y = 1.05 + breathe * 0.4;
  grp.rotation.z = 0;
  if (emote >= 0 && emoteT < 2.2 && !downed) {
    const k = emoteT;
    if (emote === 0) { u.armR.rotation.z = -2.6; u.armR.rotation.x = Math.sin(k * 10) * 0.5; } // wave
    else if (emote === 1) { u.armR.rotation.x = -1.5; } // point
    else if (emote === 2) { u.armL.rotation.x = -1.2 + Math.sin(k * 12) * .3; u.armR.rotation.x = -1.2 - Math.sin(k * 12) * .3; } // clap
    else if (emote === 3) { grp.rotation.z = Math.sin(k * 6) * 0.18; u.armL.rotation.z = 2.4; u.armR.rotation.z = -2.4; u.legL.rotation.x = Math.sin(k*6)*.6; u.legR.rotation.x = -Math.sin(k*6)*.6; } // dance
    else if (emote === 4) { grp.rotation.z = Math.sin(k * 22) * 0.05; u.armL.rotation.x = -0.7; u.armR.rotation.x = -0.7; } // scared
    else if (emote === 5) { u.armR.rotation.x = -1.1; u.armR.rotation.z = -0.4; } // thumbs up
  }
  grp.scale.y = downed ? 0.32 : crouch ? 0.68 : 1;
  if (downed) grp.rotation.x = 0.5; else grp.rotation.x = 0;
}

export function buildWorld(scene, map, seed, quality) {
  quality = { particles: 340, lod: 36, lights: 3, hd: 1, tex: 256, fogPlanes: 3, shadows: false, ...quality };
  const HD = quality.hd, TEX = quality.tex;
  const rng = mulberry32(map.seed * 100000 + (seed % 100000));
  const [W, D] = map.size;
  const outdoor = ['rain','snow','storm'].includes(map.weather);
  const group = new THREE.Group(); scene.add(group);
  const colliders = [];      // {minX,maxX,minZ,maxZ, door?}
  const wallColliders = [];  // for line-of-sight
  const doors = [], interactables = [], hideSpots = [], vents = [], flickerLights = [], cullables = [];

  scene.background = new THREE.Color(map.fog);
  scene.fog = new THREE.FogExp2(map.fog, map.fogDensity);
  scene.add(new THREE.HemisphereLight(map.ambient, 0x0a0a0c, 0.85));
  const moon = new THREE.DirectionalLight(map.light, outdoor ? 0.55 : 0.18);
  moon.position.set(30, 50, -20); scene.add(moon);

  const floorTex = canvasTexture(hex(map.floor), '255,255,255', 4, 'rgba(0,0,0,0.35)', TEX);
  floorTex.repeat.set(W / 4, D / 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ map: floorTex, bumpMap: HD >= 1 ? floorTex : null, bumpScale: 0.6,
      roughness: HD >= 2 ? 0.38 : outdoor ? 0.55 : 0.9, metalness: HD >= 2 ? 0.28 : outdoor ? 0.15 : 0 })); // HD wet sheen
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; group.add(floor);

  if (!outdoor) {
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = 4.2; group.add(ceil);
  } else {
    // stars
    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < (HD >= 2 ? 650 : 260); i++) pts.push((rng() - 0.5) * 300, 40 + rng() * 60, (rng() - 0.5) * 300);
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.5, fog: false })));
    if (HD >= 1) { // HD moon disc + halo
      const moonSpr = glowSprite(0xeaf2ff, HD >= 2 ? 26 : 16, 0.95);
      moonSpr.position.set(70, 62, -110); group.add(moonSpr);
      const halo = glowSprite(0x8fb4ff, HD >= 2 ? 64 : 40, 0.28);
      halo.position.copy(moonSpr.position); group.add(halo);
    }
  }

  const wallTex = canvasTexture(hex(map.wall), '0,0,0', 3, 'rgba(0,0,0,0.35)', TEX);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: HD >= 1 ? wallTex : null, bumpScale: 0.8, roughness: 0.95 });
  const trimMat = new THREE.MeshStandardMaterial({ color: map.accent, roughness: 0.8 });

  const _geoCache = new Map(), _matCache = new Map();
  const boxGeo = (w, h, d) => { const k = w.toFixed(2)+','+h.toFixed(2)+','+d.toFixed(2);
    if (!_geoCache.has(k)) _geoCache.set(k, new THREE.BoxGeometry(w, h, d)); return _geoCache.get(k); };
  function addWall(x, z, w, d, h = 4.2) {
    const m = new THREE.Mesh(boxGeo(w, h, d), wallMat);
    m.position.set(x, h / 2, z); m.castShadow = quality.shadows; m.receiveShadow = quality.shadows; group.add(m);
    const col = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
    colliders.push(col); wallColliders.push(col);
    return m;
  }
  function addBox(x, z, w, d, h, color, opts = {}) {
    const mk = [color, opts.rough ?? 0.9, opts.metal ?? 0, opts.emissive ?? 0, opts.emissiveIntensity ?? 1].join('|');
    if (!_matCache.has(mk)) _matCache.set(mk, new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.9, metalness: opts.metal ?? 0, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1 }));
    const m = new THREE.Mesh(boxGeo(w, h, d), _matCache.get(mk));
    m.position.set(x, opts.y ?? h / 2, z);
    if (opts.ry) m.rotation.y = opts.ry;
    m.castShadow = quality.shadows; m.receiveShadow = quality.shadows; group.add(m);
    if (Math.max(w, d) < 6) cullables.push(m); // distance-culled in update()
    if (!opts.noCollide) {
      const hw = opts.ry ? Math.max(w, d) / 2 : w / 2, hd = opts.ry ? Math.max(w, d) / 2 : d / 2;
      colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
    }
    return m;
  }

  // Perimeter
  const T = 1;
  addWall(0, -D / 2, W + T, T); addWall(0, D / 2, W + T, T);
  addWall(-W / 2, 0, T, D + T); addWall(W / 2, 0, T, D + T);

  // Interior walls with door gaps (deterministic per seed)
  const doorSpots = [];
  function wallWithGaps(vertical, fixed, from, to, gaps) {
    // gaps: array of centres along the axis, each 2.4 wide
    const sorted = [...gaps].sort((a, b) => a - b);
    let cur = from;
    for (const g of sorted) {
      const segEnd = g - 1.2;
      if (segEnd > cur) {
        const len = segEnd - cur, mid = (cur + segEnd) / 2;
        if (vertical) addWall(fixed, mid, 0.6, len); else addWall(mid, fixed, len, 0.6);
      }
      doorSpots.push(vertical ? { x: fixed, z: g, vertical: true } : { x: g, z: fixed, vertical: false });
      cur = g + 1.2;
    }
    if (to > cur) {
      const len = to - cur, mid = (cur + to) / 2;
      if (vertical) addWall(fixed, mid, 0.6, len); else addWall(mid, fixed, len, 0.6);
    }
  }
  const j = () => (rng() - 0.5) * 6;
  wallWithGaps(true, -W / 6, -D / 2, D / 2, [-D / 4 + j(), D / 4 + j()]);
  wallWithGaps(true, W / 6, -D / 2, D / 2, [-D / 4 + j(), D / 4 + j()]);
  wallWithGaps(false, 0, -W / 2, W / 2, [-W / 4 + j(), W / 4 + j()]);

  // Doors in ~half the gaps (others stay open archways)
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.85 });
  doorSpots.forEach((spot, i) => {
    if (i % 2 === 1 && rng() < 0.7) return; // open archway
    const pivot = new THREE.Group();
    if (spot.vertical) pivot.position.set(spot.x, 0, spot.z - 1.2); else pivot.position.set(spot.x - 1.2, 0, spot.z);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(spot.vertical ? 0.12 : 2.4, 3.1, spot.vertical ? 2.4 : 0.12), doorMat);
    panel.position.set(spot.vertical ? 0 : 1.2, 1.55, spot.vertical ? 1.2 : 0);
    panel.castShadow = quality.shadows; pivot.add(panel);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), new THREE.MeshStandardMaterial({ color: 0xc9a84c, metalness: 0.8, roughness: 0.3 }));
    knob.position.set(spot.vertical ? 0.12 : 2.1, 1.1, spot.vertical ? 2.1 : 0.12); pivot.add(knob);
    group.add(pivot);
    const col = spot.vertical
      ? { minX: spot.x - 0.35, maxX: spot.x + 0.35, minZ: spot.z - 1.2, maxZ: spot.z + 1.2 }
      : { minX: spot.x - 1.2, maxX: spot.x + 1.2, minZ: spot.z - 0.35, maxZ: spot.z + 0.35 };
    const door = { id: 'door' + i, x: spot.x, z: spot.z, open: 0, target: 0, pivot, col, locked: false, vertical: spot.vertical, barricadeHp: 0, barricadeMesh: null };
    col.door = door; colliders.push(col); wallColliders.push(col);
    doors.push(door);
    interactables.push({ id: door.id, type: 'door', x: spot.x, z: spot.z, radius: 2.8, label: 'Open / Close Door', door });
  });

  const spawn = { x: -W / 2 + 4, z: D / 2 - 4 };
  const escapePos = { x: W / 2 - 1.6, z: -D / 2 + 5 };
  const puzzlePos = { x: W / 2 - 5, z: D / 2 - 5 };

  // Props scattered (avoid spawn / escape / puzzle corners)
  const propColors = { bed: 0x9aa4ae, desk: 0x7a5c3e, crate: 0x6b5a40, tree: 0x2e4a2a, house: 0x8a7a66, train: 0x4a5a6a, ride: 0x7d4a6a, tank: 0x3a6a72, cell: 0x555c63 };
  const clearOf = (x, z, r) => Math.hypot(x - spawn.x, z - spawn.z) > r && Math.hypot(x - escapePos.x, z - escapePos.z) > r && Math.hypot(x - puzzlePos.x, z - puzzlePos.z) > r;
  const propCount = 46;
  for (let i = 0; i < propCount; i++) {
    const x = (rng() - 0.5) * (W - 6), z = (rng() - 0.5) * (D - 6);
    if (!clearOf(x, z, 6)) continue;
    if (Math.abs(x + W / 6) < 2 || Math.abs(x - W / 6) < 2 || Math.abs(z) < 2) continue; // keep corridors
    const ry = rng() < 0.5 ? 0 : Math.PI / 2;
    if (map.prop === 'tree') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.6, 7), new THREE.MeshStandardMaterial({ color: 0x3d2c1e, roughness: 1 }));
      trunk.position.set(x, 1.3, z); trunk.castShadow = quality.shadows; group.add(trunk); cullables.push(trunk);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(1.5 + rng(), 3.6, 8), new THREE.MeshStandardMaterial({ color: propColors.tree, roughness: 1 }));
      crown.position.set(x, 4.2, z); crown.castShadow = quality.shadows; group.add(crown); cullables.push(crown);
      colliders.push({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4 });
    } else if (map.prop === 'house') {
      addBox(x, z, 4.4, 3.6, 3.2, propColors.house, { ry });
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.6, 4), new THREE.MeshStandardMaterial({ color: 0x4a3428, roughness: 1 }));
      roof.position.set(x, 4, z); roof.rotation.y = Math.PI / 4 + ry; group.add(roof);
      const win = addBox(x + (ry ? 1.85 : 0), z + (ry ? 0 : 1.85), ry ? 0.1 : 1, ry ? 1 : 0.1, 1, 0x1a1410, { y: 1.7, noCollide: true, emissive: 0xff9a3c, emissiveIntensity: rng() < 0.3 ? 0.7 : 0.05 });
    } else if (map.prop === 'bed') {
      addBox(x, z, 1.1, 2.3, 0.55, 0x5a6472, { ry });
      addBox(x, z, 1.0, 2.2, 0.18, 0xd8dde2, { ry, y: 0.64, noCollide: true });
      if (hideSpots.filter(h => h.type === 'bed').length < 4) hideSpots.push({ id: 'bed' + i, type: 'bed', x, z });
    } else if (map.prop === 'desk') {
      addBox(x, z, 1.7, 0.85, 0.78, propColors.desk, { ry });
      addBox(x, z, 0.5, 0.5, 0.5, 0x3a4a5a, { ry, y: 1.05, noCollide: true });
    } else if (map.prop === 'train') {
      addBox(x, z, 5.2, 2.0, 2.6, propColors.train, { ry, metal: .55, rough: .4 });
      addBox(x, z, 5.3, 2.1, 0.5, 0xe8c93a, { ry, y: 2.35, noCollide: true, emissive: 0x443a00 });
      for (let wI = -2; wI <= 2; wI++) addBox(x + (ry ? 1.02 : wI * 1.05), z + (ry ? wI * 1.05 : 1.02), ry ? .06 : .8, ry ? .8 : .06, .8, 0x10161c, { y: 1.7, noCollide: true, emissive: 0x9fd8ff, emissiveIntensity: rng() < .25 ? .5 : .04 });
    } else if (map.prop === 'ride') {
      addBox(x, z, 1.6, 1.6, 2.8, propColors.ride, { ry });
      const arm = addBox(x, z, 3.4, 0.22, 0.22, 0xe8b93a, { y: 3.1, noCollide: true, emissive: 0x554400 });
      arm.rotation.z = rng() * 0.7 - 0.35;
      addBox(x - 1.6, z, .7, .7, .9, 0xe23b4e, { y: 2.4, noCollide: true, emissive: 0x550000 });
      addBox(x + 1.6, z, .7, .7, .9, 0x3b82e2, { y: 3.6, noCollide: true, emissive: 0x001a55 });
    } else if (map.prop === 'tank') {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.7, 14),
        new THREE.MeshStandardMaterial({ color: 0x9fd8e8, transparent: true, opacity: .38, roughness: .15, metalness: .1 }));
      tank.position.set(x, 1.45, z); group.add(tank);
      addBox(x, z, 1.7, 1.7, 0.25, propColors.tank, { y: .12, metal: .6, rough: .35 });
      const blob = new THREE.Mesh(new THREE.CapsuleGeometry(.3,.8,4,8), new THREE.MeshStandardMaterial({ color: 0x1c2a30, roughness: .9 }));
      blob.position.set(x, 1.3, z); group.add(blob);
      colliders.push({ minX: x - .95, maxX: x + .95, minZ: z - .95, maxZ: z + .95 });
    } else if (map.prop === 'cell') {
      addBox(x, z, 2.6, 0.25, 3.0, propColors.cell, { ry, metal: .6, rough: .45 });
      for (let bI = -3; bI <= 3; bI++) addBox(x + (ry ? 0.3 : bI * .36), z + (ry ? bI * .36 : 0.3), .07, .07, 2.9, 0x2c3138, { y: 1.45, noCollide: true, metal: .8, rough: .3 });
      if (hideSpots.filter(h => h.type === 'bed').length < 4) { addBox(x, z + 1.2, 1.0, 2.0, .5, 0x5a6472, {}); hideSpots.push({ id: 'cellbed' + i, type: 'bed', x, z: z + 1.2 }); }
    } else {
      const s = 0.9 + rng() * 0.8;
      addBox(x, z, s, s, s, propColors.crate, { ry: rng() * 0.6 });
      if (rng() < 0.4) addBox(x, z, s * 0.7, s * 0.7, s * 0.7, 0x7d6a4c, { y: s + s * 0.35, ry: rng() });
    }
  }
  // Pushable furniture (environmental interaction): shove to block a doorway.
  const pushables = [];
  for (let i = 0; i < 4; i++) {
    const x = (rng() - 0.5) * (W - 14), z = (rng() - 0.5) * (D - 14);
    if (!clearOf(x, z, 6) || Math.abs(z) < 3) continue;
    const mesh = addBox(x, z, 1.1, 1.1, 1.1, 0x77603f, { ry: 0 });
    const col = colliders[colliders.length - 1];
    const item = { id: 'push' + i, type: 'push', x, z, radius: 2.6, label: 'Push Furniture', mesh, col };
    pushables.push(item); interactables.push(item);
  }
  // Lockers (hide) + cots (hide under) on every map
  for (let i = 0; i < 5; i++) {
    const alongTop = i % 2 === 0;
    const x = -W / 2 + 6 + i * (W - 12) / 4, z = alongTop ? -D / 2 + 1.1 : D / 2 - 1.1;
    if (!clearOf(x, z, 4)) continue;
    addBox(x, z, 1, 0.7, 2.2, 0x3f5a52, { metal: 0.4, rough: 0.5 });
    addBox(x, z + (alongTop ? 0.37 : -0.37), 0.8, 0.04, 1.9, 0x2c4038, { y: 1.1, noCollide: true, metal: 0.4 });
    hideSpots.push({ id: 'locker' + i, type: 'locker', x, z: z + (alongTop ? 0.9 : -0.9), hideX: x, hideZ: z });
  }
  for (let i = 0; i < 3; i++) {
    const x = -W / 2 + 8 + i * (W - 16) / 2, z = i % 2 ? -D / 2 + 2.2 : D / 2 - 2.2;
    if (!clearOf(x, z, 4) || hideSpots.some(h => Math.hypot(h.x - x, h.z - z) < 4)) continue;
    addBox(x, z, 1.1, 2.3, 0.55, 0x5a6472, {});
    addBox(x, z, 1.0, 2.2, 0.18, 0xc8ccd2, { y: 0.64, noCollide: true });
    hideSpots.push({ id: 'cot' + i, type: 'bed', x, z });
  }
  for (const h of hideSpots) {
    interactables.push({ id: h.id, type: 'hide', x: h.x, z: h.z, radius: 2.4, label: h.type === 'locker' ? 'Hide in Locker' : 'Hide Under Bed', hide: h });
  }
  // Vents (Crawler)
  for (let i = 0; i < 6; i++) {
    const x = (rng() - 0.5) * (W - 8), z = i % 2 ? -D / 2 + 0.8 : D / 2 - 0.8;
    addBox(x, z, 1.4, 0.25, 0.9, 0x2c3138, { y: 0.6, noCollide: true, metal: 0.6, rough: 0.4 });
    vents.push({ x, z: z + (i % 2 ? 1.6 : -1.6) });
  }

  // Flickering lights
  const lightPositions = [[-W / 4, -D / 4], [W / 4, -D / 4], [-W / 4, D / 4], [W / 4, D / 4], [0, 0]];
  lightPositions.forEach(([lx, lz], li) => {
    let pl = null;
    if (li < quality.lights) { // only N real lights; others are glow sprites
      pl = new THREE.PointLight(map.light, 14, 20, 1.7);
      pl.position.set(lx, 3.6, lz); group.add(pl);
    }
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: map.light }));
    bulb.position.set(lx, 3.6, lz); group.add(bulb);
    const halo = glowSprite(map.light, HD >= 2 ? 3.2 : 2.2, 0.4);
    halo.position.copy(bulb.position); group.add(halo);
    flickerLights.push({ light: pl, bulb, halo, base: 14, phase: rng() * 10, x: lx, z: lz });
  });

  // Escape door (east wall) + sign
  const escFrame = addBox(W / 2 - 0.55, escapePos.z, 0.35, 2.6, 3.4, 0x2c4a3a, { metal: 0.5, rough: 0.4 });
  const escDoorMesh = addBox(W / 2 - 0.8, escapePos.z, 0.18, 2.1, 3.0, 0x35684e, { metal: 0.6, rough: 0.35, emissive: 0xff3b30, emissiveIntensity: 0.25 });
  const escLight = new THREE.PointLight(0xff3b30, 10, 12, 1.6);
  escLight.position.set(W / 2 - 2, 3.4, escapePos.z); group.add(escLight);
  const escGlow = glowSprite(0xff3b30, 4.2, 0.5);
  escGlow.position.set(W / 2 - 1.4, 2.2, escapePos.z); group.add(escGlow);
  const sign = addBox(W / 2 - 0.75, escapePos.z, 0.08, 1.6, 0.4, 0x10281c, { y: 3.65, noCollide: true, emissive: 0x2eff8a, emissiveIntensity: 0.9 });
  interactables.push({ id: 'escape', type: 'escape', x: escapePos.x, z: escapePos.z, radius: 3, label: 'Escape Door' });

  // Puzzle terminal
  addBox(puzzlePos.x, puzzlePos.z, 1.3, 0.8, 1.15, 0x2c3540, { metal: 0.5, rough: 0.4 });
  const screen = addBox(puzzlePos.x, puzzlePos.z - 0.42, 1.0, 0.06, 0.65, 0x0a141c, { y: 1.35, noCollide: true, emissive: map.accent, emissiveIntensity: 0.8 });
  interactables.push({ id: 'puzzle', type: 'puzzle', x: puzzlePos.x, z: puzzlePos.z, radius: 2.8, label: map.puzzleName });

  // Item spawns: shuffled candidate points, spaced apart, away from spawn.
  const candidates = [];
  for (let x = -W / 2 + 4; x <= W / 2 - 4; x += 4) for (let z = -D / 2 + 4; z <= D / 2 - 4; z += 4) {
    if (Math.hypot(x - spawn.x, z - spawn.z) < 9) continue;
    if (colliders.some(c => x > c.minX - 1 && x < c.maxX + 1 && z > c.minZ - 1 && z < c.maxZ + 1)) continue;
    candidates.push({ x: x + (rng() - 0.5) * 2, z: z + (rng() - 0.5) * 2 });
  }
  for (let i = candidates.length - 1; i > 0; i--) { const k = Math.floor(rng() * (i + 1)); [candidates[i], candidates[k]] = [candidates[k], candidates[i]]; }
  const chosen = [];
  const pick = () => {
    for (const c of candidates) if (chosen.every(o => Math.hypot(o.x - c.x, o.z - c.z) > 7)) { chosen.push(c); return c; }
    const c = candidates[chosen.length % candidates.length] || { x: 0, z: 0 }; chosen.push(c); return c;
  };

  const itemMeshes = new Map();
  function addItem(id, type, label, build) {
    const pos = pick();
    const mesh = build(); mesh.position.set(pos.x, 0.9, pos.z); group.add(mesh);
    const glow = glowSprite(type === 'key' ? 0xffd34d : type === 'battery' ? 0x57ff8a : 0xff6a6a, HD >= 2 ? 2.0 : 1.5, 0.55);
    glow.position.set(pos.x, 1.0, pos.z); group.add(glow);
    const item = { id, type, x: pos.x, z: pos.z, radius: 2.4, label, mesh, glow, taken: false };
    interactables.push(item); itemMeshes.set(id, item);
    return item;
  }
  for (let i = 0; i < map.keys; i++) {
    addItem('key' + i, 'key', map.puzzle === 'sequence' ? 'Pick up Fuse' : 'Pick up Key', () => {
      const g = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({ color: 0xffd34d, metalness: 0.85, roughness: 0.25, emissive: 0x664d00 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 18), gold); g.add(ring);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), gold); shaft.position.y = -0.32; g.add(shaft);
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.07), gold); tooth.position.set(0.06, -0.48, 0); g.add(tooth);
      return g;
    });
  }
  for (let i = 0; i < 4; i++) {
    addItem('battery' + i, 'battery', 'Pick up Battery', () => {
      const g = new THREE.Group();
      const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 10), new THREE.MeshStandardMaterial({ color: 0x2e8a4a, roughness: 0.4, emissive: 0x0a3318 }));
      g.add(cell);
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8), new THREE.MeshStandardMaterial({ color: 0xc9c9c9, metalness: 0.8 }));
      capTop.position.y = 0.2; g.add(capTop);
      return g;
    });
  }
  for (let i = 0; i < 3; i++) {
    addItem('medkit' + i, 'medkit', 'Pick up Medkit', () => {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.3, 0.34), new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.5 }));
      g.add(box);
      const crossMat = new THREE.MeshBasicMaterial({ color: 0xd92b2b });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.02), crossMat); c1.position.z = -0.18; g.add(c1);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.26, 0.02), crossMat); c2.position.z = -0.18; g.add(c2);
      return g;
    });
  }
  for (let i = 0; i < 3; i++) {
    addItem('bandage' + i, 'bandage', 'Pick up Bandage', () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.28), new THREE.MeshStandardMaterial({ color: 0xf0d9b5, roughness: .6 })));
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.1), new THREE.MeshBasicMaterial({ color: 0xe23b4e }));
      g.add(stripe); return g;
    });
  }
  for (let i = 0; i < 4; i++) {
    addItem('bottle' + i, 'bottle', 'Pick up Noise Bottle', () => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.42, 9), new THREE.MeshStandardMaterial({ color: 0x3a7a5a, roughness: .25, metalness: .1, transparent: true, opacity: .85 }));
      g.add(b); return g;
    });
  }
  for (let i = 0; i < 4; i++) {
    addItem('plank' + i, 'plank', 'Pick up Plank (barricade)', () => {
      const g = new THREE.Group();
      const pl = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 0.26), new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: .95 }));
      pl.rotation.z = 0.5; g.add(pl); return g;
    });
  }
  for (let i = 0; i < 3; i++) {
    addItem('cure' + i, 'cure', 'Pick up Cure', () => {
      const g = new THREE.Group();
      const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.36, 9),
        new THREE.MeshStandardMaterial({ color: 0x57e8d8, emissive: 0x0a4440, roughness: .25 }));
      g.add(vial); return g;
    });
  }
  // Note with keypad code (code maps) near spawn area but not at spawn
  let code = null;
  if (map.puzzle === 'code') {
    code = String(1000 + Math.floor(rng() * 9000));
    const notePos = { x: spawn.x + 5, z: spawn.z - 2 };
    addBox(notePos.x, notePos.z, 0.9, 0.9, 0.8, 0x5a4a38, {});
    const paper = addBox(notePos.x, notePos.z, 0.5, 0.36, 0.03, 0xf2ecd8, { y: 0.86, noCollide: true, emissive: 0x55503c, emissiveIntensity: 0.5 });
    interactables.push({ id: 'note', type: 'note', x: notePos.x, z: notePos.z, radius: 2.6, label: 'Read Note' });
  }
  const sequence = Array.from({ length: 4 }, () => Math.floor(rng() * 4));
  const wireOrder = [0, 1, 2, 3].sort(() => rng() - 0.5);

  // Particles: rain (outdoor) or dust (indoor)
  const pCount = quality.particles;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (rng() - 0.5) * W; pPos[i * 3 + 1] = rng() * 12; pPos[i * 3 + 2] = (rng() - 0.5) * D;
  }
  pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
  const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({
    color: map.weather === 'snow' ? 0xffffff : outdoor ? 0xaac8e8 : 0xcfc4a8, size: map.weather === 'snow' ? 0.12 : outdoor ? 0.09 : 0.045, transparent: true, opacity: outdoor ? 0.65 : 0.5,
  }));
  group.add(particles);

  // Animated water (subway/underwater/forest/town/park puddles & flood)
  const waterMeshes = [];
  if (['subway','underwater','forest','town','park'].includes(map.id)) {
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x1c3d4a, transparent: true, opacity: .72, roughness: .12, metalness: .55 });
    const n = map.id === 'underwater' || map.id === 'subway' ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(2.4 + rng() * 3.4, 22), waterMat);
      w.rotation.x = -Math.PI / 2; w.position.set((rng()-.5)*(W-14), 0.03, (rng()-.5)*(D-14));
      group.add(w); waterMeshes.push(w);
    }
  }
  // Layered volumetric-style fog planes
  const fogPlanes = [];
  for (let i = 0; i < quality.fogPlanes; i++) {
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(W * .8, 2.6),
      new THREE.MeshBasicMaterial({ color: map.fog, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }));
    fp.position.set((rng()-.5)*W*.4, 1.1 + rng(), (rng()-.5)*D*.8);
    fp.rotation.y = rng() * Math.PI;
    group.add(fp); fogPlanes.push(fp);
  }
  // Moving environmental objects: swinging signs/lamps, rotating fan
  const movers = [];
  for (let i = 0; i < 5; i++) {
    const pivot = new THREE.Group();
    pivot.position.set((rng()-.5)*(W-12), 3.9, (rng()-.5)*(D-12));
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.5,.5,.08),
      new THREE.MeshStandardMaterial({ color: map.accent, roughness:.6, emissive: map.accent, emissiveIntensity:.22 }));
    sign.position.y = -0.85; pivot.add(sign);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,.7,6), new THREE.MeshStandardMaterial({ color:0x333333 }));
    rod.position.y = -0.35; pivot.add(rod);
    group.add(pivot); movers.push({ obj: pivot, kind: 'swing', phase: rng()*10 });
  }
  {
    const fan = new THREE.Group(); fan.position.set(0, 3.7, 0);
    for (let i=0;i<3;i++){ const blade=new THREE.Mesh(new THREE.BoxGeometry(2.6,.05,.42), new THREE.MeshStandardMaterial({color:0x4a5058,roughness:.6,metalness:.4}));
      blade.rotation.y = i*Math.PI*2/3; const holder=new THREE.Group(); holder.rotation.y=blade.rotation.y; blade.position.x=1.1; blade.rotation.y=0; holder.add(blade); fan.add(holder); }
    group.add(fan); movers.push({ obj: fan, kind: 'spin', phase: 0 });
  }
  // Interactive cabinets/drawers with loot
  const cabinets = [];
  for (let i = 0; i < 6; i++) {
    const x = (rng()-.5)*(W-10), z = i%2 ? -D/2+1.2 : D/2-1.2;
    if (!clearOf(x,z,4)) continue;
    const mesh = addBox(x, z, 1.15, .65, 1.5, 0x5a4a38, {});
    const drawer = addBox(x, z + (i%2? .36 : -.36), .9, .06, .42, 0x77603f, { y:.95, noCollide:true });
    const cab = { id:'cabinet'+i, type:'cabinet', x, z, radius:2.6, label:'Search Cabinet', mesh, drawer, opened:false };
    cabinets.push(cab); interactables.push(cab);
  }


  // ===== v2.7: UV hidden codes + bonus loot locker (every map) =====
  // Codes are seeded by the match rng, so co-op clients see identical codes.
  // Decals are invisible until a UV beam hits them (opacity driven in update).
  const lockerCode = String(1000 + Math.floor(rng() * 9000));
  const uvCodeTexture = (text, label) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 128);
    g.textAlign = 'center'; g.shadowColor = '#b26bff'; g.shadowBlur = 18;
    g.fillStyle = '#d9b3ff'; g.font = '900 62px monospace';
    g.fillText(text, 128, 66);
    g.font = '700 24px monospace'; g.fillStyle = '#b98aff';
    g.fillText(label, 128, 106);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
  };
  const uvDefs = [
    { kind: 'locker', code: lockerCode, label: '· LOCKER ·', x: -W / 4, z: -D / 2 + 0.58, ry: 0 },
    { kind: code ? 'keypad' : 'lore', code: code || String(1000 + Math.floor(rng() * 9000)), label: code ? '· KEYPAD ·' : '· IT WATCHES ·', x: W / 4, z: D / 2 - 0.58, ry: Math.PI },
    { kind: 'lore', code: String(1000 + Math.floor(rng() * 9000)), label: '· NO ESCAPE ·', x: -W / 2 + 0.58, z: D / 6, ry: Math.PI / 2 },
    { kind: 'lore', code: String(1000 + Math.floor(rng() * 9000)), label: '· STAY QUIET ·', x: W / 2 - 0.58, z: -D / 6, ry: -Math.PI / 2 },
  ];
  const uvCodes = uvDefs.map((d, i) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.35),
      new THREE.MeshBasicMaterial({ map: uvCodeTexture(d.code, d.label), transparent: true, opacity: 0, depthWrite: false }));
    mesh.position.set(d.x, 1.95, d.z); mesh.rotation.y = d.ry; group.add(mesh);
    return { id: 'uv' + i, ...d, mesh, targetOpacity: 0, seen: false };
  });
  // Bonus loot locker (west wall): opens only after its UV code is read.
  const uvLockerPos = { x: -W / 2 + 1.15, z: -D / 2 + 6 };
  addBox(uvLockerPos.x, uvLockerPos.z, 0.9, 1.5, 2.2, 0x3a2c50, { metal: 0.45, rough: 0.45 });
  const uvLockerDoor = addBox(uvLockerPos.x + 0.48, uvLockerPos.z, 0.08, 1.3, 1.95, 0x241838,
    { y: 1.1, noCollide: true, emissive: 0x7a3ae2, emissiveIntensity: 0.35, metal: 0.4 });
  const uvLockerGlow = glowSprite(0x9a5aff, 1.7, 0.4);
  uvLockerGlow.position.set(uvLockerPos.x + 0.8, 1.5, uvLockerPos.z); group.add(uvLockerGlow);
  const uvLocker = { id: 'uvlocker', type: 'uvlocker', x: uvLockerPos.x + 0.6, z: uvLockerPos.z, radius: 2.8,
    label: 'UV Loot Locker (needs UV code)', opened: false, door: uvLockerDoor, glow: uvLockerGlow };
  interactables.push(uvLocker);

  // ===== v2.7: CCTV security room (Hospital / Lab / Prison only) =====
  let cctv = null;
  const cctvScreens = [];
  if (CCTV_MAPS.includes(map.id)) {
    const sec = { x: -W / 2 + 11, z: D / 2 - 1.7 };
    addBox(sec.x, sec.z, 3.8, 1.0, 0.95, 0x2c3540, { metal: 0.4, rough: 0.5 }); // desk
    addBox(sec.x, sec.z - 1.5, 0.7, 0.7, 0.55, 0x22262e, {}); // chair block
    for (let i = -1; i <= 1; i++) {
      const scr = new THREE.Mesh(boxGeo(1.15, 0.75, 0.07),
        new THREE.MeshStandardMaterial({ color: 0x06140e, emissive: 0x2eff8a, emissiveIntensity: 0.55, roughness: 0.35 }));
      scr.position.set(sec.x + i * 1.3, 1.55, sec.z + 0.32); scr.rotation.y = Math.PI; group.add(scr);
      cctvScreens.push(scr.material);
      const stand = addBox(sec.x + i * 1.3, sec.z + 0.32, 0.12, 0.12, 0.55, 0x1c2129, { y: 1.05, noCollide: true });
    }
    const signM = new THREE.Mesh(boxGeo(2.6, 0.45, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0a141c, emissive: 0x2eff8a, emissiveIntensity: 0.8 }));
    signM.position.set(sec.x, 3.15, D / 2 - 0.62); signM.rotation.y = Math.PI; group.add(signM);
    const cams = [
      { name: 'CAM 1 · NW WING', x: -W / 2 + 2.5, y: 3.5, z: -D / 2 + 2.5, tx: -W / 6, tz: -D / 6 },
      { name: 'CAM 2 · ESCAPE DOOR', x: W / 2 - 6, y: 3.5, z: escapePos.z - 5, tx: escapePos.x, tz: escapePos.z },
      { name: 'CAM 3 · TERMINAL', x: puzzlePos.x - 6, y: 3.5, z: puzzlePos.z - 6, tx: puzzlePos.x, tz: puzzlePos.z },
      { name: 'CAM 4 · ENTRANCE', x: spawn.x + 6, y: 3.5, z: spawn.z - 6, tx: spawn.x, tz: spawn.z },
      { name: 'CAM 5 · CENTER HALL', x: 0, y: 3.7, z: -D / 4, tx: 0, tz: D / 6 },
      { name: 'CAM 6 · SECURITY', x: sec.x + 4.5, y: 3.5, z: sec.z - 5, tx: sec.x, tz: sec.z },
    ];
    for (const cam of cams) {
      const body = addBox(cam.x, cam.z, 0.34, 0.5, 0.3, 0x1c2129, { y: cam.y, noCollide: true, metal: 0.5 });
      body.lookAt(cam.tx, 1.2, cam.tz);
      const eye = glowSprite(0xff3b30, 0.55, 0.85);
      eye.position.set(cam.x, cam.y - 0.05, cam.z); group.add(eye);
      cam.eye = eye;
    }
    cctv = { x: sec.x, z: sec.z - 1.2, cameras: cams };
    interactables.push({ id: 'cctv', type: 'cctv', x: sec.x, z: sec.z - 1.2, radius: 3.1, label: 'Use CCTV Security Monitors' });
  }

  const world = {
    group, colliders, wallColliders, doors, interactables, hideSpots, vents, itemMeshes,
    waterMeshes, fogPlanes, movers, cabinets, weather: map.weather === 'rain' ? 'rain' : map.weather === 'snow' ? 'snow' : 'clear', power: true,
    setWeather(kind) {
      this.weather = kind;
      const dens = { clear: map.fogDensity, rain: map.fogDensity*1.25, storm: map.fogDensity*1.5, fog: map.fogDensity*2.6, snow: map.fogDensity*1.7 };
      scene.fog.density = dens[kind] ?? map.fogDensity;
      const cols = { rain:0xaac8e8, storm:0x9ab8d8, snow:0xffffff, fog:0xcfd4dc, clear:0xcfc4a8 };
      particles.material.color.setHex(cols[kind] ?? 0xcfc4a8);
      particles.material.opacity = kind === 'clear' ? .35 : .7;
      for (const fp of fogPlanes) fp.material.opacity = kind === 'fog' ? .34 : kind === 'clear' ? .07 : .18;
    },
    setPower(on) {
      this.power = on;
      for (const fl of flickerLights) fl.base = on ? 14 : 1.6;
      for (const fl of flickerLights) fl.bulb.material.color.setHex(on ? map.light : 0xff3b30);
    },
    spawn, escapePos, puzzlePos, code, sequence, wireOrder, bounds: { W, D }, map,
    uvCodes, lockerCode, uvLocker, cctv, uvState: { on: false, x: 0, z: 0, yaw: 0 }, _uvTimer: 0,
    setUvLockerOpened(v) {
      uvLocker.opened = !!v;
      uvLocker.label = v ? 'UV Loot Locker (empty)' : 'UV Loot Locker (needs UV code)';
      uvLockerDoor.material.emissive.set(v ? 0x1d7a44 : 0x7a3ae2);
      uvLockerDoor.position.z = uvLockerPos.z + (v ? 0.95 : 0); // door slid open
      uvLockerGlow.material.color.set(v ? 0x2eff8a : 0x9a5aff);
    },
    escapeUnlocked: false,
    setEscapeUnlocked(v) {
      this.escapeUnlocked = v;
      escLight.color.set(v ? 0x2eff8a : 0xff3b30);
      escGlow.material.color.set(v ? 0x2eff8a : 0xff3b30);
      escDoorMesh.material.emissive.set(v ? 0x1d7a44 : 0xff3b30);
    },
    pushables,
    setBarricade(doorId, hp) {
      const door = doors.find(d => d.id === doorId); if (!door) return;
      door.barricadeHp = Math.max(0, hp);
      if (door.barricadeHp > 0) {
        door.target = 0;
        if (!door.barricadeMesh) {
          const g = new THREE.Group();
          for (let i = 0; i < 3; i++) {
            const plank = new THREE.Mesh(new THREE.BoxGeometry(door.vertical ? 0.14 : 2.5, 0.3, door.vertical ? 2.5 : 0.14),
              new THREE.MeshStandardMaterial({ color: 0x8a6844, roughness: .95 }));
            plank.position.set(door.x + (door.vertical ? 0.35 : 0), 0.7 + i * 0.75, door.z + (door.vertical ? 0 : 0.35));
            plank.rotation[door.vertical ? 'x' : 'z'] = (i - 1) * 0.16;
            g.add(plank);
          }
          door.barricadeMesh = g; group.add(g);
        }
        door.barricadeMesh.visible = true;
        const f = 0.35 + 0.65 * (door.barricadeHp / 100);
        door.barricadeMesh.scale.set(1, f, 1);
      } else if (door.barricadeMesh) door.barricadeMesh.visible = false;
    },
    pushFurniture(id, dx, dz) {
      const it = pushables.find(x => x.id === id); if (!it) return false;
      const nx = Math.max(-W / 2 + 1.5, Math.min(W / 2 - 1.5, it.x + dx));
      const nz = Math.max(-D / 2 + 1.5, Math.min(D / 2 - 1.5, it.z + dz));
      if (wallColliders.some(c => nx > c.minX - .6 && nx < c.maxX + .6 && nz > c.minZ - .6 && nz < c.maxZ + .6 && !c.door)) return false;
      it.x = nx; it.z = nz; it.mesh.position.x = nx; it.mesh.position.z = nz;
      it.col.minX = nx - .55; it.col.maxX = nx + .55; it.col.minZ = nz - .55; it.col.maxZ = nz + .55;
      return true;
    },
    resetItems() {
      for (const item of itemMeshes.values()) { item.taken = false; item.mesh.visible = true; item.glow.visible = true; }
    },
    takeItem(id) {
      const item = itemMeshes.get(id);
      if (item && !item.taken) { item.taken = true; item.mesh.visible = false; item.glow.visible = false; return true; }
      return false;
    },
    collide(pos, radius) {
      pos.x = Math.max(-W / 2 + radius + 0.4, Math.min(W / 2 - radius - 0.4, pos.x));
      pos.z = Math.max(-D / 2 + radius + 0.4, Math.min(D / 2 - radius - 0.4, pos.z));
      for (const c of colliders) {
        if (c.door && c.door.open > 0.55 && !(c.door.barricadeHp > 0)) continue;
        const nx = Math.max(c.minX, Math.min(c.maxX, pos.x));
        const nz = Math.max(c.minZ, Math.min(c.maxZ, pos.z));
        const dx = pos.x - nx, dz = pos.z - nz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            pos.x = nx + dx / d * radius; pos.z = nz + dz / d * radius;
          } else {
            // centre inside box: push out along smallest penetration
            const left = pos.x - c.minX, right = c.maxX - pos.x, top = pos.z - c.minZ, bottom = c.maxZ - pos.z;
            const m = Math.min(left, right, top, bottom);
            if (m === left) pos.x = c.minX - radius; else if (m === right) pos.x = c.maxX + radius;
            else if (m === top) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius;
          }
        }
      }
    },
    losBlocked(ax, az, bx, bz) {
      const dist = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(2, Math.ceil(dist / 0.5));
      for (let i = 1; i < steps; i++) {
        const t = i / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        for (const c of wallColliders) {
          if (c.door && c.door.open > 0.55 && !(c.door.barricadeHp > 0)) continue;
          if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
        }
      }
      return false;
    },
    _frame: 0, _cullTimer: 0,
    update(dt, t, camPos) {
      this._frame++;
      for (const door of doors) {
        if (door.barricadeHp > 0) door.target = 0;
        door.open += (door.target - door.open) * Math.min(1, dt * 5);
        door.pivot.rotation.y = door.open * 1.9;
      }
      for (const item of itemMeshes.values()) {
        if (item.taken) continue;
        item.mesh.rotation.y = t * 1.6;
        item.mesh.position.y = 0.9 + Math.sin(t * 2 + item.x) * 0.1;
      }
      for (const fl of flickerLights) {
        const n = Math.sin(t * 23 + fl.phase) * Math.sin(t * 7.3 + fl.phase * 2);
        const flick = n > 0.86 ? 0.15 : 1 - Math.max(0, n) * 0.18;
        if (fl.light) fl.light.intensity = fl.base * flick;
        if (fl.halo) fl.halo.material.opacity = 0.4 * flick * (world.power ? 1 : 0.35);
        fl.bulb.visible = flick > 0.2;
      }
      // distance culling for small props (0.5s cadence, all qualities)
      if (camPos) {
        this._cullTimer -= dt;
        if (this._cullTimer <= 0) {
          this._cullTimer = 0.5;
          const maxD = quality.lod + 18, maxD2 = maxD * maxD;
          for (const m of cullables) {
            const dx = m.position.x - camPos.x, dz = m.position.z - camPos.z;
            m.visible = dx * dx + dz * dz < maxD2;
          }
          for (const fp of fogPlanes) fp.visible = Math.hypot(fp.position.x - camPos.x, fp.position.z - camPos.z) < maxD;
        }
      }
      screen.material.emissiveIntensity = 0.6 + Math.sin(t * 3) * 0.3;
      // v2.7 UV decals: reveal only inside the UV beam (LOS check at 6Hz,
      // opacity lerp every frame — 4 decals, no allocation).
      this._uvTimer -= dt;
      if (this._uvTimer <= 0) {
        this._uvTimer = 0.16;
        const uv = this.uvState, fx = -Math.sin(uv.yaw), fz = -Math.cos(uv.yaw);
        for (const d of uvCodes) {
          let target = 0;
          if (uv.on) {
            const dx = d.x - uv.x, dz = d.z - uv.z, dist = Math.hypot(dx, dz);
            if (dist < 17 && dist > 0.1 && (fx * dx + fz * dz) / dist > 0.72 && !world.losBlocked(uv.x, uv.z, d.x, d.z))
              target = Math.max(0.25, 1 - dist / 20);
          }
          d.targetOpacity = target;
        }
      }
      for (const d of uvCodes) {
        const m = d.mesh.material;
        if (Math.abs(m.opacity - d.targetOpacity) > 0.01)
          m.opacity += (d.targetOpacity - m.opacity) * Math.min(1, dt * 7);
        d.mesh.visible = m.opacity > 0.02;
      }
      uvLockerGlow.material.opacity = uvLocker.opened ? 0.18 : 0.32 + Math.sin(t * 2.6) * 0.14;
      for (let i = 0; i < cctvScreens.length; i++)
        cctvScreens[i].emissiveIntensity = world.power ? 0.5 + Math.sin(t * 9 + i * 2.1) * 0.14 : 0.06;
      for (const mv of movers) {
        if (mv.kind === 'swing') mv.obj.rotation.z = Math.sin(t * 1.3 + mv.phase) * 0.22;
        else mv.obj.rotation.y += dt * (world.power ? 2.4 : 0.25);
      }
      waterMeshes.forEach((w, i) => { w.position.y = 0.03 + Math.sin(t * 1.4 + i * 2) * 0.015; w.rotation.z += dt * 0.01; });
      fogPlanes.forEach((fp, i) => { fp.position.x += Math.sin(t * .12 + i) * dt * .35; fp.rotation.y += dt * .015; });
      // particles: update every 2nd frame with doubled dt (half CPU + upload)
      if (this._frame % 2 === 0) {
        const arr = pGeo.attributes.position.array;
        const fall = world.weather === 'snow' ? 2.2 : (world.weather === 'rain' || world.weather === 'storm') ? 16 : outdoor ? 8 : 0.35;
        const pdt = dt * 2;
        for (let i = 0; i < pCount; i++) {
          arr[i * 3 + 1] -= fall * pdt * (0.7 + (i % 5) * 0.12);
          if (!outdoor) arr[i * 3] += Math.sin(t + i) * pdt * 0.15;
          if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = outdoor ? 12 : 4;
        }
        pGeo.attributes.position.needsUpdate = true;
      }
    },
    dispose(scene) {
      scene.remove(group);
      group.traverse(o => { o.geometry?.dispose?.(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.map?.dispose?.(); m.dispose?.(); }); });
    },
  };
  return world;
}
