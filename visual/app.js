(() => {
  'use strict';
  const { original, board, fields, analyzeBoard, effect, clearance, example, target, clamp, round } = panelLab;
  const byId = id => document.getElementById(id);
  const after = byId('after'), picker = byId('element'), grid = byId('grid');
  const inputs = fields.map(byId);
  const baseline = analyzeBoard(original);
  const metrics = [
    ['whitespaceRatio', '여백 비율', '%'], ['continuityScore', '여백 연속성', '점'],
    ['balanceScore', '밀도 균형', '점'], ['overcrowdedCellCount', '과밀 칸 수', '칸'],
    ['gridAlignment', '격자 정렬', '점'], ['spacingConsistency', '간격 리듬', '점']
  ];
  let items = example(), index = target, drag = null;
  original.forEach((e, i) => picker.add(new Option(e.name, i)));
  const fmt = (v, unit) => unit === '칸' ? String(v) : v.toFixed(2);
  const signed = n => (n > 0 ? '+' : '') + n;
  const direction = v => v === 0 ? '변화 없음' : v > 0 ? '상승' : '하락';

  function render() {
    const e = items[index], from = original[index];
    const result = analyzeBoard(items);
    const change = effect(items, index, result);
    const diff = round(result.balanceScore - baseline.balanceScore);
    const shifts = fields.flatMap((key, i) => e[key] === from[key] ? [] :
      [`${['X', 'Y', '폭', '높이'][i]} ${signed(round(e[key] - from[key]))}mm`]);
    byId('status').textContent = `${e.name} · ${shifts.join(' / ') || '원본 위치·크기'} ｜ 패널 전체 밀도 균형 ${diff ? Math.abs(diff).toFixed(2) + '점 ' : ''}${direction(diff)}`;
    byId('before').innerHTML = drawPanel(original, index);
    after.innerHTML = drawPanel(items, index, grid.checked ? result : null, change);
    after.setAttribute('aria-label', `수정본, ${e.name} 선택. X ${e.xMm}, Y ${e.yMm}mm. 방향키로 이동`);
    byId('beforeValue').textContent = '밀도 균형 ' + baseline.balanceScore.toFixed(2) + '점';
    byId('afterValue').textContent = '밀도 균형 ' + result.balanceScore.toFixed(2) + '점';
    byId('impact').textContent = `${e.name}만 원본과 비교 · 밀도 증가 ${change.up.length}칸 / 감소 ${change.down.length}칸${grid.checked ? '' : ' · 격자 숨김'}`;
    byId('legend').hidden = !grid.checked;
    byId('groups').textContent = `빈 칸 ${result.blank}개 중 가장 큰 덩어리는 ${result.groups[0]?.length ?? 0}칸입니다. 전체 ${result.groups.length}개 덩어리가 있습니다.`;
    const violations = result.intrusions.map(v => v.name + ' ' + clearance(v) + 'mm');
    const safety = byId('safety');
    safety.className = violations.length ? 'bad' : 'good';
    safety.textContent = violations.length ? '침범 · ' + violations.join(', ') : '통과 · 모든 요소가 안전선 안에 있습니다.';
    byId('nearest').textContent = `${e.name}과 가장 가까운 보드 끝 사이 거리 · ${clearance(from)} → ${clearance(e)}mm`;
    byId('values').innerHTML = metrics.map(([key, label, unit]) => {
      const v = result[key], b = baseline[key], d = round(v - b);
      const delta = (d > 0 ? '+' : '') + fmt(d, unit) + (unit === '%' ? '%p' : unit);
      return `<tr><th scope="row">${label}</th><td>${fmt(b,unit)}${unit}</td><td><b>${fmt(v,unit)}${unit}</b></td><td>${delta}</td></tr>`;
    }).join('');
  }

  function sync() {
    picker.value = String(index);
    inputs.forEach((input, i) => {
      input.value = items[index][fields[i]];
      input.removeAttribute('aria-invalid');
    });
    byId('heightMm').min = items[index].shape === 'line' ? 0 : .01;
    byId('warning').textContent = '';
    render();
  }
  function readInputs() {
    const values = inputs.map(input => input.valueAsNumber);
    const [x, y, width, height] = values;
    const invalid = inputs.map((input, i) => !Number.isFinite(values[i]) || !input.validity.valid);
    if (round(x + width, 10) > board.widthMm) invalid[0] = invalid[2] = true;
    if (round(y + height, 10) > board.heightMm) invalid[1] = invalid[3] = true;
    inputs.forEach((input, i) => input.setAttribute('aria-invalid', String(invalid[i])));
    if (invalid.some(Boolean)) {
      byId('warning').textContent = '이전 유효값 표시 중입니다. 보드 안에서 0.01mm 단위로 입력하세요. 폭과 높이는 양수이며 기준선 높이는 0도 가능합니다.';
      return;
    }
    byId('warning').textContent = '';
    fields.forEach((key, i) => { items[index][key] = values[i]; });
    render();
  }
  inputs.forEach(input => input.addEventListener('input', readInputs));
  picker.addEventListener('change', () => { index = Number(picker.value); sync(); });
  grid.addEventListener('change', render);
  for (const name of ['reset', 'improve', 'worsen']) {
    byId(name).addEventListener('click', () => {
      items = example(name);
      index = target;
      grid.checked = true;
      sync();
    });
  }
  function move(x, y) {
    const e = items[index];
    e.xMm = round(clamp(x, 0, board.widthMm - e.widthMm));
    e.yMm = round(clamp(y, 0, board.heightMm - e.heightMm));
    sync();
  }
  after.addEventListener('keydown', event => {
    const step = event.shiftKey ? board.grid.sizeMm : 1;
    const delta = {ArrowLeft: [-step,0], ArrowRight: [step,0], ArrowUp: [0,-step], ArrowDown: [0,step]}[event.key];
    if (!delta) return;
    event.preventDefault();
    move(items[index].xMm + delta[0], items[index].yMm + delta[1]);
  });
  after.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.target.dataset.index === undefined) return;
    index = Number(event.target.dataset.index);
    const e = items[index];
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: e.xMm, startY: e.yMm };
    after.setPointerCapture(event.pointerId);
    after.focus({preventScroll: true});
    sync();
  });
  after.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const rect = after.getBoundingClientRect();
    move(drag.startX + Math.round((event.clientX - drag.x) * board.widthMm / rect.width),
         drag.startY + Math.round((event.clientY - drag.y) * board.heightMm / rect.height));
  });
  after.addEventListener('lostpointercapture', () => { drag = null; });
  sync();
})();
