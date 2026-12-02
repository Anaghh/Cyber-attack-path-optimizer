/* =====================================================================
   detect.js — IDS sensor placement
   Backtracking lists the routes, then greedy vs exact branch & bound
   over maximum coverage (NP-hard), with the ILP model.
   ===================================================================== */
(function () {
  'use strict';
  const WB = Workbench;
  const $ = (s) => document.querySelector(s);

  WB.init({ map: '#map', result: '#result', legend: '#legend' });

  $('#idsK').addEventListener('input', () => { $('#idsKOut').textContent = $('#idsK').value; });

  async function runIds() {
    const cancelled = WB.begin();
    const G = Shell.G;
    const k = +$('#idsK').value;
    const ep = Algo.enumeratePaths(G, WB.state.start, WB.state.target, WB.state.hardened, { minProb: 0.005 });
    if (!ep.paths.length) return WB.noRoute();
    const cands = [...new Set(ep.paths.flatMap((p) => p.nodes))].filter((id) => id !== WB.state.start && id !== WB.state.target);
    const t0 = performance.now();
    const gr = Algo.idsGreedy(ep.paths, cands, k);
    const t1 = performance.now();
    const op = Algo.idsOptimal(ep.paths, cands, k);
    const t2 = performance.now();

    /* light up every listed route faintly, then show the picks */
    ep.paths.forEach((p) => p.edges.forEach((e) => WB.state.flowEdgeIds.add(e.id)));
    WB.render();
    await U.wait(400);
    if (cancelled()) return;
    gr.chosen.forEach((id) => { WB.state.badges[id] = { text: 'greedy', kind: 'greedy' }; });
    WB.render();
    await U.wait(600);
    if (cancelled()) return;
    op.chosen.forEach((id) => {
      WB.state.badges[id] = { text: gr.chosen.includes(id) ? 'both' : 'best', kind: 'sensor' };
      WB.state.cut.add(id);
    });
    WB.render();

    const lost = op.coverage - gr.coverage > 1e-9;
    const gSet = new Set(gr.chosen);
    const oSet = new Set(op.chosen);
    const top = ep.paths.slice(0, 8).map((p) => {
      const g = p.nodes.some((v) => gSet.has(v));
      const o = p.nodes.some((v) => oSet.has(v));
      return `<tr><td>${p.nodes.slice(1, -1).map((id) => U.esc(G.byId[id].abbr)).join(' &#8594; ')}</td><td>${U.pct(p.prob)}</td><td>${g ? 'yes' : '<span class="miss">no</span>'}</td><td>${o ? 'yes' : '<span class="miss">no</span>'}</td></tr>`;
    }).join('');
    WB.result({
      title: `Where the ${k} sensor${k > 1 ? 's' : ''} go`,
      lead: `Backtracking listed <b>${ep.paths.length}</b> realistic attack routes. We want the sensors to watch as many of them as possible, giving likely routes more weight.`,
      stats: [
        { value: U.pct(gr.coverage), label: 'greedy watches', tone: lost ? 'warn' : '' },
        { value: U.pct(op.coverage), label: 'best possible', tone: 'good' },
        { value: `${op.fullSets} of ${op.combinations}`, label: 'sets checked out of all possible' },
      ],
      body: `
        <div class="pick"><span class="tag greedy">Greedy</span> ${gr.chosen.map((id) => U.esc(WB.L(id))).join(', ')}</div>
        <div class="pick"><span class="tag best">Best</span> ${op.chosen.map((id) => U.esc(WB.L(id))).join(', ')}</div>
        <div class="btnrow"><button id="applyIds" class="btn primary">Install the best sensors</button></div>
        ${lost
          ? `<p class="callout warn"><b>Greedy loses here.</b> It grabs ${U.esc(WB.L(gr.chosen[0]))} first because that one machine watches the most routes. That choice locks it in, and the remaining picks can't make up for it. The exact search finds a better combination. Greedy's first good-looking choice is not always part of the best answer.</p>`
          : `<p class="callout">Here greedy happens to find the best answer. Try ${k === 2 ? 'another entry or target' : '2 sensors'} to see it fail.</p>`}
        <h3>Why this is hard</h3>
        <p>This is the Maximum Coverage problem, which is NP-hard. No one knows a fast exact method for big networks. Branch &amp; bound checks sets of machines but skips any branch that can't beat the best found so far.</p>
        <h3>As an ILP</h3>
        <pre class="code">x_v = 1 if a sensor is on machine v
y_P = 1 if route P passes a sensor

maximise    &#931; prob(P) &middot; y_P
subject to  y_P &#8804; &#931; x_v   (v on route P)
            &#931; x_v &#8804; ${k}
            x, y &#8712; {0, 1}</pre>
        <table class="tbl"><thead><tr><th>Top routes (middle machines)</th><th>Chance</th><th>Greedy sees</th><th>Best sees</th></tr></thead><tbody>${top}</tbody></table>
        <p class="note">Greedy took ${(t1 - t0).toFixed(2)} ms with ${gr.evals} checks. Exact took ${(t2 - t1).toFixed(2)} ms. On a big network the exact search grows like C(n, k) and becomes impossible, while greedy stays fast.</p>`,
      how: { algo: 'Backtracking to list routes, then greedy vs branch &amp; bound', time: 'Greedy O(k&middot;n&middot;P), exact O(C(n,k)) worst case', unit: 'Unit IV: greedy, backtracking; Unit VI: NP-hardness, ILP modelling' },
    });
    $('#applyIds').addEventListener('click', () => {
      op.chosen.forEach((id) => { if (!WB.state.hardened.has(id)) WB.state.sensors.add(id); });
      WB.clearOverlays();
      WB.render();
      WB.commit();
      WB.result({
        title: 'Sensors installed',
        lead: `IDS sensors now watch ${op.chosen.map((id) => U.esc(WB.L(id))).join(', ')}.`,
        body: '<p>Open <a href="report.html">Simulation &amp; report</a> to see how many simulated attacks they catch.</p>',
      });
    });
  }

  $('#runIds').addEventListener('click', runIds);

  WB.result({
    intro: true,
    title: 'Detect what prevention misses',
    lead: 'Few IDS sensors, placed to watch the most attack routes.',
    body: `<p>Sensors can't go everywhere. Backtracking lists the realistic routes, then two algorithms place k sensors: greedy (most routes per pick) and the exact branch &amp; bound over maximum coverage. They often disagree &mdash; and greedy often loses.</p>
      <p class="note">Switch the click tool above the map to <b>Add sensor (IDS)</b> and click machines yourself: the attacker re-routes live.</p>`,
  });
})();
