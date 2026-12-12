/* Lesson: Sorting — bubble, selection, insertion, merge and quick sort, frame by frame */
(function () {
  'use strict';
  const D = Lab.draw;

  const CODE = {
    bubble: [
      'function bubbleSort(a):',
      '    for end from n - 1 down to 1:',
      '        swapped = false',
      '        for i in 0 .. end - 1:',
      '            if a[i] > a[i + 1]:',
      '                swap(a[i], a[i + 1]); swapped = true',
      '        if not swapped: break   # already sorted',
    ],
    selection: [
      'function selectionSort(a):',
      '    for i in 0 .. n - 2:',
      '        min = i',
      '        for j in i + 1 .. n - 1:',
      '            if a[j] < a[min]: min = j',
      '        swap(a[i], a[min])   # a[i] is final',
    ],
    insertion: [
      'function insertionSort(a):',
      '    for i in 1 .. n - 1:',
      '        key = a[i]; j = i - 1',
      '        while j >= 0 and a[j] > key:',
      '            a[j + 1] = a[j]; j = j - 1   # shift right',
      '        a[j + 1] = key',
    ],
    merge: [
      'function mergeSort(a, lo, hi):',
      '    if lo >= hi: return',
      '    mid = (lo + hi) / 2',
      '    mergeSort(a, lo, mid); mergeSort(a, mid + 1, hi)',
      '    # merge the two sorted halves:',
      '    while both halves have items:',
      '        take the smaller front item',
      '    copy the rest; write back into a[lo .. hi]',
    ],
    quick: [
      'function quickSort(a, lo, hi):',
      '    if lo >= hi: return',
      '    pivot = a[hi]; i = lo',
      '    for j in lo .. hi - 1:',
      '        if a[j] < pivot:',
      '            swap(a[i], a[j]); i = i + 1',
      '    swap(a[i], a[hi])   # pivot is final',
      '    quickSort(a, lo, i - 1); quickSort(a, i + 1, hi)',
    ],
  };
  const NAMES = { bubble: 'Bubble sort', selection: 'Selection sort', insertion: 'Insertion sort', merge: 'Merge sort', quick: 'Quicksort' };
  const BIGO = { bubble: 'O(n²)', selection: 'O(n²)', insertion: 'O(n²), O(n) if nearly sorted', merge: 'O(n log n)', quick: 'O(n log n) avg, O(n²) worst' };

  /* ---------- trace recording ---------- */
  function Rec(a) {
    const frames = [];
    const st = { comps: 0, writes: 0, sorted: new Set() };
    return {
      a, st, frames,
      snap(line, marks, note, extra) {
        frames.push(Object.assign({ a: a.slice(), marks: marks || {}, sorted: Array.from(st.sorted), line, note, comps: st.comps, writes: st.writes }, extra || {}));
      },
    };
  }
  const ALGOS = {
    bubble(a) {
      const R = Rec(a), n = a.length;
      R.snap(0, {}, 'Start: repeatedly swap neighbours that are out of order.');
      for (let end = n - 1; end >= 1; end--) {
        let swapped = false;
        R.snap(1, {}, `Pass ${n - end}: bubble the largest remaining value to position ${end}.`);
        for (let i = 0; i < end; i++) {
          R.st.comps++;
          R.snap(4, { [i]: 'cmp', [i + 1]: 'cmp' }, `Compare ${a[i]} and ${a[i + 1]}`);
          if (a[i] > a[i + 1]) {
            [a[i], a[i + 1]] = [a[i + 1], a[i]]; R.st.writes += 2; swapped = true;
            R.snap(5, { [i]: 'swap', [i + 1]: 'swap' }, `${a[i + 1]} > ${a[i]} → swap`);
          }
        }
        R.st.sorted.add(end);
        if (!swapped) { for (let k = 0; k <= end; k++) R.st.sorted.add(k); R.snap(6, {}, 'No swaps in this pass — the array is sorted. Stop early.'); break; }
      }
      for (let k = 0; k < n; k++) R.st.sorted.add(k);
      R.snap(-1, {}, 'Done.');
      return R.frames;
    },
    selection(a) {
      const R = Rec(a), n = a.length;
      R.snap(0, {}, 'Start: find the smallest remaining value and put it next.');
      for (let i = 0; i < n - 1; i++) {
        let min = i;
        R.snap(2, { [i]: 'min' }, `Position ${i}: assume ${a[i]} is the smallest.`);
        for (let j = i + 1; j < n; j++) {
          R.st.comps++;
          R.snap(4, { [j]: 'cmp', [min]: 'min' }, `Compare ${a[j]} with current min ${a[min]}`);
          if (a[j] < a[min]) { min = j; R.snap(4, { [min]: 'min' }, `New minimum: ${a[min]}`); }
        }
        if (min !== i) { [a[i], a[min]] = [a[min], a[i]]; R.st.writes += 2; }
        R.st.sorted.add(i);
        R.snap(5, { [i]: 'swap', [min]: 'swap' }, min !== i ? `Swap ${a[i]} into position ${i}.` : `${a[i]} is already in place.`);
      }
      for (let k = 0; k < n; k++) R.st.sorted.add(k);
      R.snap(-1, {}, 'Done.');
      return R.frames;
    },
    insertion(a) {
      const R = Rec(a), n = a.length;
      R.st.sorted.add(0);
      R.snap(0, {}, 'Start: grow a sorted prefix, inserting one item at a time.');
      for (let i = 1; i < n; i++) {
        const key = a[i]; let j = i - 1;
        R.snap(2, { [i]: 'key' }, `Take ${key} and find where it belongs in the sorted prefix.`);
        while (j >= 0) {
          R.st.comps++;
          R.snap(3, { [j]: 'cmp', [j + 1]: 'key' }, `Is ${a[j]} > ${key}?`);
          if (a[j] <= key) break;
          a[j + 1] = a[j]; a[j] = key; R.st.writes++;
          R.snap(4, { [j + 1]: 'swap', [j]: 'key' }, `Yes → shift ${a[j + 1]} right.`);
          j--;
        }
        a[j + 1] = key; R.st.writes++;
        for (let k = 0; k <= i; k++) R.st.sorted.add(k);
        R.snap(5, { [j + 1]: 'write' }, `Insert ${key} at position ${j + 1}.`);
      }
      R.snap(-1, {}, 'Done.');
      return R.frames;
    },
    merge(a) {
      const R = Rec(a), n = a.length;
      R.snap(0, {}, 'Start: split in halves until single items, then merge sorted halves.');
      function ms(lo, hi) {
        if (lo >= hi) return;
        const mid = (lo + hi) >> 1;
        R.snap(2, {}, `Split [${lo}..${hi}] into [${lo}..${mid}] and [${mid + 1}..${hi}]`, { range: [lo, hi], mid });
        ms(lo, mid); ms(mid + 1, hi);
        const left = a.slice(lo, mid + 1), right = a.slice(mid + 1, hi + 1);
        let i = 0, j = 0, k = lo;
        R.snap(4, {}, `Merge [${lo}..${mid}] with [${mid + 1}..${hi}]`, { range: [lo, hi], mid });
        while (i < left.length && j < right.length) {
          R.st.comps++;
          R.snap(6, {}, `Compare ${left[i]} and ${right[j]} → take ${Math.min(left[i], right[j])}`, { range: [lo, hi], mid });
          a[k] = left[i] <= right[j] ? left[i++] : right[j++]; R.st.writes++;
          R.snap(6, { [k]: 'write' }, null, { range: [lo, hi], mid });
          k++;
        }
        while (i < left.length) { a[k] = left[i++]; R.st.writes++; R.snap(7, { [k]: 'write' }, 'Copy the remaining items.', { range: [lo, hi], mid }); k++; }
        while (j < right.length) { a[k] = right[j++]; R.st.writes++; R.snap(7, { [k]: 'write' }, 'Copy the remaining items.', { range: [lo, hi], mid }); k++; }
      }
      ms(0, n - 1);
      for (let k = 0; k < n; k++) R.st.sorted.add(k);
      R.snap(-1, {}, 'Done.');
      return R.frames;
    },
    quick(a) {
      const R = Rec(a), n = a.length;
      R.snap(0, {}, 'Start: pick a pivot, put smaller items left of it and larger right, recurse.');
      function qs(lo, hi) {
        if (lo > hi) return;
        if (lo === hi) { R.st.sorted.add(lo); R.snap(1, { [lo]: 'write' }, `[${lo}] has one item — it’s in place.`, { range: [lo, hi] }); return; }
        const pivot = a[hi]; let i = lo;
        R.snap(2, { [hi]: 'pivot' }, `Partition [${lo}..${hi}] around pivot ${pivot}`, { range: [lo, hi], boundary: i });
        for (let j = lo; j < hi; j++) {
          R.st.comps++;
          R.snap(4, { [j]: 'cmp', [hi]: 'pivot' }, `Is ${a[j]} < ${pivot}?`, { range: [lo, hi], boundary: i });
          if (a[j] < pivot) {
            if (i !== j) { [a[i], a[j]] = [a[j], a[i]]; R.st.writes += 2; }
            R.snap(5, { [i]: 'swap', [j]: 'swap', [hi]: 'pivot' }, `Yes → move ${a[i]} into the “smaller” zone.`, { range: [lo, hi], boundary: i + 1 });
            i++;
          }
        }
        [a[i], a[hi]] = [a[hi], a[i]]; R.st.writes += 2;
        R.st.sorted.add(i);
        R.snap(6, { [i]: 'pivot' }, `Pivot ${pivot} lands in its final position ${i}.`, { range: [lo, hi] });
        qs(lo, i - 1); qs(i + 1, hi);
      }
      qs(0, n - 1);
      for (let k = 0; k < n; k++) R.st.sorted.add(k);
      R.snap(-1, {}, 'Done.');
      return R.frames;
    },
  };
  /** Count comparisons and writes (for the comparison chart). */
  function countOps(algo, arr) {
    const frames = ALGOS[algo](arr.slice());
    const f = frames[frames.length - 1];
    return { comps: f.comps, writes: f.writes };
  }

  function makeInput(kind, n, seed) {
    const r = Lab.rng(seed);
    let a = [];
    for (let i = 0; i < n; i++) a.push(Math.round(8 + (92 * (i + 1)) / n));
    if (kind === 'random') for (let i = n - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    else if (kind === 'nearly') { for (let k = 0; k < Math.max(1, Math.round(n / 10)); k++) { const i = r.int(n - 1); [a[i], a[i + 1]] = [a[i + 1], a[i]]; } }
    else if (kind === 'reversed') a.reverse();
    else if (kind === 'few') { const vals = [20, 45, 70, 95]; a = a.map(() => r.pick(vals)); }
    return a;
  }

  const steps = [
    { title: 'Put things in order', short: 'The problem', tag: 'problem',
      body: '<p>Sorting is one of the most common jobs a computer does — search results, leaderboards, file listings. Each bar is a number; taller means bigger.</p><p>A sorting algorithm can only do two things: <b>compare</b> two items and <b>move</b> items. We’ll count both and see how different strategies compare.</p>',
      key: 'The cost of a sort is measured in comparisons and moves — and how they grow with n.', cfg: { algo: null, n: 12, input: 'random' } },
    { title: 'Bubble sort', short: 'Bubble', tag: 'concept',
      body: '<p>Walk along the array comparing <b>neighbours</b>, swapping any pair that’s out of order. After each pass the largest remaining value has “bubbled” to the end.</p><p>Simple — but it compares almost every pair: about <b>n²/2</b> comparisons.</p>',
      tryIt: 'use the step buttons (or <kbd>,</kbd> <kbd>.</kbd>) to move one operation at a time.',
      key: 'Bubble sort is O(n²): every pass is O(n), and it needs up to n passes.', cfg: { algo: 'bubble', n: 12, input: 'random' } },
    { title: 'Selection sort', short: 'Selection', tag: 'concept',
      body: '<p>Scan the unsorted part for the <b>minimum</b> and swap it into the next position. Repeat.</p><p>It makes very few swaps (at most n) but still compares every remaining pair: always ~n²/2 comparisons, even on sorted input.</p>',
      key: 'Few writes, many comparisons — still O(n²).', cfg: { algo: 'selection', n: 12, input: 'random' } },
    { title: 'Insertion sort', short: 'Insertion', tag: 'concept',
      body: '<p>Keep a sorted prefix (green). Take the next item and <b>shift it left</b> until it’s in place — like sorting a hand of cards.</p><p>On <b>nearly sorted</b> input each item only moves a little, so it’s nearly linear. That’s why real libraries use it for small or almost-sorted runs.</p>',
      tryIt: 'switch the input to “random” or “reversed” and watch the comparisons jump.',
      key: 'Insertion sort is O(n²) in the worst case but O(n) when the data is already almost in order.', cfg: { algo: 'insertion', n: 14, input: 'nearly' }, controls: ['input'] },
    { title: 'Merge sort', short: 'Merge', tag: 'concept',
      body: '<p><b>Divide and conquer</b>: split the array in half, sort each half (recursively), then <b>merge</b> the two sorted halves by repeatedly taking the smaller front item.</p><p>There are log₂ n levels of splitting and each level does about n work: <b>O(n log n)</b> no matter what the input looks like.</p>',
      key: 'Merging two sorted lists is linear. Doing it across log n levels gives O(n log n).', cfg: { algo: 'merge', n: 24, input: 'random' } },
    { title: 'Quicksort', short: 'Quick', tag: 'concept',
      body: '<p>Pick a <b>pivot</b> (purple). Move everything smaller to its left, so the pivot lands in its final spot. Then sort the left and right parts the same way.</p><p>With good pivots it’s O(n log n) and very fast in practice. With bad pivots — like the last item of <b>already sorted</b> data — every split is lopsided and it degrades to O(n²).</p>',
      tryIt: 'switch the input to “nearly sorted” and compare the comparison count.',
      key: 'Quicksort is fast on average, but its worst case is quadratic — pivot choice matters.', cfg: { algo: 'quick', n: 24, input: 'random' }, controls: ['input'] },
    { title: 'Head to head', short: 'Compare', tag: 'recap',
      body: '<p>All five algorithms sort the <b>same inputs</b>. The chart shows comparisons for each input shape.</p><ul><li>Insertion sort wins on nearly sorted data.</li><li>Quicksort with a last-element pivot collapses on sorted/reversed data.</li><li>Merge sort is steady everywhere.</li></ul>',
      tryIt: 'increase n and watch the quadratic bars pull away.',
      key: 'There is no single best sort: the input shape and size decide.', cfg: { mode: 'compare', n: 32 }, controls: ['nCompare'] },
    { title: 'Sorting playground', short: 'Playground', tag: 'try',
      body: '<p>Choose an algorithm, an input shape and a size. Scrub through the run, step backwards, or let it play.</p>',
      key: 'Watch where the comparisons happen — that’s where the time goes.', cfg: { algo: 'quick', n: 32, input: 'random' }, controls: ['algo', 'input', 'n', 'shuffle'] },
  ];

  Lab.register({
    id: 'sorting', track: 'algorithms', section: 'Sorting & searching', level: 'Beginner', minutes: 14,
    title: 'Sorting Algorithms',
    summary: 'Step through bubble, selection, insertion, merge and quicksort one comparison at a time — and see which input breaks which sort.',
    keywords: ['sort', 'bubble sort', 'selection sort', 'insertion sort', 'merge sort', 'quicksort', 'quick sort', 'pivot', 'divide and conquer', 'comparisons', 'swaps'],
    learn: [
      { text: 'How bubble, selection and insertion sort work', step: 3 },
      { text: 'Why insertion sort loves nearly sorted data', step: 3 },
      { text: 'Divide and conquer with merge sort', step: 4 },
      { text: 'Quicksort’s pivot and its worst case', step: 5 },
      { text: 'Choosing a sort for the input you have', step: 6 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      const codePanel = ctx.addPanel('Pseudocode');
      const countPanel = ctx.addPanel('Work done');
      const counters = Lab.counters([
        { id: 'comps', name: 'Comparisons', color: 'var(--req)' },
        { id: 'writes', name: 'Writes / swaps', color: 'var(--err)' },
        { id: 'ref', name: 'n² / 2 for reference', color: 'var(--line-2)' },
      ]);
      countPanel.el.appendChild(counters.el);
      let code = null, cfg = {}, frame = null, seed = 42, user = {}, compareData = null;
      ctx.metrics.define([]);
      ctx.showStageTools(false); // the player below the stage has its own controls

      const player = new Lab.TracePlayer({ speed: 7, onFrame: (f) => { frame = f; showFrame(f); } });
      ctx.below.appendChild(player.el);

      function setCode(algo) {
        codePanel.el.innerHTML = '';
        codePanel.show(!!algo);
        if (!algo) { code = null; return; }
        codePanel.setTitle('Pseudocode · ' + NAMES[algo]);
        code = Lab.codeBlock(CODE[algo]);
        codePanel.el.appendChild(code.el);
      }
      function load(autoplay) {
        const a = makeInput(cfg.input, cfg.n, seed);
        if (!cfg.algo) { player.load([{ a, marks: {}, sorted: [], line: -1, note: 'Unsorted: ' + a.join(', '), comps: 0, writes: 0 }]); return; }
        const frames = ALGOS[cfg.algo](a.slice());
        player.speed = Lab.clamp(frames.length / 22, 4, 60); // a run takes ~15–30 s at 1×
        player.load(frames, autoplay);
      }
      function showFrame(f) {
        if (code) code.highlight(f.line);
        const n = f.a.length, ref = (n * (n - 1)) / 2;
        const max = Math.max(ref, f.comps, f.writes, 1);
        counters.set('comps', f.comps, f.comps / max);
        counters.set('writes', f.writes, f.writes / max);
        counters.set('ref', ref, ref / max);
      }

      function setStep(i, step) {
        cfg = Object.assign({}, step.cfg);
        const pg = i === steps.length - 1;
        if (pg) Object.assign(cfg, user);
        seed = 42;
        player.el.hidden = !cfg.algo || cfg.mode === 'compare';
        countPanel.show(cfg.mode !== 'compare');
        setCode(cfg.mode === 'compare' ? null : cfg.algo);
        if (cfg.mode === 'compare') computeCompare();
        else load(!!cfg.algo);
        ctx.badge(cfg.mode === 'compare' ? null : cfg.algo ? `${NAMES[cfg.algo]} · n = ${cfg.n} · ${BIGO[cfg.algo]}` : `n = ${cfg.n}`);
        ctx.legend(cfg.mode === 'compare' ? [] : [
          { label: 'compare', color: 'var(--req)', shape: 'sq' }, { label: 'swap / shift', color: 'var(--err)', shape: 'sq' },
          { label: 'write', color: 'var(--hs)', shape: 'sq' }, { label: 'pivot / key', color: 'var(--violet)', shape: 'sq' },
          { label: 'minimum', color: 'var(--pink)', shape: 'sq' }, { label: 'sorted', color: 'var(--res)', shape: 'sq' }]);
        const ui = Lab.ui;
        const save = (k, v) => { cfg[k] = v; if (pg) user[k] = v; };
        for (const c of step.controls || []) {
          if (c === 'algo') ctx.controls.add(ui.seg({ label: 'Algorithm', value: cfg.algo, options: Object.keys(NAMES).map((k) => ({ value: k, label: NAMES[k].replace(' sort', '') })), onChange: (v) => { save('algo', v); setCode(v); ctx.badge(`${NAMES[v]} · n = ${cfg.n} · ${BIGO[v]}`); load(true); } }));
          if (c === 'input') ctx.controls.add(ui.seg({ label: 'Input shape', value: cfg.input, options: [{ value: 'random', label: 'Random' }, { value: 'nearly', label: 'Nearly sorted' }, { value: 'reversed', label: 'Reversed' }, { value: 'few', label: 'Few unique' }], onChange: (v) => { save('input', v); load(true); } }));
          if (c === 'n') ctx.controls.add(ui.slider({ label: 'Number of items', min: 4, max: 64, value: cfg.n, onInput: (v) => { save('n', v); ctx.badge(`${NAMES[cfg.algo]} · n = ${v} · ${BIGO[cfg.algo]}`); load(true); } }));
          if (c === 'shuffle') ctx.controls.add(ui.button({ label: 'Shuffle (new random input)', onClick: () => { seed = (seed * 16807) % 2147483647; load(true); } }));
          if (c === 'nCompare') ctx.controls.add(ui.slider({ label: 'Number of items', min: 8, max: 128, step: 8, value: cfg.n, onInput: (v) => { cfg.n = v; computeCompare(); } }));
        }
      }

      function computeCompare() {
        const inputs = ['random', 'nearly', 'reversed'];
        compareData = Object.keys(NAMES).map((algo) => ({ algo, vals: inputs.map((inp) => countOps(algo, makeInput(inp, cfg.n, 7)).comps) }));
      }

      function drawBars(c, f) {
        const col = Lab.colors();
        const n = f.a.length;
        const X = 40, W = 920, base = 470, H = 360;
        const gap = n > 40 ? 2 : 4;
        const bw = (W - gap * (n - 1)) / n;
        const sorted = new Set(f.sorted);
        if (f.range) {
          const [lo, hi] = f.range;
          D.rr(c, X + lo * (bw + gap) - 4, base - H - 14, (hi - lo + 1) * (bw + gap) - gap + 8, H + 22, 10);
          c.fillStyle = Lab.alpha(col.accent, 0.08); c.fill();
          c.strokeStyle = Lab.alpha(col.accent, 0.35); c.lineWidth = 1; c.stroke();
          if (f.mid != null) { const mx = X + (f.mid + 1) * (bw + gap) - gap / 2; D.line(c, mx, base - H - 10, mx, base + 4, Lab.alpha(col.accent, 0.6), 1.5, [4, 4]); }
        }
        if (f.boundary != null) { const bx = X + f.boundary * (bw + gap) - gap / 2; D.line(c, bx, base - H - 6, bx, base + 8, col.violet, 2, [3, 3]); D.text(c, 'i', bx, base - H - 16, { size: 11, color: col.violet, weight: 800, mono: true }); }
        for (let i = 0; i < n; i++) {
          const v = f.a[i], h = (v / 100) * H;
          const x = X + i * (bw + gap);
          const m = f.marks[i];
          let fill = sorted.has(i) ? col.res : col.dark ? '#4a5677' : '#b9c2d6';
          if (m === 'cmp') fill = col.req;
          else if (m === 'swap') fill = col.err;
          else if (m === 'write') fill = col.hs;
          else if (m === 'pivot' || m === 'key') fill = col.violet;
          else if (m === 'min') fill = col.pink;
          D.rr(c, x, base - h, bw, h, Math.min(5, bw / 3));
          c.fillStyle = fill; c.fill();
          if (n <= 24) D.text(c, String(v), x + bw / 2, base + 14, { size: n <= 16 ? 12 : 10, color: m ? fill : col.muted, mono: true, weight: 700 });
          if (m && n <= 40) D.circle(c, x + bw / 2, base - h - 10, 3.5, fill);
        }
        if (f.note) D.pill(c, f.note, 500, 40, { size: 13, mono: false, weight: 600, bg: col.surface, color: col.ink, h: 30 });
      }

      function drawCompare(c) {
        const col = Lab.colors();
        const inputs = [{ k: 'random', label: 'random', color: col.req }, { k: 'nearly', label: 'nearly sorted', color: col.res }, { k: 'reversed', label: 'reversed', color: col.err }];
        const X = 90, Y = 70, W = 860, H = 380;
        const max = Lab.niceMax(Math.max(...compareData.flatMap((d) => d.vals)));
        D.text(c, `Comparisons to sort n = ${cfg.n} items`, X, 34, { size: 15, align: 'left', weight: 800 });
        let lx = X + W;
        for (let i = inputs.length - 1; i >= 0; i--) {
          c.font = D.font(11.5, 600);
          const tw = c.measureText(inputs[i].label).width;
          D.text(c, inputs[i].label, lx, 34, { size: 11.5, align: 'right', color: col.ink2, weight: 600 });
          D.rr(c, lx - tw - 18, 28, 12, 12, 3); c.fillStyle = inputs[i].color; c.fill();
          lx -= tw + 34;
        }
        for (let t = 0; t <= 4; t++) { const v = (max * t) / 4, py = Y + H - (H * t) / 4; D.line(c, X, py, X + W, py, col.line, 1, t ? [3, 4] : null); D.text(c, Lab.fmtNum(v), X - 8, py, { size: 10.5, align: 'right', color: col.muted, mono: true }); }
        const gw = W / compareData.length;
        compareData.forEach((d, gi) => {
          const gx = X + gi * gw;
          const bw = (gw - 40) / 3;
          d.vals.forEach((v, k) => {
            const h = (v / max) * H;
            const bx = gx + 20 + k * bw;
            D.rr(c, bx + 2, Y + H - h, bw - 4, h, 4); c.fillStyle = inputs[k].color; c.fill();
            D.text(c, Lab.fmtNum(v), bx + bw / 2, Y + H - h - 10, { size: 10.5, color: col.ink2, mono: true, weight: 700 });
          });
          D.text(c, NAMES[d.algo], gx + gw / 2, Y + H + 22, { size: 13, weight: 700 });
          D.text(c, BIGO[d.algo].split(',')[0], gx + gw / 2, Y + H + 42, { size: 11, color: col.muted, mono: true });
        });
        const n = cfg.n;
        D.text(c, `for reference: n²/2 = ${Lab.fmtNum((n * (n - 1)) / 2)}   ·   n·log₂n = ${Lab.fmtNum(Math.round(n * Math.log2(n)))}`, 500, 548, { size: 12, color: col.muted, mono: true });
      }

      return {
        setStep,
        replay() { if (cfg.algo && cfg.mode !== 'compare') { player.go(0); player.play(); } },
        togglePause() { if (cfg.algo && cfg.mode !== 'compare') player.toggle(); },
        key(e) {
          if (e.key === 'p' || e.key === 'P') player.toggle();
          else if (e.key === ',') { player.pause(); player.go(player.i - 1); }
          else if (e.key === '.') { player.pause(); player.go(player.i + 1); }
        },
        frame(dt) {
          player.tick(dt);
          const c = cv.begin();
          if (cfg.mode === 'compare') drawCompare(c);
          else if (frame) drawBars(c, frame);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
