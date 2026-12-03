// audio/synth.js — tiny synthesised sound: engine hum, skid and the
// start beeps. WebAudio only, no audio files, created on first user input.

export function makeSynth() {
  return { ctx: null, engineOsc: null, engineGain: null, skidGain: null, enabled: false };
}

export function ensureAudio(synth) {
  if (synth.ctx || typeof window === 'undefined' || !window.AudioContext) return;
  try {
    synth.ctx = new window.AudioContext();
    synth.engineOsc = synth.ctx.createOscillator();
    synth.engineOsc.type = 'sawtooth';
    synth.engineGain = synth.ctx.createGain();
    synth.engineGain.gain.value = 0;
    const filter = synth.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    synth.engineOsc.connect(filter);
    filter.connect(synth.engineGain);
    synth.engineGain.connect(synth.ctx.destination);
    synth.engineOsc.start();
    // Skid noise: looped white noise through a bandpass, gain by sliding.
    const len = synth.ctx.sampleRate * 0.5;
    const buf = synth.ctx.createBuffer(1, len, synth.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = synth.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const bp = synth.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    synth.skidGain = synth.ctx.createGain();
    synth.skidGain.gain.value = 0;
    src.connect(bp);
    bp.connect(synth.skidGain);
    synth.skidGain.connect(synth.ctx.destination);
    src.start();
    synth.enabled = true;
  } catch {
    synth.enabled = false;
  }
}

/** Engine pitch follows speed; skid gain follows sliding. Call each frame. */
export function updateAudio(synth, { speed, sliding, racing }) {
  if (!synth.enabled || !synth.ctx) return;
  if (synth.ctx.state === 'suspended') synth.ctx.resume().catch(() => {});
  const kmh = Math.abs(speed) * 1.98;
  synth.engineOsc.frequency.value = 55 + kmh * 1.15;
  synth.engineGain.gain.value = racing ? 0.045 + Math.min(0.05, kmh / 4000) : 0;
  if (synth.skidGain) synth.skidGain.gain.value = sliding ? 0.06 : 0;
}

/** Short beep for the countdown / finish. */
export function beep(synth, freq = 880, seconds = 0.12) {
  if (!synth.enabled || !synth.ctx) return;
  const o = synth.ctx.createOscillator();
  const g = synth.ctx.createGain();
  o.type = 'square';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.12, synth.ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, synth.ctx.currentTime + seconds);
  o.connect(g);
  g.connect(synth.ctx.destination);
  o.start();
  o.stop(synth.ctx.currentTime + seconds);
}
