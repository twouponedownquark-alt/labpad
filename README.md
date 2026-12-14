# Labpad

A shared computational scratchpad for physics labs: a message box that evaluates, plots, converts, differentiates, integrates, summarises a pasted column of numbers and draws a matrix, a compute cell that refuses to hand you a number with the wrong units, threads that carry LaTeX, replies you can pin to the exact number they are about, documents a thread leaves behind, and results one thread can pull from another.

A thread can also travel as a link: the whole conversation is packed into the
URL, so two people can pass it back and forth without a server. Or it can be
made **live**: the thread is one row on a server and both people follow that row,
so a message or a cell shows up for the other person as it is posted.

Static single page. No accounts, no build step. This is **v7.0**; the version
sits next to the name in the top left, `CHANGELOG.md` has a line per release, and
every release is tagged in git.

Live: <https://twouponedownquark-alt.github.io/labpad/>

![Labpad](screenshot.png)

## What works

- **A thread can be live.** **Make live**, in the Share panel, writes the thread to one row on a server and gives it a short id and a link like `#t=abc`. Whoever opens that link sees a message or a cell as it is posted, without reloading, and can write back. A slider drag writes once, not once per pixel; a write that lands on top of someone else's is merged against their version rather than overwriting it; if the server cannot be reached the thread says it is offline, keeps every change in this browser and sends them when it is back.
- **A thread travels as a link.** **Share** packs the whole thread, cells, documents and slider positions into one URL: no server, no account, nothing uploaded. Whoever opens it gets their own copy, marked as shared, can reply and add cells, and can share a new link back. A thread too big to fit says so and says what to drop rather than handing back a link that arrives cut off.
- **A value can be driven by a slider.** `k_trap = 200 uN/m slider 50..500 uN/m` gives that cell a handle. Dragging it recomputes every cell, chart, document and cross-thread reference that uses the name, while you drag, with no reload, and the handle is still where you left it after a reload.
- **Charts zoom, pan and read out.** Wheel or the `-` and `+` buttons to zoom, drag to pan, hover or touch to read a point as `x = ... y = ...` in the chart's own units, `reset` to go back. A zoomed chart stays zoomed.
- **The app shows its own version**, and clicking it lists what changed in each release.
- **The message box does the work.** Start a message with `=` and it is evaluated with units before you post it. `/plot <expr> x <a>..<b>` draws a chart inline. `->` puts the answer in the unit you asked for. No cell, no second app.
- **Constants are built in.** `kB`, `hbar`, `h_planck`, `e`, `me`, `mp`, `mn`, `c`, `NA`, `R`, `G`, `eps0`, `mu0`, `sigma_SB`, `alpha`, `a0`, `muB`, `Ry`, `F_faraday`, as SI quantities, so they carry their units through the arithmetic.
- **Calculus in the box.** `diff(<expr>, x)` returns the derivative exactly, as a formula; `diff(<expr>, x, <value>)` gives the slope at a point; `int(<expr>, x, <a>, <b>)` is a definite integral and `int(<expr>, x)` an antiderivative when one exists. Units carry through both.
- **Matrices and vectors.** `[[1,2],[3,4]]` comes back drawn, with its determinant and eigenvalues; `det()` and `eig()` work on their own; a complex pair is reported as `0 ± 1i`.
- **A pasted column of numbers.** Three or more lines become a data block: count, mean, sample sd, sem, median, range and the points drawn. One line of comma-separated numbers (`1,2,3,4,5`) is read as a column of values rather than a row of columns, and the block says which reading it used. Two columns, comma or tab separated, also get a least-squares line with slope, intercept and r squared in the columns' own units.
- **Errors on measured values.** `1.234(5) mm` or `1.234 mm +/- 0.005 mm` is a value with an error, and the error propagates through the arithmetic, through functions and through a conversion: `d / t` comes back as `574 ± 8 µm·s^-1`.
- **Fits that are not straight lines.** `/fit exp`, `/fit gauss` and `/fit power` on the line after a pasted column: every parameter with its uncertainty, r squared, and the curve drawn through the points.
- **Solving.** `solve(x^2 - 3*x + 2 = 0, x)` gives the roots, exact where a formula exists and numerical where it does not, and says which route it took. Units are worked out from the equation.
- **LaTeX out.** Every block with a result has a **LaTeX** button: the formula and its value, a chart as a pgfplots axis, a column as a table with the fit under it, a solved equation as display math.
- **A symbol palette.** Greek letters, operators, units and functions, insertable at the caret of whichever box you are typing in. Greek letters are ordinary names: `α = 0.1 1/K` works.
- **A help panel.** Every command and its syntax, reachable from **Help** or by typing `/help`, generated from the same table the palette uses.
- **Threads and replies.** Eleven seeded threads, one level of replies, a new thread button.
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

![A matrix, its determinant and its eigenvalues](matrix.png)

![A pasted column: mean, spread and a fit](data.png)

![A gaussian fitted to a pasted spectrum, with the uncertainty on every parameter](fit.png)

![A measured value carrying its error through the arithmetic](uncertainty.png)

![One equation, solved exactly, with the route named](solve.png)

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

## The message box does the physics

The box at the bottom of a thread is the part people touch every minute, so the physics lives there instead of in another app. The preview underneath it is the same engine that fills the post, so what you see before sending is what gets recorded.

| typed into the message box | what happens |
| --- | --- |
| `= kB * 310 K` | evaluates to `4.28e-21 J` while you type, and the post keeps that value |
| `= 5 eV -> J` | `8.011e-19 J` (8.01e-19 to three figures) |
| `= hbar -> J s` | `1.055e-34 J s`, in the unit that was asked for |
| `= c -> m/s` | `2.998e8 m/s` |
| `/plot sin(x) x 0..6.28` | a chart with axes, ticks and the curve, drawn inline |
| `Here is the decay /plot exp(-x/2) x 0..8 and that is the figure.` | the same chart, drawn inside the sentence, with the words on both sides kept |
| `/plot @t1.m9 * exp(-x/2) x 0..8` | the same, with the ceiling pulled from the kinesin thread and the axis labelled in pN |
| anything else | posted as text, with `$...$` math as before |

![The message box](composer.png)

`kB * 310 K` in the box, and the chart above it pulled out of another thread.

Rules worth knowing:

- **A line that starts with `=` is a calculation**, and it has to be the whole line. Prose glued onto it is an error that says what to do, not a partial read that hands back a number for half a sentence. One message can still carry words and a calculation: put them on their own lines.
- **`/plot` can sit inside a sentence.** The command ends where its range ends, so the words before and after it stay words and the chart is drawn where the command was written. Two commands in one message draw two charts, in order.
- **`->` (or `→`) names the unit to show the answer in**, and refuses when the dimensions do not match: `5 eV -> m` comes back as `cannot convert J to "m"` rather than a number in the wrong units.
- **A posted calculation keeps the value it was posted with.** If it points at a cell that has changed since, the post shows the new value next to the old one as `now ...`, the same way a pinned reply does. A calculation with no reference in it cannot drift.
- **A posted chart keeps its 161 samples**, so it stays the chart that was posted rather than silently following a later edit.
- **A message cannot define a name.** `= x = 5 J` is refused and pointed at the cell box, because a message is a record and a cell is a definition.
- **`/plot` takes the range as `x <from>..<to>`**: plain numbers, low to high, variable `x`. A backwards range, a missing range, an unknown constant, or an expression whose units change with x each come back as a red box in the preview instead of a blank chart.

![The message box on a phone](mobile-chatbox.png)

## A value on a slider

A slider is written into the value, not bolted onto a widget:

| cell | what it means |
| --- | --- |
| `k_trap = 200 uN/m slider 50..500 uN/m` | the name is `k_trap`, 200 uN/m is where the handle starts, 50..500 uN/m is what it runs over |
| `x_pull = 40 nm slider 10..100 nm` | the same, in nanometres |
| `F_pull = k_trap * x_pull` | an ordinary cell; it follows both handles |

The thread **Drag the trap stiffness and watch everything follow** is the
ten-second version: two handles, a force, a ratio against the stall force from
the kinesin thread, a chart drawn from the stiffness, and a document that quotes
all of it. Drag either handle and the cells, the chart, the caption and the other
thread move with it.

![Two sliders, and the cells that read them](slider.png)

The handle's position is one number in the saved state, and the expression the
cell evaluates is rebuilt from it, so the label, the value and the chart cannot
drift apart. Positions snap to a step of 1, 2, 2.5 or 5 times a power of ten
chosen from the width of the range, which is why `400` is a position you can hit
on a 50..500 slider. A backwards range (`slider 10..2`) and a range with no ends
(`slider 5`) are refused by name rather than drawn as a handle that does nothing.

## Charts you can move

Every posted chart, and the chart in the preview, zooms around the pointer with
the wheel, zooms around the middle with `-` and `+`, pans when dragged, and
reads a point out on hover or touch. `reset` puts the window back, and the window
is saved with the thread.

![A zoomed chart, with a point read out in its own units](chart-zoom.png)

The readout is computed from the same samples through the same geometry the
drawing used, so the number under the pointer is the number on the curve. Zooming
changes the window, not the data: a posted chart still keeps the samples it was
posted with, and is only re-sampled when a slider it depends on moves.

![A slider and its cells on a phone](mobile-slider.png)

## Sending a thread to someone

**Share**, in the thread header, puts the thread inside a link. The link is the
page address with the thread in the fragment, compressed and base64url, so
nothing is uploaded and there is no account to make: whoever opens it has the
whole conversation.

| what travels | how |
| --- | --- |
| messages, replies, cells, documents | as they are, in the link |
| slider positions | the number the handle sits at |
| chart samples | not carried; redrawn from the expression on the other side |
| results, pinned values | not carried; recomputed |

Opening a link gives you your own copy, added to your threads and tagged `link`,
with a banner saying who sent it. Nothing else in your page changes. You can
reply, add cells, drag the sliders, edit the documents, and **Share** again: the
new link carries your messages too. The sender's messages arrive under the
sender's name, so nobody's words are shown as somebody else's; open your own link
and they stay yours.

Length is the honest limit. A link of up to about 2,000 characters pastes into a
chat message anywhere; up to about 12,000 opens in a browser but a chat app may
cut it; past that the panel refuses to hand you a link at all. It says how long
the link would be, what is in the thread, which items are the biggest, and offers
the safe cut: share without the documents. A link that arrives cut off is
reported as cut off instead of opening half a thread.

![The share panel: the thread in a link, with its length](share.png)

![A shared thread on a phone, with its banner](mobile-shared-thread.png)

On a phone, **Copy link** uses the clipboard where the browser allows it and
otherwise selects the whole link so it can be copied from the menu you already
know. A link opens at phone width like anything else.

What a link is not: live. Each side holds its own copy and the exchange happens
when the next link arrives. For two people in one thread at the same time, make
it live instead.

## A live thread

**Make live**, in the Share panel, publishes the thread as one row in a Postgres
table (Supabase) and puts its id in the address bar:

```
https://twouponedownquark-alt.github.io/labpad/#t=rudqvxihq2
```

Both browsers open the same id and subscribe to that row over a websocket, so a
message, a cell or a slider position posted on one side appears on the other
within a second or two, with no reload and no polling.

| what the server holds | what it does not |
| --- | --- |
| the thread: messages, replies, cells, documents, slider positions | results, pinned values, chart samples (recomputed on each side) |
| who wrote each message, by browser | anyone's name, email or account |

What keeps two people writing at once from losing a message:

- **A write is a compare-and-swap.** Each write carries the version it was based
  on; the table only accepts it if nobody has written since. If somebody has, the
  answer is an empty list rather than a silent overwrite.
- **A conflict is merged, not retried blind.** On that answer the page reads the
  other version, merges it in by message id (the newer copy of an item wins, and
  replies merge on their own), and writes the merged thread on top of it.
- **Ids cannot collide.** In a live thread a new message is `m12-7k3a`: the
  number it would have had, plus a tag for the browser that wrote it. Two people
  adding the tenth message both keep their message, and if two items ever do
  share an id they are both kept rather than one standing in for the other.
- **A drag is debounced.** A slider drag posts once, 700ms after the last move.
- **A write that fails is not lost.** The thread shows as offline, the change
  stays in this browser, and it is retried with a backoff (2s, 6s, 15s, 30s,
  60s) and again when the browser says the connection is back.

If Supabase is unreachable, or `config.js` is left without a url, the page works
exactly as it did in v6: threads in `localStorage`, links that carry the thread,
and a live thread that says it is offline rather than pretending to save.

![A live thread in the second browser, with the live banner](live.png)

![The same thread with the server blocked: offline, and nothing lost](live-offline.png)

The key in `config.js` is the Supabase **publishable** key. It is meant to be
public: it carries no privileges beyond the table's row-level policies and it is
sent by the page on every request. There is no service_role key in this
repository, and there should never be one: it bypasses every policy.

## The unit engine (`units.js`)

About 500 lines, no dependencies. A quantity is a number in SI base units plus a dimension vector over kg, m, s, A, K, mol, cd.

Supported: `+ - * / ^`, parentheses, implicit multiplication, SI prefixes on any unit, around forty units (`J N Pa W C V ohm F L M Da eV cal bar atm Torr Å min h day`), `sqrt exp ln log10 sin cos tan abs`, the constants below, `name = expr` definitions, and a trailing `-> unit` to choose the unit a result is shown in.

The constants are SI quantities, so they carry units through the arithmetic and the dimension checker keeps working on them:

| name | value |
| --- | --- |
| `kB`, `k_B` | 1.380649e-23 J/K (exact) |
| `hbar`, `ħ`, `ℏ` | 1.054571817e-34 J s |
| `h_planck` | 6.62607015e-34 J s (exact; `h` stays an hour) |
| `e` | 1.602176634e-19 C, the elementary charge (exact; Euler's number is `euler`) |
| `me`, `mp`, `mn` | 9.1093837015e-31, 1.67262192369e-27, 1.67492749804e-27 kg |
| `c` | 299792458 m/s (exact) |
| `NA`, `N_A` | 6.02214076e23 mol^-1 (exact) |
| `R` | 8.314462618 J/(mol K) |
| `G`, `eps0`, `mu0`, `sigma_SB`, `alpha`, `a0`, `muB`, `Ry`, `F_faraday` | CODATA 2019 |

A cell defined above still wins over a constant of the same spelling, so the `c = 100 mM` cell in the osmotic pressure thread shadows the speed of light in that thread and nowhere else.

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
config.js      the app config: the server url and its publishable key
styles.css     all styling
app.js         threads, messages, cells, references, documents, composer, palette, help
units.js       the unit-aware expression evaluator
mathx.js       matrices, calculus and data summaries, on top of units.js
check.js       headless-Chrome test harness (also writes the screenshots)
CHANGELOG.md   one line per release; each release is tagged in git
docs/chatbox.md  the reference: every command, with examples
docs/design.md   why it is built this way
screenshot.png, docs.png, cross-thread.png, units-error.png, mobile.png,
composer.png, mobile-chatbox.png, matrix.png, data.png, palette.png,
help.png, mobile-palette.png, mobile-help.png,
slider.png, chart-zoom.png, mobile-slider.png,
share.png, mobile-share.png, mobile-shared-thread.png,
live.png, live-offline.png
```

## Run it

Open `index.html` in a browser, or use the live URL. KaTeX comes from a CDN, so math rendering needs a network connection; the unit engine is local, and if KaTeX fails to load the math falls back to raw TeX rather than breaking the page.

Live threads need the server in `config.js`: a Supabase project with a table
`public.threads (id text primary key, title text, data jsonb, updated_at
timestamptz)`, row-level security on with read/insert/update policies, and the
table added to the `supabase_realtime` publication. Leave the url out and the page
is the v6 page: everything works except live threads.

## Tests

`node check.js` drives the page in headless Chrome over the DevTools protocol and asserts 283 things, then writes the screenshots:

- live threads: **Make live** publishes the thread and puts its id in the address bar, the panel shows the live link, a second browser with its own profile opens the same id and sees the thread, a message posted in one appears in the other with the writer's name and without a reload, the reply travels back the other way and neither side shows it twice, a cell added on one side arrives on the other and works out its value, a twenty-step slider drag writes to the server exactly once and the other browser follows the handle, with the server blocked the thread says it is offline while the message stays on the page and in `localStorage` and the rest of the page still computes, and when the block is lifted the held message reaches the other browser;

- the sliders: two handles render with their ranges, a handle shows the value it holds rather than the number typed, dragging recomputes the cell below it, the label and the expression line agree with the value, the chart is redrawn from the moved value, the document and a cell in another thread follow, the position survives a reload, and a backwards range and a range with no ends are each refused with the shape to use;
- the charts: hovering reads a point in the chart's own units, the wheel zooms around the pointer, `+` zooms further and `reset` restores the posted range, reset is offered only once the chart is zoomed, dragging pans it, and a zoomed chart is still zoomed after a reload;
- the version: the page shows `v7.0`, the badge opens a changelog with a line per release, and it links `CHANGELOG.md`;
- sharing: the Share button builds a link that is the page address plus the thread, the link holds the messages, the documents and the slider position, chart samples are left out, the sender's name travels, a link opened in a browser that has never seen the page arrives as one extra thread with its banner and its slider where it was left, the fragment is consumed so a reload cannot copy it twice, a reply and a new cell in the shared copy travel in the next link, the sender's messages arrive under the sender's name and your own link keeps them as yours, a thread too big for a link is refused with what to drop, dropping the documents turns it into a link, a cut-off link is reported as cut off instead of opening half a thread, and at a phone viewport the button, the panel and the link box fit the screen, copying ends with the link on the clipboard or selected, and the link opens at phone width;
- at a phone viewport: the slider fits the screen and moves under a finger, and touching a chart reads the point out;

- thread, message and cell counts, KaTeX nodes present, no raw-TeX fallbacks;
- every number in the table above, including the reference rows;
- `@m9` still resolving to the draft ceiling after `step` is redefined, and the 253.1 fN gap that proves it;
- the pin chip on a reply, and a reply posted through the UI recording its pin;
- the `@handle` button inserting a reference, and a typed reference evaluating in the composer;
- an unknown reference and a circular reference each rendering an error box rather than hanging;
- documents: the seeded document's live values, creating one through the UI, editing it, deleting it, and that create, edit and delete each survive a page reload;
- cross-thread references resolving in both forms (`@t1.F_ceiling` and `@t1.m8` versus `@t1.step`);
- the v1 behaviour: live preview good and bad, adding a cell, editing a cell recomputing downstream;
- the message box: `= kB * 310 K` and `= 5 eV -> J` evaluating live, a refused conversion, an unknown constant, and ordinary prose left alone;
- a posted calculation and a posted chart each surviving a reload, with the expression kept;
- the chart itself: 161 samples, axes, ticks and grid lines drawn, and the curve checked against `sin(x)` at 0, π/2 and π rather than just looked at;
- the plot errors: a backwards range, a missing range, and an expression whose units change with x;
- a chart written inside a sentence: the command read out of the prose, the words after it kept, the chart in the position the command held, two charts in one message, and the posted curve checked against `cos(x)` at 0 and π;
- a calculation with prose glued onto it: the preview says a calculation is a whole line, the error is not posted as a number, and a three-line message posts as text, calculation, text;
- the constants resolving in the cell box (`kB`, `hbar`, `e`, `me`, `NA`, `c`, and `5 eV -> J`), and an unknown one failing;
- the seeded composer thread: its chart starting at the 10.38 pN ceiling, and its posted values matching a fresh evaluation;
- matrices: determinants of a 2 by 2 and a 3 by 3, eigenvalues of symmetric and non-symmetric matrices, a complex pair, eigenvalues carrying units, and the refusals (a rectangle, a ragged matrix, a determinant whose terms disagree in units, a 4 by 4 non-symmetric matrix);
- calculus: an exact derivative, a derivative at a point, a definite integral checked against a known value, an antiderivative with `+ C`, the wrong variable named rather than returning 0, `x^x` refused with the rewrite to use, and an integral with no closed form asking for limits;
- data blocks: a pasted column previewing and posting with its mean and spread, two numeric lines staying prose, a mixed-unit column refused with the row that disagrees, a two-column fit reporting slope and r squared in the columns' units, and a posted block surviving a reload;
- the palette: opening, the group tabs, inserting at the caret of the cell box and of the message box, a function key leaving the caret inside its bracket, and escape closing it;
- the help panel: opening and closing, every command family present, the links to `docs/`, `/help` opening it instead of posting;
- a saved page from the previous version keeping its own messages while the new threads appear;
- at a phone viewport (390x844): the thread strip, no sideways scroll, math and values rendering, the pinned reply visible, the documents tab working, the plot preview fitting the screen, the composer not pushing the page into scrolling, a chart written inside a sentence rendering with its words at phone width, and the palette and the help panel fitting the screen.

Point it at the deployed site instead of the local file with `LABPAD_URL=https://... node check.js`. It needs Chrome at `/usr/bin/google-chrome`.

## What this is not

- **No accounts.** A live thread is a row anyone with the link can read and write, which is what makes it work without a login and is also its limit: there are no permissions, no presence and no ownership, and the id is the only secret. Anyone who has the id can edit the thread, and the table keeps every row forever (nothing deletes one).
- **One live connection, one thread at a time.** The page follows the thread you have open. Two live threads open in one browser would need a socket each; this version reconnects to whichever thread you switched to.
- **Merging is last-writer-wins per item.** Two people editing the same message at the same second keep one of the two versions; different messages are never dropped.
- **No job runner.** A thread cannot launch a PINN or any other computation: that needs a server, a queue, someone paying for the minutes, and isolation so a stranger's job cannot run on your machine. This version computes what a browser can compute.
- **Replies are one level deep**, not arbitrary trees.
- **No dependency graph.** A thread recomputes top to bottom, so a cell can only use names defined above it, and every edit re-runs the thread. Cross-thread references are resolved on demand and cached, with a cycle guard rather than a topological sort.
- **Not a computer algebra system.** No symbolic manipulation, no uncertainty propagation, no solving, no unit-conversion UI.
- **A slider drives one named value**, not a formula and not a whole document: the handle replaces the number, so put it on the name you want to move.
- **The chart is a chart, not a plotting tool.** It zooms, pans and reads out, but it is still one curve on linear axes: the variable `x`, plain-number ranges. No log scale, no two expressions on one chart, no legend, no exporting the figure, no range with units (`x 0..10 nm` is not accepted; write `x 0..10` and put the nanometres in the expression).
- **The demo data is placeholder.** Priya and Arjun are not real people; the physics is textbook (ΔG_ATP ≈ 50 kJ/mol, 8 nm step, D ≈ 10 µm²/s) and the numbers are sanity checks, not measurements.

## If it is worth taking further

Inside the box, in the order a physicist would reach for it:

- a symbol palette for the phone (Greek, nabla, partial, vectors), because typing `ℏ` on a phone keyboard is the reason people leave;
- quick matrix and vector entry with determinant and eigenvalues;
- differentiate or integrate what was just typed, and plot the result;
- paste a column of numbers and get the mean, the error and a linear fit;
- paste a bare number and have the box guess the dimension.

Outside the box, the order that follows from how labs actually work:

1. **Accounts and permissions** on top of the live row, so a thread belongs to a lab rather than to whoever holds the id. The live row is there; what is missing is who may read it.
2. **Permalinks to a single calculation**, so one result can be pasted into Slack or email and still resolve. Today the unit is a thread.
3. **Export to LaTeX or a notebook**, so the work ends up in the paper rather than in the tool.
4. **A dependency graph** instead of top-to-bottom recompute, so a long thread does not re-run everything on every keystroke.
5. **Job submission** for real compute, once a lab would pay for the minutes.
