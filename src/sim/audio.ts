/**
 * Procedural Web Audio synthesizer for rain ambiance, wet tire hiss, gravel rumble,
 * smooth touring engine purr, and distant rolling thunder.
 */
export class SimAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private gravelGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = false;
  private thunderTimer = 18;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public initAndEnable(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0;
      this.masterGain.connect(this.ctx.destination);

      // Build 3-second soft pink-ish noise buffer
      const sr = this.ctx.sampleRate;
      const len = sr * 3;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.14) * 1.4));
      }

      // 1. Rain ambiance loop
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1850;
      rainFilter.Q.value = 0.55;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.18;
      rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.masterGain);
      rainSrc.start();

      // 2. Wet tire spray hiss
      const tireSrc = this.ctx.createBufferSource();
      tireSrc.buffer = this.noiseBuffer;
      tireSrc.loop = true;
      const tireFilter = this.ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1100;
      tireFilter.Q.value = 0.85;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0.0;
      tireSrc.connect(tireFilter).connect(this.tireGain).connect(this.masterGain);
      tireSrc.start();

      // 3. Gravel shoulder low rumble
      const gravSrc = this.ctx.createBufferSource();
      gravSrc.buffer = this.noiseBuffer;
      gravSrc.loop = true;
      const gravFilter = this.ctx.createBiquadFilter();
      gravFilter.type = 'lowpass';
      gravFilter.frequency.value = 190;
      this.gravelGain = this.ctx.createGain();
      this.gravelGain.gain.value = 0.0;
      gravSrc.connect(gravFilter).connect(this.gravelGain).connect(this.masterGain);
      gravSrc.start();

      // 4. Smooth AWD touring engine purr
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 62;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 93;

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 220;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.045;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain).connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.enabled = true;
    this.masterGain?.gain.setTargetAtTime(0.45, this.ctx.currentTime, 0.25);
  }

  public setEnabled(on: boolean): void {
    if (on) {
      this.initAndEnable();
    } else {
      this.enabled = false;
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.15);
      }
    }
  }

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenActive = false;
  private sirenTime = 0;

  public setSiren(on: boolean): void {
    if (this.sirenActive === on) return;
    this.sirenActive = on;
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (on) {
      try {
        this.sirenOsc?.stop();
      } catch {}
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.setValueAtTime(0.001, now);
      this.sirenGain.gain.linearRampToValueAtTime(0.15, now + 0.1);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 880;
      filter.Q.value = 3.5;

      this.sirenOsc.connect(filter).connect(this.sirenGain).connect(this.masterGain);
      this.sirenOsc.start(now);
    } else {
      if (this.sirenGain && this.sirenOsc) {
        this.sirenGain.gain.linearRampToValueAtTime(0.001, now + 0.12);
        const osc = this.sirenOsc;
        setTimeout(() => {
          try { osc.stop(); } catch {}
        }, 140);
      }
      this.sirenOsc = null;
      this.sirenGain = null;
    }
  }

  public update(
    dt: number,
    speedMs: number,
    throttle: number,
    onShoulder: boolean,
    rainIntensity: number,
    weather: 'sunny' | 'rainy' | 'snow' = 'rainy',
  ): void {
    if (!this.ctx || !this.enabled || !this.rainGain || !this.tireGain || !this.gravelGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.engineGain) {
      return;
    }

    if (this.sirenActive && this.sirenOsc && this.ctx && this.enabled) {
      this.sirenTime += dt;
      const freq = 620 + Math.abs(Math.sin(this.sirenTime * 5.2)) * 360;
      this.sirenOsc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    }

    const now = this.ctx.currentTime;
    const speedAbs = Math.abs(speedMs);
    const speedNorm = Math.min(1, speedAbs / 28);

    const rainTarget =
      weather === 'sunny' ? 0.0 : weather === 'snow' ? 0.02 + rainIntensity * 0.075 : 0.04 + rainIntensity * 0.22;
    const tireTarget =
      weather === 'sunny'
        ? speedNorm * 0.055
        : weather === 'snow'
          ? speedNorm * (0.04 + rainIntensity * 0.11)
          : speedNorm * (0.04 + rainIntensity * 0.18);

    this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.14);
    this.tireGain.gain.setTargetAtTime(tireTarget, now, 0.08);
    this.gravelGain.gain.setTargetAtTime(onShoulder ? speedNorm * 0.24 : 0.0, now, 0.06);

    const baseFreq = 52 + ((speedAbs * 3.8) % 68) + throttle * 16;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.07);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.505, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(160 + speedNorm * 240 + throttle * 180, now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.032 + speedNorm * 0.035 + throttle * 0.02, now, 0.08);

    // Occasional distant rolling thunder only during heavy rain
    if (weather === 'rainy' && rainIntensity > 0.55) {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = 38 + Math.random() * 44;
        this.playThunder();
      }
    }
  }

  private playThunder(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 95;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.65);
    g.gain.exponentialRampToValueAtTime(0.001, now + 4.2);
    src.connect(filter).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 4.3);
  }

  public playIndicatorTick(high: boolean): void {
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(high ? 920 : 690, now);
    osc.frequency.exponentialRampToValueAtTime(high ? 420 : 320, now + 0.024);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  public playStationChime(): void {
    if (!this.ctx || !this.enabled || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [659.25, 880]; // E5 -> A5 transit chime
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.14;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
      osc.connect(g).connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    }
  }

  public dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.ctx?.close();
    } catch {
      // ignore cleanup errors
    }
    this.ctx = null;
  }
}
