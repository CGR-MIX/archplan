import fs from "node:fs";

const SAMPLE_RATE = 44100;
const DURATION = 24.0;
const NUM_SAMPLES = Math.floor(SAMPLE_RATE * DURATION);
const outPath = process.argv[2] || "tutorial_audio.wav";

const left = new Float32Array(NUM_SAMPLES);
const right = new Float32Array(NUM_SAMPLES);

let rngState = 0x13572468;
function rand() {
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function addSample(idx, l, r) {
  if (idx >= 0 && idx < NUM_SAMPLES) {
    left[idx] += l;
    right[idx] += r;
  }
}

function addPan(idx, mono, pan) {
  const angle = (pan + 1) * 0.25 * Math.PI;
  addSample(idx, mono * Math.cos(angle), mono * Math.sin(angle));
}

// 1. Background throughout (0..24s): Warm lo-fi architectural ambient pad + vinyl/paper warmth
{
  const chords = [
    { start: 0.0, end: 4.0, notes: [53, 57, 60, 64, 67] },   // Fmaj9
    { start: 4.0, end: 8.0, notes: [52, 55, 59, 62, 67] },   // Emin7
    { start: 8.0, end: 12.0, notes: [50, 53, 57, 60, 64] },  // Dmin9
    { start: 12.0, end: 16.0, notes: [48, 52, 55, 59, 62] }, // Cmaj9
    { start: 16.0, end: 20.0, notes: [50, 53, 57, 60, 64] }, // Dmin9
    { start: 20.0, end: 24.0, notes: [48, 52, 55, 59, 62] }, // Cmaj9
  ];

  for (const chord of chords) {
    const startIdx = Math.floor(chord.start * SAMPLE_RATE);
    const endIdx = Math.min(NUM_SAMPLES, Math.floor(chord.end * SAMPLE_RATE));
    const len = endIdx - startIdx;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const globalT = chord.start + t;
      const fadeIn = Math.min(1, t / 0.6);
      const fadeOut = Math.min(1, (chord.end - chord.start - t) / 0.6);
      const globalFade = globalT > 22.0 ? Math.max(0, (24.0 - globalT) / 2.0) : 1.0;
      const env = fadeIn * fadeOut * globalFade;

      let lSum = 0;
      let rSum = 0;
      for (let n = 0; n < chord.notes.length; n++) {
        const f = midiToFreq(chord.notes[n]);
        const chorusL = Math.sin(2 * Math.PI * 0.23 * globalT + n) * 0.003;
        const chorusR = Math.sin(2 * Math.PI * 0.27 * globalT + n + 1.2) * 0.003;
        const vL =
          Math.sin(2 * Math.PI * f * (1 + chorusL) * globalT) * 0.7 +
          Math.sin(2 * Math.PI * f * 2 * (1 + chorusL) * globalT) * 0.15;
        const vR =
          Math.sin(2 * Math.PI * f * (1 - chorusR) * globalT) * 0.7 +
          Math.sin(2 * Math.PI * f * 2 * (1 - chorusR) * globalT) * 0.15;
        lSum += vL;
        rSum += vR;
      }
      const gain = 0.032 * env;
      addSample(startIdx + i, lSum * gain, rSum * gain);
    }
  }

  // Soft vinyl / paper warmth
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < NUM_SAMPLES; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.min(1, t / 0.5) * (t > 22.5 ? Math.max(0, (24.0 - t) / 1.5) : 1.0);
    const nL = rand() * 2 - 1;
    const nR = rand() * 2 - 1;
    lpL = lpL * 0.92 + nL * 0.08;
    lpR = lpR * 0.92 + nR * 0.08;
    const crackle = rand() > 0.9993 ? (rand() * 2 - 1) * 0.03 : 0;
    addSample(i, (lpL * 0.012 + crackle) * env, (lpR * 0.012 + crackle) * env);
  }
}

// Helper for mechanical keystroke / tick
function triggerClick(timeSec, amp = 0.22, pitch = 1800, pan = 0) {
  const start = Math.floor(timeSec * SAMPLE_RATE);
  const len = Math.floor(0.025 * SAMPLE_RATE);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 180);
    const body = Math.sin(2 * Math.PI * pitch * t) * 0.5 + (rand() * 2 - 1) * 0.5;
    addPan(start + i, body * env * amp, pan);
  }
}

// Helper for crystal bell / marimba ping
function triggerBell(timeSec, freq, amp = 0.25, decay = 4.5, pan = 0) {
  const start = Math.floor(timeSec * SAMPLE_RATE);
  const len = Math.floor(1.8 * SAMPLE_RATE);
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * decay) * (1 - Math.exp(-t * 250));
    const sig =
      Math.sin(2 * Math.PI * freq * t) * 0.75 +
      Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.2 * Math.exp(-t * 8) +
      Math.sin(2 * Math.PI * freq * 3.0 * t) * 0.08 * Math.exp(-t * 14);
    addPan(start + i, sig * env * amp, pan);
  }
}

// Step 1 (0.0s..4.0s, CLI Scan): Keystroke clicks 0.4s..2.2s + confirmation bell at 2.5s
{
  const keyTimes = [0.42, 0.54, 0.65, 0.79, 0.91, 1.02, 1.18, 1.29, 1.44, 1.56, 1.71, 1.85, 1.98, 2.12];
  keyTimes.forEach((t, idx) => {
    triggerClick(t, 0.18 + (idx % 3) * 0.03, 1900 + (idx % 4) * 220, ((idx % 5) - 2) * 0.15);
  });
  triggerBell(2.5, midiToFreq(72), 0.24, 3.8, 0.1);
}

// Step 2 (4.0s..8.0s, Viewport Orbit & Zoom): Stereo breeze 4.5s..6.0s + zoom harmonic glide 6.2s..7.6s
{
  const wStart = Math.floor(4.5 * SAMPLE_RATE);
  const wLen = Math.floor(1.5 * SAMPLE_RATE);
  let bp = 0;
  for (let i = 0; i < wLen; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / 1.5;
    const env = Math.sin(Math.PI * norm);
    const noise = rand() * 2 - 1;
    bp = bp * 0.94 + noise * 0.06;
    const pan = -0.7 + norm * 1.4;
    addPan(wStart + i, bp * env * 0.35, pan);
  }

  const zStart = Math.floor(6.2 * SAMPLE_RATE);
  const zLen = Math.floor(1.4 * SAMPLE_RATE);
  let phase = 0;
  for (let i = 0; i < zLen; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / 1.4;
    const env = Math.sin(Math.PI * norm);
    const freq = 220 + Math.sin(Math.PI * norm) * 165;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const sig = Math.sin(phase) * 0.7 + Math.sin(phase * 2) * 0.2;
    addPan(zStart + i, sig * env * 0.12, Math.sin(norm * Math.PI * 2) * 0.3);
  }
}

// Step 3 (8.0s..12.0s, Reading the Blueprint): Three crystal marimba/bell pings
{
  triggerBell(8.6, midiToFreq(72), 0.24, 4.2, -0.35);  // District Plinths
  triggerBell(9.8, midiToFreq(76), 0.24, 4.2, 0.0);    // Building Height/Color
  triggerBell(11.0, midiToFreq(79), 0.24, 4.2, 0.35);  // Parabolic Viaducts
}

// Step 4 (12.0s..16.0s, Search & Inspector Lock)
{
  // Typing ticks 12.4s..13.2s
  for (let t = 12.4; t <= 13.2; t += 0.11) {
    triggerClick(t, 0.16, 2100, -0.2);
  }

  // Mouse click + 2400Hz radar target lock chirp at 13.5s
  triggerClick(13.5, 0.25, 1400, 0.0);
  const cStart = Math.floor(13.52 * SAMPLE_RATE);
  const cLen = Math.floor(0.18 * SAMPLE_RATE);
  for (let i = 0; i < cLen; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 22);
    const sig = Math.sin(2 * Math.PI * 2400 * t);
    addPan(cStart + i, sig * env * 0.18, 0.15);
  }

  // Data-link arpeggio 14.2s..15.5s
  const arpNotes = [67, 71, 74, 76, 79, 83];
  arpNotes.forEach((midi, idx) => {
    triggerBell(14.2 + idx * 0.2, midiToFreq(midi), 0.16, 6.0, (idx - 2.5) * 0.2);
  });
}

// Step 5 (16.0s..20.0s, Git Timeline & X-Ray Mode)
{
  // Rapid chronological timeline ratchet ticks 16.4s..18.0s
  for (let i = 0; i < 20; i++) {
    const t = 16.4 + i * 0.08;
    triggerClick(t, 0.14, 1500 + i * 45, -0.5 + (i / 19) * 1.0);
  }

  // Sci-fi laser scanline sweep 18.3s..19.6s
  const sStart = Math.floor(18.3 * SAMPLE_RATE);
  const sLen = Math.floor(1.3 * SAMPLE_RATE);
  let phase = 0;
  for (let i = 0; i < sLen; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / 1.3;
    const env = Math.sin(Math.PI * norm);
    const freq = 320 + Math.pow(norm, 1.5) * 1400;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const mod = Math.sin(2 * Math.PI * 18 * t) * 0.3 + 0.7;
    const sig = Math.sin(phase) * mod;
    addPan(sStart + i, sig * env * 0.14, -0.6 + norm * 1.2);
  }
}

// Step 6 (20.0s..24.0s, Export A1 SVG/HTML & Cheat Sheet)
{
  // Crisp camera-shutter / stamp sound at 20.8s
  triggerClick(20.8, 0.35, 950, 0.0);
  triggerClick(20.84, 0.28, 2200, 0.0);

  // Warm resolving Cmaj9 chord fading out smoothly to 0 by 24.0s
  const rStart = Math.floor(20.9 * SAMPLE_RATE);
  const rEnd = NUM_SAMPLES;
  const rNotes = [48, 55, 60, 64, 67, 71, 74];
  for (let i = rStart; i < rEnd; i++) {
    const t = (i - rStart) / SAMPLE_RATE;
    const total = (rEnd - rStart) / SAMPLE_RATE;
    const env = Math.min(1, t / 0.15) * Math.pow(Math.max(0, 1 - t / total), 1.6);
    let sumL = 0;
    let sumR = 0;
    for (let n = 0; n < rNotes.length; n++) {
      const f = midiToFreq(rNotes[n]);
      sumL += Math.sin(2 * Math.PI * f * 0.999 * t);
      sumR += Math.sin(2 * Math.PI * f * 1.001 * t);
    }
    addSample(i, sumL * env * 0.045, sumR * env * 0.045);
  }
}

// Peak normalize safely so it never clips
let peak = 0;
for (let i = 0; i < NUM_SAMPLES; i++) {
  const al = Math.abs(left[i]);
  const ar = Math.abs(right[i]);
  if (al > peak) peak = al;
  if (ar > peak) peak = ar;
}
const normGain = peak > 0.88 ? 0.88 / peak : 1.0;

// Encode 16-bit PCM stereo WAV
const dataBytes = NUM_SAMPLES * 4;
const buffer = Buffer.alloc(44 + dataBytes);

buffer.write("RIFF", 0);
buffer.writeUInt32LE(36 + dataBytes, 4);
buffer.write("WAVE", 8);
buffer.write("fmt ", 12);
buffer.writeUInt32LE(16, 16);
buffer.writeUInt16LE(1, 20);
buffer.writeUInt16LE(2, 22);
buffer.writeUInt32LE(SAMPLE_RATE, 24);
buffer.writeUInt32LE(SAMPLE_RATE * 4, 28);
buffer.writeUInt16LE(4, 32);
buffer.writeUInt16LE(16, 34);
buffer.write("data", 36);
buffer.writeUInt32LE(dataBytes, 40);

let offset = 44;
for (let i = 0; i < NUM_SAMPLES; i++) {
  const l = Math.max(-1, Math.min(1, left[i] * normGain));
  const r = Math.max(-1, Math.min(1, right[i] * normGain));
  buffer.writeInt16LE(Math.round(l * 32767), offset);
  buffer.writeInt16LE(Math.round(r * 32767), offset + 2);
  offset += 4;
}

fs.writeFileSync(outPath, buffer);
console.log(`Generated ${outPath} (${DURATION}s, ${SAMPLE_RATE}Hz, stereo 16-bit PCM)`);