// SHADOW ESCAPE core gameplay: FPS controller, objectives, interactions,
// host-authoritative monster/objectives, remote avatars, touch controls.
import * as THREE from 'three';
import { QUALITY, outfitById, INVENTORY_SLOTS, difficultyById, MONSTERS, modeById, survivorById, torchById, EMOTES, seasonalEvent, perkById } from './data.js';
import { buildWorld, buildSurvivor, buildMonsterMesh, animateFigure, tryLoadGLB, glowSprite } from './world.js';
import { MonsterAI } from './monster.js';
import { audio } from './audio.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Game {
  constructor(opts) {
    Object.assign(this, opts);
    // opts: container, map, monsterDef, seed, settings, outfit, isHost, myId,
    // players[], net (or null solo), callbacks {onHUD,onToast,onPuzzle,onNote,onEnd,onPause}
    this.destroyed = false;
    this.quality = QUALITY[this.settings.quality] || QUALITY.medium;
    this.monsterPlayer = this.players.find(p => p.role === 'monster') || null;
    this.isSpectator = this.players.find(p => p.id === this.myId)?.role === 'spectator';
    this.pings = []; this.followId = null; this.teamMissions = [];
    this.isMonster = this.monsterPlayer?.id === this.myId;
    this.modeId = this.modeId || 'classic';
    this.mode = modeById(this.modeId);
    this.objectives = {
      keysCollected: 0, keysNeeded: this.map.keys, puzzleSolved: false,
      mode: this.modeId, round: 1, score: 0, signalPhase: 0, defendTimer: 0, weather: null, power: true, openedCabinets: [], uvLockerOpened: false,
      npc: null, infected: [], votes: {}, traitorOut: false, sabotages: 0, hour: 0,
      escapeUnlocked: false, takenItems: [], doors: {}, barricades: {}, pushed: {}, timer: this.map.time,
      ended: false, endReason: '',
    };
    this.stats = { keys: 0, revives: 0, downs: 0, puzzle: false, escaped: false, survived: 0, barricades: 0, bottles: 0, bandages: 0, pings: 0, emotes: 0, tasks: 0, round: 1, score: 0, infected: false, traitor: false };
    this.remotes = new Map();
    this.keys = {};
    this.inputEnabled = true;
    this.suppressPause = false;
    this.touch = { joyX: 0, joyY: 0, run: false };
    this.syncTimer = 0; this.hudTimer = 0; this.audioTimer = 0; this.thunderTimer = 8;
    this.fpsFrames = 0; this.fpsTime = 0; this.fps = 60; this.dynScale = 1;
    this.fpsTarget = [30, 60, 120].includes(this.settings.fpsTarget) ? this.settings.fpsTarget : 60;
    this.resScale = Math.max(0.5, Math.min(1, (Number(this.settings.resolution) || 100) / 100));
    this.hdEnabled = this.settings.hd !== false;
    this.hdTier = this.hdEnabled ? (this.quality.hd ?? 1) : 0;
    this._dir = new THREE.Vector3();
    // v2.7 state: perks / UV / CCTV / hallucinations / occlusion (all throttled)
    this.perks = Array.isArray(this.perks) ? this.perks.filter(id => perkById(id)) : [];
    this.cctvActive = false; this.cctvIdx = 0; this.cctvTimer = 0; this.cctvCam = null;
    this.uvTimer = 0; this.uvFx = []; this._uvVisual = null; this.uvKnown = { locker: false, keypad: false };
    this.halluTimer = 4; this.occlTimer = 0; this.monStepTimer = 0; this.heartPhase = 0; this._heartShown = -1;
    this._errCount = 0; this._errWindowAt = 0; this._interactTimer = 0; this._lastHostAt = 0;
    this.abort = new AbortController();
  }

  start() {
    const { container, map, settings } = this;
    this.renderer = new THREE.WebGLRenderer({ antialias: this.hdTier >= 2, powerPreference: 'high-performance', stencil: false });
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio) * this.resScale;
    // Touch devices start slightly under full res; dynamic scaling climbs if FPS headroom.
    if ('ontouchstart' in window && this.quality.pixelRatio >= 1) this.dynScale = 0.85;
    this.renderer.setPixelRatio(this.basePixelRatio * this.dynScale);
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // cheaper than PCFSoft on phones
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.hdTier >= 2 ? 1.28 : 1.15;
    document.body.classList.toggle('hd-on', this.hdTier >= 2);
    const grain = document.getElementById('hd-grain');
    if (grain) grain.classList.toggle('hidden', this.hdTier < 2);
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(74, container.clientWidth / container.clientHeight, 0.1, 220);
    this.world = buildWorld(this.scene, map, this.seed, this.quality);
    this.elHeart = document.getElementById('heartbeat-pulse');
    this.elHallu = document.getElementById('hallucination');
    this.elStatic = document.getElementById('hud-static');
    this.elCctv = document.getElementById('cctv-overlay');
    this.elCctvLabel = document.getElementById('cctv-label');
    this.elCctvStatic = document.getElementById('cctv-static');
    this.elCctvCanvas = document.getElementById('cctv-canvas');
    this.cctvCam = new THREE.PerspectiveCamera(68, container.clientWidth / container.clientHeight, 0.1, 160);
    if (this.elCctv) this.elCctv.classList.add('hidden');

    // Local player
    const spawnOffset = this.players.findIndex(p => p.id === this.myId) * 1.6;
    this.player = {
      id: this.myId, x: this.isMonster ? map.size[0] / 2 - 6 : this.world.spawn.x + spawnOffset,
      z: this.isMonster ? -map.size[1] / 2 + 6 : this.world.spawn.z,
      y: 0, vy: 0, yaw: this.isMonster ? Math.PI * 0.75 : -Math.PI / 4, pitch: 0,
      health: 100, stamina: 100, battery: 100, flashlight: !this.isMonster,
      crouch: false, hidden: false, hideSpot: null, downed: false, dead: false, escaped: false,
      bleed: 60, selfReviveUsed: false, medkits: 0, moving: false, running: false,
      lastDamageAt: -99, attackCooldown: 0, reviveProgress: 0, stepAcc: 0,
      sanity: 100, noise: 0, noisePulse: 0, injury: 0, hideSpotId: null, spectator: this.isSpectator,
      inv: { battery: 1, bandage: 0, medkit: 0, bottle: 0, plank: 0 },
      torchMalfunction: 0, torchMalTimer: 18 + Math.random() * 30, whisperTimer: 8,
      infected: false, infectTimer: 0, voteTarget: null, spectator: false, uv: false,
    };
    if (this.isMonster || this.isSpectator) this.player.flashlight = false;
    this.survivorDef = survivorById(this.look?.survivor);
    this.weatherTimer = 40 + Math.random() * 40;
    this.blackoutTimer = 55 + Math.random() * 70;
    this.emoteIdx = 0; this.myEmote = -1; this.myEmoteAt = -99;
    this.replay = { map: this.map.id, mode: this.modeId, monster: this.monsterId, startedAt: Date.now(), frames: [], events: [] };
    this.replayTimer = 0; this.lastSentState = null; this.hostStateTimer = 0;
    this.seasonal = seasonalEvent() || (this.modeId === 'training' && this.seasonalPreview ? seasonalEvent(new Date(new Date().getFullYear(), 9, 15)) : null);
    if (this.seasonal) {
      this.toast(this.seasonal.name + ' — ' + this.seasonal.desc, 5200);
      const col = this.seasonal.id === 'halloween' ? 0xe07b1c : this.seasonal.id === 'winter' ? 0xeaf6ff : 0x9a5ae2;
      for (let i = 0; i < 10; i++) {
        const deco = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10),
          new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, roughness: .7 }));
        const a = i / 10 * Math.PI * 2;
        deco.position.set(Math.sin(a) * 9, 0.32, Math.cos(a) * 9);
        this.scene.add(deco);
      }
    }
    if (this.modeId === 'training') {
      const steps = [
        '🎓 Training 1/6: Move with WASD / joystick. Shift = run, C = crouch.',
        '🎓 2/6: F = flashlight. Watch battery — R swaps a spare.',
        '🎓 3/6: E = interact: keys, doors, cabinets, lockers (hide!).',
        '🎓 4/6: Noise attracts the monster. Crouch = quiet. G throws a bottle.',
        '🎓 5/6: Collect keys, solve the terminal puzzle, escape. You cannot die here.',
        '🎓 6/6: P = ping, Z = radio, N = emote. Good luck, survivor!',
      ];
      steps.forEach((msg, i) => setTimeout(() => { if (!this.destroyed) this.toast(msg, 5200); }, 1500 + i * 6000));
    }
    if (this.isSpectator) this.toast('👁️ Spectator mode: WASD fly, Tab follow player, P ping, Z radio. You cannot interact.');

    // Flashlight
    this.torch = new THREE.SpotLight(torchById(this.look?.torch).color, 60, 30, 0.62, 0.45, 1.4);
    this.torch.castShadow = this.quality.shadows;
    if (this.torch.shadow) { const sm = this.hdTier >= 3 ? 1024 : 512; this.torch.shadow.mapSize.set(sm, sm); this.torch.shadow.bias = -0.002; }
    this.scene.add(this.torch); this.scene.add(this.torch.target);
    this.fillLight = new THREE.PointLight(0xbfd4ff, 1.6, 7, 1.8);
    this.scene.add(this.fillLight);
    // HD volumetric flashlight cone + dust motes in the beam (quality-gated)
    this.beamCone = null; this.beamDust = null;
    if (this.hdTier >= 1) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 11, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: torchById(this.look?.torch).color, transparent: true, opacity: 0.055, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      cone.rotation.x = -Math.PI / 2; cone.position.z = -5.7;
      this.beamCone = new THREE.Group(); this.beamCone.add(cone); this.scene.add(this.beamCone);
      if (this.hdTier >= 2) {
        const dn = 110, dPos = new Float32Array(dn * 3);
        for (let i = 0; i < dn; i++) { const z = -Math.random() * 10, r = Math.abs(z) * 0.2 * Math.random(), a = Math.random() * 7;
          dPos[i*3] = Math.cos(a) * r; dPos[i*3+1] = Math.sin(a) * r; dPos[i*3+2] = z; }
        const dGeo = new THREE.BufferGeometry();
        dGeo.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
        this.beamDust = new THREE.Points(dGeo, new THREE.PointsMaterial({ color: 0xfff2c9, size: 0.035, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
        this.beamCone.add(this.beamDust);
      }
    }

    // Monster
    this.difficulty = difficultyById(this.difficultyId);
    this.monsterAI = new MonsterAI(this.monsterDef, this.world, { difficulty: this.difficultyId, blind: this.modeId === 'silent' });
    this.monster2AI = null; this.monster2Mesh = null; this.monster2Def = null;
    if (this.modeId === 'double' && !this.monsterPlayer) {
      const others = MONSTERS.filter(m => m.id !== this.monsterDef.id);
      this.monster2Def = others[Math.floor(this.seed) % others.length];
      this.monster2AI = new MonsterAI(this.monster2Def, this.world, { difficulty: this.difficultyId });
      this.monster2AI.pos = { x: -map.size[0] / 2 + 6, z: -map.size[1] / 2 + 6 };
      this.monster2Mesh = buildMonsterMesh(this.monster2Def, this.quality.shadows, this.hdTier);
      this.scene.add(this.monster2Mesh);
      if (this.isMonster) this.monster2Mesh.visible = false;
    }
    this.setupModeEntities();
    this.monsterMesh = buildMonsterMesh(this.monsterDef, this.quality.shadows, this.hdTier);
    this.scene.add(this.monsterMesh);
    if (this.isMonster) this.monsterMesh.visible = false;
    tryLoadGLB('models/monster.glb').then(glb => {
      if (glb && !this.destroyed) { this.monsterMesh.clear(); this.monsterMesh.add(glb); }
    });

    // Remote avatars
    for (const p of this.players) {
      if (p.id === this.myId) continue;
      const mesh = buildSurvivor(outfitById(p.outfit).color, {
        ...(p.look || {}), skin: survivorById(p.look?.survivor).skin,
        backpackColor: { canvas:0x7a6a4a, medic:0xe8ecef, neon:0x8a3ae2, void:0x1c1033 }[p.look?.backpack] || 0x7a6a4a,
        torchColor: torchById(p.look?.torch).color,
      }, this.quality.shadows);
      mesh.position.set(this.world.spawn.x, 0, this.world.spawn.z);
      const label = this.makeNameSprite(p.name);
      label.position.y = 2.25; mesh.add(label);
      this.scene.add(mesh);
      this.remotes.set(p.id, {
        ...p, mesh, x: this.world.spawn.x, z: this.world.spawn.z, y: 0, yaw: 0,
        tx: this.world.spawn.x, tz: this.world.spawn.z, ty: 0, tyaw: 0,
        crouch: false, hidden: false, downed: false, dead: false, escaped: false,
        flashlight: true, moving: false, running: false, health: 100, animT: Math.random() * 10, emote: -1, emoteAt: -99,
      });
    }

    if (this.initialHostState) this.applyHostState(this.initialHostState);
    if (this.initialPlayerStates) for (const s of this.initialPlayerStates) this.handlePlayerState(s);

    this.bindInput();
    this.buildTouchControls();
    audio.init(); audio.setVolume(settings.volume);
    audio.startAmbience(map.weather === 'rain');
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.toast(this.isMonster
      ? `You are ${this.monsterDef.name}. Stop the survivors escaping.`
      : `Find ${this.objectives.keysNeeded} ${map.puzzle === 'sequence' ? 'fuses' : 'keys'}, solve the ${map.puzzleName}, then escape.`);
    this.loop();
  }

  makeNameSprite(name) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 56;
    const g = c.getContext('2d');
    g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center';
    g.shadowColor = 'black'; g.shadowBlur = 6; g.fillStyle = '#fff';
    g.fillText(name, 128, 38);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
    spr.scale.set(1.7, 0.37, 1);
    return spr;
  }

  toast(msg) { this.callbacks.onToast?.(msg); }

  applyWeather(kind) {
    this.world.setWeather(kind);
    audio.setRain(kind === 'rain' || kind === 'storm');
    const labels = { clear:'🌙 Clear night', rain:'🌧️ Rain', storm:'⛈️ Thunderstorm!', fog:'🌫️ Thick fog', snow:'❄️ Snowfall' };
    this.toast(labels[kind] || kind);
    if (kind === 'storm') this.thunderTimer = 2;
  }
  doEmote() {
    const unlocked = this.unlockedEmotes?.length ? this.unlockedEmotes : [0, 1, 5];
    this.emoteIdx = (this.emoteIdx + 1) % unlocked.length;
    const id = unlocked[this.emoteIdx];
    this.myEmote = id; this.myEmoteAt = this.elapsed;
    this.stats.emotes++;
    audio.emote(id);
    this.toast(EMOTES[id].icon + ' ' + EMOTES[id].name);
    this.net?.emit('action', { type: 'emote', emote: id });
  }
  sendPing(kind = 'here') {
    const p = this.player;
    const x = kind === 'objective' ? this.world.puzzlePos.x : p.x - Math.sin(p.yaw) * 8;
    const z = kind === 'objective' ? this.world.puzzlePos.z : p.z - Math.cos(p.yaw) * 8;
    this.sendPingAt(kind, x, z);
  }
  sendPingAt(kind, x, z) { // also used by CCTV monster ping (synced marker)
    this.stats.pings++;
    this.addPing({ kind, x, z, fromName: 'You' });
    this.net?.emit('action', { type: 'ping', kind, x: +x.toFixed(1), z: +z.toFixed(1) });
    audio.beep(true);
  }
  addPing({ kind, x, z, fromName }) {
    const colors = { danger: 0xe23b4e, objective: 0xffd34d, help: 0x2eff8a, here: 0x6ac8ff };
    const mesh = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 7, 8),
      new THREE.MeshBasicMaterial({ color: colors[kind] || colors.here, transparent: true, opacity: 0.75 }));
    beam.position.y = 3.5; mesh.add(beam);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10),
      new THREE.MeshBasicMaterial({ color: colors[kind] || colors.here }));
    orb.position.y = 2.2; mesh.add(orb);
    mesh.position.set(x, 0, z);
    this.scene.add(mesh);
    this.pings.push({ mesh, until: this.elapsed + 9, kind });
    const labels = { danger: '⚠️ DANGER', objective: '🎯 Objective', help: '🆘 Help me', here: '📍 Here' };
    this.toast(`${labels[kind] || '📍'} ping from ${fromName || 'teammate'}`);
    audio.radioStatic(0.25);
  }
  sendRadio(msg) {
    audio.radioStatic(0.6);
    this.toast('📻 You: ' + msg);
    this.net?.emit('action', { type: 'radio', msg });
  }
  taskDone(missionId) { this.net?.emit('action', { type: 'task', missionId }); }
  cycleFollow() {
    const ids = [...this.remotes.values()].filter(r => r.role !== 'monster').map(r => r.id);
    if (!ids.length) { this.followId = null; return; }
    const i = ids.indexOf(this.followId);
    this.followId = ids[(i + 1) % ids.length];
    const r = this.remotes.get(this.followId);
    this.toast('👁️ Following ' + (r?.name || 'player') + ' (Tab to switch, move to free-cam)');
  }
  setupModeEntities() {
    const { map } = this;
    this.npcMesh = null; this.companions = [];
    if (this.modeId === 'rescue') {
      const npc = { x: map.size[0] / 2 - 8, z: 0, state: 'waiting', hp: 60 };
      if (this.isHost) this.objectives.npc = npc;
      this.npcMesh = buildSurvivor(0xe8b93a);
      this.npcMesh.position.set(npc.x, 0, npc.z);
      const label = this.makeNameSprite('🆘 INJURED'); label.position.y = 2.25; this.npcMesh.add(label);
      this.scene.add(this.npcMesh);
    }
    if (this.modeId === 'betrayal') {
      const survivors = this.players.filter(pl => pl.role !== 'monster');
      if (this.isHost && survivors.length > 1) {
        const traitor = survivors[Math.floor(Math.random() * survivors.length)];
        this.traitorId = traitor.id;
        if (traitor.id === this.myId) this.becomeTraitor();
        else this.net?.emit('action', { type: 'traitorReveal', to: traitor.id });
      } else if (!this.net || survivors.length <= 1) {
        // solo: two AI companions, one is the traitor
        const names = ['Maya', 'Rohan'];
        this.traitorNpc = Math.floor(Math.random() * 2);
        names.forEach((name, i) => {
          const mesh = buildSurvivor(i ? 0x3f6b3a : 0x9e2434);
          const c = { id: 'npc' + i, name, mesh, x: this.world.spawn.x + 2 + i * 1.6, z: this.world.spawn.z + 1, yaw: 0, animT: i * 3, out: false, sabotageTimer: 35 + Math.random() * 30 };
          mesh.position.set(c.x, 0, c.z);
          const label = this.makeNameSprite(name); label.position.y = 2.25; mesh.add(label);
          this.scene.add(mesh); this.companions.push(c);
        });
        this.toast('🗡️ One of your companions serves the monster. Watch for sabotage, vote with T.');
      }
    }
    if (this.modeId === 'training') {
      this.objectives.timer = 9999;
      this.toast('🎓 Training: practice movement, flashlight (F), hiding, puzzle. The monster here cannot hurt you.');
    }
    if (this.modeId === 'silent') this.toast('🤫 It is BLIND. Crouch, avoid noise, throw bottles to mislead it.');
    if (this.modeId === 'double' && this.monster2Def) this.toast(`👹👹 ${this.monsterDef.name} AND ${this.monster2Def.name} are hunting you.`);
    if (this.modeId === 'infection') this.toast('🦠 If it catches you, you turn. Cure vials can save the infected.');
    if (this.modeId === 'lastsignal') this.toast('📻 Collect radio parts, reach the terminal, send the signal, defend it.');
    if (this.modeId === 'nightshift') this.toast('🌙 Night Shift: finish tasks each hour. It gets faster every hour.');
    if (this.modeId === 'endless') this.toast('♾️ Endless Darkness: escape to start the next, harder round.');
  }
  becomeTraitor() {
    this.stats.traitor = true; this.isTraitor = true;
    this.toast('🗡️ YOU are the traitor. Sabotage with T near doors/puzzle. Do not get voted out!');
  }
  onRadioPart() { /* radio parts reuse key counter in lastsignal */ }
  modeObjectiveText() {
    const o = this.objectives;
    switch (this.modeId) {
      case 'nightshift': return o.escapeUnlocked ? '🏃 Shift over — ESCAPE!' : `🌙 Hour ${o.hour + 1}/4 · Tasks ${o.keysCollected}/${o.keysNeeded}${o.keysCollected >= o.keysNeeded ? ' · Solve terminal' : ''}`;
      case 'silent': return o.escapeUnlocked ? '🏃 ESCAPE quietly!' : `🤫 Stay silent · Keys ${o.keysCollected}/${o.keysNeeded}`;
      case 'double': return o.escapeUnlocked ? '🏃 ESCAPE — both are coming!' : `👹👹 Keys ${o.keysCollected}/${o.keysNeeded}`;
      case 'task':
        if (this.isHost && a.missionId === '__power' && !this.objectives.power) {
          this.objectives.power = true; this.world.setPower(true);
          this.toast('💡 Teammate restored power!'); this.broadcastHostState();
        }
        if (this.isHost && String(a.missionId||'').startsWith('__cabinet:')) {
          const cid = a.missionId.slice(10);
          if (!this.objectives.openedCabinets.includes(cid)) this.objectives.openedCabinets.push(cid);
          this.broadcastHostState();
        }
        break;
      case 'emote':
        { const r = this.remotes.get(a.from); if (r) { r.emote = a.emote; r.emoteAt = this.elapsed; }
          audio.emote(a.emote || 0);
          this.toast(EMOTES[a.emote]?.icon + ' ' + (a.fromName || 'Teammate') + ' ' + (EMOTES[a.emote]?.name || 'emotes')); }
        break;
      case 'ping':
        this.addPing({ kind: a.kind, x: a.x, z: a.z, fromName: a.fromName });
        break;
      case 'radio':
        audio.radioStatic(0.6);
        this.toast('📻 ' + (a.fromName || 'Teammate') + ': ' + a.msg);
        this.callbacks.onChat?.({ name: '📻 ' + (a.fromName || ''), text: a.msg });
        break;
      case 'rescue': return !o.npc || o.npc.state === 'waiting' ? '🆘 Find the injured survivor (yellow)' : o.npc.state === 'following' ? (o.escapeUnlocked ? '🏃 Escort them to the green door!' : `🆘 Escorting… keys ${o.keysCollected}/${o.keysNeeded}`) : '🆘 Survivor safe!';
      case 'infection': return this.player.infected ? '🦠 You are INFECTED — hunt the survivors!' : o.escapeUnlocked ? '🏃 ESCAPE before you turn!' : `🦠 Keys ${o.keysCollected}/${o.keysNeeded} · cure vials save the turned`;
      case 'lastsignal': return o.signalPhase === 0 ? `📻 Radio parts ${o.keysCollected}/${o.keysNeeded}` : o.signalPhase === 1 ? '📻 Send the signal at the terminal!' : o.signalPhase === 2 ? `📡 DEFEND the transmitter! ${Math.ceil(o.defendTimer)}s` : '🏃 Signal sent — ESCAPE!';
      case 'endless': return `♾️ Round ${o.round} · Score ${o.score} · ${o.escapeUnlocked ? 'Reach the door!' : `Keys ${o.keysCollected}/${o.keysNeeded}`}`;
      case 'betrayal': return this.isTraitor ? '🗡️ Sabotage them. Survive the vote.' : o.escapeUnlocked ? '🏃 ESCAPE!' : `🗡️ Keys ${o.keysCollected}/${o.keysNeeded} · T = vote`;
      case 'training': return '🎓 Training — explore freely, no death here';
      default: return null;
    }
  }

  bindInput() {
    const sig = { signal: this.abort.signal };
    const isTouch = 'ontouchstart' in window;
    if (!isTouch) {
      this.canvas.addEventListener('click', () => {
        if (this.inputEnabled && document.pointerLockElement !== this.canvas) this.canvas.requestPointerLock?.();
      }, sig);
    }
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && !this.destroyed && !this.suppressPause && this.inputEnabled && !isTouch && this.elapsed > 1 && !this.objectives.ended) {
        this.callbacks.onPause?.();
      }
      this.suppressPause = false;
    }, sig);
    document.addEventListener('mousemove', e => {
      if (document.pointerLockElement !== this.canvas || !this.inputEnabled || this.cctvActive) return;
      const s = 0.0021 * this.settings.sensitivity;
      this.player.yaw -= e.movementX * s;
      this.player.pitch = clamp(this.player.pitch - e.movementY * s * (this.settings.invertY ? -1 : 1), -1.35, 1.35);
    }, sig);
    document.addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (this.cctvActive) { // CCTV controls; movement stays locked (vulnerable)
        if (e.code === 'KeyE' || e.code === 'ArrowRight' || e.code === 'KeyD') this.cctvNext(1);
        else if (e.code === 'KeyQ' || e.code === 'ArrowLeft' || e.code === 'KeyA') this.cctvNext(-1);
        else if (e.code === 'KeyP') this.cctvPingMonster();
        else if (e.code === 'KeyX' || e.code === 'Escape') this.closeCCTV();
        return;
      }
      if (!this.inputEnabled) return;
      if (e.code === 'KeyF') this.toggleFlashlight();
      if (e.code === 'KeyL') this.toggleUV();
      if (e.code === 'KeyE') this.pressInteract();
      if (e.code === 'KeyH' || e.code === 'KeyQ') this.useMedkit();
      if (e.code === 'KeyB') this.useBandage();
      if (e.code === 'KeyG') this.throwBottle();
      if (e.code === 'KeyV') this.barricadeAction();
      if (e.code === 'KeyX') this.dropItem();
      if (e.code === 'KeyR') this.swapBattery();
      if (e.code === 'KeyT') this.voteOrSabotage();
      if (e.code === 'KeyU') this.useCure();
      if (e.code === 'KeyY' && this.awaitVoteConfirm) this.confirmVote();
      if (e.code === 'KeyP') this.sendPing('here');
      if (e.code === 'Digit1') this.sendPing('danger');
      if (e.code === 'Digit2') this.sendPing('objective');
      if (e.code === 'Digit3') this.sendPing('help');
      if (e.code === 'KeyZ') this.callbacks.onRadio?.();
      if (e.code === 'Tab') { e.preventDefault(); this.cycleFollow(); }
      if (e.code === 'KeyN') this.doEmote();
      if (e.code === 'Space') { this.pressJump(); e.preventDefault(); }
    }, sig);
    document.addEventListener('keyup', e => { this.keys[e.code] = false; }, sig);
    window.addEventListener('resize', () => this.resize(), sig);
  }
  resize() {
    if (!this.renderer) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
  lockPointer() { if (!('ontouchstart' in window)) this.canvas?.requestPointerLock?.(); }
  unlockPointer() { if (document.pointerLockElement) { this.suppressPause = true; document.exitPointerLock?.(); } }

  buildTouchControls() {
    if (!('ontouchstart' in window)) return;
    const sig = { signal: this.abort.signal };
    const wrap = document.createElement('div');
    wrap.className = 'touch-controls';
    wrap.innerHTML = `
      <div class="joystick" id="tc-joy"><div class="joy-knob" id="tc-knob"></div></div>
      <div class="touch-btns">
        <button data-act="use" class="tbtn big">USE</button>
        <button data-act="jump" class="tbtn">JUMP</button>
        <button data-act="crouch" class="tbtn">CROUCH</button>
        <button data-act="run" class="tbtn">RUN</button>
        <button data-act="light" class="tbtn">LIGHT</button>
        <button data-act="uv" class="tbtn uv-btn">UV</button>
        <button data-act="heal" class="tbtn">HEAL</button>
        <button data-act="bandage" class="tbtn">BANDAGE</button>
        <button data-act="throw" class="tbtn">THROW</button>
        <button data-act="barricade" class="tbtn">BARRICADE</button>
        <button data-act="ping" class="tbtn">PING</button>
        <button data-act="radio" class="tbtn">RADIO</button>
        <button data-act="emote" class="tbtn">EMOTE</button>
      </div>`;
    this.container.appendChild(wrap);
    this.touchWrap = wrap;
    const joy = wrap.querySelector('#tc-joy'), knob = wrap.querySelector('#tc-knob');
    let joyId = null, lookId = null, lookLast = null;
    const joyCenter = () => { const r = joy.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; };
    this.container.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) {
        const jr = joy.getBoundingClientRect();
        if (t.clientX >= jr.left - 20 && t.clientX <= jr.right + 20 && t.clientY >= jr.top - 20 && t.clientY <= jr.bottom + 20 && joyId === null) joyId = t.identifier;
        else if (lookId === null && t.clientX > window.innerWidth * 0.35 && !(t.target.closest && t.target.closest('.touch-btns'))) { lookId = t.identifier; lookLast = { x: t.clientX, y: t.clientY }; }
      }
    }, { ...sig, passive: true });
    this.container.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) {
          const c = joyCenter();
          let dx = (t.clientX - c.x) / c.r, dy = (t.clientY - c.y) / c.r;
          const len = Math.hypot(dx, dy);
          if (len > 1) { dx /= len; dy /= len; }
          this.touch.joyX = dx; this.touch.joyY = dy;
          knob.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
        } else if (t.identifier === lookId && lookLast && this.inputEnabled && !this.cctvActive) {
          const s = 0.0042 * this.settings.sensitivity;
          this.player.yaw -= (t.clientX - lookLast.x) * s;
          this.player.pitch = clamp(this.player.pitch - (t.clientY - lookLast.y) * s * (this.settings.invertY ? -1 : 1), -1.35, 1.35);
          lookLast = { x: t.clientX, y: t.clientY };
        }
      }
      if (this.inputEnabled) e.preventDefault();
    }, { ...sig, passive: false });
    const endTouch = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) { joyId = null; this.touch.joyX = 0; this.touch.joyY = 0; knob.style.transform = ''; }
        if (t.identifier === lookId) { lookId = null; lookLast = null; }
      }
    };
    this.container.addEventListener('touchend', endTouch, sig);
    this.container.addEventListener('touchcancel', endTouch, sig);
    wrap.querySelectorAll('.tbtn').forEach(btn => {
      btn.addEventListener('touchstart', e => {
        e.preventDefault(); e.stopPropagation();
        const act = btn.dataset.act;
        if (act === 'use') { this.touchUseHeld = true; this.pressInteract(); }
        else if (act === 'jump') this.pressJump();
        else if (act === 'light') this.toggleFlashlight();
        else if (act === 'uv') { this.toggleUV(); btn.classList.toggle('active', this.player.uv); }
        else if (act === 'heal') this.useMedkit();
        else if (act === 'bandage') this.useBandage();
        else if (act === 'throw') this.throwBottle();
        else if (act === 'barricade') this.barricadeAction();
        else if (act === 'ping') this.sendPing('here');
        else if (act === 'radio') this.callbacks.onRadio?.();
        else if (act === 'emote') this.doEmote();
        else if (act === 'crouch') { this.touch.crouch = !this.touch.crouch; btn.classList.toggle('active', this.touch.crouch); }
        else if (act === 'run') { this.touch.run = !this.touch.run; btn.classList.toggle('active', this.touch.run); }
      }, { ...sig, passive: false });
      btn.addEventListener('touchend', () => { if (btn.dataset.act === 'use') this.touchUseHeld = false; }, sig);
    });
  }

  invUsed() { return Object.values(this.player.inv).reduce((a, b) => a + b, 0); }
  swapBattery() {
    const p = this.player;
    if (this.isMonster || p.dead) return;
    if (p.inv.battery <= 0) { this.toast('No spare battery. Find one (inventory: ' + this.invUsed() + '/' + INVENTORY_SLOTS + ').'); return; }
    if (p.battery > 85) { this.toast('Battery is still strong — save the spare.'); return; }
    p.inv.battery--; p.battery = 100; p.flashlight = true; p.torchMalfunction = 0;
    audio.pickup(); this.toast('🔋 Fresh battery fitted.');
  }
  useBandage() {
    const p = this.player;
    if (p.downed || p.dead) return;
    if (p.inv.bandage <= 0) { this.toast('No bandages. Find one in the map.'); return; }
    if (p.injury <= 0 && p.health >= 95) { this.toast('No injury to treat.'); return; }
    p.inv.bandage--; p.injury = Math.max(0, p.injury - 70); p.health = Math.min(100, p.health + 18);
    this.stats.bandages++; this.taskDone('heals'); audio.pickup(); this.toast('🩹 Bandaged. Limp eased.');
  }
  throwBottle() {
    const p = this.player;
    if (this.isMonster || p.hidden || p.downed || p.dead || p.escaped) return;
    if (p.inv.bottle <= 0) { this.toast('No noise bottles. Find one to distract it.'); return; }
    p.inv.bottle--; this.stats.bottles++; this.taskDone('bottles');
    const tx = p.x - Math.sin(p.yaw) * 9, tz = p.z - Math.cos(p.yaw) * 9;
    audio.bottleBreak(0);
    this.toast('🍾 Bottle shattered — it heard that.');
    if (this.isHost) this.monsterAI.hearNoise(tx, tz, 1.2);
    this.net?.emit('action', { type: 'noise', x: +tx.toFixed(1), z: +tz.toFixed(1), loud: 1.2 });
  }
  nearestDoor(maxDist = 3.2) {
    let best = null, bd = 1e9;
    for (const d of this.world.doors) { const dist = Math.hypot(d.x - this.player.x, d.z - this.player.z); if (dist < maxDist && dist < bd) { best = d; bd = dist; } }
    return best;
  }
  barricadeAction() {
    const p = this.player;
    if (p.hidden || p.downed || p.dead || p.escaped) return;
    const door = this.nearestDoor();
    if (!door) { this.toast('Stand next to a door to barricade it (needs a plank).'); return; }
    p.noisePulse = 1;
    if (door.barricadeHp > 0) {
      // remove barricade (teammates can too)
      if (this.isHost) this.setBarricade(door.id, 0);
      this.net?.emit('action', { type: 'barricade', doorId: door.id, hp: 0 });
      audio.barricade(); this.toast('Barricade removed.');
      return;
    }
    if (p.inv.plank <= 0) { this.toast('You need a plank to barricade. Search the map.'); audio.locked(); return; }
    p.inv.plank--; this.stats.barricades++; this.taskDone('barricade');
    if (this.isHost) this.setBarricade(door.id, 100);
    this.net?.emit('action', { type: 'barricade', doorId: door.id, hp: 100 });
    audio.barricade(); this.toast('🪵 Door barricaded! It will take time to break through.');
    if (this.isHost) this.monsterAI.hearNoise(door.x, door.z, 0.8);
  }
  setBarricade(doorId, hp) {
    this.world.setBarricade(doorId, hp);
    this.objectives.barricades[doorId] = hp;
    if (this.isHost) this.broadcastHostState();
  }
  dropItem() {
    const p = this.player;
    const kind = ['bottle', 'bandage', 'plank', 'battery', 'medkit'].find(k => p.inv[k] > 0);
    if (!kind) { this.toast('Inventory empty.'); return; }
    p.inv[kind]--; if (kind === 'medkit') p.medkits = p.inv.medkit;
    this.toast('Dropped ' + kind + ' (slot freed).');
    audio.beep(false);
  }
  hasPerk(id) { return this.perks.includes(id); }
  toggleUV() {
    const p = this.player;
    if (this.isMonster || p.dead || p.escaped || p.downed) return;
    if (!p.uv && p.battery <= 0) { this.toast('UV needs battery. Find a spare (R to swap).'); audio.locked(); return; }
    p.uv = !p.uv;
    if (p.uv) { p.flashlight = true; p.torchMalfunction = 0; }
    audio.beep(p.uv);
    this.toast(p.uv ? '🟣 UV ON — hidden codes glow. Drains battery 2x. Burns The Shadow!' : 'UV off.');
    this.sendPlayerState();
  }
  // ---- CCTV (Hospital/Lab/Prison security room) ----
  openCCTV() {
    if (!this.world.cctv || this.cctvActive) return;
    this.cctvActive = true; this.cctvIdx = 0;
    this.elCctv?.classList.remove('hidden');
    audio.cctvClick();
    this.toast('📹 CCTV — Q/E or ◀ ▶ switch camera · P ping monster · X exit. You are vulnerable!');
    this.updateCctvLabel();
  }
  closeCCTV() {
    if (!this.cctvActive) return;
    this.cctvActive = false;
    this.elCctv?.classList.add('hidden');
    audio.cctvClick();
  }
  cctvNext(dir = 1) {
    if (!this.cctvActive || !this.world.cctv) return;
    const n = this.world.cctv.cameras.length;
    this.cctvIdx = (this.cctvIdx + dir + n) % n;
    audio.cctvClick(); this.updateCctvLabel();
  }
  updateCctvLabel() {
    const cam = this.world.cctv?.cameras[this.cctvIdx];
    if (this.elCctvLabel && cam) this.elCctvLabel.textContent = '📹 ' + cam.name + (this.quality.hd === 0 ? ' · SCHEMATIC (Low quality)' : ' · NIGHT VISION');
  }
  cctvPingMonster() {
    if (!this.cctvActive) return;
    const mp = this.monsterPos();
    this.sendPingAt('danger', mp.x, mp.z);
    this.toast('📹 Monster position pinged to your team!');
  }
  drawCctvSchematic() { // Low quality fallback: top-down blips, no 3D pass
    const cv = this.elCctvCanvas; if (!cv) return;
    const g = cv.getContext('2d'), W = this.world.bounds.W, D = this.world.bounds.D;
    const sx = cv.width / W, sz = cv.height / D;
    const X = x => (x + W / 2) * sx, Z = z => (z + D / 2) * sz;
    g.fillStyle = '#04120a'; g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = 'rgba(46,255,138,.25)';
    for (let x = 0; x <= W; x += 8) { g.beginPath(); g.moveTo(X(x - W / 2), 0); g.lineTo(X(x - W / 2), cv.height); g.stroke(); }
    for (let z = 0; z <= D; z += 8) { g.beginPath(); g.moveTo(0, Z(z - D / 2)); g.lineTo(cv.width, Z(z - D / 2)); g.stroke(); }
    g.fillStyle = 'rgba(46,255,138,.5)';
    for (const c of this.world.wallColliders) if (!c.door) g.fillRect(X(c.minX), Z(c.minZ), (c.maxX - c.minX) * sx, (c.maxZ - c.minZ) * sz);
    const dot = (x, z, col, r, label) => { g.fillStyle = col; g.beginPath(); g.arc(X(x), Z(z), r, 0, 7); g.fill();
      if (label) { g.font = '11px monospace'; g.fillText(label, X(x) + 7, Z(z) - 5); } };
    dot(this.world.escapePos.x, this.world.escapePos.z, '#2eff8a', 5, 'EXIT');
    dot(this.world.puzzlePos.x, this.world.puzzlePos.z, '#ffd34d', 5, 'TERM');
    this.world.cctv.cameras.forEach((cam, i) => dot(cam.x, cam.z, i === this.cctvIdx ? '#ffffff' : '#3a9e6a', i === this.cctvIdx ? 6 : 4, 'C' + (i + 1)));
    for (const r of this.remotes.values()) if (r.role !== 'monster' && !r.dead && !r.escaped) dot(r.x, r.z, '#ffd34d', 5, r.name);
    dot(this.player.x, this.player.z, '#6ac8ff', 6, 'YOU');
    const mp = this.monsterPos();
    dot(mp.x, mp.z, '#e23b4e', 8, '👹 MONSTER');
    if (this.monster2AI) dot(this.monster2AI.pos.x, this.monster2AI.pos.z, '#e23b4e', 7, '👹');
  }
  toggleFlashlight() {
    if (this.isMonster || this.player.dead || this.player.escaped) return;
    if (this.player.torchMalfunction > 0) { // shake-fix
      this.player.torchMalfunction = 0; this.player.flashlight = true;
      audio.shake(); this.toast('🔦 You shook the flashlight back to life.');
      return;
    }
    if (!this.player.flashlight && this.player.battery <= 0) { this.toast('Flashlight battery is dead. Find a battery.'); audio.locked(); return; }
    this.player.flashlight = !this.player.flashlight;
    if (!this.player.flashlight) this.player.uv = false;
    audio.beep(this.player.flashlight);
  }
  pressJump() {
    const p = this.player;
    if (p.y <= 0 && !p.crouch && !p.hidden && !p.downed && !p.dead && !p.escaped && this.inputEnabled) { p.vy = 4.6; p.noisePulse = Math.max(p.noisePulse, 0.55); }
  }
  useMedkit() {
    const p = this.player;
    if (p.medkits > 0 && p.health < 100 && !p.downed && !p.dead) {
      p.medkits--; p.inv.medkit = p.medkits; p.health = Math.min(100, p.health + 55); this.taskDone('heals');
      audio.pickup(); this.toast('Medkit used. Health restored.');
    } else if (p.medkits <= 0) this.toast('No medkits. Find one in the map.');
  }

  nearestInteractable() {
    const p = this.player;
    if (p.dead || p.escaped) return null;
    if (p.hidden) return { type: 'unhide', label: 'Leave Hiding Spot', x: p.x, z: p.z };
    if (this.isMonster) {
      for (const r of this.remotes.values()) {
        if (r.role !== 'monster' && !r.downed && !r.dead && !r.escaped && !r.hidden && Math.hypot(r.x - p.x, r.z - p.z) < 2.2) {
          return { type: 'attack', label: 'Attack ' + r.name, target: r, x: r.x, z: r.z };
        }
      }
      let bestDoor = null, bestD = 1e9;
      for (const it of this.world.interactables) {
        if (it.type !== 'door') continue;
        const d = Math.hypot(it.x - p.x, it.z - p.z);
        if (d < it.radius && d < bestD) { bestDoor = it; bestD = d; }
      }
      return bestDoor;
    }
    if (p.downed) return null;
    if (p.infected) {
      for (const r of this.remotes.values()) {
        if (r.role !== 'monster' && !r.infected && !r.downed && !r.dead && !r.escaped && Math.hypot(r.x - p.x, r.z - p.z) < 2.2)
          return { type: 'attack', label: 'Infect ' + r.name, target: r, x: r.x, z: r.z };
      }
      return null;
    }
    if (this.modeId === 'rescue' && this.objectives.npc?.state === 'waiting') {
      const n = this.objectives.npc;
      if (Math.hypot(n.x - p.x, n.z - p.z) < 2.8) return { type: 'rescue', label: 'Help Injured Survivor Up', x: n.x, z: n.z };
    }
    // revive teammate
    for (const r of this.remotes.values()) {
      if (r.downed && !r.dead && Math.hypot(r.x - p.x, r.z - p.z) < 2.6) {
        return { type: 'revive', label: 'Hold E to Revive ' + r.name, target: r, x: r.x, z: r.z };
      }
    }
    let best = null, bestD = 1e9;
    for (const it of this.world.interactables) {
      if (it.taken) continue;
      const d = Math.hypot(it.x - p.x, it.z - p.z);
      if (d < it.radius && d < bestD) { best = it; bestD = d; }
    }
    return best;
  }

  pressInteract() {
    if (!this.inputEnabled || this.objectives.ended) return;
    if (this.isSpectator || this.player.spectator) { this.toast('👁️ Spectators cannot interact. Tab = follow, P = ping.'); return; }
    const it = this.nearestInteractable();
    if (!it) return;
    const p = this.player;
    switch (it.type) {
      case 'unhide': {
        p.hidden = false; p.hideSpotId = null;
        if (p.hideSpot) { p.x = p.hideSpot.x; p.z = p.hideSpot.z; }
        p.hideSpot = null; audio.door(true);
        break;
      }
      case 'attack': {
        if (p.attackCooldown > 0) return;
        p.attackCooldown = 1.6;
        audio.growl(2, 0); audio.jumpScare();
        this.net?.emit('action', { type: 'monsterHit', targetId: it.target.id, infection: !!p.infected });
        this.stats.downs++;
        break;
      }
      case 'hide': {
        p.hidden = true; p.hideSpot = it.hide; p.hideSpotId = it.hide.id;
        if (it.hide.type === 'locker') { p.x = it.hide.hideX; p.z = it.hide.hideZ; }
        else { p.x = it.hide.x; p.z = it.hide.z; }
        audio.door(false); this.taskDone('hides');
        this.toast(it.hide.type === 'locker' ? 'Hidden in locker. Stay quiet…' : 'Hidden under the bed. Stay quiet…');
        break;
      }
      case 'door': {
        if (this.isHost) this.toggleDoor(it.door.id);
        else this.net?.emit('action', { type: 'door', doorId: it.door.id });
        break;
      }
      case 'key': case 'battery': case 'medkit': case 'bandage': case 'bottle': case 'plank': case 'cure': case 'radio': {
        if (it.type !== 'key' && it.type !== 'radio' && this.invUsed() >= INVENTORY_SLOTS) {
          this.toast('🎒 Inventory full (' + INVENTORY_SLOTS + ' slots). Press X to drop something.'); audio.locked(); break;
        }
        p.noisePulse = Math.max(p.noisePulse, 0.35);
        if (this.isHost) this.applyPickup(it.id, this.myId);
        else this.net?.emit('action', { type: 'pickup', itemId: it.id, slotsUsed: this.invUsed() });
        break;
      }
      case 'cabinet': {
        if (it.opened) { this.toast('Empty cabinet.'); break; }
        it.opened = true; p.noisePulse = 0.5;
        audio.door(true);
        const loot = ['battery','bandage','bottle','plank','medkit'][Math.floor(Math.random() * 5)];
        if (this.invUsed() < INVENTORY_SLOTS) { this.grantItem(loot); this.toast('🗄️ Cabinet loot: ' + loot + '!'); }
        else this.toast('🗄️ Cabinet has a ' + loot + ' but your inventory is full.');
        if (this.isHost) { this.objectives.openedCabinets.push(it.id); this.broadcastHostState(); }
        else this.net?.emit('action', { type: 'task', missionId: '__cabinet:' + it.id });
        break;
      }
      case 'push': {
        const dx = Math.round(-Math.sin(p.yaw)) * 1.4, dz = Math.round(-Math.cos(p.yaw)) * 1.4;
        p.noisePulse = 0.9;
        if (this.isHost) this.applyPush(it.id, dx, dz);
        else this.net?.emit('action', { type: 'push', itemId: it.id, dx, dz });
        audio.barricade();
        break;
      }
      case 'note': {
        this.unlockPointer(); this.inputEnabled = false;
        this.callbacks.onNote?.(this.world.code, () => { this.inputEnabled = true; this.lockPointer(); });
        break;
      }
      case 'puzzle': {
        if (this.objectives.puzzleSolved) { this.toast('Puzzle solved. The escape door is unlocked!'); break; }
        if (this.objectives.keysCollected < this.objectives.keysNeeded) {
          this.toast(`Locked. Find ${this.objectives.keysNeeded - this.objectives.keysCollected} more ${this.map.puzzle === 'sequence' ? 'fuse(s)' : 'key(s)'} first.`);
          audio.locked(); break;
        }
        this.unlockPointer(); this.inputEnabled = false;
        this.callbacks.onPuzzle?.({
          type: this.map.puzzle, name: this.map.puzzleName,
          code: this.world.code, sequence: this.world.sequence, wireOrder: this.world.wireOrder,
        }, (solved) => {
          this.inputEnabled = true; this.lockPointer();
          if (solved) {
            this.stats.puzzle = true;
            if (this.isHost) this.solvePuzzle();
            else this.net?.emit('action', { type: 'puzzleSolved' });
          }
        });
        break;
      }
      case 'escape': {
        if (this.modeId === 'rescue' && this.objectives.escapeUnlocked) {
          const n = this.objectives.npc;
          if (!n || n.state !== 'following' || Math.hypot(n.x - this.world.escapePos.x, n.z - this.world.escapePos.z) > 7) {
            this.toast('🆘 Not without the injured survivor! Bring them to the door.'); audio.locked(); break;
          }
          if (this.isHost) { n.state = 'safe'; this.broadcastHostState(); }
        }
        if (this.modeId === 'endless' && this.objectives.escapeUnlocked && this.isHost) { this.nextEndlessRound(); break; }
        if (!this.objectives.escapeUnlocked) {
          this.toast(this.objectives.puzzleSolved ? 'The door is unlocking…' : 'Escape door is locked. Solve the ' + this.map.puzzleName + ' first.');
          audio.locked(); break;
        }
        this.escapeSelf();
        break;
      }
      case 'rescue': {
        if (this.isHost) { this.objectives.npc.state = 'following'; this.broadcastHostState(); }
        this.net?.emit('action', { type: 'rescue' });
        this.toast('🆘 They are following you. Keep them alive and reach the exit together.');
        audio.pickup();
        break;
      }
      case 'cctv': {
        if (this.isMonster) { this.toast('Monsters do not use CCTV.'); break; }
        this.openCCTV();
        break;
      }
      case 'uvlocker': {
        if (this.objectives.uvLockerOpened || it.opened) { this.toast('UV locker is empty.'); break; }
        if (!this.uvKnown.locker) {
          this.toast('🔒 Locked. Its code is written in UV ink somewhere — shine UV (L / UV button) on the walls!');
          audio.locked(); break;
        }
        // code known: open + bonus loot (host syncs opened state)
        this.objectives.uvLockerOpened = true;
        this.world.setUvLockerOpened(true);
        const loot = ['battery', 'medkit', 'bandage'];
        let got = [];
        for (const kind of loot) if (this.invUsed() < INVENTORY_SLOTS) { this.grantItem(kind); got.push(kind); }
        this.toast('🟣 UV locker opened (' + this.world.lockerCode + ')! Loot: ' + (got.join(', ') || 'inventory full!'));
        audio.pickup();
        if (this.isHost) this.broadcastHostState(true);
        else this.net?.emit('action', { type: 'task', missionId: '__uvlocker' });
        break;
      }
      case 'revive': break; // hold-to-revive handled in update
    }
  }

  toggleDoor(doorId) {
    const door = this.world.doors.find(d => d.id === doorId);
    if (!door) return;
    door.target = door.target > 0.5 ? 0 : 1;
    this.objectives.doors[doorId] = door.target;
    audio.door(door.target > 0.5);
    if (this.isHost) this.monsterAI.hearNoise(door.x, door.z, 0.45);
    this.broadcastHostState();
  }

  applyPush(itemId, dx, dz) {
    if (this.world.pushFurniture(itemId, dx, dz)) {
      const it = this.world.pushables.find(x => x.id === itemId);
      this.objectives.pushed[itemId] = { x: it.x, z: it.z };
      this.broadcastHostState();
    }
  }
  applyPickup(itemId, pickerId, slotsUsed = 0) {
    const pre = this.world.itemMeshes.get(itemId);
    if (pre && !pre.taken && pre.type !== 'key' && pre.type !== 'radio' && pickerId !== this.myId && slotsUsed >= INVENTORY_SLOTS) {
      this.net?.emit('action', { type: 'pickupDenied', to: pickerId });
      return;
    }
    const item = this.world.itemMeshes.get(itemId);
    if (!item || item.taken) return;
    this.world.takeItem(itemId);
    this.objectives.takenItems.push(itemId);
    if (item.type === 'key') this.objectives.keysCollected++;
    if (pickerId === this.myId) this.grantItem(item.type);
    else this.net?.emit('action', { type: 'pickup', confirmed: true, itemId, itemType: item.type, to: pickerId });
    this.broadcastHostState();
  }
  grantItem(type) {
    const p = this.player;
    if (type === 'key') { this.stats.keys++; this.toast(`${this.map.puzzle === 'sequence' ? 'Fuse' : 'Key'} collected (${this.objectives.keysCollected}/${this.objectives.keysNeeded})`); }
    if (type === 'battery') { p.inv.battery++; this.taskDone('batteries'); this.toast('🔋 Spare battery in inventory. Press R to swap when low.'); }
    if (type === 'medkit') { p.medkits++; p.inv.medkit = p.medkits; this.toast('Medkit picked up. Press H to heal.'); }
    if (type === 'bandage') { p.inv.bandage++; this.toast('🩹 Bandage picked up. Press B to treat injury.'); }
    if (type === 'bottle') { p.inv.bottle++; this.toast('🍾 Noise bottle picked up. Press G to throw & distract.'); }
    if (type === 'plank') { p.inv.plank++; this.toast('🪵 Plank picked up. Press V at a door to barricade.'); }
    if (type === 'cure') { p.inv.cure = (p.inv.cure || 0) + 1; this.toast('💉 Cure picked up.'); }
    if (type === 'radio') { this.onRadioPart?.(); }
    audio.pickup();
  }

  nextEndlessRound() {
    const o = this.objectives;
    o.round++; o.score += 300 + Math.ceil(o.timer);
    o.keysCollected = 0; o.puzzleSolved = false; o.escapeUnlocked = false;
    o.takenItems = o.takenItems.filter(id => !id.startsWith('key'));
    o.timer = Math.max(180, this.map.time - o.round * 25);
    this.world.resetItems();
    for (const id of o.takenItems) this.world.takeItem(id);
    this.world.setEscapeUnlocked(false);
    this.monsterAI.speedMul *= 1.12;
    if (this.monster2AI) this.monster2AI.speedMul *= 1.12;
    this.stats.round = o.round; this.stats.score = o.score;
    audio.sting(true);
    this.toast(`♾️ Round ${o.round}! Faster monster, less time. Score ${o.score}`);
    this.broadcastHostState();
  }
  solvePuzzle() {
    if (this.objectives.puzzleSolved) return;
    this.objectives.puzzleSolved = true;
    if (this.modeId === 'lastsignal' && this.objectives.signalPhase < 2) {
      this.objectives.signalPhase = 2; this.objectives.defendTimer = 60;
      this.objectives.puzzleSolved = false;
      audio.sting(true);
      this.toast('📡 SIGNAL SENT! Defend the transmitter for 60 seconds!');
      this.broadcastHostState();
      return;
    }
    this.objectives.escapeUnlocked = true;
    this.world.setEscapeUnlocked(true);
    audio.sting(true);
    this.toast('⚡ Puzzle solved! The escape door is UNLOCKED. RUN!');
    this.broadcastHostState();
  }

  escapeSelf() {
    const p = this.player;
    if (p.escaped) return;
    p.escaped = true; this.stats.escaped = true;
    audio.sting(true);
    this.toast('🎉 You escaped! Waiting for your team…');
    this.net?.emit('action', { type: 'escape' });
    this.sendPlayerState();
    if (!this.net || this.players.filter(pl => pl.role !== 'monster').length <= 1) this.endMatch('escaped');
    else if (this.isHost) this.checkEndConditions();
  }

  takeDamage(amount) {
    const p = this.player;
    if (this.cctvActive) { this.closeCCTV(); this.toast('📹 CCTV cut — IT FOUND YOU!'); }
    if (p.dead || p.escaped || p.downed || this.isMonster || p.infected) return;
    if (this.modeId === 'training') { audio.hurt(); this.toast('🎓 Training: that would have hurt! Monster behaviour learned.'); p.sanity = Math.max(20, p.sanity - 10); return; }
    p.health -= amount;
    p.injury = Math.min(100, p.injury + amount * 0.9);
    p.sanity = Math.max(0, p.sanity - 22);
    p.lastDamageAt = this.elapsed;
    audio.hurt(); audio.jumpScare();
    this.callbacks.onDamage?.();
    if (p.health <= 0) {
      p.health = 0; p.downed = true; p.bleed = 60; p.hidden = false;
      const solo = !this.net || this.players.filter(pl => pl.role !== 'monster').length <= 1;
      if (solo && !p.selfReviveUsed) {
        this.toast('You are down! Dragging yourself up… (one self-revive)');
        setTimeout(() => {
          if (!this.destroyed && p.downed && !p.dead) {
            p.selfReviveUsed = true; p.downed = false; p.health = 45;
            this.toast('You got back up. Find a medkit!');
          }
        }, 6000);
      } else {
        this.toast(solo ? 'You are down with no revive left…' : 'You are DOWN! A teammate must revive you.');
        if (solo) setTimeout(() => { if (!this.destroyed && p.downed) { p.dead = true; this.endMatch('caught'); } }, 5000);
      }
      this.net?.emit('action', { type: 'downed' });
      this.sendPlayerState();
      if (this.modeId === 'infection' && !solo) {
        setTimeout(() => { if (!this.destroyed && p.downed && !p.dead) this.turnInfected(); }, 8000);
        this.toast('🦠 Infection spreading… a cure vial can still save you!');
      }
      if (this.modeId === 'infection' && solo) {
        p.infectTimer = 75;
        this.toast('🦠 You are infected! Escape or find a cure within 75s!');
      }
      if (this.isHost) this.checkEndConditions();
    }
  }

  turnInfected() {
    const p = this.player;
    p.infected = true; p.downed = false; p.dead = false; p.health = 80; p.injury = 0; p.flashlight = false;
    this.stats.infected = true;
    audio.jumpScare();
    this.toast('🦠 YOU TURNED. Hunt your former teammates. (Cure vial + U can save you)');
    this.net?.emit('action', { type: 'infect', targetId: this.myId });
    this.sendPlayerState();
  }
  useCure() {
    const p = this.player;
    if ((p.inv.cure || 0) <= 0) { this.toast('No cure vials.'); return; }
    // cure nearby infected teammate first, else self
    for (const r of this.remotes.values()) {
      if (r.infected && Math.hypot(r.x - p.x, r.z - p.z) < 3) {
        p.inv.cure--;
        this.net?.emit('action', { type: 'cure', targetId: r.id });
        this.toast('💉 Cure used on ' + r.name + '!');
        audio.pickup(); return;
      }
    }
    if (p.infected || p.infectTimer > 0) {
      p.inv.cure--; p.infected = false; p.infectTimer = 0; p.health = Math.max(p.health, 55);
      this.toast('💉 Cured! You are human again.');
      audio.pickup(); this.sendPlayerState();
    } else this.toast('No infection to cure nearby.');
  }
  voteOrSabotage() {
    const p = this.player;
    if (this.modeId !== 'betrayal' || p.dead || p.escaped) { this.toast('Voting is only in Betrayal Night.'); return; }
    if (this.isTraitor) {
      const door = this.nearestDoor(4);
      const nearPuzzle = Math.hypot(this.world.puzzlePos.x - p.x, this.world.puzzlePos.z - p.z) < 4;
      if (nearPuzzle && this.objectives.keysCollected > 0) {
        this.net?.emit('action', { type: 'sabotage', kind: 'keys' });
        if (this.isHost) this.applySabotage('keys');
        this.toast('🗡️ Sabotage: a key has gone missing…');
      } else if (door) {
        this.net?.emit('action', { type: 'sabotage', kind: 'door', doorId: door.id });
        if (this.isHost) this.applySabotage('door', door.id);
        this.toast('🗡️ Sabotage: door opened for the monster.');
      } else this.toast('🗡️ Sabotage near a door or the puzzle terminal (T).');
      return;
    }
    // cycle vote target
    const candidates = this.companions.length
      ? this.companions.filter(c => !c.out).map(c => ({ id: c.id, name: c.name }))
      : this.players.filter(pl => pl.id !== this.myId && pl.role !== 'monster').map(pl => ({ id: pl.id, name: pl.name }));
    if (!candidates.length) { this.toast('Nobody to vote for.'); return; }
    const idx = candidates.findIndex(c => c.id === p.voteTarget);
    const next = candidates[(idx + 1) % candidates.length];
    p.voteTarget = next.id;
    this.toast(`🗳️ Vote: ${next.name} — press T again to change, Y to confirm.`);
    this.awaitVoteConfirm = true;
  }
  confirmVote() {
    const p = this.player;
    if (!p.voteTarget) return;
    const target = p.voteTarget; p.voteTarget = null; this.awaitVoteConfirm = false;
    if (this.companions.length) {
      const c = this.companions.find(x => x.id === target);
      if (!c) return;
      c.out = true; c.mesh.visible = false;
      if (this.companions.indexOf(c) === this.traitorNpc) {
        this.objectives.traitorOut = true;
        this.toast(`✅ ${c.name} WAS the traitor! Sabotage stops. Now escape!`);
        audio.sting(true);
      } else this.toast(`😔 ${c.name} was innocent and left. The traitor is still here…`);
      return;
    }
    this.net?.emit('action', { type: 'vote', targetId: target });
    if (this.isHost) this.applyVote(this.myId, target);
    this.toast('🗳️ Vote cast.');
  }
  applyVote(voterId, targetId) {
    this.objectives.votes[voterId] = targetId;
    const counts = {};
    for (const t of Object.values(this.objectives.votes)) counts[t] = (counts[t] || 0) + 1;
    const alive = this.players.filter(pl => pl.role !== 'monster').length;
    for (const [tid, n] of Object.entries(counts)) {
      if (n > alive / 2) {
        if (tid === this.traitorId) {
          this.objectives.traitorOut = true;
          this.toast('✅ The traitor was voted out! Sabotage stops.');
          this.net?.emit('action', { type: 'traitorReveal', to: tid, votedOut: true });
          if (tid === this.myId) { this.isTraitor = false; this.player.spectator = true; }
        } else this.toast('😔 An innocent was voted out… the traitor smiles.');
        this.objectives.votes = {};
        this.broadcastHostState();
      }
    }
  }
  applySabotage(kind, doorId) {
    this.objectives.sabotages++;
    if (kind === 'keys' && this.objectives.keysCollected > 0) {
      this.objectives.keysCollected--;
      const idx = this.objectives.takenItems.findIndex(id => id.startsWith('key'));
      if (idx >= 0) { const [id] = this.objectives.takenItems.splice(idx, 1); const it = this.world.itemMeshes.get(id); if (it) { it.taken = false; it.mesh.visible = true; it.glow.visible = true; } }
      this.toast('⚠️ A key has gone missing! Someone sabotaged you…');
    }
    if (kind === 'door' && doorId) {
      const door = this.world.doors.find(d => d.id === doorId);
      if (door) { door.target = 1; this.objectives.doors[doorId] = 1; this.world.setBarricade(doorId, 0); this.objectives.barricades[doorId] = 0; }
      this.toast('⚠️ A door opened by itself… sabotage?');
    }
    audio.growl(10, 0);
    this.broadcastHostState();
  }
  reviveSelf(sanityBonus = 0) {
    const p = this.player;
    if (!p.downed) return;
    p.downed = false; p.health = 50; p.bleed = 60;
    if (sanityBonus > 0) p.sanity = Math.min(100, p.sanity + sanityBonus);
    audio.pickup(); this.toast('A teammate revived you!' + (sanityBonus ? ' (+sanity)' : ''));
  }

  // ---- Networking ----
  sendPlayerState() {
    if (!this.net) return;
    const p = this.player;
    const sig = [p.x.toFixed(1), p.z.toFixed(1), p.yaw.toFixed(2), p.health | 0, p.flashlight, p.uv, p.hidden, p.downed, p.infected].join('|');
    const nowMs = performance.now();
    if (sig === this.lastSentSig && nowMs - (this.lastSentAt || 0) < 500) return;
    this.lastSentSig = sig; this.lastSentAt = nowMs;
    this.net.emit('playerState', {
      x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(3),
      crouch: p.crouch, hidden: p.hidden, downed: p.downed, escaped: p.escaped, dead: p.dead,
      flashlight: p.flashlight, moving: p.moving, running: p.running, health: Math.round(p.health),
      noise: +p.noise.toFixed(2), hideSpotId: p.hideSpotId, sanity: Math.round(p.sanity), injury: Math.round(p.injury), infected: p.infected, look: this.look, uv: p.uv, perks: this.perks,
    });
  }
  broadcastHostState(force = false) {
    if (!this.isHost || !this.net) return;
    const now = performance.now();
    if (!force && now - this._lastHostAt < 120) return; // max ~8Hz (was per-frame in some modes)
    this._lastHostAt = now;
    this.net.emit('hostState', {
      monster: this.monsterPlayer ? null : this.monsterAI.serialize(),
      monster2: this.monster2AI ? this.monster2AI.serialize() : null,
      objectives: { ...this.objectives },
    });
  }
  handlePlayerState(s) {
    const r = this.remotes.get(s.id);
    if (!r) return;
    Object.assign(r, { tx: s.x, tz: s.z, ty: s.y || 0, tyaw: s.yaw, crouch: s.crouch, hidden: s.hidden, downed: s.downed, escaped: s.escaped, dead: s.dead, flashlight: s.flashlight, moving: s.moving, running: s.running, health: s.health, noise: s.noise || 0, hideSpotId: s.hideSpotId || null, sanity: s.sanity ?? 100, injury: s.injury || 0, spectator: !!s.spectator, infected: !!s.infected, emote: s.emote || 0, emoteAt: s.emoteAt || 0, look: s.look || r.look || null, uv: !!s.uv, perks: Array.isArray(s.perks) ? s.perks : (r.perks || []) });
    if (this.isHost) this.checkEndConditions();
  }
  applyHostState(s) {
    if (!s) return;
    if (s.monster && !this.monsterPlayer) this.monsterAI.applyState(s.monster);
    if (s.monster2 && this.monster2AI) this.monster2AI.applyState(s.monster2);
    if (s.objectives) {
      const prevUnlocked = this.objectives.escapeUnlocked;
      this.objectives = { ...this.objectives, ...s.objectives };
      for (const id of this.objectives.takenItems || []) this.world.takeItem(id);
      for (const [doorId, hp] of Object.entries(this.objectives.barricades || {})) this.world.setBarricade(doorId, hp);
      if (this.objectives.weather && this.world.weather !== this.objectives.weather) this.applyWeather(this.objectives.weather);
      if (typeof this.objectives.power === 'boolean' && this.world.power !== this.objectives.power) this.world.setPower(this.objectives.power);
      for (const cid of this.objectives.openedCabinets || []) { const c = this.world.cabinets?.find(x => x.id === cid); if (c) c.opened = true; }
      if (this.objectives.uvLockerOpened) this.world.setUvLockerOpened(true);
      for (const [pid, pos] of Object.entries(this.objectives.pushed || {})) {
        const it = this.world.pushables?.find(x => x.id === pid);
        if (it && (it.x !== pos.x || it.z !== pos.z)) this.world.pushFurniture(pid, pos.x - it.x, pos.z - it.z);
      }
      for (const [doorId, target] of Object.entries(this.objectives.doors || {})) {
        const door = this.world.doors.find(d => d.id === doorId);
        if (door) door.target = target;
      }
      this.world.setEscapeUnlocked(this.objectives.escapeUnlocked);
      if (!prevUnlocked && this.objectives.escapeUnlocked) { audio.sting(true); this.toast('⚡ Escape door UNLOCKED! RUN!'); }
      if (this.objectives.ended && !this.endFired) this.finishFromHost();
    }
  }
  handleAction(a) {
    if (!a || this.destroyed) return;
    switch (a.type) {
      case 'pickup':
        if (a.confirmed) {
          this.world.takeItem(a.itemId);
          if (a.to === this.myId) this.grantItem(a.itemType);
        } else if (this.isHost) this.applyPickup(a.itemId, a.from, a.slotsUsed || 0);
        break;
      case 'door':
        if (this.isHost) this.toggleDoor(a.doorId);
        else audio.door(true);
        break;
      case 'puzzleSolved':
        if (this.isHost) this.solvePuzzle();
        break;
      case 'revive':
        if (a.targetId === this.myId) this.reviveSelf(Math.max(0, Math.min(40, a.sanityBonus || 0)));
        break;
      case 'ping':
        this.addPing({ kind: a.kind, x: a.x, z: a.z, fromName: a.fromName });
        break;
      case 'radio':
        audio.radioStatic(0.6);
        this.toast('📻 ' + (a.fromName || 'Teammate') + ': ' + a.msg);
        this.callbacks.onChat?.({ name: '📻 ' + (a.fromName || ''), text: a.msg });
        break;
      case 'emote': {
        const r = this.remotes.get(a.from); if (r) { r.emote = a.emote; r.emoteAt = this.elapsed; }
        audio.emote(a.emote || 0);
        this.toast(EMOTES[a.emote]?.icon + ' ' + (a.fromName || 'Teammate') + ' ' + (EMOTES[a.emote]?.name || 'emotes'));
        break;
      }
      case 'task':
        if (this.isHost && a.missionId === '__power' && !this.objectives.power) {
          this.objectives.power = true; this.world.setPower(true);
          this.toast('💡 Teammate restored power!'); this.broadcastHostState(true);
        } else if (this.isHost && a.missionId === '__uvlocker' && !this.objectives.uvLockerOpened) {
          this.objectives.uvLockerOpened = true; this.world.setUvLockerOpened(true);
          this.toast('🟣 A teammate opened the UV loot locker!'); this.broadcastHostState(true);
        } else if (this.isHost && String(a.missionId || '').startsWith('__cabinet:')) {
          const cid = a.missionId.slice(10);
          if (!this.objectives.openedCabinets.includes(cid)) this.objectives.openedCabinets.push(cid);
          this.broadcastHostState();
        }
        break;
      case 'uvSlow': // host validates sender UV beam before slowing The Shadow
        if (this.isHost) this.hostUvSlow(a.from, a.which);
        break;
      case 'monsterHit':
        if (a.targetId === this.myId) this.takeDamage(a.infection ? 55 : 40);
        break;
      case 'escape':
        this.toast(`${a.fromName || 'A teammate'} escaped!`);
        if (this.isHost) setTimeout(() => this.checkEndConditions(), 300);
        break;
      case 'downed':
        this.toast(`${a.fromName || 'A teammate'} is DOWN! Revive them!`);
        audio.growl(8, 0);
        if (this.isHost) setTimeout(() => this.checkEndConditions(), 300);
        break;
      case 'fakeSound':
        audio.whisper(Math.random() < 0.5 ? -0.9 : 0.9);
        break;
      case 'noise':
        if (this.isHost) this.monsterAI.hearNoise(a.x, a.z, a.loud || 1);
        audio.bottleBreak(0);
        break;
      case 'barricade':
        if (this.isHost) this.setBarricade(a.doorId, a.hp);
        else this.world.setBarricade(a.doorId, a.hp);
        audio.barricade();
        break;
      case 'push':
        if (this.isHost) this.applyPush(a.itemId, a.dx, a.dz);
        break;
      case 'rescue':
        if (this.isHost && this.objectives.npc) { this.objectives.npc.state = 'following'; this.broadcastHostState(); }
        this.toast('🆘 Injured survivor is being escorted!');
        break;
      case 'infect':
        if (a.targetId === this.myId && !this.player.infected) this.turnInfected();
        else this.toast('🦠 ' + (a.fromName || 'A teammate') + ' turned infected!');
        break;
      case 'cure':
        if (a.targetId === this.myId) { this.player.infected = false; this.player.infectTimer = 0; this.player.health = Math.max(this.player.health, 55); this.toast('💉 A teammate cured you!'); this.sendPlayerState(); }
        break;
      case 'vote':
        if (this.isHost) this.applyVote(a.from, a.targetId);
        break;
      case 'sabotage':
        if (this.isHost) this.applySabotage(a.kind, a.doorId);
        break;
      case 'traitorReveal':
        if (a.to === this.myId && a.votedOut) { this.isTraitor = false; this.player.spectator = true; this.toast('🗳️ You were voted out. Spectating.'); }
        else if (a.to === this.myId) this.becomeTraitor();
        break;
      case 'pickupDenied':
        if (a.to === this.myId) this.toast('🎒 Inventory full — item left behind.');
        break;
    }
  }

  uvBeamHits(x, z, yaw, ai) {
    if (!ai || ai.def.id !== 'shadow') return false;
    const dx = ai.pos.x - x, dz = ai.pos.z - z, dist = Math.hypot(dx, dz);
    if (dist > 18 || dist < 0.1) return false;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    return (fx * dx + fz * dz) / dist > 0.86 && !this.world.losBlocked(x, z, ai.pos.x, ai.pos.z);
  }
  applyUvSlowFx(ai) {
    audio.uvSizzle();
    const spr = glowSprite(0xb26bff, 3.2, 0.85);
    spr.position.set(ai.pos.x, 1.5, ai.pos.z);
    this.scene.add(spr);
    this.uvFx.push({ mesh: spr, until: this.elapsed + 1.1 });
    this.toast('🟣 UV burns The Shadow — it recoils and slows!');
  }
  hostUvSlow(fromId, which) {
    const ai = which === 1 ? this.monster2AI : this.monsterAI;
    if (!ai || ai.def.id !== 'shadow' || ai.uvCooldown > 0) return;
    const r = this.remotes.get(fromId);
    if (!r || !r.uv || r.downed || r.dead || r.escaped) return; // must really have UV on
    if (this.uvBeamHits(r.x, r.z, r.yaw, ai) && ai.applyUvSlow()) {
      this.applyUvSlowFx(ai); this.broadcastHostState(true);
    }
  }
  checkUvSlow() { // local player beam -> solo/host apply, co-op ask host
    const p = this.player;
    if (!p.uv || !p.flashlight || this.isMonster || p.downed || p.dead) return;
    const ais = [this.monsterAI, this.monster2AI];
    for (let i = 0; i < 2; i++) {
      const ai = ais[i];
      if (!ai || ai.def.id !== 'shadow') continue;
      if (!this.uvBeamHits(p.x, p.z, p.yaw, ai)) continue;
      if (this.isHost) { if (ai.applyUvSlow()) { this.applyUvSlowFx(ai); this.broadcastHostState(true); } }
      else if (!this._uvAskAt || this.elapsed - this._uvAskAt > 3) {
        this._uvAskAt = this.elapsed;
        this.net?.emit('action', { type: 'uvSlow', which: i });
      }
    }
  }
  survivorStates() {
    const list = [];
    if (!this.isMonster) list.push({ id: this.myId, escaped: this.player.escaped, dead: this.player.dead, downed: this.player.downed });
    for (const r of this.remotes.values()) if (r.role !== 'monster') list.push(r);
    return list;
  }
  checkEndConditions() {
    if (!this.isHost || this.objectives.ended) return;
    const surv = this.survivorStates();
    if (!surv.length) return;
    const active = surv.filter(s => !s.escaped && !s.dead && !s.downed);
    const downed = surv.filter(s => s.downed && !s.dead);
    if (active.length === 0 && downed.length === 0) {
      this.endMatch(surv.some(s => s.escaped) ? 'escaped' : 'caught');
    } else if (active.length === 0 && downed.length > 0 && !this.monsterPlayer) {
      // everyone down with AI monster: no one can revive
      this.endMatch(surv.some(s => s.escaped) ? 'escaped' : 'caught');
    }
  }
  endMatch(reason) {
    if (this.objectives.ended) return;
    this.objectives.ended = true;
    this.objectives.endReason = reason;
    this.broadcastHostState(true);
    this.finishFromHost();
  }
  finishFromHost() {
    if (this.endFired) return;
    this.endFired = true;
    const reason = this.objectives.endReason || 'time';
    const survived = Math.round(this.elapsed);
    this.stats.survived = survived;
    let xp = 0;
    if (this.isMonster) {
      const surv = this.survivorStates();
      xp = 40 + this.stats.downs * 35 + (reason !== 'escaped' ? 80 : 0);
    } else {
      xp = 30 + (this.objectives.score || 0) / 4 + this.stats.keys * 25 + this.stats.revives * 40 + (this.stats.puzzle ? 50 : 0) +
        (this.stats.escaped ? 150 : 0) + Math.min(60, Math.floor(survived / 10));
    }
    audio.setTension(0);
    audio.sting(this.isMonster ? reason !== 'escaped' : this.stats.escaped);
    this.unlockPointer();
    this.callbacks.onEnd?.({ reason, xp, stats: { ...this.stats }, escaped: this.stats.escaped, isMonster: this.isMonster, replay: this.replay });
  }

  objectiveText() {
    const o = this.objectives;
    if (this.isMonster) return 'Hunt the survivors before they escape!';
    if (this.player.escaped) return 'You escaped! Waiting for your team…';
    if (this.player.dead) return 'You were caught. Spectating…';
    if (this.player.downed) return 'DOWN! Wait for a teammate to revive you.';
    const mt = this.modeObjectiveText(); if (mt) return mt;
    if (o.escapeUnlocked) return '🏃 ESCAPE! Reach the green door!';
    if (o.keysCollected < o.keysNeeded) return `Find ${this.map.puzzle === 'sequence' ? 'fuses' : 'keys'}: ${o.keysCollected}/${o.keysNeeded}`;
    return `Solve the ${this.map.puzzleName} (marked terminal)`;
  }

  updatePlayer(dt) {
    const p = this.player;
    if (this.isSpectator || p.spectator || p.dead) {
      // free-cam / follow cam
      const k = this.keys;
      if (this.followId && this.remotes.has(this.followId) && !k.KeyW && !k.KeyA && !k.KeyS && !k.KeyD) {
        const r = this.remotes.get(this.followId);
        p.x = r.x + Math.sin(r.yaw) * 4; p.z = r.z + Math.cos(r.yaw) * 4; p.yaw = r.yaw; p.y = 1.2;
      } else {
        if (k.KeyW || k.ArrowUp) { p.x -= Math.sin(p.yaw) * 9 * dt; p.z -= Math.cos(p.yaw) * 9 * dt; }
        if (k.KeyS || k.ArrowDown) { p.x += Math.sin(p.yaw) * 9 * dt; p.z += Math.cos(p.yaw) * 9 * dt; }
        if (k.KeyA) { p.x -= Math.cos(p.yaw) * 9 * dt; p.z += Math.sin(p.yaw) * 9 * dt; }
        if (k.KeyD) { p.x += Math.cos(p.yaw) * 9 * dt; p.z -= Math.sin(p.yaw) * 9 * dt; }
        if (k.Space) p.y = Math.min(8, p.y + 5 * dt);
        if (k.KeyC) p.y = Math.max(0, p.y - 5 * dt);
        p.x += this.touch.joyX * 7 * dt; p.z += this.touch.joyY * 7 * dt;
      }
      p.moving = false; p.noise = 0;
      return;
    }
    p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    if (p.dead || p.escaped) { p.moving = false; return; }
    const k = this.keys;
    let ix = 0, iz = 0;
    if (this.inputEnabled && !this.cctvActive) { // CCTV: locked in place, vulnerable
      if (k.KeyW || k.ArrowUp) iz -= 1;
      if (k.KeyS || k.ArrowDown) iz += 1;
      if (k.KeyA || k.ArrowLeft) ix -= 1;
      if (k.KeyD || k.ArrowRight) ix += 1;
      ix += this.touch.joyX; iz += this.touch.joyY;
    }
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    p.crouch = !p.downed && (!!k.KeyC || !!k.ControlLeft || !!this.touch.crouch);
    const wantRun = (!!k.ShiftLeft || !!k.ShiftRight || this.touch.run) && !p.crouch && !p.hidden;
    p.running = wantRun && len > 0.1 && p.stamina > 1 && !p.downed && p.injury < 85;
    if (p.running) p.stamina = Math.max(0, p.stamina - dt * (22 + p.injury * 0.25) / (this.survivorDef?.stamina || 1));
    else p.stamina = Math.min(100, p.stamina + dt * (len > 0.1 ? 10 : 16));

    let speed = p.downed ? 1.1 : p.crouch ? 2.2 : p.running ? (this.isMonster ? 6.4 : 6.8) : (this.isMonster ? 4.6 : 4.2);
    if (!this.isMonster) speed *= 1 - (p.injury / 100) * 0.38; // limp
    if (p.infected) speed = Math.max(speed, 5.6);
    speed *= this.survivorDef?.speed || 1;
    if (p.sanity < 30) speed *= 0.92; // low sanity: slower, shaky
    if (p.hidden) speed = 0;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    // forward = (-sin, -cos), right = (cos, -sin)
    const vx = (-sin * -iz + cos * ix) * speed;
    const vz = (-cos * -iz + -sin * ix) * speed;
    p.moving = len > 0.12 && !p.hidden;
    if (p.moving) {
      p.x += vx * dt; p.z += vz * dt;
      const pos = { x: p.x, z: p.z };
      this.world.collide(pos, 0.42);
      p.x = pos.x; p.z = pos.z;
      p.stepAcc += speed * dt;
      const stride = p.running ? 3.1 : 2.3;
      if (p.stepAcc > stride && p.y <= 0) { p.stepAcc = 0; audio.footstep(p.running, p.crouch); }
    }
    // jump / gravity
    if (p.y > 0 || p.vy > 0) {
      p.y += p.vy * dt; p.vy -= 12.5 * dt;
      if (p.y <= 0) { p.y = 0; p.vy = 0; }
    }
    // flashlight battery (tiers: bright >40, dim 15-40, flicker <15)
    if (p.flashlight && !this.isMonster) {
      // UV drains 2x; Battery Saver perk cuts all drain by 40%
      p.battery = Math.max(0, p.battery - dt * (100 / 210) * (p.uv ? 2 : 1) * (this.hasPerk('battery') ? 0.6 : 1));
      if (p.battery <= 0) { p.flashlight = false; p.uv = false; this.toast('Flashlight died! Press R to swap a spare battery.'); }
    }
    // random flashlight malfunction (more likely low battery / rain)
    if (!this.isMonster && !p.dead && !p.escaped) {
      if (p.torchMalfunction > 0) p.torchMalfunction -= dt;
      else if (p.flashlight) {
        p.torchMalTimer -= dt * (p.battery < 30 ? 2.2 : 1) * (this.map.weather === 'rain' ? 1.5 : 1);
        if (p.torchMalTimer <= 0) {
          p.torchMalTimer = 22 + Math.random() * 38;
          p.torchMalfunction = 1.2 + Math.random() * 2;
          audio.shake(); this.toast('🔦 Flashlight malfunction! Tap LIGHT / F to shake it!');
        }
      }
    }
    // noise level feeds monster hearing + HUD
    p.noisePulse = Math.max(0, p.noisePulse - dt * 1.4);
    const baseNoise = p.hidden ? 0.02 : p.moving ? (p.running ? 0.9 : p.crouch ? 0.12 : 0.45) : 0.04;
    p.noise = Math.min(1, Math.max(baseNoise, p.noisePulse) * (this.survivorDef?.quiet || 1) * (this.hasPerk('quiet') ? 0.55 : 1)); // Quiet Step perk
    if (p.y > 0.25) p.noise = Math.max(p.noise, 0.55); // jumping is loud
    // sanity: darkness / monster proximity / staring drains; light + teammates restore
    if (!this.isMonster && !p.dead && !p.escaped) {
      const mp0 = this.monsterPos();
      const mDist = Math.hypot(mp0.x - p.x, mp0.z - p.z);
      let dSan = 0;
      if (!p.flashlight && !p.hidden) dSan -= 1.5;
      if (p.hidden) dSan -= 1.1;
      if (mDist < 14) dSan -= (14 - mDist) * 0.55;
      if (mp0.state === 'chase' && mDist < 20) dSan -= 2.2;
      if (p.flashlight && p.battery > 15) dSan += 1.6;
      let mateNear = false;
      for (const r of this.remotes.values()) if (r.role !== 'monster' && !r.dead && Math.hypot(r.x - p.x, r.z - p.z) < 9) mateNear = true;
      if (mateNear) dSan += 2.4;
      p.sanity = clamp(p.sanity + dSan * dt * (dSan < 0 ? (this.survivorDef?.sanity || 1) : 1), 0, 100);
      if (p.sanity < 35) {
        p.whisperTimer -= dt;
        if (p.whisperTimer <= 0) { p.whisperTimer = 5 + Math.random() * 7; audio.whisper(Math.random() < .5 ? -0.8 : 0.8); }
      }
    }
    // slow health regen up to 50
    if (!p.downed && p.health > 0 && p.health < 50 && this.elapsed - p.lastDamageAt > 12) {
      p.health = Math.min(50, p.health + dt * 2.5);
    }
    // downed bleed-out (multiplayer)
    if (p.downed && this.net && this.players.filter(pl => pl.role !== 'monster').length > 1) {
      p.bleed -= dt;
      if (p.bleed <= 0 && !p.dead) {
        p.dead = true; p.downed = false;
        this.toast('You bled out… spectating your team.');
        this.sendPlayerState();
        if (this.isHost) this.checkEndConditions();
      }
    }
    // hold-to-revive (interact scan throttled to ~12Hz, was every frame)
    this._interactTimer -= dt;
    if (this._interactTimer <= 0 || !this.currentInteract) {
      this._interactTimer = 0.08;
      this.currentInteract = this.nearestInteractable();
    }
    const it = this.currentInteract;
    if (it?.type === 'revive' && (k.KeyE || this.touchUseHeld)) {
      p.reviveProgress += dt / (this.hasPerk('revive') ? 1.8 : 3); // Fast Revive perk
      if (p.reviveProgress >= 1) {
        p.reviveProgress = 0; this.stats.revives++;
        this.net?.emit('action', { type: 'revive', targetId: it.target.id, sanityBonus: this.hasPerk('revive') ? 25 : 0 });
        this.toast('Teammate revived! +XP');
        audio.pickup();
      }
    } else p.reviveProgress = Math.max(0, p.reviveProgress - dt * 2);
  }

  monsterPos() {
    if (this.monsterPlayer) {
      if (this.isMonster) return { x: this.player.x, z: this.player.z, yaw: this.player.yaw, state: 'chase', speed: this.player.moving ? 1 : 0 };
      const r = this.remotes.get(this.monsterPlayer.id);
      return r ? { x: r.x, z: r.z, yaw: r.yaw, state: 'chase', speed: r.moving ? 1 : 0 } : { x: 0, z: 0, yaw: 0, state: 'patrol', speed: 0 };
    }
    const ai = this.monsterAI;
    return { x: ai.pos.x, z: ai.pos.z, yaw: ai.yaw, state: ai.state, speed: ai.speedFactor, frozen: ai.frozen, detection: ai.detection, silent: ai.silent };
  }

  updateMonster(dt) {
    if (this.isHost && !this.monsterPlayer && !this.objectives.ended) {
      const playersForAI = [];
      if (!this.isMonster) playersForAI.push({ id: this.myId, ...this.player });
      for (const r of this.remotes.values()) {
        if (r.role !== 'monster') playersForAI.push({ id: r.id, x: r.x, z: r.z, yaw: r.yaw, crouch: r.crouch, hidden: r.hidden, hideSpotId: r.hideSpotId, noise: r.noise, running: r.running, moving: r.moving, flashlight: r.flashlight, downed: r.downed, dead: r.dead, escaped: r.escaped });
      }
      const victim = this.monsterAI.update(dt, playersForAI);
      if (this.monster2AI) {
        const v2 = this.monster2AI.update(dt, playersForAI);
        if (v2) {
          if (v2.id === this.myId) this.takeDamage(30);
          else this.net?.emit('action', { type: 'monsterHit', targetId: v2.id });
        }
      }
      for (const door of this.world.doors) {
        const dDist = Math.hypot(door.x - this.monsterAI.pos.x, door.z - this.monsterAI.pos.z);
        if (door.barricadeHp > 0 && dDist < 2.1) {
          door.barricadeHp = Math.max(0, door.barricadeHp - this.difficulty.barricadeDps * dt);
          this.objectives.barricades[door.id] = Math.round(door.barricadeHp);
          if (Math.random() < dt * 2) { audio.barricade(); this.toast('🪵 It is smashing the barricade! (' + Math.ceil(door.barricadeHp) + '%)'); }
          this.world.setBarricade(door.id, door.barricadeHp);
          if (door.barricadeHp <= 0) { this.toast('💥 Barricade broken!'); audio.jumpScare(); }
          this.broadcastHostState();
        } else if (door.target < 0.5 && dDist < 1.9) {
          door.target = 1; this.objectives.doors[door.id] = 1;
          audio.door(true); this.toast('🚪 It opened a door…');
          this.broadcastHostState();
        }
      }
      for (const ev of this.monsterAI.events) {
        if (ev.type === 'fakeSound') { audio.whisper(Math.random() < 0.5 ? -0.9 : 0.9); this.net?.emit('action', { type: 'fakeSound' }); }
        if (ev.type === 'spotted' && ev.targetId === this.myId) audio.growl(6, 0);
        if (ev.type === 'ambush') { audio.jumpScare(); this.toast('‼️ AMBUSH! It was waiting for you!'); }
        if (ev.type === 'hideSeen' && ev.targetId === this.myId) this.toast('👁️ It SAW you hide — move!');
      }
      if (victim) {
        if (victim.id === this.myId) this.takeDamage(34);
        else this.net?.emit('action', { type: 'monsterHit', targetId: victim.id });
      }
    }
    const mp = this.monsterPos();
    if (this.monster2Mesh && this.monster2AI) {
      const ai2 = this.monster2AI;
      this.monster2Mesh.position.set(ai2.pos.x, 0, ai2.pos.z);
      this.monster2Mesh.rotation.y = ai2.yaw;
      animateFigure(this.monster2Mesh, this.elapsed + 2, ai2.speedFactor || 0);
    }
    if (!this.isMonster) {
      this.monsterMesh.position.set(mp.x, 0, mp.z);
      this.monsterMesh.rotation.y = mp.yaw;
      animateFigure(this.monsterMesh, this.elapsed, mp.speed || 0);
      // Shadow visibility: revealed by flashlight beam / closeness
      const p = this.player;
      const dist = Math.hypot(mp.x - p.x, mp.z - p.z);
      if (this.monsterDef.id === 'shadow') {
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
        const dot = dist > 0.1 ? (fx * (mp.x - p.x) + fz * (mp.z - p.z)) / dist : 0;
        const revealed = (p.flashlight && dot > 0.82 && dist < 20) || dist < 3;
        const target = this.cctvActive ? 0.9 : revealed ? 1 : 0.06; // CCTV night vision sees it
        const mat = this.monsterMesh.userData.mat;
        if (mat) { mat.transparent = true; mat.opacity += (target - mat.opacity) * Math.min(1, dt * 6); }
      }
      // audio: tension, heartbeat, breathing/growls
      const danger = clamp(1 - dist / 26, 0, 1) * (mp.state === 'chase' ? 1 : 0.55);
      audio.setTension(this.objectives.ended ? 0 : danger);
      // v2.7 audio occlusion: LOS check at 5Hz drives the monster low-pass.
      this.occlTimer -= dt;
      if (this.occlTimer <= 0) {
        this.occlTimer = 0.2;
        audio.setOcclusion(dist > 3 && this.world.losBlocked(p.x, p.z, mp.x, mp.z) ? 1 : 0);
      }
      // monster footsteps (occluded bus), rate by chase/patrol
      this.monStepTimer -= dt;
      if (this.monStepTimer <= 0) {
        this.monStepTimer = mp.state === 'chase' ? 0.42 : 0.72;
        if ((mp.speed || 0) > 0.08 && dist < 26 && !mp.silent)
          audio.monsterFootstep(dist, clamp(Math.sin(Math.atan2(mp.x - p.x, mp.z - p.z) + p.yaw), -1, 1) * -1);
      }
      // UV slow beam + UV code reading, 6Hz
      this.uvTimer -= dt;
      if (this.uvTimer <= 0) {
        this.uvTimer = 0.16;
        this.checkUvSlow();
        if (p.uv && p.flashlight) for (const d of this.world.uvCodes) {
          if (d.seen || d.mesh.material.opacity < 0.45) continue;
          if (Math.hypot(d.x - p.x, d.z - p.z) > 15) continue;
          d.seen = true;
          if (d.kind === 'locker') { this.uvKnown.locker = true; this.toast('🟣 UV code read: LOCKER ' + d.code + ' — memorised!'); }
          else if (d.kind === 'keypad') { this.uvKnown.keypad = true; this.toast('🟣 UV code read: KEYPAD ' + d.code + ' — memorised!'); }
          else this.toast('🟣 UV writing: "' + d.code + '" ' + d.label.replace(/·/g, '').trim() + '…');
          audio.pickup();
        }
      }
      audio.heartbeat(mp.silent ? danger * 0.25 : (mp.state === 'chase' ? clamp(1 - dist / 20, 0.15, 1) : danger * 0.5) * (1 + (100 - p.sanity) / 160), dt);
      this.audioTimer -= dt;
      if (this.audioTimer <= 0) {
        this.audioTimer = 2.6 + Math.random() * 2.4;
        const pan = clamp(Math.sin(Math.atan2(mp.x - p.x, mp.z - p.z) + p.yaw), -1, 1) * -1;
        if (mp.state === 'chase') audio.growl(dist, pan); else audio.breath(dist, pan);
      }
    }
    return mp;
  }

  loop() {
    if (this.destroyed) return;
    requestAnimationFrame(() => this.loop());
    try { this.frame(); }
    catch (e) { this.onFrameError(e); }
  }
  onFrameError(e) {
    const now = performance.now();
    if (now - this._errWindowAt > 10000) { this._errWindowAt = now; this._errCount = 0; }
    this._errCount++;
    const code = 'SE-' + Math.abs([...String(e?.message || e)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) % 9000 + 1000);
    console.error('[SHADOW ESCAPE ' + code + ']', e);
    if (this._errCount === 1) this.callbacks.onError?.(code, String(e?.message || e));
    if (this._errCount >= 4) { // repeated failure: recover to menu, don't freeze
      this.destroyed = true;
      this.callbacks.onFatal?.(code);
    }
  }
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;
    const p = this.player;

    if (!this.objectives.ended) {
      this.updatePlayer(dt);
      if (this.isHost) {
        this.objectives.timer -= dt;
        if (this.objectives.timer <= 0) { this.objectives.timer = 0; this.endMatch('time'); }
      }
    }
    const mp = this.updateMonster(dt);
    this.world.uvState.on = !!(p.uv && p.flashlight && !p.dead && !p.escaped);
    this.world.uvState.x = p.x; this.world.uvState.z = p.z; this.world.uvState.yaw = p.yaw;
    this.world.update(dt, this.elapsed, p);

    // camera
    const eye = (this.isSpectator || p.spectator || p.dead) ? 2.6 + p.y : p.hidden ? (p.hideSpot?.type === 'bed' ? 0.45 : 1.45) : p.downed ? 0.55 : p.crouch ? 1.05 : 1.66;
    const bob = p.moving && p.y <= 0 ? Math.sin(this.elapsed * (p.running ? 11 : 8)) * 0.035 : 0;
    this.camera.position.set(p.x, eye + p.y + bob, p.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = p.yaw;
    this.camera.rotation.x = p.pitch;
    this.camera.rotation.z = p.downed ? 0.35 : (p.sanity < 40 ? Math.sin(this.elapsed * 1.7) * 0.02 * (40 - p.sanity) / 40 : 0);
    const targetFov = p.running ? 80 : 74;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) { this.camera.fov += (targetFov - this.camera.fov) * dt * 5; this.camera.updateProjectionMatrix(); }

    // flashlight follows camera, flickers when battery low
    const flick = p.torchMalfunction > 0 ? (Math.random() < 0.55 ? 0.05 : 0.7)
      : p.battery < 15 && p.flashlight ? (Math.random() < 0.22 ? 0.2 : 0.75)
      : p.battery < 40 ? 0.82 : 1;
    if (this._uvVisual !== p.uv) { // recolour EXISTING light — no new real light
      this._uvVisual = p.uv;
      const col = p.uv ? 0x8a3ffc : torchById(this.look?.torch).color;
      this.torch.color.setHex(col);
      this.torch.angle = p.uv ? 0.5 : 0.62;
      if (this.beamCone) this.beamCone.children[0].material.color.setHex(col);
      this.fillLight.color.setHex(p.uv ? 0x9a6aff : 0xbfd4ff);
    }
    this.torch.intensity = p.flashlight && !p.dead && !p.escaped ? (p.uv ? 46 : 60) * flick : 0;
    this.torch.position.copy(this.camera.position);
    this.camera.getWorldDirection(this._dir);
    this.torch.target.position.copy(this.camera.position).addScaledVector(this._dir, 12);
    if (this.beamCone) {
      const on = p.flashlight && !p.dead && !p.escaped && flick > 0.3;
      this.beamCone.visible = on;
      if (on) {
        this.beamCone.position.copy(this.camera.position);
        this.beamCone.quaternion.copy(this.camera.quaternion);
        this.beamCone.children[0].material.opacity = 0.055 * flick * (this.hdTier >= 3 ? 1.5 : 1);
        if (this.beamDust) this.beamDust.rotation.z = this.elapsed * 0.25;
      }
    }
    this.fillLight.position.copy(this.camera.position);
    this.fillLight.intensity = this.isMonster ? 3.2 : 1.4;

    // remotes interpolation + animation
    for (const r of this.remotes.values()) {
      const lerpK = Math.min(1, dt * 10);
      r.x += (r.tx - r.x) * lerpK; r.z += (r.tz - r.z) * lerpK; r.y += ((r.ty || 0) - r.y) * lerpK;
      let dy = r.tyaw - r.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      r.yaw += dy * lerpK;
      r.animT += dt * (r.moving ? (r.running ? 1.6 : 1) : 0.25);
      r.mesh.position.set(r.x, r.y, r.z);
      r.mesh.rotation.y = r.yaw;
      r.mesh.visible = !r.hidden && !r.escaped && r.role !== 'monster';
      if (r.mesh.userData.cone) {
        r.mesh.userData.cone.visible = r.flashlight && !r.downed;
        if (r._coneUv !== r.uv) { r._coneUv = r.uv; r.mesh.userData.cone.material.color.setHex(r.uv ? 0x9a5aff : torchById(r.look?.torch).color); }
      }
      animateFigure(r.mesh, r.animT, r.moving ? (r.running ? 1.4 : 0.8) : 0, r.crouch, r.downed, r.emote ?? -1, this.elapsed - (r.emoteAt ?? -99));
    }

    // dynamic weather + electrical failures (host decides, syncs to all)
    if (this.isHost && !this.objectives.ended) {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = 45 + Math.random() * 50;
        const pool = this.map.id === 'mountain' ? ['snow','fog','storm','clear']
          : ['rain','storm','fog','clear'].includes(this.map.weather) || this.map.weather === 'rain' ? ['rain','storm','fog','clear']
          : ['clear','fog','rain'];
        const kind = pool[Math.floor(Math.random() * pool.length)];
        this.objectives.weather = kind;
        this.applyWeather(kind);
        this.broadcastHostState();
      }
      this.blackoutTimer -= dt;
      if (this.blackoutTimer <= 0 && this.objectives.power) {
        this.blackoutTimer = 70 + Math.random() * 80;
        this.objectives.power = false;
        this.world.setPower(false);
        audio.thunder(); this.toast('⚡ ELECTRICAL FAILURE! Lights out — restore power at the terminal (E).');
        this.broadcastHostState();
        setTimeout(() => {
          if (!this.destroyed && this.isHost && !this.objectives.power) {
            this.objectives.power = true; this.world.setPower(true);
            this.toast('💡 Emergency power restored.'); this.broadcastHostState();
          }
        }, 25000);
      }
    }
    if ((this.world.weather === 'storm' || this.map.weather === 'rain') && !this.objectives.ended) {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = this.world.weather === 'storm' ? 5 + Math.random() * 9 : 9 + Math.random() * 16;
        // lightning flash, thunder follows after a delay
        const prev = this.fillLight.intensity;
        this.fillLight.intensity = 14;
        setTimeout(() => { if (!this.destroyed) this.fillLight.intensity = prev; }, 130);
        setTimeout(() => audio.thunder(), 350 + Math.random() * 900);
      }
    }
    // restore power at terminal
    if (!this.objectives.power && this.currentInteract?.type === 'puzzle' && (this.keys.KeyE || this.touchUseHeld)) {
      if (this.isHost) {
        this.objectives.power = true; this.world.setPower(true);
        this.toast('💡 Power restored!'); audio.pickup(); this.broadcastHostState();
      } else this.net?.emit('action', { type: 'task', missionId: '__power' });
    }

    // replay-lite recording (2 frames/sec, capped)
    this.replayTimer -= dt;
    if (this.replayTimer <= 0 && this.replay.frames.length < 1200) {
      this.replayTimer = 0.5;
      this.replay.frames.push({
        t: +this.elapsed.toFixed(1),
        me: [+p.x.toFixed(1), +p.z.toFixed(1)],
        mon: [+mp.x.toFixed(1), +mp.z.toFixed(1)],
        others: [...this.remotes.values()].map(r => [+r.x.toFixed(1), +r.z.toFixed(1), r.role === 'monster' ? 1 : 0]),
        hp: Math.round(p.health), keys: this.objectives.keysCollected,
      });
    }
    // LOD: hide far items on every quality (0.6s cadence)
    this.lodTimer = (this.lodTimer || 0) - dt;
    if (this.lodTimer <= 0) {
      this.lodTimer = 0.6;
      const lod = (this.quality.lod || 36) + 14;
      for (const it of this.world.itemMeshes.values()) {
        if (!it.taken) { const vis = Math.hypot(it.x - p.x, it.z - p.z) < lod; it.mesh.visible = vis; if (it.glow) it.glow.visible = vis; }
      }
    }
    for (let i = this.pings.length - 1; i >= 0; i--) {
      const pg = this.pings[i];
      pg.mesh.rotation.y += dt * 2;
      pg.mesh.position.y = Math.sin(this.elapsed * 3) * 0.15;
      if (this.elapsed > pg.until) { this.scene.remove(pg.mesh); this.pings.splice(i, 1); }
    }
    // ---- mode systems ----
    if (!this.objectives.ended) {
      const o = this.objectives;
      if (this.modeId === 'nightshift' && this.isHost) {
        const hour = Math.min(3, Math.floor(this.elapsed / 75));
        if (hour !== o.hour) { o.hour = hour; this.monsterAI.speedMul *= 1.14; audio.thunder(); this.toast(`🌙 Hour ${hour + 1} of the shift… it is faster now.`); this.broadcastHostState(); }
      }
      if (this.modeId === 'lastsignal' && o.signalPhase === 0 && o.keysCollected >= o.keysNeeded) o.signalPhase = 1;
      if (this.modeId === 'lastsignal' && o.signalPhase === 2 && this.isHost) {
        const nearTerminal = Math.hypot(p.x - this.world.puzzlePos.x, p.z - this.world.puzzlePos.z) < 9 ||
          [...this.remotes.values()].some(r => Math.hypot(r.x - this.world.puzzlePos.x, r.z - this.world.puzzlePos.z) < 9);
        o.defendTimer -= dt * (nearTerminal ? 1 : 0.35);
        if (o.defendTimer <= 0) {
          o.signalPhase = 3; o.puzzleSolved = true; o.escapeUnlocked = true;
          this.world.setEscapeUnlocked(true);
          audio.sting(true); this.toast('📡 Rescue is coming — ESCAPE DOOR OPEN!');
        }
        this.broadcastHostState();
      }
      if (this.modeId === 'rescue' && o.npc) {
        if (this.isHost && o.npc.state === 'following') {
          // follow nearest living survivor
          const targets = [{ x: p.x, z: p.z }, ...[...this.remotes.values()].filter(r => !r.dead && !r.escaped).map(r => ({ x: r.x, z: r.z }))];
          targets.sort((a, b) => Math.hypot(a.x - o.npc.x, a.z - o.npc.z) - Math.hypot(b.x - o.npc.x, b.z - o.npc.z));
          const t = targets[0];
          const d = Math.hypot(t.x - o.npc.x, t.z - o.npc.z);
          const mDist = Math.hypot(mp.x - o.npc.x, mp.z - o.npc.z);
          if (d > 2.2 && mDist > 5) { o.npc.x += (t.x - o.npc.x) / d * 3.1 * dt; o.npc.z += (t.z - o.npc.z) / d * 3.1 * dt; }
          const pos = { x: o.npc.x, z: o.npc.z }; this.world.collide(pos, 0.42); o.npc.x = pos.x; o.npc.z = pos.z;
        }
        if (this.npcMesh) {
          this.npcMesh.position.set(o.npc.x, 0, o.npc.z);
          animateFigure(this.npcMesh, this.elapsed, o.npc.state === 'following' ? 0.7 : 0, false, o.npc.state === 'waiting');
          this.npcMesh.visible = o.npc.state !== 'safe';
        }
      }
      // solo betrayal companions follow + traitor sabotage
      for (const c of this.companions || []) {
        if (c.out) continue;
        const d = Math.hypot(p.x - c.x, p.z - c.z);
        if (d > 3) { c.x += (p.x - c.x) / d * 3.6 * dt; c.z += (p.z - c.z) / d * 3.6 * dt; }
        const pos = { x: c.x, z: c.z }; this.world.collide(pos, 0.42); c.x = pos.x; c.z = pos.z;
        c.mesh.position.set(c.x, 0, c.z);
        c.mesh.rotation.y = Math.atan2(-(p.x - c.x), -(p.z - c.z));
        c.animT += dt; animateFigure(c.mesh, c.animT, d > 3 ? 0.9 : 0);
        if (this.companions.indexOf(c) === this.traitorNpc && !o.traitorOut) {
          c.sabotageTimer -= dt;
          if (c.sabotageTimer <= 0) {
            c.sabotageTimer = 45 + Math.random() * 35;
            if (o.keysCollected > 0 && Math.random() < 0.6) this.applySabotage('keys');
            else { const door = this.world.doors[Math.floor(Math.random() * this.world.doors.length)]; if (door) this.applySabotage('door', door.id); }
          }
        }
      }
      if (p.infectTimer > 0 && !p.infected) {
        p.infectTimer -= dt;
        if (p.infectTimer <= 0) { p.dead = true; this.endMatch('caught'); }
      }
      if (this.modeId === 'training') { o.timer = 9999; if (p.health < 100) p.health = 100; }
    }

    // ---- v2.7 sanity hallucinations (client-only, cheap DOM, no damage) ----
    if (!this.isMonster && !p.dead && !p.escaped && this.settings.hallucinations !== false && p.sanity < 25 && !this.objectives.ended) {
      const inten = clamp((25 - p.sanity) / 25, 0, 1); // worse near 0 sanity
      this.halluTimer -= dt;
      if (this.halluTimer <= 0) {
        this.halluTimer = 7 - inten * 4.5 + Math.random() * 2;
        const pan = Math.random() < 0.5 ? -0.9 : 0.9;
        audio.fakeFootstep(pan, inten);
        setTimeout(() => { if (!this.destroyed) audio.fakeFootstep(pan * 0.7, inten); }, 380);
        if (this.elHallu) {
          this.elHallu.style.opacity = String(0.35 + inten * 0.6);
          this.elHallu.style.transform = pan < 0 ? 'scaleX(1)' : 'scaleX(-1)';
          setTimeout(() => { if (this.elHallu) this.elHallu.style.opacity = '0'; }, 260 + inten * 300);
        }
        if (inten > 0.35 && this.elStatic) {
          audio.hallucinationStatic(inten);
          this.elStatic.style.opacity = String(0.25 + inten * 0.5);
          setTimeout(() => { if (this.elStatic) this.elStatic.style.opacity = '0'; }, 220);
        }
      }
    } else if (this.elHallu && this.elHallu.style.opacity !== '0') this.elHallu.style.opacity = '0';
    // ---- v2.7 visual heartbeat (CSS edge pulse, synced to heartbeat rate) ----
    if (this.elHeart) {
      const distH = Math.hypot(mp.x - p.x, mp.z - p.z);
      const inten = (this.isMonster || p.dead || this.settings.heartbeatPulse === false || this.objectives.ended) ? 0
        : clamp(1 - distH / 22, 0, 1) * (mp.state === 'chase' ? 1 : 0.45) * (mp.silent ? 0.3 : 1);
      if (inten > 0.04) {
        const period = 1.05 - inten * 0.55; // same rate as audio heartbeat
        this.heartPhase = (this.heartPhase + dt / period) % 1;
        const wave = Math.max(0, 1 - Math.abs(this.heartPhase - 0.12) * 6) + Math.max(0, 1 - Math.abs(this.heartPhase - 0.32) * 7) * 0.6;
        const op = Math.round(inten * wave * 0.55 * 50) / 50;
        if (op !== this._heartShown) { this._heartShown = op; this.elHeart.style.opacity = String(op); }
      } else if (this._heartShown !== 0) { this._heartShown = 0; this.elHeart.style.opacity = '0'; }
    }
    // UV sizzle FX fade
    for (let i = this.uvFx.length - 1; i >= 0; i--) {
      const fx = this.uvFx[i];
      fx.mesh.material.opacity = Math.max(0, (fx.until - this.elapsed)) * 0.8;
      fx.mesh.scale.multiplyScalar(1 + dt * 1.6);
      if (this.elapsed > fx.until) { this.scene.remove(fx.mesh); this.uvFx.splice(i, 1); }
    }
    // CCTV static interference when monster nears the active camera (6Hz)
    if (this.cctvActive && this.world.cctv) {
      this.cctvTimer -= dt;
      if (this.cctvTimer <= 0) {
        this.cctvTimer = 0.16;
        const cam = this.world.cctv.cameras[this.cctvIdx];
        const dCam = Math.hypot(mp.x - cam.x, mp.z - cam.z);
        const dCam2 = this.monster2AI ? Math.hypot(this.monster2AI.pos.x - cam.x, this.monster2AI.pos.z - cam.z) : 99;
        const near = Math.min(dCam, dCam2);
        if (this.elCctvStatic) this.elCctvStatic.style.opacity = String(near < 9 ? clamp(1 - near / 9, 0.15, 0.92) : 0.06);
        if (near < 5 && Math.random() < 0.5) audio.hallucinationStatic(0.7);
      }
    }

    // networking sync
    this.syncTimer -= dt;
    if (this.net && this.syncTimer <= 0) {
      this.syncTimer = 0.08; // 12.5Hz transforms, remotes interpolate
      this.sendPlayerState();
      if (this.isHost) this.broadcastHostState();
    }

    // FPS + dynamic resolution (0.5s rolling window vs FPS target).
    // HD grain/bloom drop BEFORE resolution when struggling.
    this.fpsFrames++; this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0; this.fpsTime = 0;
      const target = this.fpsTarget;
      let changed = false;
      if (this.fps < target * 0.8 && this.dynScale > 0.5) { this.dynScale = Math.max(0.5, this.dynScale - 0.12); changed = true; }
      else if (this.fps > target * 0.96 && this.dynScale < 1) { this.dynScale = Math.min(1, this.dynScale + 0.06); changed = true; }
      if (changed) this.renderer.setPixelRatio(this.basePixelRatio * this.dynScale);
      const grain = document.getElementById('hd-grain');
      if (grain && this.hdTier >= 2) grain.classList.toggle('hidden', this.fps < target * 0.75);
      if (this.beamDust) this.beamDust.visible = this.fps >= target * 0.7;
    }

    // HUD (throttled)
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.12;
      const dist = Math.hypot(mp.x - p.x, mp.z - p.z);
      this.callbacks.onHUD?.({
        health: Math.round(p.health), stamina: Math.round(p.stamina), battery: Math.round(p.battery),
        flashlight: p.flashlight, medkits: p.medkits, hidden: p.hidden, downed: p.downed,
        bleed: Math.ceil(p.bleed), reviveProgress: p.reviveProgress,
        keys: this.objectives.keysCollected, keysNeeded: this.objectives.keysNeeded,
        timer: Math.max(0, Math.ceil(this.objectives.timer)),
        objective: this.objectiveText(),
        prompt: this.currentInteract ? (this.currentInteract.type === 'revive' ? this.currentInteract.label : (('ontouchstart' in window) ? 'USE — ' : 'E — ') + this.currentInteract.label) : '',
        fps: this.fps, danger: clamp(1 - dist / 24, 0, 1), chase: mp.state === 'chase',
        isMonster: this.isMonster, escaped: p.escaped, dead: p.dead,
        sanity: Math.round(p.sanity), noise: p.noise, injury: Math.round(p.injury),
        inv: { ...p.inv }, invUsed: this.invUsed(), invSlots: INVENTORY_SLOTS,
        torchMalfunction: p.torchMalfunction > 0, difficulty: this.difficulty.label, mode: this.mode.name, infected: p.infected, teamMissions: this.teamMissions, spectator: this.isSpectator || p.spectator,
        uv: p.uv, perks: this.perks, cctv: this.cctvActive,
      });
    }

    if (this.cctvActive && this.world.cctv) {
      if (this.quality.hd === 0) {
        // Low: schematic blips at ~10fps, no 3D pass at all (overlay is opaque)
        this._cctvDrawAt = this._cctvDrawAt || 0;
        if (this.elapsed - this._cctvDrawAt > 0.1) { this._cctvDrawAt = this.elapsed; this.drawCctvSchematic(); }
        if (this.elCctvCanvas) this.elCctvCanvas.classList.remove('hidden');
      } else {
        if (this.elCctvCanvas) this.elCctvCanvas.classList.add('hidden');
        const cam = this.world.cctv.cameras[this.cctvIdx];
        const sway = Math.sin(this.elapsed * 0.35 + this.cctvIdx) * 1.6; // slow pan
        this.cctvCam.aspect = this.camera.aspect; this.cctvCam.updateProjectionMatrix();
        this.cctvCam.position.set(cam.x, cam.y, cam.z);
        this.cctvCam.lookAt(cam.tx + sway, 1.1, cam.tz);
        this.renderer.render(this.scene, this.cctvCam); // single pass, replaces player view
      }
    } else this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.destroyed = true;
    document.body.classList.remove('hd-on');
    this.closeCCTV();
    if (this.elHeart) this.elHeart.style.opacity = '0';
    if (this.elHallu) this.elHallu.style.opacity = '0';
    if (this.elStatic) this.elStatic.style.opacity = '0';
    audio.setOcclusion(0);
    document.getElementById('hd-grain')?.classList.add('hidden');
    this.abort.abort();
    audio.stopAmbience();
    this.unlockPointer();
    this.touchWrap?.remove();
    if (this.world) this.world.dispose(this.scene);
    this.renderer?.dispose();
    this.canvas?.remove();
  }
}
