/* =====================================================================
   lab.js — behind the scenes
   Tab 1  Compare algorithms   six methods, one question    (I, III, IV)
   Tab 2  Benchmark            measured time vs Big-O       (Unit I)
   Tab 3  Correctness          every fast algorithm vs brute force
   ===================================================================== */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);

  Shell.tabs($('.tabs'));
  const st = Store.load();
  const G = Shell.G;
  const L = (id) => (G.byId[id] ? G.byId[id].label : id);
  const routeHtml = (path) => `<ol class="route">${path.map((id) => `<li>${U.esc(L(id))}</li>`).join('')}</ol>`;

  [['#noiseB', '#noiseBOut']].forEach(([i, o]) => {
    $(i).addEventListener('input', () => { $(o).textContent = $(i).value; });
  });

  function avgMs(fn) {
    let runs = 0;
    const t0 = performance.now();
    do { fn(); runs++; } while (performance.now() - t0 < 15 && runs < 2000);
    return (performance.now() - t0) / runs;
  }

  /* ---------------- compare: six methods, one question ---------------- */
  function runLab() {
    const s = st.start, t = st.target, b = new Set(st.hardened);
    const B = +$('#noiseB').value;
    const algos = [
      { name: 'BFS (fewest hops)', fn: () => Algo.bfsPath(G, s, t, b) },
      { name: 'Greedy (best next hop)', fn: () => Algo.greedyPath(G, s, t, b) },
      { name: 'Dijkstra (&minus;ln p)', fn: () => Algo.dijkstra(G, s, t, b) },
      { name: 'Backtracking (all routes)', fn: () => Algo.bestPathBacktracking(G, s, t, b, false) },
      { name: 'Branch &amp; bound', fn: () => Algo.bestPathBacktracking(G, s, t, b, true) },
      { name: `Quiet DP (noise &le; ${B})`, fn: () => Algo.quietPathDP(G, s, t, B, b) },
    ];
    const rows = algos.map((a) => ({ ...a, r: a.fn(), ms: avgMs(a.fn) }));
    const best = Math.max(...rows.map((x) => (x.r.found ? x.r.prob : 0)));
    if (!rows.some((x) => x.r.found)) {
      $('#labOut').innerHTML = '<p class="callout">No route exists with the current defences. Clear defences from the top bar, then compare again.</p>';
      return;
    }
    const tbl = rows.map((x, i) => `<tr data-i="${i}" tabindex="0"><td>${x.name}</td><td>${x.r.found ? U.pct(x.r.prob) : '–'}${x.r.found && Math.abs(x.r.prob - best) < 1e-9 ? ' <span class="ok">best</span>' : ''}</td><td>${x.r.found ? x.r.pathEdges.length : '–'}</td><td>${x.r.checked ?? x.r.cellUpdates ?? '–'}</td><td class="num">${x.ms.toFixed(3)}</td></tr>`).join('');
    $('#labOut').innerHTML = `
      <table class="tbl clickable" id="labTbl"><thead><tr><th>Method</th><th>Chance</th><th>Steps</th><th>Work done</th><th>ms</th></tr></thead><tbody>${tbl}</tbody></table>
      <div id="labRoute"></div>
      <p>BFS ignores chances and greedy only looks one step ahead, so both can miss the best route. Dijkstra matches the exhaustive search but does far less work. Branch &amp; bound gets the same answer as plain backtracking with fewer calls. The quiet DP gives up some chance to stay under the noise budget.</p>
      <p class="note">Click a row to see that method's route as a chain of machines.</p>`;
    $('#labTbl').addEventListener('click', (ev) => {
      const tr = ev.target.closest('tr[data-i]');
      if (!tr) return;
      const r = rows[+tr.dataset.i].r;
      document.querySelectorAll('#labTbl tr').forEach((x) => x.classList.toggle('sel', x === tr));
      $('#labRoute').innerHTML = r.found
        ? `<p class="pick-line"><b>${U.esc(L(r.path[0]))}</b>'s route via ${r.path.slice(1, -1).map((id) => U.esc(L(id))).join(', ') || 'a direct step'} to <b>${U.esc(L(r.path[r.path.length - 1]))}</b> &mdash; works ${U.pct(r.prob)} of the time.</p>${routeHtml(r.path)}`
        : '';
    });
  }

  /* ---------------- benchmark: measured vs theory ---------------- */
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
    $('#benchOut').innerHTML = '<p class="lead">Generating networks of 250 to 8,000 machines and timing each algorithm&hellip;</p>';
    setTimeout(() => {
      const rows = Algo.benchmark([250, 500, 1000, 2000, 4000, 8000], buildGraph);
      const tbl = rows.map((r) => `<tr><td class="num">${r.n.toLocaleString()}</td><td class="num">${r.E.toLocaleString()}</td><td class="num">${r.bfs.toFixed(3)}</td><td class="num">${r.dijkstra.toFixed(3)}</td><td class="num">${r.mincut == null ? '–' : r.mincut.toFixed(2)}</td></tr>`).join('');
      const ids = [10, 20, 30, 40, 60, 100].map((n) => `<tr><td class="num">${n}</td><td class="num">${(n * 3).toLocaleString()}</td><td class="num">${Algo.nCr(n, 3).toLocaleString()}</td></tr>`).join('');
      $('#benchOut').innerHTML = `
        <p class="lead">Random company networks of growing size. The dashed line is the Big-O formula, scaled to fit. If the dots follow it, our analysis is right.</p>
        <div class="charts">${lineChart(rows, 'bfs', 'theoryBfs', 'BFS vs O(V + E)')}${lineChart(rows, 'dijkstra', 'theoryDijkstra', 'Dijkstra vs O((V + E) log V)')}</div>
        <table class="tbl"><thead><tr><th>Machines</th><th>Links</th><th>BFS ms</th><th>Dijkstra ms</th><th>Min-cut ms</th></tr></thead><tbody>${tbl}</tbody></table>
        <h3>Why the IDS problem can't scale exactly</h3>
        <table class="tbl"><thead><tr><th>Candidate machines</th><th>Greedy checks (k = 3)</th><th>Exact sets to check, C(n, 3)</th></tr></thead><tbody>${ids}</tbody></table>
        <p>Greedy grows in a straight line. Exact search grows like C(n, k). That is what NP-hard feels like in practice.</p>`;
    }, 30);
  }

  /* ---------------- correctness: fast algorithms vs brute force ---------------- */
  function runCheck() {
    const res = Algo.selfCheck(G, st.start, st.target).concat(Defence.selfCheck(Shell.Gbase, st.start, st.target));
    const all = res.every((r) => r.ok);
    $('#checkOut').innerHTML = `
      <p class="lead">${all ? 'Every fast algorithm gives the same answer as brute force on this network.' : 'Some checks failed. See below.'}</p>
      <ul class="checks">${res.map((r) => `<li class="${r.ok ? 'pass' : 'fail'}"><span class="mark">${r.ok ? '&#10003;' : '&#10007;'}</span><div><b>${U.esc(r.name)}</b><small>${U.esc(r.detail)}</small></div></li>`).join('')}</ul>
      <p>Brute force is too slow for big networks, but on this one it is a perfect referee. Combined with the written proofs (Dijkstra's greedy choice, max-flow min-cut), this shows the answers are correct.</p>`;
  }

  $('#runLab').addEventListener('click', runLab);
  $('#runBench').addEventListener('click', runBench);
  $('#runCheck').addEventListener('click', runCheck);

  /* open on a filled comparison, and run a tab the first time it is opened */
  document.querySelectorAll('.tabs [role="tab"]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.tab === 'bench' && !$('#benchOut').innerHTML) runBench();
      if (b.dataset.tab === 'check' && !$('#checkOut').innerHTML) runCheck();
    });
  });
  runLab();
})();
