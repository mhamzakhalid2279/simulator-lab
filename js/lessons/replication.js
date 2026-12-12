/* Lesson: Database replication — read replicas, lag, read-your-writes, sync vs async, failover */
(function () {
  'use strict';
  const D = Lab.draw;
  const USERS = 30;

  const BASE = { rps: 40, writeFrac: 0.1, replicas: 0, lag: 40, slowLag: 0, ryw: false, sync: false, detectMs: 2000 };

  const steps = [
    { title: 'One database, mostly reads', short: 'One DB', tag: 'problem',
      body: '<p>Most apps <b>read far more than they write</b>: here 90% of queries are reads (viewing profiles) and 10% are writes (editing them).</p><p>A single database serves ~33 queries/s and we’re sending 40. It queues, and every request slows down — reads and writes alike.</p>',
      key: 'When reads dominate, the database spends most of its effort answering the same kinds of questions.', cfg: {} },
    { title: 'Add read replicas', short: 'Replicas', tag: 'concept',
      body: '<p>Keep one <b>leader</b> that accepts all writes. Every write is appended to its <b>replication log</b>, which is streamed to two <b>followers</b> (replicas) that replay it.</p><p>Reads are spread across the followers. The leader now only handles writes, and read capacity grows with each replica.</p>',
      key: 'Leader-follower replication scales reads: one place to write, many places to read.', cfg: { replicas: 2 } },
    { title: 'Replication lag', short: 'Lag', tag: 'problem',
      body: '<p>Replica 2 is in another region and runs <b>~800 ms behind</b> the leader. A user saves their profile, refreshes — and their read lands on replica 2, which hasn’t applied the change yet. <b>Their edit seems to have vanished.</b></p><p>The panel on the right shows each node’s log position. Gaps are writes the replica hasn’t seen.</p>',
      key: 'Async replicas are eventually consistent: a read can return data that is older than a write that already succeeded.', cfg: { replicas: 2, slowLag: 800 }, controls: ['slowLag'] },
    { title: 'Read your own writes', short: 'Read-your-writes', tag: 'concept',
      body: '<p>A common fix: for a few seconds after a user writes, send <b>that user’s reads to the leader</b>. Everyone else keeps reading from replicas.</p><p>Users always see their own edits; other people may still see slightly old data, which is usually fine.</p>',
      tryIt: 'toggle read-your-writes and watch the “own edit missing” counter.',
      key: 'You rarely need strong consistency everywhere — target the guarantees users actually notice.', cfg: { replicas: 2, slowLag: 800, ryw: true }, controls: ['ryw'] },
    { title: 'Synchronous vs asynchronous', short: 'Sync vs async', tag: 'concept',
      body: '<p>With <b>async</b> replication, the leader confirms a write as soon as it’s stored locally. With <b>sync</b> replication it waits until the followers have it too.</p><p>Sync means a confirmed write exists on several machines — but every write is now as slow as the slowest follower.</p>',
      tryIt: 'switch sync on and watch write p95 jump to the slow replica’s lag.',
      key: 'Synchronous replication trades write latency for durability.', cfg: { replicas: 2, slowLag: 400, ryw: true }, controls: ['sync'] },
    { title: 'Case: the leader dies', short: 'Failover', tag: 'case',
      body: '<p>Press <b>Crash the leader</b>. Writes fail until the system notices (≈2 s) and <b>promotes</b> the most up-to-date follower to be the new leader.</p><p>With async replication, any writes the leader confirmed but hadn’t shipped yet are <b>lost forever</b>. Try it again with sync replication on.</p>',
      key: 'Failover restores availability, but async replication can silently drop the last confirmed writes.', cfg: { replicas: 2, slowLag: 300, lag: 250, rps: 30, writeFrac: 0.3 }, controls: ['crash', 'sync', 'restart'] },
    { title: 'Replication playground', short: 'Playground', tag: 'try',
      body: '<p>Tune the workload, the replicas and the guarantees. Can you serve 80 queries/s with no missing own-edits and no lost writes during a failover?</p>',
      key: 'Replication is a set of trade-offs between read scale, freshness, write latency and durability.', cfg: { replicas: 2, rps: 60 }, controls: ['rps', 'writeFrac', 'replicas', 'lag', 'slowLag', 'ryw', 'sync', 'crash', 'restart'] },
  ];

  Lab.register({
    id: 'replication', track: 'systems', section: 'Data', level: 'Advanced', minutes: 13,
    title: 'Database Replication',
    summary: 'Scale reads with replicas, then fight the side effects: replication lag, vanished edits, slow sync writes and writes lost in failover.',
    keywords: ['replication', 'replica', 'leader', 'follower', 'primary', 'secondary', 'master', 'slave', 'replication lag', 'eventual consistency', 'read your writes', 'failover', 'synchronous', 'asynchronous', 'durability'],
    learn: [
      { text: 'How leader–follower replication scales reads', step: 1 },
      { text: 'What replication lag does to reads', step: 2 },
      { text: 'Read-your-writes consistency', step: 3 },
      { text: 'Sync vs async: latency vs durability', step: 4 },
      { text: 'Failover and lost writes', step: 5 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580 });
      let ns, cfg, dbs, leader, recR, recW, lastWrite, counters, userCfg = null, rr = 0, failing = false;

      ctx.metrics.define([
        { id: 'read', label: 'Read p95' }, { id: 'write', label: 'Write p95' }, { id: 'stale', label: 'Stale reads' },
        { id: 'own', label: 'Own edit missing' }, { id: 'lost', label: 'Lost writes' }, { id: 'werr', label: 'Failed writes' },
      ]);
      ctx.legend([{ label: 'read', color: 'var(--req)' }, { label: 'write', color: 'var(--hs)' }, { label: 'replication', color: 'var(--violet)' }, { label: 'response', color: 'var(--res)' }, { label: 'stale / failed', color: 'var(--err)' }]);
      ctx.badge('slow motion');

      const POS = [{ x: 560, y: 95 }, { x: 455, y: 335 }, { x: 665, y: 335 }];
      function build() {
        ns = new Lab.NetSim({ speed: 0.35, seed: 4, maxPackets: 300 });
        recR = new Lab.Recorder({ window: 5000, sampleEvery: 300, maxPoints: 100 });
        recW = new Lab.Recorder({ window: 5000, sampleEvery: 300, maxPoints: 100 });
        lastWrite = new Float64Array(USERS).fill(-1e9);
        counters = { lost: 0, lostTotal: 0 };
        failing = false; rr = 0;
        ns.node({ id: 'users', x: 75, y: 215, label: 'users', icon: 'users', w: 78, h: 64 });
        ns.node({ id: 'app', x: 245, y: 215, label: 'app servers', icon: 'server', w: 80, h: 66 });
        ns.link('users', 'app');
        dbs = [];
        const n = 1 + cfg.replicas;
        for (let i = 0; i < n; i++) {
          const node = ns.node({ id: 'db' + i, x: POS[i].x, y: POS[i].y, icon: 'db', w: 92, h: 84, subPad: 23 });
          const st = new Lab.Station(ns.sim, { workers: 1, queueCap: 80, timeout: 3000, service: (job) => (job.write ? 36 : 28) * (0.6 + 0.8 * ns.rng.next()) });
          dbs.push({ i, node, st, ver: new Int32Array(USERS), applied: 0, lsn: 0, log: [], alive: true, lagMs: i === 2 ? cfg.lag + cfg.slowLag : cfg.lag });
          ns.link('app', node.id);
        }
        leader = dbs[0];
        for (const d of dbs) if (d !== leader) ns.link(leader.node.id, d.node.id, { color: Lab.alpha(Lab.colors().violet, 0.5) });
        label();
        schedule();
      }
      function label() {
        let k = 1;
        for (const d of dbs) {
          d.node.label = d === leader ? 'leader' : d.alive ? `replica ${k++}` : 'crashed';
          d.node.sub = d === leader ? (cfg.replicas ? 'writes' : 'reads + writes') : 'reads';
          d.node.color = d === leader ? Lab.colors().hs : null;
        }
      }
      function schedule() {
        const ep = ns.sim.epoch;
        ns.sim.after(ns.rng.exp(1000 / cfg.rps), () => { if (ep !== ns.sim.epoch) return; op(); schedule(); });
      }
      function op() {
        const user = ns.rng.int(USERS);
        const write = ns.rng.chance(cfg.writeFrac);
        // half of reads are a user viewing their own profile, half view someone else's
        const key = write || ns.rng.chance(0.5) ? user : ns.rng.int(USERS);
        const t0 = ns.now;
        ns.send('users', 'app', 30, write ? 'req' : 'req', () => (write ? doWrite(user, t0) : doRead(user, key, t0)), { color: write ? Lab.colors().hs : null });
      }
      function back(fromNode, ok, cb, color) {
        ns.send(fromNode, 'app', 20, ok ? 'res' : 'err', () => ns.send('app', 'users', 30, ok ? 'res' : 'err', cb), { color });
      }
      function doWrite(user, t0) {
        const L = leader;
        if (!L.alive) { ns.pop('app', 'no leader', Lab.colors().err, 700); return ns.send('app', 'users', 30, 'err', () => recW.record(ns.now, ns.now - t0, false)); }
        ns.send('app', L.node.id, 20, 'req', () => L.st.submit({ write: true }, (ok) => {
          if (!ok || !L.alive || L !== leader) return back(L.node.id, false, () => recW.record(ns.now, ns.now - t0, false));
          // commit locally and append to the replication log
          const lsn = ++L.lsn;
          L.ver[user] = lsn; L.applied = lsn;
          const entry = { lsn, key: user, t: ns.now };
          L.log.push(entry); if (L.log.length > 400) L.log.shift();
          const followers = dbs.filter((d) => d !== L && d.alive);
          let need = cfg.sync ? followers.length : 0;
          const ack = () => { lastWrite[user] = ns.now; back(L.node.id, true, () => recW.record(ns.now, ns.now - t0, true)); };
          for (const f of followers) {
            ns.send(L.node.id, f.node.id, f.lagMs, 'req', () => {
              if (!f.alive || L !== leader) return; // entries from a deposed leader are discarded
              if (lsn > f.applied) { f.applied = lsn; }
              f.ver[user] = Math.max(f.ver[user], lsn);
              if (cfg.sync && L.alive) ns.send(f.node.id, L.node.id, Math.min(f.lagMs, 200), 'res', () => { if (--need === 0) ack(); }, { color: Lab.colors().violet, size: 3.5, flash: false });
            }, { color: Lab.colors().violet, size: 4, flash: false });
          }
          if (!cfg.sync || need === 0) ack();
        }));
      }
      function doRead(user, key, t0) {
        const readers = dbs.filter((d) => d.alive && (cfg.replicas === 0 || d !== leader));
        let target;
        const recentWrite = ns.now - lastWrite[user] < 3000;
        if (cfg.ryw && key === user && recentWrite && leader.alive) target = leader;
        else if (readers.length) target = readers[rr++ % readers.length];
        else target = leader.alive ? leader : null;
        if (!target) return ns.send('app', 'users', 30, 'err', () => recR.record(ns.now, ns.now - t0, false));
        ns.send('app', target.node.id, 20, 'req', () => target.st.submit({}, (ok) => {
          if (!ok) return back(target.node.id, false, () => recR.record(ns.now, ns.now - t0, false));
          const freshest = Math.max(...dbs.filter((d) => d.alive).map((d) => d.ver[key]));
          const stale = target.ver[key] < freshest;
          const ownMissing = stale && key === user && recentWrite;
          if (ownMissing) ns.pop(target.node.id, 'my edit?!', Lab.colors().err, 1000);
          back(target.node.id, true, () => recR.record(ns.now, ns.now - t0, true, ownMissing ? 'own' : stale ? 'stale' : null), stale ? Lab.colors().err : null);
        }));
      }
      function crashLeader() {
        if (!leader.alive) return Lab.toast('The leader is already down');
        if (cfg.replicas === 0) return Lab.toast('No replicas to fail over to');
        const old = leader;
        old.alive = false; old.st.kill(); failing = true;
        ns.pop(old.node.id, 'CRASH', Lab.colors().err, 1500);
        label();
        ns.sim.after(cfg.detectMs, () => {
          const cands = dbs.filter((d) => d.alive);
          if (!cands.length) return;
          const best = cands.reduce((a, b) => (b.applied > a.applied ? b : a));
          const lost = old.lsn - best.applied;
          counters.lost = lost; counters.lostTotal += lost;
          // promote: the new leader's log becomes the truth; others resync to it
          best.lsn = best.applied;
          leader = best; failing = false;
          for (const d of cands) if (d !== best) { d.applied = Math.min(d.applied, best.applied); for (let k = 0; k < USERS; k++) d.ver[k] = Math.min(d.ver[k], best.ver[k]); }
          ns.links = ns.links.filter((l) => !(l.color && l.a !== 'users'));
          for (const d of cands) if (d !== best) ns.link(best.node.id, d.node.id, { color: Lab.alpha(Lab.colors().violet, 0.5) });
          ns.pop(best.node.id, lost ? `PROMOTED · ${lost} writes lost` : 'PROMOTED · nothing lost', lost ? Lab.colors().err : Lab.colors().res, 2600);
          label();
        });
      }

      function setStep(i, step) {
        cfg = Object.assign({}, BASE, step.cfg);
        const pg = i === steps.length - 1;
        if (pg && userCfg) Object.assign(cfg, userCfg);
        build();
        const ui = Lab.ui;
        const save = (k, v, rebuild) => { cfg[k] = v; if (pg) { userCfg = userCfg || {}; userCfg[k] = v; } if (rebuild) build(); };
        const setLag = () => dbs.forEach((d) => (d.lagMs = d.i === 2 ? cfg.lag + cfg.slowLag : cfg.lag));
        for (const c of step.controls || []) {
          if (c === 'rps') ctx.controls.add(ui.slider({ label: 'Queries', min: 5, max: 120, value: cfg.rps, fmt: (v) => v + ' /s', onInput: (v) => save('rps', v) }));
          if (c === 'writeFrac') ctx.controls.add(ui.slider({ label: 'Share of writes', min: 0, max: 0.6, step: 0.05, value: cfg.writeFrac, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => save('writeFrac', v) }));
          if (c === 'replicas') ctx.controls.add(ui.seg({ label: 'Read replicas', value: cfg.replicas, options: [{ value: 0, label: 'None' }, { value: 1, label: '1' }, { value: 2, label: '2' }], onChange: (v) => save('replicas', v, true) }));
          if (c === 'lag') ctx.controls.add(ui.slider({ label: 'Replication delay', min: 5, max: 500, step: 5, value: cfg.lag, fmt: (v) => v + ' ms', onInput: (v) => { save('lag', v); setLag(); } }));
          if (c === 'slowLag') ctx.controls.add(ui.slider({ label: 'Extra delay on replica 2', min: 0, max: 2000, step: 50, value: cfg.slowLag, fmt: (v) => v + ' ms', onInput: (v) => { save('slowLag', v); setLag(); } }));
          if (c === 'ryw') ctx.controls.add(ui.toggle({ label: 'Read-your-writes routing', checked: cfg.ryw, onChange: (v) => save('ryw', v) }));
          if (c === 'sync') ctx.controls.add(ui.toggle({ label: 'Synchronous replication', checked: cfg.sync, onChange: (v) => save('sync', v) }));
          if (c === 'crash') ctx.controls.add(ui.button({ label: 'Crash the leader', primary: true, onClick: crashLeader }));
          if (c === 'restart') ctx.controls.add(ui.button({ label: 'Reset cluster', onClick: () => build() }));
        }
      }

      function drawLogPanel(c) {
        const col = Lab.colors();
        const x = 765, y = 30, w = 210, h = 385;
        D.rr(c, x, y, w, h, 12); c.fillStyle = col.surface; c.fill(); c.strokeStyle = col.line; c.lineWidth = 1; c.stroke();
        D.text(c, 'REPLICATION LOG', x + 14, y + 18, { size: 10.5, align: 'left', color: col.muted, weight: 700 });
        const head = Math.max(...dbs.map((d) => d.lsn), 1);
        const cells = 24;
        dbs.forEach((d, i) => {
          const ry = y + 50 + i * 110;
          const isL = d === leader;
          D.text(c, d.node.label, x + 14, ry, { size: 12.5, align: 'left', weight: 700, color: !d.alive ? col.err : isL ? col.hs : col.ink });
          const pos = isL ? d.lsn : d.applied;
          D.text(c, `LSN ${pos}`, x + w - 14, ry, { size: 11, align: 'right', mono: true, weight: 700, color: col.ink2 });
          // last `cells` log entries as boxes: filled if applied
          const cw = (w - 28) / cells;
          for (let k = 0; k < cells; k++) {
            const lsn = head - cells + 1 + k;
            if (lsn < 1) continue;
            const have = (isL ? d.lsn : d.applied) >= lsn && d.alive;
            D.rr(c, x + 14 + k * cw, ry + 14, cw - 2, 18, 3);
            c.fillStyle = have ? (isL ? col.hs : col.violet) : col.surface3; c.fill();
          }
          const behind = (leader.alive ? leader.lsn : head) - pos;
          D.text(c, !d.alive ? 'down' : isL ? 'source of truth' : behind > 0 ? `${behind} writes behind · ~${Lab.fmtMs(d.lagMs)}` : 'up to date', x + 14, ry + 46, { size: 10.5, align: 'left', mono: true, color: !d.alive ? col.err : behind > 3 ? col.warn : col.muted, weight: 600 });
        });
        if (failing) D.pill(c, 'detecting failure…', x + w / 2, y + h - 22, { size: 11, bg: col.err, color: '#fff', border: false });
        else if (counters.lostTotal) D.text(c, `lost in failover: ${counters.lostTotal}`, x + w / 2, y + h - 22, { size: 11, color: col.err, weight: 700, mono: true });
      }

      return {
        setStep,
        replay: () => build(),
        frame(dt, paused) {
          if (!ns) return;
          if (!paused) { ns.tick(dt); dbs.forEach((d) => d.st.sampleUtil(dt)); }
          const now = ns.now;
          const r = recR.stats(now), w = recW.stats(now);
          const staleRate = r.ok ? ((r.tagged.stale || 0) + (r.tagged.own || 0)) / r.ok : 0;
          ctx.metrics.set('read', Lab.fmtMs(r.p95), r.p95 > 600 ? 'bad' : r.p95 > 250 ? 'warn' : 'good');
          ctx.metrics.set('write', Lab.fmtMs(w.p95), w.p95 > 800 ? 'bad' : w.p95 > 300 ? 'warn' : '');
          ctx.metrics.set('stale', (staleRate * 100).toFixed(1) + '%', staleRate > 0.05 ? 'warn' : '');
          ctx.metrics.set('own', String(r.tagged.own || 0), r.tagged.own ? 'bad' : '');
          ctx.metrics.set('lost', String(counters.lostTotal), counters.lostTotal ? 'bad' : '');
          ctx.metrics.set('werr', (w.errRate * 100).toFixed(0) + '%', w.errRate > 0.01 ? 'bad' : '');
          recR.sample(now, { r: isFinite(r.p95) ? r.p95 : 0, w: isFinite(w.p95) ? w.p95 : 0, stale: staleRate * 100 });
          const col = Lab.colors();
          const c = cv.begin();
          ns.drawLinks(c); ns.drawPackets(c);
          D.node(c, ns.nodes.users, {}); D.node(c, ns.nodes.app, { active: ns.nodes.app.flash > 0.5 });
          for (const d of dbs) {
            D.node(c, d.node, { active: d.node.flash > 0.6, dead: !d.alive, accent: d === leader ? col.hs : col.violet });
            D.station(c, d.node, d.st, { queueDir: d.i === 1 ? -1 : 1 });
          }
          drawLogPanel(c);
          const S = recR.series;
          D.chart(c, 30, 438, 460, 132, [{ name: 'read p95', data: S.r || [], color: col.req }, { name: 'write p95', data: S.w || [], color: col.hs }], { title: 'LATENCY (ms)', points: 100 });
          D.chart(c, 510, 438, 460, 132, [{ name: 'stale reads %', data: S.stale || [], color: col.err }], { title: 'STALE READS', points: 100, fmt: (v) => Math.round(v) + '%' });
          ns.drawFx(c);
        },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
