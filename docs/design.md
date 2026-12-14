# Why Labpad is built this way

A short note on the choices behind the box, for anyone who has to change it.

## The box is the product

A physics group already has a chat app, a lab notebook, a plotting tool, a unit
converter and a statistics package. What it does not have is one place where a
number can be typed, checked, argued about and quoted later without being copied
between them. Every switch between apps costs a retyped number, and a retyped
number is a number nobody can trust six months later.

So the effort goes into the one surface people touch every minute: the box. If
typing `= 5 eV -> J` gives the answer in the units asked for, and `/plot` draws
the expression in the sentence where it was written, and a pasted column comes
back with its mean and its fit, then the calculator, the plotting tool and the
stats tool stop being separate places.

## Units are the type system

A physics scratchpad that hands back `3.5` for `1 J + 1 K` is worse than useless,
because the number looks like an answer. Every value in Labpad is a number with
dimensions, every operator checks them, and a mismatch is an error with a reason.
That single rule is what makes the rest safe: a derivative keeps its units, an
integral of a force over a distance comes out in joules, a matrix of energies has
a determinant with units, and a slope is reported as "the y unit per the x unit".

The same rule applies to failures. An unknown constant, a ragged matrix, a
variable that does not appear in the expression, an integral with no closed form:
each one says what it expected. Nothing falls back to a plausible number.

## A record does not drift

A posted calculation keeps the number it was posted with. A reply to a cell keeps
the value it was about, and shows `now ...` if that cell has changed since. A
chart keeps the samples it was drawn from. A cell handle (`@m9`) means that cell
even after the name it defines is redefined further down the thread.

This is the difference between a notebook and a chat: in a notebook, the sentence
you wrote in March still means what it meant in March, and the tool tells you
when the world has moved on.

## Exact beats nearly right

`diff()` builds a small tree of the expression and differentiates it, so the
answer is a formula: `6*x + 2`, not `5.9998`. A definite integral is Simpson's
rule with a convergence check, and says so when the value has not settled. An
eigenvalue problem is solved in closed form for 2 by 2 and 3 by 3 and by Jacobi
rotations when the matrix is symmetric, and refused when it is outside what those
methods cover. A complex pair is reported as `0 ± 1i` rather than dropped.

## One page, no backend

The whole app is four static files: `index.html`, `styles.css`, `units.js` (the
unit engine), `mathx.js` (matrices, calculus, data) and `app.js` (threads, the
composer, the palette, the help panel). State lives in `localStorage`. There is
no server to deploy, no account to create, and nothing to keep running.

The cost is honest: a thread does not follow you to another device, and clearing
the browser clears the threads. That trade is deliberate for a demo that people
should be able to open from a link and try in ten seconds.

## The palette and the help panel share one table

The keys on the phone and the list behind **Help** come from the same table in
`app.js`, and `docs/chatbox.md` is written to match. A command that is not in the
table is not offered, which is the only reliable way to keep a reference honest.

## An error is part of the number

A measured value is not a float. Once you accept that, the place to put the error
is inside the quantity, next to the SI value, and every operator has one more
line: propagate it. The alternative, a separate propagation step, is exactly the
step people skip, and it is the reason a physicist opens Python for an
afternoon's arithmetic.

Two decisions follow from it. First, a number written `1.234(5)` is a value with
an error, but only when the number has a decimal point, so `2(3+1)` stays a
product. Second, anything the box cannot propagate honestly (an exponent that
carries an error, a correlation it cannot know about) is refused with the reason,
not approximated silently.

## A fit reports what it does not know

A parameter without an uncertainty is a number pretending to be a measurement, so
the covariance matrix is not optional here. When the rows cannot support it (as
many parameters as points, or parameters that cannot be separated), the block
says so. A fit that quietly prints `±0.000` would be worse than one that prints
nothing.

## An approximation says it is one

`solve()` returns the route with the answer: the formula for a line or a
parabola, a bisected sign change for everything else. The exact route is only
taken after the shape has been checked at two scales and its roots agree with the
crossings a numerical scan found, because a smooth curve can look quadratic over
a narrow window and the box must not hand it a formula. A numerical root is never
presented as an exact one, and a pole is not a root.

## LaTeX is a way out, not a second format

The export is generated from the same tokens the evaluator reads, so the formula
that leaves is the formula that ran. A chart leaves as a pgfplots axis with the
expression, the range and the axis unit; a column leaves as a table with the fit
under it. The point is not that the box can print LaTeX, it is that a number
argued over in the thread reaches the paper without being retyped.

## A slider is a value, not a widget

The obvious way to build a slider is to attach one to an input: a control that
says "this cell is interactive". That puts the state in the wrong place, because
then the number in the thread and the number on the handle are two things that
have to be kept in step, and the first time they disagree the thread is lying.

So the slider is written into the value itself:

    step = 8 nm slider 6..10 nm

The cell keeps the name, the unit and the range; the handle's position is one
number in the saved state, and the expression the cell evaluates is rebuilt from
it (`step = 7.4 nm`). There is no second copy to drift: what the label says, what
the cell evaluates, what the chart is drawn from and what a document quotes are
all the same evaluation.

Two consequences follow, and both are deliberate. Dragging has to reach the
cells, the charts, the documents and the pins **without rebuilding the slider**,
or the drag ends the moment it starts, so a slider move updates the parts of the
page that changed rather than re-rendering the thread. And a chart is only
re-sampled when its expression depends on the moved name; a chart that does not
keeps the samples it was posted with, which is the rule the rest of the app
already follows.

## A chart you can move is still the chart that was posted

Zooming changes the window, not the data: the samples are the samples that were
posted, and the axes are redrawn through a different range. That keeps the
promise the thread makes (a posted chart does not silently follow a later edit)
while letting someone look closely at the part they care about. The hover readout
is computed from the same samples through the same geometry the drawing used, so
the number under the pointer is the number on the curve, not a re-evaluation that
could disagree with it.

## A link is a copy, and says so

The obvious way to let two people share a thread is a backend. The obvious
backend is a database, accounts, and a live connection, which is three things
that have to keep running for a number to stay in the right place. Before paying
for that, there is a smaller question worth answering: is a conversation in this
thing useful at all?

So a thread travels as a link. The whole thread is compressed into the URL
fragment. Nothing is uploaded, there is no account, and the file served by Pages
is still the whole program. The cost is that a link is a copy: each side holds
its own, and the exchange happens when the next link arrives. That is a real
limitation, and the app says it in the banner rather than implying a connection
that is not there.

Two rules keep the copy honest:

- **Nothing derived goes in the link.** Results, pinned values and chart samples
  are recomputed on the other side from the expressions and the slider positions.
  Carrying them would make a link heavier and let a number arrive that no longer
  follows from what it came from.
- **Whose words are whose is preserved.** The sender's messages were "You" in
  their copy; here they carry the sender's name. Opening your own link back keeps
  them as yours.

Length is the one place a link can fail silently, because the failure happens
outside the app: a chat app truncates the URL and the recipient gets a fragment
that looks like a link. So the length is measured and reported before the link is
offered, and past the point where it can survive, no link is offered at all.
Dropping the documents is the cut that loses nothing that was said.

## Live is a row, and the merge is the design

A live thread is one row: `id`, `title`, the whole thread in a `jsonb` column,
and `updated_at`. One row rather than a table of messages, because the unit of
this app is a thread and every number in it depends on the cells above it; a
thread that arrives half-synced would evaluate to different numbers on each side.

The whole-document write is where a naive version loses a message: two people
post at once, both send the document they hold, and the second one silently
deletes the first one's message. Three things stop that.

- **`updated_at` is the version.** A write is `PATCH ...?id=eq.<id>&updated_at=eq.<version>`.
  PostgREST answers an empty list when the row has moved on, which is a
  compare-and-swap rather than a read-then-write.
- **The loser merges.** It reads the winning row, merges by item id (newer copy
  of an item wins; replies merge recursively; items it does not have are
  appended), and writes the merged thread as the next version. Nothing that was
  written is thrown away, only the losing *version* of a field.
- **Ids are unique per browser.** A new item is `m12-7k3a`, so simultaneous
  additions cannot collide at all; if two items ever do share an id and disagree
  about their content, both are kept and the incoming one is renamed.

The socket is a realtime subscription on that one row. It is an accelerator, not
the source of truth: if it never connects, the compare-and-swap still keeps the
thread consistent, just with a delay. That is also why a failed write keeps the
change locally and retries instead of reporting success: the honest state of a
thread that cannot reach its row is "offline", and the banner says so.

The key in `config.js` is the publishable key, which is public by design and
governed by row-level policies. A service_role key would bypass every policy, so
it is not in the page and must not be.

## What was left out on purpose

- Storing a matrix in a cell name. The name environment holds scalars with units;
  letting a matrix into it would turn every later dimension error into a puzzle.
- Eigenvectors, and eigenvalues of a large non-symmetric matrix. Both are easy to
  get subtly wrong, and a wrong eigenvector is worse than no eigenvector.
- A gradient operator. `∇` is in the palette because people write it, not because
  the engine can compute it.
- Accounts and permissions. A live row is open to anyone holding its id; who may
  read a thread is the next real decision, not a detail.

## Checking it

`node check.js` drives the deployed page in headless Chrome over CDP and asserts
283 things, including a live thread driven by two independent browsers: the seeded threads, unit arithmetic, cell references, pins,
documents, the plot parser, the composer, matrices, calculus, data blocks, the
palette, the help panel, the sliders (dragging, the label agreeing with the
value, the document and the other thread following, the saved position, the
refusals), chart zoom, pan and the readout, the version and its changelog, the
old-page migration, and the phone layout at 390 pixels wide. It writes the
screenshots in the repository root, so the pictures in the README are the
pictures the checks looked at.

Point it at the live site rather than the local file with
`LABPAD_URL=https://twouponedownquark-alt.github.io/labpad/ node check.js`.
