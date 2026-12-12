/* Lesson: Graph search on a grid — BFS, DFS, Dijkstra, A* */
(function () {
  'use strict';
  const D = Lab.draw;
  const COLS = 32, ROWS = 18, CS = 29, X0 = 36, Y0 = 26;
  const N = COLS * ROWS;
  const MUD = 5;

  const CODE = {
    bfs: ['function bfs(start, goal):', '    queue = [start]; seen = {start}', '    while queue is not empty:', '        cell = queue.popFront()   # oldest first', '        if cell == goal: return path(cell)', '        for each neighbour n of cell:', '            if n not in seen and n is not a wall:', '                seen.add(n); parent[n] = cell; queue.push(n)'],
    dfs: ['function dfs(start, goal):', '    stack = [start]', '    while stack is not empty:', '        cell = stack.pop()        # newest first', '        if cell == goal: return path(cell)', '        if cell visited: continue', '        visited.add(cell)', '        for each neighbour n: stack.push(n)'],
    dijkstra: ['function dijkstra(start, goal):', '    dist[start] = 0; pq = {start: 0}', '    while pq is not empty:', '        cell = pq.popMin()        # cheapest so far', '        if cell == goal: return path(cell)', '        for each neighbour n of cell:', '            d = dist[cell] + cost(n)   # mud costs 5', '            if d < dist[n]: dist[n] = d; parent[n] = cell; pq.push(n, d)'],
    astar: ['function aStar(start, goal):', '    g[start] = 0; pq = {start: h(start)}', '    while pq is not empty:', '        cell = pq.popMin()        # lowest g + h', '        if cell == goal: return path(cell)', '        for each neighbour n of cell:', '            d = g[cell] + cost(n)', '            if d < g[n]: g[n] = d; parent[n] = cell; pq.push(n, d + h(n))   # h = distance to goal'],
  };
  const NAMES = { bfs: 'Breadth-first search', dfs: 'Depth-first search', dijkstra: 'Dijkstra', astar: 'A*' };

  class PQ {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(v, p) {
      const a = this.a; a.push([p, v]); let i = a.length - 1;
      while (i > 0) { const q = (i - 1) >> 1; if (a[q][0] <= a[i][0]) break; [a[q], a[i]] = [a[i], a[q]]; i = q; }
    }
    pop() {
      const a = this.a, top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last; let i = 0;
        for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; }
      }
      return top[1];
    }
    items() { return this.a.map((x) => x[1]); }
  }

  const idx = (c, r) => r * COLS + c;
  function neighbours(i) {
    const c = i % COLS, r = (i / COLS) | 0, out = [];
    if (r > 0) out.push(i - COLS);
    if (c < COLS - 1) out.push(i + 1);
    if (r < ROWS - 1) out.push(i + COLS);
    if (c > 0) out.push(i - 1);
    return out;
  }
  const manhattan = (a, b) => Math.abs((a % COLS) - (b % COLS)) + Math.abs(((a / COLS) | 0) - ((b / COLS) | 0));

  /** Run an algorithm and record frames: {v: visited count, f: frontier[], cur, line}. */
  function run(algo, grid, start, goal) {
    const order = [], frames = [];
    const parent = new Int32Array(N).fill(-1);
    const seen = new Uint8Array(N);
    const cost = (i) => (grid[i] === 2 ? MUD : 1);
    let found = false;
    const snap = (cur, frontier, line) => frames.push({ v: order.length, f: frontier, cur, line });
    if (algo === 'bfs') {
      const q = [start]; seen[start] = 1; let head = 0;
      while (head < q.length) {
        const cell = q[head++]; order.push(cell);
        snap(cell, q.slice(head), 3);
        if (cell === goal) { found = true; break; }
        for (const n of neighbours(cell)) if (!seen[n] && grid[n] !== 1) { seen[n] = 1; parent[n] = cell; q.push(n); }
      }
    } else if (algo === 'dfs') {
      const st = [[start, -1]];
      while (st.length) {
        const [cell, par] = st.pop();
        if (seen[cell]) continue;
        seen[cell] = 1; parent[cell] = par; order.push(cell);
        snap(cell, st.map((x) => x[0]).filter((x) => !seen[x]), 3);
        if (cell === goal) { found = true; break; }
        const ns = neighbours(cell);
        for (let k = ns.length - 1; k >= 0; k--) if (!seen[ns[k]] && grid[ns[k]] !== 1) st.push([ns[k], cell]);
      }
    } else {
      const dist = new Float64Array(N).fill(Infinity);
      const pq = new PQ(); dist[start] = 0;
      pq.push(start, algo === 'astar' ? manhattan(start, goal) : 0);
      while (pq.size) {
        const cell = pq.pop();
        if (seen[cell]) continue;
        seen[cell] = 1; order.push(cell);
        snap(cell, pq.items().filter((x) => !seen[x]), 3);
        if (cell === goal) { found = true; break; }
        for (const n of neighbours(cell)) {
          if (grid[n] === 1 || seen[n]) continue;
          const d = dist[cell] + cost(n);
          if (d < dist[n]) { dist[n] = d; parent[n] = cell; pq.push(n, algo === 'astar' ? d + manhattan(n, goal) : d); }
        }
      }
    }
    const path = [];
    if (found) { let c = goal; while (c !== -1) { path.push(c); if (c === start) break; c = parent[c]; } path.reverse(); }
    const pathCost = path.slice(1).reduce((a, i) => a + cost(i), 0);
    // reveal the path a few cells per frame
    if (found) for (let k = 1; k <= path.length; k += 2) frames.push({ v: order.length, f: [], cur: -1, line: 4, p: Math.min(k + 1, path.length) });
    else frames.push({ v: order.length, f: [], cur: -1, line: 2, none: true });
    return { order, frames, path, found, pathCost };
  }

  function preset(kind, seed, start, goal) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const r = Lab.rng(seed + attempt * 101);
      const g = new Uint8Array(N);
      if (kind === 'empty') return g;
      if (kind === 'walls' || kind === 'mud') {
        for (let i = 0; i < N; i++) if (r.chance(kind === 'mud' ? 0.12 : 0.24)) g[i] = 1;
        if (kind === 'mud') {
          // a band of mud across the middle, and a long wall forcing a choice
          for (let rr = 0; rr < ROWS; rr++) for (let c = 13; c <= 18; c++) if (g[idx(c, rr)] !== 1) g[idx(c, rr)] = 2;
          for (let rr = 0; rr < ROWS; rr++) for (let c = 13; c <= 18; c++) if ((rr < 2 || rr > 15)) g[idx(c, rr)] = 0;
        }
      }
      if (kind === 'maze') {
        for (let i = 0; i < N; i++) g[i] = 1;
        const carve = (c, rr) => {
          g[idx(c, rr)] = 0;
          const dirs = [[0, -2], [2, 0], [0, 2], [-2, 0]];
          for (let k = dirs.length - 1; k > 0; k--) { const j = r.int(k + 1); [dirs[k], dirs[j]] = [dirs[j], dirs[k]]; }
          for (const [dc, dr] of dirs) {
            const nc = c + dc, nr = rr + dr;
            if (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS && g[idx(nc, nr)] === 1) { g[idx(c + dc / 2, rr + dr / 2)] = 0; carve(nc, nr); }
          }
        };
        carve(1, 1);
        for (let i = 0; i < N; i++) if (g[i] === 1 && r.chance(0.08)) g[i] = 0; // a few loops
      }
      g[start] = 0; g[goal] = 0;
      for (const n of neighbours(start)) if (kind !== 'maze') g[n] = g[n] === 1 ? 0 : g[n];
      if (run('bfs', g, start, goal).found) return g;
    }
    return new Uint8Array(N);
  }

  const steps = [
    { title: 'Find a way through', short: 'The problem', tag: 'problem',
      body: '<p>Maps, games, network routing and puzzle solvers all ask the same question: what’s the best route from <b>A</b> to <b>B</b>?</p><p>This grid is a <b>graph</b>: each square is a node connected to its 4 neighbours. Dark squares are walls.</p>',
      tryIt: '<b>drag on the grid</b> to draw walls, and drag the start or goal to move them.',
      key: 'A grid is just a graph. Graph search algorithms differ only in which node they explore next.', cfg: { algo: null, preset: 'walls' } },
    { title: 'Breadth-first search', short: 'BFS', tag: 'concept',
      body: '<p>BFS explores in <b>rings</b>: everything 1 step away, then 2 steps, then 3… using a <b>queue</b> (first in, first out).</p><p>Because it reaches each square by the fewest steps first, the path it finds is the <b>shortest</b> (in steps).</p>',
      key: 'BFS = queue = shortest path in unweighted graphs.', cfg: { algo: 'bfs', preset: 'walls' } },
    { title: 'Depth-first search', short: 'DFS', tag: 'concept',
      body: '<p>Swap the queue for a <b>stack</b> (last in, first out) and you get DFS: it charges down one direction as far as it can, backtracking only at dead ends.</p><p>It finds <i>a</i> path, often a long winding one — not the shortest. It’s great for exploring everything or solving mazes, not for directions.</p>',
      key: 'DFS = stack = goes deep first. Same work, very different path.', cfg: { algo: 'dfs', preset: 'walls' } },
    { title: 'When steps aren’t equal', short: 'Weights', tag: 'problem',
      body: '<p>Brown squares are <b>mud</b>: crossing one costs <b>5</b> instead of 1. BFS only counts steps, so it marches straight through the mud.</p><p>Compare <b>path length</b> (steps) with <b>path cost</b> in the counters.</p>',
      key: 'Fewest steps is not the same as cheapest when edges have different costs.', cfg: { algo: 'bfs', preset: 'mud' } },
    { title: 'Dijkstra’s algorithm', short: 'Dijkstra', tag: 'concept',
      body: '<p>Dijkstra always expands the square with the <b>lowest total cost so far</b>, using a priority queue. Its frontier grows like a flood that moves slower through mud.</p><p>The result is the <b>cheapest</b> path — it happily walks around the mud when that’s cheaper.</p>',
      key: 'Dijkstra = priority queue by cost = cheapest path with non-negative weights.', cfg: { algo: 'dijkstra', preset: 'mud' } },
    { title: 'A*: search with a hint', short: 'A*', tag: 'concept',
      body: '<p>Dijkstra explores in every direction, even away from the goal. <b>A*</b> adds a <b>heuristic</b>: an estimate of the remaining distance (here, Manhattan distance). It prefers squares that look closer to the goal.</p><p>Same cheapest path, but far fewer squares visited — compare the counters.</p>',
      key: 'A* = Dijkstra + a good guess. With an admissible heuristic it’s still optimal, but much faster.', cfg: { algo: 'astar', preset: 'mud' } },
    { title: 'Pathfinding playground', short: 'Playground', tag: 'try',
      body: '<p>Pick an algorithm and a terrain, draw your own walls and mud, move the start and goal, and compare how much each algorithm explores.</p>',
      tryIt: 'generate a maze and race BFS against A*.',
      key: 'Choose the search by the question: any path (DFS), fewest steps (BFS), cheapest (Dijkstra), cheapest fast (A*).', cfg: { algo: 'astar', preset: 'walls' }, controls: ['algo', 'tool', 'preset'] },
  ];

  Lab.register({
    id: 'pathfinding', track: 'algorithms', section: 'Graphs', level: 'Intermediate', minutes: 12,
    title: 'Pathfinding: BFS, DFS, Dijkstra & A*',
    summary: 'Draw walls and mud, then watch four graph searches flood the grid. See why A* visits a fraction of the cells Dijkstra does.',
    keywords: ['graph', 'bfs', 'dfs', 'breadth first', 'depth first', 'dijkstra', 'a star', 'a*', 'shortest path', 'heuristic', 'maze', 'grid', 'priority queue'],
    learn: [
      { text: 'Grids as graphs', step: 0 },
      { text: 'BFS vs DFS: queue vs stack', step: 2 },
      { text: 'Why weights need Dijkstra', step: 4 },
      { text: 'How A*’s heuristic speeds things up', step: 5 },
    ],
    steps,
    mount(ctx) {
      const cv = new Lab.Canvas(ctx.stage, { w: 1000, h: 580, grid: false });
      const codePanel = ctx.addPanel('Pseudocode');
      const cPanel = ctx.addPanel('Result');
      const counters = Lab.counters([
        { id: 'visited', name: 'Cells visited', color: 'var(--accent)' },
        { id: 'len', name: 'Path length (steps)', color: 'var(--hs)' },
        { id: 'cost', name: 'Path cost', color: 'var(--err)' },
      ]);
      cPanel.el.appendChild(counters.el);
      ctx.metrics.define([]);
      ctx.showStageTools(false);

      let cfg = {}, grid = new Uint8Array(N), start = idx(3, 9), goal = idx(28, 9), result = null, fr = null, code = null, tool = 'wall', userGrid = null, curIdx = 0;
      const player = new Lab.TracePlayer({ speed: 40, onFrame: (f) => { fr = f; if (code) code.highlight(f.line); updateCounters(); } });
      ctx.below.appendChild(player.el);

      function setCode(algo) {
        codePanel.el.innerHTML = ''; codePanel.show(!!algo);
        if (!algo) { code = null; return; }
        codePanel.setTitle('Pseudocode · ' + NAMES[algo]);
        code = Lab.codeBlock(CODE[algo]); codePanel.el.appendChild(code.el);
      }
      function rerun(autoplay) {
        if (!cfg.algo) { result = null; fr = null; player.load([{ v: 0, f: [], cur: -1, line: -1 }]); updateCounters(); return; }
        result = run(cfg.algo, grid, start, goal);
        player.speed = Lab.clamp(result.frames.length / 9, 20, 120);
        player.load(result.frames, autoplay);
      }
      function updateCounters() {
        const done = fr && (fr.p || fr.none);
        const v = fr ? fr.v : 0;
        counters.set('visited', v, v / N);
        counters.set('len', done && result && result.found ? result.path.length - 1 : 0, done && result ? (result.path.length - 1) / 80 : 0, done ? (result && result.found ? String(result.path.length - 1) : 'no path') : '—');
        counters.set('cost', done && result && result.found ? result.pathCost : 0, done && result ? result.pathCost / 160 : 0, done ? (result && result.found ? String(result.pathCost) : '—') : '—');
      }

      function setStep(i, step) {
        cfg = Object.assign({}, step.cfg);
        curIdx = i;
        const pg = i === steps.length - 1;
        if (!(pg && userGrid)) { start = idx(3, 9); goal = idx(28, 9); grid = preset(cfg.preset, 17, start, goal); }
        else { grid = userGrid.grid.slice(); start = userGrid.start; goal = userGrid.goal; if (userGrid.algo) cfg.algo = userGrid.algo; }
        setCode(cfg.algo);
        player.el.hidden = !cfg.algo;
        cPanel.show(!!cfg.algo);
        rerun(true);
        ctx.badge(cfg.algo ? NAMES[cfg.algo] : 'drag to draw walls');
        ctx.legend([{ label: 'start', color: 'var(--res)', shape: 'sq' }, { label: 'goal', color: 'var(--err)', shape: 'sq' }, { label: 'wall', color: 'var(--ink-2)', shape: 'sq' }, { label: `mud (cost ${MUD})`, color: '#a16207', shape: 'sq' }, { label: 'visited', color: 'var(--accent)', shape: 'sq' }, { label: 'frontier', color: 'var(--req)', shape: 'sq' }, { label: 'path', color: 'var(--hs)', shape: 'sq' }]);
        const ui = Lab.ui;
        const keep = () => { if (pg) userGrid = { grid: grid.slice(), start, goal, algo: cfg.algo }; };
        for (const c of step.controls || []) {
          if (c === 'algo') ctx.controls.add(ui.seg({ label: 'Algorithm', value: cfg.algo, options: [{ value: 'bfs', label: 'BFS' }, { value: 'dfs', label: 'DFS' }, { value: 'dijkstra', label: 'Dijkstra' }, { value: 'astar', label: 'A*' }], onChange: (v) => { cfg.algo = v; setCode(v); ctx.badge(NAMES[v]); keep(); rerun(true); } }));
          if (c === 'tool') ctx.controls.add(ui.seg({ label: 'Drawing tool', value: tool, options: [{ value: 'wall', label: 'Wall' }, { value: 'mud', label: 'Mud' }, { value: 'erase', label: 'Erase' }], onChange: (v) => (tool = v) }));
          if (c === 'preset') ctx.controls.add(ui.row(
            ui.button({ label: 'Random walls', onClick: () => { grid = preset('walls', (Math.random() * 1e6) | 0, start, goal); keep(); rerun(true); } }),
            ui.button({ label: 'Mud field', onClick: () => { grid = preset('mud', (Math.random() * 1e6) | 0, start, goal); keep(); rerun(true); } }),
            ui.button({ label: 'Maze', onClick: () => { start = idx(1, 1); goal = idx(COLS - 1 - (COLS % 2 === 0 ? 1 : 0), ROWS - 1 - (ROWS % 2 === 0 ? 1 : 0)); grid = preset('maze', (Math.random() * 1e6) | 0, start, goal); keep(); rerun(true); } }),
            ui.button({ label: 'Clear', onClick: () => { grid = new Uint8Array(N); keep(); rerun(true); } })));
        }
        if (!step.controls) ctx.controls.add(ui.seg({ label: 'Drawing tool', value: tool, options: [{ value: 'wall', label: 'Wall' }, { value: 'mud', label: 'Mud' }, { value: 'erase', label: 'Erase' }], onChange: (v) => (tool = v) }));
        ctx.controls.add(ui.note('Drag on the grid to draw. Drag the green start or red goal to move them.'));
      }

      /* ----- mouse editing ----- */
      let drag = null;
      const cellAt = (e) => {
        const p = cv.toWorld(e.clientX, e.clientY);
        const c = Math.floor((p.x - X0) / CS), r = Math.floor((p.y - Y0) / CS);
        return c >= 0 && c < COLS && r >= 0 && r < ROWS ? idx(c, r) : -1;
      };
      cv.el.addEventListener('pointerdown', (e) => {
        const i = cellAt(e); if (i < 0) return;
        cv.el.setPointerCapture(e.pointerId);
        if (i === start) drag = { kind: 'start' };
        else if (i === goal) drag = { kind: 'goal' };
        else { const val = tool === 'wall' ? (grid[i] === 1 ? 0 : 1) : tool === 'mud' ? (grid[i] === 2 ? 0 : 2) : 0; drag = { kind: 'paint', val }; grid[i] = val; }
        player.pause(); fr = null;
      });
      cv.el.addEventListener('pointermove', (e) => {
        if (!drag) { const i = cellAt(e); cv.el.style.cursor = i === start || i === goal ? 'grab' : i >= 0 ? 'crosshair' : 'default'; return; }
        const i = cellAt(e); if (i < 0) return;
        if (drag.kind === 'start' && i !== goal) { start = i; grid[i] = 0; }
        else if (drag.kind === 'goal' && i !== start) { goal = i; grid[i] = 0; }
        else if (drag.kind === 'paint' && i !== start && i !== goal) grid[i] = drag.val;
      });
      const end = () => {
        if (!drag) return;
        drag = null;
        if (curIdx === steps.length - 1) userGrid = { grid: grid.slice(), start, goal, algo: cfg.algo };
        rerun(true);
      };
      cv.el.addEventListener('pointerup', end);
      cv.el.addEventListener('pointercancel', end);

      function draw(c) {
        const col = Lab.colors();
        const visited = new Uint16Array(N);
        if (fr && result && !drag) for (let k = 0; k < fr.v; k++) visited[result.order[k]] = k + 1;
        const frontier = new Uint8Array(N);
        if (fr && fr.f && !drag) for (const i of fr.f) frontier[i] = 1;
        const onPath = new Uint8Array(N);
        if (fr && fr.p && result && !drag) for (let k = 0; k < fr.p; k++) onPath[result.path[k]] = 1;
        const vmax = fr ? Math.max(1, fr.v) : 1;
        D.rr(c, X0 - 6, Y0 - 6, COLS * CS + 12, ROWS * CS + 12, 12); c.fillStyle = col.surface; c.fill();
        for (let i = 0; i < N; i++) {
          const x = X0 + (i % COLS) * CS, y = Y0 + ((i / COLS) | 0) * CS;
          let fill = col.surface2;
          if (grid[i] === 2) fill = col.dark ? '#5b4318' : '#e7cf9f';
          if (visited[i]) fill = Lab.alpha(col.accent, 0.22 + 0.45 * (1 - visited[i] / vmax));
          if (visited[i] && grid[i] === 2) fill = col.dark ? '#7a5a22' : '#d9b46a';
          if (frontier[i]) fill = Lab.alpha(col.req, 0.75);
          if (grid[i] === 1) fill = col.dark ? '#cbd3e6' : '#2a3247';
          if (onPath[i]) fill = col.hs;
          if (fr && fr.cur === i) fill = col.accent;
          c.fillStyle = fill;
          D.rr(c, x + 1.5, y + 1.5, CS - 3, CS - 3, 5); c.fill();
        }
        const dot = (i, color, label) => {
          const x = X0 + (i % COLS) * CS + CS / 2, y = Y0 + ((i / COLS) | 0) * CS + CS / 2;
          D.circle(c, x, y, CS / 2 - 2, color, col.surface, 2.5);
          D.text(c, label, x, y + 0.5, { size: 11, weight: 800, color: '#fff' });
        };
        dot(start, col.res, 'A'); dot(goal, col.err, 'B');
        if (fr && fr.none) D.pill(c, 'No path exists — the goal is walled off', 500, Y0 + (ROWS * CS) / 2, { size: 14, bg: col.err, color: '#fff', border: false, h: 32 });
        if (drag) D.pill(c, 'release to search', 500, 552, { size: 11.5, bg: col.surface, color: col.muted });
        else if (fr && cfg.algo) D.text(c, fr.p ? `${NAMES[cfg.algo]} · ${result.found ? `path: ${result.path.length - 1} steps, cost ${result.pathCost}` : ''} · visited ${fr.v} cells` : `${NAMES[cfg.algo]} · exploring… visited ${fr.v} · frontier ${fr.f.length}`, 500, 553, { size: 12, color: col.ink2, mono: true, weight: 700 });
      }

      return {
        setStep,
        replay() { if (cfg.algo) { player.go(0); player.play(); } },
        togglePause() { if (cfg.algo) player.toggle(); },
        key(e) {
          if (e.key === ',') { player.pause(); player.go(player.i - 1); }
          else if (e.key === '.') { player.pause(); player.go(player.i + 1); }
        },
        frame(dt) { player.tick(dt); draw(cv.begin()); },
        destroy() { cv.destroy(); },
      };
    },
  });
})();
