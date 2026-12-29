// Synthesized Web Audio: ambience, footsteps, doors, monster, heartbeat, weather.
// No audio files — everything is generated. Positional-ish via gain + stereo pan.
export class AudioEngine {
  constructor() { this.ctx = null; this.volume = 0.8; this.rainNode = null; this.tensionNode = null; this.heartTimer = 0; this.occlusion = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    // v2.7 monster bus: one low-pass filter occludes ALL monster sounds
    // (growl/breath/footsteps) when walls/closed doors block line-of-sight.
    this.monsterFilter = this.ctx.createBiquadFilter();
    this.monsterFilter.type = 'lowpass'; this.monsterFilter.frequency.value = 16000; this.monsterFilter.Q.value = 0.6;
    this.monsterGain = this.ctx.createGain(); this.monsterGain.gain.value = 1;
    this.monsterFilter.connect(this.monsterGain); this.monsterGain.connect(this.master);
    this.noiseBuf = this.makeNoise();
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  setOcclusion(v) { // 0 clear LOS, 1 behind wall/closed door; smooth ramp
    v = Math.max(0, Math.min(1, v));
    if (Math.abs(v - this.occlusion) < 0.02) return;
    this.occlusion = v;
    if (!this.ctx || !this.monsterFilter) return;
    const freq = 16000 * Math.pow(420 / 16000, v); // 16kHz clear -> 420Hz muffled
    this.monsterFilter.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.12);
    this.monsterGain.gain.setTargetAtTime(1 - v * 0.35, this.ctx.currentTime, 0.12);
  }
  busOut(bus) { return bus === 'monster' && this.monsterFilter ? this.monsterFilter : this.master; }
  makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  noise({ dur = 0.3, freq = 800, q = 1, gain = 0.2, pan = 0, type = 'bandpass', sweepTo = null, bus = null }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    src.connect(f); f.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(this.busOut(bus)); } else g.connect(this.busOut(bus));
    src.start(t); src.stop(t + dur + 0.05);
  }
  tone({ freq = 440, dur = 0.2, gain = 0.15, type = 'sine', pan = 0, sweepTo = null, delay = 0, bus = null }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    if (sweepTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    o.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(this.busOut(bus)); } else g.connect(this.busOut(bus));
    o.start(t); o.stop(t + dur + 0.05);
  }
  footstep(running, crouch) {
    this.noise({ dur: 0.09, freq: crouch ? 300 : 500 + Math.random() * 200, q: 0.8, gain: crouch ? 0.03 : running ? 0.16 : 0.09, type: 'lowpass' });
  }
  door(open) { this.noise({ dur: 0.7, freq: open ? 400 : 300, sweepTo: open ? 900 : 200, q: 6, gain: 0.08 }); this.tone({ freq: open ? 180 : 140, dur: 0.4, gain: 0.04, type: 'sawtooth', sweepTo: open ? 260 : 110 }); }
  locked() { this.noise({ dur: 0.15, freq: 1200, q: 4, gain: 0.12 }); this.noise({ dur: 0.15, freq: 900, q: 4, gain: 0.1, }); }
  pickup() { this.tone({ freq: 880, dur: 0.15, gain: 0.12 }); this.tone({ freq: 1320, dur: 0.25, gain: 0.1, delay: 0.09 }); }
  beep(ok) { this.tone({ freq: ok ? 990 : 220, dur: ok ? 0.18 : 0.3, gain: 0.12, type: 'square' }); }
  hurt() { this.tone({ freq: 160, dur: 0.35, gain: 0.25, type: 'sawtooth', sweepTo: 60 }); this.noise({ dur: 0.3, freq: 600, gain: 0.2, type: 'lowpass' }); }
  growl(dist = 10, pan = 0) {
    const g = Math.max(0, 0.3 - dist * 0.012);
    if (g <= 0.01) return;
    this.tone({ freq: 65 + Math.random() * 20, dur: 1.4, gain: g, type: 'sawtooth', sweepTo: 45, pan, bus: 'monster' });
    this.noise({ dur: 1.4, freq: 300, q: 2, gain: g * 0.7, pan, type: 'lowpass', bus: 'monster' });
  }
  breath(dist = 10, pan = 0) {
    const g = Math.max(0, 0.16 - dist * 0.008);
    if (g <= 0.01) return;
    this.noise({ dur: 0.9, freq: 900, sweepTo: 500, q: 1.5, gain: g, pan, bus: 'monster' });
  }
  monsterFootstep(dist = 10, pan = 0) {
    const g = Math.max(0, 0.22 - dist * 0.009);
    if (g <= 0.01) return;
    this.noise({ dur: 0.16, freq: 180, q: 0.8, gain: g, pan, type: 'lowpass', bus: 'monster' });
    this.tone({ freq: 48, dur: 0.14, gain: g * 0.8, pan, sweepTo: 34, bus: 'monster' });
  }
  fakeFootstep(pan = 0, intensity = 0.5) { // hallucination: not real, not occluded
    this.noise({ dur: 0.1, freq: 420 + Math.random() * 160, q: 0.9, gain: 0.05 + intensity * 0.09, pan, type: 'lowpass' });
  }
  hallucinationStatic(intensity = 0.5) {
    this.noise({ dur: 0.35, freq: 2400, q: 0.6, gain: 0.03 + intensity * 0.06, type: 'bandpass', sweepTo: 700 });
  }
  uvSizzle() {
    this.noise({ dur: 0.7, freq: 5200, q: 1.2, gain: 0.14, type: 'highpass', sweepTo: 2400 });
    this.tone({ freq: 880, dur: 0.5, gain: 0.05, type: 'sawtooth', sweepTo: 220 });
  }
  cctvClick() { this.noise({ dur: 0.06, freq: 1500, q: 3, gain: 0.1 }); this.noise({ dur: 0.25, freq: 1800, q: 0.7, gain: 0.035, type: 'bandpass' }); }
  whisper(pan = 0) { // Phantom fake sound
    this.noise({ dur: 1.1, freq: 1800, sweepTo: 900, q: 8, gain: 0.07, pan });
    this.tone({ freq: 620, dur: 0.9, gain: 0.02, sweepTo: 480, pan });
  }
  thunder() {
    this.noise({ dur: 2.4, freq: 120, q: 0.6, gain: 0.4, type: 'lowpass' });
    this.noise({ dur: 0.4, freq: 2000, q: 1, gain: 0.1, type: 'highpass' });
  }
  bottleBreak(pan=0){ this.noise({dur:.35,freq:3200,q:2,gain:.22,pan,type:'highpass'}); this.noise({dur:.5,freq:1800,q:6,gain:.12,pan,sweepTo:700}); }
  barricade(){ this.noise({dur:.18,freq:220,q:1,gain:.25,type:'lowpass'}); this.tone({freq:95,dur:.2,gain:.18,type:'triangle',sweepTo:60}); }
  shake(){ this.noise({dur:.12,freq:2400,q:5,gain:.08,type:'highpass'}); }
  radioStatic(dur=.5){ this.noise({dur,freq:1600,q:.7,gain:.09,type:'bandpass'}); this.tone({freq:1180,dur:.09,gain:.06,type:'square'}); }
  emote(kind=0){ const base=[660,523,784,440][kind%4]; this.tone({freq:base,dur:.16,gain:.1,type:'triangle'}); this.tone({freq:base*1.335,dur:.22,gain:.1,type:'triangle',delay:.14}); }
  splash(){ this.noise({dur:.4,freq:700,q:1,gain:.12,sweepTo:300}); }
  sting(win) {
    const notes = win ? [523, 659, 784, 1046] : [392, 370, 349, 311];
    notes.forEach((n, i) => this.tone({ freq: n, dur: 0.7, gain: 0.14, delay: i * 0.16, type: 'triangle' }));
  }
  jumpScare() { this.tone({ freq: 1200, dur: 0.5, gain: 0.22, type: 'sawtooth', sweepTo: 200 }); this.noise({ dur: 0.5, freq: 2500, gain: 0.18, type: 'highpass' }); }
  heartbeat(intensity, dt) { // intensity 0..1
    if (!this.ctx || intensity <= 0.05) return;
    this.heartTimer -= dt;
    if (this.heartTimer <= 0) {
      this.heartTimer = 1.05 - intensity * 0.55;
      const g = 0.1 + intensity * 0.3;
      this.tone({ freq: 55, dur: 0.16, gain: g, type: 'sine', sweepTo: 40 });
      this.tone({ freq: 50, dur: 0.14, gain: g * 0.7, delay: 0.18, sweepTo: 38 });
    }
  }
  startAmbience(rain) {
    if (!this.ctx || this.ambNode) return;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = rain ? 1400 : 320;
    const g = this.ctx.createGain(); g.gain.value = rain ? 0.055 : 0.028;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    this.ambNode = { src, g, f };
    // slow wind LFO
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = this.ctx.createGain(); lg.gain.value = 0.012;
    lfo.connect(lg); lg.connect(g.gain); lfo.start();
    this.ambLfo = lfo;
  }
  setRain(on) { if (this.ambNode) { this.ambNode.f.frequency.value = on ? 1400 : 320; this.ambNode.g.gain.value = on ? 0.055 : 0.028; } }
  stopAmbience() {
    try { this.ambNode?.src.stop(); this.ambLfo?.stop(); } catch {}
    this.ambNode = null; this.ambLfo = null;
    this.setTension(0);
  }
  setTension(level) { // dynamic horror drone, level 0..1
    if (!this.ctx) return;
    if (!this.tensionNode) {
      const o1 = this.ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
      const o2 = this.ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 58.3;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240;
      const g = this.ctx.createGain(); g.gain.value = 0;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.master);
      o1.start(); o2.start();
      this.tensionNode = { o1, o2, g };
    }
    this.tensionNode.g.gain.setTargetAtTime(level * 0.07, this.ctx.currentTime, 0.4);
  }
}
export const audio = new AudioEngine();
