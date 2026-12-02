/* =====================================================================
   overview.js — the dashboard: posture at a glance
   The briefing reads the live state: breach chance, the attacker's best
   route, the blast radius and what has actually been applied.
   ===================================================================== */
(function () {
  'use strict';
  const st = Store.load();
  const G = Shell.G;
  const Gbase = Shell.Gbase;
  const blocked = new Set(st.hardened);
  const sensors = new Set(st.sensors);
  const $ = (s) => document.querySelector(s);

  /* scenario line in the page lead */
  const label = (id) => (Gbase.byId[id] || {}).label || '—';
  $('#ovStart').textContent = label(st.start);
  $('#ovTarget').textContent = label(st.target);

  /* live numbers */
  const d = Algo.dijkstra(G, st.start, st.target, blocked);
  const mc = Algo.monteCarlo(G, st.start, st.target, { blocked, sensors, trials: 10000 });
  const blast = Algo.blastRadius(G, st.start, 4, blocked);
  const reached = Math.max(0, blast.hop.size - 1);
  const crowns = [...blast.hop.keys()].filter((id) => Gbase.byId[id] && Gbase.byId[id].crown);
  const nDef = st.hardened.length + st.sensors.length + st.controls.length;
  const breach = mc.breachRate * 100;

  /* breach chance */
  $('#ovBreach').textContent = breach === 0 ? '0' : breach.toFixed(breach < 10 ? 1 : 0);
  /* below the 5% risk mark (same rule as the topbar chip) the number turns green */
  $('#ovBreach').parentElement.classList.toggle('is-safe', breach <= 5);
  $('#ovRiskbar').style.setProperty('--risk', String(breach));
  $('#ovRiskbar').classList.toggle('is-safe', breach <= 5);
  $('#ovRiskNote').innerHTML = `<b>${nDef}</b> defence${nDef === 1 ? '' : 's'} applied` +
    (d.found ? ` &middot; best route works <b>${U.pct(d.prob)}</b>` : ' &middot; no route to the target');

  /* the attacker's route, one machine per line */
  const pathIds = new Set(d.found ? d.path : []);
  if (d.found) {
    $('#ovRoute').innerHTML = d.path.map((id, i) => {
      const isFirst = i === 0;
      const isLast = i === d.path.length - 1;
      const edge = i > 0 ? d.pathEdges[i - 1] : null;
      return `<li class="${isFirst ? 'is-entry' : ''} ${isLast ? 'is-target' : ''}">
        <span class="chain-name">${U.esc(label(id))}</span>
        ${edge ? `<span class="chain-pct">${U.pct(edge.p, 0)}</span>` : `<span class="chain-tag">entry</span>`}
      </li>`;
    }).join('');
    $('#ovRouteNote').innerHTML = `<b>${U.pct(d.prob)}</b> end to end &middot; ${d.pathEdges.length} hacking step${d.pathEdges.length === 1 ? '' : 's'}`;
  } else {
    $('#ovRoute').innerHTML = '<li><span class="chain-name">Target unreachable</span><span class="chain-tag">defended</span></li>';
    $('#ovRouteNote').textContent = 'Every route to the target now passes a hardened machine.';
  }

  /* blast radius */
  $('#ovReach').textContent = reached;
  $('#ovReachOf').textContent = `of ${G.nodes.length - 1} machines within 4 hops`;
  $('#ovDots').innerHTML = G.nodes.map((n) => {
    const on = blast.hop.has(n.id) && n.id !== st.start;
    const entry = n.id === st.start ? ' entry' : '';
    return `<i class="${on ? 'on' : ''}${entry} ${n.crown ? 'crown' : ''}" title="${U.esc(n.label)}${on ? ' — in reach' : ''}"></i>`;
  }).join('');
  $('#ovReachNote').innerHTML = crowns.length
    ? `<b>${crowns.length}</b> database${crowns.length === 1 ? '' : 's'} in reach`
    : 'No database in reach';

  /* the network, tier by tier */
  $('#ovTiers').innerHTML = TIERS.map((t, i) => {
    const machines = Gbase.nodes.filter((n) => n.tier === i);
    if (!machines.length) return '';
    return `<div class="tier-row">
      <span class="tier-name">${U.esc(t.name)}</span>
      <div class="tier-machines">${machines.map((n) => {
        const cls = ['machine'];
        if (pathIds.has(n.id)) cls.push('on');
        if (n.id === st.start) cls.push('entry');
        if (n.id === st.target) cls.push('target');
        if (n.crown) cls.push('crown');
        return `<a class="${cls.join(' ')}" href="paths.html" title="${U.esc(n.label)}${pathIds.has(n.id) ? ' — on the current attack route' : ''}">${U.esc(n.abbr)}</a>`;
      }).join('')}</div>
    </div>`;
  }).join('');

  /* the defence ledger: what is actually applied */
  $('#ovDefCount').textContent = `${nDef} applied`;
  const cells = `
    <div class="ledger-summary">
      <div class="ledger-cell"><span class="k">Measures</span><span class="v">${st.controls.length}</span></div>
      <div class="ledger-cell"><span class="k">Hardened</span><span class="v">${st.hardened.length}</span></div>
      <div class="ledger-cell"><span class="k">Sensors</span><span class="v">${st.sensors.length}</span></div>
    </div>`;
  const rows = [];
  st.controls.forEach((id) => {
    const c = CONTROLS.find((x) => x.id === id);
    if (c) rows.push([U.esc(c.name), `cost ${c.cost}`]);
  });
  st.hardened.forEach((id) => {
    const n = Gbase.byId[id];
    if (n) rows.push([U.esc(n.label), `IPS &middot; ${n.cost}`]);
  });
  st.sensors.forEach((id) => {
    const n = Gbase.byId[id];
    if (n) rows.push([`${U.esc(n.label)}`, 'IDS']);
  });
  const shown = rows.slice(0, 4);
  const more = rows.length - shown.length;
  $('#ovLedger').innerHTML = cells + (rows.length
    ? `<ul class="ledger-list">${shown.map(([name, cost]) => `<li><span class="lname">${name}</span><span class="lcost">${cost}</span></li>`).join('')}</ul>
       <p class="ledger-more">${more ? `+ ${more} more &middot; ` : ''}<a href="prevent.html">Adjust the defences &#8594;</a></p>`
    : `<div class="ledger-empty"><p>No measures, hardened machines or sensors yet. The route above is what would happen.</p>
       <div class="links"><a href="prevent.html">Choose measures &#8594;</a><a href="block.html">Harden machines &#8594;</a></div></div>`);

  /* reset scenario */
  $('#ovClear').addEventListener('click', () => {
    Store.reset();
    location.href = location.href.split('?')[0].split('#')[0];
  });
})();
