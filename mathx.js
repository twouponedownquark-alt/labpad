/* mathx.js - the parts of the box that are not plain arithmetic: matrices with
 * a determinant and eigenvalues, calculus on the expression you just typed, and
 * summaries of a column of numbers.
 *
 * It sits on top of units.js and reuses its lexer and dimension arithmetic, so
 * a matrix entry, a derivative and a mean all keep the same unit rules as any
 * other expression. Works as a plain browser script (window.Mathx) and under
 * node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./units.js'));
  else root.Mathx = factory(root.Units);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  /* ------------------------------------------------------- quantity helpers */

  function addQ(a, b, op) {
    if (!U.dimEq(a.d, b.d)) {
      throw new Error('cannot ' + (op === '+' ? 'add' : 'subtract') + ' ' + U.unitLabel(a.d) + ' and ' + U.unitLabel(b.d));
    }
    return { v: op === '+' ? a.v + b.v : a.v - b.v, d: a.d };
  }

  function mulQ(a, b) { return { v: a.v * b.v, d: U.dimAdd(a.d, b.d, 1) }; }

  function divQ(a, b) {
    if (b.v === 0) throw new Error('division by zero');
    return { v: a.v / b.v, d: U.dimAdd(a.d, b.d, -1) };
  }

  function powQ(a, b) {
    if (!U.dimIsEmpty(b.d)) throw new Error('an exponent must be dimensionless, got ' + U.unitLabel(b.d));
    if (a.v === 0 && b.v <= 0) throw new Error('0 raised to a non-positive power');
    return { v: Math.pow(a.v, b.v), d: U.dimScale(a.d, b.v) };
  }

  function plainQ(q, who) {
    if (!U.dimIsEmpty(q.d)) throw new Error(who + ' needs a dimensionless argument, got ' + U.unitLabel(q.d));
    return q.v;
  }

  function fmtQ(q) { return U.formatQuantity(q).text; }

  /* --------------------------------------------------------------- matrices */

  // Split on `sep`, ignoring anything inside brackets or parentheses.
  function splitTop(s, sep) {
    var out = [];
    var depth = 0;
    var cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      if (c === sep && depth === 0) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);
    return out;
  }

  function bracket(s, open, close, what) {
    var t = String(s).trim();
    if (t.charAt(0) !== open || t.charAt(t.length - 1) !== close) {
      throw new Error(what + ' needs ' + open + ' ... ' + close + ', got "' + t.slice(0, 40) + '"');
    }
    return t.slice(1, t.length - 1).trim();
  }

  /**
   * Read a matrix literal: [[1,2],[3,4]] or a vector [1,2,3] (a column) /
   * [[1,2,3]] (a row). Every entry is an ordinary expression, evaluated with
   * units, so [[1 J, 2 J],[3 J, 4 J]] is a matrix of energies.
   */
  function parseMatrix(src, env, evalFn) {
    var t = String(src).trim();
    if (t.charAt(0) !== '[') return null;
    var inner = bracket(t, '[', ']', 'a matrix');
    if (!inner) throw new Error('an empty [] is not a matrix');
    var rows;
    if (inner.charAt(0) === '[') {
      rows = splitTop(inner, ',').map(function (chunk, r) {
        var body = bracket(chunk, '[', ']', 'row ' + (r + 1) + ' of the matrix');
        return splitTop(body, ',').map(function (e) { return e.trim(); });
      });
    } else {
      rows = [splitTop(inner, ',').map(function (e) { return e.trim(); })];
    }
    if (!rows.length || !rows[0].length) throw new Error('an empty [] is not a matrix');
    var width = rows[0].length;
    rows.forEach(function (r, i) {
      if (r.length !== width) {
        throw new Error('row ' + (i + 1) + ' has ' + r.length + ' entries but row 1 has ' + width + '; a matrix needs the same count in every row');
      }
      r.forEach(function (e, j) {
        if (!e) throw new Error('entry (' + (i + 1) + ',' + (j + 1) + ') of the matrix is empty');
      });
    });
    if (rows.length > 6 || width > 6) throw new Error('matrices are limited to 6 by 6 here, got ' + rows.length + ' by ' + width);

    var grid = rows.map(function (r, i) {
      return r.map(function (e, j) {
        var res = evalFn(e, env);
        if (!res.ok) throw new Error('entry (' + (i + 1) + ',' + (j + 1) + ') of the matrix: ' + res.error);
        return res.quantity;
      });
    });
    return {
      n: grid.length,
      m: width,
      rows: grid,
      isVector: grid.length === 1 || width === 1
    };
  }

  // LaTeX for KaTeX. Entries are shown as they format, units included, in
  // \text so a unit reads as a unit rather than a product of italic letters.
  function texText(s) {
    return String(s).replace(/[\\{}$&#^_%~]/g, function (c) { return '\\' + c; });
  }

  function matrixLatex(mat) {
    // A vector is drawn as a column, which is how it would be written on paper.
    if (mat.isVector) {
      var flat = [];
      mat.rows.forEach(function (r) { r.forEach(function (q) { flat.push(q); }); });
      return '\\begin{pmatrix}' + flat.map(function (q) { return '\\text{' + texText(fmtQ(q)) + '}'; }).join(' \\\\ ') + '\\end{pmatrix}';
    }
    var body = mat.rows.map(function (r) {
      return r.map(function (q) { return '\\text{' + texText(fmtQ(q)) + '}'; }).join(' & ');
    }).join(' \\\\ ');
    return '\\begin{pmatrix}' + body + '\\end{pmatrix}';
  }

  function isSquare(mat) { return mat.n === mat.m; }

  function detQ(mat) {
    if (!isSquare(mat)) throw new Error('det() needs a square matrix, got ' + mat.n + ' by ' + mat.m);
    var rows = mat.rows.map(function (r) { return r.slice(); });
    var n = rows.length;
    if (n === 1) return rows[0][0];
    if (n === 2) return addQ(mulQ(rows[0][0], rows[1][1]), mulQ(rows[0][1], rows[1][0]), '-');
    // Cofactor expansion along the first row. Quantities keep the dimension
    // arithmetic honest: a determinant whose terms disagree in units is an
    // error, not a number.
    var acc = null;
    for (var j = 0; j < n; j++) {
      var minor = rows.slice(1).map(function (r) { return r.filter(function (_v, k) { return k !== j; }); });
      var term = mulQ(rows[0][j], detQ({ rows: minor, n: n - 1, m: n - 1 }));
      if (j % 2 === 1) term = { v: -term.v, d: term.d };
      acc = acc === null ? term : addQ(acc, term, '+');
    }
    return acc;
  }

  function uniformDims(mat) {
    var first = mat.rows[0][0].d;
    for (var i = 0; i < mat.n; i++) {
      for (var j = 0; j < mat.m; j++) {
        if (!U.dimEq(mat.rows[i][j].d, first)) return null;
      }
    }
    return first;
  }

  function symmetric(A) {
    var n = A.length;
    var scale = 0;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) scale = Math.max(scale, Math.abs(A[i][j]));
    if (!scale) return true;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      if (Math.abs(A[i][j] - A[j][i]) > 1e-12 * scale) return false;
    }
    return true;
  }

  // Cyclic Jacobi: real, stable for symmetric matrices, and simple enough to
  // read. Returns the eigenvalues, ascending.
  function jacobi(A) {
    var n = A.length;
    var a = A.map(function (r) { return r.slice(); });
    for (var sweep = 0; sweep < 60; sweep++) {
      var off = 0;
      for (var p = 0; p < n; p++) for (var q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
      if (off < 1e-24) break;
      for (p = 0; p < n; p++) {
        for (q = p + 1; q < n; q++) {
          if (Math.abs(a[p][q]) < 1e-18) continue;
          var theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
          var t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
          var c = 1 / Math.sqrt(t * t + 1);
          var s = t * c;
          for (var k = 0; k < n; k++) {
            var akp = a[k][p];
            var akq = a[k][q];
            a[k][p] = c * akp - s * akq;
            a[k][q] = s * akp + c * akq;
          }
          for (k = 0; k < n; k++) {
            var apk = a[p][k];
            var aqk = a[q][k];
            a[p][k] = c * apk - s * aqk;
            a[q][k] = s * apk + c * aqk;
          }
        }
      }
    }
    var vals = [];
    for (var i = 0; i < n; i++) vals.push(a[i][i]);
    return vals.sort(function (x, y) { return x - y; });
  }

  // A general 3x3 through its characteristic polynomial: one real root, or
  // three, or a real root and a complex pair. No iteration and no guessing.
  function cubicEigen(A) {
    var tr = A[0][0] + A[1][1] + A[2][2];
    var m2 = (A[0][0] * A[1][1] - A[0][1] * A[1][0]) +
             (A[0][0] * A[2][2] - A[0][2] * A[2][0]) +
             (A[1][1] * A[2][2] - A[1][2] * A[2][1]);
    var det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) -
              A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) +
              A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
    var p = m2 - tr * tr / 3;
    var q = -2 * Math.pow(tr, 3) / 27 + tr * m2 / 3 - det;
    var shift = tr / 3;
    var disc = Math.pow(q / 2, 2) + Math.pow(p / 3, 3);
    var tol = 1e-12 * Math.max(1, Math.abs(p), Math.abs(q));
    if (disc > tol) {
      var sq = Math.sqrt(disc);
      var u = Math.cbrt(-q / 2 + sq);
      var v = Math.cbrt(-q / 2 - sq);
      var t1 = u + v;
      var re = -t1 / 2;
      var imSq = -q / t1 - re * re;
      var im = Math.sqrt(Math.max(0, imSq));
      return { real: [t1 + shift], complex: [{ re: re + shift, im: im }] };
    }
    if (disc < -tol) {
      var m = 2 * Math.sqrt(-p / 3);
      var arg = 3 * q / (p * m);
      arg = Math.max(-1, Math.min(1, arg));
      var phi = Math.acos(arg) / 3;
      var r1 = m * Math.cos(phi) + shift;
      var r2 = m * Math.cos(phi - 2 * Math.PI / 3) + shift;
      var r3 = m * Math.cos(phi - 4 * Math.PI / 3) + shift;
      return { real: [r1, r2, r3].sort(function (x, y) { return x - y; }), complex: [] };
    }
    // repeated roots
    var u2 = Math.cbrt(-q / 2);
    var a1 = 2 * u2 + shift;
    var a2 = -u2 + shift;
    return { real: [Math.min(a1, a2), Math.max(a1, a2)], complex: [] };
  }

  // Eigenvalues of a general real matrix: symmetric by Jacobi, 2x2 in closed
  // form, 3x3 by the standard trigonometric cubic. Anything else is refused
  // rather than approximated.
  function eigenNumbers(A) {
    var n = A.length;
    if (n === 1) return { real: [A[0][0]], complex: [] };
    if (symmetric(A)) return { real: jacobi(A), complex: [] };
    if (n === 2) {
      var tr = A[0][0] + A[1][1];
      var det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
      var disc = tr * tr / 4 - det;
      if (disc >= 0) {
        var r = Math.sqrt(disc);
        return { real: [tr / 2 - r, tr / 2 + r], complex: [] };
      }
      return { real: [], complex: [{ re: tr / 2, im: Math.sqrt(-disc) }] };
    }
    if (n === 3) return cubicEigen(A);
    throw new Error('eigenvalues are supported up to 3 by 3 for a non-symmetric matrix; ' +
      'this one is ' + n + ' by ' + n + '. A symmetric matrix of any size up to 6 works.');
  }

  function eigQ(mat) {
    if (!isSquare(mat)) throw new Error('eig() needs a square matrix, got ' + mat.n + ' by ' + mat.m);
    var dims = uniformDims(mat);
    if (!dims) {
      throw new Error('eigenvalues need every entry of the matrix in the same units; ' +
        'this one mixes ' + U.unitLabel(mat.rows[0][0].d) + ' with something else');
    }
    var A = mat.rows.map(function (r) { return r.map(function (q) { return q.v; }); });
    var out = eigenNumbers(A);
    var scale = 0;
    A.forEach(function (row) { row.forEach(function (x) { scale = Math.max(scale, Math.abs(x)); }); });
    var eps = 1e-12 * (scale || 1);
    function snap(x) { return Math.abs(x) < eps ? 0 : x; }
    var real = out.real.map(function (v) { return { v: snap(v), d: dims }; });
    var complex = out.complex.map(function (c) {
      return { re: { v: snap(c.re), d: dims }, im: { v: snap(c.im), d: dims } };
    });
    return { real: real, complex: complex };
  }

  function normQ(mat) {
    var dims = uniformDims(mat);
    if (!dims) throw new Error('the entries of a vector must share units to take its length');
    var s = 0;
    mat.rows.forEach(function (r) { r.forEach(function (q) { s += q.v * q.v; }); });
    return { v: Math.sqrt(s), d: dims };
  }

  /* --------------------------------------------------------------- calculus */

  // A derivative that is exact beats a finite difference that is nearly right,
  // so the box parses the expression into a small tree and differentiates it
  // symbolically. The tree keeps quantities at its leaves, so units survive the
  // differentiation and the dimension checker still applies at every step.

  function z() { return U.zeroDims(); }
  function nnode(v, d) { return { t: 'num', q: { v: v, d: d || z() } }; }
  var ZERO = nnode(0);
  var ONE = nnode(1);
  var TWO = nnode(2);

  function isNum(n, v) {
    if (!n || n.t !== 'num') return false;
    if (v === undefined) return true;
    return U.dimIsEmpty(n.q.d) && n.q.v === v;
  }

  function hasVar(n) {
    if (!n) return false;
    if (n.t === 'var') return true;
    if (n.t === 'num') return false;
    if (n.a && hasVar(n.a)) return true;
    if (n.b && hasVar(n.b)) return true;
    if (n.args) {
      for (var i = 0; i < n.args.length; i++) if (hasVar(n.args[i])) return true;
    }
    return false;
  }

  // Same grammar and precedence as the evaluator in units.js, so `3 J * x^2`
  // means the same thing whether it is differentiated or just evaluated.
  function parseAst(src, varName, env, evalFn) {
    var tokens = U.tokenize(src);
    if (!tokens.length) throw new Error('nothing to work on');
    var i = 0;
    function peek() { return tokens[i]; }
    function take() { return tokens[i++]; }

    function expr() {
      var left = term();
      for (;;) {
        var t = peek();
        if (!t || (t.v !== '+' && t.v !== '-')) break;
        take();
        left = { t: t.v === '+' ? 'add' : 'sub', a: left, b: term() };
      }
      return left;
    }
    function implicit() {
      var left = unary();
      for (;;) {
        var t = peek();
        if (t && (t.type === 'num' || t.type === 'id' || t.v === '(')) left = { t: 'mul', a: left, b: unary() };
        else return left;
      }
    }
    function term() {
      var left = implicit();
      for (;;) {
        var t = peek();
        if (!t) break;
        if (t.v === '*' || t.v === '/') {
          take();
          left = { t: t.v === '*' ? 'mul' : 'div', a: left, b: implicit() };
        } else break;
      }
      return left;
    }
    function unary() {
      var t = peek();
      if (t && (t.v === '-' || t.v === '+')) {
        take();
        var q = unary();
        return t.v === '-' ? { t: 'neg', a: q } : q;
      }
      return power();
    }
    function power() {
      var base = primary();
      if (peek() && peek().v === '^') { take(); return { t: 'pow', a: base, b: unary() }; }
      return base;
    }
    function primary() {
      var t = take();
      if (!t) throw new Error('the expression ends too early');
      if (t.type === 'num') return nnode(t.v);
      if (t.v === '(') {
        var inner = expr();
        var close = take();
        if (!close || close.v !== ')') throw new Error('missing a closing ")"');
        return inner;
      }
      if (t.type === 'id') {
        if (peek() && peek().v === '(') {
          take();
          var args = [];
          if (peek() && peek().v !== ')') {
            args.push(expr());
            while (peek() && peek().v === ',') { take(); args.push(expr()); }
          }
          var end = take();
          if (!end || end.v !== ')') throw new Error('missing a closing ")" after ' + t.name);
          return { t: 'call', name: t.name, args: args };
        }
        if (t.name === varName) return { t: 'var', name: varName };
        var res = evalFn(t.name, env);
        if (!res.ok) throw new Error(res.error);
        return { t: 'num', q: res.quantity };
      }
      throw new Error('unexpected "' + t.v + '"');
    }

    var root = expr();
    if (peek()) throw new Error('unexpected "' + peek().v + '"');
    return root;
  }

  function fold2(op, a, b) {
    try {
      if (op === '+') return addQ(a, b, '+');
      if (op === '-') return addQ(a, b, '-');
      if (op === '*') return mulQ(a, b);
      if (op === '/') return divQ(a, b);
      if (op === '^') return powQ(a, b);
    } catch (e) { return null; }
    return null;
  }

  // Fold what can be folded and drop the neutral terms, so the derivative that
  // comes out reads like something a person would have written.
  function simplify(n) {
    if (!n || n.t === 'num' || n.t === 'var') return n;
    if (n.t === 'neg') {
      var a0 = simplify(n.a);
      if (isNum(a0)) return nnode(-a0.q.v, a0.q.d);
      if (a0.t === 'neg') return a0.a;
      return { t: 'neg', a: a0 };
    }
    if (n.t === 'call') return { t: 'call', name: n.name, args: n.args.map(simplify) };
    var a = simplify(n.a);
    var b = simplify(n.b);
    if (n.t === 'add' || n.t === 'sub') {
      if (n.t === 'add' && b.t === 'neg') return simplify({ t: 'sub', a: a, b: b.a });
      if (n.t === 'sub' && b.t === 'neg') return simplify({ t: 'add', a: a, b: b.a });
      if (n.t === 'add') {
        if (isNum(a, 0)) return b;
        if (isNum(b, 0)) return a;
      } else if (isNum(b, 0)) return a;
      if (isNum(a) && isNum(b)) {
        var s = fold2(n.t === 'add' ? '+' : '-', a.q, b.q);
        if (s) return { t: 'num', q: s };
      }
      return { t: n.t, a: a, b: b };
    }
    if (n.t === 'mul') {
      if (isNum(a, 0) || isNum(b, 0)) return ZERO;
      if (isNum(a, 1)) return b;
      if (isNum(b, 1)) return a;
      if (isNum(a) && isNum(b)) {
        var m = fold2('*', a.q, b.q);
        if (m) return { t: 'num', q: m };
      }
      if (a.t === 'neg') return simplify({ t: 'neg', a: { t: 'mul', a: a.a, b: b } });
      if (b.t === 'neg') return simplify({ t: 'neg', a: { t: 'mul', a: a, b: b.a } });
      if (isNum(a, -1)) return { t: 'neg', a: b };
      if (isNum(b, -1)) return { t: 'neg', a: a };
      if (isNum(a) && b.t === 'neg') return simplify({ t: 'mul', a: nnode(-a.q.v, a.q.d), b: b.a });
      if (isNum(b) && a.t === 'neg') return simplify({ t: 'mul', a: nnode(-b.q.v, b.q.d), b: a.a });
      if (isNum(a) && b.t === 'mul' && isNum(b.a)) {
        var m2 = fold2('*', a.q, b.a.q);
        if (m2) return simplify({ t: 'mul', a: { t: 'num', q: m2 }, b: b.b });
      }
      return { t: 'mul', a: a, b: b };
    }
    if (n.t === 'div') {
      if (isNum(a, 0)) return ZERO;
      if (isNum(b, 1)) return a;
      if (isNum(a) && isNum(b)) {
        var d = fold2('/', a.q, b.q);
        if (d) return { t: 'num', q: d };
      }
      // exp(-x/2) / -0.5 reads better as -2*exp(-x/2)
      if (isNum(b) && b.q.v !== 0) {
        var inv = fold2('/', ONE.q, b.q);
        if (inv) return simplify({ t: 'mul', a: { t: 'num', q: inv }, b: a });
      }
      return { t: 'div', a: a, b: b };
    }
    if (n.t === 'pow') {
      if (isNum(b, 1)) return a;
      if (isNum(b, 0)) return ONE;
      if (isNum(a) && isNum(b)) {
        var p = fold2('^', a.q, b.q);
        if (p) return { t: 'num', q: p };
      }
      return { t: 'pow', a: a, b: b };
    }
    return n;
  }

  // Precedence-aware printing, so what comes back can be typed straight back
  // into the box: 1 add, 2 mul, 3 power/unary, 4 atom.
  function render(n, ctx) {
    ctx = ctx || 1;
    var s, p;
    if (n.t === 'num') {
      s = fmtQ(n.q);
      p = U.dimIsEmpty(n.q.d) ? 4 : 3;
      return p < ctx ? '(' + s + ')' : s;
    }
    if (n.t === 'var') return n.name || 'x';
    if (n.t === 'neg') return '-' + render(n.a, 3);
    if (n.t === 'call') return n.name + '(' + n.args.map(function (a) { return render(a, 1); }).join(', ') + ')';
    if (n.t === 'add' || n.t === 'sub') {
      s = render(n.a, 1) + (n.t === 'add' ? ' + ' : ' - ') + render(n.b, 2);
      return 1 < ctx ? '(' + s + ')' : s;
    }
    if (n.t === 'mul') {
      s = render(n.a, 3) + '*' + render(n.b, 3);
      return 3 < ctx ? '(' + s + ')' : s;
    }
    if (n.t === 'div') {
      s = render(n.a, 3) + '/' + render(n.b, 4);
      return 3 < ctx ? '(' + s + ')' : s;
    }
    s = render(n.a, 4) + '^' + render(n.b, 3);
    return 3 < ctx ? '(' + s + ')' : s;
  }

  function d(node, varName) {
    var t = node.t;
    if (t === 'num') return ZERO;
    if (t === 'var') return ONE;
    if (t === 'neg') return { t: 'neg', a: d(node.a, varName) };
    if (t === 'add' || t === 'sub') {
      return { t: t, a: d(node.a, varName), b: d(node.b, varName) };
    }
    if (t === 'mul') {
      return {
        t: 'add',
        a: { t: 'mul', a: d(node.a, varName), b: node.b },
        b: { t: 'mul', a: node.a, b: d(node.b, varName) }
      };
    }
    if (t === 'div') {
      return {
        t: 'div',
        a: { t: 'sub', a: { t: 'mul', a: d(node.a, varName), b: node.b }, b: { t: 'mul', a: node.a, b: d(node.b, varName) } },
        b: { t: 'pow', a: node.b, b: TWO }
      };
    }
    if (t === 'pow') {
      var baseHas = hasVar(node.a);
      var expHas = hasVar(node.b);
      if (!expHas) {
        // u^n with n constant: n * u^(n-1) * u'
        return {
          t: 'mul',
          a: { t: 'mul', a: node.b, b: { t: 'pow', a: node.a, b: { t: 'sub', a: node.b, b: ONE } } },
          b: d(node.a, varName)
        };
      }
      if (!baseHas) {
        // a^u with a constant: a^u * ln(a) * u'
        return {
          t: 'mul',
          a: { t: 'mul', a: node, b: { t: 'call', name: 'ln', args: [node.a] } },
          b: d(node.b, varName)
        };
      }
      throw new Error('cannot differentiate ' + render(node, 1) + ' with respect to ' + varName +
        ': the variable is in both the base and the exponent. Write it as exp(' + render(node.b, 1) +
        ' * ln(' + render(node.a, 1) + ')).');
    }
    if (t === 'call') {
      if (node.args.length !== 1) throw new Error(node.name + '() takes one argument here');
      var a = node.args[0];
      var da = d(a, varName);
      var name = node.name;
      if (name === 'sin') return { t: 'mul', a: { t: 'call', name: 'cos', args: [a] }, b: da };
      if (name === 'cos') return { t: 'neg', a: { t: 'mul', a: { t: 'call', name: 'sin', args: [a] }, b: da } };
      if (name === 'tan') return { t: 'div', a: da, b: { t: 'pow', a: { t: 'call', name: 'cos', args: [a] }, b: TWO } };
      if (name === 'exp') return { t: 'mul', a: node, b: da };
      if (name === 'ln') return { t: 'div', a: da, b: a };
      if (name === 'log10' || name === 'log') {
        return { t: 'div', a: da, b: { t: 'mul', a: a, b: { t: 'call', name: 'ln', args: [nnode(10)] } } };
      }
      if (name === 'sqrt') return { t: 'div', a: da, b: { t: 'mul', a: TWO, b: node } };
      if (name === 'abs') {
        throw new Error('abs() has a corner at 0 and no derivative here; differentiate the expression inside it');
      }
      throw new Error('cannot differentiate ' + name + '(); it has no rule in this box');
    }
    throw new Error('cannot differentiate that expression');
  }

  // Evaluate a tree at one value of the variable, with the same dimension rules
  // as the rest of the box.
  function evalAst(node, varName, value) {
    var t = node.t;
    if (t === 'num') return node.q;
    if (t === 'var') return value;
    if (t === 'neg') { var q0 = evalAst(node.a, varName, value); return { v: -q0.v, d: q0.d }; }
    if (t === 'add') return addQ(evalAst(node.a, varName, value), evalAst(node.b, varName, value), '+');
    if (t === 'sub') return addQ(evalAst(node.a, varName, value), evalAst(node.b, varName, value), '-');
    if (t === 'mul') return mulQ(evalAst(node.a, varName, value), evalAst(node.b, varName, value));
    if (t === 'div') return divQ(evalAst(node.a, varName, value), evalAst(node.b, varName, value));
    if (t === 'pow') return powQ(evalAst(node.a, varName, value), evalAst(node.b, varName, value));
    if (t === 'call') {
      var x = evalAst(node.args[0], varName, value);
      var name = node.name;
      if (name === 'sin') return { v: Math.sin(plainQ(x, 'sin()')), d: z() };
      if (name === 'cos') return { v: Math.cos(plainQ(x, 'cos()')), d: z() };
      if (name === 'tan') return { v: Math.tan(plainQ(x, 'tan()')), d: z() };
      if (name === 'exp') return { v: Math.exp(plainQ(x, 'exp()')), d: z() };
      if (name === 'ln' || name === 'log10' || name === 'log') {
        var pv = plainQ(x, name + '()');
        if (!(pv > 0)) throw new Error(name + '() needs a positive argument, got ' + U.fmtNumber(pv));
        return { v: name === 'ln' ? Math.log(pv) : Math.log10(pv), d: z() };
      }
      if (name === 'sqrt') {
        if (x.v < 0) throw new Error('sqrt() of a negative number');
        var half = U.dimScale(x.d, 0.5);
        if (!U.dimEq(U.dimScale(half, 2), x.d)) throw new Error('sqrt() needs even unit exponents, got ' + U.unitLabel(x.d));
        return { v: Math.sqrt(x.v), d: half };
      }
      if (name === 'abs') return { v: Math.abs(x.v), d: x.d };
      throw new Error('unknown function "' + name + '()"');
    }
    throw new Error('cannot evaluate that expression');
  }

  /* --------------------------------------------------------------- integrals */

  // Composite Simpson. Quantities all the way through, so an integral of a
  // force over a distance comes out in joules without a separate rule.
  function simpson(node, varName, a, b, n) {
    var span = addQ(b, a, '-');
    var h = divQ(span, { v: n, d: z() });
    var acc = null;
    for (var i = 0; i <= n; i++) {
      var x = addQ(a, mulQ(divQ(span, { v: n, d: z() }), { v: i, d: z() }), '+');
      var f = evalAst(node, varName, x);
      if (!isFinite(f.v)) {
        throw new Error('the integrand is not finite at ' + varName + ' = ' + fmtQ(x) +
          ', so the integral does not exist over that range');
      }
      var w = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2);
      var term = mulQ(f, { v: w, d: z() });
      acc = acc === null ? term : addQ(acc, term, '+');
    }
    return mulQ(acc, divQ(h, { v: 3, d: z() }));
  }

  function integrateNumeric(node, varName, a, b) {
    var coarse = simpson(node, varName, a, b, 200);
    var fine = simpson(node, varName, a, b, 2000);
    var scale = Math.abs(fine.v) || 1;
    if (Math.abs(fine.v - coarse.v) > 1e-6 * scale) {
      var finer = simpson(node, varName, a, b, 8000);
      return { q: finer, converged: Math.abs(finer.v - fine.v) <= 1e-5 * (Math.abs(finer.v) || 1) };
    }
    return { q: fine, converged: true };
  }

  // A linear function of the variable, if the node is one: k*x + c.
  function linear(node) {
    if (node.t === 'var') return { k: { v: 1, d: z() }, c: { v: 0, d: z() } };
    if (node.t === 'num') return { k: { v: 0, d: z() }, c: node.q };
    if (node.t === 'neg') {
      var m = linear(node.a);
      return m ? { k: { v: -m.k.v, d: m.k.d }, c: { v: -m.c.v, d: m.c.d } } : null;
    }
    if (node.t === 'add' || node.t === 'sub') {
      var l = linear(node.a);
      var r = linear(node.b);
      if (!l || !r) return null;
      try {
        return { k: addQ(l.k, r.k, node.t === 'add' ? '+' : '-'), c: addQ(l.c, r.c, node.t === 'add' ? '+' : '-') };
      } catch (e) { return null; }
    }
    if (node.t === 'mul') {
      if (!hasVar(node.a)) { var mb = linear(node.b); if (!mb) return null; return { k: mulQ(node.a.q, mb.k), c: mulQ(node.a.q, mb.c) }; }
      if (!hasVar(node.b)) { var ma = linear(node.a); if (!ma) return null; return { k: mulQ(node.b.q, ma.k), c: mulQ(node.b.q, ma.c) }; }
      return null;
    }
    if (node.t === 'div' && !hasVar(node.b)) {
      var md = linear(node.a);
      if (!md) return null;
      return { k: divQ(md.k, node.b.q), c: divQ(md.c, node.b.q) };
    }
    return null;
  }

  // The closed forms this box knows. Anything else returns null, and the caller
  // says so instead of inventing an answer.
  function anti(node, varName) {
    var t = node.t;
    if (t === 'num') return { t: 'mul', a: node, b: { t: 'var', name: varName } };
    if (t === 'var') return { t: 'div', a: { t: 'pow', a: node, b: TWO }, b: TWO };
    if (t === 'neg') { var a0 = anti(node.a, varName); return a0 ? { t: 'neg', a: a0 } : null; }
    if (t === 'add' || t === 'sub') {
      var la = anti(node.a, varName);
      var lb = anti(node.b, varName);
      if (!la || !lb) return null;
      return { t: t, a: la, b: lb };
    }
    if (t === 'mul') {
      if (!hasVar(node.a)) { var rb = anti(node.b, varName); return rb ? { t: 'mul', a: node.a, b: rb } : null; }
      if (!hasVar(node.b)) { var ra = anti(node.a, varName); return ra ? { t: 'mul', a: node.b, b: ra } : null; }
      return null;
    }
    if (t === 'div') {
      if (!hasVar(node.b)) {
        var q = anti(node.a, varName);
        return q ? { t: 'div', a: q, b: node.b } : null;
      }
      if (!hasVar(node.a)) {
        var lin = linear(node.b);
        if (lin && lin.k.v !== 0) {
          return { t: 'mul', a: { t: 'div', a: node.a, b: { t: 'num', q: lin.k } }, b: { t: 'call', name: 'ln', args: [node.b] } };
        }
      }
      return null;
    }
    if (t === 'pow') {
      if (node.a.t === 'var' && !hasVar(node.b)) {
        if (isNum(node.b, -1)) return { t: 'call', name: 'ln', args: [node.a] };
        var nPlus = { t: 'add', a: node.b, b: ONE };
        return { t: 'div', a: { t: 'pow', a: node.a, b: nPlus }, b: nPlus };
      }
      return null;
    }
    if (t === 'call') {
      var arg = node.args[0];
      var ln2 = linear(arg);
      if (!ln2 || ln2.k.v === 0) return null;
      var kNode = { t: 'num', q: ln2.k };
      if (node.name === 'sin') return { t: 'div', a: { t: 'neg', a: { t: 'call', name: 'cos', args: [arg] } }, b: kNode };
      if (node.name === 'cos') return { t: 'div', a: { t: 'call', name: 'sin', args: [arg] }, b: kNode };
      if (node.name === 'exp') return { t: 'div', a: { t: 'call', name: 'exp', args: [arg] }, b: kNode };
      if (node.name === 'ln') {
        var xl = { t: 'mul', a: arg, b: { t: 'call', name: 'ln', args: [arg] } };
        return { t: 'div', a: { t: 'sub', a: xl, b: arg }, b: kNode };
      }
      return null;
    }
    return null;
  }

  /* ------------------------------------------------------------ data blocks */

  // A column of numbers, as quantities, summarised. Spread is the sample
  // standard deviation, because a repeat series is a sample.
  function summarize(values) {
    if (!values.length) throw new Error('there are no numbers in that column');
    var dims = values[0].d;
    for (var i = 1; i < values.length; i++) {
      if (!U.dimEq(values[i].d, dims)) {
        throw new Error('the values in a column must have the same units: row ' + (i + 1) +
          ' is ' + U.unitLabel(values[i].d) + ', row 1 is ' + U.unitLabel(dims));
      }
    }
    var n = values.length;
    var sum = 0;
    values.forEach(function (q) { sum += q.v; });
    var mean = sum / n;
    var sq = 0;
    values.forEach(function (q) { sq += (q.v - mean) * (q.v - mean); });
    var sd = n > 1 ? Math.sqrt(sq / (n - 1)) : 0;
    var sorted = values.map(function (q) { return q.v; }).sort(function (a, b) { return a - b; });
    var median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    return {
      n: n,
      dims: dims,
      mean: { v: mean, d: dims },
      sd: { v: sd, d: dims },
      sem: { v: n > 1 ? sd / Math.sqrt(n) : 0, d: dims },
      median: { v: median, d: dims },
      min: { v: sorted[0], d: dims },
      max: { v: sorted[n - 1], d: dims }
    };
  }

  // Least squares y = a + b x, with r^2, and the units of y and y/x.
  function fit(xs, ys) {
    if (xs.length !== ys.length) throw new Error('the two columns have different lengths');
    if (xs.length < 2) throw new Error('a straight line needs at least two points');
    var sx = summarize(xs);
    var sy = summarize(ys);
    var n = xs.length;
    var mx = sx.mean.v;
    var my = sy.mean.v;
    var sxx = 0;
    var sxy = 0;
    var syy = 0;
    for (var i = 0; i < n; i++) {
      sxx += (xs[i].v - mx) * (xs[i].v - mx);
      sxy += (xs[i].v - mx) * (ys[i].v - my);
      syy += (ys[i].v - my) * (ys[i].v - my);
    }
    if (!(sxx > 0)) throw new Error('the x values are all the same, so there is no line to fit');
    var slope = sxy / sxx;
    var intercept = my - slope * mx;
    var r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
    return {
      n: n,
      slope: { v: slope, d: U.dimAdd(sy.dims, sx.dims, -1) },
      intercept: { v: intercept, d: sy.dims },
      r2: r2,
      xDims: sx.dims,
      yDims: sy.dims
    };
  }

  /* ------------------------------------------------------- the special forms */

  // These are written as functions so a formula can be given one: det(...),
  // eig(...), diff(...), int(...). Everything else goes to the ordinary
  // evaluator, which is where units, constants and conversions live.

  var SPECIAL = {};

  function outerCall(text) {
    var m = /^([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(text);
    if (!m) return null;
    var depth = 0;
    var start = m[0].length - 1;
    for (var i = start; i < text.length; i++) {
      var c = text.charAt(i);
      if (c === '(') depth++;
      else if (c === ')') {
        depth--;
        if (depth === 0) {
          if (i !== text.length - 1) return null;
          return { name: m[1], inner: text.slice(start + 1, i) };
        }
      }
    }
    return null;
  }

  function eigList(e) {
    var parts = e.real.map(function (q) { return fmtQ(q); });
    e.complex.forEach(function (c) {
      var im = U.dimIsEmpty(c.im.d)
        ? U.fmtNumber(Math.abs(c.im.v)) + 'i'
        : fmtQ({ v: Math.abs(c.im.v), d: c.im.d }) + '·i';
      parts.push(fmtQ(c.re) + ' ± ' + im);
    });
    return parts.join(', ');
  }

  function matrixResult(mat) {
    var flat = 0;
    mat.rows.forEach(function (r) { flat += r.length; });
    var out = {
      ok: true,
      kind: 'matrix',
      text: mat.isVector ? flat + '-entry vector' : mat.n + '×' + mat.m + ' matrix',
      latex: matrixLatex(mat),
      quantity: null,
      extras: []
    };
    if (isSquare(mat)) {
      try { out.extras.push('det = ' + fmtQ(detQ(mat))); } catch (e) { out.extras.push('det: ' + e.message); }
      try { out.extras.push('eigenvalues ' + eigList(eigQ(mat))); } catch (e2) { out.extras.push('eigenvalues: ' + e2.message); }
    }
    if (mat.isVector) {
      try { out.extras.push('|v| = ' + fmtQ(normQ(mat))); } catch (e3) { out.extras.push('|v|: ' + e3.message); }
    }
    return out;
  }

  function varNameOf(text, who) {
    var t = String(text).trim();
    if (!/^[A-Za-z_µμÅΩħℏ\u0391-\u03a9\u03b1-\u03c9][A-Za-z0-9_µμÅΩħℏ\u0391-\u03a9\u03b1-\u03c9]*$/.test(t)) {
      throw new Error(who + ' needs a variable name as its second argument, like ' + who + '(x^2, x); got "' + t.slice(0, 30) + '"');
    }
    return t;
  }

  SPECIAL.det = function (inner, env) {
    var mat = parseMatrix(inner, env, evaluate);
    if (!mat) throw new Error('det() needs a matrix written out, like det([[1,2],[3,4]])');
    var q = detQ(mat);
    return {
      ok: true,
      text: fmtQ(q),
      quantity: q,
      extras: ['determinant of a ' + mat.n + '×' + mat.m + ' matrix']
    };
  };

  SPECIAL.eig = function (inner, env) {
    var mat = parseMatrix(inner, env, evaluate);
    if (!mat) throw new Error('eig() needs a matrix written out, like eig([[2,1],[1,2]])');
    var e = eigQ(mat);
    return {
      ok: true,
      kind: 'eigen',
      text: eigList(e),
      extras: ['eigenvalues of a ' + mat.n + '×' + mat.m + ' matrix']
    };
  };

  // A typo in the variable name is the most common way to get a wrong-looking
  // answer, so it is reported as one rather than as an unknown name.
  function parseAstHint(src, varName, env, who) {
    try {
      return parseAst(src, varName, env, evaluate);
    } catch (e) {
      var m = /unknown name "([^"]+)"/.exec(e && e.message ? e.message : '');
      if (m) {
        throw new Error('nothing in "' + src + '" depends on ' + varName + ': it uses "' + m[1] +
          '", which is not defined here. ' + who + ' works on the variable named in its second argument.');
      }
      throw e;
    }
  }

  SPECIAL.diff = function (inner, env) {
    var args = splitTop(inner, ',');
    if (args.length !== 2 && args.length !== 3) {
      throw new Error('diff() takes diff(expression, x), or diff(expression, x, value) for the slope at one point');
    }
    var exprSrc = args[0].trim();
    var varName = varNameOf(args[1], 'diff()');
    var ast = parseAstHint(exprSrc, varName, env, 'diff()');
    if (!hasVar(ast)) {
      throw new Error('nothing in "' + exprSrc + '" depends on ' + varName + ', so the derivative is 0. ' +
        'Check that ' + varName + ' is the variable you used.');
    }
    var dd = simplify(d(ast, varName));
    var formula = render(dd, 1);
    if (args.length === 3) {
      var atRes = evaluate(args[2].trim(), env);
      if (!atRes.ok) throw new Error('the value after the variable: ' + atRes.error);
      var val = evalAst(dd, varName, atRes.quantity);
      return {
        ok: true,
        text: fmtQ(val),
        quantity: val,
        extras: ['d/d' + varName + ' of ' + exprSrc + ' = ' + formula, 'at ' + varName + ' = ' + fmtQ(atRes.quantity)]
      };
    }
    var extras = ['derivative of ' + exprSrc + ' with respect to ' + varName];
    if (Object.prototype.hasOwnProperty.call(env, varName)) {
      try {
        var here = evalAst(dd, varName, env[varName]);
        extras.push('at ' + varName + ' = ' + fmtQ(env[varName]) + ' it is ' + fmtQ(here));
      } catch (e) { /* the derivative may need a positive base, say */ }
    }
    return { ok: true, kind: 'formula', text: formula, extras: extras };
  };

  SPECIAL.int = function (inner, env) {
    var args = splitTop(inner, ',');
    if (args.length !== 2 && args.length !== 4) {
      throw new Error('int() takes int(expression, x, a, b) for a definite integral, or int(expression, x) for an antiderivative');
    }
    var exprSrc = args[0].trim();
    var varName = varNameOf(args[1], 'int()');
    var ast = parseAstHint(exprSrc, varName, env, 'int()');
    var extras = [];
    if (!hasVar(ast)) extras.push('the integrand does not depend on ' + varName);

    if (args.length === 4) {
      var aRes = evaluate(args[2].trim(), env);
      if (!aRes.ok) throw new Error('the lower limit: ' + aRes.error);
      var bRes = evaluate(args[3].trim(), env);
      if (!bRes.ok) throw new Error('the upper limit: ' + bRes.error);
      if (!U.dimEq(aRes.quantity.d, bRes.quantity.d)) {
        throw new Error('the two limits must have the same units: ' + U.unitLabel(aRes.quantity.d) +
          ' and ' + U.unitLabel(bRes.quantity.d));
      }
      if (aRes.quantity.v === bRes.quantity.v) {
        return { ok: true, text: '0', quantity: { v: 0, d: z() }, extras: ['the two limits are the same point'] };
      }
      var res = integrateNumeric(ast, varName, aRes.quantity, bRes.quantity);
      extras.push('integral of ' + exprSrc + ' over ' + varName + ' = ' + fmtQ(aRes.quantity) + ' to ' + fmtQ(bRes.quantity));
      if (!res.converged) extras.push('the value did not settle at this resolution, so treat the last digits with care');
      return { ok: true, text: fmtQ(res.q), quantity: res.q, extras: extras };
    }

    var a2 = anti(ast, varName);
    if (!a2) {
      throw new Error('this box has no closed form for the integral of ' + exprSrc + ' with respect to ' + varName +
        '. Give the limits instead: int(' + exprSrc + ', ' + varName + ', a, b)');
    }
    extras.unshift('antiderivative of ' + exprSrc + ' with respect to ' + varName);
    return { ok: true, kind: 'formula', text: render(simplify(a2), 1) + ' + C', extras: extras };
  };

  /* ------------------------------------------------------------ model fits */

  // A straight line is the fit everyone starts with and the one that is least
  // often right. These are the three models a lab actually fits, each returned
  // with its parameters, the uncertainty on every parameter, and r squared.
  // Levenberg-Marquardt on a numerical Jacobian, so no derivative has to be
  // written out by hand for each model.

  var KEYS = Object.keys(z());

  function matVec(A, x) {
    return A.map(function (row) {
      var s = 0;
      for (var j = 0; j < x.length; j++) s += row[j] * x[j];
      return s;
    });
  }

  function dot(a, b) {
    var s = 0;
    for (var i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }

  // Gauss-Jordan with partial pivoting. Returns null when the system is
  // singular, which is how a fit says "these parameters are not separable"
  // instead of handing back a made-up error bar.
  function invert(A) {
    var n = A.length;
    var M = A.map(function (row, i) {
      var out = row.slice();
      for (var j = 0; j < n; j++) out.push(i === j ? 1 : 0);
      return out;
    });
    for (var c = 0; c < n; c++) {
      var piv = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (Math.abs(M[piv][c]) < 1e-300) return null;
      var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp;
      var d = M[c][c];
      for (var k = 0; k < 2 * n; k++) M[c][k] /= d;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === c) continue;
        var f = M[r2][c];
        if (!f) continue;
        for (var k2 = 0; k2 < 2 * n; k2++) M[r2][k2] -= f * M[c][k2];
      }
    }
    return M.map(function (row) { return row.slice(n); });
  }

  var MODELS = {
    exp: {
      label: 'exponential',
      params: ['A', 'tau', 'C'],
      // y = A exp(-(x-x0)/tau) + C
      fn: function (p, x, x0) { return p[0] * Math.exp(-(x - x0) / p[1]) + p[2]; },
      start: function (xs, ys) {
        var n = xs.length;
        var lo = Math.min.apply(null, ys);
        var hi = Math.max.apply(null, ys);
        var span = Math.max.apply(null, xs) - Math.min.apply(null, xs) || 1;
        return [hi - lo, span / 3, lo];
      }
    },
    gauss: {
      label: 'gaussian',
      params: ['A', 'mu', 'sigma', 'C'],
      fn: function (p, x) {
        var zz = (x - p[1]) / p[2];
        return p[0] * Math.exp(-0.5 * zz * zz) + p[3];
      },
      start: function (xs, ys) {
        var lo = Math.min.apply(null, ys);
        var hi = Math.max.apply(null, ys);
        var at = 0;
        for (var i = 1; i < ys.length; i++) if (ys[i] > ys[at]) at = i;
        var span = Math.max.apply(null, xs) - Math.min.apply(null, xs) || 1;
        return [hi - lo, xs[at], span / 6, lo];
      }
    },
    power: {
      label: 'power law',
      params: ['A', 'b'],
      // y = A x^b
      fn: function (p, x) { return p[0] * Math.pow(x, p[1]); },
      start: function (xs, ys) {
        for (var i = 0; i < xs.length; i++) {
          if (!(xs[i] > 0) || !(ys[i] > 0)) {
            throw new Error('a power law needs every x and every y to be positive: row ' + (i + 1) +
              ' is x = ' + U.fmtNumber(xs[i]) + ', y = ' + U.fmtNumber(ys[i]) + '. Fit an exponential instead, or shift the data.');
          }
        }
        var n = xs.length;
        var sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (var j = 0; j < n; j++) {
          var lx = Math.log(xs[j]), ly = Math.log(ys[j]);
          sx += lx; sy += ly; sxx += lx * lx; sxy += lx * ly;
        }
        var den = n * sxx - sx * sx;
        if (!(Math.abs(den) > 0)) throw new Error('the x values are all the same, so there is no power law to fit');
        var b = (n * sxy - sx * sy) / den;
        var a = Math.exp((sy - b * sx) / n);
        return [a, b];
      }
    }
  };

  function residuals(model, p, xs, ys, x0) {
    var r = [];
    for (var i = 0; i < xs.length; i++) {
      var f = model.fn(p, xs[i], x0);
      if (!isFinite(f)) return null;
      r.push(ys[i] - f);
    }
    return r;
  }

  function ssrOf(r) { return dot(r, r); }

  /**
   * Fit one model to plain numbers (no units; the caller has already divided
   * the columns by the units it will print them in, so the parameters come back
   * in those units).
   * Returns { model, label, names, values, errors, r2, n, p, note, x0, fn }.
   */
  function modelFit(xs, ys, kind) {
    var model = MODELS[kind];
    if (!model) throw new Error('unknown fit model "' + kind + '": use exp, gauss or power');
    if (xs.length !== ys.length) throw new Error('the two columns have different lengths');
    if (xs.length < model.params.length) {
      throw new Error('a ' + model.label + ' has ' + model.params.length + ' parameters, so it needs at least that many rows; there are ' + xs.length);
    }
    var x0 = kind === 'exp' ? Math.min.apply(null, xs) : 0;
    var p = model.start(xs, ys);
    var r = residuals(model, p, xs, ys, x0);
    if (!r) throw new Error('the starting guess for a ' + model.label + ' does not evaluate; check the data');
    var ssr = ssrOf(r);
    var lambda = 1e-3;
    var it;
    for (it = 0; it < 400; it++) {
      // numerical Jacobian, central differences
      var J = [];
      for (var i = 0; i < xs.length; i++) J.push(new Array(p.length).fill(0));
      var ok = true;
      for (var j = 0; j < p.length; j++) {
        var h = 1e-6 * Math.max(Math.abs(p[j]), 1e-9);
        var pp = p.slice(); pp[j] += h;
        var pm = p.slice(); pm[j] -= h;
        var rp = residuals(model, pp, xs, ys, x0);
        var rm = residuals(model, pm, xs, ys, x0);
        if (!rp || !rm) { ok = false; break; }
        for (var k = 0; k < xs.length; k++) J[k][j] = (rp[k] - rm[k]) / (2 * h);
      }
      if (!ok) throw new Error('the ' + model.label + ' stopped being computable during the fit; check the data');
      // normal equations
      var JtJ = [];
      var Jtr = [];
      for (var a = 0; a < p.length; a++) {
        JtJ.push(new Array(p.length).fill(0));
        var s = 0;
        for (var k2 = 0; k2 < xs.length; k2++) s += J[k2][a] * r[k2];
        Jtr.push(s);
      }
      for (var a2 = 0; a2 < p.length; a2++) {
        for (var b = 0; b < p.length; b++) {
          var sum = 0;
          for (var k3 = 0; k3 < xs.length; k3++) sum += J[k3][a2] * J[k3][b];
          JtJ[a2][b] = sum;
        }
      }
      var improved = false;
      for (var tryN = 0; tryN < 12; tryN++) {
        var A = JtJ.map(function (row, ri) {
          return row.map(function (v, ci) { return ri === ci ? v * (1 + lambda) + 1e-300 : v; });
        });
        var inv = invert(A);
        if (!inv) { lambda *= 10; continue; }
        var delta = matVec(inv, Jtr.map(function (v) { return -v; }));
        var pNew = p.map(function (v, vi) { return v + delta[vi]; });
        var rNew = residuals(model, pNew, xs, ys, x0);
        if (!rNew) { lambda *= 10; continue; }
        var ssrNew = ssrOf(rNew);
        if (isFinite(ssrNew) && ssrNew <= ssr) {
          var stepSize = Math.abs(delta.reduce(function (acc, v, vi) { return acc + Math.abs(v) / Math.max(Math.abs(p[vi]), 1e-12); }, 0) / p.length);
          p = pNew;
          r = rNew;
          var gain = ssr - ssrNew;
          ssr = ssrNew;
          lambda = Math.max(lambda / 5, 1e-12);
          improved = true;
          if (gain <= 1e-15 * Math.max(ssr, 1e-300) || stepSize < 1e-12) { it = 1000; }
          break;
        }
        lambda *= 8;
      }
      if (!improved) break;
      if (it === 1000) break;
    }

    // errors from the covariance matrix, sigma^2 (J^T J)^-1
    var dof = xs.length - p.length;
    var errors = p.map(function () { return null; });
    var note = null;
    if (dof <= 0) {
      note = 'not enough rows to give parameter errors: ' + xs.length + ' rows for ' + p.length +
        ' parameters. The values are the best fit; their uncertainty needs more data.';
    } else {
      var Jf = [];
      for (var i4 = 0; i4 < xs.length; i4++) Jf.push(new Array(p.length).fill(0));
      var bad = false;
      for (var j4 = 0; j4 < p.length; j4++) {
        var h4 = 1e-6 * Math.max(Math.abs(p[j4]), 1e-9);
        var pq = p.slice(); pq[j4] += h4;
        var pmq = p.slice(); pmq[j4] -= h4;
        var rq = residuals(model, pq, xs, ys, x0);
        var rmq = residuals(model, pmq, xs, ys, x0);
        if (!rq || !rmq) { bad = true; break; }
        for (var k4 = 0; k4 < xs.length; k4++) Jf[k4][j4] = (rq[k4] - rmq[k4]) / (2 * h4);
      }
      var JtJf = [];
      for (var a3 = 0; a3 < p.length; a3++) {
        JtJf.push(new Array(p.length).fill(0));
        for (var b3 = 0; b3 < p.length; b3++) {
          var s3 = 0;
          for (var k5 = 0; k5 < xs.length; k5++) s3 += Jf[k5][a3] * Jf[k5][b3];
          JtJf[a3][b3] = s3;
        }
      }
      var cov = bad ? null : invert(JtJf);
      if (!cov) {
        note = 'the parameters could not be separated from these rows, so no errors are reported.';
      } else {
        var sigma2 = ssr / dof;
        errors = cov.map(function (row, ri) {
          var v = sigma2 * row[ri];
          return v > 0 ? Math.sqrt(v) : null;
        });
        if (errors.some(function (e) { return e === null; })) {
          note = 'one parameter came out with no measurable curvature, so its error is not reported.';
        }
      }
    }

    var mean = ys.reduce(function (a5, b5) { return a5 + b5; }, 0) / ys.length;
    var sst = ys.reduce(function (a6, b6) { return a6 + (b6 - mean) * (b6 - mean); }, 0);
    var r2 = sst > 0 ? 1 - ssr / sst : 1;

    return {
      model: kind,
      label: model.label,
      names: model.params,
      values: p,
      errors: errors,
      r2: r2,
      n: xs.length,
      p: p.length,
      ssr: ssr,
      x0: x0,
      note: note,
      fn: function (x) { return model.fn(p, x, x0); }
    };
  }

  /* --------------------------------------------------------------- solving */

  // solve(lhs = rhs, x): the real roots of one equation in one variable. A
  // linear or quadratic equation is solved exactly, by its own formula, and
  // says so; anything else is solved numerically over a scanned range and says
  // that instead, because an approximation passed off as an exact answer is how
  // a notebook stops being trustworthy.

  function eqSplit(text) {
    var depth = 0;
    var at = -1;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === '=' && depth === 0) {
        if (at >= 0) throw new Error('solve() takes one equation: there are two "=" signs in it');
        at = i;
      }
    }
    if (at < 0) return { lhs: text.trim(), rhs: '0' };
    var lhs = text.slice(0, at).trim();
    var rhs = text.slice(at + 1).trim();
    if (!lhs || !rhs) throw new Error('solve() needs an expression on each side of "="');
    return { lhs: lhs, rhs: rhs };
  }

  function sumTerms(node) {
    if (!node) return [];
    if (node.t === 'add' || node.t === 'sub') return sumTerms(node.a).concat(sumTerms(node.b));
    return [node];
  }

  // The power of the variable in one term, when the term is a monomial in it:
  // 3*k*x^2 -> 2, x/2 -> 1, 5 -> 0. Null when the variable sits inside a
  // function or in an exponent, where no power is defined.
  function termPower(node, varName) {
    if (!node) return null;
    if (node.t === 'num') return 0;
    if (node.t === 'var') return 1;
    if (node.t === 'neg') return termPower(node.a, varName);
    if (node.t === 'mul') {
      var a = termPower(node.a, varName);
      var b = termPower(node.b, varName);
      return a === null || b === null ? null : a + b;
    }
    if (node.t === 'div') {
      var n = termPower(node.a, varName);
      var d = termPower(node.b, varName);
      return n === null || d === null ? null : n - d;
    }
    if (node.t === 'pow') {
      if (hasVar(node.b)) return null;
      var bp = termPower(node.a, varName);
      if (bp === null || node.b.t !== 'num' || !U.dimIsEmpty(node.b.q.d)) return null;
      return bp * node.b.q.v;
    }
    return null;
  }

  // What units the variable must have for the equation to make sense: the term
  // without x on either side fixes the scale, and every other term follows.
  function inferVarDims(lhs, rhs, varName) {
    var terms = sumTerms(lhs).concat(sumTerms(rhs));
    var rows = [];
    for (var i = 0; i < terms.length; i++) {
      var pw = termPower(terms[i], varName);
      if (pw === null) return null;
      var q = evalAst(terms[i], varName, { v: 1, d: z() });
      rows.push({ p: pw, d: q.d });
    }
    var ref = null;
    for (var j = 0; j < rows.length; j++) if (rows[j].p === 0) { ref = rows[j].d; break; }
    if (!ref) return null;
    var X = null;
    for (var k = 0; k < rows.length; k++) {
      if (!rows[k].p) continue;
      var cand = {};
      for (var d = 0; d < KEYS.length; d++) {
        var e = (ref[KEYS[d]] - rows[k].d[KEYS[d]]) / rows[k].p;
        if (Math.abs(e - Math.round(e)) > 1e-9) return null;
        cand[KEYS[d]] = Math.round(e);
      }
      if (X) {
        for (var d2 = 0; d2 < KEYS.length; d2++) if (X[KEYS[d2]] !== cand[KEYS[d2]]) return null;
      } else X = cand;
    }
    return X;
  }

  function bisect(g, a, b, fa) {
    var lo = a, hi = b, flo = fa;
    for (var i = 0; i < 300; i++) {
      var mid = 0.5 * (lo + hi);
      if (mid === lo || mid === hi) break;
      var fm = g(mid);
      if (!isFinite(fm)) return null;
      if (fm === 0) return mid;
      if ((flo < 0) !== (fm < 0)) { hi = mid; } else { lo = mid; flo = fm; }
      // relative, not absolute: a root at 3e-14 m deserves the same care as one
      // at 3 m
      if (Math.abs(hi - lo) <= 1e-14 * Math.max(Math.abs(mid), 1e-300)) break;
    }
    return 0.5 * (lo + hi);
  }

  // Every place the function changes sign, over the decades a lab equation
  // plausibly lives in, then bisected. A pole is not a root: the value at the
  // bracket has to be near zero for the root to count.
  function numericRoots(g) {
    var probes = [];
    var i, v;
    for (i = -400; i <= 400; i++) probes.push(i * 0.05);
    for (i = 1; i <= 96; i++) {
      v = Math.pow(10, i / 8);
      probes.push(v);
      probes.push(-v);
    }
    probes.sort(function (a, b) { return a - b; });
    var roots = [];
    var fPrev = g(probes[0]);
    for (i = 1; i < probes.length; i++) {
      var fCur = g(probes[i]);
      if (isFinite(fPrev) && fPrev === 0) roots.push(probes[i - 1]);
      if (isFinite(fPrev) && isFinite(fCur) && fPrev !== 0 && fCur !== 0 && (fPrev < 0) !== (fCur < 0)) {
        var root = bisect(g, probes[i - 1], probes[i], fPrev);
        if (root !== null) {
          var at = g(root);
          var near = Math.max(Math.abs(fPrev), Math.abs(fCur));
          if (isFinite(at) && Math.abs(at) <= 1e-6 * Math.max(near, 1e-300)) roots.push(root);
        }
      }
      fPrev = fCur;
    }
    var out = [];
    roots.forEach(function (r) {
      for (var j = 0; j < out.length; j++) {
        if (Math.abs(out[j] - r) <= 1e-6 * Math.max(Math.abs(r), 1e-12)) return;
      }
      out.push(r);
    });
    // nearest zero first: an equation like sin(x) = 0.5 has more roots than
    // anyone wants listed, and the useful ones are the ones near the origin.
    out.sort(function (a, b) { return Math.abs(a) - Math.abs(b) || a - b; });
    return out;
  }

  function solveOne(lhsSrc, rhsSrc, varName, env) {
    var lhs = parseAstHint(lhsSrc, varName, env, 'solve()');
    var rhs = parseAstHint(rhsSrc, varName, env, 'solve()');
    if (!hasVar(lhs) && !hasVar(rhs)) {
      throw new Error('neither side of "' + lhsSrc + ' = ' + rhsSrc + '" contains ' + varName +
        ', so there is nothing to solve for. Check the variable name.');
    }

    var X = null;
    if (Object.prototype.hasOwnProperty.call(env, varName) && !U.dimIsEmpty(env[varName].d)) {
      X = env[varName].d;
    }
    if (!X) X = inferVarDims(lhs, rhs, varName);
    if (!X) X = z();

    var fDims = null;
    function gq(t) {
      var a = evalAst(lhs, varName, { v: t, d: X });
      var b = evalAst(rhs, varName, { v: t, d: X });
      var q = addQ(a, b, '-');
      fDims = q.d;
      return q;
    }
    function g(t) {
      try {
        var q = gq(t);
        return isFinite(q.v) ? q.v : NaN;
      } catch (e) { return NaN; }
    }
    var probe;
    try {
      probe = gq(1);
    } catch (e) {
      throw new Error('with ' + varName + ' in ' + U.unitLabel(X) + ' the two sides of the equation do not have the same units (' +
        (e && e.message ? e.message : 'no value') + '). Give ' + varName + ' its unit in a cell above, like ' +
        varName + ' = 1 m, and solve again.');
    }
    if (!isFinite(probe.v)) {
      throw new Error('the equation is not finite at ' + varName + ' = 1 ' + U.unitLabel(X) + ', so it cannot be solved there');
    }

    var found = numericRoots(g);

    // Exact route. A line or a parabola is solved with its own formula, but only
    // after the shape has been checked at two scales and the roots agree with
    // the crossings the numerical scan found. A curve that merely looks
    // quadratic over a narrow window must not be handed a formula.
    var exact = null;
    var steps = [1, 1e-3, 1e3, 1e-6, 1e6];
    for (var s = 0; s < steps.length && !exact; s++) {
      var shape = polyShape(g, steps[s]);
      if (!shape) continue;
      var again = polyShape(g, steps[s] * 10);
      if (!again || again.degree !== shape.degree) continue;
      if (shape.degree === 2 && shape.complex) {
        if (!again.complex) continue;
      } else if (shape.degree === 2) {
        var close = again.roots && shape.roots.every(function (r) {
          return again.roots.some(function (o) { return Math.abs(o - r) <= 1e-6 * Math.max(Math.abs(r), 1e-12); });
        });
        if (!close) continue;
      } else if (Math.abs(again.roots[0] - shape.roots[0]) > 1e-6 * Math.max(Math.abs(shape.roots[0]), 1e-12)) {
        continue;
      }
      if (shape.complex) {
        if (found.length) continue;
        exact = shape;
        continue;
      }
      if (found.length) {
        var matched = found.length === shape.roots.length && shape.roots.every(function (r) {
          return found.some(function (f) { return Math.abs(f - r) <= 1e-6 * Math.max(Math.abs(r), 1e-12); });
        });
        if (!matched) continue;
      }
      exact = shape;
    }

    var extras = [];
    var route;
    var roots = [];
    var complexPair = null;
    if (exact) {
      if (exact.complex) {
        complexPair = { re: exact.re, im: exact.im };
        route = 'exact: a quadratic with no real roots';
      } else {
        roots = exact.roots;
        route = exact.degree === 1
          ? 'exact: a straight line, solved by dividing'
          : 'exact: a quadratic, solved with the formula';
      }
    } else {
      roots = found;
      route = found.length
        ? 'numerical: the expression changes sign, and each crossing was bisected'
        : 'numerical: no sign change between -1e12 and 1e12';
    }

    function fmtRoot(t) {
      if (U.dimIsEmpty(X)) return U.fmtNumber(t);
      return fmtQ({ v: t, d: X });
    }

    var text;
    if (complexPair) {
      var imTxt = U.dimIsEmpty(X) ? U.fmtNumber(Math.abs(complexPair.im)) + 'i'
        : fmtQ({ v: Math.abs(complexPair.im), d: X }) + 'i';
      text = 'no real roots · the pair is ' + fmtRoot(complexPair.re) + ' ± ' + imTxt;
    } else if (roots.length) {
      var shown = roots.slice(0, 8);
      text = varName + ' = ' + shown.map(fmtRoot).join(', ');
      if (roots.length > shown.length) text += ' and ' + (roots.length - shown.length) + ' more';
    } else {
      text = 'no real root found';
    }

    extras.push('route: ' + route);
    if (roots.length) {
      extras.push(roots.slice(0, 3).map(function (r) {
        return 'check: f(' + fmtRoot(r) + ') = ' + fmtQ({ v: g(r), d: fDims || z() });
      }).join(' · '));
    }
    if (found.length > 8) {
      extras.push('there are more crossings than are listed: the 8 closest to zero are shown');
    }
    extras.push('equation: ' + lhsSrc + ' = ' + rhsSrc + ', solved for ' + varName +
      (U.dimIsEmpty(X) ? ' (dimensionless)' : ' (' + U.unitLabel(X) + ')'));

    return {
      ok: true,
      kind: 'solve',
      text: text,
      roots: roots.map(function (r) { return { v: r, d: X }; }),
      dims: X,
      complexPair: complexPair,
      route: route,
      extras: extras,
      varName: varName
    };
  }

  // Is the function a line or a parabola, judged from a handful of samples and
  // confirmed on points the shape was not fitted to? Null when the answer is
  // no, so the caller falls back to the numerical route.
  function polyShape(g, h) {
    var y0 = g(0), yp = g(h), ym = g(-h);
    if (![y0, yp, ym].every(isFinite)) return null;
    var y2 = g(2 * h), y3 = g(-2 * h);
    var scale = Math.max(Math.abs(y0), Math.abs(yp), Math.abs(ym),
      isFinite(y2) ? Math.abs(y2) : 0, isFinite(y3) ? Math.abs(y3) : 0) || 1;
    var c0 = y0;
    var c1 = (yp - ym) / 2;
    var c2 = (yp + ym) / 2 - y0;
    var tol = 1e-9 * scale;
    var degree = Math.abs(c2) > tol ? 2 : (Math.abs(c1) > tol ? 1 : 0);
    if (!degree) return null;
    var fits = true;
    [0.5, -0.5, 1.5, -1.5].forEach(function (u) {
      var want = g(u * h);
      var have = c0 + c1 * u + (degree === 2 ? c2 * u * u : 0);
      if (!isFinite(want) || Math.abs(want - have) > 1e-8 * Math.max(scale, Math.abs(want))) fits = false;
    });
    if (!fits) return null;
    if (degree === 1) {
      var r = -c0 / c1 * h;
      if (!(Math.abs(g(r)) <= 1e-6 * scale)) return null;
      return { degree: 1, roots: [r] };
    }
    var disc = c1 * c1 - 4 * c2 * c0;
    if (disc < 0) {
      return {
        degree: 2,
        complex: true,
        re: -c1 / (2 * c2) * h,
        im: Math.sqrt(-disc) / Math.abs(2 * c2) * Math.abs(h)
      };
    }
    var sq = Math.sqrt(disc);
    var r1 = (-c1 + sq) / (2 * c2) * h;
    var r2 = (-c1 - sq) / (2 * c2) * h;
    var sorted = [r1, r2].sort(function (a, b) { return a - b; });
    var okAll = sorted.every(function (r) { return isFinite(g(r)) && Math.abs(g(r)) <= 1e-6 * scale; });
    if (!okAll) return null;
    return { degree: 2, roots: sorted };
  }

  SPECIAL.solve = function (inner, env) {
    var args = splitTop(inner, ',');
    if (args.length !== 2) {
      throw new Error('solve() takes solve(equation, x): the equation may use "=", and x is the variable to solve for');
    }
    var eq = eqSplit(args[0]);
    var varName = varNameOf(args[1], 'solve()');
    return solveOne(eq.lhs, eq.rhs, varName, env);
  };

  /* ------------------------------------------------ into the ordinary evaluator */

  var baseEvaluate = U.evaluate;
  var installed = false;

  function evaluate(src, env) {
    env = env || {};
    var text = String(src == null ? '' : src).trim();
    if (text.charAt(0) === '[') {
      try {
        var mat = parseMatrix(text, env, evaluate);
        return matrixResult(mat);
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    var call = outerCall(text);
    if (call && Object.prototype.hasOwnProperty.call(SPECIAL, call.name)) {
      try {
        return SPECIAL[call.name](call.inner, env);
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    return baseEvaluate(src, env);
  }

  if (!installed) {
    U.evaluate = evaluate;
    installed = true;
  }

  return {
    evaluate: evaluate,
    specials: SPECIAL,
    parseMatrix: parseMatrix,
    matrixLatex: matrixLatex,
    detQ: detQ,
    eigQ: eigQ,
    normQ: normQ,
    summarize: summarize,
    fit: fit,
    modelFit: modelFit,
    models: MODELS,
    invert: invert,
    addQ: addQ,
    mulQ: mulQ,
    divQ: divQ,
    powQ: powQ,
    fmtQ: fmtQ,
    splitTop: splitTop,
    // exposed so the automated checks can test the pieces, not only the text
    internals: {
      parseAst: parseAst,
      evalAst: evalAst,
      deriv: d,
      simplify: simplify,
      render: render,
      anti: anti,
      simpson: simpson,
      integrateNumeric: integrateNumeric,
      eigenNumbers: eigenNumbers
    }
  };
});
