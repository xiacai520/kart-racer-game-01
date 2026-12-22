// Synthesized sound for Turbo Lantern Grand Prix: engine hum, countdown
// beeps, pickups, boosts and hits. No audio files, everything is WebAudio.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Two detuned saws through a lowpass make a puttering kart engine.
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    this.engineOsc.frequency.value = 70;
    const sub = this.ctx.createOscillator();
    sub.type = "square";
    sub.frequency.value = 35;
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.6;
    this.engineOsc.connect(filter);
    sub.connect(subGain).connect(filter);
    filter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;
  }

  setEngine(speedFrac, racing) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const f = 65 + Math.abs(speedFrac) * 190;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
    this.engineSub.frequency.setTargetAtTime(f / 2, t, 0.05);
    const g = this.muted || !racing ? 0 : 0.05 + Math.abs(speedFrac) * 0.05;
    this.engineGain.gain.setTargetAtTime(g, t, 0.08);
  }

  tone(freq, dur, type = "sine", vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol = 0.15, freq = 1200) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  beep(final) { this.tone(final ? 880 : 440, final ? 0.45 : 0.18, "square", 0.16); }
  pickup() { this.tone(660, 0.12, "triangle", 0.2, 990); this.tone(1320, 0.16, "triangle", 0.14, null, 0.07); }
  itemReady() { this.tone(1046, 0.1, "triangle", 0.16); this.tone(1568, 0.14, "triangle", 0.16, null, 0.08); }
  boost() { this.noise(0.5, 0.2, 700); this.tone(220, 0.45, "sawtooth", 0.1, 660); }
  driftBoost(level) { this.tone(520 + level * 180, 0.3, "triangle", 0.2, 1040 + level * 240); }
  hit() { this.noise(0.3, 0.28, 400); this.tone(180, 0.35, "square", 0.18, 60); }
  shieldUp() { this.tone(784, 0.25, "sine", 0.18, 1175); }
  shieldPop() { this.tone(1175, 0.2, "sine", 0.2, 523); this.noise(0.15, 0.12, 2400); }
  launch() { this.noise(0.4, 0.16, 1600); this.tone(392, 0.35, "sawtooth", 0.08, 1175); }
  lap() { this.tone(880, 0.12, "triangle", 0.18); this.tone(1175, 0.2, "triangle", 0.18, null, 0.1); }
  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.28, "triangle", 0.2, null, i * 0.14));
  }
  click() { this.tone(700, 0.06, "triangle", 0.12); }
}
