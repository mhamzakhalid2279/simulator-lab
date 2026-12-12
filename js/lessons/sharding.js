/* Lesson: Sharding and consistent hashing — modulo vs ring, virtual nodes, rebalancing, hot keys */
(function () {
  'use strict';
  const D = Lab.draw;
  const NKEYS = 3000, SAMPLE = 360;
  const TWO32 = 4294967296;

  /** 32-bit FNV-1a followed by a murmur3 finalizer for good avalanche. */
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
  }
  const KEYS = Array.from({ length: NKEYS }, (_, i) => ({ name: 'user:' + i, h: hash('user:' + i) }));

  const BASE = { mode: 'mod', nodes: 4, vnodes: 1, hot: false, salt: false, single: false };

  const steps = [
    { title: 'Too much data for one machine', short: 'One machine', tag: 'problem',
      body: '<p>The users table has grown to <b>3,000 chunks</b> of data (each square is a sample chunk of users). One database can’t hold it or keep up with the writes, no matter how big we buy it.</p><p>We need to <b>split the data</b> across several machines — <b>sharding</b> — so that each holds only part of it.</p>',
      key: 'Replication copies all data everywhere. Sharding splits data so each machine holds only a slice.', cfg: { single: true, nodes: 1 } },
    { title: 'Shard by hash(key) mod N', short: 'Hash mod N', tag: 'concept',
      body: '<p>The simplest rule: hash the key to a big number and take it <b>modulo the number of shards</b>: <code>shard = hash(key) % 4</code>.</p><p>Any app server can compute where a key lives — no lookup table — and a good hash spreads keys evenly (see the bars on the right).</p>',
      key: 'Hashing spreads keys evenly and lets anyone compute a key’s location.', cfg: { mode: 'mod', nodes: 4 } },
    { title: 'Add one shard… move everything', short: 'Resharding', tag: 'problem',
      body: '<p>Data keeps growing, so we add a fifth shard. But <code>hash % 4</code> and <code>hash % 5</code> disagree for almost every key: <b>~80% of the data must move</b> between machines.</p><p>Press <b>Add shard</b> and watch the moved-keys counter. While it’s moving, the cluster is busy copying instead of serving.</p>',
      tryIt: 'add and remove shards a few times and read the “moved” percentage.',
      key: 'With modulo placement, changing N reshuffles nearly all keys.', cfg: { mode: 'mod', nodes: 4 }, controls: ['addRemove'] },
    { title: 'Consistent hashing', short: 'Hash ring', tag: 'concept',
      body: '<p>Instead, place both <b>shards and keys on a ring</b> of hash values. Each key belongs to the first shard found <b>clockwise</b> from it.</p><p>Add a shard and it only takes over the arc right before it; every other key stays put. On average only <b>1/N of keys move</b>.</p>',
      tryIt: 'add a shard and compare the moved percentage with modulo hashing.',
      key: 'Consistent hashing makes adding or removing a node move only the keys that must move.', cfg: { mode: 'ring', nodes: 4 }, controls: ['addRemove'] },
    { title: 'Uneven arcs and virtual nodes', short: 'Virtual nodes', tag: 'concept',
      body: '<p>With one point per shard, the arcs are random lengths, so some shards get <b>far more keys</b> than others (look at the imbalance figure).</p><p>Give each shard many points on the ring — <b>virtual nodes</b>. Lots of small arcs average out, and when a shard leaves, its keys spread across all the others instead of dumping on one neighbour.</p>',
      tryIt: 'raise virtual nodes from 1 to 100 and watch the bars level out.',
      key: 'Virtual nodes turn a few big random arcs into many small ones, which balances load.', cfg: { mode: 'ring', nodes: 4, vnodes: 1 }, controls: ['vnodes', 'addRemove'] },
    { title: 'Case: the celebrity key', short: 'Hot key', tag: 'case',
      body: '<p>Even perfectly balanced <b>storage</b> doesn’t mean balanced <b>traffic</b>. A celebrity’s profile gets <b>25% of all reads</b>, and it lives on one shard, which is now overloaded (red bar over the capacity line).</p><p>Fix: <b>split the hot key</b> into 8 copies (<code>celeb#0 … celeb#7</code>) that hash to different shards, and read a random copy.</p>',
      key: 'Sharding balances keys, not popularity. Hot keys need special handling: splitting, replication or caching.', cfg: { mode: 'ring', nodes: 5, vnodes: 64, hot: true }, controls: ['salt'] },
    { title: 'Sharding playground', short: 'Playground', tag: 'try',
      body: '<p>Pick a placement strategy, add and remove shards, tune virtual nodes and try the hot key. Aim for <b>imbalance under 10%</b> and <b>under 25% moved</b> per change.</p>',
      key: 'Good sharding = even spread, cheap rebalancing, and a plan for hot keys.', cfg: { mode: 'ring', nodes: 5, vnodes: 16 }, controls: ['mode', 'vnodes', 'addRemove', 'hot', 'salt'] },
  ];

  Lab.register({
    id: 'sharding', track: 'systems', section: 'Data', level: 'Advanced', minutes: 11,
    title: 'Sharding & Consistent Hashing',
    summary: 'Split data across machines. See why hash-mod-N reshuffles everything, how a hash ring with virtual nodes fixes it, and what a hot key does.',
    keywords: ['sharding', 'partitioning', 'consistent hashing', 'hash ring', 'virtual nodes', 'vnodes', 'rebalancing', 'hot key', 'modulo', 'dynamo', 'cassandra'],
    learn: [
      { text: 'Why and when to shard', step: 0 },
      { text: 'Hash-mod-N placement and its resharding cost', step: 2 },
      { text: 'How a consistent hash ring works', step: 3 },
      { text: 'Virtual nodes for balance', step: 4 },
      { text: 'Hot keys and how to split them', step: 5 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      let cfg, nodes = [], nextNode = 0, tokens = [], owner = null, lastMove = null, flyers = [], userCfg = null;

      ctx.metrics.define([
        { id: 'shards', label: 'Shards' }, { id: 'per', label: 'Keys per shard' }, { id: 'imb', label: 'Imbalance (max/avg)' },
        { id: 'moved', label: 'Moved on last change' }, { id: 'hotLoad', label: 'Busiest shard load' },
      ]);
      ctx.showStageTools(false);

      const palette = () => { const c = Lab.colors(); return [c.req, c.res, c.hs, c.violet, c.pink, c.accent, c.err, c.warn, '#14b8a6', '#64748b']; };
      const nodeColor = (id) => palette()[id % 10];

      function rebuildTokens() {
        tokens = [];
        for (const n of nodes) for (let v = 0; v < (cfg.mode === 'ring' ? cfg.vnodes : 1); v++) tokens.push({ pos: hash(`shard-${n.id}#${v}`), node: n.id });
        tokens.sort((a, b) => a.pos - b.pos);
      }
      function ownerOf(h) {
        if (cfg.mode === 'mod') return nodes[h % nodes.length].id;
        // first token clockwise (>= h), wrapping around
        let lo = 0, hi = tokens.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (tokens[m].pos < h) lo = m + 1; else hi = m; }
        return tokens[lo === tokens.length ? 0 : lo].node;
      }
      function assignAll() {
        rebuildTokens();
        const o = new Int32Array(NKEYS);
        for (let i = 0; i < NKEYS; i++) o[i] = ownerOf(KEYS[i].h);
        return o;
      }
      function reset() {
        nodes = []; nextNode = 0;
        for (let i = 0; i < cfg.nodes; i++) nodes.push({ id: nextNode++ });
        owner = assignAll(); lastMove = null; flyers = [];
      }
      function change(fn, label) {
        const before = owner;
        fn();
        owner = assignAll();
        let moved = 0;
        for (let i = 0; i < NKEYS; i++) if (owner[i] !== before[i]) moved++;
        lastMove = { moved, pct: moved / NKEYS, label, t: performance.now() };
        // fly a sample of moved keys from the old shard's column to the new one
        flyers = [];
        for (let i = 0; i < NKEYS && flyers.length < 70; i += 7) if (owner[i] !== before[i]) flyers.push({ from: before[i], to: owner[i], t0: performance.now() + flyers.length * 12 });
      }
      const addNode = () => { if (nodes.length >= 10) return Lab.toast('Max 10 shards in this demo'); change(() => nodes.push({ id: nextNode++ }), 'added a shard'); };
      const removeNode = () => { if (nodes.length <= 1) return; change(() => nodes.splice(Math.floor(nodes.length / 2), 1), 'removed a shard'); };

      function setStep(i, step) {
        cfg = Object.assign({}, BASE, step.cfg);
        const pg = i === steps.length - 1;
        if (pg && userCfg) Object.assign(cfg, userCfg);
        reset();
        ctx.legend(cfg.single ? [] : [{ label: 'each colour is a shard', color: 'var(--req)' }]);
        const ui = Lab.ui;
        const save = (k, v) => { cfg[k] = v; if (pg) { userCfg = userCfg || {}; userCfg[k] = v; } };
        for (const c of step.controls || []) {
          if (c === 'mode') ctx.controls.add(ui.seg({ label: 'Placement', value: cfg.mode, options: [{ value: 'mod', label: 'hash % N' }, { value: 'ring', label: 'Hash ring' }], onChange: (v) => { change(() => save('mode', v), 'switched strategy'); } }));
          if (c === 'vnodes') ctx.controls.add(ui.slider({ label: 'Virtual nodes per shard', min: 1, max: 200, value: cfg.vnodes, onInput: (v) => { save('vnodes', v); owner = assignAll(); lastMove = null; } }));
          if (c === 'addRemove') ctx.controls.add(ui.row(ui.button({ label: '+ Add shard', primary: true, onClick: addNode }), ui.button({ label: '− Remove shard', onClick: removeNode })));
          if (c === 'hot') ctx.controls.add(ui.toggle({ label: 'Celebrity key (25% of reads)', checked: cfg.hot, onChange: (v) => save('hot', v) }));
          if (c === 'salt') ctx.controls.add(ui.toggle({ label: 'Split hot key into 8 copies', checked: cfg.salt, onChange: (v) => save('salt', v) }));
        }
      }

      function loads() {
        const keys = {}, traffic = {};
        for (const n of nodes) { keys[n.id] = 0; traffic[n.id] = 0; }
        for (let i = 0; i < NKEYS; i++) { keys[owner[i]]++; traffic[owner[i]] += 1; }
        if (cfg.hot) {
          // the celebrity adds traffic equal to 1/3 of everything else (= 25% of the total)
          const extra = NKEYS / 3;
          if (cfg.salt) for (let s = 0; s < 8; s++) traffic[ownerOf(hash('celeb#' + s))] += extra / 8;
          else traffic[ownerOf(hash('celeb'))] += extra;
        }
        return { keys, traffic };
      }

      function drawRing(c, L) {
        const col = Lab.colors();
        const cx = 245, cy = 235, R = 165;
        D.circle(c, cx, cy, R, null, col.line2, 2);
        const ang = (h) => (h / TWO32) * Math.PI * 2 - Math.PI / 2;
        // arcs owned by each token: from previous token to this one
        for (let t = 0; t < tokens.length; t++) {
          const prev = tokens[(t - 1 + tokens.length) % tokens.length];
          let a0 = ang(prev.pos), a1 = ang(tokens[t].pos);
          if (tokens.length === 1) { a0 = 0; a1 = Math.PI * 2; } else if (a1 <= a0) a1 += Math.PI * 2;
          c.beginPath(); c.arc(cx, cy, R, a0, a1); c.strokeStyle = nodeColor(tokens[t].node); c.lineWidth = 10; c.stroke();
        }
        // sample keys as dots just inside the ring
        for (let i = 0; i < NKEYS; i += Math.floor(NKEYS / SAMPLE)) {
          const a = ang(KEYS[i].h);
          D.circle(c, cx + Math.cos(a) * (R - 18), cy + Math.sin(a) * (R - 18), 2.6, nodeColor(owner[i]));
        }
        if (tokens.length <= 40) for (const t of tokens) {
          const a = ang(t.pos);
          D.circle(c, cx + Math.cos(a) * R, cy + Math.sin(a) * R, 7, col.surface, nodeColor(t.node), 3);
        }
        if (cfg.hot) {
          const hk = cfg.salt ? Array.from({ length: 8 }, (_, s) => hash('celeb#' + s)) : [hash('celeb')];
          for (const h of hk) { const a = ang(h); D.text(c, '★', cx + Math.cos(a) * (R + 18), cy + Math.sin(a) * (R + 18), { size: 16, color: col.warn, weight: 800 }); }
        }
        D.text(c, 'hash ring', cx, cy - 10, { size: 14, weight: 800 });
        D.text(c, `${tokens.length} point${tokens.length === 1 ? '' : 's'} on the ring`, cx, cy + 12, { size: 11.5, color: col.muted, mono: true });
        D.text(c, 'keys go clockwise to the next shard', cx, cy + 32, { size: 11, color: col.muted });
        D.text(c, '0', cx, cy - R - 20, { size: 10.5, color: col.muted, mono: true });
      }
      function drawGrid(c) {
        const col = Lab.colors();
        const cols = 24, rows = 15, cs = 17, x0 = 40, y0 = 70;
        D.text(c, cfg.single ? 'all data on one machine' : `shard = hash(key) % ${nodes.length}`, x0, 40, { size: 14, align: 'left', weight: 800, mono: !cfg.single });
        for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
          const i = (r * cols + q) * Math.floor(NKEYS / (cols * rows));
          D.rr(c, x0 + q * cs, y0 + r * cs, cs - 3, cs - 3, 3);
          c.fillStyle = cfg.single ? col.accent : nodeColor(owner[i]); c.fill();
        }
        D.text(c, `${cols * rows} sample keys`, x0, y0 + rows * cs + 14, { size: 11, align: 'left', color: col.muted, mono: true });
        if (cfg.single) {
          D.pill(c, 'DISK 97% FULL', x0 + (cols * cs) / 2, y0 + (rows * cs) / 2, { size: 14, bg: col.err, color: '#fff', border: false, h: 32 });
        }
      }
      function drawBars(c, L) {
        const col = Lab.colors();
        const X = 520, Y = 40, W = 455, H = 330;
        D.text(c, cfg.hot ? 'TRAFFIC PER SHARD' : 'KEYS PER SHARD', X, Y, { size: 10.5, align: 'left', color: col.muted, weight: 700 });
        const vals = nodes.map((n) => (cfg.hot ? L.traffic[n.id] : L.keys[n.id]));
        const avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
        const capacity = cfg.hot ? (NKEYS * 4 / 3 / nodes.length) * 1.4 : null;
        const max = Math.max(...vals, avg * 1.5, capacity || 0, 1);
        const bw = W / Math.max(nodes.length, 1);
        nodes.forEach((n, k) => {
          const v = vals[k], h = (v / max) * (H - 40);
          const bx = X + k * bw + 6, w = bw - 12;
          const over = capacity && v > capacity;
          D.rr(c, bx, Y + H - h, w, h, 6); c.fillStyle = over ? col.err : nodeColor(n.id); c.fill();
          D.text(c, Lab.fmtNum(Math.round(v)), bx + w / 2, h > 28 ? Y + H - h + 15 : Y + H - h - 10, { size: 12, mono: true, weight: 800, color: h > 28 ? '#0b1020' : over ? col.err : col.ink2 });
          D.text(c, 'S' + (n.id + 1), bx + w / 2, Y + H + 14, { size: 12, weight: 800, color: nodeColor(n.id) });
          n.colX = bx + w / 2; n.colY = Y + H - h;
        });
        const ay = Y + H - (avg / max) * (H - 40);
        D.line(c, X, ay, X + W, ay, col.ink2, 1.2, [5, 4]);
        D.text(c, 'average', X + W, ay - 8, { size: 10, align: 'right', color: col.muted, weight: 700 });
        if (capacity) {
          const cy = Y + H - (capacity / max) * (H - 40);
          D.line(c, X, cy, X + W, cy, col.err, 1.4, [3, 3]);
          D.text(c, 'shard capacity', X + 4, cy - 8, { size: 10, align: 'left', color: col.err, weight: 700 });
        }
        // flying moved keys
        const now = performance.now();
        flyers = flyers.filter((f) => now - f.t0 < 1100);
        for (const f of flyers) {
          const t = Lab.clamp((now - f.t0) / 900, 0, 1);
          const a = nodes.find((n) => n.id === f.from), b = nodes.find((n) => n.id === f.to);
          if (!b || t <= 0) continue;
          const ax = a ? a.colX : X - 20, ay2 = a ? a.colY : Y + H / 2;
          const e = Lab.ease(t);
          const x = Lab.lerp(ax, b.colX, e), y = Lab.lerp(ay2, b.colY, e) - Math.sin(e * Math.PI) * 60;
          D.circle(c, x, y, 3.5, nodeColor(f.to));
        }
      }
      function drawFooter(c) {
        const col = Lab.colors();
        D.rr(c, 30, 440, 940, 120, 12); c.fillStyle = col.surface; c.fill(); c.strokeStyle = col.line; c.lineWidth = 1; c.stroke();
        if (!lastMove) {
          D.text(c, cfg.single ? 'One machine holds every key.' : 'Add or remove a shard to see how many keys have to move.', 500, 500, { size: 14, color: col.muted, weight: 600 });
          return;
        }
        const pct = lastMove.pct;
        const ideal = cfg.mode === 'ring' ? 1 / nodes.length : null;
        D.text(c, `Last change: ${lastMove.label}`, 54, 470, { size: 12, align: 'left', color: col.muted, weight: 700 });
        D.text(c, `${Lab.fmtNum(lastMove.moved)} of ${Lab.fmtNum(NKEYS)} keys moved (${Math.round(pct * 100)}%)`, 54, 500, { size: 20, align: 'left', weight: 800, color: pct > 0.5 ? col.err : pct > 0.3 ? col.warn : col.res, mono: true });
        D.rr(c, 54, 522, 880, 14, 7); c.fillStyle = col.surface3; c.fill();
        D.rr(c, 54, 522, Math.max(6, 880 * pct), 14, 7); c.fillStyle = pct > 0.5 ? col.err : pct > 0.3 ? col.warn : col.res; c.fill();
        if (ideal) { const ix = 54 + 880 * ideal; D.line(c, ix, 516, ix, 542, col.ink, 2); D.text(c, 'ideal ≈ 1/N', ix + 6, 548, { size: 10, align: 'left', color: col.muted, weight: 700 }); }
      }

      return {
        setStep,
        frame() {
          const L = loads();
          const vals = nodes.map((n) => L.keys[n.id]);
          const avg = NKEYS / nodes.length;
          const imb = Math.max(...vals) / avg;
          const tvals = nodes.map((n) => L.traffic[n.id]);
          const tavg = tvals.reduce((a, b) => a + b, 0) / nodes.length;
          ctx.metrics.set('shards', String(nodes.length));
          ctx.metrics.set('per', '~' + Lab.fmtNum(Math.round(avg)));
          ctx.metrics.set('imb', nodes.length > 1 ? `${imb.toFixed(2)}×` : '—', imb > 1.3 ? 'bad' : imb > 1.1 ? 'warn' : 'good');
          ctx.metrics.set('moved', lastMove ? Math.round(lastMove.pct * 100) + '%' : '—', lastMove ? (lastMove.pct > 0.5 ? 'bad' : lastMove.pct > 0.3 ? 'warn' : 'good') : '');
          ctx.metrics.set('hotLoad', nodes.length > 1 ? `${(Math.max(...tvals) / tavg).toFixed(2)}× avg` : '—', Math.max(...tvals) / tavg > 1.4 ? 'bad' : '');
          const c = cv.begin();
          if (cfg.mode === 'ring' && !cfg.single) drawRing(c, L); else drawGrid(c);
          if (!cfg.single) drawBars(c, L);
          else {
            const col = Lab.colors();
            D.node(c, { x: 720, y: 200, label: 'the only database', icon: 'db', w: 120, h: 100, sub: '3,000 / 3,000 keys' }, { danger: true });
          }
          drawFooter(c);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
