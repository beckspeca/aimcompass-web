// Run with node tests/compare-simulation.cjs. Each rule sees the same 32 trials.
const { benchmark, makeBlocks, randomFrom } = require('./paired-fixture.cjs');
const runs = 10000;
for (const gain of [0, 0.08, 0.15]) {
  const random = randomFrom(20261213);
  let legacy = 0, paired = 0;
  for (let n = 0; n < runs; n++) {
    const blocks = makeBlocks(random, (slot, target) => {
      const first = random() < 0.8;
      const base = (target.rad < 1 ? 490 : 550) + 5 * target.id;
      const time = (base + (random() - 0.5) * 180 + (first ? 0 : 140)) * (1 - slot * gain);
      return { first, time };
    });
    const result = benchmark.comparePaired(blocks);
    if (result.legacy === 1) legacy++;
    if (result.winner === 1) paired++;
  }
  console.log(JSON.stringify({ runs, gain, legacy, paired }));
}
