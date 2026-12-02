/* =====================================================================
   visualizer.js — draws the network map as SVG and paints the state
   (which machines are explored, on the attack path, hardened, watched)
   ===================================================================== */
const Viz = (function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const R = 23;
  let G = null;
  const nodeEls = {};
  const edgeEls = {};

  const fmtP = (p) => (p < 0.095 ? (p * 100).toFixed(1) : Math.round(p * 100)) + '%';

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  /* Quadratic curve from a to b, bent sideways by e.bend pixels */
  function geometry(e) {
    const a = G.byId[e.from];
    const b = G.byId[e.to];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L = Math.hypot(dx, dy);
    const nx = -dy / L;
    const ny = dx / L;
    const bend = e.bend || 0;
    const cx = (a.x + b.x) / 2 + nx * bend;
    const cy = (a.y + b.y) / 2 + ny * bend;
    const trim = (p, r) => {
      const ux = cx - p.x;
      const uy = cy - p.y;
      const ul = Math.hypot(ux, uy) || 1;
      return { x: p.x + (ux / ul) * r, y: p.y + (uy / ul) * r };
    };
    const s = trim(a, R + 2);
    const t = trim(b, R + 6);
    return {
      d: `M${s.x.toFixed(1)},${s.y.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${t.x.toFixed(1)},${t.y.toFixed(1)}`,
      at: (k) => {
        const u = 1 - k;
        return { x: u * u * a.x + 2 * u * k * cx + k * k * b.x, y: u * u * a.y + 2 * u * k * cy + k * k * b.y };
      },
    };
  }

  function init(svg, graph, tiers, onNodeClick) {
    G = graph;
    svg.innerHTML = '';

    const defs = el('defs', null, svg);
    const grid = el('pattern', { id: 'grid', width: 20, height: 20, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M20 0H0V20', fill: 'none', class: 'gridline' }, grid);
    [['arrow', 'arrow-base'], ['arrow-attack', 'arrow-attack'], ['arrow-alt', 'arrow-alt'], ['arrow-flow', 'arrow-flow']].forEach(([id, cls]) => {
      const m = el('marker', { id, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 10, markerHeight: 10, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, defs);
      el('path', { d: 'M0,0 L10,5 L0,10 z', class: cls }, m);
    });

    el('rect', { x: 0, y: 0, width: 1000, height: 620, fill: 'url(#grid)', class: 'paper' }, svg);
    const bands = el('g', { class: 'bands' }, svg);
    tiers.forEach((t, i) => {
      el('rect', { x: t.x0, y: 0, width: t.x1 - t.x0, height: 620, class: i % 2 ? 'band band-alt' : 'band' }, bands);
      if (i > 0) el('line', { x1: t.x0, y1: 44, x2: t.x0, y2: 604, class: 'tier-line' }, bands);
      const count = G.nodes.filter((n) => n.tier === i).length;
      const label = el('text', { x: (t.x0 + t.x1) / 2, y: 26, class: 'band-label', 'text-anchor': 'middle' }, bands);
      label.textContent = t.name;
      el('tspan', { class: 'tier-count', dx: 5 }, label).textContent = String(count);
    });

    const edgeLayer = el('g', { class: 'edges' }, svg);
    const labelLayer = el('g', { class: 'edge-labels' }, svg);
    const nodeLayer = el('g', { class: 'nodes' }, svg);

    /* Place each "%" label where it overlaps the fewest machines and other labels */
    const obstacles = [];
    G.nodes.forEach((n) => {
      obstacles.push({ x: n.x - R - 5, y: n.y - R - 5, w: 2 * R + 10, h: 2 * R + 10 });
      const lw = n.label.length * 8.5 + 10;
      obstacles.push({ x: n.x - lw / 2, y: n.y + R + 2, w: lw, h: 38 });
    });
    const placed = [];
    const overlap = (p, q) =>
      Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x)) *
      Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
    const spots = [0.5, 0.42, 0.58, 0.36, 0.64, 0.3, 0.7, 0.25, 0.75, 0.2, 0.8];
    function placeLabel(geo) {
      let best = null;
      let bestScore = Infinity;
      for (const k of spots) {
        const p = geo.at(k);
        const box = { x: p.x - 22, y: p.y - 12, w: 44, h: 24 };
        let score = Math.abs(k - 0.5) * 20;
        for (const o of obstacles) score += overlap(box, o);
        for (const o of placed) score += 2 * overlap(box, o);
        if (score < bestScore) { bestScore = score; best = { p, box }; }
      }
      placed.push(best.box);
      return best.p;
    }

    G.edges.forEach((e) => {
      const geo = geometry(e);
      geo.mid = placeLabel(geo);
      const g = el('g', { class: 'edge', 'data-id': e.id }, edgeLayer);
      el('path', { d: geo.d, class: 'hit' }, g);
      el('path', { d: geo.d, class: 'line', 'marker-end': 'url(#arrow)' }, g);
      const title = el('title', null, g);
      title.textContent = `${G.byId[e.from].label} → ${G.byId[e.to].label}\n${e.tech}\nChance it works: ${Math.round(e.p * 100)}%   Noise: ${e.noise}/5`;
      const lg = el('g', { class: 'elabel', transform: `translate(${geo.mid.x.toFixed(1)},${geo.mid.y.toFixed(1)})` }, labelLayer);
      el('rect', { x: -21, y: -11, width: 42, height: 22, rx: 11 }, lg);
      const lt = el('text', { 'text-anchor': 'middle', y: 4.8 }, lg);
      lt.textContent = fmtP(e.p);
      edgeEls[e.id] = { g, line: g.querySelector('.line'), label: lg, ltext: lt, title };
    });

    G.nodes.forEach((n) => {
      const g = el('g', { class: 'node', transform: `translate(${n.x},${n.y})`, tabindex: 0, role: 'button', 'data-id': n.id }, nodeLayer);
      el('circle', { r: R + 9, class: 'sensor-ring' }, g);
      el('circle', { r: R + 6, class: 'cut-ring' }, g);
      el('circle', { r: R + 4, class: 'target-ring' }, g);
      el('circle', { r: R, class: 'body' }, g);
      const ab = el('text', { class: 'abbr', 'text-anchor': 'middle', y: 4 }, g);
      ab.textContent = n.abbr;
      const lb = el('text', { class: 'label', 'text-anchor': 'middle', y: R + 20 }, g);
      lb.textContent = n.label;
      const sub = el('text', { class: 'sub', 'text-anchor': 'middle', y: R + 36 }, g);
      const badge = el('g', { class: 'badge', transform: `translate(0,${-R - 13})` }, g);
      const brect = el('rect', { x: -18, y: -9, width: 36, height: 18, rx: 9 }, badge);
      const btext = el('text', { 'text-anchor': 'middle', y: 4 }, badge);
      const title = el('title', null, g);
      title.textContent = `${n.label}\nCost to harden: ${n.cost}`;
      const fire = () => onNodeClick(n.id);
      g.addEventListener('click', fire);
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fire(); } });
      nodeEls[n.id] = { g, sub, badge, brect, btext };
    });
  }

  /* Measures were applied: show the new (lower) chances on the map */
  function setGraph(graph) {
    G = graph;
    G.edges.forEach((e) => {
      const o = edgeEls[e.id];
      o.ltext.textContent = fmtP(e.p);
      const was = e.baseP ? `  (was ${Math.round(e.baseP * 100)}% before security measures)` : '';
      o.title.textContent = `${G.byId[e.from].label} → ${G.byId[e.to].label}\n${e.tech}\nChance it works: ${(e.p * 100).toFixed(e.p < 0.1 ? 1 : 0)}%${was}   Noise: ${e.noise}/5`;
      o.label.classList.toggle('mitigated', !!e.baseP);
      o.g.classList.toggle('is-mitigated', !!e.baseP);
    });
  }

  function update(st) {
    G.nodes.forEach((n) => {
      const o = nodeEls[n.id];
      const c = o.g.classList;
      c.toggle('is-start', n.id === st.start);
      c.toggle('is-target', n.id === st.target);
      c.toggle('is-hardened', st.hardened.has(n.id));
      c.toggle('is-sensor', st.sensors.has(n.id));
      c.toggle('is-explored', st.explored.has(n.id));
      c.toggle('is-path', st.pathNodes.has(n.id));
      c.toggle('is-cut', st.cut.has(n.id));
      c.toggle('is-dim', st.dim.has(n.id));
      o.sub.textContent = st.subs[n.id] || '';
      const b = st.badges[n.id];
      if (b) {
        o.badge.setAttribute('class', 'badge show badge-' + b.kind);
        o.btext.textContent = b.text;
        const w = Math.max(32, b.text.length * 7.3 + 14);
        o.brect.setAttribute('x', -w / 2);
        o.brect.setAttribute('width', w);
      } else {
        o.badge.setAttribute('class', 'badge');
      }
      c.toggle('is-alarm', !!(b && b.kind === 'alarm'));
    });
    G.edges.forEach((e) => {
      const o = edgeEls[e.id];
      const c = o.g.classList;
      const onPath = st.pathEdgeIds.has(e.id);
      const alt = !onPath && st.altEdgeIds.has(e.id);
      const flow = !onPath && !alt && st.flowEdgeIds.has(e.id);
      const blocked = st.hardened.has(e.to) || st.hardened.has(e.from);
      c.toggle('is-path', onPath);
      c.toggle('is-alt', alt);
      c.toggle('is-flow', flow);
      c.toggle('is-blocked', blocked && !onPath);
      c.toggle('is-dim', st.dimEdges.has(e.id));
      o.line.setAttribute('marker-end', onPath ? 'url(#arrow-attack)' : alt ? 'url(#arrow-alt)' : flow ? 'url(#arrow-flow)' : 'url(#arrow)');
      o.label.classList.toggle('hidden', !st.showProb);
      o.label.classList.toggle('hot', onPath);
    });
  }

  return { init, update, setGraph };
})();
