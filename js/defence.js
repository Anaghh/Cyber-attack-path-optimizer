/* =====================================================================
   defence.js — turning the predicted attack into a defence system
   ---------------------------------------------------------------------
   PREVENT  Which security measures (within a budget) make the
            attacker's best route least likely?
            -> pick-items-under-a-budget, like 0/1 knapsack, but the
               measures interact, so: greedy (risk drop per cost) vs
               exact branch & bound                      (Unit III, IV)
   DETECT   Where do IDS sensors go?  -> Algo.idsOptimal (Unit IV, VI)
   RESPOND  An alarm fires on machine X. What do we isolate?
            -> min vertex cut from every machine the attacker may
               already hold (super source)                  (Unit V)
   Each measure is named after real MITRE ATT&CK mitigations.
   ===================================================================== */

/* Each measure multiplies the chance of every matching attack step by
   `factor` (0.25 means the step now works only a quarter as often).
   `cost` is in the same units as machine hardening cost. */
const CONTROLS = [
  {
    id: 'training', short: 'Phishing training', name: 'Phishing training + attachment sandbox', cost: 2, factor: 0.4,
    mitre: 'M1017 User Training, M1049 Antivirus/Antimalware',
    what: 'Staff learn to spot phishing, and email attachments open in a sandbox first.',
    match: (e) => /^T1566|^T1204|^T1534/.test(e.tech),
  },
  {
    id: 'mfa', short: 'MFA', name: 'Multi-factor authentication (MFA)', cost: 5, factor: 0.25,
    mitre: 'M1032 Multi-factor Authentication',
    what: 'A stolen password is no longer enough for VPN, RDP, SSH or admin logins.',
    match: (e) => /^T1078|^T1021/.test(e.tech),
  },
  {
    id: 'lockout', short: 'Account lockout', name: 'Account lockout + strong passwords', cost: 1, factor: 0.1,
    mitre: 'M1036 Account Use Policies, M1027 Password Policies',
    what: 'Accounts lock after a few wrong guesses, so brute force stops working.',
    match: (e) => /^T1110/.test(e.tech),
  },
  {
    id: 'patchweb', short: 'Patch public apps', name: 'Patch public apps + web application firewall', cost: 4, factor: 0.2,
    mitre: 'M1051 Update Software, M1050 Exploit Protection',
    what: 'Known holes in the Web Server and API Gateway are fixed, and a WAF blocks SQL injection.',
    match: (e) => /^T1190/.test(e.tech),
  },
  {
    id: 'patchint', short: 'Internal patching', name: 'Monthly patching + vulnerability scans', cost: 3, factor: 0.3,
    mitre: 'M1051 Update Software, M1016 Vulnerability Scanning',
    what: 'Internal services like the printer and App Server get security updates on schedule.',
    match: (e) => /^T1210/.test(e.tech),
  },
  {
    id: 'segment', short: 'Segmentation', name: 'Separate the office LAN from the servers', cost: 5, factor: 0.15,
    mitre: 'M1030 Network Segmentation, M1035 Limit Access to Resource Over Network',
    what: 'Office machines can no longer open file shares or remote sessions on servers directly.',
    match: (e, byId) => byId[e.from].tier === 2 && byId[e.to].tier <= 3 && /^T1021|^T1570|^T1210/.test(e.tech),
  },
  {
    id: 'credguard', short: 'Credential protection', name: 'Protect stored credentials', cost: 4, factor: 0.2,
    mitre: 'M1043 Credential Access Protection, M1026 Privileged Account Management',
    what: 'Credential Guard and unique local admin passwords stop password dumping and pass-the-hash.',
    match: (e) => /^T1003|^T1550/.test(e.tech),
  },
  {
    id: 'vault', short: 'Secrets vault', name: 'Move passwords into a secrets vault', cost: 3, factor: 0.15,
    mitre: 'M1022 Restrict File and Directory Permissions, M1047 Audit',
    what: 'No more passwords sitting in scripts, configs or backup keys.',
    match: (e) => /^T1552/.test(e.tech),
  },
  {
    id: 'pam', short: 'Tiered admins', name: 'Tiered admin accounts', cost: 6, factor: 0.35,
    mitre: 'M1026 Privileged Account Management',
    what: 'Domain admin accounts can only log in from admin machines, never from everyday ones.',
    match: (e) => e.from === 'dc',
  },
  {
    id: 'codesign', short: 'Signed builds', name: 'Signed builds + locked-down CI/CD', cost: 3, factor: 0.25,
    mitre: 'M1045 Code Signing, M1013 Application Developer Guidance',
    what: 'Only reviewed, signed code can be deployed to servers.',
    match: (e) => /^T1195/.test(e.tech),
  },
  {
    id: 'dballow', short: 'DB allow-list', name: 'Databases only accept the App Server', cost: 4, factor: 0.1,
    mitre: 'M1035 Limit Access to Resource Over Network, M1037 Filter Network Traffic',
    what: 'A firewall allow-list means nothing except the App Server can talk to the databases.',
    match: (e, byId) => !!byId[e.to].crown && e.from !== 'app',
  },
  {
    id: 'backup', short: 'Isolated backups', name: 'Isolated backups with separate logins', cost: 2, factor: 0.3,
    mitre: 'M1053 Data Backup, M1026 Privileged Account Management',
    what: 'Backups sit on their own network with their own credentials.',
    match: (e) => e.from === 'bak' || e.to === 'bak',
  },
];

/* What to do during an incident, per technique family (response playbook) */
const RESPONSE_ACTIONS = [
  { re: /^T1566|^T1204|^T1534/, text: 'Remove the phishing email from every inbox and block the sender.' },
  { re: /^T1078|^T1110|^T1003|^T1550/, text: 'Reset passwords and end active sessions for every account used on this machine.' },
  { re: /^T1552/, text: 'Rotate every password and key stored on this machine.' },
  { re: /^T1195/, text: 'Freeze deployments and rebuild from the last reviewed commit.' },
  { re: /^T1190|^T1210/, text: 'Patch the exploited service before reconnecting the machine.' },
  { re: /^T1021|^T1570/, text: 'Block remote logins and file sharing from this machine at the firewall.' },
];

/* Return a copy of the network with the chosen measures applied */
function withControls(data, ids) {
  const byId = {};
  data.nodes.forEach((n) => { byId[n.id] = n; });
  const active = CONTROLS.filter((c) => ids.has(c.id));
  return {
    nodes: data.nodes,
    edges: data.edges.map((e) => {
      let p = e.p;
      active.forEach((c) => { if (c.match(e, byId)) p *= c.factor; });
      return p === e.p ? e : { ...e, p, baseP: e.p };
    }),
  };
}

const Defence = (function () {
  'use strict';

  /* Which attack steps each measure touches (edge ids) */
  function matchTable(G) {
    return CONTROLS.map((c) => G.edges.filter((e) => c.match(e, G.byId)).map((e) => e.id));
  }

  /* Dijkstra on -ln(p) using an array of current chances: the attacker's best route */
  function bestChance(G, s, t, pEff, blocked) {
    const dist = new Float64Array(G.nodes.length).fill(Infinity);
    const prev = new Int32Array(G.nodes.length).fill(-1);
    const si = G.byId[s].index;
    const ti = G.byId[t].index;
    dist[si] = 0;
    const heap = new Algo.MinHeap();
    heap.push(si, 0);
    const done = new Uint8Array(G.nodes.length);
    while (heap.size) {
      const { item: u, key: d } = heap.pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === ti) break;
      for (const e of G.adj[G.nodes[u].id]) {
        if (blocked.has(e.to)) continue;
        const v = G.byId[e.to].index;
        const nd = d - Math.log(pEff[e.id]);
        if (nd < dist[v]) { dist[v] = nd; prev[v] = e.id; heap.push(v, nd); }
      }
    }
    return dist[ti] === Infinity ? 0 : Math.exp(-dist[ti]);
  }

  /* Build a fast "risk of this set of measures" function */
  function evaluator(G, s, t, blocked) {
    const table = matchTable(G);
    const base = Float64Array.from(G.edges.map((e) => e.p));
    let calls = 0;
    const pFor = (set) => {
      const p = Float64Array.from(base);
      set.forEach((j) => { table[j].forEach((id) => { p[id] *= CONTROLS[j].factor; }); });
      return p;
    };
    const risk = (set) => { calls++; return bestChance(G, s, t, pFor(set), blocked); };
    return { risk, pFor, table, calls: () => calls };
  }

  /* ---------------- PREVENT: choose measures within a budget ---------------- */
  function optimise(G, s, t, budget, blocked = new Set()) {
    const ev = evaluator(G, s, t, blocked);
    const m = CONTROLS.length;
    const before = ev.risk([]);

    // Exact: branch & bound over every affordable set of measures.
    // Bound: measures only ever lower chances, so applying ALL remaining
    // affordable measures gives the lowest risk this branch could reach.
    let best = { set: [], risk: before, cost: 0 };
    let explored = 0;
    let pruned = 0;
    const chosen = [];
    (function rec(i, cost) {
      explored++;
      const r = ev.risk(chosen);
      if (r < best.risk - 1e-12 || (Math.abs(r - best.risk) <= 1e-12 && cost < best.cost)) {
        best = { set: chosen.slice(), risk: r, cost };
      }
      const rest = [];
      for (let j = i; j < m; j++) if (cost + CONTROLS[j].cost <= budget) rest.push(j);
      if (!rest.length) return;
      if (ev.risk(chosen.concat(rest)) > best.risk + 1e-12) { pruned++; return; }
      for (let j = i; j < m; j++) {
        if (cost + CONTROLS[j].cost > budget) continue;
        chosen.push(j);
        rec(j + 1, cost + CONTROLS[j].cost);
        chosen.pop();
      }
    })(0, 0);

    // Greedy: keep adding the measure with the biggest risk drop per unit cost
    // (the value/weight rule from fractional knapsack). Ties: use total pressure
    // on all likely routes so it never stalls.
    const paths = Algo.enumeratePaths(G, s, t, blocked, { minProb: 0.0005 }).paths;
    const pressure = (set) => {
      const p = ev.pFor(set);
      return paths.reduce((acc, path) => acc + path.edges.reduce((x, e) => x * p[e.id], 1), 0);
    };
    const g = [];
    let gCost = 0;
    const steps = [];
    for (;;) {
      const cur = ev.risk(g);
      const curP = pressure(g);
      let pick = -1;
      let k1 = 0;
      let k2 = 0;
      for (let j = 0; j < m; j++) {
        if (g.includes(j) || gCost + CONTROLS[j].cost > budget) continue;
        const d1 = (cur - ev.risk(g.concat(j))) / CONTROLS[j].cost;
        const d2 = (curP - pressure(g.concat(j))) / CONTROLS[j].cost;
        if (d1 > k1 + 1e-12 || (Math.abs(d1 - k1) <= 1e-12 && d2 > k2 + 1e-12)) { pick = j; k1 = d1; k2 = d2; }
      }
      if (pick < 0 || (k1 <= 1e-12 && k2 <= 1e-12)) break;
      g.push(pick);
      gCost += CONTROLS[pick].cost;
      steps.push({ id: CONTROLS[pick].id, risk: ev.risk(g) });
    }

    let affordable = 0;
    (function count(i, cost) {
      affordable++;
      for (let j = i; j < m; j++) if (cost + CONTROLS[j].cost <= budget) count(j + 1, cost + CONTROLS[j].cost);
    })(0, 0);

    const ids = (set) => set.map((j) => CONTROLS[j].id);
    return {
      before,
      exact: { ids: ids(best.set), risk: best.risk, cost: best.cost, explored, pruned },
      greedy: { ids: ids(g), risk: ev.risk(g), cost: gCost, steps: steps.map((x) => ({ ...x })) },
      affordable,
      totalSets: 2 ** m,
    };
  }

  /* Brute force over every affordable set (to verify branch & bound) */
  function bruteForce(G, s, t, budget, blocked = new Set()) {
    const ev = evaluator(G, s, t, blocked);
    const m = CONTROLS.length;
    let best = Infinity;
    for (let mask = 0; mask < 1 << m; mask++) {
      let cost = 0;
      const set = [];
      for (let j = 0; j < m; j++) if (mask & (1 << j)) { cost += CONTROLS[j].cost; set.push(j); }
      if (cost > budget) continue;
      best = Math.min(best, ev.risk(set));
    }
    return best;
  }

  /* Measures that weaken a given attack step */
  function measuresFor(G, e) {
    return CONTROLS.filter((c) => c.match(e, G.byId));
  }

  /* ---------------- RESPOND: an IDS alarm fires on machine x ---------------- */
  function respond(G, x, target, blocked = new Set()) {
    const nextMoves = G.adj[x].filter((e) => !blocked.has(e.to)).slice().sort((a, b) => b.p - a.p);
    const targetInReach = nextMoves.some((e) => e.to === target);
    // Cheapest set of machines that cuts every route from x to the target.
    // It never includes x itself, so it still works if x was cleaned too late.
    const contain = targetInReach ? { separable: false } : Algo.minVertexCut(G, x, target, blocked);
    const route = Algo.dijkstra(G, x, target, blocked);
    const techs = [...G.radj[x], ...G.adj[x]].map((e) => e.tech);
    const actions = RESPONSE_ACTIONS.filter((a) => techs.some((t) => a.re.test(t))).map((a) => a.text);
    return { x, nextMoves, targetInReach, contain, route, actions };
  }

  function selfCheck(G, s, t) {
    const out = [];
    for (const budget of [6, 10, 15]) {
      const o = optimise(G, s, t, budget);
      const b = bruteForce(G, s, t, budget);
      out.push({ name: `Best measures (budget ${budget}) = brute force`, ok: Math.abs(o.exact.risk - b) < 1e-12, detail: `${(o.exact.risk * 100).toFixed(2)}%, branch & bound visited ${o.exact.explored} of ${o.affordable} affordable sets` });
    }
    return out;
  }

  return { optimise, bruteForce, measuresFor, respond, selfCheck, bestChance };
})();

if (typeof module !== 'undefined') module.exports = { CONTROLS, withControls, Defence };
