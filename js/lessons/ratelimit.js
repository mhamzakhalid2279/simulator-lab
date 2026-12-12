/* Lesson: Rate limiting — fixed window, sliding log, token bucket */
(function () {
  'use strict';
  const D = Lab.draw;
  const WIN = 1000;

  class FixedWindow {
    constructor(o) { this.limit = o.limit; this.win = WIN; this.w = -1; this.count = 0; }
    allow(now) {
      const w = Math.floor(now / this.win);
      if (w !== this.w) { this.w = w; this.count = 0; }
      if (this.count < this.limit) { this.count++; return true; }
      return false;
    }
    level(now) { const w = Math.floor(now / this.win); return w === this.w ? this.count / this.limit : 0; }
    phase(now) { return (now % this.win) / this.win; }
  }
  class SlidingLog {
    constructor(o) { this.limit = o.limit; this.win = WIN; this.log = []; }
    prune(now) { while (this.log.length && this.log[0] <= now - this.win) this.log.shift(); }
    allow(now) { this.prune(now); if (this.log.length < this.limit) { this.log.push(now); return true; } return false; }
    level(now) { this.prune(now); return this.log.length / this.limit; }
  }
  class TokenBucket {
    constructor(o) { this.cap = o.burst; this.rate = o.limit; this.tokens = o.burst; this.last = 0; }
    refill(now) { this.tokens = Math.min(this.cap, this.tokens + ((now - this.last) / 1000) * this.rate); this.last = now; }
    allow(now) { this.refill(now); if (this.tokens >= 1) { this.tokens -= 1; return true; } return false; }
    level(now) { this.refill(now); return this.tokens / this.cap; }
  }
  const MAKERS = { fixed: FixedWindow, sliding: SlidingLog, bucket: TokenBucket };

  const BASE = { algo: 'none', limit: 10, burst: 10, botMode: 'flood', botRps: 120, workers: 4 };

  const steps = [
    { title: 'One client floods the API', short: 'Flood', tag: 'problem',
      body: '<p>Alice and Bob use the app normally — a few requests per page load. Then a <b>scraper bot</b> starts hammering the API at 120 req/s.</p><p>The server can only handle ~80 req/s. Its queue fills and <b>everyone</b> gets slow responses and errors, not just the bot.</p>',
      key: 'Without limits, one greedy client can take the whole system down for everyone.', cfg: {} },
    { title: 'Fixed window counter', short: 'Fixed window', tag: 'concept',
      body: '<p>The gateway now counts each client’s requests per <b>1-second window</b>. After <b>10</b> in a window, further requests are rejected with <code>429 Too Many Requests</code> until the next window starts.</p><p>The bot is capped at 10 req/s and the server breathes again.</p>',
      key: 'Rate limiting is load shedding with fairness: reject the excess early and cheaply, per client.', cfg: { algo: 'fixed' } },
    { title: 'The window-edge loophole', short: 'Edge burst', tag: 'problem',
      body: '<p>A clever bot sends 10 requests at the <b>end</b> of one window and 10 more at the <b>start</b> of the next. Both bursts are allowed — <b>20 requests in ~200 ms</b>, double the intended rate.</p><p>Watch the bot’s “peak in 250 ms” counter on the right.</p>',
      key: 'Fixed windows are cheap but reset abruptly. Bursts can straddle the boundary.', cfg: { algo: 'fixed', botMode: 'edge' } },
    { title: 'Sliding window log', short: 'Sliding log', tag: 'concept',
      body: '<p>Instead of resetting, keep a <b>log of timestamps</b> and count only those within the last 1,000 ms. At any instant, at most 10 requests can have been accepted in the previous second.</p><p>The edge trick no longer works — but the gateway stores up to 10 timestamps per client, which adds up with millions of clients.</p>',
      key: 'Sliding windows are exact but cost memory per client.', cfg: { algo: 'sliding', botMode: 'edge' } },
    { title: 'Token bucket', short: 'Token bucket', tag: 'concept',
      body: '<p>Each client gets a bucket of <b>10 tokens</b> that refills at <b>10 tokens/s</b>. Each request spends a token; an empty bucket means <code>429</code>.</p><p>Bursts are allowed up to the bucket size (Alice’s page loads fire 4 requests at once), but the long-run average can’t exceed the refill rate. Only one number and a timestamp are stored per client.</p>',
      tryIt: 'lower the burst size to 3 and watch Alice and Bob start getting rejected during page loads.',
      key: 'Token buckets separate burst size from sustained rate — the most common choice in real APIs.', cfg: { algo: 'bucket', botMode: 'burst' }, controls: ['burst'] },
    { title: 'Rate limit playground', short: 'Playground', tag: 'try',
      body: '<p>Pick an algorithm, set limits, and choose how the bot behaves. Goal: Alice and Bob should see <b>0% rejections</b> and fast responses while the bot is held to its limit.</p>',
      key: 'Set limits from real usage: generous enough for honest bursts, strict enough to protect capacity.', cfg: { algo: 'bucket', botMode: 'flood' }, controls: ['algo', 'limit', 'burst', 'botMode', 'botRps'] },
  ];

  Lab.register({
    id: 'rate-limiting', track: 'systems', section: 'Reliability', level: 'Intermediate', minutes: 10,
    title: 'Rate Limiting',
    summary: 'Stop one noisy client from taking everyone down. Compare fixed windows, sliding logs and token buckets under attack.',
    keywords: ['rate limit', '429', 'token bucket', 'fixed window', 'sliding window', 'throttle', 'api gateway', 'abuse', 'fairness'],
    learn: [
      { text: 'Why one client can hurt everyone', step: 0 },
      { text: 'How a fixed window counter works', step: 1 },
      { text: 'The window-boundary burst problem', step: 2 },
      { text: 'Sliding logs vs token buckets', step: 4 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      let ns, cfg, server, recGood, clients, userCfg = null;

      ctx.metrics.define([
        { id: 'good', label: 'Alice & Bob p95' }, { id: 'goodRej', label: 'Their rejections' }, { id: 'goodErr', label: 'Their errors' },
        { id: 'bot', label: 'Bot accepted' }, { id: 'botRej', label: 'Bot rejected' }, { id: 'util', label: 'Server busy' },
      ]);
      ctx.legend([{ label: 'request', color: 'var(--req)' }, { label: 'response', color: 'var(--res)' }, { label: '429 rejected', color: 'var(--warn)' }, { label: 'error / timeout', color: 'var(--err)' }]);
      ctx.badge('slow motion');

      function build() {
        ns = new Lab.NetSim({ speed: 0.2, seed: 9, maxPackets: 320 });
        recGood = new Lab.Recorder({ window: 4000, sampleEvery: 250, maxPoints: 100 });
        server = new Lab.Station(ns.sim, { workers: cfg.workers, queueCap: 60, timeout: 1500, service: () => 25 + ns.rng.exp(25) });
        clients = [
          { id: 'alice', label: 'Alice', icon: 'phone', y: 90, good: true },
          { id: 'bob', label: 'Bob', icon: 'laptop', y: 215, good: true },
          { id: 'bot', label: 'scraper bot', icon: 'bot', y: 340, good: false },
        ];
        for (const cl of clients) {
          ns.node({ id: cl.id, x: 80, y: cl.y, label: cl.label, icon: cl.icon, w: 74, h: 62, color: cl.good ? null : Lab.colors().err });
          ns.link(cl.id, 'gw');
          cl.limiter = cfg.algo === 'none' ? null : new MAKERS[cfg.algo](cfg);
          cl.hist = []; // [t, accepted]
        }
        ns.node({ id: 'gw', x: 330, y: 215, label: 'API gateway', icon: 'shield', w: 88, h: 72, sub: algoName(cfg.algo) });
        ns.node({ id: 'server', x: 555, y: 215, label: 'API server', icon: 'server', w: 88, h: 72 });
        ns.link('gw', 'server');
        server.node = ns.nodes.server;
        for (const cl of clients) startClient(cl);
      }
      function algoName(a) { return { none: 'no limit', fixed: 'fixed window', sliding: 'sliding log', bucket: 'token bucket' }[a]; }

      function startClient(cl) {
        const ep = ns.sim.epoch;
        const alive = () => ep === ns.sim.epoch;
        if (cl.good) {
          // page loads: a burst of 4 requests, roughly every 2.5 s
          const page = () => {
            if (!alive()) return;
            for (let i = 0; i < 4; i++) ns.sim.after(i * 15, () => alive() && request(cl));
            ns.sim.after(700 + ns.rng.exp(1800), page);
          };
          ns.sim.after(ns.rng.exp(600), page);
        } else {
          const tick = () => {
            if (!alive()) return;
            const mode = cfg.botMode;
            if (mode === 'flood') { request(cl); ns.sim.after(ns.rng.exp(1000 / cfg.botRps), tick); }
            else if (mode === 'burst') {
              // 0.4 s bursts at the configured rate, then 1.6 s quiet
              const ph = ns.now % 2000;
              if (ph < 400) { request(cl); ns.sim.after(ns.rng.exp(1000 / Math.max(cfg.botRps, 1)), tick); }
              else ns.sim.after(2000 - ph + 1, tick);
            } else if (mode === 'edge') {
              // `limit` requests in the last 100 ms of an even window, then `limit` in the first 100 ms of the next
              const t = ns.now % 2000;
              // (shifted 25 ms earlier to account for the trip to the gateway)
              const inEdge = t >= 875 && t < 1075;
              if (inEdge) { request(cl); ns.sim.after(100 / Math.max(cfg.limit, 1), tick); }
              else ns.sim.after(t < 875 ? 875 - t : 2875 - t, tick);
            }
          };
          ns.sim.after(50, tick);
        }
      }
      function request(cl) {
        const t0 = ns.now;
        ns.send(cl.id, 'gw', 25, 'req', () => {
          const ok = !cl.limiter || cl.limiter.allow(ns.now);
          cl.hist.push([ns.now, ok ? 1 : 0]);
          if (!ok) {
            ns.send('gw', cl.id, 25, 'err', () => cl.good && recGood.record(ns.now, ns.now - t0, false, '429'), { color: Lab.colors().warn });
            if (ns.rng.chance(0.25)) ns.pop('gw', '429', Lab.colors().warn, 700);
            return;
          }
          ns.send('gw', 'server', 20, 'req', () => server.submit({}, (good) => {
            ns.send('server', 'gw', 20, good ? 'res' : 'err', () => ns.send('gw', cl.id, 25, good ? 'res' : 'err', () => {
              if (cl.good) recGood.record(ns.now, ns.now - t0, good, good ? null : 'err');
            }));
            if (!good && ns.rng.chance(0.3)) ns.pop('server', '503', Lab.colors().err);
          }));
        }, { size: cl.good ? 5.5 : 4.5, color: cl.good ? null : Lab.colors().pink });
      }

      function setStep(i, step) {
        cfg = Object.assign({}, BASE, step.cfg);
        if (i === steps.length - 1 && userCfg) Object.assign(cfg, userCfg);
        build();
        const ui = Lab.ui, pg = i === steps.length - 1;
        const save = (k, v, rebuild) => { cfg[k] = v; if (pg) { userCfg = userCfg || {}; userCfg[k] = v; } if (rebuild) build(); };
        for (const c of step.controls || []) {
          if (c === 'algo') ctx.controls.add(ui.seg({ label: 'Algorithm', value: cfg.algo, options: [{ value: 'none', label: 'None' }, { value: 'fixed', label: 'Fixed' }, { value: 'sliding', label: 'Sliding' }, { value: 'bucket', label: 'Bucket' }], onChange: (v) => save('algo', v, true) }));
          if (c === 'limit') ctx.controls.add(ui.slider({ label: 'Limit / refill rate', min: 1, max: 40, value: cfg.limit, fmt: (v) => v + ' req/s', onInput: (v) => save('limit', v, true) }));
          if (c === 'burst') ctx.controls.add(ui.slider({ label: 'Bucket size (burst)', min: 1, max: 40, value: cfg.burst, fmt: (v) => v + ' tokens', onInput: (v) => save('burst', v, true) }));
          if (c === 'botMode') ctx.controls.add(ui.seg({ label: 'Bot behaviour', value: cfg.botMode, options: [{ value: 'flood', label: 'Flood' }, { value: 'burst', label: 'Bursts' }, { value: 'edge', label: 'Window edges' }], onChange: (v) => save('botMode', v, true) }));
          if (c === 'botRps') ctx.controls.add(ui.slider({ label: 'Bot request rate', min: 5, max: 250, value: cfg.botRps, fmt: (v) => v + ' req/s', onInput: (v) => save('botRps', v) }));
        }
      }

      function clientStats(cl, now) {
        while (cl.hist.length && cl.hist[0][0] < now - 3000) cl.hist.shift();
        let acc = 0, rej = 0;
        for (const h of cl.hist) h[1] ? acc++ : rej++;
        const span = Math.min(3, Math.max(now / 1000, 0.25));
        // peak accepted within any 250 ms span (two-pointer over accepted timestamps)
        const ts = cl.hist.filter((h) => h[1]).map((h) => h[0]);
        let peak = 0, j = 0;
        for (let i = 0; i < ts.length; i++) { while (ts[i] - ts[j] > 250) j++; peak = Math.max(peak, i - j + 1); }
        return { acc: acc / span, rej: rej / span, peak };
      }

      function drawPanel(c, now) {
        const col = Lab.colors();
        const x = 680, y = 30, w = 295, h = 385;
        D.rr(c, x, y, w, h, 12); c.fillStyle = col.surface; c.fill(); c.strokeStyle = col.line; c.lineWidth = 1; c.stroke();
        D.text(c, 'PER-CLIENT LIMITER STATE', x + 14, y + 18, { size: 10.5, align: 'left', color: col.muted, weight: 700 });
        D.text(c, algoName(cfg.algo), x + w - 14, y + 18, { size: 10.5, align: 'right', color: col.accent, weight: 700, mono: true });
        clients.forEach((cl, i) => {
          const ry = y + 44 + i * 113;
          const st = clientStats(cl, now);
          D.text(c, cl.label, x + 14, ry + 6, { size: 13, align: 'left', weight: 700, color: cl.good ? col.ink : col.pink });
          D.text(c, `${Lab.fmtNum(st.acc)}/s ok · ${Lab.fmtNum(st.rej)}/s 429`, x + w - 14, ry + 6, { size: 11, align: 'right', color: st.rej > 0.1 ? col.warn : col.muted, mono: true, weight: 600 });
          // state bar
          const bx = x + 14, by = ry + 22, bw = w - 28, bh = 16;
          D.rr(c, bx, by, bw, bh, 5); c.fillStyle = col.surface3; c.fill();
          const L = cl.limiter;
          if (!L) D.text(c, 'unlimited', bx + bw / 2, by + bh / 2, { size: 10.5, color: col.muted, weight: 700 });
          else {
            const lv = Lab.clamp(L.level(now), 0, 1);
            const isBucket = cfg.algo === 'bucket';
            const fillCol = isBucket ? (lv < 0.15 ? col.err : col.res) : lv >= 1 ? col.err : lv > 0.7 ? col.warn : col.accent;
            D.rr(c, bx, by, Math.max(3, bw * lv), bh, 5); c.fillStyle = fillCol; c.fill();
            let txt;
            if (isBucket) txt = `${L.tokens.toFixed(1)} / ${L.cap} tokens  (+${L.rate}/s)`;
            else if (cfg.algo === 'fixed') txt = `${L.w === Math.floor(now / WIN) ? L.count : 0} / ${L.limit} this window`;
            else txt = `${L.log.length} / ${L.limit} in last 1 s`;
            D.text(c, txt, bx + bw / 2, by + bh / 2 + 0.5, { size: 10.5, color: col.ink, weight: 700, mono: true });
          }
          // timeline of last 2 s: accepted (ticks up) and rejected (ticks down)
          const tx = bx, ty = by + 46, tw = bw;
          D.line(c, tx, ty, tx + tw, ty, col.line2, 1);
          if (cfg.algo === 'fixed') {
            for (let k = Math.ceil((now - 2000) / WIN) * WIN; k <= now; k += WIN) {
              const px = tx + tw * (1 - (now - k) / 2000);
              D.line(c, px, ty - 16, px, ty + 12, col.accent, 1, [2, 3]);
            }
          }
          for (const hh of cl.hist) {
            if (hh[0] < now - 2000) continue;
            const px = tx + tw * (1 - (now - hh[0]) / 2000);
            if (hh[1]) D.line(c, px, ty, px, ty - 12, cl.good ? col.res : col.pink, 1.6);
            else D.line(c, px, ty, px, ty + 9, col.warn, 1.6);
          }
          D.text(c, '−2 s', tx, ty + 18, { size: 9, align: 'left', color: col.muted, mono: true });
          D.text(c, 'now', tx + tw, ty + 18, { size: 9, align: 'right', color: col.muted, mono: true });
          D.text(c, `peak in 250 ms: ${st.peak}`, tx + tw / 2, ty + 18, { size: 9.5, color: !cl.good && cfg.algo !== 'none' && st.peak > cfg.limit ? col.err : col.muted, mono: true, weight: 700 });
        });
      }

      return {
        setStep,
        replay: () => build(),
        frame(dt, paused) {
          if (!ns) return;
          if (!paused) { ns.tick(dt); server.sampleUtil(dt); }
          const now = ns.now;
          const s = recGood.stats(now);
          const n = s.count || 1;
          const rej = (s.tagged['429'] || 0) / n, err = (s.tagged.err || 0) / n;
          const bot = clientStats(clients[2], now);
          ctx.metrics.set('good', Lab.fmtMs(s.p95), s.p95 > 500 ? 'bad' : s.p95 > 250 ? 'warn' : 'good');
          ctx.metrics.set('goodRej', (rej * 100).toFixed(0) + '%', rej > 0.02 ? 'warn' : '');
          ctx.metrics.set('goodErr', (err * 100).toFixed(0) + '%', err > 0.01 ? 'bad' : '');
          ctx.metrics.set('bot', Lab.fmtNum(bot.acc) + '/s');
          ctx.metrics.set('botRej', Lab.fmtNum(bot.rej) + '/s');
          ctx.metrics.set('util', Math.round(server.util * 100) + '%', server.util > 0.92 ? 'bad' : server.util > 0.75 ? 'warn' : '');
          recGood.sample(now, { p95: isFinite(s.p95) ? s.p95 : 0, botAcc: bot.acc, botRej: bot.rej });

          const col = Lab.colors();
          const c = cv.begin();
          ns.drawLinks(c); ns.drawPackets(c);
          for (const id in ns.nodes) D.node(c, ns.nodes[id], { active: ns.nodes[id].flash > 0.5, danger: id === 'server' && server.queue.length > 30 });
          D.station(c, ns.nodes.server, server, { queueDir: 1, maxDots: 30 });
          D.text(c, 'capacity ≈ 80 req/s', ns.nodes.server.x, ns.nodes.server.y + 62, { size: 10.5, color: col.muted, mono: true });
          drawPanel(c, now);
          const S = recGood.series;
          D.chart(c, 30, 438, 460, 132, [{ name: 'p95', data: S.p95 || [], color: col.res }], { title: 'ALICE & BOB: p95 LATENCY (ms)', points: 100 });
          D.chart(c, 510, 438, 460, 132, [{ name: 'accepted', data: S.botAcc || [], color: col.pink }, { name: 'rejected', data: S.botRej || [], color: col.warn, dash: [4, 3] }], { title: 'BOT REQUESTS / SECOND', points: 100 });
          ns.drawFx(c);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
