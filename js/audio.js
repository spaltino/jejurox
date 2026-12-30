// 경량 절차적 Web Audio 효과음 엔진 (외부 음원/.mp4 없음)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur = 0.09, type = 'triangle', gain = 0.14, freqEnd = null, delay = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  click() {
    this.tone(520, 0.055, 'triangle', 0.1, 680);
  }
  step() {
    this.tone(170, 0.045, 'sine', 0.09, 95);
  }
  good() {
    this.tone(587, 0.09, 'triangle', 0.12, 740);
  }
  perfect() {
    this.tone(660, 0.09, 'triangle', 0.14, 880);
    this.tone(990, 0.12, 'sine', 0.1, 1320, 0.055);
  }
  miss() {
    this.tone(180, 0.14, 'sawtooth', 0.1, 110);
  }
  stun() {
    this.tone(150, 0.22, 'sawtooth', 0.14, 72);
    this.tone(110, 0.18, 'square', 0.08, 65, 0.08);
  }
  tag(excellent) {
    if (excellent) {
      this.tone(523, 0.1, 'triangle', 0.16, 659);
      this.tone(659, 0.1, 'triangle', 0.16, 784, 0.07);
      this.tone(1046, 0.22, 'sine', 0.16, 1318, 0.14);
    } else {
      this.tone(440, 0.08, 'triangle', 0.12, 587);
      this.tone(587, 0.1, 'sine', 0.1, 660, 0.06);
    }
  }
  stationClear() {
    this.tone(523, 0.11, 'triangle', 0.14);
    this.tone(659, 0.11, 'triangle', 0.14, null, 0.09);
    this.tone(784, 0.18, 'triangle', 0.15, null, 0.18);
  }
  finish() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this.tone(f, i === 3 ? 0.36 : 0.13, 'triangle', 0.16, null, i * 0.1);
    });
  }
}

export const sfx = new SoundEngine();
