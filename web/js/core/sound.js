// Synthesised, quiet UI sounds (Web Audio). Nothing is downloaded.
let ac = null;
let master = null;
let noiseBuf = null;
const cfg = { enabled: true, volume: 0.5, keys: true, profile: 'thocky' };

export const SOUND_PROFILES = {
  thocky: {
    label: 'Thocky Linear (Lubed / Topre)',
    desc: 'Deep, warm, low-frequency thock with soft bottom-out',
    baseFreq: 850,
    q: 2.2,
    bassTone: 110,
  },
  tactile: {
    label: 'Crisp Tactile (Holy Panda / Brown)',
    desc: 'Crisp actuation snap with defined tactile feedback',
    baseFreq: 2400,
    q: 1.6,
    bassTone: 160,
  },
  typewriter: {
    label: 'Soft Typewriter',
    desc: 'Mechanical typewriter strike with light metallic resonance',
    baseFreq: 3800,
    q: 1.2,
    bassTone: 220,
  },
  silent: {
    label: 'Silent',
    desc: 'No keystroke sounds (chime notifications only)',
    baseFreq: 0,
    q: 1.0,
    bassTone: 0,
  },
};

export function configureSound({ enabled, volume, keys, profile } = {}) {
  if (enabled !== undefined) cfg.enabled = enabled;
  if (volume !== undefined) cfg.volume = volume;
  if (keys !== undefined) cfg.keys = keys;
  if (profile !== undefined && SOUND_PROFILES[profile]) cfg.profile = profile;
  if (master) master.gain.value = cfg.volume * 0.55;
}

export function getSoundConfig() {
  return { ...cfg };
}

function ensure() {
  if (!cfg.enabled || cfg.volume <= 0) return null;
  try {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = cfg.volume * 0.55;
      master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.05), ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  } catch {
    return null;
  }
}

function tone(
  freq,
  { dur = 0.09, type = 'sine', gain = 0.18, attack = 0.006, delay = 0, to = null } = {},
) {
  const a = ensure();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function click(gain = 0.22, freq = null, decay = 0.035) {
  if (cfg.profile === 'silent') return;
  const a = ensure();
  if (!a) return;
  const prof = SOUND_PROFILES[cfg.profile] || SOUND_PROFILES.thocky;
  const targetFreq = freq || prof.baseFreq;
  const t0 = a.currentTime;
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.9 + Math.random() * 0.25;
  const bp = a.createBiquadFilter();
  bp.type = cfg.profile === 'thocky' ? 'lowpass' : 'bandpass';
  bp.frequency.value = targetFreq * (0.92 + Math.random() * 0.16);
  bp.Q.value = prof.q;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
  src.connect(bp).connect(g).connect(master);
  src.start(t0);
  if (prof.bassTone > 0) {
    tone(prof.bassTone, { dur: decay, gain: gain * 0.28, type: 'sine' });
  }
}

export const sound = {
  key() {
    if (cfg.keys) click(0.2);
  },
  space() {
    if (!cfg.keys) return;
    const prof = SOUND_PROFILES[cfg.profile] || SOUND_PROFILES.thocky;
    click(0.24, prof.baseFreq * 0.65, 0.045);
  },
  enter() {
    if (!cfg.keys) return;
    const prof = SOUND_PROFILES[cfg.profile] || SOUND_PROFILES.thocky;
    click(0.26, prof.baseFreq * 0.8, 0.05);
    tone(prof.bassTone * 1.5, { dur: 0.06, gain: 0.1, delay: 0.01 });
  },
  backspace() {
    if (!cfg.keys) return;
    const prof = SOUND_PROFILES[cfg.profile] || SOUND_PROFILES.thocky;
    click(0.18, prof.baseFreq * 1.15, 0.025);
  },
  milestone() {
    [587.33, 739.99, 880.0].forEach((f, i) => tone(f, { dur: 0.2, gain: 0.08, delay: i * 0.06 }));
  },
  testClick() {
    click(0.25);
  },
  error() {
    tone(210, { dur: 0.11, type: 'triangle', gain: 0.11, to: 150 });
  },
  tick() {
    click(0.1, 5200);
  },
  select() {
    tone(880, { dur: 0.05, gain: 0.07 });
  },
  success() {
    tone(660, { dur: 0.16, gain: 0.12 });
    tone(990, { dur: 0.22, gain: 0.1, delay: 0.07 });
  },
  partial() {
    tone(520, { dur: 0.14, gain: 0.1 });
    tone(600, { dur: 0.16, gain: 0.08, delay: 0.08 });
  },
  complete() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      tone(f, { dur: 0.32, gain: 0.09, delay: i * 0.075 }),
    );
  },
  unlock() {
    tone(784, { dur: 0.25, gain: 0.08 });
    tone(1175, { dur: 0.35, gain: 0.07, delay: 0.1 });
    tone(1568, { dur: 0.4, gain: 0.05, delay: 0.2 });
  },
};
