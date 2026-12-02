# Cyber Attack Path Optimizer

Cyber Attack Path Optimizer is an interactive network defence simulator. It uses a fictional company network to show how graph algorithms can map potential breach paths, evaluate security controls, and estimate how those controls change breach risk.

- **Analyse exposure** with reachability, most probable path, and noise-budget analysis.
- **Plan defences** by comparing security measures, sensor placement, and containment options.
- **Measure impact** with Monte Carlo simulation and export a printable defence report.
- **Explore the algorithms** through benchmarks and correctness checks in the algorithm lab.

All network hosts and probabilities are simulated. The app runs entirely in your browser and works offline.

## Quick start

Open `index.html` in Chrome, Safari, or Edge. The app requires no installation or local server.

Start on **Overview**, then open **Attack paths** to explore the default scenario. Apply measures on **Prevent** and open **Simulation & report** to compare breach estimates and print the defence plan.

Scenario changes persist across pages and reloads in the same tab. Use **Reset scenario** on Overview to start over or **Clear defences** in the top bar to remove the applied controls. You can also open a predefined scenario with a URL such as `index.html?controls=mfa,vault&harden=dc`.

## Application pages

| Page | File | What it answers |
|---|---|---|
| Overview | `index.html` | Posture at a glance: breach chance, the attacker's best route, blast radius, the network by zone, and the live defence ledger. |
| Attack paths | `paths.html` | Which machines are in danger (BFS), the most likely route (Dijkstra), the quiet route (DP). |
| Prevent | `prevent.html` | Which security measures stop it (branch & bound vs greedy) — plus the full 12-measure catalogue. |
| Block | `block.html` | The cheapest lockdown (max-flow min-cut) and Red vs Blue. |
| Detect | `detect.html` | Few IDS sensors, where do they go (maximum coverage, NP-hard, ILP). |
| Respond | `respond.html` | An alarm went off — the containment playbook (min-cut). |
| Simulation & report | `report.html` | 10,000 simulated attacks and the printable defence plan. |
| Algorithm lab | `lab.html` | Compare algorithms, benchmark vs Big-O, correctness vs brute force. |

## Project structure

| File | What it holds |
|---|---|
| `js/graph.js` | The network: 18 machines, 35 attack steps. Each step has a chance `p`, a noise level and a real MITRE ATT&CK technique. Each machine has a hardening cost. |
| `js/algorithms.js` | Attack-side algorithms: BFS, Dijkstra, DP, max-flow min-cut, backtracking, IDS placement, Monte Carlo, benchmark, self-check. |
| `js/defence.js` | **Defence system:** 12 security measures named after MITRE ATT&CK mitigations, the measures optimiser, the response playbook. |
| `js/visualizer.js` | Draws the SVG map and paints the results. |
| `js/store.js` | Shared state (scenario, hardened machines, sensors, measures) that carries across pages in the tab: URL parameters + browser storage, reset when a new session starts. |
| `js/shell.js` | The app frame every page shares: sidebar, topbar, live risk chips, scenario posture. |
| `js/workbench.js` | Shared machinery for the map pages: overlays, animations, result panels, click tools. |
| `js/pages/*.js` | One controller per page. |
| `assets/*.css` | The design system: tokens, shell, components, motion, map, print. |
| `_legacy/` | The original single-page app, kept for reference. |

## Guided demo (about 8 minutes)

Default setup: the **Sales Laptop** was phished, and the attacker wants the **Customer DB**. Each question now lives on its own page — walk the sidebar in order.

### Predict the attack
| # | Question | Algorithm | Unit | What to say |
|---|---|---|---|---|
| 1 | Which machines are in danger? | BFS with a hop limit, O(V+E) | I | "BFS spreads ring by ring, like ink on paper." |
| 2 | Most likely way in? | Dijkstra on −ln(p), O((V+E) log V) | IV | "Chances multiply, Dijkstra adds. −ln turns multiply into add, and it's never negative." The fewest-hops route works 6%, Dijkstra's route works 31.5%. |
| 3 | Quiet attacker? | DP over (machine, noise used), O(B·E) | III, VI | "Like knapsack: the noise budget is the bag." The route changes completely at budget 5. |

### Evaluate defensive controls
| # | Question | Algorithm | Unit | What to say |
|---|---|---|---|---|
| 4 | **Which security measures stop it?** (prevent) | Choosing measures within a budget, like 0/1 knapsack but the measures interact. Exact branch & bound vs greedy (risk drop per cost). Dijkstra scores each plan. | III, IV | Budget 12: **MFA + secrets vault + DB allow-list** cut the best route from 31.5% to **0.61%**. **Greedy loses** and only gets to 1.63%. The table shows which measure fixes each step of the predicted route. Press *Apply these measures* and the chances on the map drop (blue labels). |
| 5 | Cheapest lockdown? (IPS / block) | Max-flow / min vertex cut with node splitting, Edmonds-Karp O(V·E²) | V | Harden HR Laptop + Domain Controller + Backup Server, cost 12. **Proof:** max-flow = 12 = cut cost. Then *Play Red vs Blue*. |
| 6 | Few IDS sensors, where? (detect) | Backtracking lists routes, then greedy vs exact branch & bound. Maximum Coverage is NP-hard, with an ILP model. | IV, VI | Greedy watches 90.6% of routes, exact 94.5%. |
| 7 | **An alarm went off. Now what?** (respond) | Min vertex cut from the alarmed machine + Dijkstra for its next likely route | V, IV | Alarm on the File Server: 1) quarantine it, 2) check Domain Controller and Backup Server, 3) isolate DC + Backup (cheapest cut to the DB), 4) reset credentials and rotate secrets. |

### Measure the results
| # | Question | Algorithm | Unit | What to say |
|---|---|---|---|---|
| 8 | Breach chance now? | Monte Carlo, 10,000 runs | II | "Exact is #P-hard (2³⁵ combinations), so we roll dice." |
| 9 | **Full defence plan** | All of the above in one click | I–VI | Breach chance **65% → 0.2%** (95% margin: ±0.9 points at 65%, ±0.08 at 0.2%). The IDS catches about 90% of the attacks that get past prevention. *Print or save as PDF* gives a 2-page defence report with the map. |

**Behind the scenes:** *Compare algorithms* (six methods, one question), *Benchmark* (measured time vs Big-O on 250 to 8,000 machines), *Check correctness* (10 checks against brute force, all passing).

**Click tools** above the map: choose *Harden (IPS)* or *Add sensor (IDS)* and click machines. The attacker re-routes live.

**Resize the layout** on any map page: drag the divider between the map and the question panel to give either side more room. Double-click it (or press Enter) to reset. The width is remembered, so narrow laptops, projectors and wide monitors all work without a fixed breakpoint.

## The 12 security measures (js/defence.js)

Each one multiplies the chance of every attack step it covers by a factor. For example, MFA makes stolen-password steps work only a quarter as often.

| Measure | MITRE mitigation | Cost | Weakens |
|---|---|---|---|
| Phishing training + attachment sandbox | M1017, M1049 | 2 | Phishing, user execution |
| Multi-factor authentication | M1032 | 5 | Valid accounts, remote logins |
| Account lockout + strong passwords | M1036, M1027 | 1 | Brute force |
| Patch public apps + WAF | M1051, M1050 | 4 | Public-facing exploits, SQL injection |
| Monthly patching + vulnerability scans | M1051, M1016 | 3 | Exploiting internal services |
| Separate office LAN from servers | M1030, M1035 | 5 | Office → server lateral movement |
| Protect stored credentials | M1043, M1026 | 4 | Credential dumping, pass-the-hash |
| Secrets vault | M1022, M1047 | 3 | Passwords in scripts and configs |
| Tiered admin accounts | M1026 | 6 | Domain admin abuse |
| Signed builds + locked CI/CD | M1045, M1013 | 3 | Supply chain |
| DB allow-list (only App Server) | M1035, M1037 | 4 | Direct database access |
| Isolated backups | M1053, M1026 | 2 | Backup server abuse |

## Syllabus coverage

| Unit | Where |
|---|---|
| I: complexity, BFS/DFS, correctness | Blast radius, benchmark, self-check vs brute force |
| II: randomness | Monte Carlo breach simulation with a 95% error margin |
| III: dynamic programming | Quiet-attacker DP; knapsack view of choosing measures |
| IV: greedy, backtracking | Dijkstra, greedy measures and greedy sensors (both shown losing), branch & bound |
| V: network flow | IPS lockdown, response containment (min vertex cut), Menger |
| VI: NP-completeness, ILP | Sensor placement = Maximum Coverage (NP-hard), ILP model, constrained shortest path |

## Likely viva questions

**How does the project turn prediction into defence?** Dijkstra and the DP predict the routes. Every route step has a technique, and each technique has security measures that weaken it. The optimiser picks the measures that most lower the attacker's best route for the budget. Then IDS placement covers what's left, the min-cut playbook says what to isolate when an alarm fires, and Monte Carlo proves the drop from 65% to 0.2%.

**Why isn't choosing measures just knapsack?** In knapsack each item's value is fixed and values add up. Here measures interact: two measures on the same step multiply together, and once one route is blocked the attacker switches to the next one. So we can't use the knapsack DP table. We search the sets exactly with branch & bound, and use greedy as the fast approximation.

**What is the bound in that branch & bound?** Measures only ever lower chances, so the lowest risk a branch can reach is "apply every remaining affordable measure". If even that isn't better than the best plan found so far, skip the branch. At budget 12 it scores 135 of 407 affordable plans.

**Why does greedy lose?** It takes the best value-for-cost measure each time, the fractional-knapsack rule. That works when items are independent and divisible, but here they are neither. At budget 12 greedy picks MFA, phishing training, the DB allow-list and lockout and reaches 1.63%. The exact plan swaps training and lockout for the secrets vault and reaches 0.61%.

**How is the response containment computed?** It is a min vertex cut from the alarmed machine to the target. The alarmed machine is the source, so it's never in the cut, and the plan still works if the attacker already moved on. Example: an alarm on the File Server means isolating the Domain Controller and Backup Server (cost 11).

**Why −ln(p)?** We need the largest product of chances, and ln(a·b) = ln a + ln b. Because p ≤ 1, −ln p ≥ 0, so there are no negative edges and Dijkstra stays valid.

**How do you know the lockdown is optimal?** By the max-flow min-cut theorem: our cut costs exactly the max-flow (12 = 12). The brute-force check over 65,536 sets agrees.

**Why Monte Carlo?** The exact breach chance sums over 2³⁵ success/fail combinations (#P-hard). At 10,000 samples the 95% margin is ±0.9 points at 65%, and ±0.08 at 0.2%.

## Team split (4 people)

Each person owns one main algorithm, one or two syllabus units, their own pages in the app, and their own lines on the **Check correctness** page as proof that their algorithm is right.

| Person | Main algorithm | Supporting | Units | Pages they demo |
|---|---|---|---|---|
| 1. Predict | Dijkstra | BFS, algorithm lab | I, IV | Overview, Attack paths (Blast radius, Most likely route), Algorithm lab |
| 2. Budgets | Dynamic programming | Branch & bound vs greedy | III, IV | Attack paths (Quiet attacker), Prevent |
| 3. Network flow | Ford-Fulkerson (max-flow min-cut) | Node splitting, Red vs Blue | V | Block, Respond |
| 4. Hard problems | Maximum coverage (NP-hard) + ILP | Backtracking, Monte Carlo | II, VI | Detect, Simulation & report |

### 1. Predict — Dijkstra
**Code:** `graph.js`; in `algorithms.js`: `blastRadius`, `dijkstra`, `bfsPath`, `greedyPath`, `benchmark`, `selfCheck`; `pages/overview.js`, `pages/paths.js`, `pages/lab.js`
**Key line:** "A route only works if every step works, so chances multiply. Dijkstra only adds. Taking −ln(p) turns multiply into add, and it's never negative, so Dijkstra stays correct." Best route is 31.5%; the fewest-hops route is only 6%.
**Complexity:** Dijkstra O((V+E) log V), BFS O(V+E)
**Likely question:** Why is Dijkstra correct? All weights are ≥ 0, so once a machine is taken off the heap with the smallest distance, no later route can reach it more cheaply.
**Proof on screen:** Dijkstra = exhaustive search and the benchmark chart (measured time vs Big-O)

### 2. Budgets — DP + branch & bound
**Code:** `quietPathDP` in `algorithms.js`; `CONTROLS`, `withControls`, `Defence.optimise` in `defence.js`; `pages/prevent.js`, quiet tab of `pages/paths.js`
**Key line (DP):** "The noise budget is like the knapsack bag. dp[b][v] = best chance of reaching machine v using exactly b noise." With budget 5 the route changes completely.
**Key line (Prevent):** "Picking security measures within a budget looks like 0/1 knapsack, but the measures interact, so we use branch & bound." Budget 12 gives 0.61%; greedy only reaches 1.63%.
**Complexity:** DP O(B·E), which is pseudo-polynomial. Branch & bound is O(2^m) in the worst case.
**Likely question:** Is your DP polynomial? No. It depends on the value of B, not its size in bits, just like knapsack.
**Proof on screen:** Quiet DP = Dijkstra, Best measures = brute force (3 checks)

### 3. Network flow — Ford-Fulkerson
**Code:** `minVertexCut`, `bruteForceMinCut` in `algorithms.js`; `Defence.respond` in `defence.js`; `pages/block.js`, `pages/respond.js`
**Key line:** "Each machine is split into in → out, with capacity equal to its hardening cost. Max-flow = 12 = min-cut, so no cheaper lockdown exists." There are 3 completely separate attack routes, so at least 3 machines must be hardened (Menger's theorem).
**Respond:** "When an alarm fires, the same min-cut, started from the alarmed machine, tells us what to isolate."
**Complexity:** Edmonds-Karp O(V·E²)
**Likely question:** How do you get the cut from the flow? Run BFS on the residual graph from the start. A machine is in the cut if its "in" side is reachable but its "out" side isn't.
**Proof on screen:** Min-cut = brute force over all 65,536 sets, Max-flow = cut cost, Cut makes the target unreachable

### 4. Hard problems + randomness — NP-hard + Monte Carlo
**Code:** `enumeratePaths`, `idsGreedy`, `idsOptimal`, `monteCarlo` in `algorithms.js`; `pages/detect.js`, `pages/report.js`
**Key line (IDS):** "Backtracking lists the attack routes. Watching the most routes with only k sensors is Maximum Coverage, which is NP-hard." Greedy gets 90.6%, exact gets 94.5%. Also show the ILP model.
**Key line (Monte Carlo):** "The exact breach chance needs 2³⁵ combinations, so we run 10,000 random attacks instead." Final result: 65% → 0.2%, with a 95% margin of ±0.9 points at 65% and ±0.08 at 0.2%.
**Complexity:** Exact search O(C(n,k)), greedy O(k·n·P), Monte Carlo O(trials·(V+E))
**Likely question:** Why is the branch & bound bound valid? Diminishing returns: adding r more sensors can gain at most the r biggest single gains still left.
**Proof on screen:** IDS branch & bound = brute force, and Monte Carlo's 95% error margin

**Demo order (~2 min each):** Person 1 → Person 2 → Person 3 (Block, Red vs Blue) → Person 4 (Detect) → Person 3 (Respond: "when Person 4's sensor fires, my min-cut contains it") → Person 4 ends on the defence plan report. That handoff shows ma'am that each part feeds the next.
