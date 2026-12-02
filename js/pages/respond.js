/* =====================================================================
   respond.js — an alarm went off. Now what?
   Min vertex cut from the alarmed machine (super source) + Dijkstra
   for its next likely route, turned into a response playbook.
   ===================================================================== */
(function () {
  'use strict';
  const WB = Workbench;
  const $ = (s) => document.querySelector(s);

  WB.init({ map: '#map', result: '#result', legend: '#legend' });

  const alarmSel = $('#alarmSel');
  /* only machines inside the company can raise an alarm: the Internet is a
     network, not a monitored host, and "disconnect the Internet" is nonsense */
  const alarmable = Shell.G.nodes.filter((n) => n.cost < 99);
  alarmSel.innerHTML = alarmable.map((n) => `<option value="${n.id}">${U.esc(n.label)}</option>`).join('');

  /* a sensible default: the first installed sensor, else the first hop of the best route */
  (function defaultAlarm() {
    const first = [...WB.state.sensors][0];
    const d = Algo.dijkstra(Shell.G, WB.state.start, WB.state.target, WB.state.hardened);
    const pick = first || (d.found && d.path.length > 2 ? d.path[1] : null);
    if (pick && Shell.G.byId[pick] && Shell.G.byId[pick].cost < 99) alarmSel.value = pick;
  })();

  function playbookHtml(r, x) {
    const moves = r.nextMoves.length
      ? `<table class="tbl"><thead><tr><th>Possible next machine</th><th>Chance</th></tr></thead><tbody>${r.nextMoves.map((e) => `<tr><td>${U.esc(WB.L(e.to))}<small>${U.esc(e.tech)}</small></td><td>${U.pct(e.p)}</td></tr>`).join('')}</tbody></table>`
      : '<p>No onward moves from here.</p>';
    const contain = r.targetInReach
      ? `<p class="callout warn">The ${U.esc(WB.L(x))} connects straight to the ${U.esc(WB.L(WB.state.target))}. Block that connection now and lock the database accounts.</p>`
      : r.contain.separable && r.contain.cutNodes.length
        ? `<p>If the attacker has already moved on, isolate <b>${r.contain.cutNodes.map((id) => U.esc(WB.L(id))).join(', ')}</b> (cost ${r.contain.cutCost}). That is the cheapest set of machines that cuts every route from the ${U.esc(WB.L(x))} to the ${U.esc(WB.L(WB.state.target))}.</p>`
        : `<p>No route leads from the ${U.esc(WB.L(x))} to the ${U.esc(WB.L(WB.state.target))}, so quarantining it is enough.</p>`;
    return `<ol class="playbook">
      <li><h4>Contain now</h4><p>Disconnect the ${U.esc(WB.L(x))} from the network. Keep it powered on so its memory can be examined.</p></li>
      <li><h4>Check where they may have gone</h4>${moves}</li>
      <li><h4>Protect the ${U.esc(WB.L(WB.state.target))}</h4>${contain}</li>
      <li><h4>Clean up</h4><ul class="plain">${r.actions.map((a) => `<li>${U.esc(a)}</li>`).join('') || '<li>Re-image the machine from a clean backup.</li>'}</ul></li>
    </ol>`;
  }

  async function runRespond() {
    const cancelled = WB.begin();
    const x = alarmSel.value;
    if (!x || !Shell.G.byId[x] || Shell.G.byId[x].cost >= 99) {
      WB.result({
        title: 'Pick a machine inside the company',
        lead: 'The Internet is outside the company network, so it cannot raise an alarm. Choose a server or workstation to respond to.',
      });
      return;
    }
    if (x === WB.state.target) {
      WB.result({
        title: `Alarm on the ${U.esc(WB.L(x))}`,
        lead: 'The attacker has reached the target. Start the data-breach response: lock database accounts, take a snapshot for investigation and notify the security team.',
      });
      return;
    }
    const r = Defence.respond(Shell.G, x, WB.state.target, WB.state.hardened);
    WB.state.badges[x] = { text: 'alarm', kind: 'alarm' };
    WB.render();
    await U.wait(400);
    if (cancelled()) return;
    r.nextMoves.forEach((e) => {
      WB.state.explored.add(e.to);
      WB.state.subs[e.to] = `next ${U.pct(e.p, 0)}`;
      WB.state.flowEdgeIds.add(e.id);
    });
    WB.render();
    await U.wait(500);
    if (cancelled()) return;
    if (r.route.found) { WB.showPath(r.route, 'alt'); WB.render(); await U.wait(400); }
    if (cancelled()) return;
    if (r.contain.separable) r.contain.cutNodes.forEach((id) => { WB.state.cut.add(id); WB.state.badges[id] = { text: 'isolate', kind: 'defend' }; });
    WB.render();
    WB.result({
      title: `The ${U.esc(WB.L(x))} playbook`,
      lead: 'A response playbook worked out from the attack graph:',
      stats: [
        { value: r.route.found ? U.pct(r.route.prob) : 'none', label: `attacker's best route from here to the ${U.esc(WB.L(WB.state.target))}`, tone: r.route.found ? 'bad' : 'good' },
        { value: r.nextMoves.length, label: 'machines to check' },
        { value: r.contain.separable ? r.contain.cutNodes.length : '–', label: 'machines to isolate', tone: 'good' },
      ],
      body: playbookHtml(r, x) + '<p class="note">Isolation is computed with a min vertex cut that starts at the alarmed machine. It never includes that machine, so it still protects the target if cleaning it up came too late.</p>',
      how: { algo: 'Min vertex cut from the alarmed machine (max-flow); Dijkstra for its next likely route', time: 'O(V &times; E&#178;)', unit: 'Unit V: network flow; Unit IV: shortest paths' },
    });
  }

  $('#runRespond').addEventListener('click', runRespond);

  WB.result({
    intro: true,
    title: 'Respond to an alarm',
    lead: 'An IDS alarm fires on a machine. What do you quarantine, check and isolate?',
    body: `<p>The playbook is computed from the attack graph: the alarmed machine's onward moves (Dijkstra-ordered), and the cheapest set of machines that cuts it off from the target (min vertex cut). Because the cut starts at the alarmed machine, it never includes it &mdash; so the plan still works if the attacker already moved on.</p>
      <p class="note">If sensors are installed, the alarm defaults to the first one. Any machine inside the company can be picked &mdash; the Internet is outside, so it never appears in the list.</p>`,
  });
})();
