import { performance } from 'node:perf_hooks';
import argon2 from 'argon2';

const password = 'taskflow-benchmark-password-not-for-production';
const options = {
  type: argon2.argon2id,
  memoryCost: 19 * 1024,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
};
const samples = [];

for (let index = 0; index < 7; index += 1) {
  const startedAt = performance.now();
  await argon2.hash(password, options);
  samples.push(performance.now() - startedAt);
}

const sorted = [...samples].sort((left, right) => left - right);
const median = sorted[Math.floor(sorted.length / 2)];
process.stdout.write(
  [
    'Argon2id benchmark (7 hashes; discard results if the machine is under unusual load)',
    `Parameters: memoryCost=${options.memoryCost} KiB, timeCost=${options.timeCost}, parallelism=${options.parallelism}, hashLength=${options.hashLength}`,
    `Samples (ms): ${samples.map((sample) => sample.toFixed(1)).join(', ')}`,
    `Median (ms): ${median.toFixed(1)}`,
    '',
  ].join('\n'),
);
