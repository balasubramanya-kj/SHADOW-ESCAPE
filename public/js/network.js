// Socket.IO wrapper + opt-in WebRTC voice mesh (signaling via Socket.IO).
// Voice is strictly opt-in: mic is requested only when the player taps
// "Enable Voice". Blocked/muted players' audio is silenced locally.
export class Net {
  constructor() { this.socket = null; this.handlers = {}; this.voice = null; }
  connect() {
    if (this.socket?.connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      if (typeof io === 'undefined') return reject(new Error('Multiplayer library failed to load. Check your connection.'));
      if (!this.socket) {
        this.socket = io({ transports: ['websocket', 'polling'], reconnectionAttempts: 8 });
        for (const [ev, fn] of Object.entries(this.handlers)) this.socket.on(ev, fn);
        this.socket.on('voiceSignal', d => this.voice?.onSignal(d));
      }
      if (this.socket.connected) return resolve();
      const to = setTimeout(() => reject(new Error('Could not reach the game server. Solo mode still works.')), 8000);
      this.socket.once('connect', () => { clearTimeout(to); resolve(); });
      this.socket.once('connect_error', () => { clearTimeout(to); reject(new Error('Could not reach the game server. Solo mode still works.')); });
    });
  }
  on(ev, fn) { this.handlers[ev] = fn; this.socket?.on(ev, fn); }
  emit(ev, data) { this.socket?.emit(ev, data); }
  get connected() { return !!this.socket?.connected; }
}

// ---- WebRTC voice (mesh, max 6 players) ----
export class VoiceChat {
  constructor(net, myId, getPeerIds, isBlocked) {
    this.net = net; this.myId = myId; this.getPeerIds = getPeerIds; this.isBlocked = isBlocked;
    this.peers = new Map(); this.stream = null; this.enabled = false; this.muted = false;
  }
  async enable() {
    if (this.enabled) return true;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Voice chat is not supported in this browser.');
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    this.enabled = true;
    for (const id of this.getPeerIds()) if (id !== this.myId) this.callPeer(id);
    return true;
  }
  disable() {
    this.enabled = false;
    for (const pc of this.peers.values()) { try { pc.close(); } catch {} }
    this.peers.clear();
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    document.querySelectorAll('audio[data-voice]').forEach(a => a.remove());
  }
  setMuted(m) { this.muted = m; this.stream?.getAudioTracks().forEach(t => t.enabled = !m); }
  refreshBlockState() {
    document.querySelectorAll('audio[data-voice]').forEach(a => { a.muted = this.isBlocked(a.dataset.voice); });
  }
  makePeer(id) {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    this.peers.set(id, pc);
    if (this.stream) for (const track of this.stream.getTracks()) pc.addTrack(track, this.stream);
    pc.onicecandidate = e => { if (e.candidate) this.net.emit('voiceSignal', { to: id, signal: { type: 'ice', candidate: e.candidate } }); };
    pc.ontrack = e => {
      let el = document.querySelector(`audio[data-voice="${id}"]`);
      if (!el) { el = document.createElement('audio'); el.dataset.voice = id; el.autoplay = true; document.body.appendChild(el); }
      el.srcObject = e.streams[0];
      el.muted = this.isBlocked(id);
    };
    pc.onconnectionstatechange = () => { if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) { this.peers.delete(id); } };
    return pc;
  }
  async callPeer(id) {
    if (!this.enabled || this.peers.has(id)) return;
    const pc = this.makePeer(id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.net.emit('voiceSignal', { to: id, signal: { type: 'offer', sdp: pc.localDescription } });
  }
  async onSignal({ from, signal }) {
    if (!this.enabled || !signal) return;
    let pc = this.peers.get(from);
    try {
      if (signal.type === 'offer') {
        if (!pc) pc = this.makePeer(from);
        await pc.setRemoteDescription(signal.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.net.emit('voiceSignal', { to: from, signal: { type: 'answer', sdp: pc.localDescription } });
      } else if (signal.type === 'answer' && pc) {
        await pc.setRemoteDescription(signal.sdp);
      } else if (signal.type === 'ice' && pc) {
        await pc.addIceCandidate(signal.candidate);
      }
    } catch (e) { console.warn('[voice]', e.message); }
  }
}
