// 결과를 그림 한 장으로 저장한다. 이 PC에만 저장하고 어디로도 보내지 않는다
import { camera, canvas, renderer, scene } from './engine.js';

const W = 1200, H = 630, SANS = '"Pretendard","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif', NUM = `"Barlow Num",${SANS}`;

// 넘치는 글자는 크기를 줄여 한 줄에 맞춘다
function line(g, text, x, y, max, size, weight, family, color) {
  let s = size;
  do g.font = `${weight} ${s}px ${family}`; while (g.measureText(text).width > max && (s -= 2) > 12);
  g.fillStyle = color; g.fillText(text, x, y);
  return g.measureText(text).width;
}

// d: { eyebrow, value, caption, accent, stats: [[이름, 값], …] }
export async function drawShare(d) {
  if (document.fonts?.load) await Promise.all([500, 600, 700].map(w => document.fonts.load(`${w} 40px "Barlow Num"`))).catch(() => {});
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0d1116'; g.fillRect(0, 0, W, H);
  try {   // 연습장 화면을 배경으로 쓴다. 그린 직후에만 읽을 수 있어 바로 한 장 그린다
    renderer.render(scene, camera);
    const k = Math.max(W / canvas.width, H / canvas.height), w = canvas.width * k, h = canvas.height * k;
    g.drawImage(canvas, (W - w) / 2, (H - h) / 2, w, h);
  } catch (e) { /* 배경 없이도 그림은 완성된다 */ }
  const shade = g.createLinearGradient(0, 0, W, 0);
  shade.addColorStop(0, 'rgba(10,13,17,.95)'); shade.addColorStop(0.6, 'rgba(10,13,17,.86)'); shade.addColorStop(1, 'rgba(10,13,17,.55)');
  g.fillStyle = shade; g.fillRect(0, 0, W, H);
  g.fillStyle = d.accent; g.fillRect(0, 0, 10, H);
  g.textBaseline = 'alphabetic';
  line(g, d.eyebrow, 72, 92, 820, 28, 500, SANS, '#b4bfc9');
  line(g, d.caption, 72, 178, 1000, 38, 700, SANS, '#edf1f4');
  line(g, d.value, 68, 342, 1000, 170, 600, NUM, d.accent);
  const col = (W - 144) / d.stats.length;
  g.fillStyle = 'rgba(214,230,242,.26)'; g.fillRect(72, 412, W - 144, 1);
  d.stats.forEach(([name, value], i) => {
    line(g, name, 72 + col * i, 460, col - 24, 22, 500, SANS, '#9ba7b2');
    line(g, value, 72 + col * i, 506, col - 24, 38, 600, NUM, '#edf1f4');
  });
  line(g, 'AimCompass', 72, 582, 400, 28, 700, NUM, '#edf1f4');
  g.textAlign = 'right';
  line(g, new Date().toLocaleDateString('ko-KR'), W - 72, 582, 400, 22, 500, SANS, '#9ba7b2');
  return c;
}

export async function saveShare(d) {
  const c = await drawShare(d), blob = await new Promise(res => c.toBlob(res, 'image/png'));
  if (!blob) throw new Error('그림을 만들지 못했습니다');
  const t = new Date(), z = n => String(n).padStart(2, '0'), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = `AimCompass_${t.getFullYear()}${z(t.getMonth() + 1)}${z(t.getDate())}_${z(t.getHours())}${z(t.getMinutes())}${z(t.getSeconds())}.png`;
  a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// 누를 때의 값으로 그린다(블라인드 비교를 마치면 판정이 바뀔 수 있다)
export function bindShare(button, data) {
  const label = button.textContent;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await saveShare(data()); button.textContent = '저장했습니다'; } catch (e) { button.textContent = '저장하지 못했습니다'; }
    button.disabled = false;
    setTimeout(() => { button.textContent = label; }, 2500);
  });
}
