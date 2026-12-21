import { closeSync, openSync, writeSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sampleRate = 16_000;
const durationSeconds = 3 * 60;
const sampleCount = sampleRate * durationSeconds;
// Keep the source itself quiet so browsers that ignore HTMLMediaElement.volume
// (notably mobile Safari) still play the same fixed low-output track.
const amplitude = 0.02;
const scriptDir = dirname(fileURLToPath(import.meta.url));
const outputFile = resolve(scriptDir, "../assets/spy-mask.wav");

let seed = 0x5b10c;
const random = () => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 0x100000000;
};

const vowels = [
  [650, 1080, 2450, 3300],
  [420, 1620, 2400, 3200],
  [760, 1320, 2550, 3450],
  [520, 900, 2280, 3100],
  [310, 1920, 2700, 3600],
];

const formantPhases = [0, 0, 0, 0];
const formants = [0, 0, 0, 0];
const formantAmps = [.95, .7, .38, .22];
let syllableSample = 1;
let syllableLength = 1;
let pitchHz = 130;
let pitchPhase = 0;
let hiss = 0;

function chooseSyllable() {
  const vowel = vowels[Math.floor(random() * vowels.length)];
  for (let index = 0; index < formants.length; index += 1) {
    formants[index] = vowel[index] + random() * 120 - 60;
  }
  pitchHz = 95 + random() * 175;
  syllableLength = Math.floor((.09 + random() * .16) * sampleRate);
  syllableSample = 0;
}

function wrap(phase) {
  return phase > Math.PI * 2 ? phase - Math.PI * 2 : phase;
}

function nextSample(absoluteSample) {
  if (syllableSample >= syllableLength) chooseSyllable();
  const t = syllableSample / syllableLength;
  const envelope = Math.max(0, Math.min(1, t / .14, (1 - t) / .22));

  pitchPhase = wrap(pitchPhase + Math.PI * 2 * pitchHz / sampleRate);
  const glottal = .58 * Math.sin(pitchPhase)
    + .25 * Math.sin(pitchPhase * 2)
    + .12 * Math.sin(pitchPhase * 3);

  let sample = 0;
  for (let index = 0; index < formants.length; index += 1) {
    const vibrato = 1 + .025 * Math.sin(Math.PI * 2 * syllableSample / sampleRate * (4.1 + index));
    formantPhases[index] = wrap(formantPhases[index] + Math.PI * 2 * formants[index] * vibrato / sampleRate);
    sample += Math.sin(formantPhases[index]) * formantAmps[index] * glottal;
  }

  hiss = hiss * .72 + (random() * 2 - 1) * .28;
  sample += hiss * .2;
  sample += (random() * 2 - 1) * (t < .12 ? (1 - t / .12) * .35 : 0);
  syllableSample += 1;

  const fadeSamples = sampleRate * .25;
  const fileFade = Math.min(1, absoluteSample / fadeSamples, (sampleCount - absoluteSample - 1) / fadeSamples);
  return Math.max(-1, Math.min(1, sample * envelope * amplitude * Math.max(0, fileFade)));
}

function wavHeader(dataBytes) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataBytes, 40);
  return header;
}

const file = openSync(outputFile, "w");
writeSync(file, wavHeader(sampleCount * 2));
chooseSyllable();

const chunkSamples = sampleRate;
for (let offset = 0; offset < sampleCount; offset += chunkSamples) {
  const count = Math.min(chunkSamples, sampleCount - offset);
  const chunk = Buffer.allocUnsafe(count * 2);
  for (let index = 0; index < count; index += 1) {
    chunk.writeInt16LE(Math.round(nextSample(offset + index) * 32767), index * 2);
  }
  writeSync(file, chunk);
}
closeSync(file);
console.log(`Generated ${outputFile}`);
