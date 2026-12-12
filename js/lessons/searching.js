/* Lesson: Searching — linear vs binary search, side by side */
(function () {
  'use strict';
  const D = Lab.draw;

  const LIN = [
    'function linearSearch(a, x):',
    '    for i in 0 .. n - 1:',
    '        if a[i] == x: return i',
    '    return -1   # not found',
  ];
  const BIN = [
    'function binarySearch(a, x):',
    '    lo = 0; hi = n - 1',
    '    while lo <= hi:',
    '        mid = (lo + hi) / 2',
    '        if a[mid] == x: return mid',
    '        if a[mid] < x: lo = mid + 1   # drop left half',
    '        else: hi = mid - 1            # drop right half',
    '    return -1   # not found',
  ];

  /** Record both searches one comparison at a time. */
  function traceLinear(a, x) {
    const st = [{ i: -1, checked: 0, done: false, found: -1, line: 0, note: 'Start at the left.' }];
    for (let i = 0; i < a.length; i++) {
      const hit = a[i] === x;
      st.push({ i, checked: i + 1, done: hit, found: hit ? i : -1, line: 2, note: hit ? `a[${i}] = ${a[i]} — found it!` : `a[${i}] = ${a[i]} ≠ ${x}` });
      if (hit) return st;
    }
    st.push({ i: a.length, checked: a.length, done: true, found: -1, line: 3, note: `Checked all ${a.length} — not here.` });
    return st;
  }
  function traceBinary(a, x) {
    let lo = 0, hi = a.length - 1, k = 0;
    const st = [{ lo, hi, mid: -1, checked: 0, done: false, found: -1, line: 1, note: 'Search the whole range.' }];
    while (lo <= hi) {
      const mid = (lo + hi) >> 1; k++;
      if (a[mid] === x) { st.push({ lo, hi, mid, checked: k, done: true, found: mid, line: 4, note: `a[${mid}] = ${a[mid]} — found it!` }); return st; }
      if (a[mid] < x) { st.push({ lo, hi, mid, checked: k, done: false, found: -1, line: 5, note: `${a[mid]} < ${x} → drop the left half` }); lo = mid + 1; }
      else { st.push({ lo, hi, mid, checked: k, done: false, found: -1, line: 6, note: `${a[mid]} > ${x} → drop the right half` }); hi = mid - 1; }
    }
    st.push({ lo, hi, mid: -1, checked: k, done: true, found: -1, line: 7, note: 'Range is empty — not here.' });
    return st;
  }

  function makeArray(n, sorted, seed) {
    const r = Lab.rng(seed);
    const vals = new Set();
    while (vals.size < n) vals.add(1 + r.int(n * 4));
    const a = Array.from(vals);
    if (sorted) a.sort((p, q) => p - q);
    return a;
  }

  const steps = [
    { title: 'Find a number', short: 'The problem', tag: 'problem',
      body: '<p>You need to find <b>whether a value is in a list</b> — a username, a product ID, a word in a dictionary.</p><p>If the list is in <b>no particular order</b>, there’s no shortcut: you have to look at the items one by one until you find it.</p>',
      key: 'Unordered data forces you to look at everything in the worst case.', cfg: { n: 16, sorted: false, which: 'linear', targetIdx: 12 } },
    { title: 'Linear search', short: 'Linear', tag: 'concept',
      body: '<p><b>Linear search</b> checks <code>a[0]</code>, <code>a[1]</code>, <code>a[2]</code>… until it finds the target. Here the target is near the end, so it takes 14 checks.</p><p>On average it checks about half the list; in the worst case, all of it. That’s <b>O(n)</b>.</p>',
      key: 'Linear search is simple and works on any list, but its cost grows in step with n.', cfg: { n: 16, sorted: true, which: 'linear', targetIdx: 13 } },
    { title: 'Binary search', short: 'Binary', tag: 'concept',
      body: '<p>If the list is <b>sorted</b>, look at the <b>middle</b> item. If the target is bigger, it can only be in the right half — so throw away the left half. Repeat on what’s left.</p><p>Every check halves the range: 16 → 8 → 4 → 2 → 1. At most <b>log₂ n + 1</b> checks: <b>O(log n)</b>.</p>',
      key: 'Sorted order lets each comparison eliminate half of the remaining candidates.', cfg: { n: 16, sorted: true, which: 'binary', targetIdx: 13 } },
    { title: 'Race them', short: 'Race', tag: 'try',
      body: '<p>Same sorted list of <b>32</b> numbers, same target, both searches doing one comparison per tick.</p><p><b>Click any cell</b> to make it the new target.</p>',
      tryIt: 'click the first cell — linear wins there! Then click the last one.',
      key: 'For one lucky target linear can win, but binary search’s worst case is tiny.', cfg: { n: 32, sorted: true, which: 'both', targetIdx: 26 } },
    { title: 'When it’s not there', short: 'Not found', tag: 'case',
      body: '<p>Searching for something that <b>isn’t in the list</b> is the worst case for both. Linear search must check all 64 items. Binary search shrinks the range to nothing in about 6–7 checks.</p>',
      key: 'Worst case: linear = n checks, binary = ⌊log₂ n⌋ + 1 checks.', cfg: { n: 64, sorted: true, which: 'both', missing: true } },
    { title: 'Doubling n', short: 'Scale', tag: 'concept',
      body: '<p>Double the list and linear search does <b>twice the work</b>; binary search does <b>one more</b> check.</p><p>For a billion items: a billion checks versus <b>30</b>. This is why databases keep indexes sorted (as B-trees): lookups stay fast as data grows.</p>',
      tryIt: 'slide n up to a billion.',
      key: 'Logarithmic algorithms barely notice the data growing.', cfg: { mode: 'scale', logn: 3 }, controls: ['logn'] },
    { title: 'Search playground', short: 'Playground', tag: 'try',
      body: '<p>Choose the list size, click a cell to pick a target (or search for a missing value), and step through both algorithms.</p>',
      key: 'Sort once, search fast many times — if you search often, keeping data sorted pays off.', cfg: { n: 48, sorted: true, which: 'both', targetIdx: 30 }, controls: ['n', 'missing', 'shuffle'] },
  ];

  Lab.register({
    id: 'searching', track: 'algorithms', section: 'Sorting & searching', level: 'Beginner', minutes: 8,
    title: 'Linear vs Binary Search',
    summary: 'Race a one-by-one scan against halving the range. Click to pick targets and watch log n beat n.',
    keywords: ['search', 'binary search', 'linear search', 'log n', 'sorted', 'index', 'b-tree', 'divide and conquer'],
    learn: [
      { text: 'How linear search works and why it’s O(n)', step: 1 },
      { text: 'How binary search halves the range', step: 2 },
      { text: 'Best and worst cases for each', step: 4 },
      { text: 'Why sorted indexes scale', step: 5 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      const linPanel = ctx.addPanel('Pseudocode · linear');
      const binPanel = ctx.addPanel('Pseudocode · binary');
      const linCode = Lab.codeBlock(LIN), binCode = Lab.codeBlock(BIN);
      linPanel.el.appendChild(linCode.el); binPanel.el.appendChild(binCode.el);
      const cPanel = ctx.addPanel('Comparisons');
      const counters = Lab.counters([{ id: 'lin', name: 'Linear search', color: 'var(--warn)' }, { id: 'bin', name: 'Binary search', color: 'var(--req)' }]);
      cPanel.el.appendChild(counters.el);
      ctx.metrics.define([]);
      ctx.showStageTools(false);

      let curIdx = 0, cfg = {}, a = [], target = 0, lin = [], bin = [], fr = null, seed = 5, user = {};
      const player = new Lab.TracePlayer({ speed: 2.5, onFrame: (f) => { fr = f; show(f); } });
      ctx.below.appendChild(player.el);

      function load(autoplay) {
        a = makeArray(cfg.n, cfg.sorted, seed);
        if (cfg.missing) { const s = new Set(a); target = a[Math.floor(a.length * 0.62)] + 1; while (s.has(target)) target++; }
        else target = a[Lab.clamp(cfg.targetIdx, 0, a.length - 1)];
        const sortedCopy = cfg.sorted ? a : a.slice().sort((p, q) => p - q);
        lin = cfg.which !== 'binary' ? traceLinear(a, target) : [];
        bin = cfg.which !== 'linear' ? traceBinary(sortedCopy, target) : [];
        const len = Math.max(lin.length, bin.length);
        const frames = [];
        for (let k = 0; k < len; k++) frames.push({ k, l: lin.length ? lin[Math.min(k, lin.length - 1)] : null, b: bin.length ? bin[Math.min(k, bin.length - 1)] : null });
        player.load(frames, autoplay);
      }
      function show(f) {
        linCode.highlight(f.l ? f.l.line : -1);
        binCode.highlight(f.b ? f.b.line : -1);
        const max = Math.max(f.l ? f.l.checked : 0, f.b ? f.b.checked : 0, 1);
        counters.show('lin', !!f.l); counters.show('bin', !!f.b);
        if (f.l) counters.set('lin', f.l.checked, f.l.checked / max);
        if (f.b) counters.set('bin', f.b.checked, f.b.checked / max);
      }

      function setStep(i, step) {
        cfg = Object.assign({}, step.cfg);
        curIdx = i;
        const pg = i === steps.length - 1;
        if (pg) Object.assign(cfg, user);
        seed = 5;
        const scale = cfg.mode === 'scale';
        player.el.hidden = scale;
        linPanel.show(!scale && cfg.which !== 'binary'); binPanel.show(!scale && cfg.which !== 'linear'); cPanel.show(!scale);
        if (!scale) load(true);
        ctx.badge(scale ? null : `n = ${cfg.n} · target ${cfg.missing ? '(missing)' : ''}`);
        ctx.legend(scale ? [] : [{ label: 'checking', color: 'var(--req)', shape: 'sq' }, { label: 'ruled out', color: 'var(--line-2)', shape: 'sq' }, { label: 'found', color: 'var(--res)', shape: 'sq' }, { label: 'target', color: 'var(--warn)', shape: 'sq' }]);
        const ui = Lab.ui;
        const save = (k, v) => { cfg[k] = v; if (pg) user[k] = v; };
        for (const c of step.controls || []) {
          if (c === 'n') ctx.controls.add(ui.slider({ label: 'List size', min: 8, max: 64, value: cfg.n, onInput: (v) => { save('n', v); save('targetIdx', Math.min(cfg.targetIdx, v - 1)); load(true); } }));
          if (c === 'missing') ctx.controls.add(ui.toggle({ label: 'Search for a value that isn’t there', checked: !!cfg.missing, onChange: (v) => { save('missing', v); load(true); } }));
          if (c === 'shuffle') ctx.controls.add(ui.button({ label: 'New random list', onClick: () => { seed = (seed * 48271) % 2147483647; load(true); } }));
          if (c === 'logn') ctx.controls.add(ui.slider({ label: 'List size n', min: 1, max: 9, step: 0.1, value: cfg.logn, fmt: (v) => Lab.fmtNum(Math.round(Math.pow(10, v))), onInput: (v) => { cfg.logn = v; } }));
        }
        if (!scale && cfg.which === 'both') ctx.controls.add(ui.note('Click a cell on the stage to search for that value.'));
      }

      // geometry of a row of cells
      function rowGeom(n) {
        const W = 920, gap = n > 40 ? 2 : 4;
        const cw = (W - gap * (n - 1)) / n;
        return { X: 40, cw, gap };
      }
      function drawRow(c, y, label, st, kind, arr) {
        const col = Lab.colors();
        const n = arr.length;
        const { X, cw, gap } = rowGeom(n);
        D.text(c, label, X, y - 30, { size: 14, align: 'left', weight: 800 });
        if (st) D.text(c, `${st.checked} comparison${st.checked === 1 ? '' : 's'}${st.done ? (st.found >= 0 ? ' · found ✓' : ' · not found') : ''}`, X + 920, y - 30, { size: 12.5, align: 'right', mono: true, weight: 700, color: st.done ? (st.found >= 0 ? col.res : col.err) : col.ink2 });
        const h = 46;
        for (let i = 0; i < n; i++) {
          const x = X + i * (cw + gap);
          let fill = col.surface, stroke = col.line2, txt = col.ink;
          if (st) {
            if (kind === 'lin') {
              if (i < st.i || (st.done && st.found < 0)) { fill = col.surface3; txt = col.muted; }
              if (i === st.i) { fill = st.found === i ? col.res : col.req; txt = '#fff'; stroke = fill; }
            } else {
              const out = st.checked > 0 && (i < st.lo || i > st.hi);
              if (out || (st.done && st.found < 0)) { fill = col.surface3; txt = col.muted; }
              if (i === st.mid) { fill = st.found === i ? col.res : col.req; txt = '#fff'; stroke = fill; }
            }
          }
          if (arr[i] === target && fill === col.surface) stroke = col.warn;
          D.rr(c, x, y, cw, h, Math.min(7, cw / 4));
          c.fillStyle = fill; c.fill(); c.strokeStyle = stroke; c.lineWidth = arr[i] === target ? 2.5 : 1; c.stroke();
          if (cw > 14) D.text(c, String(arr[i]), x + cw / 2, y + h / 2, { size: cw > 30 ? 13 : 10, weight: 700, mono: true, color: txt });
          if (n <= 32 && cw > 20) D.text(c, String(i), x + cw / 2, y + h + 10, { size: 9, color: col.muted, mono: true });
        }
        if (st && kind === 'bin' && st.checked >= 0 && !st.done) {
          const lx = X + Math.max(st.lo, 0) * (cw + gap), hx = X + Math.min(st.hi, n - 1) * (cw + gap) + cw;
          if (st.hi >= st.lo) {
            D.line(c, lx, y + h + 22, hx, y + h + 22, col.req, 2);
            D.text(c, 'lo', lx, y + h + 34, { size: 10.5, color: col.req, weight: 800, mono: true });
            D.text(c, 'hi', hx, y + h + 34, { size: 10.5, color: col.req, weight: 800, mono: true });
            D.text(c, `${st.hi - st.lo + 1} left`, (lx + hx) / 2, y + h + 34, { size: 10.5, color: col.muted, mono: true });
          }
        }
        if (st && st.note) D.text(c, st.note, X, y + h + (kind === 'bin' ? 54 : 30), { size: 12.5, align: 'left', color: col.ink2, weight: 600 });
      }

      function drawScale(c) {
        const col = Lab.colors();
        const n = Math.round(Math.pow(10, cfg.logn));
        const linC = n, binC = Math.floor(Math.log2(n)) + 1;
        D.text(c, `n = ${Lab.fmtNum(n)} items`, 500, 50, { size: 22, weight: 800, mono: true });
        const rows = [{ name: 'Linear search', v: linC, color: col.warn, t: linC / 1e8 }, { name: 'Binary search', v: binC, color: col.req, t: binC / 1e8 }];
        rows.forEach((r, i) => {
          const y = 140 + i * 130;
          D.text(c, r.name, 60, y, { size: 16, align: 'left', weight: 800, color: r.color });
          D.text(c, `${Lab.fmtNum(r.v)} comparisons (worst case)`, 940, y, { size: 13, align: 'right', mono: true, weight: 700 });
          D.rr(c, 60, y + 18, 880, 30, 8); c.fillStyle = col.surface3; c.fill();
          const frac = Math.log10(r.v + 1) / Math.log10(1e9 + 1);
          D.rr(c, 60, y + 18, Math.max(10, 880 * frac), 30, 8); c.fillStyle = r.color; c.fill();
          D.text(c, `≈ ${Lab.fmtDuration(r.t)} at 100M comparisons/s`, 60, y + 66, { size: 12, align: 'left', color: col.muted, mono: true });
        });
        D.text(c, `binary search is ${Lab.fmtNum(Math.round(linC / binC))}× fewer comparisons`, 500, 440, { size: 16, weight: 800, color: col.res });
        D.text(c, 'bars are on a log scale', 500, 470, { size: 11.5, color: col.muted });
      }

      cv.el.addEventListener('click', (e) => {
        if (cfg.mode === 'scale' || cfg.which !== 'both') return;
        const p = cv.toWorld(e.clientX, e.clientY);
        const { X, cw, gap } = rowGeom(a.length);
        const i = Math.floor((p.x - X) / (cw + gap));
        if (i < 0 || i >= a.length || p.y < 100 || p.y > 420) return;
        cfg.missing = false; cfg.targetIdx = i;
        if (curIdx === steps.length - 1) { user.targetIdx = i; user.missing = false; }
        load(true);
        ctx.badge(`n = ${cfg.n} · target ${a[i]}`);
      });
      cv.el.style.cursor = 'pointer';

      return {
        setStep,
        replay() { if (cfg.mode !== 'scale') { player.go(0); player.play(); } },
        togglePause() { if (cfg.mode !== 'scale') player.toggle(); },
        key(e) {
          if (e.key === ',') { player.pause(); player.go(player.i - 1); }
          else if (e.key === '.') { player.pause(); player.go(player.i + 1); }
        },
        frame(dt) {
          player.tick(dt);
          const col = Lab.colors();
          const c = cv.begin();
          if (cfg.mode === 'scale') return drawScale(c);
          if (!fr) return;
          D.pill(c, cfg.missing ? `looking for ${target} (not in the list)` : `looking for ${target}`, 500, 30, { size: 13, bg: col.warn, color: '#fff', border: false, h: 28 });
          const sortedArr = cfg.sorted ? a : a.slice().sort((p, q) => p - q);
          if (fr.l && fr.b) { drawRow(c, 130, 'Linear search', fr.l, 'lin', a); drawRow(c, 320, 'Binary search', fr.b, 'bin', sortedArr); }
          else if (fr.l) drawRow(c, 200, cfg.sorted ? 'Linear search' : 'Linear search (unsorted list)', fr.l, 'lin', a);
          else if (fr.b) drawRow(c, 200, 'Binary search', fr.b, 'bin', sortedArr);
          if (fr.l && fr.b) {
            const lc = fr.l.checked, bc = fr.b.checked;
            D.text(c, `${lc} vs ${bc}`, 500, 520, { size: 18, weight: 800, mono: true, color: col.ink2 });
          }
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
