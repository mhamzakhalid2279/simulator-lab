/* ==========================================================================
   Simulator Lab core: utilities, canvas, theme, simulation clock, RNG, widgets
   ========================================================================== */
(function () {
  'use strict';

  const Lab = (window.Lab = window.Lab || {});
  Lab.lessons = [];
  Lab.register = function (lesson) { Lab.lessons.push(lesson); };

  /* ---------------- small utils ---------------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  Object.assign(Lab, { clamp, lerp, ease, easeOut });

  Lab.el = function (tag, attrs, ...children) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'html') e.innerHTML = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
        else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return e;
  };

  Lab.fmtMs = function (ms) {
    if (ms == null || !isFinite(ms)) return '—';
    if (ms >= 10000) return (ms / 1000).toFixed(1) + ' s';
    if (ms >= 1000) return (ms / 1000).toFixed(2) + ' s';
    if (ms >= 100) return Math.round(ms) + ' ms';
    if (ms >= 10) return ms.toFixed(0) + ' ms';
    return ms.toFixed(1) + ' ms';
  };
  Lab.fmtNum = function (n) {
    if (n == null || !isFinite(n)) return '∞';
    const a = Math.abs(n);
    if (a >= 1e15) return n.toExponential(1).replace('e+', 'e');
    if (a >= 1e12) return (n / 1e12).toFixed(1) + 'T';
    if (a >= 1e9) return (n / 1e9).toFixed(1) + 'B';
    if (a >= 1e6) return (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e4) return (n / 1e3).toFixed(1) + 'k';
    if (a >= 100 || Number.isInteger(n)) return String(Math.round(n));
    return n.toFixed(1);
  };
  Lab.fmtDuration = function (seconds) {
    if (!isFinite(seconds)) return 'forever';
    if (seconds < 1e-6) return (seconds * 1e9).toFixed(0) + ' ns';
    if (seconds < 1e-3) return (seconds * 1e6).toFixed(0) + ' µs';
    if (seconds < 1) return (seconds * 1e3).toFixed(0) + ' ms';
    if (seconds < 60) return seconds.toFixed(1) + ' s';
    if (seconds < 3600) return (seconds / 60).toFixed(1) + ' min';
    if (seconds < 86400) return (seconds / 3600).toFixed(1) + ' h';
    if (seconds < 86400 * 365) return (seconds / 86400).toFixed(1) + ' days';
    const y = seconds / (86400 * 365);
    if (y < 1e6) return Lab.fmtNum(y) + ' years';
    return y.toExponential(1).replace('e+', 'e') + ' years';
  };

  Lab.percentile = function (arr, p) {
    if (!arr.length) return NaN;
    const s = arr.slice().sort((a, b) => a - b);
    const idx = clamp(Math.ceil((p / 100) * s.length) - 1, 0, s.length - 1);
    return s[idx];
  };

  /* ---------------- seeded RNG ---------------- */
  Lab.rng = function (seed) {
    let s = (seed >>> 0) || 1;
    const next = function () {
      s |= 0; s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      next,
      range: (a, b) => a + (b - a) * next(),
      int: (n) => Math.floor(next() * n),
      exp: (mean) => -Math.log(1 - next()) * mean,
      pick: (arr) => arr[Math.floor(next() * arr.length)],
      chance: (p) => next() < p,
    };
  };

  /** Zipf-distributed key sampler over keys 0..n-1 with exponent s. */
  Lab.Zipf = class {
    constructor(n, s) { this.set(n, s); }
    set(n, s) {
      this.n = n; this.s = s;
      const cdf = new Float64Array(n);
      let sum = 0;
      for (let i = 0; i < n; i++) { sum += 1 / Math.pow(i + 1, s); cdf[i] = sum; }
      for (let i = 0; i < n; i++) cdf[i] /= sum;
      this.cdf = cdf;
    }
    sample(r) {
      const u = r.next();
      let lo = 0, hi = this.n - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (this.cdf[mid] < u) lo = mid + 1; else hi = mid; }
      return lo;
    }
  };

  /* ---------------- discrete-event simulation clock ---------------- */
  class Heap {
    constructor() { this.a = []; this.seq = 0; }
    get size() { return this.a.length; }
    push(t, fn) {
      const a = this.a; const node = { t, fn, s: this.seq++ };
      a.push(node); let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (less(a[p], a[i])) break;
        [a[p], a[i]] = [a[i], a[p]]; i = p;
      }
      return node;
    }
    peek() { return this.a[0]; }
    pop() {
      const a = this.a; const top = a[0]; const last = a.pop();
      if (a.length) {
        a[0] = last; let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < a.length && less(a[l], a[m])) m = l;
          if (r < a.length && less(a[r], a[m])) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]]; i = m;
        }
      }
      return top;
    }
  }
  function less(x, y) { return x.t < y.t || (x.t === y.t && x.s < y.s); }

  /** Simulation clock with a priority queue of scheduled callbacks. Time unit: ms. */
  Lab.Sim = class {
    constructor() { this.reset(); }
    reset() { this.now = 0; this.heap = new Heap(); this.epoch = (this.epoch || 0) + 1; }
    at(t, fn) { const node = this.heap.push(Math.max(t, this.now), fn); return node; }
    after(dt, fn) { return this.at(this.now + dt, fn); }
    cancel(node) { if (node) node.fn = null; }
    advance(dt) {
      const target = this.now + dt;
      let guard = 0;
      while (this.heap.size && this.heap.peek().t <= target && guard++ < 200000) {
        const e = this.heap.pop();
        this.now = e.t;
        if (e.fn) e.fn();
      }
      this.now = target;
    }
  };

  /* ---------------- theme colors ---------------- */
  let colorCache = null;
  Lab.colors = function () {
    if (colorCache) return colorCache;
    const cs = getComputedStyle(document.documentElement);
    const g = (n) => cs.getPropertyValue(n).trim();
    colorCache = {
      bg: g('--bg'), grid: g('--bg-grid'), surface: g('--surface'), surface2: g('--surface-2'), surface3: g('--surface-3'),
      ink: g('--ink'), ink2: g('--ink-2'), muted: g('--muted'), line: g('--line'), line2: g('--line-2'),
      accent: g('--accent'), accentSoft: g('--accent-soft'), accentInk: g('--accent-ink'),
      req: g('--req'), res: g('--res'), hs: g('--hs'), err: g('--err'), warn: g('--warn'), violet: g('--violet'), pink: g('--pink'),
      node: g('--node'), nodeLine: g('--node-line'),
      dark: document.documentElement.getAttribute('data-theme') === 'dark',
    };
    return colorCache;
  };
  Lab.invalidateColors = function () { colorCache = null; };

  /** Mix a hex/rgb color with alpha. */
  Lab.alpha = function (color, a) {
    if (!color) return `rgba(0,0,0,${a})`;
    if (color[0] === '#') {
      let h = color.slice(1);
      if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      const n = parseInt(h, 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    }
    const m = color.match(/rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(',').map((x) => x.trim()); return `rgba(${p[0]},${p[1]},${p[2]},${a})`; }
    return color;
  };

  /* ---------------- canvas with a fixed world coordinate system ---------------- */
  Lab.Canvas = class {
    constructor(container, opts) {
      opts = opts || {};
      this.W = opts.w || 1000; this.H = opts.h || 580;
      this.grid = opts.grid !== false;
      this.el = document.createElement('canvas');
      container.appendChild(this.el);
      this.ctx = this.el.getContext('2d');
      this.dpr = 1; this.cw = 1; this.ch = 1; this.scale = 1; this.ox = 0; this.oy = 0;
      this.resize = this.resize.bind(this);
      this.ro = new ResizeObserver(this.resize);
      this.ro.observe(container);
      this.container = container;
      this.resize();
    }
    resize() {
      const r = this.container.getBoundingClientRect();
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.cw = Math.max(1, r.width); this.ch = Math.max(1, r.height);
      this.el.width = Math.round(this.cw * this.dpr);
      this.el.height = Math.round(this.ch * this.dpr);
      this.scale = Math.min(this.cw / this.W, this.ch / this.H);
      this.ox = (this.cw - this.W * this.scale) / 2;
      this.oy = (this.ch - this.H * this.scale) / 2;
      this.dirty = true;
    }
    /** Clear, draw background, and set the world transform. Returns the 2D context. */
    begin() {
      const c = this.ctx, col = Lab.colors();
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.fillStyle = col.surface2;
      c.fillRect(0, 0, this.cw, this.ch);
      if (this.grid) {
        const step = 26 * this.scale;
        if (step > 6) {
          c.fillStyle = col.grid;
          const sx = ((this.ox % step) + step) % step, sy = ((this.oy % step) + step) % step;
          for (let x = sx; x < this.cw; x += step)
            for (let y = sy; y < this.ch; y += step) c.fillRect(x - 1, y - 1, 2, 2);
        }
      }
      c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * this.ox, this.dpr * this.oy);
      return c;
    }
    toWorld(clientX, clientY) {
      const r = this.el.getBoundingClientRect();
      return { x: (clientX - r.left - this.ox) / this.scale, y: (clientY - r.top - this.oy) / this.scale };
    }
    destroy() { this.ro.disconnect(); this.el.remove(); }
  };

  /* ---------------- drawing helpers ---------------- */
  const D = (Lab.draw = {});
  D.rr = function (c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  };
  // fonts are resolved once (getComputedStyle is costly in hot loops)
  let FONT = null, MONO = null;
  function fonts() {
    if (!FONT) {
      const cs = getComputedStyle(document.documentElement);
      FONT = cs.getPropertyValue('--font').trim() || 'sans-serif';
      MONO = cs.getPropertyValue('--mono').trim() || 'monospace';
    }
  }
  D.font = function (size, weight, mono) { fonts(); return `${weight || 500} ${size}px ${mono ? MONO : FONT}`; };
  D.text = function (c, str, x, y, o) {
    o = o || {};
    c.font = D.font(o.size || 13, o.weight, o.mono);
    c.fillStyle = o.color || Lab.colors().ink;
    c.textAlign = o.align || 'center';
    c.textBaseline = o.baseline || 'middle';
    c.fillText(str, x, y);
  };
  /** Rounded label pill centered at (x, y). */
  D.pill = function (c, str, x, y, o) {
    o = o || {};
    const col = Lab.colors();
    c.font = D.font(o.size || 11.5, o.weight || 600, o.mono !== false);
    const w = c.measureText(str).width + (o.padX || 9) * 2;
    const h = o.h || (o.size || 11.5) + 10;
    const px = o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2;
    D.rr(c, px, y - h / 2, w, h, o.r != null ? o.r : h / 2);
    c.fillStyle = o.bg || col.surface;
    c.fill();
    if (o.border !== false) { c.strokeStyle = o.border || col.line2; c.lineWidth = 1; c.stroke(); }
    c.fillStyle = o.color || col.ink;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(str, px + w / 2, y + 0.5);
    return w;
  };
  D.line = function (c, x1, y1, x2, y2, color, width, dash) {
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
    c.strokeStyle = color; c.lineWidth = width || 1.5;
    c.setLineDash(dash || []); c.stroke(); c.setLineDash([]);
  };
  D.circle = function (c, x, y, r, fill, stroke, lw) {
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1.5; c.stroke(); }
  };

  /** Icons drawn in a 32x32 box centered at (x, y). */
  D.icon = function (c, kind, x, y, s, color) {
    const col = Lab.colors();
    color = color || col.ink2;
    s = (s || 32) / 32;
    c.save(); c.translate(x, y); c.scale(s, s);
    c.strokeStyle = color; c.fillStyle = color; c.lineWidth = 2; c.lineJoin = 'round'; c.lineCap = 'round';
    switch (kind) {
      case 'laptop':
        D.rr(c, -11, -9, 22, 14, 2); c.stroke();
        c.beginPath(); c.moveTo(-15, 9); c.lineTo(15, 9); c.stroke();
        break;
      case 'users':
        D.circle(c, -6, -5, 4.2, null, color, 2); D.circle(c, 7, -6, 3.4, null, color, 2);
        c.beginPath(); c.arc(-6, 10, 8, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
        c.beginPath(); c.arc(7, 7, 6, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
        break;
      case 'server':
        for (let i = 0; i < 3; i++) { D.rr(c, -11, -12 + i * 8.5, 22, 7, 2); c.stroke(); D.circle(c, -6.5, -8.5 + i * 8.5, 1.2, color); }
        break;
      case 'db':
        c.beginPath(); c.ellipse(0, -9, 10, 3.6, 0, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.moveTo(-10, -9); c.lineTo(-10, 9); c.ellipse(0, 9, 10, 3.6, 0, Math.PI, 0, true); c.lineTo(10, -9); c.stroke();
        c.beginPath(); c.ellipse(0, 0, 10, 3.6, 0, 0, Math.PI); c.stroke();
        break;
      case 'lb':
        D.circle(c, -9, 0, 3, color); D.circle(c, 9, -9, 3, color); D.circle(c, 9, 0, 3, color); D.circle(c, 9, 9, 3, color);
        c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, -8); c.moveTo(-6, 0); c.lineTo(6, 0); c.moveTo(-6, 0); c.lineTo(6, 8); c.stroke();
        break;
      case 'cache':
        c.beginPath(); c.moveTo(3, -13); c.lineTo(-7, 2); c.lineTo(0, 2); c.lineTo(-3, 13); c.lineTo(8, -3); c.lineTo(1, -3); c.closePath(); c.stroke();
        break;
      case 'dns':
        D.circle(c, 0, 0, 11, null, color, 2);
        c.beginPath(); c.ellipse(0, 0, 4.5, 11, 0, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.moveTo(-11, 0); c.lineTo(11, 0); c.stroke();
        break;
      case 'shield':
        c.beginPath(); c.moveTo(0, -12); c.lineTo(10, -8); c.lineTo(9, 3); c.quadraticCurveTo(6, 10, 0, 13); c.quadraticCurveTo(-6, 10, -9, 3); c.lineTo(-10, -8); c.closePath(); c.stroke();
        c.beginPath(); c.moveTo(-4, 0); c.lineTo(-1, 3.5); c.lineTo(5, -3.5); c.stroke();
        break;
      case 'bot':
        D.rr(c, -10, -7, 20, 16, 4); c.stroke();
        D.circle(c, -4, 1, 2, color); D.circle(c, 4, 1, 2, color);
        c.beginPath(); c.moveTo(0, -7); c.lineTo(0, -12); c.stroke(); D.circle(c, 0, -13, 1.8, color);
        break;
      case 'phone':
        D.rr(c, -7, -12, 14, 24, 3); c.stroke(); c.beginPath(); c.moveTo(-2, 8); c.lineTo(2, 8); c.stroke();
        break;
      default:
        D.rr(c, -10, -10, 20, 20, 4); c.stroke();
    }
    c.restore();
  };

  /** A node card: rounded box with icon, label below. */
  D.node = function (c, n, o) {
    o = o || {};
    const col = Lab.colors();
    const w = n.w || 84, h = n.h || 70;
    const x = n.x - w / 2, y = n.y - h / 2;
    const accent = o.accent || n.color || col.accent;
    c.save();
    if (o.dead) c.globalAlpha = 0.45;
    // shadow
    c.fillStyle = Lab.alpha('#000000', col.dark ? 0.35 : 0.07);
    D.rr(c, x, y + 4, w, h, 14); c.fill();
    D.rr(c, x, y, w, h, 14);
    c.fillStyle = col.node; c.fill();
    c.lineWidth = o.active ? 2.5 : 1.5;
    c.strokeStyle = o.active ? accent : o.danger ? col.err : col.nodeLine;
    c.stroke();
    // top accent stripe
    c.save(); D.rr(c, x, y, w, h, 14); c.clip();
    c.fillStyle = Lab.alpha(accent, 0.13); c.fillRect(x, y, w, 6);
    c.restore();
    D.icon(c, n.icon || 'server', n.x, n.y - (n.sub ? 6 : 2), o.iconSize || 30, o.danger ? col.err : accent);
    if (n.sub) D.text(c, n.sub, n.x, y + h - (n.subPad || 12), { size: 10.5, color: col.muted, weight: 600, mono: true });
    if (n.label && !o.noLabel) D.text(c, n.label, n.x, y + h + 13, { size: 12.5, weight: 650, color: col.ink });
    c.restore();
  };

  /** Simple line chart on a canvas inside rect (x, y, w, h). */
  D.chart = function (c, x, y, w, h, series, o) {
    o = o || {};
    const col = Lab.colors();
    D.rr(c, x, y, w, h, 10);
    c.fillStyle = Lab.alpha(col.surface, 0.92); c.fill();
    c.strokeStyle = col.line; c.lineWidth = 1; c.stroke();
    const pad = { l: 40, r: 10, t: 22, b: 16 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    let ymax = o.yMax || 0;
    if (!o.yMax) for (const s of series) for (const v of s.data) if (isFinite(v) && v > ymax) ymax = v;
    ymax = niceMax(ymax || 1);
    // axis lines
    c.strokeStyle = col.line; c.lineWidth = 1;
    for (let i = 0; i <= 2; i++) {
      const yy = y + pad.t + ih - (ih * i) / 2;
      D.line(c, x + pad.l, yy, x + w - pad.r, yy, col.line, 1, i === 0 ? null : [3, 4]);
      D.text(c, (o.fmt || Lab.fmtNum)((ymax * i) / 2), x + pad.l - 6, yy, { size: 9.5, align: 'right', color: col.muted, mono: true });
    }
    if (o.title) D.text(c, o.title, x + 10, y + 11, { size: 10.5, align: 'left', color: col.muted, weight: 700 });
    // legend
    let lx = x + w - 10;
    c.font = D.font(10, 600);
    for (let i = series.length - 1; i >= 0; i--) {
      const s = series[i]; if (!s.name) continue;
      const tw = c.measureText(s.name).width;
      D.text(c, s.name, lx, y + 11, { size: 10, align: 'right', color: col.ink2, weight: 600 });
      D.circle(c, lx - tw - 7, y + 11, 3.5, s.color);
      lx -= tw + 22;
    }
    const n = o.points || Math.max(...series.map((s) => s.data.length), 2);
    for (const s of series) {
      if (!s.data.length) continue;
      c.beginPath();
      let started = false;
      for (let i = 0; i < s.data.length; i++) {
        const v = s.data[i];
        if (!isFinite(v)) { started = false; continue; }
        const px = x + pad.l + (iw * (i + (n - s.data.length))) / (n - 1);
        const py = y + pad.t + ih - (ih * clamp(v, 0, ymax)) / ymax;
        if (!started) { c.moveTo(px, py); started = true; } else c.lineTo(px, py);
      }
      c.strokeStyle = s.color; c.lineWidth = s.width || 2; c.lineJoin = 'round';
      c.setLineDash(s.dash || []); c.stroke(); c.setLineDash([]);
    }
    if (o.limit != null && o.limit <= ymax) {
      const py = y + pad.t + ih - (ih * o.limit) / ymax;
      D.line(c, x + pad.l, py, x + w - pad.r, py, col.err, 1, [5, 4]);
      if (o.limitLabel) D.text(c, o.limitLabel, x + pad.l + 4, py - 7 < y + pad.t ? py + 8 : py - 7, { size: 9.5, align: 'left', color: col.err, weight: 700 });
    }
  };
  function niceMax(v) {
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const m = v / p;
    const nm = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
    return nm * p;
  }
  Lab.niceMax = niceMax;

  /* ---------------- UI widgets (DOM) ---------------- */
  const el = Lab.el;
  const ui = (Lab.ui = {});
  ui.slider = function (o) {
    const fmt = o.fmt || ((v) => String(v));
    const val = el('span', { class: 'val' }, fmt(o.value));
    const input = el('input', { type: 'range', min: o.min, max: o.max, step: o.step || 1, value: o.value, 'aria-label': o.label });
    input.addEventListener('input', () => { const v = parseFloat(input.value); val.textContent = fmt(v); o.onInput && o.onInput(v); });
    const wrap = el('div', { class: 'ctl' }, el('label', null, el('span', null, o.label), val), input);
    return { el: wrap, input, set(v) { input.value = v; val.textContent = fmt(v); }, get: () => parseFloat(input.value) };
  };
  ui.seg = function (o) {
    const btns = [];
    const box = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': o.label || '' });
    let cur = o.value;
    for (const opt of o.options) {
      const b = el('button', { type: 'button', role: 'radio', title: opt.title || '' }, opt.label);
      b.addEventListener('click', () => { api.set(opt.value); o.onChange && o.onChange(opt.value); });
      b._v = opt.value; btns.push(b); box.appendChild(b);
    }
    const wrap = el('div', { class: 'ctl' }, o.label ? el('div', { class: 'ctl-label' }, el('span', null, o.label)) : null, box);
    const api = {
      el: wrap,
      set(v) { cur = v; for (const b of btns) { const on = b._v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); } },
      get: () => cur,
    };
    api.set(cur);
    return api;
  };
  ui.toggle = function (o) {
    const input = el('input', { type: 'checkbox' });
    input.checked = !!o.checked;
    input.addEventListener('change', () => o.onChange && o.onChange(input.checked));
    const wrap = el('label', { class: 'toggle' }, el('span', null, o.label), input);
    return { el: wrap, set(v) { input.checked = !!v; }, get: () => input.checked };
  };
  ui.button = function (o) {
    const b = el('button', { type: 'button', class: 'btn small' + (o.primary ? ' primary' : '') }, o.label);
    b.addEventListener('click', o.onClick);
    return { el: b };
  };
  ui.row = (...items) => ({ el: el('div', { class: 'ctl-row' }, items.map((i) => i.el || i)) });
  ui.note = (html) => ({ el: el('div', { class: 'ctl-note', html }) });

  /** Pseudocode block with line highlighting. Lines are plain strings; '#' starts a comment. */
  Lab.codeBlock = function (lines) {
    const kw = /\b(function|for|while|if|else|return|to|in|each|do|swap|and|or|not|break|until|repeat|let|then|from|down)\b/g;
    const pre = el('pre', { class: 'code' });
    const rows = [];
    lines.forEach((ln) => {
      let code = ln, cm = '';
      const ci = ln.indexOf('#');
      if (ci >= 0) { code = ln.slice(0, ci); cm = ln.slice(ci); }
      let html = escapeHtml(code).replace(kw, '<span class="kw">$1</span>').replace(/(\w+)(?=\()/g, '<span class="fn">$1</span>');
      if (cm) html += `<span class="cm">${escapeHtml(cm)}</span>`;
      const row = el('span', { class: 'ln', html: html || ' ' });
      rows.push(row); pre.appendChild(row);
    });
    let cur = -1;
    return {
      el: pre,
      highlight(i) {
        if (i === cur) return;
        if (rows[cur]) rows[cur].classList.remove('hl');
        cur = i;
        if (rows[i]) rows[i].classList.add('hl');
      },
    };
  };
  function escapeHtml(s) { return s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }
  Lab.escapeHtml = escapeHtml;

  /** Counter rows with optional proportional bars. */
  Lab.counters = function (rows) {
    const box = el('div', { class: 'counters' });
    const map = {};
    for (const r of rows) {
      const v = el('span', { class: 'c-val' }, '0');
      const bar = el('i', { style: { width: '0%', background: r.color || 'var(--accent)' } });
      const row = el('div', { class: 'counter-row' },
        el('span', { class: 'c-name' }, r.color ? el('span', { class: 'legend-dot', style: { background: r.color } }) : null, r.name, r.sub ? el('small', null, r.sub) : null),
        v, r.bar === false ? null : el('div', { class: 'counter-bar' }, bar));
      box.appendChild(row);
      map[r.id] = { v, bar, row };
    }
    return {
      el: box,
      set(id, value, frac, text) {
        const m = map[id]; if (!m) return;
        m.v.textContent = text != null ? text : Lab.fmtNum(value);
        if (frac != null) m.bar.style.width = clamp(frac * 100, 0, 100) + '%';
      },
      show(id, on) { if (map[id]) map[id].row.style.display = on ? '' : 'none'; },
    };
  };

  /* ---------------- trace player (for step-through algorithm visualizers) ---------------- */
  /**
   * Plays back an array of frames. Frames are recorded ahead of time so the user can scrub
   * forward and backward. `onFrame(frame, index)` renders.
   */
  Lab.TracePlayer = class {
    constructor(opts) {
      this.frames = []; this.i = 0; this.playing = false; this.acc = 0;
      this.speed = opts.speed || 8; // frames per second
      this.onFrame = opts.onFrame; this.onEnd = opts.onEnd;
      this.loop = !!opts.loop;
      const L = Lab.el;
      this.playBtn = L('button', { class: 'icon-btn', title: 'Play / pause (P)', 'aria-label': 'Play or pause' });
      this.prevBtn = L('button', { class: 'icon-btn', title: 'Step back (,)', 'aria-label': 'Step back', html: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
      this.nextBtn = L('button', { class: 'icon-btn', title: 'Step forward (.)', 'aria-label': 'Step forward', html: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
      this.resetBtn = L('button', { class: 'icon-btn', title: 'Restart', 'aria-label': 'Restart', html: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
      this.scrub = L('input', { type: 'range', class: 'scrub', min: 0, max: 0, value: 0, 'aria-label': 'Scrub through the run' });
      this.pos = L('span', { class: 'pos' }, '0 / 0');
      this.speedSel = Lab.ui.seg({ options: [{ value: 0.5, label: '½×' }, { value: 1, label: '1×' }, { value: 2, label: '2×' }, { value: 4, label: '4×' }], value: 1, onChange: (v) => (this.mult = v) });
      this.mult = 1;
      this.speedSel.el.style.minWidth = '150px';
      this.el = L('div', { class: 'player' }, this.resetBtn, this.prevBtn, this.playBtn, this.nextBtn, this.scrub, this.pos, this.speedSel.el);
      this.playBtn.addEventListener('click', () => this.toggle());
      this.prevBtn.addEventListener('click', () => { this.pause(); this.go(this.i - 1); });
      this.nextBtn.addEventListener('click', () => { this.pause(); this.go(this.i + 1); });
      this.resetBtn.addEventListener('click', () => { this.go(0); this.play(); });
      this.scrub.addEventListener('input', () => { this.pause(); this.go(+this.scrub.value); });
      this.updateBtn();
    }
    load(frames, autoplay) {
      this.frames = frames; this.scrub.max = Math.max(0, frames.length - 1);
      this.go(0);
      if (autoplay) this.play(); else this.pause();
    }
    go(i) {
      if (!this.frames.length) return;
      this.i = clamp(i, 0, this.frames.length - 1);
      this.scrub.value = this.i;
      this.pos.textContent = `${this.i + 1} / ${this.frames.length}`;
      this.onFrame(this.frames[this.i], this.i);
    }
    play() { if (this.i >= this.frames.length - 1) this.go(0); this.playing = true; this.updateBtn(); }
    pause() { this.playing = false; this.updateBtn(); }
    toggle() { this.playing ? this.pause() : this.play(); }
    updateBtn() {
      this.playBtn.innerHTML = this.playing
        ? '<svg viewBox="0 0 24 24" width="16" height="16"><rect x="6.5" y="5" width="3.6" height="14" rx="1" fill="currentColor"/><rect x="13.9" y="5" width="3.6" height="14" rx="1" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>';
      this.playBtn.classList.toggle('active', this.playing);
    }
    tick(dt) {
      if (!this.playing || !this.frames.length) return;
      this.acc += dt * this.speed * this.mult;
      let moved = false;
      while (this.acc >= 1) {
        this.acc -= 1;
        if (this.i < this.frames.length - 1) { this.i++; moved = true; }
        else { this.acc = 0; this.pause(); if (this.onEnd) this.onEnd(); break; }
      }
      if (moved) this.go(this.i);
    }
  };
})();
