/* =====================================================================
   block.js — the cheapest lockdown (IPS) + Red vs Blue
   Min vertex cut via max-flow (Edmonds-Karp on a node-split graph),
   then the attacker and defender take turns.
   ===================================================================== */
(function () {
  'use strict';
  const WB = Workbench;
  const $ = (s) => document.querySelector(s);

  WB.init({ map: '#map', result: '#result', legend: '#legend' });

  /* ---------------- cheapest lockdown: min vertex cut ---------------- */
  async function runCut() {
    const cancelled = WB.begin();
    const G = Shell.G;
    const c = Algo.minVertexCut(G, WB.state.start, WB.state.target, WB.state.hardened);
    const u = Algo.minVertexCut(G, WB.state.start, WB.state.target, WB.state.hardened, true);
    if (!c.separable) {
      WB.result({
        title: 'What is the cheapest lockdown?',
        lead: `The ${U.esc(WB.L(WB.state.start))} connects straight to the ${U.esc(WB.L(WB.state.target))}, so hardening machines in between cannot stop it.`,
      });
      return;
    }
    if (!Algo.reachable(G, WB.state.start, WB.state.target, WB.state.hardened)) return WB.noRoute();
    G.nodes.forEach((n) => {
      if (n.id !== WB.state.start && n.id !== WB.state.target && n.cost < 99) WB.state.subs[n.id] = `cost ${n.cost}`;
    });
    for (const ap of c.augPaths) {
      if (cancelled()) return;
      for (let i = 0; i + 1 < ap.nodes.length; i++) {
        const e = G.adj[ap.nodes[i]].find((x) => x.to === ap.nodes[i + 1]);
        if (e) WB.state.flowEdgeIds.add(e.id);
      }
      WB.render();
      await U.wait(450);
    }
    if (cancelled()) return;
    c.cutNodes.forEach((id) => { WB.state.cut.add(id); WB.state.badges[id] = { text: 'harden', kind: 'defend' }; });
    WB.render();
    WB.result({
      title: 'The cheapest lockdown',
      lead: `Harden these ${c.cutNodes.length} machines and the ${U.esc(WB.L(WB.state.target))} becomes unreachable:`,
      stats: [
        { value: c.cutNodes.length, label: 'machines to harden', tone: 'good' },
        { value: c.cutCost, label: 'total hardening cost' },
        { value: u.maxFlow, label: 'fully separate attack routes' },
      ],
      body: `<ol class="route defend">${c.cutNodes.map((id) => `<li>${U.esc(WB.L(id))} <small>cost ${G.byId[id].cost}</small></li>`).join('')}</ol>
        <div class="btnrow"><button id="applyCut" class="btn primary">Harden these machines</button></div>
        <h3>How we know it's the cheapest</h3>
        <p>Picture water pipes. Each machine is a valve whose width is its hardening cost. Max-flow pushes as much &ldquo;attack water&rdquo; as possible from entry to target (the blue lines). The narrowest set of valves that limits the water is the min cut.</p>
        <p class="callout"><b>Proof:</b> max-flow = ${c.maxFlow} and the cut costs ${c.cutCost}. They are equal, so by the max-flow min-cut theorem no cheaper lockdown exists.</p>
        <p>With every machine counted as cost 1, the flow is ${u.maxFlow}: there are ${u.maxFlow} attack routes that share no machines, so you can never stop the attack with fewer than ${u.maxFlow} machines (Menger's theorem).</p>
        <h3>Node splitting</h3>
        <p>Max-flow cuts arrows, but we want to cut machines. So each machine v becomes two points, v<sub>in</sub> &#8594; v<sub>out</sub>, joined by one arrow whose capacity is v's hardening cost. Cutting that arrow means hardening the machine.</p>`,
      how: { algo: 'Ford-Fulkerson with BFS (Edmonds-Karp) on a node-split graph', time: 'O(V &times; E&#178;)', unit: 'Unit V: network flow, cuts, max-flow min-cut theorem' },
    });
    $('#applyCut').addEventListener('click', () => {
      c.cutNodes.forEach((id) => { WB.state.hardened.add(id); WB.state.sensors.delete(id); });
      WB.clearOverlays();
      WB.render();
      WB.commit();
      WB.afterDefenceChange();
    });
  }

  /* ---------------- Red vs Blue: attack, harden, re-route, repeat ---------------- */
  async function runRedBlue() {
    const cancelled = WB.begin();
    const G = Shell.G;
    const c = Algo.minVertexCut(G, WB.state.start, WB.state.target, WB.state.hardened);
    if (!c.separable) return runCut();
    const log = [];
    const draw = (status) => WB.result({
      title: 'Red vs Blue',
      lead: 'Red (attacker) takes the most likely route. Blue (defender) hardens one machine from the min cut. Red re-routes. Repeat.',
      body: `<ol class="rounds">${log.join('')}</ol>${status}`,
      how: { algo: 'Dijkstra for Red, min vertex cut for Blue', time: 'At most (cut size) rounds', unit: 'Units IV and V' },
    });
    const cutSet = new Set(c.cutNodes);
    for (let round = 1; round <= 12; round++) {
      if (cancelled()) return;
      WB.clearOverlays();
      const d = Algo.dijkstra(G, WB.state.start, WB.state.target, WB.state.hardened);
      const mc = Algo.monteCarlo(G, WB.state.start, WB.state.target, { blocked: WB.state.hardened, sensors: WB.state.sensors, trials: 4000 });
      if (!d.found) {
        WB.render();
        log.push(`<li class="win"><b>Round ${round}:</b> Red has no route left. Breach chance ${U.pct(mc.breachRate, 0)}.</li>`);
        draw('<p class="callout good">Blue wins. The target is unreachable.</p>');
        WB.commit();
        return;
      }
      for (const e of d.pathEdges) {
        if (cancelled()) return;
        WB.state.pathEdgeIds.add(e.id);
        WB.state.pathNodes.add(e.from);
        WB.state.pathNodes.add(e.to);
        WB.render();
        await U.wait(220);
      }
      const pick = d.path.find((id) => cutSet.has(id) && !WB.state.hardened.has(id));
      log.push(`<li><b>Round ${round}:</b> Red attacks via ${d.path.slice(1, -1).map((id) => U.esc(WB.L(id))).join(', ')} (${U.pct(d.prob)} chance, breach ${U.pct(mc.breachRate, 0)}).${pick ? ` Blue hardens <b>${U.esc(WB.L(pick))}</b>.` : ''}</li>`);
      draw('');
      await U.wait(900);
      if (cancelled()) return;
      if (!pick) break;
      WB.state.hardened.add(pick);
      WB.state.sensors.delete(pick);
      WB.state.badges[pick] = { text: 'hardened', kind: 'defend' };
      WB.render();
      await U.wait(700);
    }
    WB.commit();
  }

  $('#runCut').addEventListener('click', runCut);
  $('#runRedBlue').addEventListener('click', runRedBlue);

  WB.result({
    intro: true,
    title: 'Block the attack routes',
    lead: 'Find the cheapest set of machines to harden so the target becomes unreachable.',
    body: `<p>Max-flow treats each machine as a valve whose width is its hardening cost; the min cut is the cheapest set of valves that stops all flow. The equality of max-flow and cut cost is the proof of optimality.</p>
      <p><b>Red vs Blue</b> plays it out: Red takes their best route, Blue hardens one machine from the cut, and Red re-routes &mdash; until no route is left.</p>
      <p class="note">Switch the click tool above the map to <b>Harden (IPS)</b> and click machines yourself: the attacker re-routes live.</p>`,
  });
})();
