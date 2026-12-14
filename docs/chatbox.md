# The chat box: a reference

Every command in the box, with examples. The same list is inside the app, behind
**Help** (or type `/help` and press Post).

Two boxes share one engine: the **cell box** (`= 1.380649e-23 J/K * 310 K`) and
the **message box**. Anything the cell box understands, the message box
understands too, with two additions that only make sense in a message: a line
that starts with `=` is a calculation, and `/plot` can sit inside a sentence.

Units are checked, not assumed. A wrong dimension is an error, never a number.

---

## 1. The message box

| you type | you get |
| --- | --- |
| `= kB * 310 K` | `4.28e-21 J`, shown under the box as you type and kept in the post |
| `= 5 eV -> J` | `8.011e-19 J`; `= 5 eV -> m` is refused |
| `/plot sin(x) x 0..6.28` | a chart with axes, ticks and grid, drawn in place |
| `/plot @t1.m9 * exp(-x/2) x 0..8` | the same, labelled in pN, using a value from another thread |
| `/help` | the reference panel, not a post |

A **calculation is a whole line.** Prose glued onto one is refused, with the
reason: put the words on their own line. A plot has no such rule, because the
range marks where the command ends, so words before and after it stay words and
the chart is drawn where the command was. One message can hold prose, several
calculations and several charts, in order.

A posted calculation keeps the number it was posted with. If it points at a cell
that has changed since, it shows `now ...` next to the original.

## 2. Calculus

| you type | you get |
| --- | --- |
| `diff(<expr>, x)` | the derivative with respect to `x`, exactly, as a formula |
| `diff(<expr>, x, <value>)` | the slope at that point, with units |
| `int(<expr>, x, <a>, <b>)` | the definite integral |
| `int(<expr>, x)` | an antiderivative, when a closed form exists |

The derivative is symbolic, not a difference of nearby points, so `diff(x^3, x)`
gives `3*x^2` and not a number that is nearly right. The variable is always the
second argument. If the expression does not use it, the box says so instead of
returning 0.

```
diff(3*x^2 + 2*x, x)              ->  6*x + 2
diff(0.5*k*x^2, x, 0.02 m)        ->  200 mN        (with k = 10 N/m defined above)
int(sin(x), x, 0, pi)             ->  2
int(k*x, x, 0 m, 0.02 m)          ->  2 mJ
int(cos(x), x)                    ->  sin(x) + C
```

Closed forms cover polynomials, `exp`, `sin`, `cos`, `ln`, sums and constant
multiples, including a linear argument such as `exp(-x/2)`. Anything else says
it has no closed form here and asks for limits. A definite integral is Simpson's
rule with a convergence check: if the value has not settled, the result says so.

## 3. Matrices and vectors

| you type | you get |
| --- | --- |
| `[[1,2],[3,4]]` | the matrix, drawn, with its determinant and eigenvalues |
| `[3,4]` | a column vector, with its length |
| `det([[6,1,1],[4,-2,5],[2,8,7]])` | `-306` |
| `eig([[2,1],[1,2]])` | `1, 3` |
| `eig([[0,-1],[1,0]])` | `0 ± 1i` |

Entries are ordinary expressions, so they carry units: `[[2 N/m, 0 N/m],[0 N/m, 5 N/m]]`
gives eigenvalues in `N·m^-1`. A determinant whose terms disagree in units is an
error, not a number.

Limits: symmetric matrices up to 6 by 6, a non-symmetric one up to 3 by 3. A
matrix is written where it is used; it cannot be stored in a cell name yet, and
the box says so if you try.

## 4. A pasted column of numbers

Three or more lines of numbers become a data block. One column gives the count,
mean, sample standard deviation, standard error, median and range, with the
points drawn against their row number.

```
0.0412 pN/nm
0.0441 pN/nm
0.0398 pN/nm
0.0430 pN/nm
0.0419 pN/nm
```

Two columns, separated by a comma or a tab, also get a least-squares line:
slope, intercept and r squared, reported in the units the columns are written
in (`b = 3 µN·m^-1 per µm`), with the line drawn through the points.

```
0.5 µm, 0.0400 pN/nm
1.0 µm, 0.0414 pN/nm
1.5 µm, 0.0431 pN/nm
2.0 µm, 0.0444 pN/nm
2.5 µm, 0.0460 pN/nm
```

A column that mixes units is refused, with the row that disagrees. Fewer than
three lines is prose, not data.

A single line of comma-separated numbers is a column, not a row: `1,2,3,4,5`
posts five values with their mean, spread and median. Two lines of five values
are ten measurements, not a table. The block's caption says it read the line as
one column, so a list is never quietly treated as a table.

## 5. Measured values and their errors

A number measured on a bench has an error, and writing that error by hand is
where an afternoon goes. Write the error into the number and the arithmetic
carries it.

| written | means |
| --- | --- |
| `1.234(5) mm` | 1.234 ± 0.005 mm: the error counted in the last written digit |
| `1.234 mm +/- 0.005 mm` | the same thing, written out. The unit goes on both sides |
| `(1.234 +/- 0.005) mm` | also the same, with the unit applied to the bracket |
| `1.23e-5(4) m` | (1.23 ± 0.04)e-5 m |

The error propagates through `+ - * /`, through powers with an exact exponent,
and through `sqrt`, `sin`, `cos`, `tan`, `exp`, `ln`, `log10` and `abs`. Addition
and subtraction add the absolute errors in quadrature; multiplication, division
and powers add the relative errors in quadrature. That is the first-order rule a
lab notebook applies by hand.

```
= d = 1.234(5) mm         ->  1.234 ± 0.005 mm
= t = 2.15(3) s           ->  2.15 ± 0.03 s
= v = d / t               ->  574 ± 8 µm·s^-1
= v -> µm/s               ->  574 ± 8 µm/s
```

A conversion converts the error with the value, so `-> µm/s` moves both numbers
and nothing has to be recomputed.

How the result is written: the error keeps two digits when it starts with a 1,
otherwise one, and the value is rounded to the same place. A number far from 1
comes back as `(4.28 ± 0.02)e-21 J`.

Refused, with the reason:

| input | what happens |
| --- | --- |
| `2^(1.0(1))` | an exponent with an error is not supported; give an exact exponent |
| `1.23 +/- 0.04 m` | the value has no unit and the error does; write `1.23(4) m` or `1.23 m +/- 0.04 m` |
| `1.23(4) m +/- 0.04 m` | the value already carries an error; write the value once |

`2(3+1)` is still 8. A bracket after a number only means an error when the
number was written with a decimal point or an exponent.

## 6. Fitting a model

Paste two columns and the block gets a straight line by default. Put `/fit` on
the line after the numbers to ask for something else.

| command | model |
| --- | --- |
| `/fit line` | y = a + b·x |
| `/fit exp` | y = A·exp(-(x - x0)/τ) + C, with x0 the first x |
| `/fit gauss` | y = A·exp(-(x - µ)²/2σ²) + C |
| `/fit power` | y = A·x^b, for positive x and y |

Every parameter comes back with the uncertainty the fit gives it, and r² comes
with them:

```
exponential fit · y = A·exp(-(x - 0)/τ) + C · 10 rows, 3 parameters
A = 1.200 ± 0.012 V · τ = 3.5 ± 0.1 µs · C = 0.039 ± 0.012 V
r² = 0.9995
```

The fit is Levenberg-Marquardt on a numerical Jacobian, and the parameter errors
come from the covariance matrix, σ²(JᵀJ)⁻¹ with σ² the residual variance. Two
cases are said out loud instead of being papered over:

- as many parameters as rows: the values are given and the block says no errors
  can be estimated from that many rows.
- parameters that cannot be separated from the data: the block says so rather
  than printing a confident zero.

A power law with a non-positive x or y is refused by row number, because the
log-log starting guess does not exist there.

## 7. Solving

`solve(equation, x)` returns the real roots of one equation in one variable.

```
= solve(x^2 - 3*x + 2 = 0, x)      ->  x = 1, 2
= solve(2*x + 5 = 11, x)           ->  x = 3
= solve(0.5*k*x^2 = 2 mJ, x)       ->  x = -4.472 mm, 4.472 mm     (k = 200 N/m above)
= solve(exp(-x/2) = 0.3, x)        ->  x = 2.408
= solve(x^2 + 1 = 0, x)            ->  no real roots · the pair is 0 ± 1i
```

Every answer says which route it took:

- `route: exact: a straight line, solved by dividing`
- `route: exact: a quadratic, solved with the formula`
- `route: numerical: the expression changes sign, and each crossing was bisected`

An exact answer is checked before it is reported: the shape has to hold at two
scales and the roots have to agree with the crossings the numerical scan found,
so a curve that merely looks like a parabola over a narrow window is not handed
a formula. A numerical answer lists the crossings nearest zero, and says when
there are more than it shows.

Units are worked out from the equation. A term without `x` fixes the scale, and
every other term follows: in `0.5*k*x^2 = 2 mJ` the energy fixes x in metres, so
the roots come back in millimetres. If the two sides cannot be made to agree, the
error says to give the variable its unit in a cell above.

## 8. LaTeX out

Every block that carries a result has a **LaTeX** button: a cell, a posted
calculation, a chart, a pasted column with its fit. It copies text ready for
Overleaf.

| block | what comes out |
| --- | --- |
| a calculation | the formula as typed and the value with its unit, `F_{\mathrm{ceiling}} = \frac{\Delta G}{step} = 10.38\ \mathrm{pN}` |
| a chart | a `tikzpicture` with one `axis`: the same expression, `domain=0:8`, `trig format=rad`, and the axis unit as the label |
| a data block | a `tabular` of the columns with the unit named in the header, and the fit as an `equation*` under it |
| a solved equation | `x = -4.472\ \mathrm{mm},\ 4.472\ \mathrm{mm}` as display math |
| a matrix or an eigen result | the `pmatrix` the box already draws with |

An error with the value goes out as `1.23 \pm 0.04`, and a small number as
`4.28\times10^{-21}`.

## 9. Constants, units and names

Built in, as SI quantities, so they carry their units through the arithmetic:

`kB` (`k_B`), `hbar`, `h_planck`, `e`, `me`, `mp`, `mn`, `c`, `NA` (`N_A`), `R`,
`G`, `eps0`, `mu0`, `sigma_SB`, `alpha`, `a0`, `muB`, `Ry`, `F_faraday`.

`pi` and `π` are the number. `e` on its own is the elementary charge, so Euler's
number is `euler`, and `exp()` for powers of e.

Units: the SI base units `kg m s A K mol cd`, plus `Hz N J W Pa C V ohm Ω F L M
min h day Å bar atm Torr cal eV Da`. Any SI prefix works on any of them: `nm`,
`µs`, `pN`, `THz`, `kPa`, `µM`, `mM`.

Greek letters are ordinary names. `alpha = 0.1 1/K` and `α = 0.1 1/K` are the
same cell, and either can be used below it.

## 10. The cell box, references and documents

| you type | you get |
| --- | --- |
| `name = <expr>` | a cell that names a result; every cell below it, and any thread, can use the name |
| `@m9` | that exact cell, even if the name it defines is redefined further down |
| `@t1.m9` | that exact cell in thread t1 |
| `@t1.F_ceiling` | thread t1's current definition of that name |
| `step = 8 nm slider 6..10 nm` | the same value, with a slider on it: 8 nm is where the handle starts, 6..10 nm is what it runs over |

### Sliders

A slider is a value you set by dragging instead of by typing. The number before
`slider` is where the handle starts; the range after it is what the handle runs
over, in the unit written there (or in the unit of the starting value when the
range has none).

```
k_trap = 200 uN/m slider 50..500 uN/m
x_pull = 40 nm slider 10..100 nm
F_pull = k_trap * x_pull
```

Dragging either handle recomputes `F_pull`, every cell below it, every chart
drawn from the name, every document that quotes it, and any other thread that
references it, while you drag. The handle position is part of the saved state, so
a reload comes back to where you left it. The label shows the same number the
cell evaluates: positions snap to a step of 1, 2, 2.5 or 5 times a power of ten,
chosen from the width of the range.

Two rules the parser enforces, because a slider that silently does nothing is
worse than an error:

- the range runs low to high (`slider 10..2` is refused, and the message shows
  the shape to use);
- the range needs a starting number and two ends (`slider 5` is refused the same
  way).

A slider is a *value*, not a control on a formula: the handle replaces the
number, so `F = k * x slider 1..10` would mean "F is 1..10", not "k is". Write the
slider on the name you want to move.

### Charts

Every posted chart, and the chart in the preview, can be moved:

| you do | what happens |
| --- | --- |
| wheel over the chart | zooms around the pointer |
| `+` / `-` in the chart's corner | zooms around the middle |
| drag the chart sideways | pans it |
| hover, or touch and hold | a crosshair and a dot, with `x = ... y = ...` in the chart's own units |
| `reset` | back to the range the chart was posted with |

A zoomed or panned chart keeps its window in the saved state, so a reload does
not lose the part you were looking at. A chart drawn from a slider is redrawn
from the moved value; a chart that has nothing to do with a slider keeps the
samples it was posted with, as before.

A reply to a cell pins the value it was about (`pinned to @m9 10.38 pN`) and
shows both values if the cell later changes. Each thread has a Documents tab:
notes that can quote cells with `@m9`, and the quotes stay live.

## 11. Errors, and what they mean

| message | meaning |
| --- | --- |
| `cannot add J and a plain number` | the dimensions disagree; this box refuses rather than guessing |
| `unknown name "x" (no cell above, no built-in constant, no such unit)` | nothing defines it |
| `a calculation is a whole line: put the words before or after it on their own line` | prose glued onto a `=` line |
| `nothing in "x^2" depends on t: it uses "x", which is not defined here` | the variable named in `diff()` or `int()` is not the one in the expression |
| `cannot differentiate x^x ... Write it as exp(x * ln(x))` | the variable is in both the base and the exponent |
| `this box has no closed form for the integral of ...` | give limits instead |
| `row 2 has 1 entries but row 1 has 2` | a ragged matrix |
| `eigenvalues are supported up to 3 by 3` | the size limit, named |
| `the values in a column must have the same units: row 3 is ...` | a mixed data column |
| `the integrand is not finite at x = ...` | a singularity inside the limits |

## 12. Sharing a thread as a link

**Share**, in the thread header, packs the thread into one URL. The thread is
compressed and base64url-encoded into the fragment, so it never leaves the
browser and there is nothing to sign up for.

| what is in the link | what is not |
| --- | --- |
| messages, replies, cells, documents | results (recomputed on the other side) |
| where each slider was left | chart samples (redrawn from the expression) |
| the sender's name and the time | pinned values (recomputed) |

Opening a link adds the thread to your page as its own copy, tagged `link` in the
sidebar, with a banner naming who sent it. Your own threads are untouched. You
can reply, add cells, drag the sliders, edit the documents, and **Share** again:
the new link carries everything you added.

Whose words are whose: the sender's own messages arrive under the sender's name
rather than as "You". Open your own link and they stay yours.

Length, honestly:

| link length | what the panel says |
| --- | --- |
| up to about 2,000 characters | fits in a chat message |
| up to about 12,000 | opens in a browser; a chat app may wrap or cut it |
| beyond that | no link is offered: it says what is in the thread, which items are biggest, and offers to share without the documents |

A link that arrives cut off is reported as cut off. The page does not open half a
thread and leave you to notice.

The link is consumed when it opens: the fragment is dropped from the address bar,
so a reload does not make a second copy. It is a copy, not a live connection, and
sending it back is another link.

## 13. A live thread

**Make live**, in the Share panel, publishes the thread as one row on a server
(Supabase) and gives it a short id:

```
https://twouponedownquark-alt.github.io/labpad/#t=rudqvxihq2
```

Open that link anywhere and the thread is there. Both pages subscribe to the same
row, so a message, a cell, a document edit or a slider position posted on one side
appears on the other within a second or two, without a reload.

What the thread says about itself, in the banner under its title:

| banner | what it means |
| --- | --- |
| `live` + the id | connected: what you post is going out as you post it |
| `live` + "connecting" | the socket is still opening; your changes are queued |
| `offline` | the server cannot be reached; everything you add is kept in this browser and sent when it is back, with the reason shown underneath |

Two people writing at the same moment:

- a write only lands if nobody has written since the version it was based on; if
  someone has, the page reads their version, merges it in and writes the merged
  thread on top, so both messages survive;
- new messages and cells carry the writing browser's tag in their id (`m12-7k3a`),
  so two people adding a message at the same time do not overwrite each other;
- an edit to the same message from two sides keeps the newer one; nothing else is
  dropped;
- a slider drag posts once, when the drag settles.

Your name travels with what you write. Set it in the Share panel before you post,
or the other side sees `Guest`.

The v6 link still works, including on a live thread: **Share** builds a snapshot
link of the thread as it stands, and that link opens with no server at all.

## 14. What this version does not do

- A matrix cannot be stored in a cell name (`M = [[1,2],[3,4]]`); write it where
  it is used.
- Eigenvectors are not returned, only eigenvalues.
- Eigenvalues of a non-symmetric matrix above 3 by 3 are refused rather than
  approximated.
- `∇` and `∂` are for writing in a message. The engine has no gradient or
  partial derivative, and says so rather than pretending.
- Integrals are in one variable, over one interval.
- No accounts. A live thread is a row anyone with the id can read and write:
  there are no permissions, no presence and no ownership. The id is the only
  secret, and nothing deletes a row.
- A thread that is not live lives in this browser's local storage only, so it
  does not follow you to another device. A shared link carries a copy of a thread
  to another person.
- One live connection at a time: the page follows the live thread you have open.
- Uncertainties are first order: no Monte Carlo, no asymmetric errors, and no
  correlations between two columns that came from the same measurement.
- A column of values that each carry an error is summarised unweighted; the
  weighted mean is not computed.
- Fits are unweighted least squares: an error bar per point is not used as a
  weight.
- `solve()` handles one equation in one variable, and reports real roots. A
  complex pair is reported only when the equation is a quadratic.
- A slider drives one named value. Two sliders cannot share a name, and a slider
  cannot drive an expression: the handle replaces the number, not the formula.
- A chart zooms and pans, but it is still one curve on linear axes: no log
  scale, no second series, no legend, and the LaTeX export keeps the range the
  chart was posted with rather than the zoomed window.
- LaTeX export writes the formula, not the whole document: no preamble, no
  `\documentclass`.
