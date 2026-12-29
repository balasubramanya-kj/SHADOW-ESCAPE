# 👁️ SHADOW ESCAPE V2.7

A complete, playable **3D multiplayer survival horror** game for browser (PC + mobile).
1–6 players co-op (or one player as the monster) across 6 haunted maps (12 after Stage 2), hunted by
5 original monsters with distinct AI. Teen-safe: no gore, no gambling, opt-in voice.

## ▶ Run it (one command)

```bash
npm install && npm start
```

Then open **http://localhost:3000** — on your phone use your computer's LAN IP
(e.g. `http://192.168.1.5:3000`) or deploy it (below) and share the link.
Windows: double-click `RUN.bat`. Mac/Linux: `./RUN.sh`.

## 🎮 How to play

Find all **keys/fuses** → solve the **puzzle terminal** → escape through the
**green door** before the countdown ends. The monster hunts the whole time.

- **PC:** WASD + mouse (click to lock), Shift run, C crouch, Space jump,
  F flashlight, L UV light, E interact (hold to revive), H medkit, Esc pause.
- **Mobile:** left joystick, drag to look, USE/JUMP/CROUCH/RUN/LIGHT/UV/HEAL buttons.
  Landscape recommended; installable as a PWA (browser menu → Add to Home Screen).
- **Multiplayer:** CREATE ROOM → share the 5-letter code / invite link.
  Quick Match for instant public rooms. Reconnect automatically if you drop.
- **Monster vs survivors:** in the lobby one player can pick "Play as the Monster".

### Maps
Abandoned Hospital · Haunted Forest (rain) · Abandoned School (keypad + note) ·
Underground Laboratory · Abandoned Military Base (rain) · Ghost Town (rain)

### Monsters
- 🌑 **The Shadow** — vanishes in darkness; your flashlight beam reveals it.
- 👣 **The Stalker** — hears footsteps; running draws it, crouching is quiet.
- 🕷️ **The Crawler** — fast, low, slips through vents.
- 👁️ **The Watcher** — detects movement from far, freezes while you look at it.
- 👻 **The Phantom** — fake whisper sounds, teleports when unseen.

All monsters patrol → investigate → chase → search, with A* navigation,
line-of-sight detection, hiding-spot counterplay (lockers / under beds),
downed + teammate revive, health/stamina/flashlight-battery systems.

## 🏗️ Architecture

```
server/            Node + Express + Socket.IO
  index.js         HTTP, /health, /api/leaderboard, socket events, voice signaling
  rooms.js         rooms, codes, matchmaking, host migration, reconnect grace
  persistence.js   in-memory by default; Mongo/Redis adapters (see below)
public/
  index.html       menu / lobby / HUD / modals
  css/style.css    dark cinematic UI, touch controls, HUD
  js/main.js       screens, lobby, chat, report/block, puzzles, progression UI
  js/game.js       FPS controller, objectives, interactions, sync, touch input
  js/world.js      procedural maps/props/doors/items, survivor & monster figures
  js/monster.js    monster AI (detection, A*, abilities)
  js/audio.js      synthesized Web Audio (ambience, heartbeat, growls, thunder…)
  js/network.js    Socket.IO wrapper + opt-in WebRTC voice mesh
  js/progression.js XP/levels/outfits/achievements (localStorage)
  js/data.js       maps, monsters, outfits, quality presets
  models/          drop licensed .glb here (see models/README.md)
  sw.js + manifest.webmanifest   installable PWA, versioned cache
test/socket-test.js  automated two-client multiplayer test
```

Gameplay is **host-authoritative**: the room host runs monster AI + objectives
and broadcasts state; the server validates room rules and relays transforms.
If the host drops, hosting migrates to another player automatically.

## 💾 Persistence — honest status

- **Default:** rooms + session leaderboard are **in-memory** (reset on server
  restart); XP/levels/outfits/achievements are saved per-device in
  **localStorage**. The leaderboard UI labels its scope accurately.
- **MongoDB:** set `MONGODB_URI` and run `npm i mongodb` → scores/reports persist.
- **Redis:** set `REDIS_URL` and run `npm i redis` → session store connects.
- Without those env vars **no database is claimed or faked**.

## 🎨 Assets — honest status

All characters, monsters, props and textures are **original procedural
Three.js geometry** generated in code — stylised, not licensed photorealistic
models. A GLTFLoader hook is built in: drop licensed `models/monster.glb` /
`models/player.glb` files into `public/models/` and they replace the
procedural figures automatically. All audio is synthesized with Web Audio.

## 🚀 Deploy (Render)

A `render.yaml` blueprint is included. Create a new Render Web Service from
this repo/folder: build `npm install`, start `npm start`, health check
`/health`. Free tier sleeps when idle — first load after sleep can take ~1 min.

## 🧪 Test

```bash
npm run check          # syntax-check every JS file
PORT=3100 npm start &  # in another terminal:
BASE=http://localhost:3100 npm test
```

The test verifies data integrity (6 maps / 5 monsters / every button wired),
HTTP endpoints, and a full two-client flow: create room → join by code →
chat/report → role conflict → ready → start → position sync → host state →
action relay → score → disconnect/reconnect → quick match.

## 🛡️ Safety

Teen-safe content. Voice chat is **strictly opt-in** (mic requested only on
tap), chat is profanity-filtered, and every player has **block/mute** and
**report** controls in the lobby. No monetization.

## 🆕 v2.1.0 — Advanced Survival + Smart Monster AI
Sanity (darkness/proximity drain, light/teammates restore, whispers + camera sway when low),
heartbeat by distance/chase/sanity, flashlight battery tiers + spare-battery swap (R) +
random malfunctions (shake-fix with F/LIGHT), noise meter feeding monster hearing,
injury/limp + bandages (B), limited 6-slot inventory (batteries/bandages/medkits/bottles/planks,
X drops), throwable noise bottles (G), pushable furniture, door barricades with planks (V,
monster smashes through over time). AI: sound detection, last-known tracking, room/hiding-spot
search, seen-hiding checks, hiding-spot + route memory, objective ambushes, per-monster
personalities, Easy/Normal/Hard/Nightmare difficulty (solo + lobby).

## 🆕 v2.2.0 — New Modes + Additional Maps (12 total)
Modes: Classic, Night Shift (hourly escalation), Silent Escape (blind sound-only monster),
Double Trouble (two monsters), Rescue Mission (escort injured survivor), Infection
(turned hunters + cure vials), The Last Signal (radio parts → defend transmitter),
Random Nightmare (random map/monster/difficulty), Endless Darkness (escalating rounds + score),
Betrayal Night (secret traitor, sabotage, majority vote; solo AI companions), Training.
New maps: Abandoned Subway, Haunted Hotel, Frozen Mountain (snow), Abandoned Amusement Park,
Underwater Research Facility, Abandoned Prison.

## 🆕 v2.3.0 — Multiplayer Expansion
Friends list (device-saved by survivor name, live session online indicator, recent players,
invite links — no fake accounts), server-validated room passwords, spectator mode
(join mid-match, free-cam/follow with Tab, ping/radio allowed, gameplay actions blocked
server-side; dead players spectate too), walkie-talkie quick messages (Z / RADIO button,
static effect, works alongside opt-in voice), team missions with per-player contributions
(server-tracked), ping system (P / 1 danger / 2 objective / 3 help, 3D markers, rate-limited),
match history (device + server session `/api/history`), reconnection preserved with all new state.

## 🆕 v2.4.0 — Environment + Customization
Dynamic weather changing mid-match (clear/rain/thunderstorm with lightning flash + delayed
thunder/fog/snow, host-synced), animated water, swinging signs + rotating fan, layered
volumetric-style fog planes, dust, electrical blackout events (restore at terminal),
searchable cabinets with loot, pushable furniture. Customization: 5 survivors with
stat-lite traits, 12 outfits, hairstyles, backpacks, flashlight beam skins, 6 emotes
(N / EMOTE, synced + animated), improved idle/walk/run/crouch/down/emote animations.
All cosmetics unlock by level — no pay-to-win, no gambling.

## 🆕 v2.5.0 — Progression + Performance + Security
Date-seeded daily missions + weekly challenges with real stat tracking and XP rewards,
expanded achievements, seasonal events (Halloween/Winter/Void Hearts by date, previewed
in Training), statistics page, replay-lite viewer (top-down ghost markers + timeline scrub
from your last match, stored on device), guided Training tutorials. Performance: LOD for
props/fog, delta network sync (unchanged state skipped), Auto graphics preset with device
detection + low-end mode, dynamic resolution + FPS meter kept. Security: server anti-teleport
movement checks, action rate limits, score caps, room-password + spectator enforcement,
profanity filter, report/block/mute. Honest architecture note: simulation remains
host-authoritative with server validation; full server-authoritative monster simulation
is a future rewrite. Leaderboard scope: this device + live server session (Mongo-ready).

## 🆕 v2.6.0 — Smooth + HD fix release
Lag root causes fixed: ~22 per-item PointLights replaced with additive glow
sprites (real point lights capped by quality: Low 2 / Medium 3 / High 5 /
Ultra 6), monster AI sensing throttled to 10Hz with cached line-of-sight,
precomputed A* blocked-grid + straight-line steering when LOS is clear,
host-state broadcast capped ~8Hz (was per-frame in some modes), particles
updated every 2nd frame, distance culling for props on all qualities,
shared geometries/materials, throttled HUD/interact scans.
Dynamic resolution 50–100% against an FPS target (30/60/120) + resolution
slider; Auto quality default. HD effects (toggle in Settings, auto-scales
with FPS — grain/dust drop before resolution): 512/1024 procedural textures
with bump + anisotropy on High/Ultra, ACES tone mapping, volumetric
flashlight cone + beam dust, fake-bloom glow sprites, film grain + vignette,
wet floor sheen, HD moon/stars, monster eye glow + rim light.
Errors: global error catcher shows an on-screen error code (screenshot it),
frame errors recover instead of freezing, corrupt localStorage is sanitized,
CDN load watchdog with retry, loader progress bar.

## 🆕 v2.7.0 — UV / CCTV / Perks release
- 🟣 **UV flashlight** (L / UV button): reuses the existing flashlight light
  (purple, narrower — no new real light), 2x battery drain, reveals seeded
  hidden wall codes (bonus loot locker + keypad code, identical for co-op),
  and briefly slows The Shadow (host-validated, 7s cooldown, no permastun).
- 👻 **Sanity hallucinations** below 25% sanity: fake directional footsteps,
  corner shadow flickers, HUD static — client-only, no damage, toggle in Settings.
- 📹 **CCTV security room** in Hospital/Lab/Prison: monitor bank, 6 fixed
  cameras, night-vision view that *replaces* the main render pass (zero extra
  passes; Low quality = top-down schematic blips), static interference when the
  monster nears a camera, ping monster location to teammates, exit anytime,
  vulnerable while watching.
- 🔊 **Audio occlusion**: monster growl/breath/footsteps run through one
  low-pass bus — muffled behind walls/closed doors, clear when opened (5Hz LOS).
  💓 Visual heartbeat edge pulse synced to the heartbeat rate (toggle in Settings).
- ⭐ **Survivor Perks** (Characters screen, XP-unlocked, 1 slot / 2 from Lv8):
  Quiet Step (-45% noise, Lv2), Battery Saver (-40% drain, Lv3),
  Fast Revive (Lv5). Shown in lobby, synced, host-respected, no pay-to-win.
- FPS safeguards kept: real point lights capped Low 2 / Med 3 / High 5 /
  Ultra 6, glow sprites, throttled AI/network/HUD, dynamic resolution.
