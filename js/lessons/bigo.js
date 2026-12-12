/* Lesson: Big-O notation — counting steps, growth curves, and why big inputs change everything */
(function () {
  'use strict';
  const D = Lab.draw;
  const lg = (n) => Math.max(1, Math.ceil(Math.log2(Math.max(n, 2))));

  const CLASSES = {
    c1: { label: 'O(1)', name: 'constant', f: () => 1, colorKey: 'res' },
    log: { label: 'O(log n)', name: 'logarithmic', f: (n) => lg(n), colorKey: 'req' },
    n: { label: 'O(n)', name: 'linear', f: (n) => n, colorKey: 'accent' },
    nlog: { label: 'O(n log n)', name: 'linearithmic', f: (n) => n * lg(n), colorKey: 'warn' },
    n2: { label: 'O(n²)', name: 'quadratic', f: (n) => n * n, colorKey: 'err' },
    exp: { label: 'O(2ⁿ)', name: 'exponential', f: (n) => Math.pow(2, n), colorKey: 'violet' },
  };
  // smooth versions for curves
  const SMOOTH = { c1: () => 1, log: (n) => Math.max(0, Math.log2(n)), n: (n) => n, nlog: (n) => n * Math.max(0, Math.log2(n)), n2: (n) => n * n, exp: (n) => Math.pow(2, n) };

  const CODE = [
    '# O(1): one step, whatever n is',
    'function first(a):',
    '    return a[0]',
    '',
    '# O(log n): halve the range each step',
    'function search(a, x):',
    '    lo, hi = 0, n - 1',
    '    while lo <= hi:',
    '        mid = (lo + hi) / 2',
    '        if a[mid] == x: return mid',
    '        if a[mid] < x: lo = mid + 1',
    '        else: hi = mid - 1',
    '',
    '# O(n): touch every item once',
    'function total(a):',
    '    for each x in a: s = s + x',
    '',
    '# O(n²): compare every pair',
    'function pairs(a):',
    '    for i in 0 .. n - 1:',
    '        for j in 0 .. n - 1:',
    '            compare(a[i], a[j])',
  ];
  const FN_LINE = { c1: 1, log: 5, n: 14, n2: 18 };

  const steps = [
    { title: 'Count steps, not seconds', short: 'Count steps', tag: 'concept',
      body: '<p>How fast is an algorithm? Seconds depend on the machine, so instead we count <b>steps</b> and ask how the count depends on the size of the input, <b>n</b>.</p><p>Here are four algorithms working on <b>n = 2</b> items. Each block is one step. They all run at the same speed — and finish at almost the same time.</p>',
      key: 'On small inputs almost anything is fast. The differences show up when n grows.', cfg: { mode: 'blocks', n: 2, classes: ['c1', 'log', 'n', 'n2'] } },
    { title: 'Double the input', short: 'n = 4', tag: 'concept',
      body: '<p>Now <b>n = 4</b>. O(1) still takes one step. O(log n) takes <b>one more</b>. O(n) <b>doubles</b>. O(n²) <b>quadruples</b> to 16.</p>',
      key: 'Big-O describes how the work grows when the input grows — not how long one run takes.', cfg: { mode: 'blocks', n: 4, classes: ['c1', 'log', 'n', 'n2'] } },
    { title: 'Double it again', short: 'n = 8', tag: 'concept',
      body: '<p><b>n = 8</b>: the quadratic algorithm now does <b>64 steps</b> while the logarithmic one does 3. Watch how long the race takes for the O(n²) column.</p>',
      tryIt: 'press <b>R</b> to replay the race.',
      key: 'Each doubling of n: O(log n) adds 1 step, O(n) doubles, O(n²) multiplies by 4.', cfg: { mode: 'blocks', n: 8, classes: ['c1', 'log', 'n', 'n2'] } },
    { title: 'Where sorting lives: n log n', short: 'n log n', tag: 'concept',
      body: '<p>Good sorting algorithms (merge sort, quicksort on average) take <b>O(n log n)</b> steps: about n steps per level, and log n levels of splitting.</p><p>At <b>n = 16</b> that’s 64 steps versus 256 for a quadratic sort. Blocks are now grouped so they fit.</p>',
      key: 'O(n log n) is only slightly worse than linear — and far better than quadratic.', cfg: { mode: 'blocks', n: 16, classes: ['c1', 'log', 'n', 'nlog', 'n2'] } },
    { title: 'Growth curves', short: 'Curves', tag: 'try',
      body: '<p>Plot the step count for every n and the shapes tell the story: flat, gently rising, straight, slightly bending, and rocketing upward.</p><p>Switch on the <b>log scale</b> to see them all at once — and add O(2ⁿ), which leaves the chart almost immediately.</p>',
      tryIt: 'drag n and read the step counts on the right.',
      key: 'Big-O keeps only the fastest-growing term, because for large n it dominates everything else.', cfg: { mode: 'curves', n: 24, nMax: 64, classes: ['c1', 'log', 'n', 'nlog', 'n2'] }, controls: ['n', 'classes', 'log'] },
    { title: 'Constants don’t matter (eventually)', short: 'Constants', tag: 'concept',
      body: '<p>Algorithm A takes <b>100·n</b> steps (linear, but with a big constant). Algorithm B takes <b>n²</b>. For small n, B is faster!</p><p>But past <b>n = 100</b> the quadratic always loses, and the gap keeps widening. That’s why Big-O drops constants: they shift the crossover point, not the outcome.</p>',
      tryIt: 'drag n past the crossover.',
      key: 'For large enough n, a better growth rate always beats a better constant.', cfg: { mode: 'constants', n: 60, nMax: 300 }, controls: ['n'] },
    { title: 'Real sizes, real time', short: 'Big n', tag: 'case',
      body: '<p>A computer does roughly <b>100 million simple steps per second</b>. At a million items, O(n log n) finishes in a fraction of a second, O(n²) takes hours, and O(2ⁿ) would outlast the universe.</p>',
      tryIt: 'slide n from 10 to a billion and watch which algorithms stay usable.',
      key: 'At scale, choosing the right growth rate matters more than any hardware upgrade.', cfg: { mode: 'table', logn: 6 }, controls: ['logn'] },
    { title: 'Race playground', short: 'Race', tag: 'try',
      body: '<p>Pick an input size and race all five algorithms. Every block is one step, and all columns run at the same speed.</p>',
      key: 'Count steps, find the fastest-growing term, drop the constants — that’s Big-O.', cfg: { mode: 'blocks', n: 10, classes: ['c1', 'log', 'n', 'nlog', 'n2'] }, controls: ['nRace', 'speed'] },
  ];

  Lab.register({
    id: 'big-o', track: 'algorithms', section: 'Foundations', level: 'Beginner', minutes: 8,
    title: 'Big-O Notation',
    summary: 'Count steps, not seconds. Race algorithms block by block and see why growth rate beats raw speed.',
    keywords: ['big o', 'complexity', 'time complexity', 'growth', 'logarithmic', 'linear', 'quadratic', 'exponential', 'n log n', 'asymptotic'],
    learn: [
      { text: 'Why we count steps instead of seconds', step: 0 },
      { text: 'How O(1), O(log n), O(n) and O(n²) grow', step: 2 },
      { text: 'Where O(n log n) sits', step: 3 },
      { text: 'Why constants are dropped', step: 5 },
      { text: 'What growth rates mean at real input sizes', step: 6 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      const codePanel = ctx.addPanel('Pseudocode');
      const code = Lab.codeBlock(CODE);
      codePanel.el.appendChild(code.el);
      const countPanel = ctx.addPanel('Steps taken', '');
      const counters = Lab.counters(Object.keys(CLASSES).map((k) => ({ id: k, name: CLASSES[k].label, sub: CLASSES[k].name, color: `var(--${CLASSES[k].colorKey})` })));
      countPanel.el.appendChild(counters.el);
      ctx.metrics.define([]);

      let cfg = {}, race = 0, rate = 16, user = {};
      const color = (k) => Lab.colors()[CLASSES[k].colorKey];

      function setStep(i, step) {
        cfg = Object.assign({}, step.cfg);
        if (i === steps.length - 1 && user.n) cfg.n = user.n;
        if (i === 4 && user.curves) Object.assign(cfg, user.curves);
        race = 0;
        computeRate();
        ctx.showStageTools(cfg.mode === 'blocks');
        ctx.badge(cfg.mode === 'blocks' ? `n = ${cfg.n}` : null);
        updateCounters();
        const ui = Lab.ui;
        const save = () => { user.curves = { classes: cfg.classes.slice(), log: cfg.log, n: cfg.n }; };
        for (const c of step.controls || []) {
          if (c === 'n') ctx.controls.add(ui.slider({ label: 'Input size n', min: 1, max: cfg.nMax, value: cfg.n, onInput: (v) => { cfg.n = v; if (i === 4) save(); updateCounters(); } }));
          if (c === 'nRace') ctx.controls.add(ui.slider({ label: 'Input size n', min: 1, max: 24, value: cfg.n, onInput: (v) => { cfg.n = v; user.n = v; race = 0; computeRate(); ctx.badge(`n = ${v}`); updateCounters(); } }));
          if (c === 'speed') ctx.controls.add(ui.seg({ label: 'Race speed', value: 1, options: [{ value: 0.5, label: 'Slow' }, { value: 1, label: 'Normal' }, { value: 3, label: 'Fast' }], onChange: (v) => { cfg.speedMult = v; } }));
          if (c === 'log') ctx.controls.add(ui.toggle({ label: 'Logarithmic y-axis', checked: !!cfg.log, onChange: (v) => { cfg.log = v; save(); } }));
          if (c === 'classes') {
            for (const k of Object.keys(CLASSES)) {
              ctx.controls.add(ui.toggle({ label: `${CLASSES[k].label} — ${CLASSES[k].name}`, checked: cfg.classes.includes(k), onChange: (v) => { cfg.classes = v ? Object.keys(CLASSES).filter((x) => x === k || cfg.classes.includes(x)) : cfg.classes.filter((x) => x !== k); save(); updateCounters(); } }));
            }
          }
          if (c === 'logn') ctx.controls.add(ui.slider({ label: 'Input size n', min: 1, max: 9, step: 0.1, value: cfg.logn, fmt: (v) => Lab.fmtNum(Math.round(Math.pow(10, v))), onInput: (v) => { cfg.logn = v; updateCounters(); } }));
        }
      }
      function computeRate() {
        if (cfg.mode !== 'blocks') return;
        const max = Math.max(...cfg.classes.map((k) => CLASSES[k].f(cfg.n)));
        rate = Math.max(16, max / 6); // the slowest column should take ≤ ~6 s
      }
      function nNow() { return cfg.mode === 'table' ? Math.round(Math.pow(10, cfg.logn)) : cfg.n; }
      function updateCounters() {
        const n = nNow();
        const shown = cfg.mode === 'constants' ? ['n', 'n2'] : cfg.mode === 'table' ? Object.keys(CLASSES) : cfg.classes;
        const vals = {};
        for (const k of Object.keys(CLASSES)) vals[k] = cfg.mode === 'constants' && k === 'n' ? 100 * n : CLASSES[k].f(n);
        const max = Math.max(...shown.map((k) => vals[k]), 1);
        for (const k of Object.keys(CLASSES)) {
          counters.show(k, shown.includes(k));
          counters.set(k, vals[k], cfg.mode === 'table' ? Math.log10(vals[k] + 1) / Math.log10(max + 1) : vals[k] / max, isFinite(vals[k]) ? Lab.fmtNum(vals[k]) : '∞');
        }
        countPanel.setExtra(`n = ${Lab.fmtNum(n)}`);
      }

      /* ---------- blocks race ---------- */
      function drawBlocks(c, dt, paused) {
        const col = Lab.colors();
        if (!paused) race += dt * rate * (cfg.speedMult || 1);
        const ks = cfg.classes;
        const colW = Math.min(180, 900 / ks.length);
        const x0 = 500 - (colW * ks.length) / 2;
        const baseY = 470, areaH = 380;
        const counts = ks.map((k) => CLASSES[k].f(cfg.n));
        const maxCount = Math.max(...counts);
        // block size & grouping so the tallest column fits
        const per = Math.max(1, Math.ceil(maxCount / 260));
        const cols = Math.min(10, Math.max(1, Math.ceil(Math.sqrt(maxCount / per / 2.6))));
        const bs = Math.min(26, (colW - 40) / cols, areaH / Math.ceil(maxCount / per / cols));
        let leader = null;
        ks.forEach((k, i) => {
          const cx = x0 + colW * i + colW / 2;
          const total = counts[i];
          const done = Math.min(total, Math.floor(race));
          const blocks = Math.ceil(done / per);
          const color = col[CLASSES[k].colorKey];
          const gw = cols * bs;
          for (let b = 0; b < blocks; b++) {
            const r = Math.floor(b / cols), cc = b % cols;
            const bx = cx - gw / 2 + cc * bs, by = baseY - (r + 1) * bs;
            const fresh = b === blocks - 1 && done < total;
            D.rr(c, bx + 1, by + 1, bs - 2, bs - 2, Math.min(4, bs / 4));
            c.fillStyle = fresh ? Lab.alpha(color, 1) : Lab.alpha(color, 0.78); c.fill();
            if (bs > 9) { c.strokeStyle = Lab.alpha('#ffffff', 0.35); c.lineWidth = 1; c.stroke(); }
          }
          D.rr(c, cx - colW / 2 + 10, baseY + 4, colW - 20, 6, 3); c.fillStyle = col.line2; c.fill();
          D.text(c, CLASSES[k].label, cx, baseY + 28, { size: 16, weight: 800, color, mono: true });
          D.text(c, CLASSES[k].name, cx, baseY + 48, { size: 11.5, color: col.muted, weight: 600 });
          const finished = done >= total;
          const tag = finished ? `${Lab.fmtNum(total)} step${total === 1 ? '' : 's'} ✓` : `${Lab.fmtNum(done)} / ${Lab.fmtNum(total)}`;
          const topY = baseY - Math.ceil(Math.ceil(total / per) / cols) * bs - 22;
          D.pill(c, tag, cx, Math.max(36, topY), { size: 11.5, bg: finished ? col.surface : color, color: finished ? col.ink : '#fff', border: finished ? col.line2 : false });
          if (!finished) leader = k;
        });
        if (per > 1) D.text(c, `1 block = ${per} steps`, 980, 24, { size: 11.5, align: 'right', color: col.muted, mono: true, weight: 700 });
        D.text(c, `elapsed: ${Lab.fmtNum(Math.min(Math.floor(race), maxCount))} step-times`, 20, 24, { size: 11.5, align: 'left', color: col.muted, mono: true, weight: 700 });
        code.highlight(leader && FN_LINE[leader] != null ? FN_LINE[leader] : -1);
      }

      /* ---------- curves ---------- */
      function plotFrame(c, X, Y, W, H, xmax, ymax, logY) {
        const col = Lab.colors();
        D.rr(c, X - 60, Y - 20, W + 80, H + 70, 12); c.fillStyle = col.surface; c.fill(); c.strokeStyle = col.line; c.lineWidth = 1; c.stroke();
        const yTicks = logY ? [1, 10, 100, 1e3, 1e4, 1e5, 1e6].filter((v) => v <= ymax) : [0, ymax / 4, ymax / 2, (3 * ymax) / 4, ymax];
        const yPos = (v) => (logY ? Y + H - (Math.log10(Math.max(v, 1)) / Math.log10(ymax)) * H : Y + H - (v / ymax) * H);
        for (const t of yTicks) { const py = yPos(t); D.line(c, X, py, X + W, py, col.line, 1, [3, 4]); D.text(c, Lab.fmtNum(t), X - 8, py, { size: 10.5, align: 'right', color: col.muted, mono: true }); }
        for (let i = 0; i <= 4; i++) { const v = Math.round((xmax * i) / 4); const px = X + (v / xmax) * W; D.text(c, String(v), px, Y + H + 14, { size: 10.5, color: col.muted, mono: true }); }
        D.line(c, X, Y + H, X + W, Y + H, col.line2, 1.5); D.line(c, X, Y, X, Y + H, col.line2, 1.5);
        D.text(c, 'input size n', X + W / 2, Y + H + 34, { size: 11.5, color: col.muted, weight: 600 });
        D.text(c, logY ? 'steps (log scale)' : 'steps', X, Y - 8, { size: 11, align: 'left', color: col.muted, weight: 600 });
        return yPos;
      }
      function drawCurves(c) {
        const col = Lab.colors();
        const X = 90, Y = 50, W = 640, H = 420, xmax = cfg.nMax;
        const visible = cfg.classes;
        let ymax = cfg.log ? 1e6 : Math.max(10, ...visible.filter((k) => k !== 'exp').map((k) => SMOOTH[k](xmax)));
        if (!cfg.log && visible.length === 1 && visible[0] === 'exp') ymax = 1e6;
        ymax = cfg.log ? ymax : Lab.niceMax(ymax);
        const yPos = plotFrame(c, X, Y, W, H, xmax, ymax, cfg.log);
        c.save(); c.beginPath(); c.rect(X, Y - 2, W + 2, H + 4); c.clip();
        for (const k of visible) {
          c.beginPath();
          for (let i = 0; i <= 200; i++) {
            const n = 1 + ((xmax - 1) * i) / 200;
            const v = SMOOTH[k](n);
            const px = X + (n / xmax) * W, py = yPos(Math.min(v, ymax * 4));
            if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
          }
          c.strokeStyle = color(k); c.lineWidth = 3; c.lineJoin = 'round'; c.stroke();
        }
        c.restore();
        const px = X + (cfg.n / xmax) * W;
        D.line(c, px, Y, px, Y + H, col.ink2, 1.5, [5, 4]);
        D.pill(c, `n = ${cfg.n}`, px, Y + H + 52, { size: 11.5, bg: col.ink, color: col.surface, border: false });
        const lx = 770; let ly = 70;
        D.text(c, 'AT THIS n', lx, 40, { size: 10.5, align: 'left', color: col.muted, weight: 700 });
        for (const k of visible) {
          const v = CLASSES[k].f(cfg.n);
          const py = yPos(Math.min(SMOOTH[k](cfg.n), ymax));
          if (SMOOTH[k](cfg.n) <= ymax) D.circle(c, px, py, 5.5, color(k), col.surface, 2);
          D.circle(c, lx + 6, ly, 6, color(k));
          D.text(c, CLASSES[k].label, lx + 20, ly, { size: 13, align: 'left', weight: 700, mono: true, color: col.ink });
          D.text(c, Lab.fmtNum(v), 975, ly, { size: 13, align: 'right', weight: 700, mono: true, color: color(k) });
          ly += 34;
        }
      }
      function drawConstants(c) {
        const col = Lab.colors();
        const X = 90, Y = 50, W = 640, H = 420, xmax = cfg.nMax;
        const ymax = Lab.niceMax(Math.max(100 * xmax, xmax * xmax) * 0.5);
        const yPos = plotFrame(c, X, Y, W, H, xmax, ymax, false);
        const fA = (n) => 100 * n, fB = (n) => n * n;
        c.save(); c.beginPath(); c.rect(X, Y - 2, W + 2, H + 4); c.clip();
        [[fA, col.accent], [fB, col.err]].forEach(([f, colr]) => {
          c.beginPath();
          for (let i = 0; i <= 200; i++) { const n = (xmax * i) / 200; const ppx = X + (n / xmax) * W, py = yPos(f(n)); i ? c.lineTo(ppx, py) : c.moveTo(ppx, py); }
          c.strokeStyle = colr; c.lineWidth = 3; c.stroke();
        });
        c.restore();
        const cx = X + (100 / xmax) * W;
        D.circle(c, cx, yPos(10000), 7, null, col.ink, 2);
        D.pill(c, 'crossover n = 100', cx, yPos(10000) - 24, { size: 11, bg: col.surface });
        const px = X + (cfg.n / xmax) * W;
        D.line(c, px, Y, px, Y + H, col.ink2, 1.5, [5, 4]);
        D.circle(c, px, yPos(Math.min(fA(cfg.n), ymax)), 5.5, col.accent, col.surface, 2);
        D.circle(c, px, yPos(Math.min(fB(cfg.n), ymax)), 5.5, col.err, col.surface, 2);
        D.pill(c, `n = ${cfg.n}`, px, Y + H + 52, { size: 11.5, bg: col.ink, color: col.surface, border: false });
        const lx = 770;
        D.text(c, 'AT THIS n', lx, 40, { size: 10.5, align: 'left', color: col.muted, weight: 700 });
        D.circle(c, lx + 6, 72, 6, col.accent); D.text(c, 'A: 100·n', lx + 20, 72, { size: 13, align: 'left', weight: 700, mono: true });
        D.text(c, Lab.fmtNum(fA(cfg.n)), 975, 72, { size: 13, align: 'right', weight: 700, mono: true, color: col.accent });
        D.circle(c, lx + 6, 106, 6, col.err); D.text(c, 'B: n²', lx + 20, 106, { size: 13, align: 'left', weight: 700, mono: true });
        D.text(c, Lab.fmtNum(fB(cfg.n)), 975, 106, { size: 13, align: 'right', weight: 700, mono: true, color: col.err });
        const winner = fA(cfg.n) < fB(cfg.n) ? 'A (linear) is faster' : fA(cfg.n) > fB(cfg.n) ? 'B (quadratic) is faster' : 'tie';
        D.pill(c, winner, 872, 150, { size: 12, bg: fA(cfg.n) <= fB(cfg.n) ? col.accent : col.err, color: '#fff', border: false });
        const ratio = fB(cfg.n) / fA(cfg.n);
        D.text(c, ratio >= 1 ? `B does ${ratio.toFixed(1)}× the work` : `A does ${(1 / ratio).toFixed(1)}× the work`, 872, 180, { size: 11.5, color: col.muted, mono: true });
      }
      function drawTable(c) {
        const col = Lab.colors();
        const n = nNow();
        const OPS = 1e8;
        D.text(c, `n = ${Lab.fmtNum(n)}   ·   at 100 million steps per second`, 500, 40, { size: 15, weight: 700, mono: true });
        const ks = Object.keys(CLASSES);
        const rowH = 66, y0 = 90, x0 = 60, barX = 330, barW = 600;
        const tMin = 1e-8, tMax = 3.15e27; // bar length: log of time, 10 ns … 1e20 years
        ks.forEach((k, i) => {
          const y = y0 + i * rowH;
          const steps_ = k === 'exp' ? (n > 1023 ? Infinity : Math.pow(2, n)) : k === 'log' ? Math.max(1, Math.log2(n)) : k === 'nlog' ? n * Math.log2(n) : CLASSES[k].f(n);
          const secs = steps_ / OPS;
          D.text(c, CLASSES[k].label, x0, y + 14, { size: 17, weight: 800, align: 'left', color: color(k), mono: true });
          D.text(c, CLASSES[k].name, x0, y + 36, { size: 11.5, align: 'left', color: col.muted });
          D.text(c, isFinite(steps_) ? Lab.fmtNum(steps_) + ' steps' : '> 10³⁰⁸ steps', 310, y + 14, { size: 12, align: 'right', color: col.ink2, mono: true });
          D.rr(c, barX, y + 2, barW, 26, 7); c.fillStyle = col.surface3; c.fill();
          const frac = isFinite(secs) ? Lab.clamp(Math.log10(Math.max(secs, tMin) / tMin) / Math.log10(tMax / tMin), 0.01, 1) : 1;
          D.rr(c, barX, y + 2, barW * frac, 26, 7); c.fillStyle = color(k); c.fill();
          const label = isFinite(secs) ? Lab.fmtDuration(secs) : 'longer than the universe';
          const verdict = secs < 0.1 ? 'instant' : secs < 10 ? 'noticeable' : secs < 3600 ? 'coffee break' : secs < 3.15e7 ? 'impractical' : 'impossible';
          D.text(c, label, barX + 10, y + 15.5, { size: 12, align: 'left', weight: 800, color: frac > 0.25 ? '#fff' : col.ink, mono: true });
          D.text(c, verdict, barX + barW, y + 44, { size: 11, align: 'right', color: verdict === 'instant' ? col.res : verdict === 'impossible' || verdict === 'impractical' ? col.err : col.warn, weight: 700 });
        });
        D.text(c, 'bar length is logarithmic: each tick of the scale is 10× longer', 500, 500, { size: 11.5, color: col.muted });
      }

      return {
        setStep,
        replay() { race = 0; },
        frame(dt, paused) {
          const c = cv.begin();
          if (cfg.mode === 'blocks') drawBlocks(c, dt, paused);
          else if (cfg.mode === 'curves') { drawCurves(c); code.highlight(-1); }
          else if (cfg.mode === 'constants') { drawConstants(c); code.highlight(-1); }
          else if (cfg.mode === 'table') { drawTable(c); code.highlight(-1); }
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
