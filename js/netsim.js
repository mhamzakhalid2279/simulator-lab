/* ==========================================================================
   NetSim: a tiny discrete-event network simulator with animated packets.
   Time unit is the simulated millisecond. `speed` maps real seconds to sim ms:
   simMs = realSeconds * 1000 * speed  (speed 0.25 = quarter-speed slow motion).
   ========================================================================== */
(function () {
  'use strict';
  const D = Lab.draw;

  Lab.NetSim = class {
    constructor(opts) {
      opts = opts || {};
      this.sim = new Lab.Sim();
      this.nodes = {};
      this.links = [];
      this.packets = [];
      this.speed = opts.speed || 1;
      this.rng = Lab.rng(opts.seed || 7);
      this.maxPackets = opts.maxPackets || 500;
      this.fx = []; // transient effects (bursts, floating labels)
    }
    get now() { return this.sim.now; }
    node(n) { n.flash = 0; this.nodes[n.id] = n; return n; }
    link(a, b, o) { const l = Object.assign({ a, b }, o || {}); this.links.push(l); return l; }
    clear() { this.nodes = {}; this.links = []; this.packets = []; this.fx = []; }
    reset() { this.sim.reset(); this.packets = []; this.fx = []; }

    /** Send a packet from node a to node b, taking `ms` of simulated time. */
    send(a, b, ms, kind, done, o) {
      o = o || {};
      const p = { a: this.nodes[a], b: this.nodes[b], t0: this.sim.now, dur: Math.max(ms, 0.01), kind, label: o.label, color: o.color, size: o.size || 5.5, lane: o.lane };
      if (!p.a || !p.b) { console.warn('bad link', a, b); return; }
      if (this.packets.length < this.maxPackets || o.force) this.packets.push(p);
      const epoch = this.sim.epoch;
      this.sim.after(p.dur, () => {
        p.dead = true;
        if (o.flash !== false && p.b) p.b.flash = 1;
        if (done && this.sim.epoch === epoch) done();
      });
      return p;
    }
    /** Floating label that rises and fades at a node (e.g. "429", "HIT"). */
    pop(nodeId, text, color, life) {
      const n = this.nodes[nodeId]; if (!n) return;
      // One label at a time per node and text: overlapping copies are unreadable.
      const now = performance.now();
      if (this.fx.some((f) => f.x0 === n.x && f.y0 === n.y && f.text === text && now - f.t0 < 450)) return;
      if (this.fx.length > 60) this.fx.shift();
      this.fx.push({ x0: n.x, y0: n.y, x: n.x + (this.rng.next() - 0.5) * 30, y: n.y - (n.h || 70) / 2 - 6, text, color, t0: performance.now(), life: life || 900 });
    }
    tick(dtReal) {
      this.sim.advance(dtReal * 1000 * this.speed);
      if (this.packets.length) this.packets = this.packets.filter((p) => !p.dead);
      for (const id in this.nodes) { const n = this.nodes[id]; if (n.flash > 0) n.flash = Math.max(0, n.flash - dtReal * 3); }
    }

    drawLinks(c) {
      const col = Lab.colors();
      for (const l of this.links) {
        const a = this.nodes[l.a], b = this.nodes[l.b];
        if (!a || !b || l.hidden) continue;
        D.line(c, a.x, a.y, b.x, b.y, l.color || col.line2, l.width || 2, l.dash || [6, 6]);
        if (l.label) {
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          D.pill(c, l.label, mx, my + (l.labelDy || 0), { size: 10.5, color: col.muted, bg: col.surface });
        }
      }
    }
    packetPos(p) {
      const t = Lab.clamp((this.sim.now - p.t0) / p.dur, 0, 1);
      const a = p.a, b = p.b;
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      // requests and responses travel on parallel lanes so they don't overlap
      const lane = p.lane != null ? p.lane : p.kind === 'res' || p.kind === 'err' ? -5 : p.kind === 'hs' ? 0 : 5;
      const nx = (-dy / len) * lane, ny = (dx / len) * lane;
      return { x: a.x + dx * t + nx, y: a.y + dy * t + ny, t, dx: dx / len, dy: dy / len };
    }
    drawPackets(c) {
      const col = Lab.colors();
      const colorOf = (p) => p.color || (p.kind === 'req' ? col.req : p.kind === 'res' ? col.res : p.kind === 'hs' ? col.hs : p.kind === 'err' ? col.err : col.accent);
      for (const p of this.packets) {
        const pos = this.packetPos(p);
        const color = colorOf(p);
        // trail
        c.beginPath();
        c.moveTo(pos.x - pos.dx * 16, pos.y - pos.dy * 16);
        c.lineTo(pos.x, pos.y);
        const g = c.createLinearGradient(pos.x - pos.dx * 16, pos.y - pos.dy * 16, pos.x, pos.y);
        g.addColorStop(0, Lab.alpha(color, 0)); g.addColorStop(1, Lab.alpha(color, 0.55));
        c.strokeStyle = g; c.lineWidth = p.size * 1.2; c.lineCap = 'round'; c.stroke();
        D.circle(c, pos.x, pos.y, p.size, color, col.surface, 1.5);
        if (p.label) D.pill(c, p.label, pos.x, pos.y - 17, { size: 10.5, bg: color, color: '#fff', border: false });
      }
    }
    drawFx(c) {
      const now = performance.now();
      this.fx = this.fx.filter((f) => now - f.t0 < f.life);
      for (const f of this.fx) {
        const t = (now - f.t0) / f.life;
        c.globalAlpha = 1 - t;
        D.text(c, f.text, f.x, f.y - t * 26, { size: 12, weight: 800, color: f.color, mono: true });
        c.globalAlpha = 1;
      }
    }
  };

  /**
   * A queueing station: `workers` parallel slots, a FIFO queue of `queueCap`,
   * and a service-time function returning ms. submit(job, done(ok, reason)).
   */
  Lab.Station = class {
    constructor(sim, o) {
      this.sim = sim; // Lab.Sim
      this.workers = o.workers || 1;
      this.queueCap = o.queueCap != null ? o.queueCap : 50;
      this.service = o.service || (() => 100);
      this.timeout = o.timeout || Infinity; // max time a job may wait in queue
      this.queue = []; this.inflight = new Set();
      this.alive = true;
      this.served = 0; this.dropped = 0;
      this.util = 0; // smoothed utilization 0..1
      this.busyAcc = 0; this.lastT = 0;
    }
    get busy() { return this.inflight.size; }
    get load() { return this.inflight.size + this.queue.length; }
    submit(job, done) {
      if (!this.alive) { done(false, 'down'); return; }
      if (this.inflight.size < this.workers) this._start(job, done);
      else if (this.queue.length < this.queueCap) this.queue.push({ job, done, t: this.sim.now });
      else { this.dropped++; done(false, 'full'); }
    }
    _start(job, done) {
      const ms = this.service(job);
      const rec = { job, done };
      rec.timer = this.sim.after(ms, () => {
        this.inflight.delete(rec);
        this.served++;
        done(true);
        this._pull();
      });
      this.inflight.add(rec);
    }
    _pull() {
      while (this.inflight.size < this.workers && this.queue.length) {
        const q = this.queue.shift();
        if (this.sim.now - q.t > this.timeout) { this.dropped++; q.done(false, 'timeout'); continue; }
        this._start(q.job, q.done);
      }
    }
    setWorkers(n) { this.workers = n; this._pull(); }
    kill() {
      this.alive = false;
      for (const r of this.inflight) { this.sim.cancel(r.timer); r.done(false, 'down'); }
      this.inflight.clear();
      const q = this.queue; this.queue = [];
      for (const x of q) x.done(false, 'down');
    }
    revive() { this.alive = true; }
    sampleUtil(dtReal) {
      const u = this.alive ? this.inflight.size / this.workers : 0;
      const k = Math.min(1, dtReal * 3);
      this.util += (u - this.util) * k;
    }
  };

  /** Rolling latency / throughput / error recorder plus a time series for charts. */
  Lab.Recorder = class {
    constructor(o) {
      o = o || {};
      this.window = o.window || 4000; // ms
      this.sampleEvery = o.sampleEvery || 250;
      this.maxPoints = o.maxPoints || 120;
      this.reset();
    }
    reset() { this.events = []; this.series = {}; this.nextSample = 0; this.total = 0; this.totalErr = 0; this.started = null; }
    record(t, latency, ok, tag) {
      if (this.started == null) this.started = t;
      this.events.push({ t, latency, ok, tag });
      this.total++; if (!ok) this.totalErr++;
    }
    prune(now) {
      const cut = now - this.window;
      let i = 0; while (i < this.events.length && this.events[i].t < cut) i++;
      if (i) this.events.splice(0, i);
    }
    stats(now) {
      this.prune(now);
      const okLat = [];
      let err = 0, tagged = {};
      for (const e of this.events) {
        if (e.ok) okLat.push(e.latency); else err++;
        if (e.tag) tagged[e.tag] = (tagged[e.tag] || 0) + 1;
      }
      const span = Math.min(this.window, Math.max(1, now - (this.started == null ? now : this.started)));
      const n = this.events.length;
      return {
        p50: Lab.percentile(okLat, 50), p95: Lab.percentile(okLat, 95), p99: Lab.percentile(okLat, 99),
        rps: (okLat.length / span) * 1000, errRate: n ? err / n : 0, count: n, ok: okLat.length, err, tagged,
      };
    }
    /** Call each frame; pushes values into named series at a fixed sim-time interval. */
    sample(now, values) {
      if (now < this.nextSample) return false;
      this.nextSample = now + this.sampleEvery;
      for (const k in values) {
        const s = (this.series[k] = this.series[k] || []);
        s.push(values[k]);
        if (s.length > this.maxPoints) s.shift();
      }
      return true;
    }
  };

  /** Draw worker slots and the queue for a station beneath/beside a node. */
  Lab.draw.station = function (c, n, st, o) {
    o = o || {};
    const col = Lab.colors();
    const w = n.w || 84, h = n.h || 70;
    const slotW = Math.min(12, (w - 14) / Math.max(st.workers, 1) - 3);
    const totalW = st.workers * (slotW + 3) - 3;
    let x = n.x - totalW / 2;
    const y = n.y + h / 2 - 9;
    for (let i = 0; i < st.workers; i++) {
      D.rr(c, x, y - 3, slotW, 6, 2);
      c.fillStyle = !st.alive ? col.line : i < st.busy ? (o.color || col.accent) : col.surface3;
      c.fill();
      x += slotW + 3;
    }
    // queue: dots extending to the side
    const q = st.queue.length;
    if (q > 0) {
      const dir = o.queueDir || -1; // -1 = left of node
      const cap = Math.min(q, o.maxDots || 24);
      const qx0 = n.x + dir * (w / 2 + 12);
      for (let i = 0; i < cap; i++) {
        const col_ = i % 6, row = Math.floor(i / 6);
        D.circle(c, qx0 + dir * col_ * 9, n.y - 14 + row * 9, 3.3, q > st.queueCap * 0.7 ? col.err : col.warn);
      }
      D.text(c, `queue ${q}`, qx0 + dir * 22, Math.max(n.y + 26, n.y - 14 + Math.ceil(cap / 6) * 9 + 6), { size: 10, color: q > st.queueCap * 0.7 ? col.err : col.warn, weight: 700, mono: true, align: 'center' });
    }
    if (o.util !== false) {
      // utilization bar above node
      const bw = w - 16, bx = n.x - bw / 2, by = n.y - h / 2 - 9;
      D.rr(c, bx, by, bw, 4, 2); c.fillStyle = col.surface3; c.fill();
      const u = Lab.clamp(st.util, 0, 1);
      D.rr(c, bx, by, Math.max(2, bw * u), 4, 2); c.fillStyle = u > 0.9 ? col.err : u > 0.7 ? col.warn : col.res; c.fill();
    }
    if (!st.alive) {
      c.strokeStyle = col.err; c.lineWidth = 3;
      D.line(c, n.x - 16, n.y - 16, n.x + 16, n.y + 16, col.err, 4);
      D.line(c, n.x + 16, n.y - 16, n.x - 16, n.y + 16, col.err, 4);
    }
  };
})();
