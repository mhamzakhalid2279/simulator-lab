/* Lesson: Caching — cache-aside with LRU eviction, TTL, staleness and stampedes */
(function () {
  'use strict';
  const D = Lab.draw;

  const KEYS = 1000;
  const BASE = { rps: 45, cache: false, cap: 100, ttl: 30000, skew: 1.0, writes: 0, invalidate: false, coalesce: false };

  /** LRU cache with per-entry expiry, built on Map insertion order. */
  class LRU {
    constructor(cap) { this.cap = cap; this.map = new Map(); this.evictions = 0; }
    get(k, now) {
      const e = this.map.get(k);
      if (!e) return null;
      if (e.exp <= now) { this.map.delete(k); return null; }
      this.map.delete(k); this.map.set(k, e); // move to most-recently-used
      return e;
    }
    set(k, v, now, ttl) {
      if (this.map.has(k)) this.map.delete(k);
      this.map.set(k, { v, exp: now + ttl });
      while (this.map.size > this.cap) { this.map.delete(this.map.keys().next().value); this.evictions++; }
    }
    del(k) { this.map.delete(k); }
    resize(cap) { this.cap = cap; while (this.map.size > cap) { this.map.delete(this.map.keys().next().value); this.evictions++; } }
    clear() { this.map.clear(); }
    has(k, now) { const e = this.map.get(k); return !!e && e.exp > now; }
  }

  const steps = [
    { title: 'The database is drowning', short: 'Bottleneck', tag: 'problem',
      body: '<p>Every product page asks the <b>database</b> for the same kind of data. The database can run 2 queries at a time at ~40 ms each, so it tops out around <b>50 queries/s</b>.</p><p>At 45 req/s it’s 90% busy: queues form and the slowest requests take far longer than the query itself.</p>',
      key: 'If most reads ask for the same data, the database is doing the same work over and over.', cfg: {} },
    { title: 'Put a cache in front', short: 'Cache-aside', tag: 'concept',
      body: '<p>Add an in-memory <b>cache</b>. The app checks it first: a <b>hit</b> returns in ~2 ms; a <b>miss</b> goes to the database and then stores the answer in the cache for next time (<i>cache-aside</i>).</p><p>It starts empty (“cold”). Watch the hit ratio climb as it warms up and the database relax.</p>',
      key: 'A cache trades memory for repeated work. Its value is measured by the hit ratio.', cfg: { cache: true } },
    { title: 'Popularity is skewed', short: 'Hot keys', tag: 'concept',
      body: '<p>The cache only holds <b>100 of 1,000</b> products, yet the hit ratio is high. Why? Real traffic follows a <b>power law</b>: a few products get most of the views.</p><p>The panel on the right shows the 40 most popular products. Green ones are in the cache.</p>',
      tryIt: 'set popularity skew to 0 (every product equally popular). The hit ratio collapses to ~10% — 100 slots out of 1,000 keys.',
      key: 'Caches work because access is skewed. A small cache can absorb most of the traffic.', cfg: { cache: true }, controls: ['skew'] },
    { title: 'Size and eviction (LRU)', short: 'Eviction', tag: 'concept',
      body: '<p>When the cache is full, something has to go. <b>LRU</b> (least-recently-used) evicts the entry that hasn’t been read for the longest time, which keeps hot keys in.</p><p>Shrink the cache and watch evictions rise and the hit ratio fall.</p>',
      tryIt: 'try 10, 50, 200 and 1000 slots. Notice the diminishing returns.',
      key: 'Hit ratio grows quickly at first and then flattens — the last few % cost a lot of memory.', cfg: { cache: true, cap: 50 }, controls: ['cap'] },
    { title: 'Stale data and TTL', short: 'Staleness', tag: 'problem',
      body: '<p>Prices change. Here <b>5 writes/s</b> update products in the database — but the cache keeps serving the old copy until the entry expires (its <b>TTL</b>). Those are <b>stale reads</b>.</p><p>A short TTL means fresher data but more misses. Or <b>invalidate</b>: delete the cached entry whenever its row is written.</p>',
      tryIt: 'lower the TTL and watch staleness vs hit ratio. Then switch on invalidate-on-write.',
      key: 'Caching trades freshness for speed. Choose a TTL per kind of data, or invalidate on write.', cfg: { cache: true, writes: 5, ttl: 30000 }, controls: ['ttl', 'invalidate'] },
    { title: 'Case: the cache restarts', short: 'Stampede', tag: 'case',
      body: '<p>A deploy restarts the cache and it comes back <b>empty</b>. Suddenly every request is a miss, and the popular keys get requested by <b>many users at once</b> — each one triggering its own identical database query. The database is flattened.</p><p>This is a <b>cache stampede</b>. Turn on <b>request coalescing</b>: concurrent misses for the same key wait for one shared query.</p>',
      tryIt: 'press Flush cache with coalescing off, then on. Compare the database spike.',
      key: 'Cold caches are dangerous. Coalesce duplicate misses, and warm caches before taking traffic.', cfg: { cache: true, rps: 90, cap: 150 }, controls: ['flush', 'coalesce'] },
    { title: 'Cache playground', short: 'Playground', tag: 'try',
      body: '<p>All the knobs. Can you keep p95 under 60 ms at <b>120 req/s</b> with less than 1% stale reads?</p>',
      key: 'Good caching = right size + right TTL + a plan for cold starts and writes.', cfg: { cache: true, rps: 120, writes: 3 }, controls: ['rps', 'cap', 'skew', 'ttl', 'writes', 'invalidate', 'coalesce', 'flush'] },
  ];

  Lab.register({
    id: 'caching', track: 'systems', section: 'Scaling', level: 'Intermediate', minutes: 12,
    title: 'Caching',
    summary: 'Shield a struggling database with an LRU cache. Tune size and TTL, chase stale data, and survive a cache stampede.',
    keywords: ['cache', 'lru', 'ttl', 'hit ratio', 'redis', 'memcached', 'eviction', 'stale', 'invalidation', 'stampede', 'thundering herd', 'zipf'],
    learn: [
      { text: 'How cache-aside reads work', step: 1 },
      { text: 'Why skewed popularity makes caches effective', step: 2 },
      { text: 'LRU eviction and the size / hit-ratio curve', step: 3 },
      { text: 'TTLs, stale reads and invalidation', step: 4 },
      { text: 'Cache stampedes and request coalescing', step: 5 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      let ns, cfg, cache, db, rec, zipf, dbVersion, pending, stats, userCfg = null;

      ctx.metrics.define([
        { id: 'hit', label: 'Hit ratio' }, { id: 'p50', label: 'p50 latency' }, { id: 'p95', label: 'p95 latency' },
        { id: 'dbq', label: 'DB queries/s' }, { id: 'stale', label: 'Stale reads' }, { id: 'evict', label: 'Evictions/s' },
      ]);
      ctx.legend([{ label: 'request', color: 'var(--req)' }, { label: 'cache hit', color: 'var(--res)' }, { label: 'miss → database', color: 'var(--hs)' }, { label: 'write', color: 'var(--violet)' }]);
      ctx.badge('slow motion');

      function build(keepCache) {
        const oldCache = cache;
        ns = new Lab.NetSim({ speed: 0.14, seed: 5, maxPackets: 300 });
        rec = new Lab.Recorder({ window: 5000, sampleEvery: 300, maxPoints: 100 });
        zipf = new Lab.Zipf(KEYS, cfg.skew);
        cache = keepCache && oldCache ? oldCache : new LRU(cfg.cap);
        cache.resize(cfg.cap);
        dbVersion = new Int32Array(KEYS);
        pending = new Map();
        stats = { hits: [], dbq: [], evBase: cache.evictions, evT: [] };
        db = new Lab.Station(ns.sim, { workers: 2, queueCap: 120, timeout: 4000, service: () => 25 + ns.rng.exp(15) });
        ns.node({ id: 'users', x: 80, y: 225, label: 'users', icon: 'users', w: 82, h: 68 });
        ns.node({ id: 'app', x: 290, y: 225, label: 'app server', icon: 'server', w: 84, h: 70 });
        ns.node({ id: 'cache', x: 500, y: 100, label: 'cache', icon: 'cache', w: 84, h: 70, color: Lab.colors().res });
        ns.node({ id: 'db', x: 500, y: 345, label: 'database', icon: 'db', w: 88, h: 72 });
        ns.node({ id: 'writer', x: 290, y: 380, label: 'admin edits', icon: 'laptop', w: 66, h: 54 });
        ns.link('users', 'app'); ns.link('app', 'cache'); ns.link('app', 'db'); ns.link('writer', 'db');
        db.node = ns.nodes.db;
        scheduleArrival(); scheduleWrite();
      }
      function scheduleArrival() {
        const ep = ns.sim.epoch;
        ns.sim.after(ns.rng.exp(1000 / cfg.rps), () => { if (ep !== ns.sim.epoch) return; read(); scheduleArrival(); });
      }
      function scheduleWrite() {
        const ep = ns.sim.epoch;
        ns.sim.after(cfg.writes > 0 ? ns.rng.exp(1000 / cfg.writes) : 500, () => {
          if (ep !== ns.sim.epoch) return;
          if (cfg.writes > 0) {
            const k = zipf.sample(ns.rng);
            ns.send('writer', 'db', 20, 'req', () => {
              dbVersion[k]++;
              if (cfg.invalidate && cfg.cache && cache.map.has(k)) { cache.del(k); ns.pop('cache', 'invalidate', Lab.colors().violet, 700); }
            }, { color: Lab.colors().violet, size: 4 });
          }
          scheduleWrite();
        });
      }
      function read() {
        const t0 = ns.now;
        const k = zipf.sample(ns.rng);
        const respond = (stale) => ns.send('app', 'users', 20, 'res', () => {
          rec.record(ns.now, ns.now - t0, true, stale ? 'stale' : null);
        });
        const fail = () => ns.send('app', 'users', 20, 'err', () => rec.record(ns.now, ns.now - t0, false));
        const fromDb = () => {
          stats.dbq.push(ns.now);
          ns.send('app', 'db', 4, 'req', () => db.submit({}, (ok) => {
            if (!ok) { ns.pop('db', 'timeout', Lab.colors().err); return ns.send('db', 'app', 4, 'err', () => done(false)); }
            ns.send('db', 'app', 4, 'res', () => done(true), { color: Lab.colors().hs });
          }), { color: Lab.colors().hs });
          const ver = dbVersion[k];
          function done(ok) {
            if (ok && cfg.cache) cache.set(k, ver, ns.now, cfg.ttl);
            const waiters = pending.get(k) || [];
            pending.delete(k);
            for (const w of waiters) w(ok);
          }
        };
        ns.send('users', 'app', 20, 'req', () => {
          if (!cfg.cache) {
            // without cache, every request queries independently
            const one = (ok) => (ok ? respond(false) : fail());
            stats.dbq.push(ns.now);
            ns.send('app', 'db', 4, 'req', () => db.submit({}, (ok) => ns.send('db', 'app', 4, ok ? 'res' : 'err', () => one(ok), { color: ok ? Lab.colors().hs : null })), { color: Lab.colors().hs });
            return;
          }
          ns.send('app', 'cache', 3, 'req', () => {
            const e = cache.get(k, ns.now);
            if (e) {
              stats.hits.push([ns.now, 1]);
              const stale = e.v < dbVersion[k];
              ns.send('cache', 'app', 3, 'res', () => respond(stale), { color: stale ? Lab.colors().warn : null });
            } else {
              stats.hits.push([ns.now, 0]);
              ns.send('cache', 'app', 3, 'err', () => {
                const waiter = (ok) => (ok ? respond(false) : fail());
                if (cfg.coalesce && pending.has(k)) { pending.get(k).push(waiter); return; }
                pending.set(k, [waiter]);
                fromDb();
              }, { color: Lab.colors().hs });
            }
          });
        });
      }

      function setStep(i, step) {
        cfg = Object.assign({}, BASE, step.cfg);
        if (i === steps.length - 1 && userCfg) Object.assign(cfg, userCfg);
        cache = null;
        build(false);
        if (step.cfg.cache && i >= 2) warm(); // later steps start with a warm cache
        controls(step.controls || [], i === steps.length - 1);
      }
      function warm() {
        // pre-fill the cache with the hottest keys as if it had been running for a while
        for (let k = Math.min(cfg.cap, KEYS) - 1; k >= 0; k--) cache.set(k, 0, 0, cfg.ttl * (0.3 + 0.7 * ((k * 7919) % 100) / 100));
        cache.evictions = 0; stats.evBase = 0;
      }
      function controls(list, pg) {
        const ui = Lab.ui;
        const save = (k, v) => { cfg[k] = v; if (pg) { userCfg = userCfg || {}; userCfg[k] = v; } };
        for (const c of list) {
          if (c === 'rps') ctx.controls.add(ui.slider({ label: 'Read traffic', min: 5, max: 250, value: cfg.rps, fmt: (v) => v + ' req/s', onInput: (v) => save('rps', v) }));
          if (c === 'cap') ctx.controls.add(ui.slider({ label: 'Cache size', min: 0, max: 1000, step: 10, value: cfg.cap, fmt: (v) => v + ' items', onInput: (v) => { save('cap', v); cache.resize(v); } }));
          if (c === 'skew') ctx.controls.add(ui.slider({ label: 'Popularity skew', min: 0, max: 1.6, step: 0.05, value: cfg.skew, fmt: (v) => (v === 0 ? 'uniform' : 'zipf ' + v.toFixed(2)), onInput: (v) => { save('skew', v); zipf.set(KEYS, v); } }));
          if (c === 'ttl') ctx.controls.add(ui.slider({ label: 'TTL', min: 250, max: 60000, step: 250, value: cfg.ttl, fmt: (v) => Lab.fmtMs(v), onInput: (v) => save('ttl', v) }));
          if (c === 'writes') ctx.controls.add(ui.slider({ label: 'Writes', min: 0, max: 30, value: cfg.writes, fmt: (v) => v + ' /s', onInput: (v) => save('writes', v) }));
          if (c === 'invalidate') ctx.controls.add(ui.toggle({ label: 'Invalidate cache on write', checked: cfg.invalidate, onChange: (v) => save('invalidate', v) }));
          if (c === 'coalesce') ctx.controls.add(ui.toggle({ label: 'Request coalescing', checked: cfg.coalesce, onChange: (v) => save('coalesce', v) }));
          if (c === 'flush') ctx.controls.add(ui.button({ label: 'Flush cache (restart)', primary: true, onClick: () => { cache.clear(); ns.pop('cache', 'FLUSHED', Lab.colors().err, 1500); } }));
        }
      }

      function windowed(arr, now, win) { while (arr.length && (arr[0][0] != null ? arr[0][0] : arr[0]) < now - win) arr.shift(); return arr; }

      let lastEv = 0, evRate = 0, evTimer = 0;
      function metrics(dt) {
        const now = ns.now;
        const s = rec.stats(now);
        const win = 4000;
        const hits = windowed(stats.hits, now, win);
        const hr = hits.length ? hits.reduce((a, h) => a + h[1], 0) / hits.length : NaN;
        const dbq = windowed(stats.dbq, now, win).length / (Math.min(win, Math.max(now, 1)) / 1000);
        const stale = s.ok ? (s.tagged.stale || 0) / s.ok : 0;
        evTimer += dt;
        if (evTimer > 0.5) { evRate = ((cache.evictions - lastEv) / (evTimer * 1000 * ns.speed)) * 1000; lastEv = cache.evictions; evTimer = 0; }
        ctx.metrics.set('hit', cfg.cache ? (isFinite(hr) ? Math.round(hr * 100) + '%' : '—') : 'no cache', cfg.cache ? (hr > 0.8 ? 'good' : hr < 0.4 ? 'warn' : '') : '');
        ctx.metrics.set('p50', Lab.fmtMs(s.p50));
        ctx.metrics.set('p95', Lab.fmtMs(s.p95), s.p95 > 400 ? 'bad' : s.p95 > 120 ? 'warn' : 'good');
        ctx.metrics.set('dbq', Lab.fmtNum(dbq), dbq > 48 ? 'bad' : dbq > 38 ? 'warn' : '');
        ctx.metrics.set('stale', cfg.writes ? (stale * 100).toFixed(1) + '%' : '—', stale > 0.01 ? 'warn' : '');
        ctx.metrics.set('evict', cfg.cache ? Lab.fmtNum(Math.max(0, evRate)) : '—');
        rec.sample(now, { hit: isFinite(hr) ? hr * 100 : 0, dbq, p95: isFinite(s.p95) ? s.p95 : 0 });
      }

      function drawPopularity(c) {
        const col = Lab.colors();
        const x = 640, y = 40, w = 335, h = 370;
        D.rr(c, x, y, w, h, 12); c.fillStyle = col.surface; c.fill(); c.strokeStyle = col.line; c.lineWidth = 1; c.stroke();
        D.text(c, 'TOP 40 PRODUCTS BY POPULARITY', x + 14, y + 18, { size: 10.5, align: 'left', color: col.muted, weight: 700 });
        const n = 40, cdf = zipf.cdf;
        const p0 = cdf[0];
        const bw = (w - 28) / n;
        const base = y + h - 70;
        for (let i = 0; i < n; i++) {
          const p = i === 0 ? cdf[0] : cdf[i] - cdf[i - 1];
          const bh = Math.max(2, (p / Math.max(p0, 1e-9)) * (h - 130));
          const inCache = cfg.cache && cache.has(i, ns.now);
          D.rr(c, x + 14 + i * bw, base - bh, bw - 2, bh, 2);
          c.fillStyle = inCache ? col.res : col.line2; c.fill();
        }
        D.line(c, x + 14, base + 1, x + w - 14, base + 1, col.line2, 1);
        D.text(c, '#1', x + 14, base + 12, { size: 9.5, align: 'left', color: col.muted, mono: true });
        D.text(c, '#40', x + w - 14, base + 12, { size: 9.5, align: 'right', color: col.muted, mono: true });
        // share of traffic covered
        const top100 = cdf[Math.min(99, KEYS - 1)];
        const capShare = cfg.cap > 0 ? cdf[Math.min(cfg.cap, KEYS) - 1] : 0;
        D.text(c, `top 10 = ${Math.round(cdf[9] * 100)}% of views · top 100 = ${Math.round(top100 * 100)}%`, x + 14, y + h - 40, { size: 11, align: 'left', color: col.ink2, mono: true });
        D.text(c, cfg.cache ? `cache ${cache.map.size}/${cfg.cap} · could cover ≤${Math.round(capShare * 100)}% of reads` : 'no cache', x + 14, y + h - 20, { size: 11, align: 'left', color: cfg.cache ? col.res : col.muted, mono: true, weight: 700 });
        D.circle(c, x + w - 90, y + 18, 4, col.res); D.text(c, 'cached', x + w - 82, y + 18, { size: 10, align: 'left', color: col.muted });
      }

      return {
        setStep,
        replay() { cache = null; build(false); },
        frame(dt, paused) {
          if (!ns) return;
          if (!paused) { ns.tick(dt); db.sampleUtil(dt); }
          metrics(paused ? 0 : dt);
          const col = Lab.colors();
          const c = cv.begin();
          ns.drawLinks(c);
          ns.drawPackets(c);
          for (const id in ns.nodes) {
            const n = ns.nodes[id];
            if (id === 'cache' && !cfg.cache) { c.globalAlpha = 0.25; }
            if (id === 'writer' && !cfg.writes) { c.globalAlpha = 0.25; }
            D.node(c, n, { active: n.flash > 0.5, danger: id === 'db' && db.queue.length > 15 });
            c.globalAlpha = 1;
          }
          D.station(c, ns.nodes.db, db, { queueDir: 1, maxDots: 30 });
          if (cfg.cache) {
            const n = ns.nodes.cache;
            const f = cfg.cap ? cache.map.size / cfg.cap : 0;
            D.rr(c, n.x - 34, n.y + n.h / 2 - 12, 68, 5, 2); c.fillStyle = col.surface3; c.fill();
            D.rr(c, n.x - 34, n.y + n.h / 2 - 12, Math.max(2, 68 * f), 5, 2); c.fillStyle = col.res; c.fill();
            D.text(c, `${cache.map.size}/${cfg.cap}`, n.x + 52, n.y, { size: 10.5, align: 'left', color: col.muted, mono: true, weight: 700 });
          }
          D.text(c, 'max ≈ 50 queries/s', ns.nodes.db.x, ns.nodes.db.y + 66, { size: 10.5, color: col.muted, mono: true });
          drawPopularity(c);
          const S = rec.series;
          D.chart(c, 30, 438, 460, 132, [{ name: 'hit ratio %', data: S.hit || [], color: col.res }], { title: 'CACHE HIT RATIO', yMax: 100, points: 100, fmt: (v) => Math.round(v) + '%' });
          D.chart(c, 510, 438, 460, 132, [{ name: 'db queries/s', data: S.dbq || [], color: col.hs }], { title: 'DATABASE LOAD', points: 100, limit: 50, limitLabel: 'db max 50/s' });
          ns.drawFx(c);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
