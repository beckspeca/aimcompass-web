'use strict';
// 위아래 감도 비교를 3회째부터 8회째까지 매번 판정할 때, 감도를 바꾸라고 하는 누적 비율을 센다.
// 실행: node tests/ladder-simulation.cjs [반복 수]
// 조건: 위쪽 감도가 gain 만큼 빠름. noise 는 표적마다 시간이 흔들리는 정도(로그 표준편차), drift 는 측정마다 감도별로 통째로 달라지는 정도.
const { benchmark, ladder, randomFrom } = require('./paired-fixture.cjs');
const runs = +process.argv[2] || 4000, { maxSessions } = ladder.rules;
const random = randomFrom(20261222);
const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

function session(gain, noise, drift) {
  const shift = [0, drift * gauss(), Math.log(1 - gain) + drift * gauss()];
  const blocks = ladder.plan([1, 0.9, 1.1], 12, 1, 3000, random).map(spec => benchmark.scoreBlock(spec, spec.targets.map(t => {
    const first = random() < 0.8, base = (t.rad < 1 ? 490 : 550) + 5 * t.direction;
    return { targetId: t.id, direction: t.direction, yaw: t.yaw, pitch: t.pitch, rad: t.rad, hit: true,
      time: Math.min(2990, base * Math.exp(noise * gauss() + shift[spec.slot]) + (first ? 0 : 140)), click: { d: first ? 0 : 2 * t.rad } };
  })));
  return ladder.summarize(blocks);
}

// 기록 추이 화면이 개인별로 보여 주는 확률(ladder.spread 와 ladder.power)이 이 모의실험과 맞는지도 함께 적는다
const estimate = (noise, drift, gain) => {
  const list = Array.from({ length: 100 }, () => session(0, noise, drift).arms);
  return ladder.power(ladder.spread([], [1, 2].map(slot => list.map(a => a[slot]).filter(Boolean))), gain, random, runs);
};

for (const [noise, drift] of [[0.15, 0], [0.25, 0.03], [0.35, 0.05]]) for (const gain of [0, 0.05, 0.08, 0.12]) {
  const up = Array(maxSessions + 1).fill(0);
  let down = 0;
  for (let r = 0; r < runs; r++) {
    const list = [];
    for (let k = 1; k <= maxSessions; k++) {
      list.push(session(gain, noise, drift));
      const got = ladder.combine(list);
      if (got.state === 'change') { if (got.winner === 2) for (let j = k; j <= maxSessions; j++) up[j]++; else down++; break; }
      if (got.state === 'keep') break;
    }
  }
  const est = estimate(noise, drift, gain), pct = n => +(100 * n / runs).toFixed(2);
  console.log(JSON.stringify({ noise, drift, gain, 'up@3': pct(up[3]), 'up@5': pct(up[5]), 'up@8': pct(up[8]), wrongWay: pct(down), ...(gain ? { 'est@3': pct(est[3] * runs), 'est@8': pct(est[8] * runs) } : {}) }));
}
