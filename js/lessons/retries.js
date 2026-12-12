/* Lesson: Timeouts, retries and circuit breakers — stopping cascading failures */
(function () {
  'use strict';
  const D = Lab.draw;
  const THREADS = 16;

  const BASE = { rps: 30, incident: 'none', timeout: 0, retries: 0, backoff: 'none', breaker: false, errRate: 0.25 };
  const INCIDENT_PERIOD = 14000, INCIDENT_LEN = 5000, INCIDENT_START = 2000;

  const steps = [
    { title: 'A healthy dependency', short: 'Healthy', tag: 'concept',
      body: '<p>The checkout API calls a <b>payments service</b> for every request. Payments has 4 workers at ~50 ms each: room for ~80 calls/s. We send 30.</p><p>The API has a pool of <b>16 threads</b>; each in-flight call to payments holds one.</p>',
      key: 'Every remote call borrows resources (threads, connections, memory) until it returns.', cfg: {} },
    { title: 'The dependency gets slow', short: 'Slow', tag: 'problem',
      body: '<p>Payments’ database degrades and each call now takes <b>~600 ms</b>. Payments can only finish ~7 calls/s, so calls pile up in its queue.</p><p>The API waits patiently — <b>no timeout</b> — so every thread ends up stuck waiting. Now the API can’t serve <b>anything</b>, even requests that don’t need payments. One slow service took down another: a <b>cascading failure</b>.</p>',
      key: 'Without timeouts, a slow dependency is worse than a dead one: it ties up your resources.', cfg: { incident: 'slow' } },
    { title: 'Add a timeout', short: 'Timeout', tag: 'concept',
      body: '<p>The API now gives up after <b>400 ms</b>. Threads are released quickly and users get a fast error instead of an endless spinner.</p><p>But look at payments: it’s still drowning. Abandoned requests sit in its queue and it does the work anyway — for callers who already left.</p>',
      tryIt: 'move the timeout slider and watch thread usage and p95.',
      key: 'Timeouts protect the caller. They don’t reduce load on the struggling service.', cfg: { incident: 'slow', timeout: 400 }, controls: ['timeout'] },
    { title: 'Retries fix blips', short: 'Retries', tag: 'concept',
      body: '<p>A different problem: payments is fast but <b>25% of calls fail</b> randomly (a flaky network, a pod restarting). Failures like these are <b>transient</b> — trying again usually works.</p><p>With <b>2 retries</b>, success rises from ~75% to ~98%. Each retry is extra load, though: note the <b>amplification</b> metric.</p>',
      tryIt: 'set retries to 0, 1, 2, 3 and compare success rate and amplification.',
      key: 'Retries hide transient failures — at the cost of extra load on the dependency.', cfg: { incident: 'errors', retries: 2, timeout: 400 }, controls: ['retries'] },
    { title: 'Case: the retry storm', short: 'Retry storm', tag: 'case',
      body: '<p>Now payments has a <b>5-second slowdown every 14 s</b>. During the slowdown every call times out — and the API immediately retries each one <b>3 times</b>.</p><p>Payments, already struggling, suddenly gets <b>4× the traffic</b>. Its queue explodes, and even after it recovers it’s still chewing through dead retries. The incident lasts much longer than the cause.</p>',
      key: 'Retries against an overloaded service multiply the overload. This is how small blips become outages.', cfg: { incident: 'cycle', retries: 3, timeout: 400, backoff: 'none' } },
    { title: 'Backoff and jitter', short: 'Backoff', tag: 'concept',
      body: '<p>Wait before retrying, and wait <b>longer each time</b>: 100 ms, 200 ms, 400 ms… (<b>exponential backoff</b>). Add <b>jitter</b> — a random wait — so thousands of clients don’t retry in lockstep.</p><p>The load spike during the slowdown is smaller and spread out, and payments recovers sooner.</p>',
      tryIt: 'switch between no backoff, exponential, and exponential + jitter.',
      key: 'Back off exponentially with jitter. Retries should get rarer as things get worse.', cfg: { incident: 'cycle', retries: 3, timeout: 400, backoff: 'jitter' }, controls: ['backoff'] },
    { title: 'Circuit breaker', short: 'Breaker', tag: 'concept',
      body: '<p>A <b>circuit breaker</b> watches the last 20 calls. If at least half fail, it <b>opens</b>: for 2 s every call fails instantly without touching payments. Then it goes <b>half-open</b> and lets one probe through. If the probe works, it <b>closes</b> again.</p><p>During the slowdown payments gets almost no traffic, so it recovers immediately. Users get fast errors (or a fallback) instead of slow ones.</p>',
      key: 'Stop calling a service that is clearly failing. Fail fast, give it room to recover, probe carefully.', cfg: { incident: 'cycle', retries: 2, timeout: 400, backoff: 'jitter', breaker: true }, controls: ['breaker'] },
    { title: 'Resilience playground', short: 'Playground', tag: 'try',
      body: '<p>Combine timeouts, retries, backoff and the breaker against different incidents. What setup gives the best success rate without hammering payments?</p>',
      key: 'Timeouts bound waiting, retries absorb blips, backoff spreads load, breakers stop the bleeding.', cfg: { incident: 'cycle', retries: 2, timeout: 400, backoff: 'jitter', breaker: true }, controls: ['incident', 'rps', 'timeout', 'retries', 'backoff', 'breaker'] },
  ];

  Lab.register({
    id: 'timeouts-retries', track: 'systems', section: 'Reliability', level: 'Advanced', minutes: 13,
    title: 'Timeouts, Retries & Circuit Breakers',
    summary: 'Watch one slow service take down another, then contain it with timeouts, retries with backoff and jitter, and a circuit breaker.',
    keywords: ['timeout', 'retry', 'retries', 'backoff', 'exponential backoff', 'jitter', 'circuit breaker', 'cascading failure', 'retry storm', 'resilience', 'thread pool', 'bulkhead'],
    learn: [
      { text: 'How slow dependencies cause cascading failures', step: 1 },
      { text: 'What timeouts do — and don’t — fix', step: 2 },
      { text: 'When retries help and when they hurt', step: 4 },
      { text: 'Exponential backoff with jitter', step: 5 },
      { text: 'Circuit breaker states', step: 6 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      let ns, cfg, B, rec, threads, waiting, attempts, breaker, userCfg = null;

      ctx.metrics.define([
        { id: 'succ', label: 'User success' }, { id: 'p95', label: 'User p95' }, { id: 'threads', label: 'API threads busy' },
        { id: 'load', label: 'Calls to payments' }, { id: 'amp', label: 'Amplification' }, { id: 'brk', label: 'Breaker' },
      ]);
      ctx.legend([{ label: 'request', color: 'var(--req)' }, { label: 'success', color: 'var(--res)' }, { label: 'error / timeout', color: 'var(--err)' }, { label: 'retry', color: 'var(--hs)' }, { label: 'short-circuited', color: 'var(--violet)' }]);
      ctx.badge('slow motion');

      const degraded = () => cfg.incident === 'slow' || (cfg.incident === 'cycle' && ns.now % INCIDENT_PERIOD >= INCIDENT_START && ns.now % INCIDENT_PERIOD < INCIDENT_START + INCIDENT_LEN);
      function build() {
        ns = new Lab.NetSim({ speed: 0.5, seed: 13, maxPackets: 320 });
        rec = new Lab.Recorder({ window: 4000, sampleEvery: 250, maxPoints: 110 });
        B = new Lab.Station(ns.sim, { workers: 4, queueCap: 150, timeout: Infinity, service: () => (degraded() ? 600 : 50) * (0.6 + 0.8 * ns.rng.next()) });
        threads = 0; waiting = []; attempts = [];
        breaker = { state: 'closed', window: [], openedAt: 0, probe: false };
        ns.node({ id: 'users', x: 75, y: 215, label: 'users', icon: 'users', w: 78, h: 64 });
        ns.node({ id: 'api', x: 290, y: 215, label: 'checkout API', icon: 'server', w: 92, h: 76 });
        ns.node({ id: 'brk', x: 445, y: 215, w: 1, h: 1 });
        ns.node({ id: 'pay', x: 610, y: 215, label: 'payments', icon: 'shield', w: 92, h: 76 });
        ns.link('users', 'api'); ns.link('api', 'pay');
        B.node = ns.nodes.pay;
        schedule();
      }
      function schedule() {
        const ep = ns.sim.epoch;
        ns.sim.after(ns.rng.exp(1000 / cfg.rps), () => { if (ep !== ns.sim.epoch) return; userRequest(); schedule(); });
      }
      function userRequest() {
        const t0 = ns.now;
        ns.send('users', 'api', 60, 'req', () => {
          const run = () => {
            threads++;
            callPayments(0, (ok, why) => {
              threads--;
              if (waiting.length) { const w = waiting.shift(); if (ns.now - w.t < 3000) w.run(); else w.fail(); }
              ns.send('api', 'users', 60, ok ? 'res' : 'err', () => rec.record(ns.now, ns.now - t0, ok, ok ? null : why));
            });
          };
          if (threads < THREADS) run();
          else if (waiting.length < 200) waiting.push({ t: ns.now, run, fail: () => ns.send('api', 'users', 60, 'err', () => rec.record(ns.now, ns.now - t0, false, 'busy')) });
          else ns.send('api', 'users', 60, 'err', () => rec.record(ns.now, ns.now - t0, false, 'busy'));
        });
      }
      function breakerAllows() {
        if (!cfg.breaker) return true;
        if (breaker.state === 'open') {
          if (ns.now - breaker.openedAt >= 2000) { breaker.state = 'half'; breaker.probe = false; }
          else return false;
        }
        if (breaker.state === 'half') { if (breaker.probe) return false; breaker.probe = true; return true; }
        return true;
      }
      function breakerRecord(ok) {
        if (!cfg.breaker) return;
        if (breaker.state === 'half') {
          breaker.probe = false;
          if (ok) { breaker.state = 'closed'; breaker.window = []; ns.pop('api', 'breaker closed', Lab.colors().res, 1200); }
          else { breaker.state = 'open'; breaker.openedAt = ns.now; }
          return;
        }
        breaker.window.push(ok); if (breaker.window.length > 20) breaker.window.shift();
        const fails = breaker.window.filter((x) => !x).length;
        if (breaker.state === 'closed' && breaker.window.length >= 10 && fails / breaker.window.length >= 0.5) {
          breaker.state = 'open'; breaker.openedAt = ns.now; ns.pop('api', 'BREAKER OPEN', Lab.colors().violet, 1400);
        }
      }
      function backoffMs(k) {
        if (cfg.backoff === 'none') return 0;
        const base = 100 * Math.pow(2, k);
        return cfg.backoff === 'jitter' ? ns.rng.next() * base * 2 : base;
      }
      function callPayments(k, done) {
        if (!breakerAllows()) { ns.pop('api', 'fast fail', Lab.colors().violet, 500); return done(false, 'open'); }
        attempts.push(ns.now);
        let settled = false, timer = null;
        const settle = (ok, why) => {
          if (settled) return; settled = true;
          if (timer) ns.sim.cancel(timer);
          breakerRecord(ok);
          if (ok) return done(true);
          if (k < cfg.retries && (!cfg.breaker || breaker.state !== 'open')) {
            const wait = backoffMs(k);
            ns.sim.after(wait, () => callPayments(k + 1, done));
          } else done(false, why);
        };
        if (cfg.timeout > 0) timer = ns.sim.after(cfg.timeout, () => { if (!settled) ns.pop('api', 'timeout', Lab.colors().err, 500); settle(false, 'timeout'); });
        ns.send('api', 'pay', 35, k ? 'hs' : 'req', () => {
          if (cfg.incident === 'errors' && ns.rng.chance(cfg.errRate)) {
            return ns.sim.after(8, () => ns.send('pay', 'api', 35, 'err', () => settle(false, 'error')));
          }
          B.submit({}, (ok) => ns.send('pay', 'api', 35, ok ? 'res' : 'err', () => settle(ok, ok ? null : 'error')));
        }, { color: k ? Lab.colors().hs : null, size: 4.5 });
      }

      function setStep(i, step) {
        cfg = Object.assign({}, BASE, step.cfg);
        const pg = i === steps.length - 1;
        if (pg && userCfg) Object.assign(cfg, userCfg);
        build();
        const ui = Lab.ui;
        const save = (k, v) => { cfg[k] = v; if (pg) { userCfg = userCfg || {}; userCfg[k] = v; } };
        for (const c of step.controls || []) {
          if (c === 'incident') ctx.controls.add(ui.seg({ label: 'Incident', value: cfg.incident, options: [{ value: 'none', label: 'None' }, { value: 'errors', label: 'Flaky' }, { value: 'slow', label: 'Slow' }, { value: 'cycle', label: 'Slowdowns' }], onChange: (v) => save('incident', v) }));
          if (c === 'rps') ctx.controls.add(ui.slider({ label: 'User requests', min: 5, max: 70, value: cfg.rps, fmt: (v) => v + ' /s', onInput: (v) => save('rps', v) }));
          if (c === 'timeout') ctx.controls.add(ui.slider({ label: 'Timeout', min: 0, max: 2000, step: 50, value: cfg.timeout, fmt: (v) => (v ? v + ' ms' : 'none'), onInput: (v) => save('timeout', v) }));
          if (c === 'retries') ctx.controls.add(ui.slider({ label: 'Retries', min: 0, max: 5, value: cfg.retries, onInput: (v) => save('retries', v) }));
          if (c === 'backoff') ctx.controls.add(ui.seg({ label: 'Backoff', value: cfg.backoff, options: [{ value: 'none', label: 'Immediate' }, { value: 'expo', label: 'Exponential' }, { value: 'jitter', label: 'Expo + jitter' }], onChange: (v) => save('backoff', v) }));
          if (c === 'breaker') ctx.controls.add(ui.toggle({ label: 'Circuit breaker', checked: cfg.breaker, onChange: (v) => { save('breaker', v); breaker.state = 'closed'; breaker.window = []; } }));
        }
      }

      function drawThreads(c) {
        const col = Lab.colors();
        const n = ns.nodes.api;
        const x0 = n.x - 46, y0 = n.y + 78;
        D.text(c, 'thread pool', n.x, y0 - 8, { size: 10, color: col.muted, weight: 700 });
        for (let i = 0; i < THREADS; i++) {
          const r = Math.floor(i / 8), q = i % 8;
          D.rr(c, x0 + q * 11.5, y0 + r * 11, 9, 8, 2);
          c.fillStyle = i < threads ? (threads >= THREADS ? col.err : col.accent) : col.surface3; c.fill();
        }
        if (waiting.length) D.text(c, `${waiting.length} waiting for a thread`, n.x, y0 + 36, { size: 10.5, color: col.err, weight: 700, mono: true });
      }
      function drawBreaker(c) {
        const col = Lab.colors();
        const x = 445, y = 215;
        const open = cfg.breaker && breaker.state !== 'closed';
        D.rr(c, x - 30, y - 22, 60, 44, 10); c.fillStyle = col.surface; c.fill();
        c.strokeStyle = !cfg.breaker ? col.line : breaker.state === 'open' ? col.violet : breaker.state === 'half' ? col.warn : col.res; c.lineWidth = 2; c.setLineDash(cfg.breaker ? [] : [4, 4]); c.stroke(); c.setLineDash([]);
        // switch glyph
        D.circle(c, x - 14, y + 4, 3, col.ink2); D.circle(c, x + 14, y + 4, 3, col.ink2);
        const ang = !cfg.breaker ? 0 : breaker.state === 'open' ? -0.7 : breaker.state === 'half' ? -0.3 : 0;
        D.line(c, x - 14, y + 4, x - 14 + Math.cos(ang) * 28, y + 4 + Math.sin(ang) * 28, cfg.breaker ? col.ink : col.muted, 2.5);
        D.text(c, cfg.breaker ? 'breaker' : 'no breaker', x, y + 36, { size: 10.5, color: col.muted, weight: 700 });
      }
      function drawStatePanel(c) {
        const col = Lab.colors();
        const x = 760, y = 30, w = 215, h = 385;
        D.rr(c, x, y, w, h, 12); c.fillStyle = col.surface; c.fill(); c.strokeStyle = col.line; c.lineWidth = 1; c.stroke();
        D.text(c, 'CIRCUIT BREAKER', x + 14, y + 18, { size: 10.5, align: 'left', color: col.muted, weight: 700 });
        const S = [
          { id: 'closed', label: 'Closed', sub: 'calls flow', y: y + 75, color: col.res },
          { id: 'open', label: 'Open', sub: 'fail fast for 2 s', y: y + 175, color: col.violet },
          { id: 'half', label: 'Half-open', sub: 'one probe call', y: y + 275, color: col.warn },
        ];
        for (const s of S) {
          const on = cfg.breaker && breaker.state === s.id;
          D.rr(c, x + 20, s.y - 26, w - 40, 52, 12);
          c.fillStyle = on ? Lab.alpha(s.color, 0.18) : col.surface2; c.fill();
          c.strokeStyle = on ? s.color : col.line; c.lineWidth = on ? 2.5 : 1; c.stroke();
          D.text(c, s.label, x + w / 2, s.y - 7, { size: 14, weight: 800, color: on ? s.color : col.ink2 });
          D.text(c, s.sub, x + w / 2, s.y + 12, { size: 10.5, color: col.muted });
        }
        D.text(c, '≥50% of last 20 fail ↓', x + w / 2, y + 125, { size: 10, color: col.muted, mono: true });
        D.text(c, 'after 2 s ↓', x + w / 2, y + 225, { size: 10, color: col.muted, mono: true });
        D.text(c, 'probe ok → closed · fails → open', x + w / 2, y + 322, { size: 10, color: col.muted, mono: true });
        if (!cfg.breaker) D.pill(c, 'disabled', x + w / 2, y + h - 26, { size: 11, bg: col.surface3, color: col.muted });
        else {
          const f = breaker.window.filter((v) => !v).length;
          D.text(c, `recent failures: ${f}/${breaker.window.length}`, x + w / 2, y + h - 26, { size: 11, color: col.ink2, mono: true, weight: 700 });
        }
      }

      return {
        setStep,
        replay: () => build(),
        frame(dt, paused) {
          if (!ns) return;
          if (!paused) { ns.tick(dt); B.sampleUtil(dt); }
          const now = ns.now;
          while (attempts.length && attempts[0] < now - 4000) attempts.shift();
          const s = rec.stats(now);
          const span = Math.min(4, Math.max(now / 1000, 0.25));
          const load = attempts.length / span;
          const amp = s.count ? attempts.length / Math.max(1, s.count) : 1;
          const succ = s.count ? 1 - s.errRate : 1;
          const deg = degraded();
          const cap = 4 / ((deg ? 600 : 50) / 1000);
          ctx.metrics.set('succ', Math.round(succ * 100) + '%', succ < 0.9 ? 'bad' : succ < 0.98 ? 'warn' : 'good');
          ctx.metrics.set('p95', Lab.fmtMs(s.p95), s.p95 > 1500 ? 'bad' : s.p95 > 500 ? 'warn' : '');
          ctx.metrics.set('threads', `${threads}/${THREADS}`, threads >= THREADS ? 'bad' : threads > 10 ? 'warn' : '');
          ctx.metrics.set('load', Lab.fmtNum(load) + '/s', load > cap ? 'bad' : '');
          ctx.metrics.set('amp', amp.toFixed(2) + '×', amp > 1.5 ? 'bad' : amp > 1.1 ? 'warn' : '');
          ctx.metrics.set('brk', cfg.breaker ? breaker.state.replace('half', 'half-open') : 'off', breaker.state === 'open' && cfg.breaker ? 'bad' : breaker.state === 'half' ? 'warn' : '');
          rec.sample(now, { load, cap, succ: succ * 100, q: B.queue.length });
          const col = Lab.colors();
          const c = cv.begin();
          ns.drawLinks(c); ns.drawPackets(c);
          D.node(c, ns.nodes.users, {});
          D.node(c, ns.nodes.api, { active: ns.nodes.api.flash > 0.5, danger: threads >= THREADS });
          D.node(c, ns.nodes.pay, { active: ns.nodes.pay.flash > 0.5, danger: deg || cfg.incident === 'errors' });
          D.station(c, ns.nodes.pay, B, { queueDir: 1, maxDots: 36 });
          drawThreads(c); drawBreaker(c);
          if (deg) D.pill(c, 'DEGRADED · 600 ms per call', 610, 120, { size: 11, bg: col.err, color: '#fff', border: false });
          else if (cfg.incident === 'errors') D.pill(c, `FLAKY · ${Math.round(cfg.errRate * 100)}% errors`, 610, 120, { size: 11, bg: col.warn, color: '#fff', border: false });
          else if (cfg.incident === 'cycle') D.pill(c, `healthy · next slowdown in ${Lab.fmtMs((INCIDENT_START - (now % INCIDENT_PERIOD) + INCIDENT_PERIOD) % INCIDENT_PERIOD)}`, 610, 120, { size: 10.5, bg: col.surface, color: col.muted });
          D.text(c, `capacity ≈ ${Math.round(cap)} calls/s`, 610, 330, { size: 10.5, color: col.muted, mono: true });
          drawStatePanel(c);
          const S = rec.series;
          D.chart(c, 30, 438, 460, 132, [{ name: 'calls/s', data: S.load || [], color: col.hs }, { name: 'capacity', data: S.cap || [], color: col.res, dash: [5, 4] }], { title: 'LOAD ON PAYMENTS', points: 110 });
          D.chart(c, 510, 438, 460, 132, [{ name: 'success %', data: S.succ || [], color: col.req }], { title: 'USER SUCCESS RATE', yMax: 100, points: 110, fmt: (v) => Math.round(v) + '%' });
          ns.drawFx(c);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
