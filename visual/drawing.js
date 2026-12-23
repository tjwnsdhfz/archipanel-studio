// 화면과 README 그림에 동일한 mm 좌표, 범례, 셀 표시를 사용한다.
(() => {
  'use strict';
  const { board, N, clearance, original, fields } = globalThis.panelLab;
  const { widthMm: W, heightMm: H, safeMarginMm: m } = board;
  const cw = W / N, ch = H / N;
  const box = e => `x="${e.xMm}" y="${e.yMm}" width="${e.widthMm}" height="${e.heightMm}"`;
  const colors = ['#ede8da', '#ede8da', 'none', '#d7d2c6', '#e5ab8a', '#b4c7c3'];
  const labels = ['분류 문구', '패널 제목', '', '도면', '다이어그램', '렌더'];

  // 가로로 이어진 칸은 하나의 경로로 그린다.
  function runs(ids) {
    const sorted = [...ids].sort((a, b) => a - b);
    let d = '';
    for (let k = 0; k < sorted.length; k++) {
      const first = sorted[k];
      while (sorted[k + 1] === sorted[k] + 1 && sorted[k + 1] % N) k++;
      const w = sorted[k] - first + 1;
      d += `M${first % N} ${Math.floor(first / N)}h${w}v1h-${w}Z`;
    }
    return d;
  }
  function overlay(result, change) {
    const crowded = result.crowded.flatMap((yes, i) => yes ? [i] : []);
    const isolated = result.groups.slice(1).flat();
    const lines = Array.from({length: N - 1}, (_, i) => `M${i+1} 0V${N}M0 ${i+1}H${N}`).join('');
    const marks = (ids, plus) => ids.map(i =>
      `M${i % N + .25} ${Math.floor(i / N) + .5}h.5${plus ? 'm-.25 -.32v.64' : ''}`).join('');
    return `<g transform="scale(${cw} ${ch})">
      <path fill="#b6e4de" d="${runs(result.groups[0] ?? [])}"/>
      <path fill="#8c84bb" d="${runs(isolated)}"/>
      <path fill="#f5b19c" fill-opacity=".85" d="${runs(crowded)}"/>
      <path fill="#a73319" d="${runs(change.up)}"/>
      <path fill="#00665d" d="${runs(change.down)}"/>
      <path fill="none" stroke="#173936" stroke-opacity=".27" stroke-width=".045" d="${lines}"/>
      <path stroke="white" stroke-width=".15" d="${marks(change.up, true)}${marks(change.down, false)}"/>
    </g>`;
  }
  function drawing(items, selected, result, change) {
    let plates = '', outlines = '', names = '', hits = '';
    items.forEach((e, i) => {
      const { xMm: x, yMm: y, widthMm: w, heightMm: h } = e;
      const active = selected === i;
      const stroke = clearance(e) < m ? '#b82510' : active ? '#003d38' : '#414a46';
      const edge = h === 0 ? `<path d="M${x} ${y}h${w}"/>` : `<rect ${box(e)}/>`;
      plates += `<rect ${box(e)} fill="${colors[i]}" fill-opacity=".85"/>`;
      const line = `<g fill="none" stroke="${stroke}" stroke-width="${active ? 2 : .65}">${edge}</g>`;
      outlines = active ? outlines + line : line + outlines;
      const size = Math.min(i === 1 ? 16 : 13, h * .8, w / (labels[i].length + 1));
      if (size >= 6 && labels[i]) {
        names += `<text x="${x + w / 2}" y="${y + h / 2 + size * .33}" text-anchor="middle" font-size="${size}" font-weight="700" fill="#172925" stroke="#fffdf6" stroke-width="2" paint-order="stroke">${labels[i]}</text>`;
      }
      const hit = `<rect data-index="${i}" x="${x}" y="${y - Math.max(0, 7-h)/2}" width="${w}" height="${Math.max(7,h)}" fill="transparent"/>`;
      hits = active ? hits + hit : hit + hits;
    });
    const old = original[selected];
    const ghost = fields.some(key => items[selected][key] !== old[key])
      ? `<rect ${box({...old, heightMm: old.heightMm || .45})} fill="none" stroke="#26221d" stroke-dasharray="4 3" stroke-width="1"/>` : '';
    return `<rect width="${W}" height="${H}" fill="#fffcf4"/>${plates}
${result ? overlay(result, change) : ''}
      <rect x="${m}" y="${m}" width="${W-2*m}" height="${H-2*m}" fill="none" stroke="#515c57" stroke-width=".8" stroke-dasharray="2 2"/>
      ${ghost}${outlines}${names}${hits}`;
  }
  globalThis.drawPanel = drawing;
})();
