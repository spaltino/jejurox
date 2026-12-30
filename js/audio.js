// 경량 절차적 Web Audio API 합성 효과음 엔진 (외부 mp3/.mp4 없음)
// 출발 휘슬, 교대 하이파이브, 퍼펙트/노렙, 종목 타격음, 피니시 팡파르 + 음소거 토글
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuf = null;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && !this.noiseBuf) {
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  get ready() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  tone(freq, dur = 0.09, type = 'triangle', gain = 0.14, freqEnd = null, delay = 0) {
    if (!this.ready) return;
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
    osc.stop(t0 + dur + 0.025);
  }

  noiseBurst(dur = 0.08, freq = 1400, q = 1.6, gain = 0.14, delay = 0, filterType = 'bandpass') {
    if (!this.ready || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(freq, t0);
    flt.Q.setValueAtTime(q, t0);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  // 1) 출발 휘슬 (실제 경기장 호루라기 트릴 합성)
  startWhistle() {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime;
    const dur = 0.52;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const g = this.ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(2760, t0);
    osc1.frequency.linearRampToValueAtTime(2920, t0 + 0.08);
    osc1.frequency.setValueAtTime(2880, t0 + dur);
    osc2.frequency.setValueAtTime(3090, t0);

    // 28Hz 호루라기 구슬 떨림(FM)
    lfo.frequency.setValueAtTime(29, t0);
    lfoGain.gain.setValueAtTime(115, t0);
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.15, t0 + 0.03);
    g.gain.setValueAtTime(0.14, t0 + dur - 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc1.connect(g);
    osc2.connect(g);
    g.connect(this.ctx.destination);
    osc1.start(t0); osc2.start(t0); lfo.start(t0);
    osc1.stop(t0 + dur + 0.03); osc2.stop(t0 + dur + 0.03); lfo.stop(t0 + dur + 0.03);

    // 바람 소리 레이어
    this.noiseBurst(dur * 0.85, 3200, 3.0, 0.05, 0.01);
  }

  click() {
    this.tone(540, 0.05, 'triangle', 0.1, 720);
  }

  step() {
    this.tone(175, 0.045, 'sine', 0.085, 92);
  }

  good() {
    this.tone(587, 0.085, 'triangle', 0.12, 740);
  }

  // 2) 퍼펙트 (경쾌한 하모닉 차임)
  perfect() {
    this.tone(659.25, 0.09, 'triangle', 0.14, 880);
    this.tone(987.77, 0.12, 'sine', 0.11, 1318.5, 0.045);
    this.tone(1318.5, 0.14, 'sine', 0.08, 1568, 0.09);
  }

  // 3) 노렙 / 미스 (명확한 하강 버저 + 둔탁한 탭)
  noRep() {
    this.tone(215, 0.14, 'sawtooth', 0.11, 138);
    this.tone(152, 0.16, 'square', 0.075, 108, 0.07);
    this.noiseBurst(0.06, 420, 1.2, 0.07);
  }

  miss() {
    this.noRep();
  }

  stun() {
    this.tone(165, 0.22, 'sawtooth', 0.13, 74);
    this.tone(118, 0.2, 'square', 0.09, 64, 0.08);
    this.noiseBurst(0.11, 320, 1.0, 0.09);
  }

  // 4) 교대 하이파이브 (손바닥 짝! 타격음 + EXCELLENT TAG 시 상행 코드 팡파르)
  tag(excellent) {
    // 하이파이브 짝! (노이즈 클래프 + 미드 펀치)
    this.noiseBurst(0.065, 1650, 1.1, 0.22, 0);
    this.noiseBurst(0.09, 2600, 1.8, 0.14, 0.012);
    this.tone(240, 0.07, 'sine', 0.15, 95, 0);

    if (excellent) {
      // EXCELLENT TAG 황금빛 아르페지오
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => {
        this.tone(f, i === 4 ? 0.28 : 0.11, i < 3 ? 'triangle' : 'sine', 0.14, null, 0.03 + i * 0.055);
      });
    } else {
      this.tone(440, 0.09, 'triangle', 0.11, 587, 0.025);
      this.tone(587, 0.11, 'sine', 0.09, 659, 0.08);
    }
  }

  // 종목별 질감 효과음
  splash() {
    this.noiseBurst(0.14, 980, 0.9, 0.1, 0, 'bandpass');
    this.noiseBurst(0.1, 2200, 1.4, 0.06, 0.03, 'highpass');
  }

  wallBallHit() {
    this.tone(310, 0.07, 'sine', 0.13, 520);
    this.noiseBurst(0.05, 1100, 1.3, 0.09);
  }

  stationClear() {
    this.tone(523.25, 0.1, 'triangle', 0.14);
    this.tone(659.25, 0.1, 'triangle', 0.14, null, 0.085);
    this.tone(783.99, 0.18, 'triangle', 0.15, null, 0.17);
  }

  // 5) 피니시 팡파르 (화음 브라스 신스 + 관중 환호 노이즈 스웰)
  finish() {
    const seq = [
      [523.25, 0, 0.14],
      [659.25, 0.11, 0.14],
      [783.99, 0.22, 0.15],
      [1046.5, 0.34, 0.55],
    ];
    seq.forEach(([f, d, dur]) => {
      this.tone(f, dur, 'triangle', 0.15, null, d);
      this.tone(f * 0.5, dur, 'sawtooth', 0.055, null, d);
    });
    // 마지막 코드 화음
    this.tone(659.25, 0.52, 'sine', 0.09, null, 0.34);
    this.tone(783.99, 0.52, 'sine', 0.09, null, 0.34);
    // 환호성/축포 느낌의 부드러운 필터 노이즈
    this.noiseBurst(0.5, 1450, 0.7, 0.08, 0.32, 'bandpass');
  }
}

export const sfx = new SoundEngine();
