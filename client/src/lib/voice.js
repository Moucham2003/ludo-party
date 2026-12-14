// WebRTC mesh voice chat. Signaling goes through the game's Socket.IO connection.
// Loaded on demand the first time a player joins voice.

const iceServers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
if (import.meta.env.VITE_TURN_URL) {
  iceServers.push({
    urls: import.meta.env.VITE_TURN_URL,
    username: import.meta.env.VITE_TURN_USERNAME,
    credential: import.meta.env.VITE_TURN_CREDENTIAL,
  });
}

export class VoiceManager {
  constructor(socket, onUpdate) {
    this.socket = socket;
    this.onUpdate = onUpdate;
    this.peers = new Map(); // id -> { pc, audio, pending: [] }
    this.stream = null;
    this.myId = null;
    this.muted = false;
    this.speaking = false;
    this.status = 'idle'; // idle | connecting | connected | error
    this.handlers = {
      'voice:signal': (m) => this.onSignal(m),
      'voice:peer-left': ({ id }) => this.closePeer(id),
      connect: () => this.rejoin(),
    };
  }

  emitUpdate() {
    let connected = 0;
    this.peers.forEach((p) => ['connected', 'completed'].includes(p.pc.iceConnectionState) && connected++);
    this.onUpdate({ status: this.status, muted: this.muted, peers: this.peers.size, connected, myId: this.myId });
  }

  async join() {
    this.status = 'connecting';
    this.emitUpdate();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      this.status = 'idle';
      this.emitUpdate();
      throw new Error(e?.name === 'NotAllowedError' ? 'Microphone permission was denied' : 'No microphone available');
    }
    Object.entries(this.handlers).forEach(([ev, fn]) => this.socket.on(ev, fn));
    this.startSpeakingDetector();
    await this.rejoin();
  }

  async rejoin() {
    if (!this.stream) return;
    this.peers.forEach((_, id) => this.closePeer(id, true));
    const res = await new Promise((r) => this.socket.emit('voice:join', null, r));
    if (!res?.ok) {
      this.status = 'error';
      this.emitUpdate();
      return;
    }
    this.myId = res.id;
    this.status = 'connected';
    this.sendState();
    // newcomer calls everyone already in the voice room
    for (const id of res.peers) this.call(id);
    this.emitUpdate();
  }

  createPeer(id) {
    const pc = new RTCPeerConnection({ iceServers });
    const peer = { pc, audio: new Audio(), pending: [] };
    peer.audio.autoplay = true;
    this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream));
    pc.onicecandidate = (e) => e.candidate && this.signal(id, { candidate: e.candidate });
    pc.ontrack = (e) => {
      peer.audio.srcObject = e.streams[0];
      peer.audio.play().catch(() => {});
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') pc.restartIce?.();
      this.emitUpdate();
    };
    this.peers.set(id, peer);
    return peer;
  }

  async call(id) {
    const { pc } = this.createPeer(id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.signal(id, { sdp: pc.localDescription });
  }

  signal(to, data) {
    this.socket.emit('voice:signal', { to, data: JSON.parse(JSON.stringify(data)) });
  }

  async onSignal({ from, data }) {
    if (!this.stream) return;
    let peer = this.peers.get(from);
    try {
      if (data.sdp) {
        if (data.sdp.type === 'offer') {
          if (peer) this.closePeer(from, true);
          peer = this.createPeer(from);
        }
        if (!peer) return;
        await peer.pc.setRemoteDescription(data.sdp);
        for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c);
        if (data.sdp.type === 'offer') {
          await peer.pc.setLocalDescription(await peer.pc.createAnswer());
          this.signal(from, { sdp: peer.pc.localDescription });
        }
      } else if (data.candidate && peer) {
        if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate);
        else peer.pending.push(data.candidate);
      }
    } catch (e) {
      console.warn('voice signal error', e);
    }
    this.emitUpdate();
  }

  closePeer(id, silent = false) {
    const peer = this.peers.get(id);
    if (!peer) return;
    peer.pc.close();
    peer.audio.srcObject = null;
    this.peers.delete(id);
    if (!silent) this.emitUpdate();
  }

  setMuted(muted) {
    this.muted = muted;
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    if (muted) this.speaking = false;
    this.sendState();
    this.emitUpdate();
  }

  sendState() {
    this.socket.emit('voice:state', { muted: this.muted, speaking: this.speaking });
  }

  startSpeakingDetector() {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    this.audioCtx = new C();
    const src = this.audioCtx.createMediaStreamSource(this.stream);
    const analyser = this.audioCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let loudFrames = 0;
    this.detector = setInterval(() => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += (data[i] - 128) ** 2;
      const rms = Math.sqrt(sum / data.length);
      loudFrames = rms > 6 ? Math.min(loudFrames + 1, 4) : Math.max(loudFrames - 1, 0);
      const speaking = !this.muted && loudFrames >= 2;
      if (speaking !== this.speaking) {
        this.speaking = speaking;
        this.sendState();
      }
    }, 120);
  }

  leave() {
    clearInterval(this.detector);
    this.audioCtx?.close().catch(() => {});
    this.peers.forEach((_, id) => this.closePeer(id, true));
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    Object.entries(this.handlers).forEach(([ev, fn]) => this.socket.off(ev, fn));
    this.socket.emit('voice:leave');
    this.status = 'idle';
    this.emitUpdate();
  }
}
