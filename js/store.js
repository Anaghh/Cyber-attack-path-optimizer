/* =====================================================================
   store.js — the state that carries across pages and reloads
   ---------------------------------------------------------------------
   Base mechanism: URL params (?start=lap1&target=db&harden=…) so demo
   scenarios are deep-linkable and work from file:// everywhere.
   Enhancement: localStorage (guarded — falls back to memory-safe
   behaviour where the browser blocks it).
   Fresh start: a new browser tab/session clears the saved scenario, so a
   rehearsal never leaves the demo defended. Reloads and page changes in
   the same tab keep the state.
   Load order note: graph.js and defence.js load before this file, so
   NETWORK and CONTROLS are available for sanitising ids.
   ===================================================================== */
const Store = (function () {
  'use strict';

  const KEY = 'capo-state-v1';
  const SESSION_KEY = 'capo-session-v1';
  const DEFAULTS = { start: 'lap1', target: 'db', hardened: [], sensors: [], controls: [] };
  const NODE_IDS = new Set(NETWORK.nodes.map((n) => n.id));
  const CONTROL_IDS = new Set(CONTROLS.map((c) => c.id));

  /* The first page load in a tab starts a new session: wipe the previous
     session's defences. sessionStorage survives reloads and page changes
     but not closing the tab or the browser. If storage is blocked we do
     nothing rather than risk clearing state on every page. */
  (function startSession() {
    try {
      if (!sessionStorage.getItem(SESSION_KEY)) {
        sessionStorage.setItem(SESSION_KEY, '1');
        localStorage.removeItem(KEY);
      }
    } catch (e) { /* storage blocked: leave saved state alone */ }
  })();

  function fromURL() {
    const q = new URLSearchParams(location.search);
    const s = {};
    ['start', 'target'].forEach((k) => { const v = q.get(k); if (v) s[k] = v; });
    ['hardened', 'sensors', 'controls'].forEach((k) => {
      const v = q.get(k === 'hardened' ? 'harden' : k);
      if (v !== null) s[k] = v.split(',').filter(Boolean);
    });
    return s;
  }

  function fromLS() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }

  /* merge + sanitise: unknown machine or measure ids are dropped */
  function load() {
    const s = Object.assign({}, DEFAULTS, fromLS(), fromURL());
    if (!NODE_IDS.has(s.start)) s.start = DEFAULTS.start;
    if (!NODE_IDS.has(s.target)) s.target = DEFAULTS.target;
    if (s.start === s.target) s.target = s.target === DEFAULTS.target ? DEFAULTS.start : DEFAULTS.target;
    ['hardened', 'sensors'].forEach((k) => {
      s[k] = [...new Set(s[k] || [])].filter((id) => NODE_IDS.has(id) && id !== s.start && id !== s.target);
    });
    s.controls = [...new Set(s.controls || [])].filter((id) => CONTROL_IDS.has(id));
    return s;
  }

  function save(s) {
    const clean = {
      start: NODE_IDS.has(s.start) ? s.start : DEFAULTS.start,
      target: NODE_IDS.has(s.target) ? s.target : DEFAULTS.target,
      hardened: [...new Set(s.hardened || [])].filter((id) => NODE_IDS.has(id)),
      sensors: [...new Set(s.sensors || [])].filter((id) => NODE_IDS.has(id)),
      controls: [...new Set(s.controls || [])].filter((id) => CONTROL_IDS.has(id)),
    };
    try { localStorage.setItem(KEY, JSON.stringify(clean)); } catch (e) { /* file:// or private mode: URL still carries it */ }
    try {
      const q = new URLSearchParams();
      if (clean.start !== DEFAULTS.start) q.set('start', clean.start);
      if (clean.target !== DEFAULTS.target) q.set('target', clean.target);
      if (clean.hardened.length) q.set('harden', clean.hardened.join(','));
      if (clean.sensors.length) q.set('sensors', clean.sensors.join(','));
      if (clean.controls.length) q.set('controls', clean.controls.join(','));
      const qs = q.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    } catch (e) { /* some file:// setups refuse replaceState: page state still works */ }
  }

  function reset() {
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing stored */ }
  }

  return { load, save, reset, DEFAULTS };
})();
