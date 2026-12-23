import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as nodeModule from 'node:module';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const source = JSON.parse(read('../examples/Studio_sample_project.json'));
source.contentBlocks ??= [];
const context = vm.createContext({});
const run = file => vm.runInContext(read(file), context, { filename: file });
const plain = value => JSON.parse(JSON.stringify(value));
const html = read('index.html');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
assert.deepEqual(scripts, ['sample.js', 'logic.js', 'drawing.js', 'app.js']);
for (const file of scripts.slice(0, -1)) run(file);
assert.deepEqual(plain(context.panelSample), {
  board: source.boards[0], elements: source.elements, contentBlocks: source.contentBlocks
});
const { board, original, target, example, analyzeBoard, effect, clearance, N } = context.panelLab;
assert.deepEqual([board.widthMm, board.heightMm, board.safeMarginMm, board.grid.sizeMm, original.length], [420, 297, 10, 5, 6]);
assert.deepEqual(plain(example()), source.elements);
const scenarios = ['reset', 'improve', 'worsen'].map(name => example(name));
const metrics = ['whitespaceRatio','continuityScore','balanceScore','overcrowdedCellCount','gridAlignment','spacingConsistency'];
const results = scenarios.map(analyzeBoard);
assert.deepEqual(results.map(r => metrics.map(key => r[key])), [
  [25.87, 100, 88.72, 1124, 83.33, 93.74],
  [26.69, 100, 92.06, 1111, 83.33, 93.38],
  [26.69, 100, 82.75, 1111, 83.33, 93.74]
]);
assert.deepEqual(scenarios.map(items => items[target].yMm), [79, 69, 99]);
assert.deepEqual(results.map(r => r.blank), [414, 427, 427]);
// 상자 면적을 더해도 되는지 먼저 확인한다. 세 배치 모두 보드 안에서 서로 겹치지 않는다.
const boardArea = board.widthMm * board.heightMm;
const boxAreas = scenarios.map(items => {
  for (const [i, a] of items.entries()) {
    assert.ok(clearance(a) >= 0);
    for (const b of items.slice(i + 1)) {
      assert.ok(a.xMm + a.widthMm <= b.xMm || b.xMm + b.widthMm <= a.xMm ||
                a.yMm + a.heightMm <= b.yMm || b.yMm + b.heightMm <= a.yMm, a.name + ' / ' + b.name);
    }
  }
  return items.reduce((sum, e) => sum + e.widthMm * e.heightMm, 0);
});
assert.deepEqual(boxAreas, [77520, 77520, 77520]);
const freeArea = boardArea - boxAreas[0];
const areaLabel = `${freeArea.toLocaleString('en-US')}㎟(약 ${(freeArea / boardArea * 100).toFixed(2)}%)`;
const smallMoves = [78, 77].map(y => {
  const items = example();
  items[target].yMm = y;
  return items;
});
const blanks = smallMoves.map(items => analyzeBoard(items).blank);
assert.deepEqual(blanks, [414, 427]);
// 원본의 올림·내림 식과 별개로, 프레임과 세로 구간이 겹치는 행을 센다.
const rows = [...scenarios, ...smallMoves].map(items => {
  const { yMm, heightMm } = items[target];
  return Array.from({ length: N }, (_, i) => i).filter(i =>
    i * board.heightMm / N < yMm + heightMm && (i + 1) * board.heightMm / N > yMm).length;
});
assert.deepEqual(rows, [27, 26, 26, 27, 26]);
console.log(`Y 78/77mm 빈 칸 ${blanks.join('/')}개 · 원본/두 예시 ${rows.slice(0, 3).join('/')}줄 · 빈 면적 모두 ${areaLabel}`);
assert.deepEqual(results.map(r => r.intrusions.length), [0, 0, 1]);
assert.equal(clearance(scenarios[2][target]), 8);
const shifts = effect(scenarios[1], target, results[1]);
assert.deepEqual([shifts.up.length, shifts.down.length], [13, 26]);
assert.deepEqual(plain(shifts.up), Array.from({length:13}, (_, i) => 9 * 40 + 26 + i));
assert.deepEqual(plain(shifts.down), [35,36].flatMap(y => Array.from({length:13}, (_, i) => y * 40 + 26 + i)));
const multi = example('improve');
multi[0].xMm += 30;
assert.deepEqual(plain(effect(multi, target, analyzeBoard(multi))), plain(shifts));
assert.deepEqual(plain(effect(multi, 1, analyzeBoard(multi))), { up: [], down: [] });
const cases = [...scenarios, ...smallMoves, multi];
for (const distance of [10, 9.99]) {
  for (const patch of [{ xMm: distance }, { yMm: distance }, { xMm: 296 - distance }, { yMm: 107 - distance }]) {
    const items = example();
    Object.assign(items[target], patch);
    assert.equal(clearance(items[target]), distance);
    assert.equal(analyzeBoard(items).intrusions.length, distance < 10 ? 1 : 0);
    cases.push(items);
  }
}
for (let i = 0; i < original.length; i++) {
  for (const patch of [{ xMm: 0 }, { yMm: 0 }, { xMm: 21, yMm: 74.25 },
    { widthMm: 10.5 }, { heightMm: 7.43 }, { xMm: 10, yMm: 10, widthMm: 400, heightMm: 277 },
    { xMm: 0, yMm: 0, widthMm: 420, heightMm: 297 }]) {
    const items = example();
    Object.assign(items[i], patch);
    cases.push(items);
  }
}
assert.equal(analyzeBoard(cases.at(-1)).continuityScore, 0);
assert.ok(cases.some(items => analyzeBoard(items).groups.length > 1));
console.log('샘플 6개 좌표·진단 6축·선택 요소 변화·안전선 네 변 10/9.99mm 통과');
console.table(results.map((r, i) => ({ Y_mm: scenarios[i][target].yMm, 여백_pct: r.whitespaceRatio,
  균형: r.balanceScore, 과밀_칸: r.overcrowdedCellCount, 빈_칸: r.blank })));

let reference;
if (process.features.typescript) {
  reference = await import('../web/src/critique.ts');
} else if (typeof nodeModule.stripTypeScriptTypes === 'function') {
  const js = nodeModule.stripTypeScriptTypes(read('../web/src/critique.ts'));
  reference = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
}
if (reference) {
  for (const [i, items] of cases.entries()) {
    const r = analyzeBoard(items);
    const ref = reference.analyzeBoard({ ...source, elements: plain(items) }, board.id);
    assert.deepEqual(plain(r.cells), ref.density.cells, '밀도 1,600칸 대조 ' + i);
    for (const key of metrics) assert.equal(r[key], ref.density[key] ?? ref.featureVector[key], key + ' ' + i);
    assert.deepEqual(plain(r.groups.slice(0, 8).map(group => group.length)), ref.density.clusters.map(c => c.cellCount));
    assert.ok(ref.gazePath.every(node => node.source === 'heuristic'));
  }
  console.log('원본 critique.ts 대조 통과 · ' + cases.length + '건 × 밀도 1,600칸·여백 덩어리·진단 6축');
} else {
  console.log('원본 critique.ts 대조 생략 · 현재 Node가 TypeScript 형식 제거를 지원하지 않습니다.');
}

const svg = read('preview.svg').replaceAll('\r\n', '\n');
const doc = read('../README.md').split('# ArchiPanel Studio 1.5.0')[0];
assert.match(doc, /\(visual\/index.html\)/);
assert.match(doc, /\(visual\/preview.svg\)/);
const [base, up, down] = results;
const rowChange = `${rows[0]}줄에서 ${rows[1]}줄`;
assert.ok(doc.includes(rowChange) && doc.includes(`빈 칸이 ${up.blank - base.blank}개`));
assert.ok(doc.includes(areaLabel));
const gain = (up.balanceScore - base.balanceScore).toFixed(2);
assert.ok(doc.includes(`밀도 균형은 ${gain}점 오르`));
assert.ok(doc.includes(`밀도 균형은 ${(base.balanceScore - down.balanceScore).toFixed(2)}점 내립`));
const drop = (base.spacingConsistency - up.spacingConsistency).toFixed(2);
assert.ok(doc.includes(`간격 리듬은 ${base.spacingConsistency}점에서 ${up.spacingConsistency}점으로 ${drop}점 내립`));
assert.match(html.split('<details')[0], /id="gridNote".*찬 칸.*실제 빈 면적/);
assert.ok(html.includes(`1mm 옮기면 빈 칸은 ${blanks[0]}개`));
assert.ok(html.includes(`2mm 올리면 프레임이 걸치는 격자가 ${rowChange}로 줄어 빈 칸이 ${blanks[1]}개`));
assert.doesNotMatch(svg, /(?:href=|url\(|<script|<image)/i);
assert.ok(svg.includes(context.drawPanel(original, target)));
assert.ok(svg.includes(context.drawPanel(scenarios[1], target, results[1], shifts)));
for (const [i, r] of results.entries()) {
  const numbers = [r.whitespaceRatio.toFixed(2) + '%', r.balanceScore.toFixed(2) + '점',
    r.overcrowdedCellCount.toLocaleString('en-US'), String(r.blank)];
  const row = doc.split('\n').find(line => line.includes('| ' + scenarios[i][target].yMm + 'mm |'));
  for (const n of numbers) {
    assert.ok(row?.includes(n), 'README ' + n);
    if (i < 2) assert.ok(svg.includes(n), 'SVG ' + n);
  }
}
assert.ok(svg.includes('+' + (results[1].balanceScore - results[0].balanceScore).toFixed(2) + '점'));
assert.ok(svg.includes('증가 ' + shifts.up.length + '칸') && svg.includes('감소 ' + shifts.down.length + '칸'));
assert.doesNotMatch(html + scripts.map(read).join('') + read('style.css'), /https?:|fetch\s*\(|type=["']module|@import|script-src/i);
assert.match(html, /name="viewport"/);
assert.match(read('style.css'), /@media\(max-width: 680px\)/);

// 실제 렌더링 검사가 아니다. 동일한 페이지 스크립트의 입력과 이벤트 연결을 검증한다.
const nodes = new Map();
for (const [, id] of html.matchAll(/ id="([^"]+)"/g)) {
  nodes.set(id, {
    checked: id === 'grid', handlers: {}, attributes: {}, options: [],
    add(option) { this.options.push(option); },
    get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); },
    get validity() { return { valid: this.valueAsNumber >= Number(this.min ?? 0) }; },
    setAttribute(key, v) { this.attributes[key] = v; },
    removeAttribute(key) { delete this.attributes[key]; },
    addEventListener(name, fn) { this.handlers[name] = fn; },
    setPointerCapture() {}, focus() {},
    getBoundingClientRect() { return {width: 375 - 32, height: (375 - 32) * 297 / 420}; }
  });
}
const get = id => nodes.get(id);
context.document = { getElementById: get };
context.Option = class { constructor(text, value) { Object.assign(this, {text, value}); } };
run('app.js');
const event = (id, name, details = {}) => get(id).handlers[name](details);
const edit = (id, value) => { get(id).value = value; event(id, 'input'); };
const start = get('after').innerHTML;
assert.equal(get('element').options.length, 6);
assert.equal(get('yMm').value, 79);
event('improve', 'click');
assert.equal(get('yMm').value, 69);
assert.match(get('values').innerHTML, /92.06점/);
assert.notEqual(get('after').innerHTML, start);
get('element').value = String(original.findIndex(e => e.name === '도면 프레임'));
event('element', 'change');
assert.equal(get('status').textContent, `도면 프레임 · 원본 위치·크기 ｜ 패널 전체 밀도 균형 ${gain}점 상승`);
assert.match(get('impact').textContent, /밀도 증가 0칸 \/ 감소 0칸/);
console.log(`간격 리듬 ${drop}점 하락 · 균형 개선 후 선택 변경 확인 · ${get('status').textContent}`);
event('worsen', 'click');
assert.match(get('safety').textContent, /침범/);
event('reset', 'click');
assert.equal(get('after').innerHTML, start);
edit('xMm', 9.99);
assert.match(get('safety').textContent, /침범/);
edit('xMm', 10);
assert.match(get('safety').textContent, /통과/);
edit('widthMm', 100);
edit('heightMm', 160);
assert.match(get('after').innerHTML, /x="10" y="79" width="100" height="160"/);
edit('yMm', '');
assert.match(get('warning').textContent, /이전 유효값/);
edit('yMm', 200);
assert.match(get('warning').textContent, /이전 유효값/);
edit('yMm', 80);
assert.equal(get('warning').textContent, '');
event('after','keydown',{ key:'ArrowUp', shiftKey:true, preventDefault(){} });
assert.equal(get('yMm').value, 75);
get('grid').checked = false;
event('grid', 'change');
assert.doesNotMatch(get('after').innerHTML, /scale\(10.5 7.425\)/);
event('after','pointerdown',{isPrimary:true, button:0, target:{dataset:{index:'3'}}, pointerId:1, clientX:50, clientY:100});
event('after','pointermove',{pointerId:1, clientX:50 + 343 / 10, clientY:100});
event('after','lostpointercapture');
assert.equal(get('xMm').value, 57);
get('element').value = '2';
event('element','change');
assert.equal(get('heightMm').value, 0);
event('reset','click');
assert.equal(get('after').innerHTML, start);
assert.equal(get('grid').checked, true);
console.log('README·SVG 도형/수치·오프라인 참조·모의 입력/방향키/끌기/초기화 통과 (실제 브라우저 렌더링 제외)');
