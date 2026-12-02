/* =====================================================================
   graph.js — the simulated company network
   ---------------------------------------------------------------------
   SIMULATION ONLY. Nothing here touches a real computer. Every number
   is made up to model how an attacker *could* move inside a company.

   Each MACHINE (node) has:
     cost  = how expensive it is for the defender to harden/patch it
             (used by the IPS lockdown = min vertex cut)

   Each CONNECTION (edge, attacker moves from -> to) has:
     p     = chance the exploit works (0..1)
     noise = how loud it is (1 = quiet, 5 = very loud) -> stealth DP
     tech  = the MITRE ATT&CK technique this step represents
   ===================================================================== */

const TIERS = [
  { name: 'Internet',   x0: 0,   x1: 140 },
  { name: 'DMZ',        x0: 140, x1: 300 },
  { name: 'Office LAN', x0: 300, x1: 480 },
  { name: 'Servers',    x0: 480, x1: 660 },
  { name: 'Back end',   x0: 660, x1: 830 },
  { name: 'Data',       x0: 830, x1: 1000 },
];

const NETWORK = {
  nodes: [
    { id: 'inet', label: 'Internet', abbr: 'NET',          tier: 0, cost: 99, x: 70,  y: 310 },

    { id: 'web',  label: 'Web Server', abbr: 'WEB',        tier: 1, cost: 5,  x: 220, y: 160 },
    { id: 'mail', label: 'Mail Server', abbr: 'MX',       tier: 1, cost: 3,  x: 220, y: 310 },
    { id: 'vpn',  label: 'VPN Gateway', abbr: 'VPN',       tier: 1, cost: 4,  x: 220, y: 460 },

    { id: 'prn',  label: 'Printer', abbr: 'PRN',           tier: 2, cost: 1,  x: 390, y: 110 },
    { id: 'lap1', label: 'Sales Laptop', abbr: 'SL',      tier: 2, cost: 1,  x: 390, y: 235 },
    { id: 'lap2', label: 'HR Laptop', abbr: 'HR',         tier: 2, cost: 1,  x: 390, y: 360 },
    { id: 'dev',  label: 'Dev Workstation', abbr: 'DEV',   tier: 2, cost: 2,  x: 390, y: 490 },

    { id: 'file', label: 'File Server', abbr: 'FS',       tier: 3, cost: 4,  x: 570, y: 130 },
    { id: 'dc',   label: 'Domain Controller', abbr: 'DC', tier: 3, cost: 8,  x: 570, y: 280 },
    { id: 'jump', label: 'Jump Host', abbr: 'JMP',         tier: 3, cost: 3,  x: 570, y: 420 },
    { id: 'git',  label: 'Git Server', abbr: 'GIT',        tier: 3, cost: 2,  x: 570, y: 545 },

    { id: 'bak',  label: 'Backup Server', abbr: 'BAK',     tier: 4, cost: 3,  x: 745, y: 120 },
    { id: 'app',  label: 'App Server', abbr: 'APP',        tier: 4, cost: 5,  x: 745, y: 270 },
    { id: 'api',  label: 'API Gateway', abbr: 'API',       tier: 4, cost: 4,  x: 745, y: 390 },
    { id: 'ci',   label: 'CI/CD Server', abbr: 'CI',      tier: 4, cost: 4,  x: 745, y: 520 },

    { id: 'db',   label: 'Customer DB', abbr: 'DB',       tier: 5, cost: 10, x: 915, y: 250, crown: true },
    { id: 'pay',  label: 'Payroll DB', abbr: 'PAY',        tier: 5, cost: 10, x: 915, y: 430, crown: true },
  ],

  edges: [
    // ---- from the Internet
    { from: 'inet', to: 'mail', p: 0.90, noise: 1, tech: 'T1566 Phishing email delivered' },
    { from: 'inet', to: 'web',  p: 0.35, noise: 3, tech: 'T1190 Exploit Public-Facing Application' },
    { from: 'inet', to: 'vpn',  p: 0.20, noise: 1, tech: 'T1078 Valid Accounts (leaked VPN password)' },

    // ---- DMZ
    { from: 'mail', to: 'lap1', p: 0.30, noise: 1, tech: 'T1204 User Execution (opens attachment)' },
    { from: 'mail', to: 'lap2', p: 0.25, noise: 1, tech: 'T1204 User Execution (opens attachment)' },
    { from: 'web',  to: 'app',  p: 0.40, noise: 3, tech: 'T1210 Exploitation of Remote Services', bend: -20 },
    { from: 'web',  to: 'api',  p: 0.45, noise: 3, tech: 'T1190 Exploit Public-Facing Application', bend: 110 },
    { from: 'vpn',  to: 'jump', p: 0.50, noise: 1, tech: 'T1078 Valid Accounts' },
    { from: 'vpn',  to: 'dev',  p: 0.40, noise: 2, tech: 'T1021 Remote Services (RDP)' },

    // ---- Office LAN
    { from: 'lap1', to: 'prn',  p: 0.80, noise: 1, tech: 'T1210 Exploitation of Remote Services' },
    { from: 'lap1', to: 'lap2', p: 0.50, noise: 2, tech: 'T1534 Internal Spearphishing' },
    { from: 'lap1', to: 'file', p: 0.70, noise: 2, tech: 'T1021 Remote Services (SMB share)' },
    { from: 'lap1', to: 'dc',   p: 0.08, noise: 5, tech: 'T1110 Brute Force' },
    { from: 'prn',  to: 'file', p: 0.35, noise: 2, tech: 'T1570 Lateral Tool Transfer' },
    { from: 'lap2', to: 'dc',   p: 0.55, noise: 3, tech: 'T1003 OS Credential Dumping' },
    { from: 'lap2', to: 'app',  p: 0.50, noise: 1, tech: 'T1078 Valid Accounts (HR portal login)', bend: 30 },
    { from: 'lap2', to: 'file', p: 0.60, noise: 2, tech: 'T1021 Remote Services (SMB share)' },
    { from: 'dev',  to: 'git',  p: 0.70, noise: 1, tech: 'T1078 Valid Accounts (saved Git token)' },
    { from: 'dev',  to: 'jump', p: 0.45, noise: 2, tech: 'T1021 Remote Services (SSH)' },

    // ---- Servers
    { from: 'file', to: 'bak',  p: 0.35, noise: 2, tech: 'T1552 Unsecured Credentials (script with password)' },
    { from: 'file', to: 'dc',   p: 0.60, noise: 3, tech: 'T1550 Use Alternate Authentication Material (pass-the-hash)' },
    { from: 'dc',   to: 'bak',  p: 0.85, noise: 1, tech: 'T1078 Valid Accounts (domain admin)' },
    { from: 'dc',   to: 'db',   p: 0.75, noise: 2, tech: 'T1078 Valid Accounts (domain admin)', bend: -80 },
    { from: 'dc',   to: 'pay',  p: 0.70, noise: 2, tech: 'T1078 Valid Accounts (domain admin)', bend: -30 },
    { from: 'jump', to: 'dc',   p: 0.40, noise: 3, tech: 'T1550 Use Alternate Authentication Material' },
    { from: 'jump', to: 'db',   p: 0.30, noise: 2, tech: 'T1021 Remote Services (SSH)' },
    { from: 'git',  to: 'ci',   p: 0.60, noise: 2, tech: 'T1195 Supply Chain Compromise' },

    // ---- Back end
    { from: 'ci',   to: 'app',  p: 0.70, noise: 2, tech: 'T1195 Supply Chain Compromise (malicious build)', bend: 90 },
    { from: 'ci',   to: 'api',  p: 0.55, noise: 2, tech: 'T1195 Supply Chain Compromise (malicious build)' },
    { from: 'api',  to: 'app',  p: 0.40, noise: 3, tech: 'T1210 Exploitation of Remote Services' },
    { from: 'app',  to: 'db',   p: 0.65, noise: 2, tech: 'T1552 Unsecured Credentials (DB password in config)' },
    { from: 'app',  to: 'pay',  p: 0.40, noise: 2, tech: 'T1552 Unsecured Credentials' },
    { from: 'api',  to: 'db',   p: 0.35, noise: 4, tech: 'T1190 Exploit Public-Facing Application (SQL injection)' },
    { from: 'bak',  to: 'db',   p: 0.45, noise: 1, tech: 'T1552 Unsecured Credentials (backup restore key)' },
    { from: 'bak',  to: 'pay',  p: 0.45, noise: 1, tech: 'T1552 Unsecured Credentials (backup restore key)' },
  ],
};

/* Build an adjacency-list graph from the raw data.
   Edge weight w = -ln(p): multiplying chances becomes adding weights,
   and because p <= 1, w >= 0, so Dijkstra is still valid. */
function buildGraph(data) {
  const nodes = data.nodes.map((n) => ({ ...n }));
  const byId = {};
  nodes.forEach((n, i) => { n.index = i; byId[n.id] = n; });

  const adj = {};
  const radj = {};
  nodes.forEach((n) => { adj[n.id] = []; radj[n.id] = []; });

  const edges = data.edges.map((e, i) => {
    const edge = { ...e, id: i, w: -Math.log(e.p) };
    adj[e.from].push(edge);
    radj[e.to].push(edge);
    return edge;
  });

  return { nodes, byId, adj, radj, edges };
}

if (typeof module !== 'undefined') module.exports = { NETWORK, TIERS, buildGraph };
