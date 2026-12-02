/* =====================================================================
   workbench.js — shared machinery for the map pages
   Holds the live state (scenario + defences + overlays), cancels a
   running animation when a new one starts, renders results into the
   page's result panel, and commits defence changes to the Store so
   every page and the topbar chips stay in sync.
   ===================================================================== */
const Workbench = (function () {
  'use strict';

  let resultEl = null;
  let nodeClick = null;
  let runToken = 0;

  const state = {
    start: 'lap1',
    target: 'db',
    hardened: new Set(),
    sensors: new Set(),
    controls: new Set(),
    tool: 'inspect',
    showProb: true,
    explored: new Set(),
    pathNodes: new Set(),
    pathEdgeIds: new Set(),
    altEdgeIds: new Set(),
    flowEdgeIds: new Set(),
    cut: new Set(),
    dim: new Set(),
    dimEdges: new Set(),
    badges: {},
    subs: {},
  };

  const overlays = () => ({
    explored: new Set(), pathNodes: new Set(), pathEdgeIds: new Set(), altEdgeIds: new Set(),
    flowEdgeIds: new Set(), cut: new Set(), dim: new Set(), dimEdges: new Set(),
    badges: {}, subs: {},
  });
  function clearOverlays() { Object.assign(state, overlays()); }

  const LEGEND = `
    <li><i class="lg-start"></i>Hacked machine</li>
    <li><i class="lg-target"></i>Target</li>
    <li><i class="lg-path"></i>Attack route</li>
    <li><i class="lg-alt"></i>Other route</li>
    <li><i class="lg-flow"></i>Flow / routes considered</li>
    <li><i class="lg-hard"></i>Hardened (IPS)</li>
    <li><i class="lg-sensor"></i>IDS sensor</li>
    <li><i class="lg-mit"></i>Weakened by a measure</li>`;

  function init(opts) {
    const s = Store.load();
    state.start = s.start;
    state.target = s.target;
    state.hardened = new Set(s.hardened);
    state.sensors = new Set(s.sensors);
    state.controls = new Set(s.controls);
    if (opts.tool) { state.tool = opts.tool; document.body.dataset.tool = opts.tool; }
    nodeClick = opts.onNode || null;
    resultEl = document.querySelector(opts.result);
    if (opts.legend) {
      const lg = document.querySelector(opts.legend);
      if (lg) lg.innerHTML = LEGEND;
    }
    Viz.init(document.querySelector(opts.map), Shell.G, TIERS, onNodeClick);
    wireTools();
    if (window.matchMedia('(max-width: 700px)').matches) {
      state.showProb = false;
      const sp = document.querySelector('#showProb');
      if (sp) sp.checked = false;
    }
    /* start every console page with the attacker's current best route already drawn */
    const base = Algo.dijkstra(Shell.G, state.start, state.target, state.hardened);
    if (base.found) showPath(base);
    render();
    /* on a phone the map is wider than the screen: begin at the route, not the Internet */
    if (window.matchMedia('(max-width: 700px)').matches) {
      requestAnimationFrame(() => {
        const stage = document.querySelector('.map-stage');
        if (stage) stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) * 0.55;
      });
    }
  }

  function wireTools() {
    document.querySelectorAll('[data-tool]').forEach((b) => {
      b.addEventListener('click', () => {
        state.tool = b.dataset.tool;
        document.querySelectorAll('[data-tool]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        document.body.dataset.tool = state.tool;
      });
    });
    const sp = document.querySelector('#showProb');
    if (sp) sp.addEventListener('change', (e) => { state.showProb = e.target.checked; render(); });
  }

  function render() { Viz.update(state); }

  /* defences changed: persist them and refresh the topbar chips */
  function commit() {
    const snap = {
      start: state.start,
      target: state.target,
      hardened: [...state.hardened],
      sensors: [...state.sensors],
      controls: [...state.controls],
    };
    Store.save(snap);
    Shell.refresh(snap);
  }

  function rebuildGraph() {
    Shell.rebuildGraph(state.controls);
    Viz.setGraph(Shell.G);
  }

  /* a new click cancels whatever animation is running */
  function begin() {
    runToken++;
    const mine = runToken;
    clearOverlays();
    render();
    return () => mine !== runToken;
  }

  /* the result panel every map page owns */
  function result(o) {
    if (!resultEl) return;
    const { title, lead, stats = [], body = '', how = null, extra = '', intro = false } = o;
    const statHtml = stats.length
      ? `<div class="stats">${stats.map((s) => `<div class="stat ${s.tone || ''}"><span class="v">${s.value}</span><span class="k">${s.label}</span></div>`).join('')}</div>`
      : '';
    const howHtml = how
      ? `<div class="how"><h4>How it works</h4><dl><dt>Algorithm</dt><dd>${how.algo}</dd><dt>Time</dt><dd>${how.time}</dd><dt>Syllabus</dt><dd>${how.unit}</dd></dl></div>`
      : '';
    resultEl.classList.toggle('is-intro', intro);
    resultEl.innerHTML = `<h2>${title}</h2>${lead ? `<p class="lead">${lead}</p>` : ''}${statHtml}${body}${extra}${howHtml}`;
    resultEl.scrollTop = 0;
    /* if the user has scrolled the rail away from the results, bring the results back into view */
    const rail = resultEl.closest('.rail') || resultEl.closest('.page');
    if (rail && rail.scrollHeight > rail.clientHeight + 2) {
      const rt = resultEl.getBoundingClientRect();
      const rr = rail.getBoundingClientRect();
      if (rt.top < rr.top - 2 || rt.top > rr.bottom - 2) {
        resultEl.scrollIntoView({ block: 'start', behavior: U.reduceMotion ? 'auto' : 'smooth' });
      }
    }
  }

  function showPath(res, kind = 'path') {
    const set = kind === 'path' ? state.pathEdgeIds : state.altEdgeIds;
    res.pathEdges.forEach((e) => set.add(e.id));
    if (kind === 'path') res.path.forEach((id) => state.pathNodes.add(id));
  }

  function noRoute() {
    result({
      title: 'The target is unreachable',
      lead: `With the current defences there is no route from the ${U.esc(L(state.start))} to the ${U.esc(L(state.target))}.`,
      body: '<p>Clear the defences from the top bar, or pick a different scenario, then try again.</p>',
    });
  }

  /* shared "after you applied a defence" panel */
  async function afterDefenceChange() {
    const d = Algo.dijkstra(Shell.G, state.start, state.target, state.hardened);
    if (d.found) showPath(d);
    render();
    result({
      title: d.found ? 'Defences updated' : 'Target is now unreachable',
      lead: d.found
        ? `The attacker re-routes. Their best route now works ${U.pct(d.prob)} of the time.`
        : `Every route to the ${U.esc(L(state.target))} now passes a hardened machine.`,
      body: d.found
        ? routeHtml(d.path)
        : '<p>Open <a href="report.html">Simulation &amp; report</a> to see the breach chance before and after.</p>',
    });
  }

  /* -------- clicking machines -------- */
  function onNodeClick(id) {
    if (nodeClick) return nodeClick(id);
    const n = Shell.G.byId[id];
    if (state.tool === 'harden' || state.tool === 'sensor') {
      if (id === state.start || id === state.target) {
        result({ title: U.esc(n.label), lead: 'The entry point and the target can\'t be hardened or watched. Pick a machine in between.' });
        return;
      }
      if (n.cost >= 99) {
        result({ title: U.esc(n.label), lead: 'The Internet is outside the company, so it can\'t be hardened or watched.' });
        return;
      }
      if (state.tool === 'harden') {
        if (state.hardened.has(id)) state.hardened.delete(id);
        else { state.hardened.add(id); state.sensors.delete(id); }
      } else if (!state.hardened.has(id)) {
        if (state.sensors.has(id)) state.sensors.delete(id);
        else state.sensors.add(id);
      }
      runToken++;
      clearOverlays();
      const d = Algo.dijkstra(Shell.G, state.start, state.target, state.hardened);
      if (d.found) showPath(d);
      render();
      commit();
      return;
    }
    inspectNode(id);
  }

  function inspectNode(id) {
    const n = Shell.G.byId[id];
    const outs = Shell.G.adj[id].map((e) => `<tr><td>${U.esc(L(e.to))}<small>${U.esc(e.tech)}</small></td><td>${U.pct(e.p, 0)}</td><td>${e.noise}</td></tr>`).join('');
    result({
      title: U.esc(n.label),
      lead: `${U.esc(TIERS[n.tier].name)}. ${n.cost >= 99 ? 'Outside the company, so it can\'t be hardened.' : `Hardening it costs <b>${n.cost}</b>.`}${n.crown ? ' This holds sensitive data.' : ''}`,
      body: outs
        ? `<h3>Where an attacker can go from here</h3><table class="tbl"><thead><tr><th>Next machine</th><th>Chance</th><th>Noise</th></tr></thead><tbody>${outs}</tbody></table>`
        : '<p>Nothing leads out of this machine.</p>',
    });
  }

  /* -------- helpers shared by pages -------- */
  const L = (id) => (Shell.G.byId[id] ? Shell.G.byId[id].label : id);
  const C = (id) => CONTROLS.find((c) => c.id === id);
  const controlsCost = (ids) => [...ids].reduce((a, id) => a + (C(id) ? C(id).cost : 0), 0);
  const routeHtml = (path) => `<ol class="route">${path.map((id) => `<li>${U.esc(L(id))}</li>`).join('')}</ol>`;
  function measureHtml(ids) {
    return `<ul class="measures">${[...ids].map((id) => {
      const c = C(id);
      return c
        ? `<li><div class="m-head"><b>${U.esc(c.name)}</b><span class="m-cost">cost ${c.cost}</span></div><p>${U.esc(c.what)}</p><small>${U.esc(c.mitre)}</small></li>`
        : '';
    }).join('')}</ul>`;
  }

  return {
    state,
    init,
    render,
    commit,
    begin,
    result,
    showPath,
    clearOverlays,
    rebuildGraph,
    noRoute,
    afterDefenceChange,
    L,
    C,
    controlsCost,
    routeHtml,
    measureHtml,
  };
})();
