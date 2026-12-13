# Labpad

A shared computational scratchpad for physics labs: threads that carry LaTeX, a compute cell that refuses to hand you a number with the wrong units, replies you can pin to the exact number they are about, documents a thread leaves behind, and results one thread can pull from another.

Static single page. No backend, no accounts, no build step.

Live: <https://twouponedownquark-alt.github.io/labpad/>

![Labpad](screenshot.png)

## What works

- **Threads and replies.** Five seeded threads, one level of replies, a new thread button.
- **LaTeX in messages.** Inline `$k_B T$` and display `$$...$$`, rendered with KaTeX.
- **Compute cells.** Unit-aware expressions evaluated in reading order, so a cell can use any name defined above it in the thread.
- **Point at one exact cell.** Every cell carries a handle (`@m9`). Any cell can use it, and it means *that* cell, even if the same name is redefined further down the thread.
- **Replies pinned to a cell.** Reply to a cell and the reply records the value it was about (`pinned to @m9 → 10.38 pN`). If that cell later changes, the reply shows both the pinned value and the current one.
- **Documents per thread.** Each thread can hold editable notes: the methods paragraph, the figure caption, the result someone comes back to. Create, edit, delete, and they survive a reload. A document can quote cells, and the quoted values stay live.
- **Results across threads.** `@t1.m9` is that exact cell in thread 1; `@t1.F_ceiling` is thread 1's current value of the name `F_ceiling`. A thread can use either without copying a number.
- **Live preview.** The composer evaluates as you type, including references.
- **Edit a cell and everything below it recomputes.**
- **Errors are shown, not swallowed.** Dimension errors, unknown references and circular references all render as a red box instead of a wrong number.
- **State persists** in `localStorage`; "Reset demo data" restores the seeded threads.
- **Works on a phone.** Below 860px the sidebar becomes a horizontal thread strip, so every thread stays reachable.

![Documents](docs.png)

A document quoting four cells. The values are not typed in; they are references, so the paragraph follows the arithmetic.

## Pointing at one cell

Cells are evaluated top to bottom, and a later definition shadows an earlier one. That is convenient until you need the number you actually argued about, six months later. So every cell has a handle, shown in its corner, and `@handle` means that cell and only that cell.

The kinesin thread ends with the case that motivates it. `step` is redefined from 8 nm to 8.2 nm to match a trap calibration:

| cell | result |
| --- | --- |
| `step = 8.2 nm` | `8.2 nm` |
| `F_ceiling_recal = dG_molecule / step` | `10.13 pN` |
| `draft_vs_recal = @m9 - F_ceiling_recal` | `253.1 fN` |

`@m9` is the cell that produced the number in the draft, so it still reads 10.38 pN even though `step` now means something else below it. The last row is the cost of the calibration, and it is a live cell rather than a sentence someone has to trust.

## Reference syntax

| written in a cell or a document | means |
| --- | --- |
| `@m9` | that cell in this thread |
| `@t1.m9` | that cell in thread `t1`, whatever happened to the name since |
| `@t1.F_ceiling` | thread `t1`'s current definition of `F_ceiling` (its last cell that defines that name) |
| `@headroom` | the current definition of `headroom` in this thread |

Clicking the `@m9` chip on a cell puts that reference in the cell box, so you never have to type a handle from memory.

A reference is substituted as a plain SI quantity, so the unit checker keeps working through it: `@m9 - 1 J` is refused for the same reason `10.38 pN - 1 J` would be. An unknown reference (`@nope`) and a reference that loops back on itself (`zz = @zz + 1`) both fail loudly instead of hanging or guessing.

![Cross-thread references](cross-thread.png)

The figure-caption thread pulling the ceiling, the recalibrated step and the original step out of the kinesin thread. The composer at the bottom resolves `@t1.m9 / 1 pN` before anything is posted.

## The unit engine (`units.js`)

About 500 lines, no dependencies. A quantity is a number in SI base units plus a dimension vector over kg, m, s, A, K, mol, cd.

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
| `F_ceiling_recal = dG_molecule / step` (step = 8.2 nm) | `10.13 pN` |
| `draft_vs_recal = @m9 - F_ceiling_recal` | `253.1 fN` |
| `F_ceiling_now = @t1.F_ceiling` (in another thread) | `10.38 pN` |
| `headroom = F_ceiling_now / 7 pN` | `1.483` |
| `step_then = @t1.m8` | `8 nm` |
| `step_now = @t1.step` | `8.2 nm` |
| `c * R * T` (c = 100 mM, R = 8.314 J/(mol K), T = 310 K) | `257.7 kPa` |
| `t_cross = L^2 / (6 * D)` (D = 10 µm^2/s, L = 1 µm) | `16.67 ms` |
| `v_max + K_M` (mol/(L·s) plus mol/L) | `cannot add M·s^-1 and M` |
| `K_M + @nope` | `unknown cell "@nope"` |

Rules worth knowing:

- **Implicit multiplication binds tighter than `/` and `*`.** `1/2 m` is `1/(2 m)`, and `1e-6 mol/(L s)` is per litre-second. Parenthesise when you mean otherwise.
- **A name defined above shadows a unit of the same spelling.** `L = 1 µm` makes `L` a length for every cell below it.
- **A reference is not a name.** `@m9` is the cell; `dG_molecule` is whatever the nearest definition above says it is.
- **Results are shown in the nearest sensible unit**, with a prefix when that helps (`10.38 pN`, `253.1 fN`, `16.67 ms`, `257.7 kPa`) and the SI base form underneath when it is a derived unit.
- **Prefixes:** Y Z E P T G M k h da d c m µ n p f a z y. An exact unit name wins over prefix plus unit, so `min` is minutes and `m` is metres.

![Dimension errors and a bad reference](units-error.png)

## Files

```
index.html     page shell
styles.css     all styling
app.js         threads, messages, cells, references, documents, localStorage
units.js       the unit-aware expression evaluator
check.js       headless-Chrome test harness (also writes the screenshots)
screenshot.png, docs.png, cross-thread.png, units-error.png, mobile.png
```

## Run it

Open `index.html` in a browser, or use the live URL. KaTeX comes from a CDN, so math rendering needs a network connection; the unit engine is local, and if KaTeX fails to load the math falls back to raw TeX rather than breaking the page.

## Tests

`node check.js` drives the page in headless Chrome over the DevTools protocol and asserts 61 things, then writes the screenshots:

- thread, message and cell counts, KaTeX nodes present, no raw-TeX fallbacks;
- every number in the table above, including the reference rows;
- `@m9` still resolving to the draft ceiling after `step` is redefined, and the 253.1 fN gap that proves it;
- the pin chip on a reply, and a reply posted through the UI recording its pin;
- the `@handle` button inserting a reference, and a typed reference evaluating in the composer;
- an unknown reference and a circular reference each rendering an error box rather than hanging;
- documents: the seeded document's live values, creating one through the UI, editing it, deleting it, and that create, edit and delete each survive a page reload;
- cross-thread references resolving in both forms (`@t1.F_ceiling` and `@t1.m8` versus `@t1.step`);
- the v1 behaviour: live preview good and bad, adding a cell, editing a cell recomputing downstream;
- at a phone viewport (390x844): the thread strip, no sideways scroll, math and values rendering, the pinned reply visible, and the documents tab working.

Point it at the deployed site instead of the local file with `LABPAD_URL=https://... node check.js`. It needs Chrome at `/usr/bin/google-chrome`.

## What this is not

- **No server.** One browser, one `localStorage`. Two people on different machines do not share a thread yet, and a document is not synced anywhere.
- **No accounts, no permissions, no presence.**
- **No job runner.** A thread cannot launch a PINN or any other computation: that needs a server, a queue, someone paying for the minutes, and isolation so a stranger's job cannot run on your machine. This version computes what a browser can compute.
- **Replies are one level deep**, not arbitrary trees.
- **No dependency graph.** A thread recomputes top to bottom, so a cell can only use names defined above it, and every edit re-runs the thread. Cross-thread references are resolved on demand and cached, with a cycle guard rather than a topological sort.
- **Not a computer algebra system.** No symbolic manipulation, no uncertainty propagation, no solving, no unit-conversion UI.
- **The demo data is placeholder.** Priya and Arjun are not real people; the physics is textbook (ΔG_ATP ≈ 50 kJ/mol, 8 nm step, D ≈ 10 µm²/s) and the numbers are sanity checks, not measurements.

## If it is worth taking further

The order that follows from how labs actually work:

1. **Shared threads.** A backend so a lab's thread is one object, not five browsers. Everything else is decoration until this exists.
2. **Permalinks to a single calculation**, so a result can be pasted into Slack or email and still resolve.
3. **Export to LaTeX or a notebook**, so the work ends up in the paper rather than in the tool.
4. **A dependency graph** instead of top-to-bottom recompute, so a long thread does not re-run everything on every keystroke.
5. **Job submission** for real compute, once a lab would pay for the minutes.
