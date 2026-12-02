/* =====================================================================
   util.js — small shared helpers
   ===================================================================== */
const U = {
  $: (sel, root) => (root || document).querySelector(sel),
  $$: (sel, root) => Array.from((root || document).querySelectorAll(sel)),
  pct: (x, d = 1) => (x * 100).toFixed(d) + '%',
  esc: (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  wait: (ms) => new Promise((r) => setTimeout(r, U.reduceMotion ? 0 : ms)),
};
