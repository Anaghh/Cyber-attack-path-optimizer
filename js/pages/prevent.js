/* =====================================================================
   prevent.js — which security measures stop it?
   Branch & bound vs greedy over interacting measures, plus the full
   12-measure catalogue as a first-class table.
   ===================================================================== */
(function () {
  'use strict';
  const WB = Workbench;
  const $ = (s) => document.querySelector(s);

  WB.init({ map: '#map', result: '#result', legend: '#legend' });
  renderCatalogue();

  $('#budget').addEventListener('input', () => { $('#budgetOut').textContent = $('#budget').value; });

  /* the catalogue: every measure, what it weakens, cost, MITRE mapping */
  function renderCatalogue() {
    const G = Shell.Gbase;
    const on = WB.state.controls;
    document.querySelector('#catBody').innerHTML = CONTROLS.map((c) => {
      const steps = G.edges.filter((e) => c.match(e, G.byId));
      return `<tr>
        <td><b>${U.esc(c.name)}</b>${on.has(c.id) ? ' <span class="tag best">in plan</span>' : ''}<small>${U.esc(c.what)}</small><small class="mitre">${U.esc(c.mitre)}</small></td>
        <td class="num">${steps.length}</td>
        <td class="num"><b>${c.cost}</b></td>
      </tr>`;
    }).join('');
  }

  async function runMeasures() {
    const cancelled = WB.begin();
    const Gbase = Shell.Gbase;
    const B = +$('#budget').value;
    const s = WB.state.start, t = WB.state.target, blk = WB.state.hardened;
    const o = Defence.optimise(Gbase, s, t, B, blk);
    const exactSet = new Set(o.exact.ids);
    const Gafter = buildGraph(withControls(NETWORK, exactSet));
    const before = Algo.dijkstra(Gbase, s, t, blk);
    if (!before.found) return WB.noRoute();
    const after = Algo.dijkstra(Gafter, s, t, blk);
    WB.showPath(before, 'alt');
    WB.render();
    await U.wait(500);
    if (cancelled()) return;
    Gafter.edges.forEach((e) => { if (e.baseP) WB.state.flowEdgeIds.add(e.id); });
    WB.render();
    await U.wait(600);
    if (cancelled()) return;
    if (after.found) {
      for (const e of after.pathEdges) {
        if (cancelled()) return;
        WB.state.pathEdgeIds.add(e.id);
        WB.state.pathNodes.add(e.from);
        WB.state.pathNodes.add(e.to);
        WB.render();
        await U.wait(220);
      }
    }
    const greedyWorse = o.greedy.risk - o.exact.risk > 1e-9;
    const rows = before.pathEdges.map((e) => {
      const ms = Defence.measuresFor(Gbase, e);
      const list = ms.length
        ? ms.map((c) => `<span class="chip ${exactSet.has(c.id) ? 'on' : ''}">${exactSet.has(c.id) ? '&#10003; ' : ''}${U.esc(c.name)}</span>`).join('')
        : '<span class="miss">none in catalogue</span>';
      return `<tr><td>${U.esc(WB.L(e.from))} &#8594; ${U.esc(WB.L(e.to))}<small>${U.esc(e.tech)}</small></td><td>${list}</td></tr>`;
    }).join('');
    WB.result({
      title: 'Which security measures stop it?',
      lead: `With a budget of <b>${B}</b>, the best set of measures cuts the attacker's best route from <b>${U.pct(before.prob)}</b> to <b>${U.pct(o.exact.risk, 2)}</b>.`,
      stats: [
        { value: U.pct(before.prob), label: 'best route now', tone: 'bad' },
        { value: U.pct(o.exact.risk, 2), label: `with the best plan (cost ${o.exact.cost})`, tone: 'good' },
        { value: U.pct(o.greedy.risk, 2), label: `greedy plan (cost ${o.greedy.cost})`, tone: greedyWorse ? 'warn' : '' },
      ],
      body: `${o.exact.ids.length ? WB.measureHtml(o.exact.ids) : '<p>No measure fits this budget. Raise the budget.</p>'}
        <div class="btnrow"><button id="applyMeasures" class="btn primary">Apply these measures</button></div>
        ${greedyWorse
          ? `<p class="callout warn"><b>Greedy loses here.</b> Greedy always adds the measure with the biggest risk drop per unit of cost (the value/weight rule from fractional knapsack). It picks ${o.greedy.ids.map((id) => U.esc(WB.C(id).name)).join(', ')} and ends at ${U.pct(o.greedy.risk, 2)}. Measures interact: once one route is blocked the attacker switches to the next one, so the best set isn't the sum of the best single picks.</p>`
          : '<p class="callout">At this budget greedy finds the same plan. Try a budget of 7 or 12 to see it lose.</p>'}
        <h3>Fixes for each step of the predicted attack</h3>
        <table class="tbl"><thead><tr><th>Attack step</th><th>Measures that weaken it</th></tr></thead><tbody>${rows}</tbody></table>
        <h3>Why this is a DAA problem</h3>
        <p>Each measure is an item with a cost (its weight) and the budget is the bag, like 0/1 knapsack. But the benefits don't simply add up. Measures on the same route multiply together, and the attacker switches to the next-best route. So we search exactly with branch &amp; bound: measures only ever lower chances, so if applying every remaining affordable measure still can't beat the best plan found so far, that whole branch is skipped.</p>
        <p class="note">Branch &amp; bound scored ${o.exact.explored} plans out of ${o.affordable.toLocaleString()} affordable ones (${o.totalSets.toLocaleString()} possible). Each plan is scored with Dijkstra.</p>`,
      how: { algo: 'Branch &amp; bound over sets of measures vs greedy (risk drop per cost); Dijkstra scores each plan', time: 'O(2&#731; &middot; (V + E) log V) worst case, m = 12 measures', unit: 'Unit III: knapsack idea; Unit IV: greedy, branch &amp; bound' },
    });
    $('#applyMeasures').addEventListener('click', () => {
      WB.state.controls = new Set(o.exact.ids);
      WB.rebuildGraph();
      WB.clearOverlays();
      WB.render();
      WB.commit();
      renderCatalogue();
      WB.afterDefenceChange();
    });
  }

  $('#runMeasures').addEventListener('click', runMeasures);

  WB.result({
    intro: true,
    title: 'How the optimiser chooses',
    lead: 'Pick the fixes that most lower the attacker\'s best route, within a budget.',
    body: `<p>Each measure multiplies the chance of the attack steps it covers, like MFA making stolen-password steps work only a quarter as often. Because measures interact, greedy can lose to the exact branch &amp; bound search &mdash; often worth showing side by side.</p>
      <p class="note">The catalogue on the right lists all 12 measures with their MITRE mitigations. Applying a plan updates every page: the topbar chips, the map, and the <a href="report.html">report</a>.</p>`,
  });
})();
