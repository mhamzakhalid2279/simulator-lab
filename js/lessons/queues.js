/* Lesson: Message queues — async work, load leveling, autoscaling, retries, DLQ, idempotency */
(function () {
  'use strict';
  const D = Lab.draw;
  const MAXC = 8;

  const BASE = { async: true, rps: 8, consumers: 2, svcMs: 200, burst: false, autoscale: false, target: 6, poison: 0, retries: 3, crash: 0, idem: false };

  const steps = [
    { title: 'Checkout waits for the email', short: 'Synchronous', tag: 'problem',
      body: '<p>When a customer checks out, the API sends a confirmation email <b>before replying</b>. The email service takes ~200 ms per message and has 2 workers, so it can send about <b>10 emails/s</b>.</p><p>At 8 checkouts/s the email workers are busy most of the time, requests wait their turn, and <b>customers stare at a spinner</b> for work they don’t need to wait for.</p>',
      key: 'Doing slow side-work inside the request makes users pay for it — and couples your uptime to every downstream service.', cfg: { async: false } },
    { title: 'Put a queue in between', short: 'Async', tag: 'concept',
      body: '<p>Now the API just <b>drops a message on a queue</b> (a few ms) and replies immediately. Separate <b>consumer</b> workers pull messages and send the emails in the background.</p><p>Checkout latency collapses. The email still goes out a moment later — users don’t notice.</p>',
      key: 'A queue decouples the producer from the consumer: the producer only needs the queue to be up.', cfg: {} },
    { title: 'Absorbing a flash sale', short: 'Bursts', tag: 'concept',
      body: '<p>A flash sale quadruples traffic for a few seconds at a time. Consumers can’t keep up during the spike, so the <b>backlog</b> grows — then drains once the burst passes.</p><p>Nobody gets an error. Emails are just a bit later during the peak. This is <b>load leveling</b>.</p>',
      key: 'Queues turn traffic spikes into a temporary backlog instead of overload. You size consumers for the average, not the peak.', cfg: { rps: 6, consumers: 3, burst: true } },
    { title: 'When consumers can’t keep up', short: 'Backlog', tag: 'problem',
      body: '<p>Steady traffic is now <b>18 messages/s</b> but 3 consumers can only do ~15/s. The backlog grows <b>forever</b> and the age of the oldest message (the <b>lag</b>) climbs: emails arrive minutes late.</p>',
      tryIt: 'add consumers until the backlog starts shrinking. How many do you need?',
      key: 'A queue buys time, not capacity. If the long-run arrival rate exceeds processing rate, lag grows without bound.', cfg: { rps: 18, consumers: 3 }, controls: ['consumers'] },
    { title: 'Autoscale on backlog', short: 'Autoscale', tag: 'concept',
      body: '<p>Let the system add consumers when the backlog per consumer exceeds a <b>target</b> (here 6), and remove idle ones when it’s empty. New consumers take ~2 s to boot (grey).</p><p>Watch the consumer count follow the flash-sale bursts.</p>',
      key: 'Queue depth is a great scaling signal: it directly measures work waiting to be done.', cfg: { rps: 8, consumers: 1, burst: true, autoscale: true }, controls: ['target'] },
    { title: 'Failures, retries and dead letters', short: 'Failures', tag: 'case',
      body: '<p>Two things go wrong in real systems:</p><ul><li><b>Poison messages</b> (4%) always fail. They’re retried 3 times, then moved to a <b>dead-letter queue</b> for a human to inspect instead of blocking the line.</li><li>A consumer can <b>crash after sending the email but before acknowledging</b>. The queue redelivers the message — and the customer gets the email <b>twice</b>.</li></ul><p>Turn on <b>idempotency</b>: consumers record processed message IDs and skip duplicates.</p>',
      tryIt: 'watch the duplicate counter, then switch idempotency on.',
      key: 'Queues deliver at-least-once. Make consumers idempotent and park unprocessable messages in a DLQ.', cfg: { rps: 8, consumers: 3, poison: 0.04, crash: 0.06 }, controls: ['idem', 'crashBtn'] },
    { title: 'Queue playground', short: 'Playground', tag: 'try',
      body: '<p>Every knob is yours. Try to keep email lag under 2 s through flash sales, with no duplicates, using as few consumers as possible.</p>',
      key: 'Design for the average, buffer the peaks, scale on backlog, and assume every message can arrive twice.', cfg: { rps: 10, consumers: 2, burst: true, autoscale: true, poison: 0.02, crash: 0.03 }, controls: ['async', 'rps', 'burst', 'consumers', 'autoscale', 'target', 'svcMs', 'poison', 'crash', 'idem', 'crashBtn'] },
  ];

  Lab.register({
    id: 'message-queues', track: 'systems', section: 'Async processing', level: 'Intermediate', minutes: 12,
    title: 'Message Queues',
    summary: 'Move slow work off the request path. Absorb flash sales, autoscale consumers on backlog, and handle retries, dead letters and duplicates.',
    keywords: ['queue', 'message queue', 'kafka', 'sqs', 'rabbitmq', 'async', 'consumer', 'producer', 'backlog', 'lag', 'dead letter', 'dlq', 'idempotency', 'at least once', 'autoscaling', 'load leveling'],
    learn: [
      { text: 'Why slow side-work belongs off the request path', step: 1 },
      { text: 'How queues level out traffic bursts', step: 2 },
      { text: 'Why lag grows when consumers fall behind', step: 3 },
      { text: 'Autoscaling consumers on backlog', step: 4 },
      { text: 'Retries, dead-letter queues and idempotency', step: 5 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      let ns, cfg, queue, cons, dlq, recUser, recE2E, stats, processed, userCfg = null, nextId = 1;

      ctx.metrics.define([
        { id: 'user', label: 'Checkout p95' }, { id: 'e2e', label: 'Email delay p95' }, { id: 'backlog', label: 'Backlog' },
        { id: 'lag', label: 'Oldest message' }, { id: 'cons', label: 'Consumers' }, { id: 'dup', label: 'Duplicate emails' },
      ]);
      ctx.legend([{ label: 'checkout request', color: 'var(--req)' }, { label: 'response', color: 'var(--res)' }, { label: 'message', color: 'var(--violet)' }, { label: 'failed / retry', color: 'var(--err)' }]);
      ctx.badge('slow motion');

      const TUBE = { x: 330, y: 190, w: 310, h: 60 };
      function build() {
        ns = new Lab.NetSim({ speed: 0.4, seed: 21, maxPackets: 260 });
        recUser = new Lab.Recorder({ window: 5000, sampleEvery: 300, maxPoints: 100 });
        recE2E = new Lab.Recorder({ window: 6000, sampleEvery: 300, maxPoints: 100 });
        queue = []; dlq = []; processed = new Set();
        stats = { sent: 0, dup: 0, retried: 0 };
        ns.node({ id: 'users', x: 70, y: 220, label: 'customers', icon: 'users', w: 78, h: 64 });
        ns.node({ id: 'api', x: 225, y: 220, label: 'checkout API', icon: 'server', w: 80, h: 66 });
        ns.node({ id: 'qhead', x: TUBE.x + TUBE.w, y: TUBE.y + TUBE.h / 2, w: 1, h: 1 });
        ns.node({ id: 'qtail', x: TUBE.x, y: TUBE.y + TUBE.h / 2, w: 1, h: 1 });
        ns.node({ id: 'dlq', x: TUBE.x + TUBE.w / 2, y: 365, label: 'dead-letter queue', icon: 'db', w: 76, h: 56, color: Lab.colors().err });
        ns.link('users', 'api'); ns.link('api', 'qtail', { hidden: true });
        cons = [];
        for (let i = 0; i < MAXC; i++) {
          const y = 45 + i * 50;
          const n = ns.node({ id: 'c' + i, x: 790, y, w: 74, h: 40, icon: 'server', sub: null });
          cons.push({ i, node: n, state: i < cfg.consumers ? 'idle' : 'off', msg: null, timer: null, idleChecks: 0 });
        }
        schedule();
        if (cfg.autoscale) autoscaleLoop();
      }
      const active = () => cons.filter((c) => c.state === 'idle' || c.state === 'busy');
      const rateNow = () => cfg.rps * (cfg.burst && ns.now % 12000 < 4000 ? 4 : 1);
      function schedule() {
        const ep = ns.sim.epoch;
        ns.sim.after(ns.rng.exp(1000 / Math.max(rateNow(), 0.1)), () => { if (ep !== ns.sim.epoch) return; checkout(); schedule(); });
      }
      function checkout() {
        const t0 = ns.now;
        ns.send('users', 'api', 50, 'req', () => {
          const msg = { id: nextId++, t0: ns.now, attempts: 0, poison: ns.rng.chance(cfg.poison), reply: null };
          const reply = () => ns.send('api', 'users', 50, 'res', () => recUser.record(ns.now, ns.now - t0, true));
          if (cfg.async) {
            // enqueue (~5 ms), then reply right away
            ns.sim.after(5, () => { enqueue(msg); reply(); });
          } else {
            msg.reply = reply; // synchronous: the user waits until the email is sent
            enqueue(msg);
          }
        });
      }
      function enqueue(msg) {
        msg.tq = ns.now;
        queue.push(msg);
        dispatch();
      }
      function dispatch() {
        for (const c of cons) {
          if (!queue.length) return;
          if (c.state !== 'idle') continue;
          const msg = queue.shift();
          start(c, msg);
        }
      }
      function start(c, msg) {
        c.state = 'busy'; c.msg = msg; c.t0 = ns.now;
        msg.attempts++;
        const ep = ns.sim.epoch;
        ns.send('qhead', c.node.id, 60, 'req', () => {
          if (ep !== ns.sim.epoch || c.msg !== msg) return;
          const work = cfg.svcMs * (0.5 + ns.rng.next());
          c.dur = work; c.workStart = ns.now;
          c.timer = ns.sim.after(work, () => finish(c, msg));
        }, { color: Lab.colors().violet, size: 4.5, flash: false });
      }
      function finish(c, msg) {
        if (c.msg !== msg) return;
        if (msg.poison) {
          // processing failed: retry (back of the queue) or dead-letter
          c.state = 'idle'; c.msg = null;
          stats.retried++;
          if (msg.attempts > cfg.retries) {
            ns.send(c.node.id, 'dlq', 120, 'err', () => { dlq.push(msg); if (dlq.length > 200) dlq.shift(); });
            ns.pop(c.node.id, 'DLQ', Lab.colors().err, 900);
            if (msg.reply) msg.reply();
          } else {
            ns.pop(c.node.id, 'retry', Lab.colors().err, 700);
            ns.send(c.node.id, 'qtail', 120, 'err', () => enqueue(msg), { flash: false });
          }
          dispatch();
          return;
        }
        // side effect: the email is sent (unless we've seen this message before and are idempotent)
        if (cfg.idem && processed.has(msg.id)) { ns.pop(c.node.id, 'skip dup', Lab.colors().res, 800); }
        else {
          if (processed.has(msg.id)) { stats.dup++; ns.pop(c.node.id, 'DUPLICATE', Lab.colors().err, 1100); }
          processed.add(msg.id); stats.sent++;
        }
        if (processed.size > 5000) processed = new Set(Array.from(processed).slice(-2500));
        if (ns.rng.chance(cfg.crash)) {
          // crash before ack: message becomes visible again after the visibility timeout
          crash(c, true);
          return;
        }
        recE2E.record(ns.now, ns.now - msg.t0, true);
        if (msg.reply) msg.reply();
        c.state = 'idle'; c.msg = null;
        dispatch();
      }
      function crash(c, afterEffect) {
        const msg = c.msg;
        if (c.timer) ns.sim.cancel(c.timer);
        c.state = 'crashed'; c.msg = null;
        ns.pop(c.node.id, 'CRASH', Lab.colors().err, 1200);
        if (msg) ns.sim.after(1500, () => { msg.redelivered = true; enqueue(msg); }); // visibility timeout
        ns.sim.after(2000, () => { if (c.state === 'crashed') { c.state = 'idle'; dispatch(); } });
      }
      function autoscaleLoop() {
        const ep = ns.sim.epoch;
        ns.sim.after(1000, () => {
          if (ep !== ns.sim.epoch) return;
          if (cfg.autoscale) {
            const act = cons.filter((c) => c.state !== 'off').length;
            const want = Lab.clamp(Math.ceil(queue.length / cfg.target), 1, MAXC);
            if (want > act) {
              let add = Math.min(2, want - act);
              for (const c of cons) if (add > 0 && c.state === 'off') { c.state = 'booting'; add--; ns.sim.after(2000, () => { if (c.state === 'booting') { c.state = 'idle'; dispatch(); } }); }
            } else if (queue.length === 0) {
              const idle = cons.filter((c) => c.state === 'idle');
              if (idle.length > 1) { const c = idle[idle.length - 1]; c.idleChecks++; if (c.idleChecks > 2) { c.state = 'off'; c.idleChecks = 0; } }
            }
          }
          autoscaleLoop();
        });
      }
      function setConsumers(n) {
        cons.forEach((c, i) => {
          if (i < n && c.state === 'off') c.state = 'idle';
          if (i >= n && c.state !== 'off') {
            if (c.msg) { const m = c.msg; if (c.timer) ns.sim.cancel(c.timer); c.msg = null; enqueue(m); }
            c.state = 'off';
          }
        });
        dispatch();
      }

      function setStep(i, step) {
        cfg = Object.assign({}, BASE, step.cfg);
        const pg = i === steps.length - 1;
        if (pg && userCfg) Object.assign(cfg, userCfg);
        build();
        const ui = Lab.ui;
        const save = (k, v) => { cfg[k] = v; if (pg) { userCfg = userCfg || {}; userCfg[k] = v; } };
        for (const c of step.controls || []) {
          if (c === 'async') ctx.controls.add(ui.toggle({ label: 'Asynchronous (use the queue)', checked: cfg.async, onChange: (v) => save('async', v) }));
          if (c === 'rps') ctx.controls.add(ui.slider({ label: 'Checkouts', min: 1, max: 40, value: cfg.rps, fmt: (v) => v + ' /s', onInput: (v) => save('rps', v) }));
          if (c === 'burst') ctx.controls.add(ui.toggle({ label: 'Flash sales (4× for 4 s every 12 s)', checked: cfg.burst, onChange: (v) => save('burst', v) }));
          if (c === 'consumers') ctx.controls.add(ui.slider({ label: 'Consumers', min: 1, max: MAXC, value: cfg.consumers, onInput: (v) => { save('consumers', v); setConsumers(v); } }));
          if (c === 'autoscale') ctx.controls.add(ui.toggle({ label: 'Autoscale on backlog', checked: cfg.autoscale, onChange: (v) => { save('autoscale', v); if (v) autoscaleLoop(); } }));
          if (c === 'target') ctx.controls.add(ui.slider({ label: 'Target backlog per consumer', min: 1, max: 30, value: cfg.target, onInput: (v) => save('target', v) }));
          if (c === 'svcMs') ctx.controls.add(ui.slider({ label: 'Work per message', min: 20, max: 1000, step: 10, value: cfg.svcMs, fmt: (v) => v + ' ms', onInput: (v) => save('svcMs', v) }));
          if (c === 'poison') ctx.controls.add(ui.slider({ label: 'Poison messages', min: 0, max: 0.2, step: 0.01, value: cfg.poison, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => save('poison', v) }));
          if (c === 'crash') ctx.controls.add(ui.slider({ label: 'Crash before ack', min: 0, max: 0.2, step: 0.01, value: cfg.crash, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => save('crash', v) }));
          if (c === 'idem') ctx.controls.add(ui.toggle({ label: 'Idempotent consumers (dedupe by message ID)', checked: cfg.idem, onChange: (v) => save('idem', v) }));
          if (c === 'crashBtn') ctx.controls.add(ui.button({ label: 'Crash a busy consumer', onClick: () => { const b = cons.find((c) => c.state === 'busy'); if (b) crash(b); else Lab.toast('No consumer is busy right now'); } }));
        }
        ctx.controls.add(ui.note(''));
      }

      let noteT = 0;
      function metrics(dt) {
        const now = ns.now;
        const su = recUser.stats(now), se = recE2E.stats(now);
        const oldest = queue.length ? now - Math.min(...queue.map((m) => m.tq)) : 0;
        const act = active().length;
        ctx.metrics.set('user', Lab.fmtMs(su.p95), su.p95 > 1000 ? 'bad' : su.p95 > 400 ? 'warn' : 'good');
        ctx.metrics.set('e2e', Lab.fmtMs(se.p95), se.p95 > 4000 ? 'bad' : se.p95 > 1500 ? 'warn' : '');
        ctx.metrics.set('backlog', String(queue.length), queue.length > 60 ? 'bad' : queue.length > 20 ? 'warn' : '');
        ctx.metrics.set('lag', Lab.fmtMs(oldest), oldest > 5000 ? 'bad' : oldest > 2000 ? 'warn' : '');
        ctx.metrics.set('cons', String(act) + (cons.some((c) => c.state === 'booting') ? ' +boot' : ''));
        ctx.metrics.set('dup', String(stats.dup), stats.dup ? 'bad' : '');
        recUser.sample(now, { backlog: queue.length, cap: (act * 1000) / cfg.svcMs, rate: rateNow(), lag: oldest / 1000 });
        noteT -= dt;
        if (noteT <= 0) {
          noteT = 0.4;
          const note = ctx.controls.body.querySelector('.ctl-note');
          if (note) note.innerHTML = `Arrivals <b>${Lab.fmtNum(rateNow())}/s</b> · consumer capacity <b>${Lab.fmtNum((act * 1000) / cfg.svcMs)}/s</b> · emails sent ${stats.sent} · in DLQ ${dlq.length}`;
        }
      }

      function drawTube(c) {
        const col = Lab.colors();
        const { x, y, w, h } = TUBE;
        D.rr(c, x, y, w, h, h / 2); c.fillStyle = col.surface; c.fill();
        c.strokeStyle = queue.length > 40 ? col.err : col.line2; c.lineWidth = 2; c.stroke();
        D.text(c, cfg.async ? 'message queue' : 'requests waiting (customers blocked)', x + w / 2, y - 14, { size: 12, weight: 700, color: cfg.async ? col.ink : col.err });
        D.text(c, 'tail →', x + 8, y + h + 12, { size: 9.5, align: 'left', color: col.muted, mono: true });
        D.text(c, '→ head', x + w - 8, y + h + 12, { size: 9.5, align: 'right', color: col.muted, mono: true });
        const per = 2, slotW = 11, cols = Math.floor((w - 30) / slotW);
        const shown = Math.min(queue.length, cols * per);
        for (let k = 0; k < shown; k++) {
          const m = queue[k];
          const colIdx = Math.floor(k / per), row = k % per;
          const px = x + w - 20 - colIdx * slotW, py = y + h / 2 + (row ? 9 : -9);
          D.circle(c, px, py, 4.2, m.attempts > 0 ? col.err : m.redelivered ? col.warn : col.violet);
        }
        if (queue.length > shown) D.pill(c, `+${queue.length - shown} more`, x + 46, y + h / 2, { size: 10.5, bg: col.err, color: '#fff', border: false });
        // link from tube head to consumers
        for (const cc of cons) if (cc.state !== 'off') D.line(c, x + w, y + h / 2, cc.node.x - 37, cc.node.y, col.line2, 1.2, [4, 5]);
        D.line(c, 225 + 40, 220, x, y + h / 2, col.line2, 2, [6, 6]);
      }
      function drawConsumers(c) {
        const col = Lab.colors();
        D.text(c, cfg.async ? 'CONSUMERS' : 'EMAIL WORKERS', 790, 16, { size: 10.5, color: col.muted, weight: 700 });
        for (const cc of cons) {
          const n = cc.node;
          if (cc.state === 'off') {
            D.rr(c, n.x - 37, n.y - 20, 74, 40, 10); c.strokeStyle = col.line; c.setLineDash([4, 4]); c.lineWidth = 1.2; c.stroke(); c.setLineDash([]);
            continue;
          }
          const colr = cc.state === 'crashed' ? col.err : cc.state === 'booting' ? col.muted : col.accent;
          D.rr(c, n.x - 37, n.y - 20, 74, 40, 10); c.fillStyle = col.node; c.fill(); c.strokeStyle = cc.state === 'busy' ? colr : col.nodeLine; c.lineWidth = cc.state === 'busy' ? 2 : 1.3; c.stroke();
          D.icon(c, 'server', n.x - 18, n.y, 20, colr);
          const txt = cc.state === 'busy' ? (cc.msg ? '#' + cc.msg.id : '') : cc.state;
          D.text(c, txt, n.x + 12, n.y, { size: 10.5, color: colr, mono: true, weight: 700 });
          if (cc.state === 'busy' && cc.workStart != null && cc.msg) {
            const t = Lab.clamp((ns.now - cc.workStart) / (cc.dur || 1), 0, 1);
            D.rr(c, n.x - 30, n.y + 13, 60 * t, 3, 1.5); c.fillStyle = colr; c.fill();
          }
        }
        D.text(c, `sent ${stats.sent}  ·  dup ${stats.dup}`, 905, 220, { size: 11, color: stats.dup ? col.err : col.muted, mono: true, weight: 700 });
      }

      return {
        setStep,
        replay: () => build(),
        frame(dt, paused) {
          if (!ns) return;
          if (!paused) ns.tick(dt);
          metrics(paused ? 0 : dt);
          const col = Lab.colors();
          const c = cv.begin();
          ns.drawLinks(c);
          drawTube(c);
          ns.drawPackets(c);
          for (const id of ['users', 'api']) D.node(c, ns.nodes[id], { active: ns.nodes[id].flash > 0.5 });
          c.globalAlpha = dlq.length || cfg.poison ? 1 : 0.3;
          D.node(c, ns.nodes.dlq, { danger: dlq.length > 0 });
          c.globalAlpha = 1;
          if (dlq.length) D.pill(c, `${dlq.length}`, ns.nodes.dlq.x + 44, ns.nodes.dlq.y - 26, { size: 11, bg: col.err, color: '#fff', border: false });
          drawConsumers(c);
          if (cfg.burst && ns.now % 12000 < 4000) D.pill(c, 'FLASH SALE · 4× traffic', 225, 140, { size: 11, bg: col.warn, color: '#fff', border: false });
          const S = recUser.series;
          D.chart(c, 30, 438, 460, 132, [{ name: 'backlog', data: S.backlog || [], color: col.violet }], { title: 'QUEUE BACKLOG (messages)', points: 100 });
          D.chart(c, 510, 438, 460, 132, [{ name: 'arrivals/s', data: S.rate || [], color: col.req }, { name: 'capacity/s', data: S.cap || [], color: col.res, dash: [5, 4] }], { title: 'ARRIVALS vs CONSUMER CAPACITY', points: 100 });
          ns.drawFx(c);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
