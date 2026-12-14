# Changelog

One entry per release. Each release carries a git tag of the same number, and
the app shows its own version next to the name in the top left: click it to see
this list inside the app.

## v6.0 - a thread that travels as a link

- **Share packs the whole thread into one URL**: messages, replies, cells,
  documents and where each slider was left. Nothing is uploaded, there is no
  account, and the page served by Pages is still the whole program. Results,
  pinned values and chart samples are recomputed on the other side rather than
  carried, so a chart costs almost nothing in the link.
- **Opening a shared link** adds it as its own copy, tagged `link`, with a banner
  naming who sent it. Your own threads are untouched. Reply, add cells, drag the
  sliders, then Share again: the new link carries what you added. The sender's
  messages arrive under the sender's name, not as "You".
- **Length is measured, not hoped for.** The panel says how long the link is; past
  about 12,000 characters it offers no link at all and says what is in the thread
  and what to drop, instead of handing back one that a chat app will cut. A link
  that arrives cut off is reported as cut off.
- **On a phone**, Copy link uses the clipboard where it is allowed and otherwise
  selects the whole link to copy from the menu, and a shared link opens at phone
  width.

## v5.0 - sliders, charts that move, a version you can see

- **A value can be driven by a slider.** `step = 8 nm slider 6..10 nm` gives the
  cell a handle. Dragging it recomputes every cell, chart, document and
  cross-thread reference that uses the name, while you drag, with no reload, and
  the handle stays where you left it. The thread "Drag the trap stiffness and
  watch everything follow" is the ten-second version.
- **Charts zoom, pan and read out.** Wheel or the `-` and `+` buttons to zoom,
  drag to pan, hover or touch to read a point as `x = ... y = ...` in the
  chart's own units, `reset` to put it back. A zoomed chart is still zoomed
  after a reload.
- **The app carries its version**, this file carries a line per release, and
  every release is tagged in git.

## v4.0 - errors, fits, solving, LaTeX out

- Measured values carry their errors: `1.234(5) mm`, through `+ - * /`, powers,
  `sqrt sin cos exp ln` and `->` conversions.
- `/fit exp`, `/fit gauss` and `/fit power` report every parameter with its
  uncertainty and draw the curve through the points.
- `solve()` solves one equation in one unknown, names whether it went exact or
  numerical, and checks its roots back against the equation.
- A LaTeX button on every calculation, chart and data block.

## v3.0 - matrices, calculus, data, a palette and a help panel

- Matrices with determinant and eigenvalues, `diff()` and `int()`, a pasted
  column summarised with a line through it.
- A symbol palette for the phone, a help panel generated from one table, and the
  written reference in `docs/`.

## v2.0 - references, pins, documents, threads that share results

- Cell handles (`@m9`), replies pinned to the value they were about, documents
  per thread, and results pulled from another thread (`@t1.F_ceiling`).

## v1.0 - threads, cells and a message box that works things out

- Threads with LaTeX, unit-aware compute cells, and a message box that
  evaluates (`= kB * 310 K`), converts (`= 5 eV -> J`) and plots
  (`/plot sin(x) x 0..6.28`), including inside a sentence.
