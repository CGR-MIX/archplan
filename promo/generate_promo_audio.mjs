import { writeFileSync } from 'node:fs';

const SAMPLE_RATE = 44100;
const DURATION = 20.0;
const NUM_SAMPLES = Math.floor(SAMPLE_RATE * DURATION);
const NUM_CHANNELS = 2;

const outPath = process.argv[2] || 'archplan.wav';

const left = new Float64Array(NUM_SAMPLES);
const right = new Float64Array(NUM_SAMPLES);

// Deterministic PRNG (Mulberry32)
let seed = 0x41524348;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function randBipolar() {
  return rand() * 2 - 1;
}

function clamp(x, min, max) {
  return x < min ? min : x > max ? max : x;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function addStereo(idx, lVal, rVal) {
  if (idx >= 0 && idx < NUM_SAMPLES) {
    left[idx] += lVal;
    right[idx] += rVal;
  }
}

function addPan(idx, monoVal, pan) {
  const p = clamp(pan, -1, 1);
  const angle = (p + 1) * 0.25 * Math.PI;
  addStereo(idx, monoVal * Math.cos(angle), monoVal * Math.sin(angle));
}

// ---------------------------------------------------------------------------
// Scene 1 (0.0s - 3.2s): Archival Drafting Sheet
// Warm analog pad (D minor 9 / F major 7: D2, A2, F3, A3, C4, E4)
// + crisp mechanical drafting pen ticks at t=0.4, 0.8, 1.2, 1.8, 2.4s
// ---------------------------------------------------------------------------
{
  const padNotes = [73.42, 110.0, 174.61, 220.0, 261.63, 329.63];
  const phasesL = new Float64Array(padNotes.length);
  const phasesR = new Float64Array(padNotes.length);
  let lpL = 0;
  let lpR = 0;

  const startIdx = 0;
  const endIdx = Math.floor(4.0 * SAMPLE_RATE);

  for (let i = startIdx; i < endIdx; i++) {
    const t = i / SAMPLE_RATE;
    const env = smoothstep(0.0, 0.6, t) * (1 - smoothstep(2.9, 4.0, t));
    if (env <= 0) continue;

    let sumL = 0;
    let sumR = 0;
    for (let n = 0; n < padNotes.length; n++) {
      const f = padNotes[n];
      const detune = 1 + (n % 2 === 0 ? 0.0022 : -0.0022);
      phasesL[n] = (phasesL[n] + f / SAMPLE_RATE) % 1;
      phasesR[n] = (phasesR[n] + (f * detune) / SAMPLE_RATE) % 1;

      const sawL = phasesL[n] * 2 - 1;
      const triL = 1 - 4 * Math.abs(phasesL[n] - 0.5);
      const sawR = phasesR[n] * 2 - 1;
      const triR = 1 - 4 * Math.abs(phasesR[n] - 0.5);

      const weight = n < 2 ? 0.22 : 0.14;
      sumL += (sawL * 0.45 + triL * 0.55) * weight;
      sumR += (sawR * 0.45 + triR * 0.55) * weight;
    }

    // Slow LFO low-pass filter
    const lfo = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.28 * t);
    const cutoff = 320 + lfo * 680;
    const alpha = clamp((2 * Math.PI * cutoff) / SAMPLE_RATE, 0.01, 0.45);
    lpL += alpha * (sumL - lpL);
    lpR += alpha * (sumR - lpR);

    // Soft tape saturation
    const satL = Math.tanh(lpL * 1.6) * 0.42 * env;
    const satR = Math.tanh(lpR * 1.6) * 0.42 * env;
    addStereo(i, satL, satR);
  }

  // Crisp mechanical drafting pen ticks
  const tickTimes = [0.4, 0.8, 1.2, 1.8, 2.4];
  for (let k = 0; k < tickTimes.length; k++) {
    const t0 = tickTimes[k];
    const s0 = Math.floor(t0 * SAMPLE_RATE);
    const len = Math.floor(0.035 * SAMPLE_RATE);
    const pan = (k % 2 === 0 ? -1 : 1) * 0.28;
    let prevNoise = 0;

    for (let j = 0; j < len; j++) {
      const dt = j / SAMPLE_RATE;
      const env = Math.exp(-dt * 180);
      const n = randBipolar();
      const hpNoise = n - prevNoise * 0.85;
      prevNoise = n;

      const clickTone =
        Math.sin(2 * Math.PI * 2600 * dt) * 0.5 +
        Math.sin(2 * Math.PI * 5100 * dt) * 0.35;

      const sample = (hpNoise * 0.35 + clickTone * 0.65) * env * 0.32;
      addPan(s0 + j, sample, pan);
    }
  }
}

// ---------------------------------------------------------------------------
// Scene 2 (3.2s - 7.2s): DDZHILIAN 200 Buildings Extrusion
// Ascending warm marimba/glass arpeggio (16th-note pentatonic: D4, F4, G4, A4, C5, D5, F5)
// with stereo pan + soft sub-bass pulse at 3.2s
// ---------------------------------------------------------------------------
{
  // Soft sub-bass pulse at 3.2s
  const subStart = Math.floor(3.2 * SAMPLE_RATE);
  const subLen = Math.floor(1.4 * SAMPLE_RATE);
  let subPhase = 0;
  for (let j = 0; j < subLen; j++) {
    const dt = j / SAMPLE_RATE;
    const env = smoothstep(0, 0.015, dt) * Math.exp(-dt * 2.6);
    const freq = 73.42 * Math.exp(-dt * 1.4) + 36.71 * (1 - Math.exp(-dt * 1.4));
    subPhase += freq / SAMPLE_RATE;
    const val = Math.sin(2 * Math.PI * subPhase) * env * 0.45;
    addStereo(subStart + j, val, val);
  }

  // 16th-note ascending marimba/glass arpeggio
  const arpNotes = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46];
  const stepDur = 0.125; // 16th note at 120 BPM
  const totalSteps = Math.floor((7.2 - 3.2) / stepDur);

  for (let step = 0; step < totalSteps; step++) {
    const noteTime = 3.2 + step * stepDur;
    const noteIdx = step % arpNotes.length;
    const freq = arpNotes[noteIdx];
    const s0 = Math.floor(noteTime * SAMPLE_RATE);
    const len = Math.floor(0.38 * SAMPLE_RATE);
    const pan = -0.65 + (noteIdx / (arpNotes.length - 1)) * 1.3;
    const sceneFade = smoothstep(3.2, 3.4, noteTime) * (1 - smoothstep(6.8, 7.2, noteTime));

    for (let j = 0; j < len; j++) {
      const dt = j / SAMPLE_RATE;
      const env = smoothstep(0, 0.004, dt) * Math.exp(-dt * 10.5);
      const fund = Math.sin(2 * Math.PI * freq * dt);
      const over2 = Math.sin(2 * Math.PI * freq * 2.0 * dt) * Math.exp(-dt * 18) * 0.35;
      const over4 = Math.sin(2 * Math.PI * freq * 3.98 * dt) * Math.exp(-dt * 28) * 0.18;
      const val = (fund + over2 + over4) * env * 0.22 * sceneFade;
      addPan(s0 + j, val, pan);
    }
  }
}

// ---------------------------------------------------------------------------
// Scene 3 (7.2s - 11.2s): Viaduct Topology & MessageItem.tsx Spotlight
// Shimmering high-register data-packet pings (A5, C6, D6, E6) with stereo delay
// + lock-on chime at t=8.2s
// ---------------------------------------------------------------------------
{
  const pingNotes = [880.0, 1046.5, 1174.66, 1318.51];
  const pingTimes = [
    7.25, 7.5, 7.75, 8.0, 8.45, 8.7, 8.95, 9.2, 9.5, 9.75, 10.0, 10.3, 10.6, 10.85
  ];

  for (let k = 0; k < pingTimes.length; k++) {
    const t0 = pingTimes[k];
    const freq = pingNotes[k % pingNotes.length];
    const pan = (k % 2 === 0 ? -1 : 1) * 0.55;

    // Direct ping + 2 stereo delay taps
    const taps = [
      { delay: 0.0, gain: 0.16, p: pan },
      { delay: 0.17, gain: 0.09, p: -pan * 0.85 },
      { delay: 0.34, gain: 0.045, p: pan * 0.6 }
    ];

    for (const tap of taps) {
      const s0 = Math.floor((t0 + tap.delay) * SAMPLE_RATE);
      const len = Math.floor(0.28 * SAMPLE_RATE);
      for (let j = 0; j < len; j++) {
        const dt = j / SAMPLE_RATE;
        const env = smoothstep(0, 0.003, dt) * Math.exp(-dt * 16);
        const mod = Math.sin(2 * Math.PI * freq * 2.0 * dt) * 0.4 * Math.exp(-dt * 20);
        const val = Math.sin(2 * Math.PI * freq * dt + mod) * env * tap.gain;
        addPan(s0 + j, val, tap.p);
      }
    }
  }

  // Lock-on chime at t=8.2s
  {
    const s0 = Math.floor(8.2 * SAMPLE_RATE);
    const len = Math.floor(1.4 * SAMPLE_RATE);
    const chimeFreqs = [880.0, 1318.51, 1760.0];
    for (let j = 0; j < len; j++) {
      const dt = j / SAMPLE_RATE;
      const env = smoothstep(0, 0.005, dt) * Math.exp(-dt * 3.8);
      let val = 0;
      for (let c = 0; c < chimeFreqs.length; c++) {
        val += Math.sin(2 * Math.PI * chimeFreqs[c] * dt) * (0.14 / (c + 1));
      }
      addStereo(s0 + j, val * env, val * env);
    }
  }
}

// ---------------------------------------------------------------------------
// Scene 4 (11.2s - 15.0s): Git Time-Travel 329 Commits
// Accelerating clockwork/telegraph pulse (6 Hz -> 18 Hz) + rising harmonic swell
// ---------------------------------------------------------------------------
{
  const sStart = Math.floor(11.2 * SAMPLE_RATE);
  const sEnd = Math.floor(15.0 * SAMPLE_RATE);
  let pulsePhase = 0;
  let swellPhase1 = 0;
  let swellPhase2 = 0;
  let swellPhase3 = 0;

  for (let i = sStart; i < sEnd; i++) {
    const t = i / SAMPLE_RATE;
    const progress = (t - 11.2) / 3.8;
    const env = smoothstep(11.2, 11.4, t) * (1 - smoothstep(14.8, 15.0, t));

    // Accelerating pulse 6 Hz -> 18 Hz
    const rate = 6 + 12 * progress;
    const prevPhase = pulsePhase;
    pulsePhase += rate / SAMPLE_RATE;
    if (Math.floor(pulsePhase) > Math.floor(prevPhase)) {
      const tickLen = Math.floor(0.018 * SAMPLE_RATE);
      const pan = Math.sin(progress * Math.PI * 4) * 0.45;
      for (let j = 0; j < tickLen; j++) {
        const dt = j / SAMPLE_RATE;
        const tEnv = Math.exp(-dt * 240);
        const click = Math.sin(2 * Math.PI * (1800 + progress * 1200) * dt) * tEnv * 0.18 * env;
        addPan(i + j, click, pan);
      }
    }

    // Rising harmonic swell
    const baseFreq = 146.83 * (1 + progress * 0.5); // D3 rising toward A3
    swellPhase1 += baseFreq / SAMPLE_RATE;
    swellPhase2 += (baseFreq * 1.5) / SAMPLE_RATE;
    swellPhase3 += (baseFreq * 2.0) / SAMPLE_RATE;

    const swellEnv = Math.pow(progress, 1.4) * env * 0.16;
    const sVal =
      (Math.sin(2 * Math.PI * swellPhase1) * 0.5 +
        Math.sin(2 * Math.PI * swellPhase2) * 0.35 +
        Math.sin(2 * Math.PI * swellPhase3) * 0.25) *
      swellEnv;

    addStereo(i, sVal, sVal);
  }
}

// ---------------------------------------------------------------------------
// Scene 5 (15.0s - 17.8s): Multi-Repo Scale T3Code 7.5M SLOC
// Deep cinematic sub-bass drop (D1/D2) + airy wireframe sweep whoosh + bright chord
// ---------------------------------------------------------------------------
{
  const sStart = Math.floor(15.0 * SAMPLE_RATE);
  const sEnd = Math.floor(17.8 * SAMPLE_RATE);

  // Sub-bass drop
  let subPhase = 0;
  for (let i = sStart; i < sEnd; i++) {
    const dt = (i - sStart) / SAMPLE_RATE;
    const env = smoothstep(0, 0.02, dt) * Math.exp(-dt * 1.35);
    const freq = 73.42 * Math.exp(-dt * 2.5) + 36.71 * (1 - Math.exp(-dt * 2.5));
    subPhase += freq / SAMPLE_RATE;
    const sub = Math.sin(2 * Math.PI * subPhase) * env * 0.52;
    addStereo(i, sub, sub);
  }

  // Airy wireframe sweep whoosh (filtered noise)
  let bp1 = 0;
  let bp2 = 0;
  for (let i = sStart; i < sEnd; i++) {
    const dt = (i - sStart) / SAMPLE_RATE;
    const norm = dt / 2.8;
    const env = Math.sin(Math.PI * clamp(norm, 0, 1)) * 0.26;
    const centerFreq = 300 + Math.sin(Math.PI * norm) * 2600;
    const f = clamp((2 * Math.PI * centerFreq) / SAMPLE_RATE, 0.02, 0.7);
    const noise = randBipolar();
    bp1 += f * (noise - bp1);
    bp2 += f * (bp1 - bp2);
    const whoosh = (bp1 - bp2) * env;
    addStereo(i, whoosh * 0.9, whoosh * 1.1);
  }

  // Bright harmonic chord (D3, A3, D4, F#4, A4, E5)
  const chord = [146.83, 220.0, 293.66, 369.99, 440.0, 659.25];
  for (let i = sStart; i < sEnd; i++) {
    const dt = (i - sStart) / SAMPLE_RATE;
    const env = smoothstep(0.05, 0.5, dt) * (1 - smoothstep(2.2, 2.8, dt));
    let l = 0;
    let r = 0;
    for (let c = 0; c < chord.length; c++) {
      const f = chord[c];
      l += Math.sin(2 * Math.PI * f * dt) * 0.055;
      r += Math.sin(2 * Math.PI * (f * 1.002) * dt) * 0.055;
    }
    addStereo(i, l * env, r * env);
  }
}

// ---------------------------------------------------------------------------
// Scene 6 (17.8s - 20.0s): End Card Stamp
// Warm resonant Dmaj9 / Fmaj9 architectural resolution chord with smooth fade-out
// ---------------------------------------------------------------------------
{
  const sStart = Math.floor(17.8 * SAMPLE_RATE);
  const sEnd = NUM_SAMPLES;
  const resChord = [73.42, 110.0, 146.83, 185.0, 220.0, 277.18, 329.63, 349.23];

  for (let i = sStart; i < sEnd; i++) {
    const dt = (i - sStart) / SAMPLE_RATE;
    const t = i / SAMPLE_RATE;
    const env = smoothstep(17.8, 18.15, t) * (1 - smoothstep(18.7, 20.0, t));
    let l = 0;
    let r = 0;
    for (let c = 0; c < resChord.length; c++) {
      const f = resChord[c];
      const w = c < 2 ? 0.14 : 0.07;
      l += Math.sin(2 * Math.PI * f * dt) * w;
      r += Math.sin(2 * Math.PI * (f * 1.0015) * dt) * w;
    }
    addStereo(i, l * env, r * env);
  }
}

// ---------------------------------------------------------------------------
// Master Bus: Soft-clip within [-0.88, 0.88] & 16-bit PCM WAV Export
// ---------------------------------------------------------------------------
const dataSize = NUM_SAMPLES * NUM_CHANNELS * 2;
const buffer = Buffer.alloc(44 + dataSize);

// RIFF header
buffer.write('RIFF', 0);
buffer.writeUInt32LE(36 + dataSize, 4);
buffer.write('WAVE', 8);
buffer.write('fmt ', 12);
buffer.writeUInt32LE(16, 16); // PCM chunk size
buffer.writeUInt16LE(1, 20); // PCM format
buffer.writeUInt16LE(NUM_CHANNELS, 22);
buffer.writeUInt32LE(SAMPLE_RATE, 24);
buffer.writeUInt32LE(SAMPLE_RATE * NUM_CHANNELS * 2, 28);
buffer.writeUInt16LE(NUM_CHANNELS * 2, 32);
buffer.writeUInt16LE(16, 34); // bits per sample
buffer.write('data', 36);
buffer.writeUInt32LE(dataSize, 40);

let offset = 44;
for (let i = 0; i < NUM_SAMPLES; i++) {
  const lSample = Math.tanh(left[i]) * 0.88;
  const rSample = Math.tanh(right[i]) * 0.88;

  const lInt = Math.max(-32768, Math.min(32767, Math.round(lSample * 32767)));
  const rInt = Math.max(-32768, Math.min(32767, Math.round(rSample * 32767)));

  buffer.writeInt16LE(lInt, offset);
  buffer.writeInt16LE(rInt, offset + 2);
  offset += 4;
}

writeFileSync(outPath, buffer);
