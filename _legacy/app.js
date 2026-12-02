/* =====================================================================
   app.js — connects buttons, the map and the algorithms
   ===================================================================== */
(function () {
  'use strict';

  const Gbase = buildGraph(NETWORK); // the network with no security measures
  let G = Gbase;                       // the network as it is now (measures applied)
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (sel) => document.querySelector(sel);
  const L = (id) => G.byId[id].label;
  const pct = (x, d = 1) => (x * 100).toFixed(d) + '%';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- state ---------------- */
  const state = {
    start: 'lap1',
    target: 'db',
    hardened: new Set(),
    sensors: new Set(),
    controls: new Set(),
    tool: 'inspect',
    showProb: true,
  };
  function overlays() {
    return {
      explored: new Set(), pathNodes: new Set(), pathEdgeIds: new Set(), altEdgeIds: new Set(),
      flowEdgeIds: new Set(), cut: new Set(), dim: new Set(), dimEdges: new Set(), badges: {}, subs: {},
    };
  }
  function clearOverlays() { Object.assign(state, overlays()); }
  clearOverlays();

  function render() { Viz.update(state); renderLive(); }

  /* Security measures change exploit chances, so rebuild the graph */
  function rebuildGraph() {
    G = buildGraph(withControls(NETWORK, state.controls));
    Viz.setGraph(G);
  }
  const C = (id) => CONTROLS.find((c) => c.id === id);
  const controlsCost = (ids) => [...ids].reduce((a, id) => a + C(id).cost, 0);
  const measureHtml = (ids) => `<ul class="measures">${[...ids].map((id) => {
    const c = C(id);
    return `<li><div class="m-head"><b>${esc(c.name)}</b><span class="m-cost">cost ${c.cost}</span></div><p>${esc(c.what)}</p><small>${esc(c.mitre)}</small></li>`;
  }).join('')}</ul>`;

  /* ---------------- run control (so a new click cancels an animation) ---------------- */
  let runToken = 0;
  function begin(stepName) {
    runToken++;
    const mine = runToken;
    clearOverlays();
    markStep(stepName);
    render();
    return () => mine !== runToken;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? 0 : ms));
  function markStep(name) {
    document.querySelectorAll('.step').forEach((s) => s.classList.toggle('active', s.dataset.step === name));
  }

  function showPath(res, kind = 'path') {
    const set = kind === 'path' ? state.pathEdgeIds : state.altEdgeIds;
    res.pathEdges.forEach((e) => set.add(e.id));
    if (kind === 'path') res.path.forEach((id) => state.pathNodes.add(id));
  }

  /* ---------------- result panel ---------------- */
  function result({ title, lead, stats = [], body = '', how = null, extra = '' }) {
    const statHtml = stats.length
      ? `<div class="stats">${stats.map((s) => `<div class="stat ${s.tone || ''}"><span class="v">${s.value}</span><span class="k">${s.label}</span></div>`).join('')}</div>`
      : '';
    const howHtml = how
      ? `<div class="how"><h4>How it works</h4><dl><dt>Algorithm</dt><dd>${how.algo}</dd><dt>Time</dt><dd>${how.time}</dd><dt>Syllabus</dt><dd>${how.unit}</dd></dl></div>`
      : '';
    $('#result').innerHTML = `<h2>${title}</h2>${lead ? `<p class="lead">${lead}</p>` : ''}${statHtml}${body}${extra}${howHtml}`;
    $('#result').scrollTop = 0;
  }
  const routeHtml = (path) => `<ol class="route">${path.map((id) => `<li>${esc(L(id))}</li>`).join('')}</ol>`;

  /* ---------------- live risk strip ---------------- */
  function renderLive() {
    const d = Algo.dijkstra(G, state.start, state.target, state.hardened);
    const mc = Algo.monteCarlo(G, state.start, state.target, { blocked: state.hardened, sensors: state.sensors, trials: 10000 });
    const hardCost = [...state.hardened].reduce((a, id) => a + G.byId[id].cost, 0);
    const list = (set) => (set.size ? [...set].map(L).join(', ') : 'none');
    $('#live').innerHTML = `
      <div class="live-item"><span class="k">Attacker's best route</span><span class="v ${d.found ? 'bad' : 'good'}">${d.found ? pct(d.prob) : 'no route'}</span></div>
      <div class="live-item"><span class="k">Breach chance</span><span class="v ${mc.breachRate > 0.05 ? 'bad' : 'good'}">${pct(mc.breachRate, mc.breachRate < 0.1 ? 1 : 0)}</span></div>
      <div class="live-item wide"><span class="k">Hardened by IPS${state.hardened.size ? ` (cost ${hardCost})` : ''}</span><span class="v small">${esc(list(state.hardened))}</span></div>
      <div class="live-item wide"><span class="k">IDS sensors</span><span class="v small">${esc(list(state.sensors))}</span></div>
      <div class="live-item wide"><span class="k">Security measures${state.controls.size ? ` (cost ${controlsCost(state.controls)})` : ''}</span><span class="v small">${state.controls.size ? esc([...state.controls].map((id) => C(id).short).join(', ')) : 'none'}</span></div>`;
  }

  /* =========================================================
     INTRO
     ========================================================= */
  function intro() {
    result({
      title: 'A company network under attack',
      lead: `The <b>${esc(L(state.start))}</b> has been hacked through a phishing email. The attacker wants the <b>${esc(L(state.target))}</b>.`,
      body: `
        <p>Every arrow is one hacking step, labelled with its real MITRE ATT&amp;CK technique and the chance it works. Hover an arrow or machine to read it.</p>
        <p>Work down the questions on the left. First we <b>predict</b> the attack, then we <b>stop</b> it, then we <b>prove</b> the defence works. Each question needs a different algorithm:</p>
        <ul class="plain">
          <li>Predict: BFS, Dijkstra, dynamic programming</li>
          <li>Prevent: best security measures for a budget (greedy vs branch &amp; bound)</li>
          <li>Block: max-flow min-cut for the IPS lockdown</li>
          <li>Detect: IDS sensor placement (NP-hard)</li>
          <li>Respond: min-cut containment when an alarm fires</li>
          <li>Prove: Monte Carlo breach chance and a printable defence plan</li>
        </ul>
        <p class="note">This is a simulation. No real machine is scanned or attacked, and every number is made up.</p>`,
    });
  }

  /* =========================================================
     Q1 BLAST RADIUS — BFS
     ========================================================= */
  async function runBlast() {
    const cancelled = begin('blast');
    const k = +$('#hopK').value;
    const r = Algo.blastRadius(G, state.start, k, state.hardened);
    G.nodes.forEach((n) => { if (!r.hop.has(n.id)) state.dim.add(n.id); });
    G.edges.forEach((e) => { if (!(r.hop.has(e.from) && r.hop.has(e.to) && r.hop.get(e.to) === r.hop.get(e.from) + 1)) state.dimEdges.add(e.id); else state.flowEdgeIds.add(e.id); });
    for (let h = 0; h <= k; h++) {
      if (cancelled()) return;
      r.hop.forEach((hop, id) => { if (hop === h) { state.explored.add(id); state.subs[id] = h === 0 ? 'hacked' : `hop ${h}`; } });
      render();
      await wait(380);
    }
    const reached = r.hop.size - 1;
    const crowns = [...r.hop.keys()].filter((id) => G.byId[id].crown);
    result({
      title: 'Which machines are in danger?',
      lead: `Within <b>${k} hop${k > 1 ? 's' : ''}</b> of the ${esc(L(state.start))}, the attacker can already reach <b>${reached} of ${G.nodes.length - 1}</b> machines.`,
      stats: [
        { value: reached, label: 'machines at risk', tone: 'bad' },
        { value: r.perHop.slice(1).join(' + ') || '0', label: 'per hop' },
        { value: crowns.length ? crowns.length : 'none', label: 'databases in reach', tone: crowns.length ? 'bad' : 'good' },
      ],
      body: `<p>Think of a drop of ink on paper: BFS spreads out one ring at a time. Ring 1 is every machine one step away, ring 2 is two steps away, and so on.</p>
             <p>Try moving the hops slider up to see how fast the danger spreads.</p>`,
      how: { algo: 'Breadth-first search, stopped after k levels', time: 'O(V + E)', unit: 'Unit I: graph traversals (BFS)' },
    });
  }

  /* =========================================================
     Q2 MOST LIKELY PATH — Dijkstra on -ln(p)
     ========================================================= */
  async function runLikely() {
    const cancelled = begin('likely');
    const d = Algo.dijkstra(G, state.start, state.target, state.hardened);
    for (const id of d.order) {
      if (cancelled()) return;
      state.explored.add(id);
      state.subs[id] = `#${state.explored.size}`;
      render();
      await wait(150);
    }
    if (!d.found) return noRoute('likely');
    for (const e of d.pathEdges) {
      if (cancelled()) return;
      state.pathEdgeIds.add(e.id);
      state.pathNodes.add(e.from); state.pathNodes.add(e.to);
      render();
      await wait(260);
    }
    const bfs = Algo.bfsPath(G, state.start, state.target, state.hardened);
    const bfsDifferent = bfs.found && bfs.path.join() !== d.path.join();
    if (bfsDifferent) { showPath(bfs, 'alt'); render(); }
    const rows = d.pathEdges.map((e) => `<tr><td>${esc(L(e.from))} → ${esc(L(e.to))}<small>${esc(e.tech)}</small></td><td>${pct(e.p, 0)}</td><td>${e.w.toFixed(3)}</td></tr>`).join('');
    result({
      title: 'What is the most likely way in?',
      lead: 'The attacker\'s best bet, out of every possible route:',
      stats: [
        { value: pct(d.prob), label: 'chance this route works', tone: 'bad' },
        { value: d.pathEdges.length, label: 'hacking steps' },
        { value: d.checked, label: 'machines Dijkstra checked' },
      ],
      body: `${routeHtml(d.path)}
        <h3>The trick: turn "multiply" into "add"</h3>
        <p>A route only works if <i>every</i> step works, so we multiply chances. Dijkstra can only add. Taking −ln(p) of each chance fixes that: adding the logs is the same as multiplying the chances, and since p ≤ 1, −ln(p) is never negative, so Dijkstra stays correct.</p>
        <table class="tbl"><thead><tr><th>Step</th><th>Chance</th><th>−ln p</th></tr></thead><tbody>${rows}</tbody>
        <tfoot><tr><td>Total</td><td>${pct(d.prob)}</td><td>${(-Math.log(d.prob)).toFixed(3)}</td></tr></tfoot></table>
        ${bfsDifferent ? `<p class="callout">The dashed line is the route with the <b>fewest hops</b> (what BFS finds). It only works <b>${pct(bfs.prob)}</b> of the time. Fewer steps does not mean more likely.</p>` : ''}`,
      how: { algo: 'Dijkstra with a binary heap on weights −ln(p)', time: 'O((V + E) log V)', unit: 'Unit IV: greedy, shortest paths and correctness proof' },
    });
  }

  function noRoute(step) {
    result({
      title: 'The target is unreachable',
      lead: `With the current defences there is no route from the ${esc(L(state.start))} to the ${esc(L(state.target))}.`,
      body: '<p>Clear the defences or pick a different start to try again.</p>',
    });
    markStep(step);
  }

  /* =========================================================
     Q3 QUIET ATTACKER — DP over noise budget
     ========================================================= */
  async function runQuiet() {
    const cancelled = begin('quiet');
    const B = +$('#noiseB').value;
    const q = Algo.quietPathDP(G, state.start, state.target, B, state.hardened);
    const loud = Algo.dijkstra(G, state.start, state.target, state.hardened);
    if (loud.found) { showPath(loud, 'alt'); render(); await wait(350); }
    if (cancelled()) return;
    if (!q.found) {
      render();
      result({
        title: 'What if the attacker stays quiet?',
        lead: `No route makes ${B} noise or less. Raise the noise budget and run it again.`,
        how: { algo: 'Dynamic programming over (machine, noise used)', time: 'O(B × E), pseudo-polynomial', unit: 'Unit III: dynamic programming' },
      });
      return;
    }
    for (const e of q.pathEdges) {
      if (cancelled()) return;
      state.pathEdgeIds.add(e.id);
      state.pathNodes.add(e.from); state.pathNodes.add(e.to);
      state.subs[e.to] = `noise ${e.noise}`;
      render();
      await wait(260);
    }
    const same = loud.found && loud.path.join() === q.path.join();
    result({
      title: 'What if the attacker stays quiet?',
      lead: `Loud steps (like brute force) set off alarms. With a noise budget of <b>${B}</b>, the attacker's best quiet route is:`,
      stats: [
        { value: pct(q.prob), label: 'chance it works', tone: 'bad' },
        { value: `${q.noise} / ${B}`, label: 'noise used' },
        { value: loud.found ? pct(loud.prob) : '–', label: 'loud route (dashed)' },
      ],
      body: `${routeHtml(q.path)}
        ${same ? '<p class="callout">With this budget the quiet route is the same as the loud one. Lower the budget to force a different route.</p>' : '<p class="callout">The quiet route is different from the loud one. Dijkstra alone cannot find it because it ignores the noise limit.</p>'}
        <h3>Why DP?</h3>
        <p>It is like packing a bag with a weight limit (knapsack): the noise budget is the bag size. We fill a table where each cell says "best chance of reaching this machine using exactly this much noise".</p>
        <pre class="code">dp[0][start] = 0
dp[b][v] = min over arrows u→v:
    dp[b − noise(u,v)][u] − ln p(u,v)</pre>
        <p>Table size here: (${B} + 1) × ${G.nodes.length} = ${q.tableSize} cells. Adding just one limit to shortest path makes it NP-hard, so this DP is pseudo-polynomial: fast only because the budget is a small number.</p>`,
      how: { algo: 'Dynamic programming over (machine, noise used)', time: 'O(B × E), pseudo-polynomial', unit: 'Unit III: dynamic programming; Unit VI: NP-hardness' },
    });
  }

  /* =========================================================
     Q4 IPS LOCKDOWN — min vertex cut via max-flow
     ========================================================= */
  let lastCut = null;
  async function runCut() {
    const cancelled = begin('ips');
    const c = Algo.minVertexCut(G, state.start, state.target, state.hardened);
    const u = Algo.minVertexCut(G, state.start, state.target, state.hardened, true);
    if (!c.separable) {
      result({ title: 'What is the cheapest lockdown?', lead: `The ${esc(L(state.start))} connects straight to the ${esc(L(state.target))}, so hardening machines in between cannot stop it.` });
      return;
    }
    if (!Algo.reachable(G, state.start, state.target, state.hardened)) return noRoute('ips');
    G.nodes.forEach((n) => { if (n.id !== state.start && n.id !== state.target && n.cost < 99) state.subs[n.id] = `cost ${n.cost}`; });
    for (const ap of c.augPaths) {
      if (cancelled()) return;
      for (let i = 0; i + 1 < ap.nodes.length; i++) {
        const e = G.adj[ap.nodes[i]].find((x) => x.to === ap.nodes[i + 1]);
        if (e) state.flowEdgeIds.add(e.id);
      }
      render();
      await wait(450);
    }
    if (cancelled()) return;
    c.cutNodes.forEach((id) => { state.cut.add(id); state.badges[id] = { text: 'harden', kind: 'defend' }; });
    render();
    lastCut = c.cutNodes;
    result({
      title: 'What is the cheapest lockdown?',
      lead: `Harden these ${c.cutNodes.length} machines and the ${esc(L(state.target))} becomes unreachable:`,
      stats: [
        { value: c.cutNodes.length, label: 'machines to harden', tone: 'good' },
        { value: c.cutCost, label: 'total hardening cost' },
        { value: u.maxFlow, label: 'fully separate attack routes' },
      ],
      body: `<ol class="route defend">${c.cutNodes.map((id) => `<li>${esc(L(id))} <small>cost ${G.byId[id].cost}</small></li>`).join('')}</ol>
        <div class="btnrow"><button id="applyCut" class="primary">Harden these machines</button></div>
        <h3>How we know it's the cheapest</h3>
        <p>Picture water pipes. Each machine is a valve whose width is its hardening cost. Max-flow pushes as much "attack water" as possible from start to target (the blue lines). The narrowest set of valves that limits the water is the min cut.</p>
        <p class="callout"><b>Proof:</b> max-flow = ${c.maxFlow} and the cut costs ${c.cutCost}. They are equal, so by the max-flow min-cut theorem no cheaper lockdown exists.</p>
        <p>With every machine counted as cost 1, the flow is ${u.maxFlow}: there are ${u.maxFlow} attack routes that share no machines, so you can never stop the attack with fewer than ${u.maxFlow} machines (Menger's theorem).</p>
        <h3>Node splitting</h3>
        <p>Max-flow cuts arrows, but we want to cut machines. So each machine v becomes two points, v<sub>in</sub> → v<sub>out</sub>, joined by one arrow whose capacity is v's hardening cost. Cutting that arrow means hardening the machine.</p>`,
      how: { algo: 'Ford-Fulkerson with BFS (Edmonds-Karp) on a node-split graph', time: 'O(V × E²)', unit: 'Unit V: network flow, cuts, max-flow min-cut theorem' },
    });
    $('#applyCut').addEventListener('click', () => {
      c.cutNodes.forEach((id) => { state.hardened.add(id); state.sensors.delete(id); });
      clearOverlays();
      render();
      runLikelyQuiet();
    });
  }

  function runLikelyQuiet() {
    const d = Algo.dijkstra(G, state.start, state.target, state.hardened);
    if (d.found) { showPath(d); render(); }
    result({
      title: d.found ? 'Defences updated' : 'Target is now unreachable',
      lead: d.found
        ? `The attacker re-routes. Their best route now works ${pct(d.prob)} of the time.`
        : `Every route to the ${esc(L(state.target))} now passes a hardened machine.`,
      body: d.found ? routeHtml(d.path) : '<p>Run question 6 to see the breach chance before and after.</p>',
    });
  }

  /* Red vs Blue: the attacker attacks, the defender hardens one machine, repeat */
  async function runRedBlue() {
    const cancelled = begin('ips');
    const c = Algo.minVertexCut(G, state.start, state.target, state.hardened);
    if (!c.separable) return runCut();
    const log = [];
    const draw = (status) => result({
      title: 'Red vs Blue',
      lead: 'Red (attacker) takes the most likely route. Blue (defender) hardens one machine from the min cut. Red re-routes. Repeat.',
      body: `<ol class="rounds">${log.join('')}</ol>${status}`,
      how: { algo: 'Dijkstra for Red, min vertex cut for Blue', time: 'At most (cut size) rounds', unit: 'Units IV and V' },
    });
    const cutSet = new Set(c.cutNodes);
    for (let round = 1; round <= 12; round++) {
      if (cancelled()) return;
      clearOverlays();
      const d = Algo.dijkstra(G, state.start, state.target, state.hardened);
      const mc = Algo.monteCarlo(G, state.start, state.target, { blocked: state.hardened, sensors: state.sensors, trials: 4000 });
      if (!d.found) {
        render();
        log.push(`<li class="win"><b>Round ${round}:</b> Red has no route left. Breach chance ${pct(mc.breachRate, 0)}.</li>`);
        draw('<p class="callout good">Blue wins. The target is unreachable.</p>');
        return;
      }
      for (const e of d.pathEdges) {
        if (cancelled()) return;
        state.pathEdgeIds.add(e.id);
        state.pathNodes.add(e.from); state.pathNodes.add(e.to);
        render();
        await wait(220);
      }
      const pick = d.path.find((id) => cutSet.has(id) && !state.hardened.has(id));
      log.push(`<li><b>Round ${round}:</b> Red attacks via ${d.path.slice(1, -1).map((id) => esc(L(id))).join(', ')} (${pct(d.prob)} chance, breach ${pct(mc.breachRate, 0)}).${pick ? ` Blue hardens <b>${esc(L(pick))}</b>.` : ''}</li>`);
      draw('');
      await wait(900);
      if (cancelled()) return;
      if (!pick) break;
      state.hardened.add(pick);
      state.sensors.delete(pick);
      state.badges[pick] = { text: 'hardened', kind: 'defend' };
      render();
      await wait(700);
    }
  }

  /* =========================================================
     Q5 IDS PLACEMENT — greedy vs exact (max coverage, NP-hard)
     ========================================================= */
  async function runIds() {
    const cancelled = begin('ids');
    const k = +$('#idsK').value;
    const ep = Algo.enumeratePaths(G, state.start, state.target, state.hardened, { minProb: 0.005 });
    if (!ep.paths.length) return noRoute('ids');
    const cands = [...new Set(ep.paths.flatMap((p) => p.nodes))].filter((id) => id !== state.start && id !== state.target);
    const t0 = performance.now();
    const gr = Algo.idsGreedy(ep.paths, cands, k);
    const t1 = performance.now();
    const op = Algo.idsOptimal(ep.paths, cands, k);
    const t2 = performance.now();

    // light up every listed route faintly, then show picks
    ep.paths.forEach((p) => p.edges.forEach((e) => state.flowEdgeIds.add(e.id)));
    render();
    await wait(400);
    if (cancelled()) return;
    gr.chosen.forEach((id) => { state.badges[id] = { text: 'greedy', kind: 'greedy' }; });
    render();
    await wait(600);
    if (cancelled()) return;
    op.chosen.forEach((id) => {
      state.badges[id] = { text: gr.chosen.includes(id) ? 'both' : 'best', kind: 'sensor' };
      state.cut.add(id);
    });
    render();

    const lost = op.coverage - gr.coverage > 1e-9;
    const gSet = new Set(gr.chosen);
    const oSet = new Set(op.chosen);
    const top = ep.paths.slice(0, 8).map((p) => {
      const g = p.nodes.some((v) => gSet.has(v));
      const o = p.nodes.some((v) => oSet.has(v));
      return `<tr><td>${p.nodes.slice(1, -1).map((id) => esc(G.byId[id].abbr)).join(' → ')}</td><td>${pct(p.prob)}</td><td>${g ? 'yes' : '<span class="miss">no</span>'}</td><td>${o ? 'yes' : '<span class="miss">no</span>'}</td></tr>`;
    }).join('');
    result({
      title: `Only ${k} sensor${k > 1 ? 's' : ''}. Where do they go?`,
      lead: `Backtracking listed <b>${ep.paths.length}</b> realistic attack routes. We want the sensors to watch as many of them as possible, giving likely routes more weight.`,
      stats: [
        { value: pct(gr.coverage), label: 'greedy watches', tone: lost ? 'warn' : '' },
        { value: pct(op.coverage), label: 'best possible', tone: 'good' },
        { value: `${op.fullSets} of ${op.combinations}`, label: 'sets checked out of all possible' },
      ],
      body: `
        <div class="pick"><span class="tag greedy">Greedy</span> ${gr.chosen.map((id) => esc(L(id))).join(', ')}</div>
        <div class="pick"><span class="tag best">Best</span> ${op.chosen.map((id) => esc(L(id))).join(', ')}</div>
        <div class="btnrow"><button id="applyIds" class="primary">Install the best sensors</button></div>
        ${lost
          ? `<p class="callout warn"><b>Greedy loses here.</b> It grabs ${esc(L(gr.chosen[0]))} first because that one machine watches the most routes. That choice locks it in, and the remaining picks can't make up for it. The exact search finds a better combination. Greedy's first good-looking choice is not always part of the best answer.</p>`
          : `<p class="callout">Here greedy happens to find the best answer. Try ${k === 2 ? 'another start or target' : '2 sensors'} to see it fail.</p>`}
        <h3>Why this is hard</h3>
        <p>This is the Maximum Coverage problem, which is NP-hard. No one knows a fast exact method for big networks. Branch &amp; bound checks sets of machines but skips any branch that can't beat the best found so far.</p>
        <h3>As an ILP</h3>
        <pre class="code">x_v = 1 if a sensor is on machine v
y_P = 1 if route P passes a sensor

maximise    Σ prob(P) · y_P
subject to  y_P ≤ Σ x_v   (v on route P)
            Σ x_v ≤ ${k}
            x, y ∈ {0, 1}</pre>
        <table class="tbl"><thead><tr><th>Top routes (middle machines)</th><th>Chance</th><th>Greedy sees</th><th>Best sees</th></tr></thead><tbody>${top}</tbody></table>
        <p class="note">Greedy took ${(t1 - t0).toFixed(2)} ms with ${gr.evals} checks. Exact took ${(t2 - t1).toFixed(2)} ms. On a big network the exact search grows like C(n, k) and becomes impossible, while greedy stays fast.</p>`,
      how: { algo: 'Backtracking to list routes, then greedy vs branch & bound', time: `Greedy O(k·n·P), exact O(C(n,k)) worst case`, unit: 'Unit IV: greedy, backtracking; Unit VI: NP-hardness, ILP modelling' },
    });
    $('#applyIds').addEventListener('click', () => {
      op.chosen.forEach((id) => { if (!state.hardened.has(id)) state.sensors.add(id); });
      clearOverlays();
      render();
      result({ title: 'Sensors installed', lead: `IDS sensors now watch ${op.chosen.map((id) => esc(L(id))).join(', ')}.`, body: '<p>Run question 6 to see how many simulated attacks they catch.</p>' });
    });
  }

  /* =========================================================
     Q6 BREACH CHANCE — Monte Carlo
     ========================================================= */
  async function runMC() {
    begin('mc');
    const trials = 10000;
    const before = Algo.monteCarlo(Gbase, state.start, state.target, { trials });
    const after = Algo.monteCarlo(G, state.start, state.target, { trials, blocked: state.hardened, sensors: state.sensors });
    const none = !state.hardened.size && !state.sensors.size && !state.controls.size;
    const bar = (r) => `<div class="bar" role="img" aria-label="Breached ${pct(r.breachRate, 0)}, caught ${pct(r.caughtRate, 0)}, stopped ${pct(r.stoppedRate, 0)}">
        <span class="seg-b" style="width:${r.breachRate * 100}%"></span><span class="seg-c" style="width:${r.caughtRate * 100}%"></span><span class="seg-s" style="width:${r.stoppedRate * 100}%"></span></div>
        <div class="barlegend"><span>Breached ${pct(r.breachRate, 1)}</span><span>Caught ${pct(r.caughtRate, 1)}</span><span>Stopped ${pct(r.stoppedRate, 1)}</span></div>`;
    result({
      title: 'What is the breach chance now?',
      lead: `We ran <b>${trials.toLocaleString()}</b> simulated attacks. In each one, every exploit randomly works or fails with its own chance.`,
      stats: [
        { value: pct(before.breachRate, 0), label: 'no defence', tone: 'bad' },
        { value: pct(after.breachRate, 0), label: none ? 'add defences first' : 'with your defences', tone: after.breachRate < before.breachRate ? 'good' : 'bad' },
        { value: `±${pct(after.margin, 1)}`, label: '95% error margin' },
      ],
      body: `<h3>No defence</h3>${bar(before)}
        <h3>Your defences</h3>${bar(after)}
        ${none ? '<p class="callout">You have no defences yet. Apply measures, a lockdown or sensors from questions 4 to 6, or click machines with the Harden and Sensor tools, then run this again.</p>' : ''}
        <h3>Why simulate?</h3>
        <p>Working out this chance exactly means considering every combination of exploits working or failing: 2<sup>${G.edges.length}</sup> combinations here. That is #P-hard. Instead we roll the dice many times and count, like estimating a coin's bias by flipping it 10,000 times. The error shrinks like 1/√trials.</p>
        <p>In each run, security measures lower the exploit chances and an IPS-hardened machine can't be entered. If a working route exists, the attacker takes the shortest one, and each IDS sensor on it catches them 90% of the time.</p>
        <p class="note">Both runs use the same random numbers (seed 2026), so the difference comes from the defences, not luck. Time: ${(before.ms + after.ms).toFixed(1)} ms.</p>`,
      how: { algo: 'Monte Carlo simulation (randomised algorithm) with BFS in every trial', time: 'O(trials × (V + E))', unit: 'Unit II: randomness in computation' },
    });
  }

  /* =========================================================
     PREVENT — best security measures for a budget
     ========================================================= */
  async function runMeasures() {
    const cancelled = begin('prevent');
    const B = +$('#budget').value;
    const o = Defence.optimise(Gbase, state.start, state.target, B, state.hardened);
    const exactSet = new Set(o.exact.ids);
    const Gafter = buildGraph(withControls(NETWORK, exactSet));
    const before = Algo.dijkstra(Gbase, state.start, state.target, state.hardened);
    if (!before.found) return noRoute('prevent');
    const after = Algo.dijkstra(Gafter, state.start, state.target, state.hardened);
    showPath(before, 'alt');
    render();
    await wait(500);
    if (cancelled()) return;
    Gafter.edges.forEach((e) => { if (e.baseP) state.flowEdgeIds.add(e.id); });
    render();
    await wait(600);
    if (cancelled()) return;
    if (after.found) {
      for (const e of after.pathEdges) {
        if (cancelled()) return;
        state.pathEdgeIds.add(e.id);
        state.pathNodes.add(e.from); state.pathNodes.add(e.to);
        render();
        await wait(220);
      }
    }
    const greedyWorse = o.greedy.risk - o.exact.risk > 1e-9;
    const rows = before.pathEdges.map((e) => {
      const ms = Defence.measuresFor(Gbase, e);
      const list = ms.length
        ? ms.map((c) => `<span class="chip ${exactSet.has(c.id) ? 'on' : ''}">${exactSet.has(c.id) ? '✓ ' : ''}${esc(c.name)}</span>`).join('')
        : '<span class="miss">none in catalogue</span>';
      return `<tr><td>${esc(L(e.from))} → ${esc(L(e.to))}<small>${esc(e.tech)}</small></td><td>${list}</td></tr>`;
    }).join('');
    result({
      title: 'Which security measures stop it?',
      lead: `With a budget of <b>${B}</b>, the best set of measures cuts the attacker's best route from <b>${pct(before.prob)}</b> to <b>${pct(o.exact.risk, 2)}</b>.`,
      stats: [
        { value: pct(before.prob), label: 'best route now', tone: 'bad' },
        { value: pct(o.exact.risk, 2), label: `with the best plan (cost ${o.exact.cost})`, tone: 'good' },
        { value: pct(o.greedy.risk, 2), label: `greedy plan (cost ${o.greedy.cost})`, tone: greedyWorse ? 'warn' : '' },
      ],
      body: `${o.exact.ids.length ? measureHtml(o.exact.ids) : '<p>No measure fits this budget. Raise the budget.</p>'}
        <div class="btnrow"><button id="applyMeasures" class="primary">Apply these measures</button></div>
        ${greedyWorse
          ? `<p class="callout warn"><b>Greedy loses here.</b> Greedy always adds the measure with the biggest risk drop per unit of cost (the value/weight rule from fractional knapsack). It picks ${o.greedy.ids.map((id) => esc(C(id).name)).join(', ')} and ends at ${pct(o.greedy.risk, 2)}. Measures interact: once one route is blocked the attacker switches to the next one, so the best set isn't the sum of the best single picks.</p>`
          : '<p class="callout">At this budget greedy finds the same plan. Try a budget of 7 or 12 to see it lose.</p>'}
        <h3>Fixes for each step of the predicted attack</h3>
        <table class="tbl"><thead><tr><th>Attack step</th><th>Measures that weaken it</th></tr></thead><tbody>${rows}</tbody></table>
        <h3>Why this is a DAA problem</h3>
        <p>Each measure is an item with a cost (its weight) and the budget is the bag, like 0/1 knapsack. But the benefits don't simply add up. Measures on the same route multiply together, and the attacker switches to the next-best route. So we search exactly with branch &amp; bound: measures only ever lower chances, so if applying every remaining affordable measure still can't beat the best plan found so far, that whole branch is skipped.</p>
        <p class="note">Branch &amp; bound scored ${o.exact.explored} plans out of ${o.affordable.toLocaleString()} affordable ones (${o.totalSets.toLocaleString()} possible). Each plan is scored with Dijkstra.</p>`,
      how: { algo: 'Branch & bound over sets of measures vs greedy (risk drop per cost); Dijkstra scores each plan', time: 'O(2^m · (V + E) log V) worst case, m = 12 measures', unit: 'Unit III: knapsack idea; Unit IV: greedy, branch & bound' },
    });
    $('#applyMeasures').addEventListener('click', () => {
      state.controls = new Set(o.exact.ids);
      rebuildGraph();
      clearOverlays();
      render();
      runLikelyQuiet();
    });
  }

  /* =========================================================
     RESPOND — an IDS alarm fires on a machine
     ========================================================= */
  function defaultAlarm() {
    const sel = $('#alarmSel');
    if (!sel) return;
    const first = [...state.sensors][0];
    const d = Algo.dijkstra(G, state.start, state.target, state.hardened);
    const pick = first || (d.found && d.path.length > 2 ? d.path[1] : null);
    if (pick) sel.value = pick;
  }

  function playbookHtml(r, x) {
    const moves = r.nextMoves.length
      ? `<table class="tbl"><thead><tr><th>Possible next machine</th><th>Chance</th></tr></thead><tbody>${r.nextMoves.map((e) => `<tr><td>${esc(L(e.to))}<small>${esc(e.tech)}</small></td><td>${pct(e.p)}</td></tr>`).join('')}</tbody></table>`
      : '<p>No onward moves from here.</p>';
    const contain = r.targetInReach
      ? `<p class="callout warn">The ${esc(L(x))} connects straight to the ${esc(L(state.target))}. Block that connection now and lock the database accounts.</p>`
      : r.contain.separable && r.contain.cutNodes.length
        ? `<p>If the attacker has already moved on, isolate <b>${r.contain.cutNodes.map((id) => esc(L(id))).join(', ')}</b> (cost ${r.contain.cutCost}). That is the cheapest set of machines that cuts every route from the ${esc(L(x))} to the ${esc(L(state.target))}.</p>`
        : `<p>No route leads from the ${esc(L(x))} to the ${esc(L(state.target))}, so quarantining it is enough.</p>`;
    return `<ol class="playbook">
      <li><h4>Contain now</h4><p>Disconnect the ${esc(L(x))} from the network. Keep it powered on so its memory can be examined.</p></li>
      <li><h4>Check where they may have gone</h4>${moves}</li>
      <li><h4>Protect the ${esc(L(state.target))}</h4>${contain}</li>
      <li><h4>Clean up</h4><ul class="plain">${r.actions.map((a) => `<li>${esc(a)}</li>`).join('') || '<li>Re-image the machine from a clean backup.</li>'}</ul></li>
    </ol>`;
  }

  async function runRespond() {
    const cancelled = begin('respond');
    const x = $('#alarmSel').value;
    if (x === state.target) {
      result({ title: `Alarm on the ${esc(L(x))}`, lead: 'The attacker has reached the target. Start the data-breach response: lock database accounts, take a snapshot for investigation and notify the security team.' });
      return;
    }
    const r = Defence.respond(G, x, state.target, state.hardened);
    state.badges[x] = { text: 'alarm', kind: 'alarm' };
    render();
    await wait(400);
    if (cancelled()) return;
    r.nextMoves.forEach((e) => { state.explored.add(e.to); state.subs[e.to] = `next ${pct(e.p, 0)}`; state.flowEdgeIds.add(e.id); });
    render();
    await wait(500);
    if (cancelled()) return;
    if (r.route.found) { showPath(r.route, 'alt'); render(); await wait(400); }
    if (cancelled()) return;
    if (r.contain.separable) r.contain.cutNodes.forEach((id) => { state.cut.add(id); state.badges[id] = { text: 'isolate', kind: 'defend' }; });
    render();
    result({
      title: `Alarm on the ${esc(L(x))}. Now what?`,
      lead: 'A response playbook worked out from the attack graph:',
      stats: [
        { value: r.route.found ? pct(r.route.prob) : 'none', label: `attacker's best route from here to the ${esc(L(state.target))}`, tone: r.route.found ? 'bad' : 'good' },
        { value: r.nextMoves.length, label: 'machines to check' },
        { value: r.contain.separable ? r.contain.cutNodes.length : '–', label: 'machines to isolate', tone: 'good' },
      ],
      body: playbookHtml(r, x) + '<p class="note">Isolation is computed with a min vertex cut that starts at the alarmed machine. It never includes that machine, so it still protects the target if cleaning it up came too late.</p>',
      how: { algo: 'Min vertex cut from the alarmed machine (max-flow); Dijkstra for its next likely route', time: 'O(V · E²)', unit: 'Unit V: network flow; Unit IV: shortest paths' },
    });
  }

  /* =========================================================
     FULL DEFENCE PLAN — predict, prevent, detect, respond, prove
     ========================================================= */
  async function runPlan() {
    const cancelled = begin('plan');
    const s = state.start, t = state.target, blk = state.hardened;
    const B = +$('#budget').value;
    const k = +$('#idsK').value;
    const predicted = Algo.dijkstra(Gbase, s, t, blk);
    if (!predicted.found) return noRoute('plan');
    const o = Defence.optimise(Gbase, s, t, B, blk);
    const prevent = new Set(o.exact.ids);
    const Gp = buildGraph(withControls(NETWORK, prevent));
    const after = Algo.dijkstra(Gp, s, t, blk);
    let sensors = [];
    let coverage = 0;
    if (after.found) {
      const ep = Algo.enumeratePaths(Gp, s, t, blk, { minProb: after.prob * 0.02 });
      const cands = [...new Set(ep.paths.flatMap((p) => p.nodes))].filter((id) => id !== s && id !== t);
      const op = Algo.idsOptimal(ep.paths, cands, k);
      sensors = op.chosen;
      coverage = op.coverage;
    }
    const plays = sensors.map((x) => ({ x, r: Defence.respond(Gp, x, t, blk) }));
    const trials = 10000;
    const mcNone = Algo.monteCarlo(Gbase, s, t, { trials });
    const mcPrev = Algo.monteCarlo(Gp, s, t, { trials, blocked: blk });
    const mcFull = Algo.monteCarlo(Gp, s, t, { trials, blocked: blk, sensors: new Set(sensors) });

    // map: predicted route dashed, weakened steps blue, remaining route red, sensors marked
    showPath(predicted, 'alt');
    render();
    await wait(450);
    if (cancelled()) return;
    Gp.edges.forEach((e) => { if (e.baseP) state.flowEdgeIds.add(e.id); });
    render();
    await wait(450);
    if (cancelled()) return;
    if (after.found) showPath(after);
    sensors.forEach((id) => { state.badges[id] = { text: 'IDS', kind: 'sensor' }; state.cut.add(id); });
    render();

    const bar = (r) => `<div class="bar"><span class="seg-b" style="width:${r.breachRate * 100}%"></span><span class="seg-c" style="width:${r.caughtRate * 100}%"></span><span class="seg-s" style="width:${r.stoppedRate * 100}%"></span></div>
      <div class="barlegend"><span>Breached ${pct(r.breachRate)}</span><span>Caught ${pct(r.caughtRate)}</span><span>Stopped ${pct(r.stoppedRate)}</span></div>`;
    const respondRows = plays.map(({ x, r }) => `<tr><td>${esc(L(x))}</td><td>Quarantine the ${esc(L(x))}</td><td>${r.targetInReach ? 'Block its link to the target' : r.contain.separable && r.contain.cutNodes.length ? r.contain.cutNodes.map((id) => esc(L(id))).join(', ') : 'Nothing more needed'}</td></tr>`).join('');
    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

    result({
      title: 'Defence plan',
      lead: `Attacker on the <b>${esc(L(s))}</b>, target the <b>${esc(L(t))}</b>. Budget ${B}, ${k} IDS sensor${k > 1 ? 's' : ''}. ${today}.`,
      stats: [
        { value: pct(mcNone.breachRate, 0), label: 'breach chance with no defence', tone: 'bad' },
        { value: pct(mcFull.breachRate, 1), label: 'breach chance with this plan', tone: 'good' },
        { value: mcFull.caught + mcFull.breached ? pct(mcFull.caught / (mcFull.caught + mcFull.breached), 0) : '–', label: 'of attacks that got past prevention are caught by the IDS', tone: 'warn' },
      ],
      body: `
        <section class="plan">
          <h3>1. Predicted attack</h3>
          <p>The attacker's most likely route works <b>${pct(predicted.prob)}</b> of the time:</p>
          ${routeHtml(predicted.path)}
        </section>
        <section class="plan">
          <h3>2. Prevent</h3>
          <p>Apply these measures (total cost ${o.exact.cost} of ${B}). The attacker's best route drops from ${pct(predicted.prob)} to <b>${after.found ? pct(after.prob, 2) : 'no route'}</b>.</p>
          ${o.exact.ids.length ? measureHtml(o.exact.ids) : '<p>No measure fits this budget.</p>'}
        </section>
        <section class="plan">
          <h3>3. Detect</h3>
          ${sensors.length ? `<p>Put IDS sensors on <b>${sensors.map((id) => esc(L(id))).join(' and ')}</b>. Together they watch ${pct(coverage)} of the likely attack routes that remain.</p>` : '<p>No route remains, so no sensors are needed.</p>'}
        </section>
        <section class="plan">
          <h3>4. Respond</h3>
          ${plays.length ? `<table class="tbl"><thead><tr><th>If the alarm fires on</th><th>First</th><th>Then isolate</th></tr></thead><tbody>${respondRows}</tbody></table>
          <p class="note">Then reset credentials, rotate stored secrets and check the next machines. Question 7 has the full playbook for each alarm.</p>` : '<p>Nothing to respond to.</p>'}
        </section>
        <section class="plan">
          <h3>5. Result: 10,000 simulated attacks</h3>
          <h4>No defence</h4>${bar(mcNone)}
          <h4>Prevention only</h4>${bar(mcPrev)}
          <h4>Prevention + detection</h4>${bar(mcFull)}
        </section>
        <div class="btnrow noprint"><button id="applyPlan" class="primary">Apply this plan to the map</button> <button id="printPlan" class="ghost">Print or save as PDF</button></div>`,
      how: { algo: 'Dijkstra (predict), branch & bound (prevent), greedy vs exact max coverage (detect), min vertex cut (respond), Monte Carlo (prove)', time: 'Each step as in its own question', unit: 'Units I to VI together' },
    });
    $('#applyPlan').addEventListener('click', () => {
      state.controls = new Set(prevent);
      state.sensors = new Set(sensors.filter((id) => !state.hardened.has(id)));
      rebuildGraph();
      clearOverlays();
      const d = Algo.dijkstra(G, s, t, state.hardened);
      if (d.found) showPath(d);
      render();
      defaultAlarm();
    });
    $('#printPlan').addEventListener('click', () => window.print());
  }

  /* =========================================================
     EXTRAS — algorithm lab, benchmark, self-check
     ========================================================= */
  function avgMs(fn) {
    let runs = 0;
    const t0 = performance.now();
    do { fn(); runs++; } while (performance.now() - t0 < 15 && runs < 2000);
    return (performance.now() - t0) / runs;
  }
  function runLab() {
    begin('lab');
    const s = state.start, t = state.target, b = state.hardened;
    const B = +$('#noiseB').value;
    const algos = [
      { name: 'BFS (fewest hops)', fn: () => Algo.bfsPath(G, s, t, b) },
      { name: 'Greedy (best next hop)', fn: () => Algo.greedyPath(G, s, t, b) },
      { name: 'Dijkstra (−ln p)', fn: () => Algo.dijkstra(G, s, t, b) },
      { name: 'Backtracking (all routes)', fn: () => Algo.bestPathBacktracking(G, s, t, b, false) },
      { name: 'Branch & bound', fn: () => Algo.bestPathBacktracking(G, s, t, b, true) },
      { name: `Quiet DP (noise ≤ ${B})`, fn: () => Algo.quietPathDP(G, s, t, B, b) },
    ];
    const rows = algos.map((a) => ({ ...a, r: a.fn(), ms: avgMs(a.fn) }));
    const best = Math.max(...rows.map((x) => (x.r.found ? x.r.prob : 0)));
    if (!rows.some((x) => x.r.found)) return noRoute('lab');
    const lab = rows.map((x, i) => `<tr data-i="${i}" tabindex="0"><td>${x.name}</td><td>${x.r.found ? pct(x.r.prob) : '–'}${x.r.found && Math.abs(x.r.prob - best) < 1e-9 ? ' <span class="ok">best</span>' : ''}</td><td>${x.r.found ? x.r.pathEdges.length : '–'}</td><td>${x.r.checked ?? x.r.cellUpdates ?? '–'}</td><td>${x.ms.toFixed(3)}</td></tr>`).join('');
    result({
      title: 'Compare algorithms',
      lead: 'The same question, "most likely route?", answered by six methods. Click a row to see its route on the map.',
      body: `<table class="tbl clickable" id="labTbl"><thead><tr><th>Method</th><th>Chance</th><th>Steps</th><th>Work done</th><th>ms</th></tr></thead><tbody>${lab}</tbody></table>
        <p>BFS ignores chances and greedy only looks one step ahead, so both can miss the best route. Dijkstra matches the exhaustive search but does far less work. Branch &amp; bound gets the same answer as plain backtracking with fewer calls. The quiet DP gives up some chance to stay under the noise budget.</p>`,
      how: { algo: 'BFS, greedy DFS, Dijkstra, backtracking, branch & bound, DP', time: 'From O(V + E) up to exponential', unit: 'Units I, III, IV' },
    });
    $('#labTbl').addEventListener('click', (ev) => {
      const tr = ev.target.closest('tr[data-i]');
      if (!tr) return;
      const r = rows[+tr.dataset.i].r;
      clearOverlays();
      if (r.found) showPath(r);
      render();
      document.querySelectorAll('#labTbl tr').forEach((x) => x.classList.toggle('sel', x === tr));
    });
  }

  function lineChart(rows, key, theoryKey, title) {
    const W = 330, H = 170, P = { l: 44, r: 10, t: 18, b: 30 };
    const pts = rows.filter((r) => r[key] != null);
    const maxX = Math.max(...pts.map((r) => r.n));
    const scale = pts[pts.length - 1][key] / pts[pts.length - 1][theoryKey];
    const maxY = Math.max(...pts.map((r) => Math.max(r[key], r[theoryKey] * scale))) * 1.08;
    const X = (n) => P.l + (n / maxX) * (W - P.l - P.r);
    const Y = (v) => H - P.b - (v / maxY) * (H - P.t - P.b);
    const poly = (f) => pts.map((r) => `${X(r.n).toFixed(1)},${Y(f(r)).toFixed(1)}`).join(' ');
    const ticks = [0, 0.5, 1].map((f) => `<text x="${P.l - 6}" y="${Y(maxY * f) + 4}" text-anchor="end">${(maxY * f).toFixed(maxY < 2 ? 2 : 1)}</text>`).join('');
    return `<figure class="chart"><figcaption>${title}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">
      <line x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}" class="axis"/><line x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}" class="axis"/>
      ${ticks}
      <text x="${(W + P.l) / 2}" y="${H - 6}" text-anchor="middle">machines (n)</text>
      <polyline points="${poly((r) => r[theoryKey] * scale)}" class="theory"/>
      <polyline points="${poly((r) => r[key])}" class="measured"/>
      ${pts.map((r) => `<circle cx="${X(r.n).toFixed(1)}" cy="${Y(r[key]).toFixed(1)}" r="3" class="dot"/>`).join('')}
    </svg><div class="chartkey"><span class="k-m">measured (ms)</span><span class="k-t">theory, scaled</span></div></figure>`;
  }

  function runBench() {
    begin('bench');
    result({ title: 'Benchmark', lead: 'Generating networks of 250 to 8,000 machines and timing each algorithm…' });
    setTimeout(() => {
      const rows = Algo.benchmark([250, 500, 1000, 2000, 4000, 8000], buildGraph);
      const tbl = rows.map((r) => `<tr><td>${r.n.toLocaleString()}</td><td>${r.E.toLocaleString()}</td><td>${r.bfs.toFixed(3)}</td><td>${r.dijkstra.toFixed(3)}</td><td>${r.mincut == null ? '–' : r.mincut.toFixed(2)}</td></tr>`).join('');
      const ids = [10, 20, 30, 40, 60, 100].map((n) => `<tr><td>${n}</td><td>${(n * 3).toLocaleString()}</td><td>${Algo.nCr(n, 3).toLocaleString()}</td></tr>`).join('');
      result({
        title: 'Does theory match reality?',
        lead: 'Random company networks of growing size. The dashed line is the Big-O formula, scaled to fit. If the dots follow it, our analysis is right.',
        body: `<div class="charts">${lineChart(rows, 'bfs', 'theoryBfs', 'BFS vs O(V + E)')}${lineChart(rows, 'dijkstra', 'theoryDijkstra', 'Dijkstra vs O((V + E) log V)')}</div>
          <table class="tbl"><thead><tr><th>Machines</th><th>Links</th><th>BFS ms</th><th>Dijkstra ms</th><th>Min-cut ms</th></tr></thead><tbody>${tbl}</tbody></table>
          <h3>Why the IDS problem can't scale exactly</h3>
          <table class="tbl"><thead><tr><th>Candidate machines</th><th>Greedy checks (k = 3)</th><th>Exact sets to check, C(n, 3)</th></tr></thead><tbody>${ids}</tbody></table>
          <p>Greedy grows in a straight line. Exact search grows like C(n, k). That is what NP-hard feels like in practice.</p>`,
        how: { algo: 'Empirical timing on random networks', time: 'Compared with the asymptotic bounds', unit: 'Unit I: asymptotic analysis' },
      });
    }, 30);
  }

  function runCheck() {
    begin('check');
    const res = Algo.selfCheck(G, state.start, state.target).concat(Defence.selfCheck(Gbase, state.start, state.target));
    const all = res.every((r) => r.ok);
    result({
      title: 'Are the algorithms correct?',
      lead: all ? 'Every fast algorithm gives the same answer as brute force on this network.' : 'Some checks failed. See below.',
      body: `<ul class="checks">${res.map((r) => `<li class="${r.ok ? 'pass' : 'fail'}"><span class="mark">${r.ok ? '✓' : '✗'}</span><div><b>${esc(r.name)}</b><small>${esc(r.detail)}</small></div></li>`).join('')}</ul>
        <p>Brute force is too slow for big networks, but on this one it is a perfect referee. Combined with the written proofs (Dijkstra's greedy choice, max-flow min-cut), this shows the answers are correct.</p>`,
      how: { algo: 'Each algorithm vs exhaustive search', time: 'Exponential for the referee', unit: 'Unit I: proving correctness of algorithms' },
    });
  }

  /* =========================================================
     Clicking machines
     ========================================================= */
  function onNodeClick(id) {
    const n = G.byId[id];
    if (state.tool === 'harden' || state.tool === 'sensor') {
      if (id === state.start || id === state.target) {
        result({ title: n.label, lead: 'The start and the target can\'t be hardened or watched. Pick a machine in between.' });
        return;
      }
      if (n.cost >= 99) {
        result({ title: n.label, lead: 'The Internet is outside the company, so it can\'t be hardened or watched.' });
        return;
      }
      if (state.tool === 'harden') {
        if (state.hardened.has(id)) state.hardened.delete(id); else { state.hardened.add(id); state.sensors.delete(id); }
      } else if (!state.hardened.has(id)) {
        if (state.sensors.has(id)) state.sensors.delete(id); else state.sensors.add(id);
      }
      runToken++;
      clearOverlays();
      const d = Algo.dijkstra(G, state.start, state.target, state.hardened);
      if (d.found) showPath(d);
      render();
      return;
    }
    const outs = G.adj[id].map((e) => `<tr><td>${esc(L(e.to))}<small>${esc(e.tech)}</small></td><td>${pct(e.p, 0)}</td><td>${e.noise}</td></tr>`).join('');
    result({
      title: n.label,
      lead: `${TIERS[n.tier].name}. ${n.cost >= 99 ? 'Outside the company, so it can\'t be hardened.' : `Hardening it costs <b>${n.cost}</b>.`}${n.crown ? ' This holds sensitive data.' : ''}`,
      body: outs
        ? `<h3>Where an attacker can go from here</h3><table class="tbl"><thead><tr><th>Next machine</th><th>Chance</th><th>Noise</th></tr></thead><tbody>${outs}</tbody></table>`
        : '<p>Nothing leads out of this machine.</p>',
    });
  }

  /* =========================================================
     Wiring
     ========================================================= */
  function fillSelect(sel, value) {
    sel.innerHTML = G.nodes.map((n) => `<option value="${n.id}">${esc(n.label)}</option>`).join('');
    sel.value = value;
  }
  function setScenario() {
    runToken++;
    state.hardened.delete(state.start); state.hardened.delete(state.target);
    state.sensors.delete(state.start); state.sensors.delete(state.target);
    clearOverlays();
    markStep(null);
    render();
    intro();
    defaultAlarm();
  }

  Viz.init($('#map'), G, TIERS, onNodeClick);
  fillSelect($('#startSel'), state.start);
  fillSelect($('#targetSel'), state.target);
  fillSelect($('#alarmSel'), 'file');
  $('#startSel').addEventListener('change', (e) => {
    if (e.target.value === state.target) { e.target.value = state.start; return; }
    state.start = e.target.value; setScenario();
  });
  $('#targetSel').addEventListener('change', (e) => {
    if (e.target.value === state.start) { e.target.value = state.target; return; }
    state.target = e.target.value; setScenario();
  });

  [['#hopK', '#hopKOut'], ['#noiseB', '#noiseBOut'], ['#idsK', '#idsKOut'], ['#budget', '#budgetOut']].forEach(([i, o]) => {
    $(i).addEventListener('input', () => { $(o).textContent = $(i).value; });
  });

  $('#runBlast').addEventListener('click', runBlast);
  $('#runLikely').addEventListener('click', runLikely);
  $('#runQuiet').addEventListener('click', runQuiet);
  $('#runCut').addEventListener('click', runCut);
  $('#runRedBlue').addEventListener('click', runRedBlue);
  $('#runIds').addEventListener('click', runIds);
  $('#runMC').addEventListener('click', runMC);
  $('#runMeasures').addEventListener('click', runMeasures);
  $('#runRespond').addEventListener('click', runRespond);
  $('#runPlan').addEventListener('click', runPlan);
  $('#runLab').addEventListener('click', runLab);
  $('#runBench').addEventListener('click', runBench);
  $('#runCheck').addEventListener('click', runCheck);

  document.querySelectorAll('[data-tool]').forEach((b) => {
    b.addEventListener('click', () => {
      state.tool = b.dataset.tool;
      document.querySelectorAll('[data-tool]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      document.body.dataset.tool = state.tool;
    });
  });
  $('#showProb').addEventListener('change', (e) => { state.showProb = e.target.checked; render(); });
  $('#clearDef').addEventListener('click', () => {
    runToken++;
    state.hardened.clear(); state.sensors.clear(); state.controls.clear();
    rebuildGraph();
    clearOverlays(); markStep(null); render(); intro(); defaultAlarm();
  });

  render();
  intro();
  defaultAlarm();
})();
