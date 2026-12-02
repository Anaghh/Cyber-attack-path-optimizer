/* =====================================================================
   paths.js — Predict the attack
   Tab 1  Blast radius        BFS with a hop limit          (Unit I)
   Tab 2  Most likely route   Dijkstra on -ln(p)            (Unit IV)
   Tab 3  Quiet attacker      DP over (machine, noise)     (Unit III)
   ===================================================================== */
(function () {
  'use strict';
  const WB = Workbench;
  const $ = (s) => document.querySelector(s);

  WB.init({ map: '#map', result: '#result', legend: '#legend' });
  const tabs = Shell.tabs($('.tabs'));

  [['#hopK', '#hopKOut'], ['#noiseB', '#noiseBOut']].forEach(([i, o]) => {
    $(i).addEventListener('input', () => { $(o).textContent = $(i).value; });
  });

  /* ---------------- blast radius: BFS ---------------- */
  async function runBlast() {
    const cancelled = WB.begin();
    tabs.select('blast');
    const G = Shell.G;
    const k = +$('#hopK').value;
    const r = Algo.blastRadius(G, WB.state.start, k, WB.state.hardened);
    G.nodes.forEach((n) => { if (!r.hop.has(n.id)) WB.state.dim.add(n.id); });
    G.edges.forEach((e) => {
      if (!(r.hop.has(e.from) && r.hop.has(e.to) && r.hop.get(e.to) === r.hop.get(e.from) + 1)) WB.state.dimEdges.add(e.id);
      else WB.state.flowEdgeIds.add(e.id);
    });
    for (let h = 0; h <= k; h++) {
      if (cancelled()) return;
      r.hop.forEach((hop, id) => {
        if (hop === h) { WB.state.explored.add(id); WB.state.subs[id] = h === 0 ? 'hacked' : `hop ${h}`; }
      });
      WB.render();
      await U.wait(380);
    }
    const reached = r.hop.size - 1;
    const crowns = [...r.hop.keys()].filter((id) => G.byId[id].crown);
    WB.result({
      title: `${reached} machines within ${k} hop${k > 1 ? 's' : ''}`,
      lead: `Within <b>${k} hop${k > 1 ? 's' : ''}</b> of the ${U.esc(WB.L(WB.state.start))}, the attacker can already reach <b>${reached} of ${G.nodes.length - 1}</b> machines.`,
      stats: [
        { value: reached, label: 'machines at risk', tone: 'bad' },
        { value: r.perHop.slice(1).join(' + ') || '0', label: 'found per hop' },
        { value: crowns.length ? crowns.length : 'none', label: 'databases in reach', tone: crowns.length ? 'bad' : 'good' },
      ],
      body: `<p>Think of a drop of ink on paper: BFS spreads out one ring at a time. Ring 1 is every machine one step away, ring 2 is two steps away, and so on.</p>
             <p>Move the hops slider up and run it again to see how fast the danger spreads.</p>`,
      how: { algo: 'Breadth-first search, stopped after k levels', time: 'O(V + E)', unit: 'Unit I: graph traversals (BFS)' },
    });
  }

  /* ---------------- most likely route: Dijkstra on -ln(p) ---------------- */
  async function runLikely() {
    const cancelled = WB.begin();
    tabs.select('likely');
    const G = Shell.G;
    const d = Algo.dijkstra(G, WB.state.start, WB.state.target, WB.state.hardened);
    for (const id of d.order) {
      if (cancelled()) return;
      WB.state.explored.add(id);
      WB.state.subs[id] = `#${WB.state.explored.size}`;
      WB.render();
      await U.wait(150);
    }
    if (!d.found) return WB.noRoute();
    for (const e of d.pathEdges) {
      if (cancelled()) return;
      WB.state.pathEdgeIds.add(e.id);
      WB.state.pathNodes.add(e.from);
      WB.state.pathNodes.add(e.to);
      WB.render();
      await U.wait(260);
    }
    const bfs = Algo.bfsPath(G, WB.state.start, WB.state.target, WB.state.hardened);
    const bfsDifferent = bfs.found && bfs.path.join() !== d.path.join();
    if (bfsDifferent) { WB.showPath(bfs, 'alt'); WB.render(); }
    const rows = d.pathEdges.map((e) => `<tr><td>${U.esc(WB.L(e.from))} &#8594; ${U.esc(WB.L(e.to))}<small>${U.esc(e.tech)}</small></td><td>${U.pct(e.p, 0)}</td><td>${e.w.toFixed(3)}</td></tr>`).join('');
    WB.result({
      title: 'The most likely route',
      lead: 'The attacker\'s best bet, out of every possible route:',
      stats: [
        { value: U.pct(d.prob), label: 'chance this route works', tone: 'bad' },
        { value: d.pathEdges.length, label: 'hacking steps' },
        { value: d.checked, label: 'machines Dijkstra checked' },
      ],
      body: `${WB.routeHtml(d.path)}
        <h3>The trick: turn &ldquo;multiply&rdquo; into &ldquo;add&rdquo;</h3>
        <p>A route only works if <i>every</i> step works, so we multiply chances. Dijkstra can only add. Taking &minus;ln(p) of each chance fixes that: adding the logs is the same as multiplying the chances, and since p &le; 1, &minus;ln(p) is never negative, so Dijkstra stays correct.</p>
        <table class="tbl"><thead><tr><th>Step</th><th>Chance</th><th>&minus;ln p</th></tr></thead><tbody>${rows}</tbody>
        <tfoot><tr><td>Total</td><td>${U.pct(d.prob)}</td><td>${(-Math.log(d.prob)).toFixed(3)}</td></tr></tfoot></table>
        ${bfsDifferent ? `<p class="callout">The dashed line is the route with the <b>fewest hops</b> (what BFS finds). It only works <b>${U.pct(bfs.prob)}</b> of the time. Fewer steps does not mean more likely.</p>` : ''}`,
      how: { algo: 'Dijkstra with a binary heap on weights &minus;ln(p)', time: 'O((V + E) log V)', unit: 'Unit IV: greedy, shortest paths and correctness proof' },
    });
  }

  /* ---------------- quiet attacker: DP over a noise budget ---------------- */
  async function runQuiet() {
    const cancelled = WB.begin();
    tabs.select('quiet');
    const G = Shell.G;
    const B = +$('#noiseB').value;
    const q = Algo.quietPathDP(G, WB.state.start, WB.state.target, B, WB.state.hardened);
    const loud = Algo.dijkstra(G, WB.state.start, WB.state.target, WB.state.hardened);
    if (loud.found) { WB.showPath(loud, 'alt'); WB.render(); await U.wait(350); }
    if (cancelled()) return;
    if (!q.found) {
      WB.render();
      WB.result({
        title: 'The quiet route',
        lead: `No route makes ${B} noise or less. Raise the noise budget and run it again.`,
        how: { algo: 'Dynamic programming over (machine, noise used)', time: 'O(B &times; E), pseudo-polynomial', unit: 'Unit III: dynamic programming' },
      });
      return;
    }
    for (const e of q.pathEdges) {
      if (cancelled()) return;
      WB.state.pathEdgeIds.add(e.id);
      WB.state.pathNodes.add(e.from);
      WB.state.pathNodes.add(e.to);
      WB.state.subs[e.to] = `noise ${e.noise}`;
      WB.render();
      await U.wait(260);
    }
    const same = loud.found && loud.path.join() === q.path.join();
    WB.result({
      title: 'The quiet route',
      lead: `Loud steps (like brute force) set off alarms. With a noise budget of <b>${B}</b>, the attacker's best quiet route is:`,
      stats: [
        { value: U.pct(q.prob), label: 'chance it works', tone: 'bad' },
        { value: `${q.noise} / ${B}`, label: 'noise used' },
        { value: loud.found ? U.pct(loud.prob) : '–', label: 'loud route (dashed)' },
      ],
      body: `${WB.routeHtml(q.path)}
        ${same
          ? '<p class="callout">With this budget the quiet route is the same as the loud one. Lower the budget to force a different route.</p>'
          : '<p class="callout">The quiet route is different from the loud one. Dijkstra alone cannot find it because it ignores the noise limit.</p>'}
        <h3>Why DP?</h3>
        <p>It is like packing a bag with a weight limit (knapsack): the noise budget is the bag size. We fill a table where each cell says &ldquo;best chance of reaching this machine using exactly this much noise&rdquo;.</p>
        <pre class="code">dp[0][start] = 0
dp[b][v] = min over arrows u&#8594;v:
    dp[b &minus; noise(u,v)][u] &minus; ln p(u,v)</pre>
        <p>Table size here: (${B} + 1) &times; ${G.nodes.length} = ${q.tableSize} cells. Adding just one limit to shortest path makes it NP-hard, so this DP is pseudo-polynomial: fast only because the budget is a small number.</p>`,
      how: { algo: 'Dynamic programming over (machine, noise used)', time: 'O(B &times; E), pseudo-polynomial', unit: 'Unit III: dynamic programming; Unit VI: NP-hardness' },
    });
  }

  $('#runBlast').addEventListener('click', runBlast);
  $('#runLikely').addEventListener('click', runLikely);
  $('#runQuiet').addEventListener('click', runQuiet);

  const firstRoute = Algo.dijkstra(Shell.G, WB.state.start, WB.state.target, WB.state.hardened);
  WB.result({
    intro: true,
    title: 'Predict the attack',
    lead: `The ${U.esc(WB.L(WB.state.start))} has been hacked through a phishing email. The attacker wants the ${U.esc(WB.L(WB.state.target))}.` +
      (firstRoute.found ? ` Right now their best route works <b>${U.pct(firstRoute.prob)}</b> of the time.` : ''),
    body: `${firstRoute.found ? WB.routeHtml(firstRoute.path) : ''}<p>Three questions, three algorithms:</p>
      <ul class="plain">
        <li><b>Blast radius</b> &mdash; how far the attacker reaches in a few hops (BFS)</li>
        <li><b>Most likely route</b> &mdash; the best odds end to end (Dijkstra on &minus;ln p)</li>
        <li><b>Quiet attacker</b> &mdash; the best route under a noise budget (dynamic programming)</li>
      </ul>
      <p class="note">Hover an arrow or a machine to read the technique and the chance. Click a machine to inspect where it leads.</p>`,
  });
})();
