# Labpad

A shared computational scratchpad for physics labs: threads that carry LaTeX, and a compute cell that refuses to hand you a number with the wrong units.

Static single page. No backend, no accounts, no build step. Open `index.html`.

![Labpad](screenshot.png)

## The claim this MVP tests

The pitch is a place where a lab's derivations and sanity-check calculations live next to the conversation that produced them, instead of in screenshots of iPad notes and unshared notebooks. The cheapest version of that claim is this: if a thread can compute, and the compute rejects dimensional nonsense, the thread becomes the record of *why* a number was chosen.

So the MVP is deliberately small. It tests whether a thread with live cells feels useful in the first ten seconds, using one worked biophysics example (why a kinesin stall force computed from ATP free energy is a ceiling, not a prediction) that is loaded when you open the page.

## What works

- **Threads and replies.** Four seeded threads, one level of replies, a new thread button.
- **LaTeX in messages.** Inline `$k_B T$` and display `$$...$$`, rendered with KaTeX.
- **Compute cells.** Unit-aware expressions evaluated in reading order, so a cell can use any name defined above it in the thread.
- **Live preview.** The composer evaluates as you type, before you post.
- **Edit a cell and everything below it recomputes.** Change `k_B` and every downstream result updates.
- **Dimension errors are shown, not swallowed.**
- **State persists** in `localStorage`; "Reset demo data" restores the seeded threads.
- **Works on a phone.** Below 860px the sidebar becomes a horizontal thread strip, so every thread stays reachable. Open the Pages URL on a phone to try it.

![Dimension errors](units-error.png)

On a phone (390x844):

<img src="mobile.png" alt="Labpad on a phone" width="320">

## The unit engine (`units.js`)

About 450 lines, no dependencies. A quantity is a number in SI base units plus a dimension vector over kg, m, s, A, K, mol, cd.

Supported: `+ - * / ^`, parentheses, implicit multiplication, SI prefixes on any unit, around forty units (`J N Pa W C V ohm F L M Da eV cal bar atm Torr Å min h day`), `sqrt exp ln log10 sin cos tan abs`, the constants `pi` and `N_A`, and `name = expr` definitions.

Real output from the seeded threads:

| cell | result |
| --- | --- |
| `kT = k_B * T` (k_B = 1.380649e-23 J/K, T = 310 K) | `4.28e-21 J` |
| `dG_ATP = 50 kJ/mol` | `50 kJ·mol^-1` |
| `dG_molecule = dG_ATP / N_A` | `8.303e-20 J` |
| `dG_in_kT = dG_molecule / kT` | `19.4` |
| `F_ceiling = dG_molecule / step` (step = 8 nm) | `10.38 pN` |
| `efficiency = (7 pN * step) / dG_molecule` | `0.6745` |
| `c * R * T` (c = 100 mM, R = 8.314 J/(mol K), T = 310 K) | `257.7 kPa` |
| `t_cross = L^2 / (6 * D)` (D = 10 µm^2/s, L = 1 µm) | `16.67 ms` |
| `v_max + K_M` (mol/(L·s) plus mol/L) | `cannot add M·s^-1 and M` |

Rules worth knowing:

- **Implicit multiplication binds tighter than `/` and `*`.** `1/2 m` is `1/(2 m)`, and `1e-6 mol/(L s)` is per litre-second. Parenthesise when you mean otherwise.
- **A name defined above shadows a unit of the same spelling.** `L = 1 µm` makes `L` a length for every cell below it.
- **Results are shown in the nearest sensible unit**, with a prefix when that helps (`10.38 pN`, `16.67 ms`, `257.7 kPa`) and the SI base form underneath (`1.038e-11 kg·m·s^-2`).
- **Prefixes:** Y Z E P T G M k h da d c m µ n p f a z y. An exact unit name wins over prefix plus unit, so `min` is minutes and `m` is metres.

## Files

```
index.html     page shell
styles.css     all styling
app.js         threads, messages, rendering, editing, localStorage
units.js       the unit-aware expression evaluator
check.js       headless-Chrome test harness (also writes the two screenshots)
screenshot.png, units-error.png, mobile.png
```

## Run it

Open `index.html` in a browser. KaTeX comes from a CDN, so math rendering needs a network connection; the unit engine is local, and if KaTeX fails to load the math falls back to raw TeX rather than breaking the page.

## Tests

`node check.js` drives the page in headless Chrome over the DevTools protocol and asserts 27 things: thread and message counts, KaTeX nodes present, every number in the table above, the dimension error, the live preview (good and bad expressions), adding a cell through the UI, replying through the UI, and that editing a cell recomputes downstream results. It then reloads at a phone viewport (390x844) and checks the thread strip, that nothing scrolls sideways, and that math and values still render. It needs Chrome at `/usr/bin/google-chrome` and writes all three screenshots.

## What this is not

- **No server.** One browser, one `localStorage`. Nothing is shared between people yet.
- **No accounts, no permissions, no presence.**
- **Replies are one level deep**, not arbitrary trees.
- **No dependency graph.** A thread recomputes top to bottom, so a cell can only use names defined above it, and every edit re-runs the whole thread.
- **Not a computer algebra system.** No symbolic manipulation, no uncertainty propagation, no solving, no unit-conversion UI (it picks the display unit for you).
- **The demo data is placeholder.** Priya and Arjun are not real people; the physics is textbook (ΔG_ATP ≈ 50 kJ/mol, 8 nm step, D ≈ 10 µm²/s) and the numbers are sanity checks, not measurements.

## If it is worth taking further

A live URL needs one decision: make the repo public and turn on GitHub Pages, or use a host account (Netlify, Vercel, Cloudflare Pages). After that, the real work is the part this version skips: threads shared between people (a backend), a dependency graph instead of top-to-bottom recompute, and cells that can point at a run of data rather than a typed number.
