// Synthesised sound: engine hum pitched by speed, tyre scrub, countdown
// lights, scrapes, nitro whoosh and a light bass loop. No audio files.

/** Create the sound engine. Everything is safe to call before the context wakes. */
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;
  let musicTimer = 0;
  let musicStep = 0;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    skidSource = ctx.createBufferSource();
    skidSource.buffer = noise;
    skidSource.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1400;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skidSource.connect(skidFilter).connect(skidGain).connect(master);
    skidSource.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.25, slideTo = null, delay = 0) {
    if (!ensure()) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, vol, freq) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
  }

  const BASS = [55, 55, 65.4, 55, 49, 49, 73.4, 82.4];

  return {
    wake() { ensure(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    /** Engine and tyre levels from the player's speed and slide, each frame. */
    setEngine(speedRatio, slideAmount, racing) {
      if (!ctx || !engineOsc) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(55 + speedRatio * 210, t, 0.05);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + speedRatio * 0.07 : 0, t, 0.08);
      skidGain.gain.setTargetAtTime(Math.min(0.22, slideAmount * 0.22), t, 0.05);
    },
    light(final) {
      if (final) tone(880, 0.35, 'square', 0.22);
      else tone(440, 0.16, 'square', 0.18);
    },
    click() { tone(660, 0.06, 'triangle', 0.15); },
    scrape() { noiseBurst(0.18, 0.3, 2600); },
    bump() { tone(120, 0.12, 'sine', 0.3, 60); noiseBurst(0.08, 0.15, 900); },
    nitro() { noiseBurst(0.4, 0.18, 1800); tone(300, 0.35, 'sawtooth', 0.08, 720); },
    lap(final) {
      tone(660, 0.12, 'triangle', 0.2);
      tone(880, 0.16, 'triangle', 0.2, null, 0.1);
      if (final) tone(1108, 0.3, 'triangle', 0.22, null, 0.22);
    },
    finish() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.22, null, i * 0.13));
    },
    /** Drift banked: a rising coin chime scaled by the chain size. */
    drift(points) {
      const base = 740 + Math.min(400, points);
      tone(base, 0.09, 'triangle', 0.16);
      tone(base * 1.335, 0.12, 'triangle', 0.16, null, 0.06);
    },
    /** Clean apex: one bright ping. */
    apex() { tone(1568, 0.14, 'sine', 0.18); tone(2093, 0.1, 'sine', 0.1, null, 0.05); },
    /** Position gained. */
    position() { tone(587, 0.08, 'square', 0.1); tone(880, 0.12, 'square', 0.1, null, 0.07); },
    /** Podium jingle for the results screen. */
    podium() {
      [392, 523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.3, 'triangle', 0.2, null, i * 0.11));
      tone(1568, 0.5, 'sine', 0.14, null, 0.72);
    },
    /** One bass note every half second while racing; call with the frame delta. */
    music(dt, racing) {
      if (!ctx || !racing) return;
      musicTimer -= dt;
      if (musicTimer <= 0) {
        musicTimer = 0.46;
        tone(BASS[musicStep % BASS.length], 0.4, 'triangle', 0.1);
        if (musicStep % 2 === 0) tone(BASS[musicStep % BASS.length] * 4, 0.12, 'sine', 0.03);
        musicStep += 1;
      }
    },
  };
}
