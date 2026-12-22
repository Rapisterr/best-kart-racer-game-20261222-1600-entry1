// audio.js — Glass Reef GP synthesized sound (WebAudio, no audio files).
// Engine hum tracks speed, items and events get little sea-glass chimes, and
// a gentle marimba loop plays under the race. Starts on first user gesture.

export class ReefAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = 0;
    this.musicStep = 0;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    // engine: two detuned saws through a lowpass, pitch follows speed
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.55;
  }

  // Called every frame while racing: engine pitch + music scheduler.
  update(speedPercent, racing, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const targetGain = racing ? 0.05 + speedPercent * 0.045 : 0;
    this.engineGain.gain.setTargetAtTime(targetGain, t, 0.08);
    const freq = 62 + speedPercent * 165;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, t, 0.05);
    if (racing) {
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        this.musicTimer = 0.235;
        this.playMusicStep();
      }
    }
  }

  // Pentatonic marimba loop over a slow two-chord sway.
  playMusicStep() {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const pattern = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 5, 4, 2, 1, 2];
    const note = scale[pattern[this.musicStep % pattern.length]];
    this.musicStep++;
    this.tone(note, 0.32, 'sine', 0.055);
    this.tone(note * 2, 0.14, 'triangle', 0.018);
    if (this.musicStep % 16 === 0) this.tone(130.81, 1.6, 'sine', 0.05);
    if (this.musicStep % 16 === 8) this.tone(98.0, 1.6, 'sine', 0.05);
  }

  tone(freq, seconds, type = 'sine', volume = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  noise(seconds, volume = 0.1, filterFreq = 1200, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * seconds, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t);
  }

  // Map simulation events to sounds.
  playEvent(event) {
    if (!this.ctx || this.muted) return;
    switch (event.type) {
      case 'count': this.tone(440, 0.16, 'square', 0.09); break;
      case 'go':
        this.tone(880, 0.42, 'square', 0.12);
        this.tone(1318.5, 0.42, 'triangle', 0.08, null, 0.02);
        break;
      case 'pickup': case 'roulette':
        this.tone(987.77, 0.1, 'triangle', 0.1);
        this.tone(1318.5, 0.12, 'triangle', 0.1, null, 0.07);
        break;
      case 'itemReady': this.tone(1567.98, 0.16, 'triangle', 0.11); break;
      case 'ring':
        this.tone(1046.5, 0.28, 'sine', 0.13);
        this.tone(1567.98, 0.34, 'sine', 0.1, null, 0.06);
        this.noise(0.3, 0.05, 2600);
        break;
      case 'pad': case 'driftBoost': case 'slipstream':
        this.noise(0.42, 0.13, 900);
        this.tone(392, 0.4, 'sawtooth', 0.05, 1174.66);
        break;
      case 'driftTier': this.tone(700 + event.tier * 260, 0.12, 'triangle', 0.08); break;
      case 'bump': this.noise(0.14, 0.14, 320); this.tone(110, 0.16, 'sine', 0.14, 62); break;
      case 'hit':
        if (event.kart && event.kart.isPlayer) {
          this.tone(587.33, 0.5, 'square', 0.09, 146.83);
          this.noise(0.4, 0.1, 700);
        }
        break;
      case 'shieldPop': this.tone(2093, 0.24, 'sine', 0.1, 1046.5); break;
      case 'zap': this.noise(0.3, 0.1, 3400); this.tone(1567.98, 0.26, 'sawtooth', 0.05, 392); break;
      case 'itemUse':
        if (event.kart && event.kart.isPlayer) this.tone(783.99, 0.18, 'triangle', 0.1, 1174.66);
        break;
      case 'lap': this.tone(880, 0.16, 'triangle', 0.1); this.tone(1174.66, 0.2, 'triangle', 0.1, null, 0.12); break;
      case 'finalLap':
        [880, 1108.73, 1318.5].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.11, null, i * 0.11));
        break;
      case 'finish': {
        const fanfare = event.place === 1
          ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5]
          : [523.25, 587.33, 659.25, 783.99];
        fanfare.forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.13, null, i * 0.16));
        break;
      }
      default: break;
    }
  }
}
