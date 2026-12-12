/* Lesson: How a Request Travels — a hop-by-hop latency trace */
(function () {
  'use strict';
  const D = Lab.draw;

  const BASE = { rtt: 30, dnsMs: 20, dnsCached: false, tls: true, reuse: false, appMs: 5, dbMs: 20, sizeKB: 60, mbps: 24, assets: 0, conns: 6, phases: 6 };

  const steps = [
    { title: 'Users say the shop feels slow', short: 'Hit Enter', tag: 'problem',
      body: '<p>Before you can make something faster you need to know <b>where the time goes</b>. So let’s follow one page load from your laptop to the shop’s servers and back.</p><p>Watch the full trip once. The bar at the bottom is a <b>waterfall</b>: it splits the total time into phases as they happen.</p>',
      key: 'Every web request is a conversation between machines. Each hop costs time, and the costs add up.', cfg: {} },
    { title: 'Find the address (DNS)', short: 'DNS', tag: 'concept',
      body: '<p>Computers route by IP address, not by name. Your browser asks a <b>DNS resolver</b> “what is the address of <code>shop.example</code>?” and waits for the answer.</p><p>That’s one round trip to the resolver — about <b>20 ms</b> here.</p>',
      key: 'DNS answers are cached (often for minutes), so only the first visit pays this cost.', cfg: { phases: 1 } },
    { title: 'Open a connection', short: 'Connect', tag: 'concept',
      body: '<p>Before any data flows, the browser and server shake hands. TCP needs one round trip (<code>SYN</code> → <code>SYN-ACK</code>), and TLS encryption needs another to agree on keys.</p><p>With a 30 ms round-trip time that’s <b>60 ms</b> before the first byte of the request is even sent.</p>',
      key: 'Connection setup costs whole round trips. Distance between you and the server multiplies it.', cfg: { phases: 2 } },
    { title: 'Send the request', short: 'Request', tag: 'concept',
      body: '<p>Now the browser sends <code>GET /products</code>. It takes half a round trip to reach the server, which then runs its application code.</p>',
      key: 'Half a round trip there, half back. The network sets a floor that no server optimisation can beat.', cfg: { phases: 3, noDb: true } },
    { title: 'The server asks the database', short: 'Database', tag: 'concept',
      body: '<p>The server doesn’t have the product list in memory, so it queries the <b>database</b>. The database is usually in the same data centre, so the hop is ~1 ms — the query itself is what costs time.</p>',
      key: 'Inside a data centre, network hops are cheap. The work done at each hop dominates.', cfg: { phases: 4 } },
    { title: 'The response comes home', short: 'Response', tag: 'concept',
      body: '<p>The server sends <code>200 OK</code> back. The first byte arrives after half a round trip, then the rest of the page <b>downloads</b> at the speed of your connection.</p><p>Add it all up and the page takes roughly a sixth of a second.</p>',
      key: 'Total latency = DNS + connect + request + server work + download.', cfg: { phases: 5 } },
    { title: 'One page, forty more requests', short: '+40 requests', tag: 'concept',
      body: '<p>The HTML references images, scripts and stylesheets — here <b>40 more files</b>. The browser reuses the open connection but only fetches about <b>6 at a time</b>, so they go in waves.</p><p>Each wave costs at least one round trip.</p>',
      tryIt: 'count the waves of blue packets — 40 files ÷ 6 connections ≈ 7 waves.',
      key: 'Many small requests are dominated by round trips, not bandwidth. Fewer, bundled requests load faster.', cfg: { phases: 6, assets: 40 } },
    { title: 'Case: one slow query', short: 'Slow query', tag: 'case',
      body: '<p>A new “recommended for you” box ships. Its query sorts every product by score on each page view, and the database now takes <b>400 ms</b> to answer.</p><p>Same network, same handshakes — but compare this run with the baseline row in the waterfall.</p>',
      key: 'Measure before optimising: here the network is fine and one database query is the whole problem.', cfg: { phases: 5, dbMs: 400, compare: true } },
    { title: 'Case: a user in Sydney', short: 'Far away', tag: 'case',
      body: '<p>The servers are in Virginia. A shopper in Sydney is ~16,000 km away, so every round trip takes about <b>250 ms</b> instead of 30.</p><p>DNS, TCP, TLS, request and every asset wave pay that cost again and again.</p>',
      key: 'Distance multiplies every round trip. That is why CDNs and edge servers put content closer to users.', cfg: { phases: 6, rtt: 250, dnsMs: 120, assets: 40, compare: true, far: true } },
    { title: 'Where the time went', short: 'Playground', tag: 'try',
      body: '<p>Now it’s your turn. Use the controls to change the network and the server and watch the waterfall respond.</p><ul><li>Turn on <b>connection reuse</b> to skip the handshakes.</li><li>Cache DNS.</li><li>Raise the asset count and lower the parallel connections.</li></ul>',
      tryIt: 'set the round-trip time to 250 ms, then turn on connection reuse and DNS caching. How much does it save?',
      key: 'Latency work starts with a breakdown. Fix the biggest bar first.', cfg: { phases: 6, assets: 20, compare: true, playground: true } },
  ];

  const PHASES = [
    { id: 'dns', label: 'DNS lookup', colorKey: 'violet' },
    { id: 'connect', label: 'Connect', colorKey: 'hs' },
    { id: 'request', label: 'Request + server', colorKey: 'req' },
    { id: 'download', label: 'Download', colorKey: 'res' },
    { id: 'assets', label: '+ assets', colorKey: 'pink' },
  ];

  /** Build the sequence of segments for one page load. */
  function buildTrace(cfg) {
    const half = cfg.rtt / 2;
    const seq = [];
    const P = cfg.phases;
    if (P >= 1) {
      if (cfg.dnsCached) seq.push({ type: 'work', node: 'you', ms: 0.5, phase: 'dns', label: 'DNS cached' });
      else {
        seq.push({ type: 'hop', from: 'you', to: 'dns', ms: cfg.dnsMs / 2, kind: 'req', phase: 'dns', label: 'shop.example?' });
        seq.push({ type: 'hop', from: 'dns', to: 'you', ms: cfg.dnsMs / 2, kind: 'res', phase: 'dns', label: '93.184.216.34' });
      }
    }
    if (P >= 2 && !cfg.reuse) {
      seq.push({ type: 'hop', from: 'you', to: 'server', ms: half, kind: 'hs', phase: 'connect', label: 'SYN' });
      seq.push({ type: 'hop', from: 'server', to: 'you', ms: half, kind: 'hs', phase: 'connect', label: 'SYN-ACK' });
      if (cfg.tls) {
        seq.push({ type: 'hop', from: 'you', to: 'server', ms: half, kind: 'hs', phase: 'connect', label: 'TLS hello' });
        seq.push({ type: 'hop', from: 'server', to: 'you', ms: half, kind: 'hs', phase: 'connect', label: 'TLS keys' });
      }
    }
    if (P >= 3) {
      seq.push({ type: 'hop', from: 'you', to: 'server', ms: half, kind: 'req', phase: 'request', label: 'GET /products' });
      seq.push({ type: 'work', node: 'server', ms: cfg.appMs, phase: 'request', label: 'app code' });
      if (P >= 4 && !cfg.noDb) {
        seq.push({ type: 'hop', from: 'server', to: 'db', ms: 1, kind: 'req', phase: 'request', label: 'SELECT …' });
        seq.push({ type: 'work', node: 'db', ms: cfg.dbMs, phase: 'request', label: cfg.dbMs > 100 ? 'ORDER BY score' : 'query' });
        seq.push({ type: 'hop', from: 'db', to: 'server', ms: 1, kind: 'res', phase: 'request', label: 'rows' });
      }
    }
    if (P >= 5) {
      seq.push({ type: 'hop', from: 'server', to: 'you', ms: half, kind: 'res', phase: 'request', label: '200 OK' });
      const dl = (cfg.sizeKB * 8) / cfg.mbps; // KB * 8 = kbit, / Mbps = ms
      seq.push({ type: 'work', node: 'you', ms: dl, phase: 'download', label: `${cfg.sizeKB} KB` });
    }
    if (P >= 6 && cfg.assets > 0) {
      const lanes = [];
      const k = Math.max(1, cfg.conns);
      for (let c = 0; c < k; c++) lanes.push([]);
      for (let a = 0; a < cfg.assets; a++) {
        const lane = lanes[a % k];
        lane.push({ type: 'hop', from: 'you', to: 'server', ms: half, kind: 'req', phase: 'assets', lane: (a % k) * 2 - k });
        lane.push({ type: 'hop', from: 'server', to: 'you', ms: half + 3, kind: 'res', phase: 'assets', lane: (a % k) * 2 - k });
      }
      seq.push({ type: 'parallel', lanes, phase: 'assets' });
    }
    return seq;
  }

  /** Analytic duration of a trace (used for compare rows and pacing). */
  function traceDurations(seq) {
    const d = {};
    let total = 0;
    for (const s of seq) {
      let ms = 0;
      if (s.type === 'parallel') ms = Math.max(...s.lanes.map((l) => l.reduce((a, x) => a + x.ms, 0)));
      else ms = s.ms;
      d[s.phase] = (d[s.phase] || 0) + ms;
      total += ms;
    }
    d.total = total;
    return d;
  }

  Lab.register({
    id: 'request-lifecycle', track: 'systems', section: 'Foundations', level: 'Beginner', minutes: 10,
    title: 'How a Request Travels',
    summary: 'Follow one page load hop by hop — DNS, handshakes, server, database — and find out where the time really goes.',
    keywords: ['latency', 'dns', 'tcp', 'tls', 'rtt', 'round trip', 'http', 'waterfall', 'network'],
    learn: [
      { text: 'What DNS does and why it is cached', step: 1 },
      { text: 'Why opening a connection costs round trips', step: 2 },
      { text: 'The path: browser → server → database → back', step: 5 },
      { text: 'Why many small requests are slow', step: 6 },
      { text: 'How to read a latency waterfall', step: 9 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      const ns = new Lab.NetSim({ speed: 0.1 });
      const N = {
        you: ns.node({ id: 'you', x: 140, y: 300, label: 'you', icon: 'laptop', w: 96, h: 76 }),
        dns: ns.node({ id: 'dns', x: 360, y: 110, label: 'DNS resolver', icon: 'dns', w: 84, h: 70, sub: 'cached 5 min' }),
        server: ns.node({ id: 'server', x: 610, y: 300, label: 'web server', icon: 'server', w: 90, h: 76 }),
        db: ns.node({ id: 'db', x: 860, y: 300, label: 'database', icon: 'db', w: 84, h: 72 }),
      };
      const Lyou = ns.link('you', 'dns');
      const Lsrv = ns.link('you', 'server', { labelDy: -30 });
      const Ldb = ns.link('server', 'db', { label: '~1 ms', labelDy: -26 });

      let cfg = Object.assign({}, BASE), seq = [], baseline = null, durs = {}, running = false, phaseT = {}, curPhase = null, phaseStart = 0;
      let restartTimer = 0, runStart = 0, done = false, working = {};

      ctx.metrics.define([
        { id: 'dns', label: 'DNS lookup' }, { id: 'connect', label: 'Connect' }, { id: 'request', label: 'Request + server' },
        { id: 'download', label: 'Download' }, { id: 'assets', label: '+ Assets' }, { id: 'total', label: 'Total' },
      ]);
      ctx.legend([{ label: 'request', color: 'var(--req)' }, { label: 'response', color: 'var(--res)' }, { label: 'handshake', color: 'var(--hs)' }]);

      function start() {
        ns.reset(); working = {};
        seq = buildTrace(cfg);
        durs = traceDurations(seq);
        // pace the animation so each run takes a few seconds of real time
        const realMs = Lab.clamp(durs.total * Lab.clamp(4800 / Math.max(durs.total, 1), 2, 16), 1200, 9000);
        ns.speed = durs.total / realMs;
        phaseT = {}; curPhase = null; done = false; running = true; restartTimer = 0;
        runStart = ns.now;
        runSeq(seq, 0, () => { endPhase(); running = false; done = true; restartTimer = 2.2; });
      }
      function enterPhase(p) {
        if (p === curPhase) return;
        endPhase();
        curPhase = p; phaseStart = ns.now;
      }
      function endPhase() { if (curPhase) { phaseT[curPhase] = (phaseT[curPhase] || 0) + (ns.now - phaseStart); curPhase = null; } }
      function runSeq(list, i, fin) {
        if (i >= list.length) { fin && fin(); return; }
        const s = list[i];
        const next = () => runSeq(list, i + 1, fin);
        if (s.phase && list === seq) enterPhase(s.phase);
        if (s.type === 'hop') ns.send(s.from, s.to, s.ms, s.kind, next, { label: s.label, lane: s.lane, size: s.phase === 'assets' ? 4 : 5.5 });
        else if (s.type === 'work') {
          working[s.node] = { label: s.label, t0: ns.now, dur: s.ms };
          ns.sim.after(s.ms, () => { delete working[s.node]; next(); });
        } else if (s.type === 'parallel') {
          let left = s.lanes.filter((l) => l.length).length;
          if (!left) return next();
          for (const lane of s.lanes) if (lane.length) runSeq(lane, 0, () => { if (--left === 0) next(); });
        }
      }

      function applyStep(i, step) {
        cfg = Object.assign({}, BASE, step.cfg);
        if (step.cfg.playground) cfg = Object.assign(cfg, userCfg || {});
        baseline = step.cfg.compare ? traceDurations(buildTrace(Object.assign({}, BASE, { phases: cfg.phases, assets: step.cfg.far ? 40 : cfg.assets }))) : null;
        N.you.label = step.cfg.far ? 'you (Sydney)' : 'you';
        N.server.label = step.cfg.far ? 'web server (Virginia)' : 'web server';
        Lsrv.label = `${Lab.fmtMs(cfg.rtt / 2)} one way`;
        N.dns.sub = cfg.dnsCached ? 'cached ✓' : 'cached 5 min';
        start();
        if (step.cfg.playground) buildControls();
      }

      let userCfg = null;
      function buildControls() {
        userCfg = userCfg || {};
        const set = (k) => (v) => { userCfg[k] = v; cfg[k] = v; refreshBaseline(); start(); };
        const refreshBaseline = () => { Lsrv.label = `${Lab.fmtMs(cfg.rtt / 2)} one way`; N.dns.sub = cfg.dnsCached ? 'cached ✓' : 'cached 5 min'; };
        ctx.controls.add(
          Lab.ui.slider({ label: 'Round-trip time', min: 5, max: 300, step: 5, value: cfg.rtt, fmt: (v) => v + ' ms', onInput: set('rtt') }),
          Lab.ui.slider({ label: 'Database query', min: 1, max: 800, step: 1, value: cfg.dbMs, fmt: (v) => v + ' ms', onInput: set('dbMs') }),
          Lab.ui.slider({ label: 'Page size', min: 10, max: 2000, step: 10, value: cfg.sizeKB, fmt: (v) => v + ' KB', onInput: set('sizeKB') }),
          Lab.ui.slider({ label: 'Bandwidth', min: 1, max: 200, step: 1, value: cfg.mbps, fmt: (v) => v + ' Mbps', onInput: set('mbps') }),
          Lab.ui.slider({ label: 'Extra assets', min: 0, max: 80, step: 1, value: cfg.assets, onInput: set('assets') }),
          Lab.ui.slider({ label: 'Parallel connections', min: 1, max: 16, step: 1, value: cfg.conns, onInput: set('conns') }),
          Lab.ui.toggle({ label: 'DNS answer cached', checked: cfg.dnsCached, onChange: set('dnsCached') }),
          Lab.ui.toggle({ label: 'Reuse connection (keep-alive)', checked: cfg.reuse, onChange: set('reuse') }),
          Lab.ui.toggle({ label: 'TLS (HTTPS)', checked: cfg.tls, onChange: set('tls') }),
          Lab.ui.button({ label: 'Reset to defaults', onClick: () => { userCfg = {}; ctx.controls.clear(); applyStep(9, steps[9]); } }),
        );
      }

      function phaseColor(id) { const col = Lab.colors(); return col[PHASES.find((p) => p.id === id).colorKey]; }

      function updateMetrics() {
        let total = 0;
        for (const p of PHASES) {
          let v = phaseT[p.id] || 0;
          if (p.id === curPhase) v += ns.now - phaseStart;
          const used = p.id in durs;
          total += v;
          const isBig = durs.total && used && durs[p.id] / durs.total > 0.45 && done;
          ctx.metrics.set(p.id, used ? Lab.fmtMs(v) : '—', isBig ? 'bad' : '');
        }
        ctx.metrics.set('total', durs.total ? Lab.fmtMs(total) : '—', done ? 'hl' : '');
      }

      function drawWaterfall(c) {
        const col = Lab.colors();
        const x0 = 60, w = 880;
        const rows = [{ name: baseline ? 'this run' : 'page load', d: durs, live: true }];
        if (baseline) rows.push({ name: 'baseline', d: baseline });
        const maxT = Math.max(...rows.map((r) => r.d.total || 0), 1);
        const top = baseline ? 448 : 470;
        rows.forEach((r, ri) => {
          const y = top + ri * 40;
          D.text(c, r.name, x0, y - 13, { size: 11, align: 'left', color: col.muted, weight: 700 });
          D.rr(c, x0, y - 4, w, 22, 6); c.fillStyle = col.surface3; c.fill();
          let x = x0;
          for (const p of PHASES) {
            let v = r.live ? (phaseT[p.id] || 0) + (p.id === curPhase ? ns.now - phaseStart : 0) : r.d[p.id] || 0;
            if (!v) continue;
            const pw = (v / maxT) * w;
            c.save(); D.rr(c, x0, y - 4, w, 22, 6); c.clip();
            c.fillStyle = phaseColor(p.id); c.globalAlpha = r.live ? 0.9 : 0.45; c.fillRect(x, y - 4, pw, 22); c.restore();
            if (pw > 52) D.text(c, Lab.fmtMs(v), x + pw / 2, y + 7, { size: 10.5, weight: 700, color: '#fff', mono: true });
            x += pw;
          }
          const tot = r.live ? Object.keys(phaseT).reduce((a, k) => a + phaseT[k], 0) + (curPhase ? ns.now - phaseStart : 0) : r.d.total;
          D.text(c, Lab.fmtMs(tot), x0 + w, y - 13, { size: 11.5, align: 'right', color: col.ink, weight: 800, mono: true });
        });
      }

      function drawWork(c) {
        const col = Lab.colors();
        for (const id in working) {
          const wk = working[id], n = N[id];
          const t = Lab.clamp((ns.now - wk.t0) / wk.dur, 0, 1);
          c.beginPath(); c.arc(n.x, n.y, (n.w || 84) / 2 + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
          c.strokeStyle = id === 'db' && wk.dur > 100 ? col.err : col.accent; c.lineWidth = 3.5; c.stroke();
          const remain = Math.max(0, wk.dur * (1 - t));
          D.pill(c, `${wk.label} · ${Lab.fmtMs(remain)}`, n.x, n.y - (n.h || 70) / 2 - 26, { size: 11, bg: col.surface, color: id === 'db' && wk.dur > 100 ? col.err : col.ink });
        }
      }

      return {
        setStep: applyStep,
        replay: start,
        frame(dt, paused) {
          if (!paused) {
            ns.tick(dt);
            if (done && restartTimer > 0) { restartTimer -= dt; if (restartTimer <= 0) start(); }
          }
          updateMetrics();
          const col = Lab.colors();
          const c = cv.begin();
          const showDns = cfg.phases >= 1 && !cfg.dnsCached, showDb = cfg.phases >= 4 && !cfg.noDb;
          Lyou.hidden = !showDns; Ldb.hidden = !showDb;
          ns.drawLinks(c);
          ns.drawPackets(c);
          for (const id in N) {
            const n = N[id];
            const used = id === 'you' || (id === 'dns' && showDns) || (id === 'db' && showDb) || (id === 'server' && cfg.phases >= 2);
            c.globalAlpha = used || cfg.phases === 6 && id === 'server' ? 1 : 0.28;
            D.node(c, n, { active: n.flash > 0.2 || !!working[id], danger: id === 'db' && cfg.dbMs > 100 });
            c.globalAlpha = 1;
          }
          drawWork(c);
          D.pill(c, '🔒 https://shop.example', N.you.x, N.you.y - 70, { size: 11.5, bg: col.surface, color: col.ink2 });
          D.text(c, `t = ${Lab.fmtMs(ns.now - runStart)}`, 940, 30, { size: 12, align: 'right', color: col.muted, mono: true, weight: 700 });
          if (cfg.phases >= 6 && cfg.assets) D.text(c, `${cfg.assets} assets · ${cfg.conns} at a time`, 940, 50, { size: 11, align: 'right', color: col.pink, weight: 700 });
          drawWaterfall(c);
          ns.drawFx(c);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
