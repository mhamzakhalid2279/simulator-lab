/* ==========================================================================
   Simulator Lab shell: routing, home, lesson layout, stepper, search, progress
   ========================================================================== */
(function () {
  'use strict';
  const el = Lab.el;
  const $ = (s) => document.querySelector(s);
  const app = $('#app');

  const TRACKS = {
    systems: { name: 'Systems', blurb: 'Watch real traffic flow through servers, queues, caches and limiters. Every number on screen comes from a running discrete-event simulation.' },
    algorithms: { name: 'Algorithms', blurb: 'Step through algorithms one operation at a time. Scrub forward and back, count the work, and see why growth rates matter.' },
  };
  const ORDER = ['systems', 'algorithms'];
  const lessons = () => ORDER.flatMap((t) => Lab.lessons.filter((l) => l.track === t));
  const byId = (id) => Lab.lessons.find((l) => l.id === id);

  /* ---------------- progress ---------------- */
  const PKEY = 'sf-progress';
  let progress = {};
  try { progress = JSON.parse(localStorage.getItem(PKEY) || '{}') || {}; } catch (e) { progress = {}; }
  function markVisited(id, stepIdx) {
    const prev = progress[id] == null ? -1 : progress[id];
    if (stepIdx > prev) { progress[id] = stepIdx; try { localStorage.setItem(PKEY, JSON.stringify(progress)); } catch (e) {} }
  }
  const visited = (id) => (progress[id] == null ? -1 : progress[id]);
  const pct = (l) => Math.round(((visited(l.id) + 1) / l.steps.length) * 100);

  /* ---------------- theme ---------------- */
  $('#themeBtn').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('sf-theme', next); } catch (e) {}
    Lab.invalidateColors();
  });

  /* ---------------- toast ---------------- */
  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }
  Lab.toast = toast;

  /* ---------------- drawer ---------------- */
  const drawer = $('#drawer'), backdrop = $('#drawerBackdrop');
  function openDrawer() { renderDrawer(); drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false'); backdrop.hidden = false; }
  function closeDrawer() { drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); backdrop.hidden = true; }
  $('#menuBtn').addEventListener('click', openDrawer);
  $('#drawerClose').addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);
  function renderDrawer() {
    const body = $('#drawerBody'); body.innerHTML = '';
    const all = lessons();
    $('#drawerCount').textContent = `${all.length} lessons`;
    const cur = currentLessonId;
    for (const t of ORDER) {
      const list = all.filter((l) => l.track === t);
      const box = el('div', { class: 'drawer-track' }, el('h4', null, TRACKS[t].name));
      let lastSection = null;
      list.forEach((l, i) => {
        if (l.section !== lastSection) { box.appendChild(el('div', { class: 'drawer-section' }, l.section)); lastSection = l.section; }
        const p = pct(l);
        box.appendChild(el('a', { class: 'drawer-link' + (l.id === cur ? ' current' : ''), href: `#${l.id}-1`, onclick: closeDrawer },
          el('span', { class: 'num' }, String(i + 1).padStart(2, '0')), l.title,
          el('span', { class: 'prog' + (p === 100 ? ' done' : '') }, p === 100 ? '✓' : p ? p + '%' : '')));
      });
      body.appendChild(box);
    }
  }

  /* ---------------- search ---------------- */
  const modal = $('#searchModal'), sInput = $('#searchInput'), sResults = $('#searchResults');
  let sSel = 0, sItems = [];
  function openSearch() { modal.hidden = false; sInput.value = ''; runSearch(); setTimeout(() => sInput.focus(), 10); }
  function closeSearch() { modal.hidden = true; }
  $('#searchBtn').addEventListener('click', openSearch);
  modal.addEventListener('mousedown', (e) => { if (e.target === modal) closeSearch(); });
  function buildIndex() {
    const idx = [];
    for (const l of lessons()) {
      idx.push({ kind: 'lesson', title: l.title, sub: TRACKS[l.track].name + ' · ' + l.section, href: `#${l.id}-1`, text: (l.title + ' ' + l.summary + ' ' + (l.keywords || []).join(' ') + ' ' + l.section).toLowerCase() });
      l.steps.forEach((s, i) => idx.push({ kind: 'step', title: s.title, sub: l.title + ' · step ' + (i + 1), href: `#${l.id}-${i + 1}`, text: (s.title + ' ' + strip(s.body || '') + ' ' + (s.key || '')).toLowerCase() }));
    }
    return idx;
  }
  const strip = (h) => h.replace(/<[^>]+>/g, ' ');
  function runSearch() {
    const q = sInput.value.trim().toLowerCase();
    const idx = buildIndex();
    let res;
    if (!q) res = idx.filter((x) => x.kind === 'lesson');
    else {
      const terms = q.split(/\s+/);
      res = idx.map((x) => {
        let score = 0;
        for (const t of terms) {
          const inTitle = x.title.toLowerCase().includes(t);
          if (inTitle) score += 10; else if (x.text.includes(t)) score += 3; else return null;
        }
        if (x.kind === 'lesson') score += 2;
        return Object.assign({ score }, x);
      }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 14);
    }
    sItems = res; sSel = 0;
    sResults.innerHTML = '';
    if (!res.length) sResults.appendChild(el('li', { class: 'empty' }, 'No matches. Try "cache", "sort", "latency" or "BFS".'));
    res.forEach((r, i) => {
      const li = el('li', { role: 'option', class: i === sSel ? 'sel' : '' },
        el('div', null, el('div', { class: 'r-title', html: hl(r.title, q) }), el('div', { class: 'r-sub' }, r.sub)),
        el('span', { class: 'r-kind' }, r.kind));
      li.addEventListener('mouseenter', () => { sSel = i; paintSel(); });
      li.addEventListener('click', () => { location.hash = r.href; closeSearch(); });
      sResults.appendChild(li);
    });
  }
  function hl(text, q) {
    let h = Lab.escapeHtml(text);
    if (!q) return h;
    for (const t of q.split(/\s+/).filter((x) => x.length > 1)) h = h.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>');
    return h;
  }
  function paintSel() { [...sResults.children].forEach((li, i) => li.classList.toggle('sel', i === sSel)); const s = sResults.children[sSel]; if (s) s.scrollIntoView({ block: 'nearest' }); }
  sInput.addEventListener('input', runSearch);
  sInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sSel = Math.min(sItems.length - 1, sSel + 1); paintSel(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sSel = Math.max(0, sSel - 1); paintSel(); e.preventDefault(); }
    else if (e.key === 'Enter') { const r = sItems[sSel]; if (r) { location.hash = r.href; closeSearch(); } }
    else if (e.key === 'Escape') closeSearch();
  });

  /* ---------------- animation loop ---------------- */
  let ctrl = null, paused = false, last = performance.now(), homeAnim = null;
  function loop(t) {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (ctrl && ctrl.frame) {
      try { ctrl.frame(dt, paused); } catch (err) { console.error(err); }
    }
    if (homeAnim) homeAnim(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  /* ---------------- routing ---------------- */
  let currentLessonId = null, currentStep = 0, page = null;
  window.addEventListener('hashchange', route);
  function route() {
    // Routes are plain #names so they survive in shared links: #home, #systems, #<lesson-id>-<step>.
    // The older #/<lesson-id>/<step> and #/track/<name> forms are still accepted.
    const h = location.hash.replace(/^#\/?/, '');
    let parts = h.split('/').filter(Boolean);
    if (parts.length === 1) {
      const m = parts[0].match(/^(.+)-(\d+)$/);
      if (m && byId(m[1])) parts = [m[1], m[2]];
      else if (TRACKS[parts[0]]) parts = ['track', parts[0]];
      else if (parts[0] === 'home') parts = [];
    }
    closeDrawer(); closeSearch();
    setTrackTab(null);
    if (!parts.length) return showHome();
    if (parts[0] === 'track') { showHome(parts[1]); return; }
    const l = byId(parts[0]);
    if (!l) return showNotFound();
    let step = parseInt(parts[1] || '1', 10);
    if (!(step >= 1)) step = 1;
    step = Math.min(step, l.steps.length);
    setTrackTab(l.track);
    if (currentLessonId === l.id && page) setStep(step - 1);
    else showLesson(l, step - 1);
  }
  function setTrackTab(track) {
    document.querySelectorAll('#trackTabs a').forEach((a) => a.classList.toggle('active', a.dataset.track === track));
  }
  function teardown() {
    if (ctrl && ctrl.destroy) { try { ctrl.destroy(); } catch (e) { console.error(e); } }
    ctrl = null; page = null; currentLessonId = null; homeAnim = null;
    app.innerHTML = '';
  }

  /* ---------------- home ---------------- */
  function showHome(scrollTrack) {
    teardown();
    document.title = 'Simulator Lab · Learn systems & algorithms by running them';
    const all = lessons();
    const firstSys = all.find((l) => l.track === 'systems'), firstAlg = all.find((l) => l.track === 'algorithms');
    const resume = all.find((l) => visited(l.id) >= 0 && pct(l) < 100);
    const art = el('div', { class: 'hero-art' });
    const home = el('div', { class: 'home' },
      el('section', { class: 'hero' },
        el('div', null,
          el('h1', { html: 'Don’t just read about systems.<br><em>Run them.</em>' }),
          el('p', null, 'Interactive simulations of how software really behaves — requests crossing the network, servers drowning in queues, caches warming up, sorts swapping bars. Change a number and watch the system respond.'),
          el('div', { class: 'hero-cta' },
            resume ? el('a', { class: 'btn primary', href: `#${resume.id}-${visited(resume.id) + 1}` }, `Resume: ${resume.title} →`) : el('a', { class: 'btn primary', href: `#${firstSys.id}-1` }, 'Start with Systems →'),
            firstAlg ? el('a', { class: 'btn', href: `#${firstAlg.id}-1` }, 'Start with Algorithms') : null)),
        art),
    );
    for (const t of ORDER) {
      const list = all.filter((l) => l.track === t);
      const grid = el('div', { class: 'card-grid' });
      list.forEach((l, i) => {
        const p = pct(l);
        grid.appendChild(el('a', { class: 'lesson-card', href: `#${l.id}-${p > 0 && p < 100 ? visited(l.id) + 1 : 1}` },
          el('div', { class: 'lc-top' }, el('span', { class: 'lc-num' }, String(i + 1).padStart(2, '0')), el('span', null, l.section)),
          el('h3', null, l.title),
          el('p', null, l.summary),
          el('div', { class: 'lc-foot' }, el('span', { class: 'chip lvl-' + l.level.toLowerCase() }, l.level), el('span', null, `${l.steps.length} steps · ${l.minutes} min`),
            el('div', { class: 'progress-bar', title: p + '% complete' }, el('i', { style: { width: p + '%' } })))));
      });
      home.appendChild(el('section', { class: 'track-block', id: 'track-' + t },
        el('div', { class: 'track-head' }, el('h2', null, TRACKS[t].name), el('span', null, `${list.length} lessons`)),
        el('p', { class: 'track-desc' }, TRACKS[t].blurb), grid));
    }
    app.appendChild(home);
    homeAnim = heroAnimation(art);
    if (scrollTrack) {
      setTrackTab(scrollTrack);
      const target = document.getElementById('track-' + scrollTrack);
      if (target) setTimeout(() => window.scrollTo({ top: target.offsetTop - 70, behavior: 'smooth' }), 30);
    } else window.scrollTo(0, 0);
  }

  function heroAnimation(container) {
    const cv = new Lab.Canvas(container, { w: 600, h: 300 });
    const ns = new Lab.NetSim({ speed: 0.5, seed: 3 });
    ns.node({ id: 'u', x: 70, y: 150, label: 'users', icon: 'users', w: 72, h: 62 });
    ns.node({ id: 'lb', x: 220, y: 150, label: 'balancer', icon: 'lb', w: 72, h: 62 });
    const srv = [];
    for (let i = 0; i < 3; i++) { srv.push(ns.node({ id: 's' + i, x: 380, y: 60 + i * 90, label: 'app ' + (i + 1), icon: 'server', w: 72, h: 62 })); }
    ns.node({ id: 'db', x: 530, y: 150, label: 'database', icon: 'db', w: 72, h: 62 });
    ns.link('u', 'lb'); srv.forEach((s) => { ns.link('lb', s.id); ns.link(s.id, 'db'); });
    let rr = 0;
    function arrival() {
      const s = srv[rr++ % 3];
      ns.send('u', 'lb', 120, 'req', () => ns.send('lb', s.id, 140, 'req', () => {
        const go = () => ns.send(s.id, 'lb', 140, 'res', () => ns.send('lb', 'u', 120, 'res'));
        if (ns.rng.chance(0.5)) ns.send(s.id, 'db', 130, 'req', () => ns.send('db', s.id, 130, 'res', go)); else go();
      }));
      ns.sim.after(ns.rng.exp(170), arrival);
    }
    arrival();
    return (dt) => {
      if (!container.isConnected) return;
      ns.tick(dt);
      const c = cv.begin();
      ns.drawLinks(c); ns.drawPackets(c);
      for (const id in ns.nodes) Lab.draw.node(c, ns.nodes[id], { active: ns.nodes[id].flash > 0.3 });
    };
  }

  function showNotFound() {
    teardown();
    app.appendChild(el('div', { class: 'notfound' }, el('h1', null, 'Lesson not found'), el('p', null, 'That page doesn’t exist.'), el('a', { class: 'btn primary', href: '#home' }, 'Back to all lessons')));
  }

  /* ---------------- lesson page ---------------- */
  function showLesson(l, stepIdx) {
    teardown();
    currentLessonId = l.id; paused = false;
    const all = lessons();
    const trackList = all.filter((x) => x.track === l.track);
    const pos = trackList.indexOf(l);

    // header
    const head = el('div', { class: 'panel lesson-head' },
      el('div', { class: 'crumbs' }, el('a', { href: '#' + l.track }, TRACKS[l.track].name), ` / ${l.section} / Lesson ${pos + 1} of ${trackList.length}`),
      el('div', { class: 'title-row' }, el('h1', null, l.title),
        el('span', { class: 'chip' }, `${l.minutes} min`), el('span', { class: 'chip lvl-' + l.level.toLowerCase() }, l.level), el('span', { class: 'chip' }, `${l.steps.length} steps`)),
      el('p', { class: 'lesson-sub' }, l.summary));

    // stage
    const metricsBox = el('div', { class: 'metrics' });
    const stage = el('div', { class: 'stage' });
    const badge = el('div', { class: 'stage-badge', hidden: true });
    const pauseBtn = el('button', { class: 'icon-btn', title: 'Pause / resume (Space)', 'aria-label': 'Pause or resume the simulation' });
    const replayBtn = el('button', { class: 'icon-btn', title: 'Replay this step (R)', 'aria-label': 'Replay this step', html: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
    const tools = el('div', { class: 'stage-tools' }, replayBtn, pauseBtn);
    stage.append(badge, tools);
    const below = el('div', { class: 'below-stage' });
    const legend = el('div', { class: 'stage-foot' });
    const stageWrap = el('div', { class: 'panel stage-wrap' }, metricsBox, stage, below, legend);

    // timeline
    const track = el('ol', { class: 'steps-track' });
    const tlHead = el('div', { class: 'timeline-head' }, el('b', null, 'In this lesson'), el('span', { class: 'tl-pos' }));
    const timeline = el('div', { class: 'panel timeline' }, tlHead, track);
    l.steps.forEach((s, i) => {
      const dot = el('button', { class: 'step-dot', 'aria-label': `Step ${i + 1}: ${s.title}`, title: s.title }, String(i + 1));
      dot.addEventListener('click', () => go(i));
      track.appendChild(el('li', null, dot, el('div', { class: 'step-name' }, s.short || s.title)));
    });

    // side
    const card = el('div', { class: 'panel step-card' });
    const controlsBody = el('div', { class: 'controls' });
    const controlsPanel = el('div', { class: 'panel side-panel', hidden: true }, el('h3', null, 'Controls'), controlsBody);
    const extraPanels = el('div', { style: { display: 'contents' } });
    const learnList = el('ul', { class: 'learn-list' });
    const learnPanel = el('div', { class: 'panel side-panel' }, el('h3', null, 'You’ll learn'), learnList);
    const side = el('aside', { class: 'lesson-side' }, card, controlsPanel, extraPanels, learnPanel);

    const main = el('div', { class: 'lesson-main' }, head, stageWrap, timeline);
    const root = el('div', { class: 'lesson' }, main, side);
    app.appendChild(root);

    // metrics API
    const metricEls = {};
    const metrics = {
      define(list) {
        metricsBox.innerHTML = '';
        for (const k in metricEls) delete metricEls[k];
        metricsBox.hidden = !list.length;
        for (const m of list) {
          const v = el('div', { class: 'm-value' }, m.value || '—');
          const box = el('div', { class: 'metric', title: m.title || '' }, el('div', { class: 'm-label' }, m.label), v);
          metricEls[m.id] = { box, v, last: null, lastState: null };
          metricsBox.appendChild(box);
        }
      },
      set(id, text, state) {
        const m = metricEls[id]; if (!m) return;
        if (m.last !== text) { m.v.textContent = text; m.last = text; }
        if (m.lastState !== (state || '')) { m.box.className = 'metric' + (state ? ' ' + state : ''); m.lastState = state || ''; }
      },
    };
    const controls = {
      body: controlsBody,
      clear() { controlsBody.innerHTML = ''; controlsPanel.hidden = true; },
      add(...ws) { for (const w of ws) controlsBody.appendChild(w.el || w); controlsPanel.hidden = false; return ws[0]; },
    };
    const ctx = {
      lesson: l, stage, below, metrics, controls,
      addPanel(title, extra) {
        const h = el('h3', null, title);
        const ex = el('span', { class: 'h-extra' }, extra || '');
        h.appendChild(ex);
        const body = el('div');
        const panel = el('div', { class: 'panel side-panel' }, h, body);
        extraPanels.appendChild(panel);
        return { el: body, panel, setTitle: (t) => (h.firstChild.textContent = t), setExtra: (t) => (ex.textContent = t), show: (on) => (panel.hidden = !on) };
      },
      legend(items) {
        legend.innerHTML = '';
        for (const it of items || []) {
          legend.appendChild(el('span', { class: 'legend-item' }, el('span', { class: it.shape === 'sq' ? 'legend-sq' : 'legend-dot', style: { background: it.color } }), it.label));
        }
      },
      badge(text) { badge.hidden = !text; badge.textContent = text || ''; },
      showStageTools(on) { tools.hidden = !on; },
      toast,
      goStep: (i) => go(i),
      get paused() { return paused; },
      setPaused(p) { setPaused(p); },
    };

    function setPaused(p) {
      paused = p;
      pauseBtn.innerHTML = paused
        ? '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24" width="16" height="16"><rect x="6.5" y="5" width="3.6" height="14" rx="1" fill="currentColor"/><rect x="13.9" y="5" width="3.6" height="14" rx="1" fill="currentColor"/></svg>';
      pauseBtn.classList.toggle('active', paused);
      if (ctrl && ctrl.setPaused) ctrl.setPaused(paused);
    }
    pauseBtn.addEventListener('click', () => setPaused(!paused));
    replayBtn.addEventListener('click', () => { if (ctrl && ctrl.replay) { ctrl.replay(); setPaused(false); } });
    setPaused(false);

    function go(i) { location.hash = `#${l.id}-${i + 1}`; }

    page = {
      lesson: l, card, track, tlHead, learnList, ctx,
      render(i) {
        const s = l.steps[i];
        const n = l.steps.length;
        // card
        card.innerHTML = '';
        const tagName = s.tag || 'concept';
        card.appendChild(el('div', { class: 'step-card-top' }, el('span', null, `Step ${i + 1} / ${n}`), el('span', { class: 'tag tag-' + tagName }, tagLabel(tagName))));
        card.appendChild(el('h2', null, s.title));
        card.appendChild(el('div', { class: 'step-body', html: s.body || '' }));
        if (s.tryIt) card.appendChild(el('div', { class: 'try-it', html: '<b>Try it:</b> ' + s.tryIt }));
        if (s.key) card.appendChild(el('div', { class: 'key-idea' }, el('span', { class: 'ki-label' }, 'Key idea'), s.key));
        const back = el('button', { class: 'btn', disabled: i === 0 }, '← Back');
        back.addEventListener('click', () => go(i - 1));
        let next;
        if (i < n - 1) {
          next = el('button', { class: 'btn primary' }, el('span', null, 'Next: ' + (l.steps[i + 1].short || l.steps[i + 1].title)), el('span', null, '→'));
          next.addEventListener('click', () => go(i + 1));
        } else {
          const nl = all[all.indexOf(l) + 1];
          next = nl
            ? el('a', { class: 'btn primary', href: `#${nl.id}-1` }, el('span', null, 'Next lesson: ' + nl.title), el('span', null, '→'))
            : el('a', { class: 'btn primary', href: '#home' }, el('span', null, 'Finish — back to all lessons'), el('span', null, '✓'));
        }
        card.appendChild(el('div', { class: 'step-nav' }, back, next));
        card.appendChild(el('div', { class: 'kbd-hints' }, el('span', null, el('kbd', null, '←'), ' ', el('kbd', null, '→'), ' step'), el('span', null, el('kbd', null, 'R'), ' replay'), el('span', null, el('kbd', null, 'Space'), ' pause')));
        // timeline
        [...track.children].forEach((li, k) => { li.classList.toggle('cur', k === i); li.classList.toggle('done', k < i || k <= visited(l.id)); });
        const curLi = track.children[i];
        if (curLi && curLi.scrollIntoView) { const tr = track.getBoundingClientRect(), r = curLi.getBoundingClientRect(); if (r.left < tr.left || r.right > tr.right) track.scrollLeft += r.left - tr.left - tr.width / 2 + r.width / 2; }
        tlHead.querySelector('.tl-pos').textContent = `Step ${i + 1} of ${n}`;
        // learn list
        learnList.innerHTML = '';
        for (const item of l.learn) learnList.appendChild(el('li', { class: visited(l.id) >= item.step ? 'done' : '' }, el('span', { class: 'cb' }), item.text));
        document.title = `${s.title} · ${l.title} · Simulator Lab`;
      },
    };

    ctrl = l.mount(ctx) || {};
    setStep(stepIdx, true);
    window.scrollTo(0, 0);
  }
  function tagLabel(t) { return { problem: 'Problem', concept: 'Concept', try: 'Try it', case: 'Case study', recap: 'Recap' }[t] || t; }

  function setStep(i, first) {
    if (!page) return;
    const l = page.lesson;
    currentStep = i;
    markVisited(l.id, i);
    page.render(i);
    page.ctx.controls.clear();
    if (ctrl.setStep) ctrl.setStep(i, l.steps[i]);
    if (!first && page.ctx.paused) page.ctx.setPaused(false);
  }

  /* ---------------- keyboard ---------------- */
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); modal.hidden ? openSearch() : closeSearch(); return; }
    if (e.key === 'Escape') { closeSearch(); closeDrawer(); return; }
    if (!modal.hidden) return;
    const tg = e.target;
    const typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable);
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!page) { if (e.key === '/') { e.preventDefault(); openSearch(); } return; }
    const l = page.lesson;
    if (e.key === 'ArrowRight') { if (currentStep < l.steps.length - 1) location.hash = `#${l.id}-${currentStep + 2}`; e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { if (currentStep > 0) location.hash = `#${l.id}-${currentStep}`; e.preventDefault(); }
    else if (e.key === ' ') {
      if (tg && tg.tagName === 'BUTTON') return;
      e.preventDefault();
      if (ctrl && ctrl.togglePause) ctrl.togglePause(); else page.ctx.setPaused(!page.ctx.paused);
    }
    else if (e.key.toLowerCase() === 'r') { if (ctrl && ctrl.replay) { ctrl.replay(); page.ctx.setPaused(false); } }
    else if (e.key === '/') { e.preventDefault(); openSearch(); }
    else if (ctrl && ctrl.key) ctrl.key(e);
  });

  route();
})();
