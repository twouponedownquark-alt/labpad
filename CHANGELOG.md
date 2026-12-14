# Changelog

One entry per release. Each release carries a git tag of the same number, and
the app shows its own version next to the name in the top left: click it to see
this list inside the app.

## v7.0 - a thread that is live

- **Make live publishes the thread as one row on a server.** The Share panel
  writes the thread to a Postgres table, gives it a short id and puts a link like
  `#t=abc123` in the address bar. Whoever opens that link subscribes to the same
  row, so a message, a cell or a slider position posted on one side appears on
  the other within a second or two, with no reload.
- **Two people writing at once cannot lose a message.** A write is a
  compare-and-swap on the row's version; when it loses, the page reads the other
  version, merges it by message id and writes the merged thread on top. New items
  carry the writing browser's tag in their id, so the tenth message from two
  people is two messages, not one.
- **A drag writes once.** Changes are debounced, so dragging a slider for three
  seconds posts one update, not sixty.
- **Offline is a state, not a failure.** With the server unreachable the thread
  says it is offline, keeps every change in this browser, and retries with a
  backoff and on the browser's `online` event. The rest of the page is unchanged.
- **A line of numbers is a column.** `1,2,3,4,5` used to post as prose, because
  a data block wanted three lines of one value each. One line whose items all
  parse as numbers is now a one-column block with its mean, spread and median,
  and the caption says it read the line as a column rather than a row. Several
  lines of two values keep their meaning: two columns, with a line through them.
- **The v6 link is still there.** A live thread can still be shared as a snapshot
  link, and a snapshot link still opens with no server at all.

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
