// 실력에 맞춰 바뀌는 표적 크기. 첫 클릭으로 맞히면 조금 작아지고 놓치면 더 크게 커져서, 열에 일곱쯤 맞히는 크기 근처에 머문다. 화면을 건드리지 않는 순수 계산이다
export const adaptRules = Object.freeze({ hit: 0.96, miss: 1.1, min: 0.4, max: 2, skip: 10, need: 25 });

export const nextScale = (scale, hit) => Math.min(adaptRules.max, Math.max(adaptRules.min, scale * (hit ? adaptRules.hit : adaptRules.miss)));

// 처음 몇 개는 자기 크기를 찾아가는 동안이라 빼고, 나머지의 기하 평균을 연습 결과로 쓴다. 표적이 적으면 null
export function settledScale(scales) {
  if (scales.length < adaptRules.need) return null;
  const rest = scales.slice(adaptRules.skip);
  return Math.exp(rest.reduce((s, x) => s + Math.log(x), 0) / rest.length);
}
