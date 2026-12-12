# Simulator Lab

An interactive website that teaches **system design** and **algorithms** by letting you run them. Change a slider, crash a server or draw a wall, and the simulation responds straight away.

**Live site:** https://simulator-lab.netlify.app

![Home page](docs/screenshots/home.png)

## What's inside

There are 12 lessons and 91 steps in two tracks. Each lesson moves from a problem, to an idea that fixes it, to a playground where you can change everything.

### Systems track

| Lesson | What you can simulate |
| --- | --- |
| How a Request Travels | DNS, TCP and TLS handshakes, server and database time, asset downloads, shown on a waterfall timeline |
| Load Balancing & Capacity | Overload, scaling up and out, round robin / random / least connections, server crashes and health checks |
| Caching | LRU eviction, TTL, stale reads, cache restarts and stampedes |
| Message Queues | Flash-sale bursts, backlog, autoscaling, retries, dead-letter queue, duplicate messages |
| Database Replication | Read replicas, replication lag, read-your-own-writes, sync vs async, leader failover |
| Sharding & Consistent Hashing | `hash % N` vs a hash ring, virtual nodes, moved keys, hot keys |
| Rate Limiting | Fixed window, sliding log, token bucket, the window-edge loophole |
| Timeouts, Retries & Circuit Breakers | Retry storms, backoff, jitter, breaker states |

### Algorithms track

| Lesson | What you can run |
| --- | --- |
| Big-O | Step-count races, growth curves, running-time estimates |
| Sorting | Bubble, selection, insertion, merge and quicksort, frame by frame with highlighted pseudocode |
| Linear vs Binary Search | Side-by-side race; click a cell to choose the target |
| Pathfinding | BFS, DFS, Dijkstra and A* on a grid where you draw walls and mud |

### Across the whole site

- Pause, replay and step through simulations
- Search over every lesson and step
- Light and dark themes
- Progress saved in the browser (`localStorage`)
- Links to any step, such as `#caching-3`

## Screenshots

| Retry storm | Consistent hashing |
| --- | --- |
| ![Retry storm](docs/screenshots/circuit-breakers.png) | ![Hash ring](docs/screenshots/sharding.png) |

| Message queue | Pathfinding |
| --- | --- |
| ![Message queue](docs/screenshots/message-queues.png) | ![A* search](docs/screenshots/pathfinding.png) |

## Setup

The project is plain HTML, CSS and JavaScript. There is nothing to install or build.

**Requirements:** a modern browser (Chrome, Edge, Firefox or Safari). Python 3 is only needed for the local server option.

1. Clone the repository:

   ```bash
   git clone https://github.com/mhamzakhalid2279/simulator-lab.git
   cd simulator-lab
   ```

2. Start it, using either option:

   - **Open the file:** double-click `index.html`.
   - **Use a local server:**

     ```bash
     python -m http.server 5173
     ```

     Then open http://localhost:5173.

### Deploying

Any static host works, because the repository root is the website. `netlify.toml` already tells Netlify to publish the root folder with no build command.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `←` / `→` | Previous / next step |
| `Space` | Pause or play |
| `R` | Replay the step |
| `Ctrl K` or `/` | Search |
| `Esc` | Close search or the menu |

## How it works

```
index.html              Page shell; loads the scripts in order
css/style.css           Layout, components, light and dark themes
js/core.js              Utilities, seeded random numbers, event clock, canvas drawing, controls, trace player
js/netsim.js            Network simulation: nodes, links, packets, queueing servers, metrics
js/shell.js             Home page, routing, lesson layout, search, progress, keyboard
js/lessons/*.js         One file per lesson
docs/screenshots/       Images used in this README
```

**System design lessons use a discrete-event simulation.** `Lab.Sim` keeps a min-heap of timed events and runs them in order. On top of it:

- `Lab.NetSim` moves packets between nodes and can slow time down so you can follow them.
- `Lab.Station` models a server with a fixed number of workers and a queue.
- `Lab.Recorder` keeps a rolling window of results for the p50/p95 latency, throughput and error figures.

Requests arrive at random (Poisson) intervals from a seeded random number generator. The metrics and charts are measured from the running simulation, not scripted.

**Algorithm lessons use recorded traces.** The real algorithm runs once and saves a frame for each comparison, swap or visit. `Lab.TracePlayer` then plays those frames, which is what makes stepping backwards and dragging through a run possible.

**Adding a lesson** takes two steps: create a file in `js/lessons/` that calls `Lab.register({...})`, then add its `<script>` tag to `index.html`. Every lesson has this shape:

```js
Lab.register({
  id: 'my-lesson', track: 'systems', section: 'Scaling', level: 'Beginner', minutes: 8,
  title: 'My Lesson', summary: 'One sentence about it.', keywords: ['example'],
  learn: [{ text: 'What the reader will learn', step: 0 }],
  steps: [{ title: 'First step', short: 'First', tag: 'problem', body: '<p>Text</p>', key: 'Main idea', cfg: {} }],
  mount(ctx) {
    return { setStep(i, step) {}, frame(dt, paused) {}, replay() {}, destroy() {} };
  },
});
```

## Known limits

- Simulations are simplified teaching models. They show how systems behave, not benchmarks of real ones.
- On narrow phone screens the diagrams work, but their labels are small.

## Credits

Inspired by [Designed to Scale](https://designed-to-scale.vercel.app) and [Byte-Sized Algorithms](https://byte-sized-algorithms.vercel.app). The code, lesson text and visual design here were written for this project, not copied from those sites.
