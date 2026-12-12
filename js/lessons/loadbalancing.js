/* Lesson: Scaling out with a load balancer — queueing, balancing algorithms, failover */
(function () {
  'use strict';
  const D = Lab.draw;

  const BASE = { rps: 20, servers: 1, workers: 4, svcMs: 80, heavy: 0, algo: 'rr', lb: false, health: true, big: false };

  const steps = [
    { title: 'One server, light traffic', short: 'One server', tag: 'concept',
      body: '<p>Users send requests to a single server. It has <b>4 workers</b> (think CPU cores) and each request takes about <b>80 ms</b> of work, so it can finish at most <code>4 ÷ 0.08 s = 50</code> requests per second.</p><p>At 20 req/s it’s about 40% busy. Latency is just network + work.</p>',
      key: 'Capacity = workers ÷ time per request. Everything below that is easy.', cfg: { rps: 20 } },
    { title: 'Traffic doubles', short: 'Busy', tag: 'problem',
      body: '<p>A marketing email goes out and traffic climbs to <b>45 req/s</b> — 90% of capacity. Nothing is “broken”, yet latency jumps.</p><p>Requests now often arrive while every worker is busy, so they <b>wait in a queue</b> (the orange dots). Arrivals are random, so queues form well before 100%.</p>',
      tryIt: 'drag the load slider between 30 and 49 req/s and watch p95 latency.',
      key: 'Queueing delay grows sharply as utilisation approaches 100% — not linearly.', cfg: { rps: 45 }, controls: ['rps'] },
    { title: 'Over capacity', short: 'Overload', tag: 'problem',
      body: '<p>At <b>70 req/s</b> requests arrive faster than the server can finish them. The queue grows without limit until it’s full and requests start failing.</p><p>Throughput is stuck at ~50 req/s no matter how much traffic arrives — the rest become errors.</p>',
      key: 'Beyond capacity, extra load only adds waiting and errors. Throughput flat-lines.', cfg: { rps: 70 } },
    { title: 'Scale up: a bigger machine', short: 'Scale up', tag: 'concept',
      body: '<p>The quickest fix: move to a machine with <b>8 workers</b>. Capacity doubles to 100 req/s and the queue drains.</p><p>But big machines cost more per core, there is a largest machine you can buy, and it’s still <b>one machine</b> — if it fails, everything fails.</p>',
      key: 'Vertical scaling is simple but has a ceiling, a premium price, and a single point of failure.', cfg: { rps: 70, workers: 8, big: true } },
    { title: 'Scale out: add a load balancer', short: 'Scale out', tag: 'concept',
      body: '<p>Instead, run <b>three ordinary servers</b> behind a <b>load balancer</b>. It hands each request to the next server in turn — <b>round robin</b>.</p><p>Capacity is now 3 × 50 = 150 req/s, and we can keep adding servers.</p>',
      tryIt: 'raise the load to 140 req/s, then add a fourth server.',
      key: 'Horizontal scaling adds capacity in small, cheap steps — as long as servers are interchangeable.', cfg: { rps: 110, servers: 3, lb: true }, controls: ['rps', 'servers'] },
    { title: 'Not all requests are equal', short: 'Uneven work', tag: 'problem',
      body: '<p>Real traffic is lumpy: here <b>10% of requests</b> (reports, big searches) take <b>8× longer</b>.</p><p>Round robin ignores how busy a server is. Sometimes a server gets two heavy jobs in a row while it already has a queue — those requests wait behind the slow ones. Watch the p95.</p>',
      key: 'Round robin balances request counts, not work. Tail latency suffers when work is uneven.', cfg: { rps: 75, servers: 3, lb: true, heavy: 0.1, algo: 'rr' } },
    { title: 'Least connections', short: 'Least conns', tag: 'concept',
      body: '<p>A smarter balancer sends each request to the server with the <b>fewest requests in progress</b>. A server stuck on a slow job automatically gets less new work.</p><p>Same servers, same traffic — compare the p95 with round robin.</p>',
      tryIt: 'switch between the algorithms and watch the queues and p95.',
      key: 'Feedback beats blind rotation: least-connections adapts to uneven work.', cfg: { rps: 75, servers: 3, lb: true, heavy: 0.1, algo: 'least' }, controls: ['algo'] },
    { title: 'A server crashes', short: 'Failure', tag: 'case',
      body: '<p>Press <b>Crash a server</b>. Without health checks, the balancer keeps sending a third of all traffic into a dead machine — every one of those requests fails.</p><p>Turn <b>health checks</b> on: the balancer pings each server every second and stops routing to one that doesn’t answer. Errors stop; the survivors take the load.</p>',
      key: 'Redundancy only helps if the system notices failures. Health checks turn a dead server into reduced capacity instead of errors.', cfg: { rps: 60, servers: 3, lb: true, algo: 'least', health: false }, controls: ['crash', 'health'] },
    { title: 'Capacity playground', short: 'Playground', tag: 'try',
      body: '<p>Everything is unlocked. Find the cheapest setup that serves <b>200 req/s</b> with p95 under 300 ms and no errors.</p><ul><li>Workers per server change capacity and cost.</li><li>Heavy requests stress tail latency.</li><li>Crash servers to test your headroom.</li></ul>',
      key: 'Plan capacity with headroom: run at 60–70% so a failure or spike doesn’t push you over the cliff.', cfg: { rps: 120, servers: 3, lb: true, algo: 'least', heavy: 0.05 }, controls: ['rps', 'servers', 'workers', 'svcMs', 'heavy', 'algo', 'health', 'crash'] },
  ];

  Lab.register({
    id: 'load-balancing', track: 'systems', section: 'Scaling', level: 'Intermediate', minutes: 12,
    title: 'Load Balancing & Capacity',
    summary: 'Push a server past its limit, watch queues explode, then scale up, scale out and survive a crash.',
    keywords: ['load balancer', 'round robin', 'least connections', 'queue', 'capacity', 'utilization', 'scale', 'horizontal', 'vertical', 'health check', 'p95', 'tail latency'],
    learn: [
      { text: 'How to compute a server’s capacity', step: 0 },
      { text: 'Why latency explodes near 100% utilisation', step: 2 },
      { text: 'Scaling up vs scaling out', step: 4 },
      { text: 'Round robin vs least connections', step: 6 },
      { text: 'Why health checks matter', step: 7 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      let ns, cfg, stations = [], rec, rr = 0, healthy = [], arrivalsNode = null, hopMs = 25, userControls = null;
      const COST = (w) => (w <= 4 ? 0.2 : w <= 8 ? 0.48 : w <= 16 ? 1.1 : 2.6); // $/h per server by size

      ctx.metrics.define([
        { id: 'offered', label: 'Offered load' }, { id: 'thru', label: 'Throughput' }, { id: 'p50', label: 'p50 latency' },
        { id: 'p95', label: 'p95 latency' }, { id: 'err', label: 'Errors' }, { id: 'cost', label: 'Cost' },
      ]);
      ctx.legend([{ label: 'request', color: 'var(--req)' }, { label: 'response', color: 'var(--res)' }, { label: 'error', color: 'var(--err)' }, { label: 'queued', color: 'var(--warn)' }, { label: 'worker busy', color: 'var(--accent)', shape: 'sq' }]);
      ctx.badge('slow motion · ¼ speed');

      function build() {
        ns = new Lab.NetSim({ speed: 0.25, seed: 11, maxPackets: 260 });
        rec = new Lab.Recorder({ window: 4000, sampleEvery: 250, maxPoints: 100 });
        ns.node({ id: 'users', x: 90, y: 215, label: 'users', icon: 'users', w: 84, h: 70 });
        const n = cfg.lb ? cfg.servers : 1;
        if (cfg.lb) ns.node({ id: 'lb', x: 330, y: 215, label: 'load balancer', icon: 'lb', w: 86, h: 70, sub: cfg.algo === 'rr' ? 'round robin' : cfg.algo === 'least' ? 'least conns' : 'random' });
        stations = []; healthy = [];
        const span = n >= 4 ? 370 : Math.min(390, (n - 1) * 118);
        for (let i = 0; i < n; i++) {
          const y = n === 1 ? 215 : 215 - span / 2 + (span * i) / (n - 1);
          const name = n === 1 ? (cfg.big ? 'big server' : 'server') : 'server ' + (i + 1);
          const tight = n >= 4; // with many servers, put the name inside the card instead of below it
          const node = ns.node({ id: 's' + i, x: cfg.lb ? 650 : 560, y, label: tight ? null : name, sub: tight ? 'S' + (i + 1) : null, icon: 'server', w: cfg.big ? 104 : 82, h: tight ? 54 : 60 });
          const st = new Lab.Station(ns.sim, {
            workers: cfg.workers, queueCap: 40, timeout: 2500,
            service: () => (ns.rng.chance(cfg.heavy) ? cfg.svcMs * 8 : cfg.svcMs) * (0.5 + ns.rng.next()),
          });
          st.node = node; stations.push(st); healthy.push(true);
          if (cfg.lb) ns.link('lb', node.id); else ns.link('users', node.id, { label: 'direct' });
        }
        if (cfg.lb) ns.link('users', 'lb');
        rr = 0;
        scheduleArrival();
        scheduleHealth();
      }
      function scheduleArrival() {
        const epoch = ns.sim.epoch;
        ns.sim.after(ns.rng.exp(1000 / Math.max(cfg.rps, 0.1)), () => { if (ns.sim.epoch !== epoch) return; arrive(); scheduleArrival(); });
      }
      function scheduleHealth() {
        ns.sim.after(1000, () => {
          if (cfg.health) stations.forEach((st, i) => {
            if (healthy[i] !== st.alive) { healthy[i] = st.alive; ns.pop(st.node.id, st.alive ? 'healthy' : 'removed', st.alive ? Lab.colors().res : Lab.colors().err, 1400); }
          });
          else stations.forEach((st, i) => (healthy[i] = true));
          scheduleHealth();
        });
      }
      function pick() {
        const cand = stations.filter((s, i) => healthy[i]);
        if (!cand.length) return null;
        if (cfg.algo === 'least') {
          let best = null;
          for (const s of cand) if (!best || s.load < best.load || (s.load === best.load && ns.rng.chance(0.5))) best = s;
          return best;
        }
        if (cfg.algo === 'random') return ns.rng.pick(cand);
        return cand[rr++ % cand.length];
      }
      function arrive() {
        const t0 = ns.now;
        const finish = (ok, from) => {
          const kind = ok ? 'res' : 'err';
          const back = () => rec.record(ns.now, ns.now - t0, ok);
          if (cfg.lb) ns.send(from, 'lb', hopMs, kind, () => ns.send('lb', 'users', hopMs, kind, back));
          else ns.send(from, 'users', hopMs * 2, kind, back);
          if (!ok) ns.pop(from, ok ? '' : '503', Lab.colors().err);
        };
        const toServer = (st, srcId, ms) => ns.send(srcId, st.node.id, ms, 'req', () => st.submit({}, (ok) => finish(ok, st.node.id)));
        if (cfg.lb) {
          ns.send('users', 'lb', hopMs, 'req', () => {
            const st = pick();
            if (!st) { ns.pop('lb', '503', Lab.colors().err); ns.send('lb', 'users', hopMs, 'err', () => rec.record(ns.now, ns.now - t0, false)); return; }
            toServer(st, 'lb', hopMs);
          });
        } else toServer(stations[0], 'users', hopMs * 2);
      }

      function setStep(i, step) {
        cfg = Object.assign({}, BASE, step.cfg);
        if (i === steps.length - 1 && userControls) Object.assign(cfg, userControls);
        build();
        buildControls(step.controls || [], i === steps.length - 1);
      }
      function rebuildKeepTraffic() { build(); }

      function buildControls(list, isPlayground) {
        const save = (k, v) => { cfg[k] = v; if (isPlayground) { userControls = userControls || {}; userControls[k] = v; } };
        const ui = Lab.ui;
        for (const c of list) {
          if (c === 'rps') ctx.controls.add(ui.slider({ label: 'Offered load', min: 5, max: 300, step: 1, value: cfg.rps, fmt: (v) => v + ' req/s', onInput: (v) => save('rps', v) }));
          if (c === 'servers') ctx.controls.add(ui.slider({ label: 'Servers', min: 1, max: 6, step: 1, value: cfg.servers, onInput: (v) => { save('servers', v); rebuildKeepTraffic(); } }));
          if (c === 'workers') ctx.controls.add(ui.slider({ label: 'Workers per server', min: 1, max: 16, step: 1, value: cfg.workers, onInput: (v) => { save('workers', v); stations.forEach((s) => s.setWorkers(v)); } }));
          if (c === 'svcMs') ctx.controls.add(ui.slider({ label: 'Work per request', min: 10, max: 300, step: 5, value: cfg.svcMs, fmt: (v) => v + ' ms', onInput: (v) => save('svcMs', v) }));
          if (c === 'heavy') ctx.controls.add(ui.slider({ label: 'Heavy requests (8× work)', min: 0, max: 0.4, step: 0.01, value: cfg.heavy, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => save('heavy', v) }));
          if (c === 'algo') ctx.controls.add(ui.seg({ label: 'Balancing algorithm', value: cfg.algo, options: [{ value: 'rr', label: 'Round robin' }, { value: 'random', label: 'Random' }, { value: 'least', label: 'Least conns' }], onChange: (v) => { save('algo', v); if (ns.nodes.lb) ns.nodes.lb.sub = v === 'rr' ? 'round robin' : v === 'least' ? 'least conns' : 'random'; } }));
          if (c === 'health') ctx.controls.add(ui.toggle({ label: 'Health checks (every 1 s)', checked: cfg.health, onChange: (v) => save('health', v) }));
          if (c === 'crash') ctx.controls.add(ui.row(
            ui.button({ label: 'Crash a server', onClick: () => { const alive = stations.filter((s) => s.alive); if (alive.length) { const s = alive[alive.length - 1]; s.kill(); ns.pop(s.node.id, 'CRASH', Lab.colors().err, 1500); } else Lab.toast('All servers are down'); } }),
            ui.button({ label: 'Restart all', onClick: () => stations.forEach((s) => s.revive()) })));
        }
        if (cfg.lb || list.length) ctx.controls.add(ui.note(`Capacity ≈ <b>${capacityText()}</b>`));
      }
      function capacity() { return stations.filter((s) => s.alive).length * (cfg.workers / ((cfg.svcMs * (1 + cfg.heavy * 7)) / 1000)); }
      function capacityText() { return Math.round(capacity()) + ' req/s'; }

      let noteTimer = 0;
      function updateMetrics(dt) {
        const s = rec.stats(ns.now);
        const cap = capacity();
        ctx.metrics.set('offered', cfg.rps + ' req/s', cfg.rps > cap ? 'bad' : cfg.rps > cap * 0.85 ? 'warn' : '');
        ctx.metrics.set('thru', Lab.fmtNum(s.rps) + ' req/s');
        ctx.metrics.set('p50', Lab.fmtMs(s.p50), s.p50 > 500 ? 'bad' : '');
        ctx.metrics.set('p95', Lab.fmtMs(s.p95), s.p95 > 600 ? 'bad' : s.p95 > 300 ? 'warn' : 'good');
        ctx.metrics.set('err', (s.errRate * 100).toFixed(s.errRate > 0 && s.errRate < 0.1 ? 1 : 0) + '%', s.errRate > 0.005 ? 'bad' : '');
        const cost = stations.length * COST(cfg.workers) + (cfg.lb ? 0.03 : 0);
        ctx.metrics.set('cost', '$' + cost.toFixed(2) + '/h');
        rec.sample(ns.now, { p95: isFinite(s.p95) ? s.p95 : 0, thru: s.rps, offered: cfg.rps });
        noteTimer -= dt;
        if (noteTimer <= 0) {
          noteTimer = 0.5;
          const note = ctx.controls.body.querySelector('.ctl-note');
          if (note) note.innerHTML = `Capacity ≈ <b>${capacityText()}</b> · utilisation ${Math.round((cfg.rps / Math.max(cap, 1)) * 100)}%`;
        }
      }

      return {
        setStep,
        replay() { build(); },
        frame(dt, paused) {
          if (!ns) return;
          if (!paused) {
            ns.tick(dt);
            stations.forEach((s) => s.sampleUtil(dt));
          }
          updateMetrics(paused ? 0 : dt);
          const col = Lab.colors();
          const c = cv.begin();
          ns.drawLinks(c);
          ns.drawPackets(c);
          for (const id in ns.nodes) {
            const n = ns.nodes[id];
            const st = stations.find((s) => s.node === n);
            D.node(c, n, { active: n.flash > 0.5, dead: st && !st.alive, danger: st && st.queue.length > 20 });
            if (st) {
              D.station(c, n, st, { queueDir: 1 });
              if (cfg.lb && !healthy[stations.indexOf(st)]) D.pill(c, 'out of pool', n.x, n.y - n.h / 2 - 22, { size: 10, color: col.err, bg: col.surface });
              D.text(c, `${st.busy}/${st.workers}`, n.x - n.w / 2 - 8, n.y, { size: 10.5, align: 'right', color: col.muted, mono: true, weight: 700 });
            }
          }
          if (stations.length === 1 && !cfg.lb) {
            const st = stations[0];
            D.text(c, `capacity ${Math.round(capacity())} req/s`, st.node.x, st.node.y + st.node.h / 2 + 30, { size: 11, color: col.muted, mono: true });
          }
          // charts
          const S = rec.series;
          D.chart(c, 30, 438, 460, 132, [{ name: 'p95 latency', data: S.p95 || [], color: col.warn }], { title: 'TAIL LATENCY (ms)', points: 100, fmt: (v) => Lab.fmtNum(v), limit: 300, limitLabel: 'target 300 ms' });
          D.chart(c, 510, 438, 460, 132, [{ name: 'offered', data: S.offered || [], color: col.muted, dash: [4, 4] }, { name: 'served', data: S.thru || [], color: col.res }], { title: 'REQUESTS / SECOND', points: 100 });
          ns.drawFx(c);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
