/* =====================================================================
   report.js — Simulation & defence report
   The whole pipeline in one pass: predict (Dijkstra), prevent (branch
   & bound), detect (max coverage), respond (min-cut playbooks), prove
   (Monte Carlo) — as a printable document. Rebuilds on load.
   ===================================================================== */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);

  const st = Store.load();
  const Gbase = Shell.Gbase;
  const L = (id) => (Gbase.byId[id] ? Gbase.byId[id].label : id);
  const C = (id) => CONTROLS.find((c) => c.id === id);
  const routeHtml = (path) => `<ol class="route">${path.map((id) => `<li>${U.esc(L(id))}</li>`).join('')}</ol>`;
  const measureHtml = (ids) => `<ul class="measures">${[...ids].map((id) => {
    const c = C(id);
    return `<li><div class="m-head"><b>${U.esc(c.name)}</b><span class="m-cost">cost ${c.cost}</span></div><p>${U.esc(c.what)}</p><small>${U.esc(c.mitre)}</small></li>`;
  }).join('')}</ul>`;
  const bar = (r) => `<div class="bar" role="img" aria-label="Breached ${U.pct(r.breachRate, 0)}, caught ${U.pct(r.caughtRate, 0)}, stopped ${U.pct(r.stoppedRate, 0)}">
      <span class="seg-b" style="width:${r.breachRate * 100}%"></span><span class="seg-c" style="width:${r.caughtRate * 100}%"></span><span class="seg-s" style="width:${r.stoppedRate * 100}%"></span></div>
      <div class="barlegend"><span>Breached ${U.pct(r.breachRate, 1)}</span><span>Caught ${U.pct(r.caughtRate, 1)}</span><span>Stopped ${U.pct(r.stoppedRate, 1)}</span></div>`;
  /* a margin is a proportion; show it in percentage points with enough
     precision that a 0.2% estimate still gets a useful ±0.08 */
  const marginPoints = (m) => {
    const points = m * 100;
    return points >= 0.1 ? points.toFixed(1) : points.toFixed(2);
  };

  function build() {
    const s = st.start, t = st.target, blk = new Set(st.hardened);
    const B = +$('#budget').value;
    const k = +$('#idsK').value;
    const doc = $('#reportDoc');

    const predicted = Algo.dijkstra(Gbase, s, t, blk);
    if (!predicted.found) {
      $('#reportStats').innerHTML = '<div class="outcome-cell after" style="grid-column:1/-1"><span class="k">Current posture</span><span class="v">No route</span></div>';
      doc.innerHTML = `
        <h2>Defence plan</h2>
        <p class="lead">No route leads from the ${U.esc(L(s))} to the ${U.esc(L(t))} with the current hardening, so the plan is already holding.</p>
        <p class="note">Clear defences from the top bar to plan for the unhardened network.</p>`;
      return;
    }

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

    const respondRows = plays.map(({ x, r }) => `<tr><td>${U.esc(L(x))}</td><td>Quarantine the ${U.esc(L(x))}</td><td>${r.targetInReach ? 'Block its link to the target' : r.contain.separable && r.contain.cutNodes.length ? r.contain.cutNodes.map((id) => U.esc(L(id))).join(', ') : 'Nothing more needed'}</td></tr>`).join('');
    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

    $('#reportStats').innerHTML = `
      <div class="outcome-cell before">
        <span class="k">Breach chance, no defence</span>
        <span class="v">${U.pct(mcNone.breachRate, 0)}</span>
        <span class="ci">95% margin &plusmn;${marginPoints(mcNone.margin)} points</span>
      </div>
      <div class="outcome-arrow" aria-hidden="true"><span>&#8594;</span></div>
      <div class="outcome-cell after">
        <span class="k">Breach chance, this plan</span>
        <span class="v">${U.pct(mcFull.breachRate, 1)}</span>
        <span class="ci">95% margin &plusmn;${marginPoints(mcFull.margin)} points</span>
      </div>
      <div class="outcome-cell caught"><span class="k">Caught if prevention fails</span><span class="v">${mcFull.caught + mcFull.breached ? U.pct(mcFull.caught / (mcFull.caught + mcFull.breached), 0) : '&ndash;'}</span></div>`;

    doc.innerHTML = `
      <h2>Defence plan</h2>
      <p class="lead">Attacker on the <b>${U.esc(L(s))}</b>, target the <b>${U.esc(L(t))}</b>. Budget ${B}, ${k} IDS sensor${k > 1 ? 's' : ''}. ${today}.</p>

      <section class="plan">
        <h3>1. Predicted attack</h3>
        <p>The attacker's most likely route works <b>${U.pct(predicted.prob)}</b> of the time:</p>
        ${routeHtml(predicted.path)}
      </section>

      <section class="plan">
        <h3>2. Prevent</h3>
        <p>Apply these measures (total cost ${o.exact.cost} of ${B}). The attacker's best route drops from ${U.pct(predicted.prob)} to <b>${after.found ? U.pct(after.prob, 2) : 'no route'}</b>.</p>
        ${o.exact.ids.length ? measureHtml(o.exact.ids) : '<p>No measure fits this budget.</p>'}
      </section>

      <section class="plan">
        <h3>3. Detect</h3>
        ${sensors.length
          ? `<p>Put IDS sensors on <b>${sensors.map((id) => U.esc(L(id))).join(' and ')}</b>. Together they watch ${U.pct(coverage)} of the likely attack routes that remain.</p>`
          : '<p>No route remains, so no sensors are needed.</p>'}
      </section>

      <section class="plan">
        <h3>4. Respond</h3>
        ${plays.length
          ? `<table class="tbl"><thead><tr><th>If the alarm fires on</th><th>First</th><th>Then isolate</th></tr></thead><tbody>${respondRows}</tbody></table>
          <p class="note">Then reset credentials, rotate stored secrets and check the next machines. The <a href="respond.html">Respond</a> page has the full playbook for each alarm.</p>`
          : '<p>Nothing to respond to.</p>'}
      </section>

      <section class="plan">
        <h3>5. Result: ${trials.toLocaleString()} simulated attacks</h3>
        <h4>No defence</h4>${bar(mcNone)}
        <h4>Prevention only</h4>${bar(mcPrev)}
        <h4>Prevention + detection</h4>${bar(mcFull)}
      </section>

      <div class="btnrow no-print">
        <button id="applyPlan" class="btn primary">Apply this plan everywhere</button>
        <button id="printPlan2" class="btn ghost">Print or save as PDF</button>
      </div>
      <p class="note no-print" id="applyNote">Applying sets the measures and sensors as the live state on every page. Machines you hardened by hand stay as they are.</p>`;

    $('#applyPlan').addEventListener('click', () => {
      Store.save({
        start: s,
        target: t,
        hardened: st.hardened,
        sensors: sensors.filter((id) => !blk.has(id)),
        controls: [...prevent],
      });
      Shell.refresh(Store.load());
      $('#applyNote').innerHTML = '<b>Plan applied.</b> The topbar chips now show the defended network. Open <a href="block.html">Block</a> or <a href="paths.html">Attack paths</a> to see the map.';
    });
    $('#printPlan2').addEventListener('click', () => window.print());
  }

  [['#budget', '#budgetOut'], ['#idsK', '#idsKOut']].forEach(([i, o]) => {
    $(i).addEventListener('input', () => { $(o).textContent = $(i).value; });
  });
  $('#rebuild').addEventListener('click', build);
  $('#printPlan').addEventListener('click', () => window.print());

  /* build on load — the whole pipeline runs in well under a second */
  setTimeout(build, 30);
})();
