// Small procedural WebAudio soundscape: ocean surf + Kamehameha.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.oceanGain = null;
    this._noise = null;
  }

  _makeNoise(ctx, seconds = 5) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // gently pink/brown-weighted noise
      last = last * 0.82 + white * 0.18;
      data[i] = last * 2.6 + white * 0.22;
    }
    return buf;
  }

  _setup() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error("WebAudio unavailable");
    const ctx = new AC();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    this.master = master;

    this._noise = this._makeNoise(ctx, 6);

    const oceanGain = ctx.createGain();
    oceanGain.gain.value = 0.0;
    oceanGain.connect(master);
    this.oceanGain = oceanGain;

    // rolling low swell
    const swell = ctx.createBufferSource();
    swell.buffer = this._noise;
    swell.loop = true;
    const swellLP = ctx.createBiquadFilter();
    swellLP.type = "lowpass";
    swellLP.frequency.value = 420;
    swellLP.Q.value = 0.35;
    const swellGain = ctx.createGain();
    swellGain.gain.value = 0.3;
    const swellLfo = ctx.createOscillator();
    swellLfo.frequency.value = 0.1;
    const swellLfoGain = ctx.createGain();
    swellLfoGain.gain.value = 0.16;
    swellLfo.connect(swellLfoGain).connect(swellGain.gain);
    swell.connect(swellLP).connect(swellGain).connect(oceanGain);

    // foamy surf hiss, one octave above with a second modulating wave
    const surf = ctx.createBufferSource();
    surf.buffer = this._noise;
    surf.loop = true;
    surf.playbackRate.value = 1.17;
    const surfHP = ctx.createBiquadFilter();
    surfHP.type = "highpass";
    surfHP.frequency.value = 900;
    const surfLP = ctx.createBiquadFilter();
    surfLP.type = "lowpass";
    surfLP.frequency.value = 3600;
    surfLP.Q.value = 0.4;
    const surfGain = ctx.createGain();
    surfGain.gain.value = 0.075;
    const surfLfo = ctx.createOscillator();
    surfLfo.frequency.value = 0.085;
    const surfLfoGain = ctx.createGain();
    surfLfoGain.gain.value = 0.06;
    surfLfo.connect(surfLfoGain).connect(surfGain.gain);
    surf.connect(surfHP).connect(surfLP).connect(surfGain).connect(oceanGain);

    // distant breeze
    const wind = ctx.createBufferSource();
    wind.buffer = this._noise;
    wind.loop = true;
    wind.playbackRate.value = 0.73;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 620;
    windFilter.Q.value = 0.7;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.03;
    wind.connect(windFilter).connect(windGain).connect(oceanGain);

    swell.start();
    surf.start();
    wind.start();
    swellLfo.start();
    surfLfo.start();
  }

  async enable() {
    if (!this.ctx) this._setup();
    await this.ctx.resume();
    this.enabled = true;
    const t = this.ctx.currentTime;
    this.oceanGain.gain.cancelScheduledValues(t);
    this.oceanGain.gain.setTargetAtTime(0.85, t, 0.6);
  }

  disable() {
    if (!this.ctx) return;
    this.enabled = false;
    const t = this.ctx.currentTime;
    this.oceanGain.gain.cancelScheduledValues(t);
    this.oceanGain.gain.setTargetAtTime(0.0, t, 0.25);
  }

  async toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    await this.enable();
    return true;
  }

  playCharge() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(58, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.085, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(320, t);
    lp.frequency.exponentialRampToValueAtTime(1300, t + 0.65);
    osc.connect(lp).connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.85);

    const shimmer = ctx.createOscillator();
    shimmer.type = "sine";
    shimmer.frequency.setValueAtTime(480, t);
    shimmer.frequency.exponentialRampToValueAtTime(1320, t + 0.7);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.exponentialRampToValueAtTime(0.03, t + 0.6);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    shimmer.connect(sg).connect(this.master);
    shimmer.start(t);
    shimmer.stop(t + 0.85);
  }

  playBlast() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // roaring filtered noise column
    const noise = ctx.createBufferSource();
    noise.buffer = this._noise;
    noise.loop = true;
    noise.playbackRate.value = 1.3;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 0.6;
    bp.frequency.setValueAtTime(1500, t);
    bp.frequency.exponentialRampToValueAtTime(240, t + 1.4);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.5, t + 0.04);
    ng.gain.exponentialRampToValueAtTime(0.3, t + 0.7);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
    noise.connect(bp).connect(ng).connect(this.master);
    noise.start(t);
    noise.stop(t + 2.2);

    // bright beam tone
    const beam = ctx.createOscillator();
    beam.type = "sawtooth";
    beam.frequency.setValueAtTime(230, t);
    beam.frequency.exponentialRampToValueAtTime(92, t + 1.5);
    const bf = ctx.createBiquadFilter();
    bf.type = "lowpass";
    bf.frequency.setValueAtTime(1800, t);
    bf.frequency.exponentialRampToValueAtTime(380, t + 1.4);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    beam.connect(bf).connect(bg).connect(this.master);
    beam.start(t);
    beam.stop(t + 1.9);

    // airy top end
    const air = ctx.createOscillator();
    air.type = "triangle";
    air.frequency.setValueAtTime(1400, t);
    air.frequency.exponentialRampToValueAtTime(340, t + 0.9);
    const ag = ctx.createGain();
    ag.gain.setValueAtTime(0.0001, t);
    ag.gain.exponentialRampToValueAtTime(0.055, t + 0.02);
    ag.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    air.connect(ag).connect(this.master);
    air.start(t);
    air.stop(t + 1.3);
  }
}
