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

## 5. Constants, units and names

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

## 6. The cell box, references and documents

| you type | you get |
| --- | --- |
| `name = <expr>` | a cell that names a result; every cell below it, and any thread, can use the name |
| `@m9` | that exact cell, even if the name it defines is redefined further down |
| `@t1.m9` | that exact cell in thread t1 |
| `@t1.F_ceiling` | thread t1's current definition of that name |

A reply to a cell pins the value it was about (`pinned to @m9 10.38 pN`) and
shows both values if the cell later changes. Each thread has a Documents tab:
notes that can quote cells with `@m9`, and the quotes stay live.

## 7. Errors, and what they mean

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

## 8. What this version does not do

- A matrix cannot be stored in a cell name (`M = [[1,2],[3,4]]`); write it where
  it is used.
- Eigenvectors are not returned, only eigenvalues.
- Eigenvalues of a non-symmetric matrix above 3 by 3 are refused rather than
  approximated.
- `∇` and `∂` are for writing in a message. The engine has no gradient or
  partial derivative, and says so rather than pretending.
- Integrals are in one variable, over one interval.
- No accounts, no server: a thread lives in this browser's local storage, so it
  does not follow you to another device.
