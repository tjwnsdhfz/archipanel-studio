// web/src/critique.ts에서 배치 비교에 필요한 축만 이식했다.
(() => {
  'use strict';
  const { board, elements: original, contentBlocks = [] } = globalThis.panelSample;
  const { widthMm: W, heightMm: H, safeMarginMm: margin } = board;
  const N = 40;
  const round = (v, digits = 2) => Number(v.toFixed(digits));
  const clamp = (v, min = 0, max = 100) => Math.min(max, Math.max(min, v));
  const fields = ['xMm', 'yMm', 'widthMm', 'heightMm'];
  const scenarios = { improve: -10, worsen: 20 };
  const target = original.findIndex(e => e.id === 'sample-field-3');
  function example(name) {
    return original.map((e, i) => ({ ...e, yMm: e.yMm + (i === target ? scenarios[name] ?? 0 : 0) }));
  }

  function luminance(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) hex = '#777777';
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return r * .2126 + g * .7152 + b * .0722;
  }
  function visualWeight(e) {
    const area = clamp(e.widthMm * e.heightMm / (W * H), 0, 1);
    const block = contentBlocks.find(b => b.boardId === board.id && b.status === 'approved' && b.elementIds.includes(e.id));
    const semantic = block ? .82 + block.importance * .105 : .88;
    const type = { image: 1.18, psd_layer: 1.18, pdf: 1.08, text: 1 }[e.type] ?? .72;
    let text = 1;
    if (e.type === 'text') {
      const a = luminance(e.color), b = luminance(board.backgroundColor);
      const contrast = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      const role = { title: 1.35, section: 1.15, body: .88, caption: .68 }[e.styleRole];
      text = clamp(e.fontSizePt / 64, .2, 1.8) * role * clamp(contrast / 7, .35, 1.25) * clamp(e.weight / 500, .7, 1.5);
    }
    const bias = 1.08 - .08 * ((e.xMm + e.widthMm / 2) / W + (e.yMm + e.heightMm / 2) / H) / 2;
    return Math.sqrt(Math.max(.0001, area)) * type * text * semantic * bias * e.opacity;
  }

  // 빈 칸은 상하좌우로만 연결한다. 그림에도 같은 인덱스를 사용한다.
  function connectedBlanks(cells) {
    const free = cells.map(v => v < .055);
    const groups = [];
    for (let start = 0; start < cells.length; start++) {
      if (!free[start]) continue;
      const group = [start];
      free[start] = false;
      for (let p = 0; p < group.length; p++) {
        const i = group[p];
        const neighbors = [i - N, i + N];
        if (i % N) neighbors.push(i - 1);
        if (i % N < N - 1) neighbors.push(i + 1);
        for (const j of neighbors) {
          if (free[j]) { free[j] = false; group.push(j); }
        }
      }
      groups.push(group);
    }
    return groups.sort((a, b) => b.length - a.length);
  }

  function densityAnalysis(elements) {
    const weights = elements.map(visualWeight);
    const max = Math.max(.0001, ...weights);
    const raw = Array(N * N).fill(0);
    elements.forEach((e, i) => {
      const left = Math.max(0, Math.floor(e.xMm / W * N));
      const top = Math.max(0, Math.floor(e.yMm / H * N));
      const right = Math.min(N, Math.ceil((e.xMm + e.widthMm) / W * N));
      const bottom = Math.min(N, Math.ceil((e.yMm + e.heightMm) / H * N));
      const contribution = clamp(weights[i] / max * 1.9, .12, 1.15) * e.opacity;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) raw[y * N + x] += contribution;
      }
    });
    const groups = connectedBlanks(raw);
    const blank = groups.reduce((sum, group) => sum + group.length, 0);
    const sums = [0, 0, 0, 0];
    raw.forEach((v, i) => {
      sums[(i >= N * N / 2 ? 2 : 0) + (i % N >= N / 2 ? 1 : 0)] += Math.min(v, 1.5);
    });
    const avg = sums.reduce((a, b) => a + b, 0) / 4;
    const deviation = sums.reduce((sum, v) => sum + Math.abs(v - avg), 0);
    // 원본처럼 임계 판정은 반올림 전에 한다.
    return {
      cells: raw.map(v => round(v, 3)), groups, blank,
      crowded: raw.map(v => v > 1.05),
      whitespaceRatio: round(blank / raw.length * 100),
      continuityScore: round(blank ? groups[0].length / blank * 100 : 0),
      balanceScore: round(avg <= .001 ? 0 : clamp(100 - deviation / (avg * 4) * 100)),
      overcrowdedCellCount: raw.filter(v => v > 1.05).length
    };
  }

  function gridAlignment(elements) {
    const step = Math.max(.1, board.grid.sizeMm || 5);
    const edges = elements.flatMap(e => [e.xMm, e.yMm, e.xMm + e.widthMm, e.yMm + e.heightMm]);
    const scores = edges.map(v => 1 - Math.min(1, Math.abs(v / step - Math.round(v / step))));
    return scores.length ? round(clamp(scores.reduce((a, b) => a + b, 0) / scores.length * 100)) : 0;
  }

  function spacingConsistency(elements) {
    if (elements.length < 3) return 100;
    const gaps = [];
    const xs = [...elements].sort((a, b) => a.xMm - b.xMm);
    const ys = [...elements].sort((a, b) => a.yMm - b.yMm);
    for (let i = 1; i < elements.length; i++) {
      const dx = xs[i].xMm - (xs[i - 1].xMm + xs[i - 1].widthMm);
      const dy = ys[i].yMm - (ys[i - 1].yMm + ys[i - 1].heightMm);
      if (dx >= 0) gaps.push(dx / W);
      if (dy >= 0) gaps.push(dy / H);
    }
    if (gaps.length < 2) return 75;
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const variance = gaps.reduce((sum, v) => sum + (v - mean) ** 2, 0) / gaps.length;
    return round(clamp(100 - Math.sqrt(variance) * 650));
  }

  // 안전선은 별도 비교용이다. preflight.ts의 outside-board와 구별한다.
  function clearance(e) {
    return round(Math.min(e.xMm, e.yMm, W - e.xMm - e.widthMm, H - e.yMm - e.heightMm), 10);
  }
  function analyzeBoard(items) {
    const elements = items.filter(e => e.boardId === board.id && e.visible && e.type !== 'group');
    return { ...densityAnalysis(elements), gridAlignment: gridAlignment(elements),
      spacingConsistency: spacingConsistency(elements), intrusions: elements.filter(e => clearance(e) < margin) };
  }
  // 다른 편집은 그대로 둔 채 선택 요소만 원위치·원크기로 돌린 경우와 비교한다.
  function effect(items, index, current) {
    const reference = analyzeBoard(items.map((e, i) => i === index ? original[i] : e));
    const up = [], down = [];
    current.cells.forEach((v, i) => {
      if (v > reference.cells[i]) up.push(i);
      if (v < reference.cells[i]) down.push(i);
    });
    return { up, down };
  }
  globalThis.panelLab = { board, original, fields, target, example, analyzeBoard, effect, clearance, N, round, clamp };
})();
