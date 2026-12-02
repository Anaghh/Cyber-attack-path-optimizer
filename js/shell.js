/* =====================================================================
   shell.js — the app frame: sidenav, topbar, live risk chips, posture
   Fills the [data-shell] placeholders, self-initialises on load
   (scripts sit at the end of <body>, so the DOM is already parsed).
   ===================================================================== */
const Shell = (function () {
  'use strict';

  const NAV = [
    { label: 'Monitor', items: [
      { id: 'overview', name: 'Overview', href: 'index.html', icon: 'grid' },
    ] },
    { label: 'Predict', step: '01', items: [
      { id: 'paths', name: 'Attack paths', href: 'paths.html', icon: 'route' },
    ] },
    { label: 'Defend', step: '02', items: [
      { id: 'prevent', name: 'Prevent', href: 'prevent.html', icon: 'shield' },
      { id: 'block', name: 'Block', href: 'block.html', icon: 'lock' },
      { id: 'detect', name: 'Detect', href: 'detect.html', icon: 'eye' },
      { id: 'respond', name: 'Respond', href: 'respond.html', icon: 'bell' },
    ] },
    { label: 'Prove', step: '03', items: [
      { id: 'report', name: 'Simulation & report', href: 'report.html', icon: 'chart' },
    ] },
    { label: 'Behind the scenes', items: [
      { id: 'lab', name: 'Algorithm lab', href: 'lab.html', icon: 'flask' },
    ] },
  ];

  const ICONS = {
    grid: '<rect x="2.6" y="2.6" width="4.6" height="4.6" rx="1.1"/><rect x="8.8" y="2.6" width="4.6" height="4.6" rx="1.1"/><rect x="2.6" y="8.8" width="4.6" height="4.6" rx="1.1"/><rect x="8.8" y="8.8" width="4.6" height="4.6" rx="1.1"/>',
    route: '<circle cx="3.2" cy="12.8" r="1.7"/><circle cx="12.8" cy="3.2" r="1.7"/><path d="M3.2 11.1V8.2a5 5 0 0 1 5-5h4.6"/>',
    shield: '<path d="M8 1.9 13.4 3.9v4.3c0 3.4-2.4 5.4-5.4 6.4-3-1-5.4-3-5.4-6.4V3.9Z"/>',
    lock: '<rect x="3.6" y="7" width="8.8" height="6.9" rx="1.6"/><path d="M5.6 7V5.2a2.4 2.4 0 0 1 4.8 0V7"/>',
    eye: '<path d="M1.6 8C3.1 4.7 5.1 3.2 8 3.2s4.9 1.5 6.4 4.8C12.9 11.3 10.9 12.8 8 12.8s-4.9-1.5-6.4-4.8Z"/><circle cx="8" cy="8" r="2"/>',
    bell: '<path d="M8 2.2a4.3 4.3 0 0 1 4.3 4.3v2.8l1.4 2.4H2.3l1.4-2.4V6.5A4.3 4.3 0 0 1 8 2.2Z"/><path d="M6.6 13.3a1.7 1.7 0 0 0 2.8 0"/>',
    chart: '<path d="M3 13.2V8.6M6.5 13.2V4.8M10 13.2V6.9M13.5 13.2V3.2"/>',
    flask: '<path d="M6.4 1.9h3.2M7 1.9v4.1L3.4 12a1.6 1.6 0 0 0 1.4 2.4h6.4A1.6 1.6 0 0 0 12.6 12L9 6V1.9"/><path d="M5.1 9.7h5.8"/>',
    menu: '<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>',
  };

  const BRAND = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
    + '<path d="M12 2.3 20 5.3v6.2c0 5.4-3.4 8.4-8 10-4.6-1.6-8-4.6-8-10V5.3Z" fill="#1D5FD1"/>'
    + '<path d="M8.2 16V11a3.8 3.8 0 0 1 3.8-3.8h3.8" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 2.2"/>'
    + '<circle cx="8.2" cy="16.4" r="1.7" fill="#C8102E"/>'
    + '<circle cx="16.4" cy="7.2" r="1.7" fill="#fff"/></svg>';

  let G = null;
  let Gbase = null;

  function icon(name, size = 16) {
    const body = ICONS[name] || '';
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  /* -------- the model: base graph + graph with measures applied -------- */
  function initModel(controlsSet) {
    Gbase = buildGraph(NETWORK);
    G = buildGraph(withControls(NETWORK, controlsSet || new Set()));
  }
  function rebuildGraph(controlsSet) {
    G = buildGraph(withControls(NETWORK, controlsSet || new Set()));
    return G;
  }

  /* -------- frame -------- */
  function buildNav() {
    const el = document.querySelector('[data-shell="nav"]');
    if (!el) return;
    const page = document.body.dataset.page || '';
    el.innerHTML = `
      <a class="brand" href="index.html">${BRAND}<span><span class="b-name">Attack Path Optimizer</span><span class="b-sub">Simulated company network</span></span></a>
      ${NAV.map((g) => `
        <nav class="nav-group" aria-label="${g.label}">
          <p class="nav-label">${g.step ? `<span class="nav-num">${g.step}</span>` : ''}<span>${g.label}</span></p>
          ${g.items.map((it) => `<a class="nav-item" href="${it.href}"${it.id === page ? ' aria-current="page"' : ''}>${icon(it.icon)}<span>${it.name}</span></a>`).join('')}
        </nav>`).join('')}
      <div class="posture">
        <h2>Scenario posture</h2>
        <div id="posture"></div>
      </div>
      <p class="nav-foot">Simulation only. No real machine is scanned or attacked, and every number is illustrative.</p>`;
  }

  function buildTopbar(st) {
    const el = document.querySelector('[data-shell="topbar"]');
    if (!el) return;
    el.innerHTML = `
      <button class="menu-btn" id="menuBtn" type="button" aria-label="Open navigation" aria-expanded="false">${icon('menu', 18)}</button>
      <span class="tb-brand">Attack Path Optimizer</span>
      <div class="scenario">
        <label class="sc-pick"><span class="sc-label">Entry</span><select id="startSel"></select></label>
        <span class="sc-arrow" aria-hidden="true">&#8594;</span>
        <label class="sc-pick"><span class="sc-label">Target</span><select id="targetSel"></select></label>
      </div>
      <div class="chips" id="chips" aria-label="Live risk" aria-live="polite"></div>
      <button class="btn ghost small" id="clearDef" type="button">Clear defences</button>`;

    const fill = (sel, val) => {
      sel.innerHTML = Gbase.nodes.map((n) => `<option value="${n.id}">${U.esc(n.label)}</option>`).join('');
      sel.value = val;
    };
    const startSel = document.querySelector('#startSel');
    const targetSel = document.querySelector('#targetSel');
    fill(startSel, st.start);
    fill(targetSel, st.target);

    const pick = (sel, other, key) => sel.addEventListener('change', () => {
      if (sel.value === other.value) { sel.value = st[key]; return; }
      const s = Store.load();
      s[key] = sel.value;
      Store.save(s);          /* also sanitises start/target out of the defence sets */
      location.reload();
    });
    pick(startSel, targetSel, 'start');
    pick(targetSel, startSel, 'target');

    document.querySelector('#clearDef').addEventListener('click', () => {
      const s = Store.load();
      Store.save({ start: s.start, target: s.target, hardened: [], sensors: [], controls: [] });
      location.href = location.href.split('?')[0].split('#')[0];
    });
    document.querySelector('#menuBtn').addEventListener('click', () => {
      const open = document.body.classList.toggle('nav-open');
      document.querySelector('#menuBtn').setAttribute('aria-expanded', String(open));
    });
    const backdrop = document.createElement('div');
    backdrop.className = 'nav-backdrop';
    backdrop.addEventListener('click', () => document.body.classList.remove('nav-open'));
    (document.querySelector('.app') || document.body).appendChild(backdrop);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.body.classList.remove('nav-open');
    });
  }

  /* -------- live chips + posture: recomputed on load and on commit -------- */
  function refresh(state) {
    const st = state || Store.load();
    const blocked = new Set(st.hardened);
    const sensors = new Set(st.sensors);
    const d = Algo.dijkstra(G, st.start, st.target, blocked);
    const mc = Algo.monteCarlo(G, st.start, st.target, { blocked, sensors, trials: 10000 });
    const nDef = st.hardened.length + st.sensors.length + st.controls.length;

    const chips = document.querySelector('#chips');
    if (chips) {
      chips.innerHTML = `
        <div class="chip-live ${d.found ? 'bad' : 'good'}" title="The attacker's best route works this often">
          <span class="k">Best route</span><span class="v">${d.found ? U.pct(d.prob) : 'none'}</span></div>
        <div class="chip-live ${mc.breachRate > 0.05 ? 'bad' : 'good'}" title="Chance of a full breach, from 10,000 simulated attacks">
          <span class="k">Breach chance</span><span class="v">${U.pct(mc.breachRate, mc.breachRate < 0.1 ? 1 : 0)}</span></div>
        <div class="chip-live def" title="Machines hardened, sensors placed and measures applied">
          <span class="k">Defences</span><span class="v">${nDef}</span></div>`;
    }
    const clear = document.querySelector('#clearDef');
    if (clear) clear.hidden = nDef === 0;

    const po = document.querySelector('#posture');
    if (po) {
      const label = (id) => (Gbase.byId[id] ? Gbase.byId[id].label : '—');
      const hardCost = st.hardened.reduce((a, id) => a + (Gbase.byId[id] ? Gbase.byId[id].cost : 0), 0);
      const ctrlCost = st.controls.reduce((a, id) => { const c = CONTROLS.find((x) => x.id === id); return a + (c ? c.cost : 0); }, 0);
      po.innerHTML = `
        <div class="posture-scn"><span class="ps-k">Scenario</span><span class="ps-v">${U.esc(label(st.start))} <i>&#8594;</i> ${U.esc(label(st.target))}</span></div>
        <dl class="posture-grid">
          <div class="cell"><dt>IPS</dt><dd>${st.hardened.length ? `${st.hardened.length} &middot; ${hardCost}` : 'none'}</dd></div>
          <div class="cell"><dt>IDS</dt><dd>${st.sensors.length ? String(st.sensors.length) : 'none'}</dd></div>
          <div class="cell"><dt>Measures</dt><dd>${st.controls.length ? `${st.controls.length} &middot; ${ctrlCost}` : 'none'}</dd></div>
        </dl>`;
    }
  }

  /* -------- tabs (paths, lab): a11y + panel switching -------- */
  function tabs(root) {
    if (!root) return { select() {} };
    const ts = Array.from(root.querySelectorAll('[role="tab"]'));
    if (!ts.length) return { select() {} };
    const panels = document.querySelectorAll('[data-panel]');
    function select(tab) {
      ts.forEach((t) => {
        t.setAttribute('aria-selected', String(t === tab));
        t.tabIndex = t === tab ? 0 : -1;
      });
      panels.forEach((p) => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
    }
    ts.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const n = ts[(i + (e.key === 'ArrowRight' ? 1 : ts.length - 1)) % ts.length];
          n.focus();
          select(n);
        }
      });
    });
    select(ts.find((t) => t.getAttribute('aria-selected') === 'true') || ts[0]);
    return { select: (name) => { const t = ts.find((x) => x.dataset.tab === name); if (t) select(t); } };
  }

  /* -------- resizable split panes --------
     Every "main + side rail" page (the five map pages and the overview)
     lets the reader drag the gap to give either side more room. The
     chosen width is remembered across pages, so a cramped laptop or a
     projector never depends on one perfect breakpoint. */
  const SPLITS = {
    'wb-rail': {
      def: 304, min: 252, minMain: 420, max: 720, gap: 14,
      label: 'Resize the network map and the results panel',
    },
    'ov-side': {
      def: 374, min: 280, minMain: 560, max: 560, gap: 30,
      label: 'Resize the workbench and the side panel',
    },
  };

  const SPLIT_KEY = 'apo.split.';
  function readSplit(key) {
    try {
      const v = localStorage.getItem(SPLIT_KEY + key);
      return v === null ? null : parseFloat(v);
    } catch (e) { return null; }
  }
  function writeSplit(key, value) {
    try {
      if (value === null) localStorage.removeItem(SPLIT_KEY + key);
      else localStorage.setItem(SPLIT_KEY + key, String(value));
    } catch (e) { /* storage can be blocked; resizing still works */ }
  }

  function initSplit(container, key) {
    const cfg = SPLITS[key];
    const main = container.firstElementChild;
    const side = container.lastElementChild;
    if (!cfg || !main || !side || main === side) return;

    /* turn the natural gap into the drag track */
    const gap = cfg.gap;
    const handle = document.createElement('div');
    handle.className = 'splitter';
    handle.tabIndex = 0;
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-orientation', 'vertical');
    handle.setAttribute('aria-label', cfg.label);
    handle.setAttribute('title', 'Drag to resize · double-click to reset');
    handle.innerHTML = '<span class="splitter-grip" aria-hidden="true"></span>';
    container.style.setProperty('--split-gap', `${gap}px`);
    container.insertBefore(handle, side);
    container.classList.add('is-splittable');

    const saved = readSplit(key);
    let preferred = Number.isFinite(saved) ? saved : cfg.def;
    let custom = Number.isFinite(saved);

    function limits() {
      const total = container.clientWidth;
      const max = Math.max(cfg.min, Math.min(cfg.max, total - cfg.minMain - gap));
      return { min: cfg.min, max };
    }
    function clamp(width) {
      const l = limits();
      return Math.round(Math.min(l.max, Math.max(l.min, width)));
    }
    function paint(width) {
      const l = limits();
      container.style.setProperty('--split-w', `${width}px`);
      handle.setAttribute('aria-valuemin', String(l.min));
      handle.setAttribute('aria-valuemax', String(l.max));
      handle.setAttribute('aria-valuenow', String(width));
    }
    function apply(width, persist) {
      const w = clamp(width);
      paint(w);
      if (persist) { preferred = w; custom = true; writeSplit(key, w); }
    }
    /* while dragging, paint at pointer speed and save once on release */
    function track(width) {
      const w = clamp(width);
      preferred = w;
      custom = true;
      paint(w);
    }
    function reset() {
      preferred = cfg.def;
      custom = false;
      writeSplit(key, null);
      apply(cfg.def, false);
    }

    apply(preferred, false);

    /* pointer drag: the side panel grows as the divider moves left */
    let drag = null;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      drag = { x: e.clientX, width: side.getBoundingClientRect().width };
      handle.focus({ preventScroll: true });
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('is-dragging');
      document.body.classList.add('is-resizing');
      e.preventDefault();
    });
    handle.addEventListener('pointermove', (e) => {
      if (!drag) return;
      track(drag.width + (drag.x - e.clientX));
    });
    function endDrag(e) {
      if (!drag) return;
      drag = null;
      handle.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing');
      if (custom) writeSplit(key, preferred);
      if (e.pointerId != null && handle.hasPointerCapture(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
    }
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
    handle.addEventListener('lostpointercapture', endDrag);

    handle.addEventListener('dblclick', reset);
    handle.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 48 : 16;
      const current = side.getBoundingClientRect().width;
      let next = null;
      if (e.key === 'ArrowLeft') next = current + step;
      else if (e.key === 'ArrowRight') next = current - step;
      else if (e.key === 'Home') next = limits().min;
      else if (e.key === 'End') next = limits().max;
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); reset(); return; }
      if (next === null) return;
      e.preventDefault();
      apply(next, true);
    });

    let raf = 0;
    window.addEventListener('resize', () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (getComputedStyle(handle).display === 'none') return;
        /* a stored width is re-clamped, not overwritten, so rotating or
           resizing back restores what the reader chose */
        apply(custom ? preferred : Math.min(cfg.def, limits().max), false);
      });
    });
  }

  function initSplitters() {
    document.querySelectorAll('.workbench, .ov-grid').forEach((container) => {
      initSplit(container, container.classList.contains('ov-grid') ? 'ov-side' : 'wb-rail');
    });
  }

  /* Natural scrolling in a locked console. The wheel goes to the nearest
     region under the pointer that can actually scroll (native). Where
     nothing can — the map, the header, the sidebar — it routes to the
     page's reading column instead: the results rail on console pages,
     the page itself on document pages. Direction-aware: a region
     already at its end hands the scroll to the next candidate, and the
     sidebar is chrome, never a routing target. Pinch-zoom (ctrl+wheel)
     stays native. */
  function canScrollIn(el, dir) {
    if (!el || el.scrollHeight <= el.clientHeight + 1) return false;
    if (dir > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    return el.scrollTop > 1;
  }
  function wireWheelRouting() {
    const rail = document.querySelector('.rail');
    const page = document.getElementById('page');
    const targets = [rail, page].filter(Boolean);
    document.addEventListener('wheel', (e) => {
      if (!e.deltaY || e.ctrlKey) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      let el = e.target;
      while (el && el !== document.body) {
        if (canScrollIn(el, dir)) return; /* something under the pointer scrolls — let it, natively */
        el = el.parentElement;
      }
      for (const t of targets) {
        if (canScrollIn(t, dir)) { t.scrollTop += e.deltaY; return; }
      }
    }, { passive: true });
  }

  function init() {
    const skip = document.createElement('a');
    skip.className = 'skip';
    skip.href = '#page';
    skip.textContent = 'Skip to content';
    document.body.prepend(skip);

    const st = Store.load();
    initModel(new Set(st.controls));
    buildNav();
    buildTopbar(st);
    refresh(st);
    initSplitters();
    wireWheelRouting();
  }

  init();

  return {
    get G() { return G; },
    get Gbase() { return Gbase; },
    initModel,
    rebuildGraph,
    refresh,
    tabs,
    icon,
    NAV,
  };
})();
