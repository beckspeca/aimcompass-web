const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = readFileSync(path.join(__dirname, '../js/benchmark.js'), 'utf8');
const benchmark = vm.runInNewContext(source + '\ncreateAimBenchmark(-0.07, 0.02)');
const ladderSource = readFileSync(path.join(__dirname, '../js/ladder.js'), 'utf8');
const ladder = vm.runInNewContext(ladderSource + '\ncreateSensitivityLadder')({ buildTargets: benchmark.buildTargets, blindRules: benchmark.blindRules });

function randomFrom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function makeBlocks(random, observation, model = benchmark) {
  const plan = model.comparisonPlan([0.6, 0.57], 12, 1, 3000, random);
  return plan.map((block, index) => {
    const trials = block.targets.map(target => {
      const { first = true, hit = true, time = 600 } = observation(block.slot, target, Math.floor(index / 2));
      return { targetId: target.id, direction: target.direction, yaw: target.yaw, pitch: target.pitch, rad: target.rad,
        hit, time, click: { d: first ? 0 : target.rad * 2 } };
    });
    return model.scoreBlock(block, trials);
  });
}

module.exports = { benchmark, ladder, randomFrom, makeBlocks };
