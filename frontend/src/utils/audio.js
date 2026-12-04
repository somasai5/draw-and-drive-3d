import { safeGetItem, safeSetItem } from './storage';

// Native Web Audio Synthesizer for AAA Gaming SFX + Cute Audio Engine
class SoundSystem {
  constructor() {
    this.ctx = null;
    this.muted = safeGetItem('sk_muted') === 'true';
    this.volume = parseFloat(safeGetItem('sk_vol', '0.7') || '0.7');
    this.musicEnabled = safeGetItem('sk_music') !== 'false';
    this._musicTimer = null;
    this._musicStep = 0;
    this._lastGear = 1;
    this._wasBoosting = false;

    // Auto-unlock AudioContext on first user interaction anywhere on the page
    if (typeof window !== 'undefined') {
      const unlockAudio = () => {
        this.init();
        window.removeEventListener('pointerdown', unlockAudio);
        window.removeEventListener('touchstart', unlockAudio);
        window.removeEventListener('click', unlockAudio);
      };
      window.addEventListener('pointerdown', unlockAudio, { passive: true, once: true });
      window.addEventListener('touchstart', unlockAudio, { passive: true, once: true });
      window.addEventListener('click', unlockAudio, { passive: true, once: true });

      // Handle tab backgrounding / interruption recovery
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        } else if (!document.hidden && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      });
    }
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.ctx.onstatechange = () => {
          if ((this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') && !document.hidden) {
            this.ctx.resume().catch(() => {});
          }
        };
      }
    }
    if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
      this.ctx.resume().catch(() => {});
    }
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    safeSetItem('sk_muted', this.muted);
    if (this.muted) {
      this.stopCarAudio();
      this.stopMusic();
    }
    return this.muted;
  }

  isMusicEnabled() {
    return this.musicEnabled;
  }

  toggleMusic() {
    this.musicEnabled = !this.musicEnabled;
    safeSetItem('sk_music', this.musicEnabled);
    if (!this.musicEnabled) this.stopMusic();
    return this.musicEnabled;
  }

  startMusic() {
    if (!this.musicEnabled || this.muted || this.volume <= 0 || this._musicTimer) return;
    this.init();
    const bassNotes = [87.31, 87.31, 65.41, 65.41, 73.42, 73.42, 58.27, 65.41]; // F2, C2, D2, Bb1/C2
    const arpNotes = [349.23, 440, 523.25, 659.25, 523.25, 440, 392, 523.25];
    this._musicTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || !this.musicEnabled || this.volume <= 0) return;
      try {
        const now = this.ctx.currentTime;
        const step = this._musicStep % 16;
        const bar = Math.floor(this._musicStep / 16) % 4;
        this._musicStep++;

        // Driving 8th-note synthwave bass
        if (step % 2 === 0) {
          const bFreq = bassNotes[bar * 2 + (step >= 8 ? 1 : 0)];
          const osc = this.ctx.createOscillator();
          const lp = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(bFreq, now);
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(520, now);
          lp.frequency.exponentialRampToValueAtTime(160, now + 0.16);
          g.gain.setValueAtTime(0.036 * this.volume, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
          osc.connect(lp);
          lp.connect(g);
          g.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.18);
        }

        // Shimmering 16th-note arpeggio
        const aOsc = this.ctx.createOscillator();
        const aGain = this.ctx.createGain();
        aOsc.type = 'triangle';
        aOsc.frequency.setValueAtTime(arpNotes[(step + bar * 2) % arpNotes.length], now);
        aGain.gain.setValueAtTime(0.015 * this.volume, now);
        aGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);
        aOsc.connect(aGain);
        aGain.connect(this.ctx.destination);
        aOsc.start(now);
        aOsc.stop(now + 0.1);

        // Soft 4-on-the-floor kick pulse on quarter beats
        if (step % 4 === 0) {
          const kOsc = this.ctx.createOscillator();
          const kGain = this.ctx.createGain();
          kOsc.type = 'sine';
          kOsc.frequency.setValueAtTime(110, now);
          kOsc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
          kGain.gain.setValueAtTime(0.05 * this.volume, now);
          kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
          kOsc.connect(kGain);
          kGain.connect(this.ctx.destination);
          kOsc.start(now);
          kOsc.stop(now + 0.11);
        }
      } catch (e) {}
    }, 117); // ~128 BPM 16th notes
  }

  stopMusic() {
    if (this._musicTimer) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
  }

  getVolume() {
    return this.volume;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    safeSetItem('sk_vol', this.volume);
    return this.volume;
  }

  // ── Cute Sound FX ────────────────────────────────────────────────────────

  playPop() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.08);
      gain.gain.setValueAtTime(0.12 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch (e) {}
  }

  playSparkle() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const notes = [1046.5, 1318.5, 1567.98, 2093]; // High C chord sparkle
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = this.ctx.currentTime + idx * 0.05;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.08 * this.volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.25);
      });
    } catch (e) {}
  }

  playHeart() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12); // E5
      gain.gain.setValueAtTime(0.15 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
    } catch (e) {}
  }

  playMascot() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now); // D5
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.1); // A5
      gain.gain.setValueAtTime(0.12 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch (e) {}
  }

  playTaunt() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.linearRampToValueAtTime(640, now + 0.15);
      gain.gain.setValueAtTime(0.09 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch (e) {}
  }

  playReflex() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(987.77, now); // B5
      osc.frequency.exponentialRampToValueAtTime(1318.51, now + 0.08); // E6
      gain.gain.setValueAtTime(0.14 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch (e) {}
  }

  // ── Standard Gaming Sound FX ─────────────────────────────────────────────

  playHover() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1200, this.ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.02 * this.volume, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.04);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.04);
    } catch (e) {}
  }

  playClick() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(160, this.ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.09 * this.volume, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.08);
    } catch (e) {}
  }

  playKeypress() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(950 + Math.random() * 80, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.04 * this.volume, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.05);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.05);
    } catch (e) {}
  }

  playLockIn() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(220, now);
      osc1.frequency.exponentialRampToValueAtTime(440, now + 0.25);
      osc2.frequency.setValueAtTime(440, now);
      osc2.frequency.exponentialRampToValueAtTime(880, now + 0.25);

      gain.gain.setValueAtTime(0.12 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.35);
      osc2.stop(now + 0.35);
    } catch (e) {}
  }

  playStart() {
    this.playLockIn();
  }

  playSuccess() {
    this.playSparkle();
  }

  playTurn() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now); // D5
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.15); // A5
      gain.gain.setValueAtTime(0.14 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    } catch (e) {}
  }

  playWin() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const notes = [440, 554.37, 659.25, 880, 1108.73];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = this.ctx.currentTime + idx * 0.1;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.14 * this.volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.45);
      });
    } catch (e) {}
  }

  playLoss() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.6);
      gain.gain.setValueAtTime(0.12 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.65);
    } catch (e) {}
  }

  // ── Blade Slicer (Fruit Cutting) Sound FX ──────────────────────────────

  playBladeSwoosh() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Synthesize air whoosh with bandpass-filtered noise + pitch drop
      const bufferSize = this.ctx.sampleRate * 0.12;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.4));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.12);
      filter.Q.setValueAtTime(3.0, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
    } catch (e) {}
  }

  playFruitSquish() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Resonant snappy squish: punchy sine click + juicy wet noise
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(600 + Math.random() * 200, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.1);
      oscGain.gain.setValueAtTime(0.22 * this.volume, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(oscGain);
      oscGain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);

      // Splash transient
      const bufferSize = this.ctx.sampleRate * 0.08;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.5;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(400, now + 0.08);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.12 * this.volume, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      noise.start(now);
    } catch (e) {}
  }

  playBombExplosion() {
    this.playBombExplode();
  }

  playBombExplode() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Low sub bass drop
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.4);
      oscGain.gain.setValueAtTime(0.35 * this.volume, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      osc.connect(oscGain);
      oscGain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);

      // Distorted explosion noise burst
      const bufferSize = this.ctx.sampleRate * 0.4;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(800, now);
      filter.frequency.linearRampToValueAtTime(150, now + 0.35);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.25 * this.volume, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      noise.start(now);
    } catch (e) {}
  }

  playBombExplosion() {
    this.playBombExplode();
  }

  playComboFanfare(combo = 3) {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const baseFreq = combo >= 5 ? 659.25 : 523.25;
      const intervals = [1, 1.25, 1.5, 2.0];
      intervals.forEach((ratio, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = this.ctx.currentTime + idx * 0.06;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(baseFreq * ratio, start);
        gain.gain.setValueAtTime(0.14 * this.volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.32);
      });
    } catch (e) {}
  }

  playGoldenFruit() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const notes = [1046.5, 1318.5, 1567.98, 2093, 2637];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = this.ctx.currentTime + idx * 0.05;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.12 * this.volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.38);
      });
    } catch (e) {}
  }

  playFreezeSound() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Ice crystallizing crystalline harmonics
      const freqs = [1760, 2217.46, 2637.02, 3520];
      freqs.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = now + idx * 0.04;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.5, start + 0.35);
        gain.gain.setValueAtTime(0.10 * this.volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.42);
      });
    } catch (e) {}
  }

  playIceFreeze() {
    this.playFreezeSound();
  }

  playFrenzySound() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Fiery power surge rising fanfare
      const notes = [330, 440, 554.37, 659.25, 880, 1108.73];
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = now + idx * 0.045;
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.11 * this.volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.28);
      });
    } catch (e) {}
  }

  playCriticalSlice() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(2800, now + 0.15);
      gain.gain.setValueAtTime(0.18 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch (e) {}
  }

  playLifeLost() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.28);
      gain.gain.setValueAtTime(0.22 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.32);
    } catch (e) {}
  }

  playLifeRestored() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      notes.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const start = now + idx * 0.05;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.12 * this.volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 0.28);
      });
    } catch (e) {}
  }

  playHockeyHit(intensity = 0.5, isWall = false) {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const lvl = Math.max(0.15, Math.min(1, intensity));

      // 1. Resonant table-body / striker knock
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isWall ? 'triangle' : 'sine';
      const baseHz = isWall ? 190 + lvl * 240 : 280 + lvl * 460;
      osc.frequency.setValueAtTime(baseHz, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(70, baseHz * 0.36), now + 0.075);
      gain.gain.setValueAtTime((isWall ? 0.16 : 0.25) * lvl * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);

      // 2. Crisp acrylic/polycarbonate surface clack transient
      const clackLen = Math.floor(this.ctx.sampleRate * 0.022);
      const buf = this.ctx.createBuffer(1, clackLen, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < clackLen; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (clackLen * 0.28));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isWall ? 1800 + lvl * 1200 : 2400 + lvl * 1800, now);
      filter.Q.setValueAtTime(1.8, now);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime((isWall ? 0.22 : 0.34) * lvl * this.volume, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
    } catch (e) {}
  }

  playGoalHorn(scoredByPlayer = true) {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(480, now + 0.65);
      filter.connect(this.ctx.destination);

      const chord = scoredByPlayer ? [146.83, 220.0, 293.66, 440.0] : [130.81, 185.0, 246.94];
      chord.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime((idx - 1) * 4, now);
        gain.gain.setValueAtTime(0.08 * this.volume, now);
        gain.gain.setValueAtTime(0.085 * this.volume, now + 0.26);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
        osc.connect(gain);
        gain.connect(filter);
        osc.start(now);
        osc.stop(now + 0.66);
      });
    } catch (e) {}
  }

  playHockeyServe() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(150, now + 0.08);
      gain.gain.setValueAtTime(0.14 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch (e) {}
  }

  // ── Stick & Span Studio (Structural Engineering) Sound FX ──────────────

  playStickPlace(material = 'wood') {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const jitter = 0.92 + Math.random() * 0.16;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      if (material === 'steel') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(980 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(520 * jitter, now + 0.08);
        gain.gain.setValueAtTime(0.14 * this.volume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      } else if (material === 'cable') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(540 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(680 * jitter, now + 0.11);
        gain.gain.setValueAtTime(0.12 * this.volume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      } else {
        // Warm hollow wood tap
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(360 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(140 * jitter, now + 0.065);
        gain.gain.setValueAtTime(0.18 * this.volume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      }
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch (e) {}
  }

  playWoodCreak(intensity = 0.7) {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const dur = 0.14;
      const bufSize = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        const pulse = Math.sin((i / bufSize) * Math.PI * 14) > 0 ? 1 : 0.25;
        data[i] = (Math.random() * 2 - 1) * pulse * Math.exp(-i / (bufSize * 0.65));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(280 + intensity * 380, now);
      filter.Q.setValueAtTime(6.0, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.09 * Math.min(1, intensity) * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch (e) {}
  }

  playStructureSnap(material = 'wood') {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const dur = material === 'steel' ? 0.22 : 0.16;
      const bufSize = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.28));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(material === 'steel' ? 1600 : 880, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + dur);
      filter.Q.setValueAtTime(2.2, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.26 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch (e) {}
  }

  playWeightDrop() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      gain.gain.setValueAtTime(0.22 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch (e) {}
  }

  playTrainHorn() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Classic two-tone railway chord (D4 + F#4)
      [293.66, 369.99].forEach((freq) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(950, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.09 * this.volume, now + 0.04);
        gain.gain.setValueAtTime(0.08 * this.volume, now + 0.34);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.58);
      });
    } catch (e) {}
  }

  // ── Nitro Wreckers 3D Sound FX ─────────────────────────────────────────

  playTurretZap() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(760 + Math.random() * 120, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.06);
      gain.gain.setValueAtTime(0.07 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch (e) {}
  }

  playCrateSmash() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const dur = 0.12;
      const bufSize = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(640, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch (e) {}
  }

  playBarrelBoom() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.34);
      gain.gain.setValueAtTime(0.32 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    } catch (e) {}
  }

  playThunder() {
    if (this.muted || this.volume <= 0) return;
    const nowMs = performance.now();
    if (this._lastThunderMs && nowMs - this._lastThunderMs < 2200) return;
    this._lastThunderMs = nowMs;
    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;
    try {
      if (!this._noiseBuf) {
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        this._noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = this._noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      }
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuf;
      src.loop = true;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(190, now);
      lp.frequency.exponentialRampToValueAtTime(55, now + 1.4);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.01, now);
      g.gain.linearRampToValueAtTime(0.28 * this.volume, now + 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      src.connect(lp);
      lp.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 1.55);
    } catch (e) {}
  }

  playRampLaunch() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.18);
      gain.gain.setValueAtTime(0.14 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch (e) {}
  }

  playShockwaveSlam() {
    if (this.muted || this.volume <= 0) return;
    this.init();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
      gain.gain.setValueAtTime(0.24 * this.volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    } catch (e) {}
  }

  playCrash(intensity = 0.7) {
    if (this.muted || this.volume <= 0) return;
    const nowMs = performance.now();
    if (this._lastCrashMs && nowMs - this._lastCrashMs < 160) return;
    this._lastCrashMs = nowMs;
    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const lvl = Math.max(0.2, Math.min(1, intensity)) * this.volume;
      // Low thud
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
      gain.gain.setValueAtTime(0.26 * lvl, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
      // Scrape / crunch burst
      if (!this._noiseBuf) {
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        this._noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = this._noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 680;
      bp.Q.value = 1.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.18 * lvl, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.15);
    } catch (e) {}
  }

  playGearShift() {
    if (this.muted || this.volume <= 0 || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.065);
      g.gain.setValueAtTime(0.08 * this.volume, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch (e) {}
  }

  playTurboBlowoff() {
    if (this.muted || this.volume <= 0 || !this.ctx || this.ctx.state !== 'running' || !this._noiseBuf) return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this._noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now);
      bp.frequency.exponentialRampToValueAtTime(950, now + 0.14);
      bp.Q.value = 3.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.065 * this.volume, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.16);
    } catch (e) {}
  }

  updateCarAudio({ speed = 0, boosting = false, active = true, slipping = false } = {}) {
    if (!active || this.muted || this.volume <= 0 || !this.ctx || this.ctx.state !== 'running') {
      if (this._engGain && this.ctx) {
        const t = this.ctx.currentTime;
        this._engGain.gain.setTargetAtTime(0, t, 0.06);
        this._squealGain?.gain.setTargetAtTime(0, t, 0.05);
        this._windGain?.gain.setTargetAtTime(0, t, 0.06);
        this._nitroGain?.gain.setTargetAtTime(0, t, 0.05);
      }
      return;
    }
    try {
      if (this.musicEnabled && !this._musicTimer) this.startMusic();
      if (!this._engOsc) {
        const osc = this.ctx.createOscillator();
        const sub = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        sub.type = 'triangle';
        filter.type = 'lowpass';
        filter.frequency.value = 180;
        gain.gain.value = 0;
        osc.connect(filter);
        sub.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        sub.start();
        this._engOsc = osc;
        this._engSub = sub;
        this._engFilter = filter;
        this._engGain = gain;

        // Shared looping noise buffer for tire squeal, wind rush, and nitro whoosh
        if (!this._noiseBuf) {
          const len = Math.floor(this.ctx.sampleRate * 0.5);
          this._noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const ch = this._noiseBuf.getChannelData(0);
          for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        }
        const squealSrc = this.ctx.createBufferSource();
        squealSrc.buffer = this._noiseBuf;
        squealSrc.loop = true;
        const squealFilter = this.ctx.createBiquadFilter();
        squealFilter.type = 'bandpass';
        squealFilter.frequency.value = 1180;
        squealFilter.Q.value = 7.5;
        const squealGain = this.ctx.createGain();
        squealGain.gain.value = 0;
        squealSrc.connect(squealFilter);
        squealFilter.connect(squealGain);
        squealGain.connect(this.ctx.destination);
        squealSrc.start();
        this._squealGain = squealGain;

        const windSrc = this.ctx.createBufferSource();
        windSrc.buffer = this._noiseBuf;
        windSrc.loop = true;
        const windFilter = this.ctx.createBiquadFilter();
        windFilter.type = 'lowpass';
        windFilter.frequency.value = 460;
        const windGain = this.ctx.createGain();
        windGain.gain.value = 0;
        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(this.ctx.destination);
        windSrc.start();
        this._windFilter = windFilter;
        this._windGain = windGain;

        const nitroSrc = this.ctx.createBufferSource();
        nitroSrc.buffer = this._noiseBuf;
        nitroSrc.loop = true;
        const nitroFilter = this.ctx.createBiquadFilter();
        nitroFilter.type = 'bandpass';
        nitroFilter.frequency.value = 760;
        nitroFilter.Q.value = 1.6;
        const nitroGain = this.ctx.createGain();
        nitroGain.gain.value = 0;
        nitroSrc.connect(nitroFilter);
        nitroFilter.connect(nitroGain);
        nitroGain.connect(this.ctx.destination);
        nitroSrc.start();
        this._nitroGain = nitroGain;
      }
      const now = this.ctx.currentTime;
      const ratio = Math.min(1, Math.max(0, speed / 34));
      // 5-speed simulated transmission RPM sawtooth
      const gear = Math.min(5, Math.max(1, Math.floor(ratio * 4.99) + 1));
      if (gear > this._lastGear) this.playGearShift();
      this._lastGear = gear;
      if (this._wasBoosting && !boosting && speed > 10) this.playTurboBlowoff();
      this._wasBoosting = boosting;

      const gearSpan = 1 / 5;
      const gearPos = Math.min(1, Math.max(0.18, ((ratio - (gear - 1) * gearSpan) / gearSpan) * 0.78 + 0.22));
      const baseHz = 48 + gearPos * 96 + (boosting ? 22 : 0);
      this._engOsc.frequency.setTargetAtTime(baseHz, now, 0.045);
      this._engSub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.045);
      this._engFilter.frequency.setTargetAtTime(180 + gearPos * 560 + (boosting ? 320 : 0), now, 0.05);
      this._engGain.gain.setTargetAtTime((0.032 + gearPos * 0.038 + (boosting ? 0.025 : 0)) * this.volume, now, 0.05);

      // Tire squeal on drift/hard braking
      const squealLvl = slipping ? Math.min(1, speed / 22) * 0.055 * this.volume : 0;
      this._squealGain?.gain.setTargetAtTime(squealLvl, now, 0.05);

      // Wind rush at high speed (> 18 m/s)
      const windRatio = Math.max(0, (speed - 18) / 20);
      this._windFilter?.frequency.setTargetAtTime(380 + windRatio * 620, now, 0.08);
      this._windGain?.gain.setTargetAtTime(Math.min(1, windRatio) * 0.045 * this.volume, now, 0.08);

      // Nitro whoosh
      this._nitroGain?.gain.setTargetAtTime(boosting ? 0.055 * this.volume : 0, now, 0.06);
    } catch (e) {}
  }

  updateAltitudeWind(altitude = 0) {
    if (!this._windGain || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    try {
      const t = this.ctx.currentTime;
      const ratio = Math.max(0, Math.min(1, (altitude - 10) / 24));
      this._windFilter?.frequency.setTargetAtTime(280 + ratio * 420, t, 0.12);
      this._windGain.gain.setTargetAtTime(ratio * 0.028 * this.volume, t, 0.12);
    } catch (e) {}
  }

  stopCarAudio() {
    if (this._engGain && this.ctx) {
      try {
        const t = this.ctx.currentTime;
        this._engGain.gain.setTargetAtTime(0, t, 0.04);
        this._squealGain?.gain.setTargetAtTime(0, t, 0.04);
        this._windGain?.gain.setTargetAtTime(0, t, 0.04);
        this._nitroGain?.gain.setTargetAtTime(0, t, 0.04);
      } catch (e) {}
    }
  }
}

export const sounds = new SoundSystem();
export default sounds;
