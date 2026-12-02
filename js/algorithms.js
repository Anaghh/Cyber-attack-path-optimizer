/* =====================================================================
   algorithms.js — every DAA algorithm in the project (no UI code here)
   ---------------------------------------------------------------------
   Q1 Blast radius ............ BFS with a hop limit           (Unit I)
   Q2 Most likely path ........ Dijkstra on -ln(p)             (Unit IV)
   Q3 Quiet attacker .......... DP over (machine, noise used)  (Unit III, VI)
   Q4 IPS lockdown ............ Max-flow / min vertex cut      (Unit V)
   Q5 IDS placement ........... Backtracking + Greedy vs exact
                                branch & bound (NP-hard)       (Unit IV, VI)
   Q6 Breach chance ........... Monte Carlo simulation         (Unit II)
   Lab ........................ BFS / Greedy / Dijkstra / exhaustive
   Benchmark, Self-check ...... empirical complexity + correctness
   ===================================================================== */
(function (global) {
  'use strict';

  const INF = 1e12;

  /* ---------------- Binary min-heap (priority queue for Dijkstra) ---- */
  class MinHeap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(item, key) {
      const a = this.a;
      a.push({ item, key });
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].key <= a[i].key) break;
        [a[p], a[i]] = [a[i], a[p]];
        i = p;
      }
    }
    pop() {
      const a = this.a;
      const top = a[0];
      const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < a.length && a[l].key < a[m].key) m = l;
          if (r < a.length && a[r].key < a[m].key) m = r;
          if (m === i) break;
          [a[m], a[i]] = [a[i], a[m]];
          i = m;
        }
      }
      return top;
    }
  }

  /* ---------------- helpers ----------------------------------------- */
  const edgesToNodes = (s, edges) => [s, ...edges.map((e) => e.to)];
  const productP = (edges) => edges.reduce((acc, e) => acc * e.p, 1);
  const sumNoise = (edges) => edges.reduce((acc, e) => acc + e.noise, 0);

  function reachable(G, s, t, blocked) {
    if (blocked.has(s) || blocked.has(t)) return false;
    const seen = new Set([s]);
    const q = [s];
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      if (u === t) return true;
      for (const e of G.adj[u]) {
        if (!seen.has(e.to) && !blocked.has(e.to)) { seen.add(e.to); q.push(e.to); }
      }
    }
    return false;
  }

  /* Seeded random numbers so the demo gives the same result every run */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ================================================================
     Q1  BLAST RADIUS — BFS limited to k hops.   O(V + E)
     ================================================================ */
  function blastRadius(G, s, k, blocked = new Set()) {
    const hop = new Map([[s, 0]]);
    const order = [s];
    const q = [s];
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      if (hop.get(u) === k) continue;
      for (const e of G.adj[u]) {
        if (hop.has(e.to) || blocked.has(e.to)) continue;
        hop.set(e.to, hop.get(u) + 1);
        order.push(e.to);
        q.push(e.to);
      }
    }
    const perHop = [];
    hop.forEach((h) => { perHop[h] = (perHop[h] || 0) + 1; });
    return { hop, order, perHop };
  }

  /* ================================================================
     Q2  MOST LIKELY PATH — Dijkstra on w = -ln(p).   O((V + E) log V)
     Maximising p1*p2*...*pk  ==  minimising -ln p1 - ln p2 ... - ln pk
     ================================================================ */
  function dijkstra(G, s, t, blocked = new Set()) {
    const dist = {};
    const prev = {};
    const done = new Set();
    const order = [];
    let relaxations = 0;
    G.nodes.forEach((n) => { dist[n.id] = Infinity; });
    dist[s] = 0;
    const heap = new MinHeap();
    heap.push(s, 0);
    while (heap.size) {
      const { item: u, key: d } = heap.pop();
      if (done.has(u)) continue;
      done.add(u);
      order.push(u);
      if (u === t) break;
      for (const e of G.adj[u]) {
        if (blocked.has(e.to)) continue;
        relaxations++;
        const nd = d + e.w;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prev[e.to] = e;
          heap.push(e.to, nd);
        }
      }
    }
    if (t == null || dist[t] === Infinity) {
      return { found: false, order, checked: order.length, relaxations };
    }
    const pathEdges = [];
    for (let c = t; c !== s; c = prev[c].from) pathEdges.unshift(prev[c]);
    return {
      found: true,
      path: edgesToNodes(s, pathEdges),
      pathEdges,
      prob: Math.exp(-dist[t]),
      noise: sumNoise(pathEdges),
      order,
      checked: order.length,
      relaxations,
    };
  }

  /* BFS shortest path by number of hops (ignores probabilities) */
  function bfsPath(G, s, t, blocked = new Set()) {
    const prev = { [s]: null };
    const q = [s];
    const order = [];
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      order.push(u);
      if (u === t) break;
      for (const e of G.adj[u]) {
        if (e.to in prev || blocked.has(e.to)) continue;
        prev[e.to] = e;
        q.push(e.to);
      }
    }
    if (!(t in prev)) return { found: false, order, checked: order.length };
    const pathEdges = [];
    for (let c = t; c !== s; c = prev[c].from) pathEdges.unshift(prev[c]);
    return { found: true, path: edgesToNodes(s, pathEdges), pathEdges, prob: productP(pathEdges), noise: sumNoise(pathEdges), order, checked: order.length };
  }

  /* Greedy: always jump to the most promising-looking next machine.
     Backs up only when stuck. Fast, but can be fooled. */
  function greedyPath(G, s, t, blocked = new Set()) {
    const visited = new Set([s]);
    const order = [s];
    const stack = [];
    let found = false;
    (function go(u) {
      if (u === t) { found = true; return; }
      const options = G.adj[u].filter((e) => !visited.has(e.to) && !blocked.has(e.to)).sort((a, b) => b.p - a.p);
      for (const e of options) {
        if (visited.has(e.to)) continue;
        visited.add(e.to);
        order.push(e.to);
        stack.push(e);
        go(e.to);
        if (found) return;
        stack.pop();
      }
    })(s);
    if (!found) return { found: false, order, checked: order.length };
    return { found: true, path: edgesToNodes(s, stack), pathEdges: stack.slice(), prob: productP(stack), noise: sumNoise(stack), order, checked: order.length };
  }

  /* Exhaustive backtracking with branch & bound for the best path.
     Bound: chances only shrink as a path grows, so once a partial path
     is already worse than the best complete path, cut that branch. */
  function bestPathBacktracking(G, s, t, blocked = new Set(), useBound = true) {
    let best = 0;
    let bestEdges = null;
    let calls = 0;
    let pruned = 0;
    const onPath = new Set([s]);
    const edges = [];
    (function go(u, prob) {
      calls++;
      if (u === t) {
        if (prob > best) { best = prob; bestEdges = edges.slice(); }
        return;
      }
      for (const e of G.adj[u]) {
        if (onPath.has(e.to) || blocked.has(e.to)) continue;
        const np = prob * e.p;
        if (useBound && np <= best) { pruned++; continue; }
        onPath.add(e.to); edges.push(e);
        go(e.to, np);
        edges.pop(); onPath.delete(e.to);
      }
    })(s, 1);
    if (!bestEdges) return { found: false, calls, pruned, checked: calls };
    return { found: true, path: edgesToNodes(s, bestEdges), pathEdges: bestEdges, prob: best, noise: sumNoise(bestEdges), calls, pruned, checked: calls };
  }

  /* ================================================================
     Q3  QUIET ATTACKER — most likely path with total noise <= budget.
     Shortest path + one budget limit is NP-hard (weakly).
     DP: dp[b][v] = lowest -ln(p) to reach v making exactly b noise.
       dp[0][s] = 0
       dp[b][v] = min over edges (u -> v):  dp[b - noise(u,v)][u] + w(u,v)
     Time O(B * E), table (B + 1) * V  -> pseudo-polynomial (like knapsack)
     ================================================================ */
  function quietPathDP(G, s, t, budget, blocked = new Set()) {
    const V = G.nodes.length;
    const idx = (id) => G.byId[id].index;
    const dp = [];
    const par = [];
    for (let b = 0; b <= budget; b++) {
      dp.push(new Float64Array(V).fill(Infinity));
      par.push(new Array(V).fill(null));
    }
    dp[0][idx(s)] = 0;
    let cellUpdates = 0;
    for (let b = 1; b <= budget; b++) {
      for (const e of G.edges) {
        if (e.noise > b || blocked.has(e.to) || blocked.has(e.from)) continue;
        const from = dp[b - e.noise][idx(e.from)];
        if (from === Infinity) continue;
        const cand = from + e.w;
        cellUpdates++;
        if (cand < dp[b][idx(e.to)]) { dp[b][idx(e.to)] = cand; par[b][idx(e.to)] = e; }
      }
    }
    let bestB = -1;
    let bestCost = Infinity;
    for (let b = 0; b <= budget; b++) {
      if (dp[b][idx(t)] < bestCost) { bestCost = dp[b][idx(t)]; bestB = b; }
    }
    const tableSize = (budget + 1) * V;
    if (bestB < 0) return { found: false, tableSize, cellUpdates };
    const pathEdges = [];
    let v = t;
    let b = bestB;
    while (!(v === s && b === 0)) {
      const e = par[b][idx(v)];
      pathEdges.unshift(e);
      b -= e.noise;
      v = e.from;
    }
    return { found: true, path: edgesToNodes(s, pathEdges), pathEdges, prob: Math.exp(-bestCost), noise: bestB, tableSize, cellUpdates };
  }

  /* ================================================================
     Q4  IPS LOCKDOWN — cheapest set of machines to harden so the target
     becomes unreachable  ==  minimum vertex cut.
     Trick: split every machine v into v_in -> v_out with
            capacity = cost to harden v. Links get capacity INF.
     Max-flow (Ford-Fulkerson with BFS = Edmonds-Karp) then
     Max-flow value == min cut cost  (Max-flow Min-cut theorem).
     unit = true  -> every machine costs 1, so max-flow = number of
     completely separate attack routes (Menger's theorem).
     Time O(V * E^2)
     ================================================================ */
  function minVertexCut(G, s, t, blocked = new Set(), unit = false) {
    // s may be one machine or a list of machines the attacker may already hold
    const sources = Array.isArray(s) ? s : [s];
    const isSource = new Set(sources);
    const n = G.nodes.length;
    const N = 2 * n + 1; // last index = super source (used when there are many sources)
    const to = [];
    const cap = [];
    const adjF = Array.from({ length: N }, () => []);
    const add = (u, v, c) => {
      adjF[u].push(to.length); to.push(v); cap.push(c);
      adjF[v].push(to.length); to.push(u); cap.push(0);
    };
    G.nodes.forEach((nd, i) => {
      if (blocked.has(nd.id)) return;
      const c = isSource.has(nd.id) || nd.id === t ? INF : unit ? 1 : nd.cost;
      add(2 * i, 2 * i + 1, c);
    });
    G.edges.forEach((e) => {
      if (blocked.has(e.from) || blocked.has(e.to)) return;
      add(2 * G.byId[e.from].index + 1, 2 * G.byId[e.to].index, INF);
    });
    const SUPER = 2 * n;
    sources.forEach((id) => { if (!blocked.has(id)) add(SUPER, 2 * G.byId[id].index, INF); });
    const src = sources.length === 1 ? 2 * G.byId[sources[0]].index : SUPER;
    const snk = 2 * G.byId[t].index + 1;
    if (isSource.has(t)) return { separable: false };

    let flow = 0;
    const augPaths = [];
    for (;;) {
      const parentEdge = new Int32Array(N).fill(-1);
      const seen = new Uint8Array(N);
      seen[src] = 1;
      const q = [src];
      for (let h = 0; h < q.length && !seen[snk]; h++) {
        const u = q[h];
        for (const id of adjF[u]) {
          if (!seen[to[id]] && cap[id] > 0) { seen[to[id]] = 1; parentEdge[to[id]] = id; q.push(to[id]); }
        }
      }
      if (!seen[snk]) break;
      let bottleneck = INF;
      for (let v = snk; v !== src; v = to[parentEdge[v] ^ 1]) bottleneck = Math.min(bottleneck, cap[parentEdge[v]]);
      if (bottleneck >= INF) return { separable: false };
      const machines = [];
      for (let v = snk; v !== src; v = to[parentEdge[v] ^ 1]) {
        cap[parentEdge[v]] -= bottleneck;
        cap[parentEdge[v] ^ 1] += bottleneck;
        const m = G.nodes[v >> 1].id;
        if (machines[0] !== m) machines.unshift(m);
      }
      if (src !== SUPER && machines[0] !== sources[0]) machines.unshift(sources[0]);
      augPaths.push({ nodes: machines, amount: bottleneck });
      flow += bottleneck;
    }
    // Min cut = machines whose "in" side is reachable in the residual graph but "out" side is not
    const seen = new Uint8Array(N);
    seen[src] = 1;
    const q = [src];
    for (let h = 0; h < q.length; h++) {
      for (const id of adjF[q[h]]) if (!seen[to[id]] && cap[id] > 0) { seen[to[id]] = 1; q.push(to[id]); }
    }
    const cutNodes = [];
    G.nodes.forEach((nd, i) => {
      if (blocked.has(nd.id) || isSource.has(nd.id) || nd.id === t) return;
      if (seen[2 * i] && !seen[2 * i + 1]) cutNodes.push(nd.id);
    });
    const cutCost = cutNodes.reduce((acc, id) => acc + (unit ? 1 : G.byId[id].cost), 0);
    return { separable: true, cutNodes, cutCost, maxFlow: flow, augPaths, augmentations: augPaths.length };
  }

  /* Brute force: try every set of machines (used only to verify the cut) */
  function bruteForceMinCut(G, s, t, blocked = new Set()) {
    const cand = G.nodes.map((n) => n.id).filter((id) => id !== s && id !== t && !blocked.has(id));
    let best = Infinity;
    let bestSet = null;
    let checked = 0;
    const total = 1 << cand.length;
    for (let mask = 0; mask < total; mask++) {
      let cost = 0;
      const set = new Set(blocked);
      for (let j = 0; j < cand.length; j++) if (mask & (1 << j)) { cost += G.byId[cand[j]].cost; set.add(cand[j]); }
      if (cost >= best) continue;
      checked++;
      if (!reachable(G, s, t, set)) { best = cost; bestSet = [...set].filter((x) => !blocked.has(x)); }
    }
    return { cost: best, set: bestSet, subsets: total, checked };
  }

  /* ================================================================
     Q5  IDS PLACEMENT — only k sensors. Which machines do they watch
     so the largest share of likely attack routes is seen?
     Step 1: backtracking lists attack routes (prune routes < minProb)
     Step 2a: Greedy  — repeatedly add the sensor with the biggest gain
     Step 2b: Exact   — branch & bound over sets of k machines
     This is Maximum Coverage: NP-hard. Greedy is fast but not always
     optimal (it is guaranteed to reach at least ~63% of the best).
     ILP model (shown in the UI / README):
       maximise  sum_P prob(P) * y_P
       s.t.      y_P <= sum_{v in P} x_v   for every route P
                 sum_v x_v <= k,   x, y in {0,1}
     ================================================================ */
  function enumeratePaths(G, s, t, blocked = new Set(), opts = {}) {
    const minProb = opts.minProb ?? 0;
    const maxPaths = opts.maxPaths ?? 20000;
    const paths = [];
    const onPath = new Set([s]);
    const nodes = [s];
    const edges = [];
    let calls = 0;
    let pruned = 0;
    (function go(u, prob) {
      calls++;
      if (u === t) { paths.push({ nodes: nodes.slice(), edges: edges.slice(), prob }); return; }
      if (paths.length >= maxPaths) return;
      for (const e of G.adj[u]) {
        if (onPath.has(e.to) || blocked.has(e.to)) continue;
        const np = prob * e.p;
        if (np < minProb) { pruned++; continue; }
        onPath.add(e.to); nodes.push(e.to); edges.push(e);
        go(e.to, np);
        edges.pop(); nodes.pop(); onPath.delete(e.to);
      }
    })(s, 1);
    paths.sort((a, b) => b.prob - a.prob);
    return { paths, calls, pruned, truncated: paths.length >= maxPaths };
  }

  function coverageIndex(paths, candidates) {
    const pathsOf = {};
    candidates.forEach((c) => { pathsOf[c] = []; });
    paths.forEach((p, i) => p.nodes.forEach((v) => { if (pathsOf[v]) pathsOf[v].push(i); }));
    const total = paths.reduce((acc, p) => acc + p.prob, 0);
    return { pathsOf, total };
  }

  function coverageOf(paths, set) {
    let covered = 0;
    let total = 0;
    for (const p of paths) {
      total += p.prob;
      if (p.nodes.some((v) => set.has(v))) covered += p.prob;
    }
    return total ? covered / total : 0;
  }

  function idsGreedy(paths, candidates, k) {
    const { pathsOf, total } = coverageIndex(paths, candidates);
    const covered = new Uint8Array(paths.length);
    const chosen = [];
    const steps = [];
    let cov = 0;
    let evals = 0;
    for (let r = 0; r < k; r++) {
      let best = null;
      let bestGain = -1;
      for (const c of candidates) {
        if (chosen.includes(c)) continue;
        evals++;
        let g = 0;
        for (const i of pathsOf[c]) if (!covered[i]) g += paths[i].prob;
        if (g > bestGain + 1e-12) { bestGain = g; best = c; }
      }
      if (best === null) break;
      chosen.push(best);
      for (const i of pathsOf[best]) covered[i] = 1;
      cov += bestGain;
      steps.push({ node: best, gain: total ? bestGain / total : 0 });
    }
    return { chosen, coverage: total ? cov / total : 0, evals, steps };
  }

  function idsOptimal(paths, candidates, k) {
    const { pathsOf, total } = coverageIndex(paths, candidates);
    const hits = new Uint16Array(paths.length);
    const single = (c) => pathsOf[c].reduce((acc, i) => acc + paths[i].prob, 0);
    const cand = candidates.slice().sort((a, b) => single(b) - single(a));
    const gain = (c) => { let g = 0; for (const i of pathsOf[c]) if (hits[i] === 0) g += paths[i].prob; return g; };
    let best = -1;
    let bestSet = [];
    let explored = 0;
    let pruned = 0;
    let fullSets = 0;
    const chosen = [];
    (function rec(start, cov) {
      explored++;
      if (cov > best + 1e-12) { best = cov; bestSet = chosen.slice(); }
      if (chosen.length === k) { fullSets++; return; }
      if (start === cand.length) return;
      // Upper bound (valid because coverage has diminishing returns):
      // current + the r biggest single gains still available
      const r = k - chosen.length;
      const gains = [];
      for (let j = start; j < cand.length; j++) gains.push(gain(cand[j]));
      gains.sort((a, b) => b - a);
      let ub = cov;
      for (let j = 0; j < r && j < gains.length; j++) ub += gains[j];
      if (ub <= best + 1e-12) { pruned++; return; }
      for (let j = start; j < cand.length; j++) {
        const c = cand[j];
        const g = gain(c);
        chosen.push(c);
        for (const i of pathsOf[c]) hits[i]++;
        rec(j + 1, cov + g);
        for (const i of pathsOf[c]) hits[i]--;
        chosen.pop();
      }
    })(0, 0);
    return { chosen: bestSet, coverage: total ? best / total : 0, explored, pruned, fullSets, combinations: nCr(cand.length, k) };
  }

  function idsBruteForce(paths, candidates, k) {
    let best = -1;
    let bestSet = [];
    const chosen = [];
    (function rec(start) {
      if (chosen.length === k) {
        const c = coverageOf(paths, new Set(chosen));
        if (c > best + 1e-12) { best = c; bestSet = chosen.slice(); }
        return;
      }
      for (let j = start; j < candidates.length; j++) { chosen.push(candidates[j]); rec(j + 1); chosen.pop(); }
    })(0);
    return { chosen: bestSet, coverage: best };
  }

  function nCr(n, r) {
    if (r < 0 || r > n) return 0;
    let x = 1;
    for (let i = 1; i <= r; i++) x = (x * (n - r + i)) / i;
    return Math.round(x);
  }

  /* ================================================================
     Q6  BREACH CHANCE — Monte Carlo (randomised algorithm).
     Each simulated attack: every exploit randomly works or fails with
     its own chance p. Hardened (IPS) machines can't be entered. If a
     working route exists the attacker takes the shortest one; every
     IDS sensor on that route catches them with chance detectProb.
     Computing this chance exactly is #P-hard, so we estimate it.
     Error shrinks like 1/sqrt(trials).   Time O(trials * (V + E))
     ================================================================ */
  function monteCarlo(G, s, t, opts = {}) {
    const blocked = opts.blocked || new Set();
    const sensors = opts.sensors || new Set();
    const trials = opts.trials ?? 10000;
    const detectProb = opts.detectProb ?? 0.9;
    const rand = mulberry32(opts.seed ?? 2026);
    const n = G.nodes.length;
    const idx = (id) => G.byId[id].index;
    const adjI = G.nodes.map((nd) => G.adj[nd.id].map((e) => ({ to: idx(e.to), p: e.p })));
    const blk = new Uint8Array(n);
    blocked.forEach((id) => { blk[idx(id)] = 1; });
    const sen = new Uint8Array(n);
    sensors.forEach((id) => { sen[idx(id)] = 1; });
    const si = idx(s);
    const ti = idx(t);
    const parent = new Int32Array(n);
    const queue = new Int32Array(n);
    let breached = 0;
    let caught = 0;
    let stopped = 0;
    const t0 = now();
    for (let k = 0; k < trials; k++) {
      parent.fill(-2);
      parent[si] = -1;
      let qh = 0;
      let qt = 0;
      queue[qt++] = si;
      let found = false;
      while (qh < qt) {
        const u = queue[qh++];
        if (u === ti) { found = true; break; }
        for (const e of adjI[u]) {
          if (parent[e.to] !== -2 || blk[e.to]) continue;
          if (rand() < e.p) { parent[e.to] = u; queue[qt++] = e.to; }
        }
      }
      if (!found) { stopped++; continue; }
      let seen = false;
      for (let v = ti; v !== -1; v = parent[v]) {
        if (v !== si && sen[v] && rand() < detectProb) { seen = true; break; }
      }
      if (seen) caught++; else breached++;
    }
    const rate = breached / trials;
    return {
      trials, breached, caught, stopped,
      breachRate: rate,
      caughtRate: caught / trials,
      stoppedRate: stopped / trials,
      margin: 1.96 * Math.sqrt((rate * (1 - rate)) / trials),
      ms: now() - t0,
    };
  }

  /* ================================================================
     BENCHMARK — random company networks of growing size
     ================================================================ */
  function randomNetwork(n, avgDegree = 3, seed = 7) {
    const rand = mulberry32(seed);
    const nodes = [];
    for (let i = 0; i < n; i++) nodes.push({ id: 'n' + i, label: 'n' + i, cost: 1 + Math.floor(rand() * 9), x: 0, y: 0 });
    const edges = [];
    for (let i = 0; i < n - 1; i++) {
      edges.push({ from: 'n' + i, to: 'n' + (i + 1), p: 0.2 + rand() * 0.75, noise: 1 + Math.floor(rand() * 5), tech: '' });
      for (let d = 1; d < avgDegree; d++) {
        const j = Math.floor(rand() * n);
        if (j !== i) edges.push({ from: 'n' + i, to: 'n' + j, p: 0.2 + rand() * 0.75, noise: 1 + Math.floor(rand() * 5), tech: '' });
      }
    }
    return { nodes, edges };
  }

  function timeIt(fn) {
    let runs = 0;
    const t0 = now();
    do { fn(); runs++; } while (now() - t0 < 25 && runs < 500);
    return (now() - t0) / runs;
  }

  function benchmark(sizes = [250, 500, 1000, 2000, 4000, 8000], build) {
    const rows = [];
    for (const n of sizes) {
      const G = build(randomNetwork(n));
      const E = G.edges.length;
      const last = 'n' + (n - 1);
      rows.push({
        n, E,
        bfs: timeIt(() => blastRadius(G, 'n0', Infinity)),
        dijkstra: timeIt(() => dijkstra(G, 'n0', null)),
        mincut: n <= 2000 ? timeIt(() => minVertexCut(G, 'n0', last)) : null,
        theoryBfs: n + E,
        theoryDijkstra: (n + E) * Math.log2(n),
      });
    }
    return rows;
  }

  /* ================================================================
     SELF-CHECK — compare every clever algorithm with brute force
     ================================================================ */
  function selfCheck(G, s, t) {
    const out = [];
    const close = (a, b) => Math.abs(a - b) < 1e-9;

    // 1. Dijkstra vs exhaustive backtracking, for every reachable machine
    let ok = true;
    let tested = 0;
    for (const nd of G.nodes) {
      if (nd.id === s) continue;
      const d = dijkstra(G, s, nd.id);
      const b = bestPathBacktracking(G, s, nd.id, new Set(), false);
      if (d.found !== b.found || (d.found && !close(d.prob, b.prob))) ok = false;
      tested++;
    }
    out.push({ name: 'Dijkstra (−ln p) = exhaustive search', ok, detail: `checked best path to all ${tested} machines` });

    // 2. Branch & bound gives the same answer as plain backtracking but does less work
    const bb = bestPathBacktracking(G, s, t, new Set(), true);
    const plain = bestPathBacktracking(G, s, t, new Set(), false);
    out.push({ name: 'Branch & bound = plain backtracking', ok: bb.found === plain.found && (!bb.found || close(bb.prob, plain.prob)), detail: `${bb.calls} calls instead of ${plain.calls}` });

    // 3. Min vertex cut vs trying every subset
    const cut = minVertexCut(G, s, t);
    const brute = bruteForceMinCut(G, s, t);
    out.push({
      name: 'Min-cut = brute force over every set of machines',
      ok: cut.separable && cut.cutCost === brute.cost,
      detail: cut.separable ? `cost ${cut.cutCost} vs ${brute.cost}, brute force tried ${brute.subsets.toLocaleString()} sets` : 'target cannot be separated',
    });

    // 4. Max-flow value = min-cut cost (strong duality)
    out.push({ name: 'Max-flow value = min-cut cost', ok: cut.separable && cut.maxFlow === cut.cutCost, detail: cut.separable ? `flow ${cut.maxFlow}, cut ${cut.cutCost}` : '' });

    // 5. Cut really disconnects the target
    out.push({ name: 'Hardening the cut makes the target unreachable', ok: cut.separable && !reachable(G, s, t, new Set(cut.cutNodes)), detail: cut.separable ? cut.cutNodes.map((id) => G.byId[id].label).join(', ') : '' });

    // 6. IDS branch & bound vs brute force for k = 1..3
    const { paths } = enumeratePaths(G, s, t, new Set(), { minProb: 0 });
    const cands = G.nodes.map((n) => n.id).filter((id) => id !== s && id !== t);
    let idsOk = true;
    for (let k = 1; k <= 3; k++) {
      const a = idsOptimal(paths, cands, k);
      const b = idsBruteForce(paths, cands, k);
      if (!close(a.coverage, b.coverage)) idsOk = false;
    }
    out.push({ name: 'IDS branch & bound = brute force (k = 1, 2, 3)', ok: idsOk, detail: `${paths.length} attack routes, ${cands.length} candidate machines` });

    // 7. Quiet DP with a huge noise budget = Dijkstra
    const dp = quietPathDP(G, s, t, 60);
    const dj = dijkstra(G, s, t);
    out.push({ name: 'Quiet-attacker DP with no limit = Dijkstra', ok: dp.found === dj.found && (!dp.found || close(dp.prob, dj.prob)), detail: dp.found ? `${(dp.prob * 100).toFixed(2)}% both` : '' });

    return out;
  }

  function now() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  const Algo = {
    INF, MinHeap, reachable, productP,
    blastRadius, dijkstra, bfsPath, greedyPath, bestPathBacktracking,
    quietPathDP, minVertexCut, bruteForceMinCut,
    enumeratePaths, coverageOf, idsGreedy, idsOptimal, idsBruteForce, nCr,
    monteCarlo, randomNetwork, benchmark, selfCheck,
  };
  global.Algo = Algo;
  if (typeof module !== 'undefined') module.exports = Algo;
})(typeof window !== 'undefined' ? window : globalThis);
