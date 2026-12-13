// Run from a Git checkout that includes the 6.9 release.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const vm = require('node:vm');
const { benchmark, makeBlocks, randomFrom } = require('./paired-fixture.cjs');

const previous = execFileSync('git', ['show', '98636be67bab373ffc0625efe3cc0d840d99ee06:js/benchmark.js'], {
  cwd: path.join(__dirname, '..'), encoding: 'utf8'
});
const v69 = vm.runInNewContext(previous + '\ncreateAimBenchmark(-0.07, 0.02)');
const runs = 10000;
for (const gain of [0, 0.08, 0.15]) {
  for (const [version, model] of [['6.9', v69], ['6.10', benchmark]]) {
    const random = randomFrom(20261213);
    let recommended = 0;
    for (let n = 0; n < runs; n++) {
      const blocks = makeBlocks(random, (slot, target) => {
        const first = random() < 0.8;
        const base = (target.rad < 1 ? 490 : 550) + 5 * (target.direction ?? target.id);
        const time = (base + (random() - 0.5) * 180 + (first ? 0 : 140)) * (1 - slot * gain);
        return { first, time };
      }, model);
      if (model.comparePaired(blocks).winner === 1) recommended++;
    }
    console.log(JSON.stringify({ version, runs, gain, recommended }));
  }
}
