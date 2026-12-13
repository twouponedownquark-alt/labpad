/* units.js - a small unit-aware expression evaluator.
 *
 * Quantities are stored in SI base units: { v: <number in SI>, d: <dims map> }.
 * Units are resolved with SI prefixes, and every operator checks dimensions, so
 * "1 J + 1 K" is an error rather than a silent number.
 *
 * Works as a plain browser script (window.Units) and under node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Units = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DIMS = ['kg', 'm', 's', 'A', 'K', 'mol', 'cd'];

  /* ---------- dimension helpers ---------- */

  function zeroDims() {
    var d = {};
    for (var i = 0; i < DIMS.length; i++) d[DIMS[i]] = 0;
    return d;
  }

  function dimAdd(a, b, sign) {
    var d = zeroDims();
    for (var i = 0; i < DIMS.length; i++) {
      var k = DIMS[i];
      d[k] = (a[k] || 0) + sign * (b[k] || 0);
    }
    return d;
  }

  function dimScale(a, n) {
    var d = zeroDims();
    for (var i = 0; i < DIMS.length; i++) d[DIMS[i]] = a[DIMS[i]] * n;
    return d;
  }

  function dimIsEmpty(a) {
    for (var i = 0; i < DIMS.length; i++) if (Math.abs(a[DIMS[i]]) > 1e-9) return false;
    return true;
  }

  function dimEq(a, b) { return dimIsEmpty(dimAdd(a, b, -1)); }

  function countDims(d) {
    var n = 0;
    for (var i = 0; i < DIMS.length; i++) if (Math.abs(d[DIMS[i]]) > 1e-9) n++;
    return n;
  }

  function allNonPositive(d) {
    for (var i = 0; i < DIMS.length; i++) if (d[DIMS[i]] > 1e-9) return false;
    return true;
  }

  /* ---------- unit table ---------- */

  var UNITS = {};

  function defUnit(name, factor, dims) { UNITS[name] = { factor: factor, dims: dims }; }

  function D(over) {
    var d = zeroDims();
    for (var k in over) d[k] = over[k];
    return d;
  }

  var MASS = { kg: 1 }, LEN = { m: 1 }, TIME = { s: 1 }, TEMP = { K: 1 };
  var ENERGY = { kg: 1, m: 2, s: -2 };
  var FORCE = { kg: 1, m: 1, s: -2 };
  var POWER = { kg: 1, m: 2, s: -3 };
  var PRESSURE = { kg: 1, m: -1, s: -2 };

  // SI base
  defUnit('kg', 1, D(MASS));
  defUnit('g', 1e-3, D(MASS));
  defUnit('m', 1, D(LEN));
  defUnit('s', 1, D(TIME));
  defUnit('A', 1, D({ A: 1 }));
  defUnit('K', 1, D(TEMP));
  defUnit('mol', 1, D({ mol: 1 }));
  defUnit('cd', 1, D({ cd: 1 }));

  // frequency
  defUnit('Hz', 1, D({ s: -1 }));

  // time
  defUnit('min', 60, D(TIME));
  defUnit('h', 3600, D(TIME));
  defUnit('hr', 3600, D(TIME));
  defUnit('day', 86400, D(TIME));

  // length
  defUnit('Å', 1e-10, D(LEN));

  // volume, concentration
  defUnit('L', 1e-3, D({ m: 3 }));
  defUnit('l', 1e-3, D({ m: 3 }));
  defUnit('M', 1e3, D({ mol: 1, m: -3 })); // 1 mol/L = 1000 mol/m^3

  // mechanical / electrical
  defUnit('N', 1, D(FORCE));
  defUnit('J', 1, D(ENERGY));
  defUnit('W', 1, D(POWER));
  defUnit('Pa', 1, D(PRESSURE));
  defUnit('C', 1, D({ A: 1, s: 1 }));
  defUnit('V', 1, D({ kg: 1, m: 2, s: -3, A: -1 }));
  defUnit('ohm', 1, D({ kg: 1, m: 2, s: -3, A: -2 }));
  defUnit('Ω', 1, D({ kg: 1, m: 2, s: -3, A: -2 }));
  defUnit('F', 1, D({ kg: -1, m: -2, s: 4, A: 2 }));

  // convenient non-SI
  defUnit('bar', 1e5, D(PRESSURE));
  defUnit('atm', 101325, D(PRESSURE));
  defUnit('Torr', 101325 / 760, D(PRESSURE));
  defUnit('cal', 4.184, D(ENERGY));
  defUnit('eV', 1.602176634e-19, D(ENERGY));
  defUnit('Da', 1.66053906660e-27, D(MASS));

  // Units the formatter prefers when they match a result exactly.
  var DERIVED = [
    { sym: 'N', factor: 1, dims: D(FORCE) },
    { sym: 'J', factor: 1, dims: D(ENERGY) },
    { sym: 'W', factor: 1, dims: D(POWER) },
    { sym: 'Pa', factor: 1, dims: D(PRESSURE) },
    { sym: 'V', factor: 1, dims: D({ kg: 1, m: 2, s: -3, A: -1 }) },
    { sym: 'C', factor: 1, dims: D({ A: 1, s: 1 }) },
    { sym: 'ohm', factor: 1, dims: D({ kg: 1, m: 2, s: -3, A: -2 }) },
    { sym: 'M', factor: 1e3, dims: D({ mol: 1, m: -3 }) }
  ];

  // Units that are only used on an exact dimension match, so they cannot
  // change how some other quantity is shown (J s for action, not momentum).
  var DERIVED_EXACT = [
    { sym: 'J·s', factor: 1, dims: D({ kg: 1, m: 2, s: -1 }) }
  ];

  var PREFIXES = [
    ['da', 1e1],
    ['Y', 1e24], ['Z', 1e21], ['E', 1e18], ['P', 1e15], ['T', 1e12], ['G', 1e9],
    ['M', 1e6], ['k', 1e3], ['h', 1e2], ['d', 1e-1], ['c', 1e-2], ['m', 1e-3],
    ['µ', 1e-6], ['μ', 1e-6], ['u', 1e-6], ['n', 1e-9], ['p', 1e-12], ['f', 1e-15],
    ['a', 1e-18], ['z', 1e-21], ['y', 1e-24]
  ];

  function lookupUnit(name) {
    if (Object.prototype.hasOwnProperty.call(UNITS, name)) return UNITS[name];
    for (var i = 0; i < PREFIXES.length; i++) {
      var p = PREFIXES[i][0];
      if (name.length > p.length && name.slice(0, p.length) === p) {
        var rest = name.slice(p.length);
        if (Object.prototype.hasOwnProperty.call(UNITS, rest)) {
          var u = UNITS[rest];
          return { factor: u.factor * PREFIXES[i][1], dims: u.dims };
        }
      }
    }
    return null;
  }

  /* Physical constants, as SI quantities, so a constant carries its units and
   * the dimension checker keeps working on it. CODATA 2019 / SI 2019 values.
   * Two names to watch: "h" is an hour, so Planck's constant is "h_planck";
   * "e" is the elementary charge, not Euler's number (use exp() for e^x). */
  var CONST = {};

  function defConst(names, v, dims) {
    names.split(' ').forEach(function (n) { CONST[n] = { v: v, d: D(dims) }; });
  }

  var SPEED = { m: 1, s: -1 };
  var ACTION = { kg: 1, m: 2, s: -1 };

  defConst('kB k_B', 1.380649e-23, { kg: 1, m: 2, s: -2, K: -1 });        // J/K, exact
  defConst('hbar \u0127 \u210f', 1.054571817e-34, ACTION);                // J s
  defConst('h_planck', 6.62607015e-34, ACTION);                           // J s, exact
  defConst('e', 1.602176634e-19, { A: 1, s: 1 });                         // C, exact
  defConst('me', 9.1093837015e-31, MASS);                                 // kg
  defConst('mp', 1.67262192369e-27, MASS);                                // kg
  defConst('mn', 1.67492749804e-27, MASS);                                // kg
  defConst('c', 299792458, SPEED);                                        // m/s, exact
  defConst('NA N_A', 6.02214076e23, { mol: -1 });                         // 1/mol, exact
  defConst('R', 8.314462618, { kg: 1, m: 2, s: -2, mol: -1, K: -1 });     // J/(mol K)
  defConst('G', 6.67430e-11, { kg: -1, m: 3, s: -2 });                    // m^3/(kg s^2)
  defConst('eps0', 8.8541878128e-12, { kg: -1, m: -3, s: 4, A: 2 });      // F/m
  defConst('mu0', 1.25663706212e-6, { kg: 1, m: 1, s: -2, A: -2 });       // N/A^2
  defConst('sigma_SB', 5.670374419e-8, { kg: 1, s: -3, K: -4 });          // W/(m^2 K^4)
  defConst('alpha', 7.2973525693e-3, {});                                 // fine structure
  defConst('a0', 5.29177210903e-11, LEN);                                 // m, Bohr radius
  defConst('muB', 9.2740100783e-24, { m: 2, A: 1 });                      // J/T
  defConst('F_faraday', 96485.33212, { A: 1, s: 1, mol: -1 });            // C/mol
  defConst('Ry', 2.1798723611e-18, ENERGY);                               // J

  /* ---------- tokenizer ---------- */

  var SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

  function normalize(src) {
    var s = String(src);
    s = s.replace(/⁻([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, function (_m, digits) {
      return '^-' + digits.split('').map(function (c) { return SUP[c]; }).join('');
    });
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, function (m) {
      return '^' + m.split('').map(function (c) { return SUP[c]; }).join('');
    });
    s = s.replace(/[·×⋅]/g, '*');
    s = s.replace(/[−–—]/g, '-');
    s = s.replace(/[∕]/g, '/');
    return s;
  }

  // A value written as 1.23(4) carries its error in the last written place:
  // 1.23(4) is 1.23 +/- 0.04, 1.234(12) is 1.234 +/- 0.012, 1.23e-5(4) is
  // (1.23 +/- 0.04)e-5. Only a number written with a decimal point or an
  // exponent takes this reading, so 2(3+1) is still 2 times 4.
  function uncertaintyFromDigits(numText, digits) {
    var ePart = /[eE]([+-]?\d+)$/.exec(numText);
    var exp = ePart ? parseInt(ePart[1], 10) : 0;
    var mant = numText.replace(/[eE][+-]?\d+$/, '');
    var dot = mant.indexOf('.');
    var decimals = dot < 0 ? 0 : mant.length - dot - 1;
    return parseInt(digits, 10) * Math.pow(10, exp - decimals);
  }

  function tokenize(src) {
    var s = normalize(src);
    var tokens = [];
    var i = 0;
    var NUM = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
    // Greek letters are identifier characters too, so a name can be written the
    // way a physicist writes it: alpha, or α.
    var ID = /^[A-Za-zµμÅΩħℏ_\u0391-\u03a9\u03b1-\u03c9][A-Za-z0-9µμÅΩħℏ_\u0391-\u03a9\u03b1-\u03c9]*/;
    while (i < s.length) {
      var c = s[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\u00a0') { i++; continue; }
      var rest = s.slice(i);
      var m = NUM.exec(rest);
      if (m) {
        var tok = { type: 'num', v: parseFloat(m[0]) };
        var um = /^\((\d+)\)/.exec(rest.slice(m[0].length));
        if (um && /[.eE]/.test(m[0])) {
          tok.u = uncertaintyFromDigits(m[0], um[1]);
          i += m[0].length + um[0].length;
          tokens.push(tok);
          continue;
        }
        tokens.push(tok);
        i += m[0].length;
        continue;
      }
      m = ID.exec(rest);
      if (m) { tokens.push({ type: 'id', name: m[0], v: m[0] }); i += m[0].length; continue; }
      // 1.23 +/- 0.04 is a measured value: the error is written out instead of
      // being counted in the last digit.
      if (c === '+' && rest.slice(0, 3) === '+/-') { tokens.push({ type: 'op', v: '+-' }); i += 3; continue; }
      if ('+-*/^(),='.indexOf(c) >= 0) { tokens.push({ type: 'op', v: c }); i++; continue; }
      throw new Error('unexpected character "' + c + '"');
    }
    return tokens;
  }

  /* ---------- parser / evaluator ---------- */

  function Parser(tokens, env) {
    this.t = tokens;
    this.i = 0;
    this.env = env;
  }
  Parser.prototype.peek = function () { return this.t[this.i]; };
  Parser.prototype.next = function () { return this.t[this.i++]; };

  /* ---------- uncertainty ----------
   * A measured value is { v, d, u }: v in SI as always, u its absolute standard
   * uncertainty in the same SI units, absent when the number is exact. Every
   * operator carries u through to first order, which is the arithmetic a lab
   * notebook does by hand and the reason people open Python instead.
   */
  function hasU(q) { return !!q && typeof q.u === 'number' && isFinite(q.u) && q.u > 0; }

  function uOf(q) { return hasU(q) ? q.u : 0; }

  function withU(q, u) {
    if (u > 0 && isFinite(u)) q.u = u;
    return q;
  }

  function quad2(a, b) { return Math.sqrt(a * a + b * b); }

  function mulDiv(a, b, op) {
    var v, d;
    if (op === '*') { v = a.v * b.v; d = dimAdd(a.d, b.d, 1); }
    else {
      if (b.v === 0) throw new Error('division by zero');
      v = a.v / b.v;
      d = dimAdd(a.d, b.d, -1);
    }
    var q = { v: v, d: d };
    if (hasU(a) || hasU(b)) {
      if (op === '*') {
        withU(q, quad2(uOf(a) * Math.abs(b.v), uOf(b) * Math.abs(a.v)));
      } else {
        withU(q, quad2(uOf(a) / Math.abs(b.v), uOf(b) * Math.abs(a.v) / (b.v * b.v)));
      }
    }
    return q;
  }

  function parseAddSub(P) {
    var left = parseTerm(P);
    for (;;) {
      var t = P.peek();
      if (!t || (t.v !== '+' && t.v !== '-')) break;
      P.next();
      var right = parseTerm(P);
      if (!dimEq(left.d, right.d)) {
        throw new Error('cannot ' + (t.v === '+' ? 'add' : 'subtract') + ' ' +
          unitLabel(left.d) + ' and ' + unitLabel(right.d));
      }
      var q = { v: t.v === '+' ? left.v + right.v : left.v - right.v, d: left.d };
      if (hasU(left) || hasU(right)) withU(q, quad2(uOf(left), uOf(right)));
      left = q;
    }
    return left;
  }

  // A measured value written out: 1.23 +/- 0.04. It binds loosest, so the
  // expression on either side is read first.
  function parseExpr(P) {
    var left = parseAddSub(P);
    if (P.peek() && P.peek().v === '+-') {
      P.next();
      var right = parseAddSub(P);
      if (hasU(left)) throw new Error('the value before "+/-" already has an error; write the value once');
      if (hasU(right)) throw new Error('the error after "+/-" cannot carry an error of its own');
      if (!dimEq(left.d, right.d)) {
        throw new Error('the value and its error must have the same units: ' + unitLabel(left.d) + ' and ' +
          unitLabel(right.d) + '. Put the unit on both sides (1.23 m +/- 0.04 m), or write 1.23(4) m.');
      }
      if (right.v < 0) throw new Error('an error cannot be negative');
      return withU({ v: left.v, d: left.d }, Math.abs(right.v));
    }
    return left;
  }

  // Implicit multiplication ("8 nm", "2 pi", "3 (2+1)") binds tighter than
  // * and /, so "1 / 1 pN" divides by one piconewton rather than multiplying.
  function parseImplicit(P) {
    var left = parseUnary(P);
    for (;;) {
      var t = P.peek();
      if (t && (t.type === 'num' || t.type === 'id' || t.v === '(')) {
        left = mulDiv(left, parseUnary(P), '*');
      } else {
        return left;
      }
    }
  }

  function parseTerm(P) {
    var left = parseImplicit(P);
    for (;;) {
      var t = P.peek();
      if (!t) break;
      if (t.v === '*' || t.v === '/') {
        P.next();
        left = mulDiv(left, parseImplicit(P), t.v);
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(P) {
    var t = P.peek();
    if (t && (t.v === '-' || t.v === '+')) {
      P.next();
      var q = parseUnary(P);
      return t.v === '-' ? withU({ v: -q.v, d: q.d }, uOf(q)) : q;
    }
    return parsePower(P);
  }

  function parsePower(P) {
    var base = parsePrimary(P);
    if (P.peek() && P.peek().v === '^') {
      P.next();
      var ex = parseUnary(P);
      if (!dimIsEmpty(ex.d)) throw new Error('an exponent must be dimensionless, got ' + unitLabel(ex.d));
      if (hasU(ex)) throw new Error('an exponent with an error is not supported: give the exponent as an exact number');
      if (Math.abs(base.v) === 0 && ex.v <= 0) throw new Error('0 raised to a non-positive power');
      var q = { v: Math.pow(base.v, ex.v), d: dimScale(base.d, ex.v) };
      if (hasU(base)) {
        var rel = base.v !== 0 ? base.u / Math.abs(base.v) : 0;
        withU(q, Math.abs(q.v) * Math.abs(ex.v) * rel);
      }
      return q;
    }
    return base;
  }

  function parsePrimary(P) {
    var t = P.next();
    if (!t) throw new Error('the expression ends too early');
    if (t.type === 'num') return withU({ v: t.v, d: zeroDims() }, t.u || 0);
    if (t.v === '(') {
      var inner = parseExpr(P);
      var close = P.next();
      if (!close || close.v !== ')') throw new Error('missing a closing ")"');
      return inner;
    }
    if (t.type === 'id') {
      var name = t.name;
      if (P.peek() && P.peek().v === '(') {
        P.next();
        var args = [];
        if (P.peek() && P.peek().v !== ')') {
          args.push(parseExpr(P));
          while (P.peek() && P.peek().v === ',') { P.next(); args.push(parseExpr(P)); }
        }
        var end = P.next();
        if (!end || end.v !== ')') throw new Error('missing a closing ")" after ' + name);
        return callFunc(name, args);
      }
      if (Object.prototype.hasOwnProperty.call(P.env, name)) return P.env[name];
      if (name === 'pi' || name === 'π') return { v: Math.PI, d: zeroDims() };
      if (name === 'euler') return { v: Math.E, d: zeroDims() };
      if (Object.prototype.hasOwnProperty.call(CONST, name)) return { v: CONST[name].v, d: CONST[name].d };
      var u = lookupUnit(name);
      if (u) return { v: u.factor, d: u.dims };
      throw new Error('unknown name "' + name + '" (no cell above, no built-in constant, no such unit)');
    }
    throw new Error('unexpected "' + t.v + '"');
  }

  function callFunc(name, args) {
    var a = args[0];
    function arity(n) { if (args.length !== n) throw new Error(name + '() takes ' + n + ' argument' + (n === 1 ? '' : 's')); }
    function plain(x) {
      if (!dimIsEmpty(x.d)) throw new Error(name + '() needs a dimensionless argument, got ' + unitLabel(x.d));
      return x.v;
    }
    switch (name) {
      case 'sqrt':
        arity(1);
        if (a.v < 0) throw new Error('sqrt() of a negative number');
        for (var i = 0; i < DIMS.length; i++) {
          var e = a.d[DIMS[i]];
          if (Math.abs(e - Math.round(e)) > 1e-9 || Math.round(e) % 2 !== 0) {
            throw new Error('sqrt() needs even unit exponents, got ' + unitLabel(a.d));
          }
        }
        return withU({ v: Math.sqrt(a.v), d: dimScale(a.d, 0.5) }, a.v > 0 ? 0.5 * uOf(a) / Math.sqrt(a.v) : 0);
      case 'exp':
        arity(1);
        var ev = Math.exp(plain(a));
        return withU({ v: ev, d: zeroDims() }, Math.abs(ev) * uOf(a));
      case 'ln':
        arity(1);
        var lv = Math.log(plain(a));
        return withU({ v: lv, d: zeroDims() }, Math.abs(a.v) > 0 ? uOf(a) / Math.abs(a.v) : 0);
      case 'log10':
      case 'log':
        arity(1);
        var gv = Math.log10(plain(a));
        return withU({ v: gv, d: zeroDims() }, Math.abs(a.v) > 0 ? uOf(a) / (Math.abs(a.v) * Math.LN10) : 0);
      case 'abs': arity(1); return withU({ v: Math.abs(a.v), d: a.d }, uOf(a));
      case 'sin':
        arity(1);
        var sv = Math.sin(plain(a));
        return withU({ v: sv, d: zeroDims() }, Math.abs(Math.cos(a.v)) * uOf(a));
      case 'cos':
        arity(1);
        var cv = Math.cos(plain(a));
        return withU({ v: cv, d: zeroDims() }, Math.abs(Math.sin(a.v)) * uOf(a));
      case 'tan':
        arity(1);
        var tv = Math.tan(plain(a));
        var c2 = Math.cos(a.v) * Math.cos(a.v);
        return withU({ v: tv, d: zeroDims() }, c2 > 0 ? uOf(a) / c2 : 0);
      default: throw new Error('unknown function "' + name + '()"');
    }
  }

  /* ---------- formatting ---------- */

  function fmtNumber(x) {
    if (!isFinite(x)) return String(x);
    var a = Math.abs(x);
    if (a === 0) return '0';
    if (a >= 1e-4 && a < 1e6) {
      var s = x.toPrecision(4);
      if (s.indexOf('e') >= 0) s = String(parseFloat(s));
      if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
      return s;
    }
    var exp = Math.floor(Math.log10(a));
    var mant = x / Math.pow(10, exp);
    if (Math.abs(mant) >= 10) { mant /= 10; exp += 1; }
    if (Math.abs(mant) < 1) { mant *= 10; exp -= 1; }
    var ms = mant.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
    // 9.9996e12 must read 1e13, not 10e12
    if (Math.abs(parseFloat(ms)) >= 10) {
      exp += 1;
      ms = String(parseFloat(ms) / 10);
    }
    return ms + 'e' + exp;
  }

  function dimString(d) {
    var pos = [];
    var neg = [];
    for (var i = 0; i < DIMS.length; i++) {
      var k = DIMS[i];
      var e = d[k];
      if (Math.abs(e) < 1e-9) continue;
      var r = Math.round(e * 1e6) / 1e6;
      var piece = Math.abs(r - 1) < 1e-9 ? k : k + '^' + r;
      if (r > 0) pos.push(piece); else neg.push(piece);
    }
    return pos.concat(neg).join('·');
  }

  function unitLabel(d) {
    if (dimIsEmpty(d)) return 'a plain number';
    var u = displayUnit(d);
    if (u) {
      var left = dimString(u.leftover);
      return left ? u.sym + '·' + left : u.sym;
    }
    return dimString(d);
  }

  var COMMON_PREFIXES = [['G', 1e9], ['M', 1e6], ['k', 1e3], ['m', 1e-3], ['µ', 1e-6], ['n', 1e-9], ['p', 1e-12], ['f', 1e-15], ['a', 1e-18]];

  function autoPrefix(v, sym, power) {
    var e = power || 1;
    if (sym === 'kg') return { v: v, sym: sym };
    var a = Math.abs(v);
    if (a === 0 || (a >= 1 && a < 1000)) return { v: v, sym: sym };
    for (var i = 0; i < COMMON_PREFIXES.length; i++) {
      var m = v / Math.pow(COMMON_PREFIXES[i][1], e);
      if (Math.abs(m) >= 1 && Math.abs(m) < 1000) return { v: m, sym: COMMON_PREFIXES[i][0] + sym };
    }
    return { v: v, sym: sym };
  }

  // Choose the unit a result is shown in: an exact derived unit, else a derived
  // unit plus leftover negative exponents ("J·mol^-1"), else base units.
  function displayUnit(d) {
    var i, j;
    for (i = 0; i < DERIVED_EXACT.length; i++) {
      if (dimEq(DERIVED_EXACT[i].dims, d)) return { sym: DERIVED_EXACT[i].sym, factor: DERIVED_EXACT[i].factor, leftover: zeroDims() };
    }
    for (i = 0; i < DERIVED.length; i++) {
      if (dimEq(DERIVED[i].dims, d)) return { sym: DERIVED[i].sym, factor: DERIVED[i].factor, leftover: zeroDims() };
    }
    var baseCount = countDims(d);
    var best = null;
    for (i = 0; i < DERIVED.length; i++) {
      var rem = dimAdd(d, DERIVED[i].dims, -1);
      if (!allNonPositive(rem)) continue;
      var c = countDims(rem);
      if (c < baseCount && (!best || c < best.count)) {
        best = { sym: DERIVED[i].sym, factor: DERIVED[i].factor, leftover: rem, count: c };
      }
    }
    if (best) return best;
    return null;
  }

  /* A value and its error, rounded to the same decimal place: 1.23 ± 0.04, or
   * (4.28 ± 0.02)e-21 when the number is far from 1. The error keeps two digits
   * when it starts with a 1, because that second digit still says something. */
  function fmtPair(v, e) {
    if (!(e > 0) || !isFinite(e) || !isFinite(v)) return fmtNumber(v);
    var big = Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0);
    var exp = 0;
    var mv = v;
    var me = e;
    if (big) {
      exp = Math.floor(Math.log10(Math.abs(v)));
      mv = v / Math.pow(10, exp);
      me = e / Math.pow(10, exp);
    }
    var digits = Math.floor(Math.log10(Math.abs(me)));
    if (!isFinite(digits)) return fmtNumber(v);
    var lead = Math.abs(me) / Math.pow(10, digits);
    var sig = lead < 2 ? 2 : 1;
    var dec = sig - 1 - digits;
    if (dec < 0) dec = 0;
    if (dec > 12) dec = 12;
    var scale = Math.pow(10, -dec);
    var ev = Math.round(me / scale) * scale;
    // rounding 0.099 up to 0.1 moves the last digit, so the value follows it
    if (Math.abs(ev) >= 10 * scale && Math.abs(me) < 10 * scale && dec > 0) {
      dec -= 1;
      scale = Math.pow(10, -dec);
      ev = Math.round(me / scale) * scale;
    }
    var vv = Math.round(mv / scale) * scale;
    var vs = dec > 0 ? vv.toFixed(dec) : String(vv);
    var es = dec > 0 ? ev.toFixed(dec) : String(ev);
    if (vs === '-0' || /^-0\.0+$/.test(vs)) vs = vs.slice(1);
    var text = vs + ' ± ' + es;
    return exp ? '(' + text + ')e' + exp : text;
  }

  function formatQuantity(q) {
    var hasErr = hasU(q);
    if (dimIsEmpty(q.d)) return { text: hasErr ? fmtPair(q.v, q.u) : fmtNumber(q.v), base: null };
    var u = displayUnit(q.d);
    if (u) {
      var val = q.v / u.factor;
      var p = autoPrefix(val, u.sym);
      var applied = val !== 0 ? val / p.v : 1;
      var left = dimString(u.leftover);
      var sym = left ? p.sym + '·' + left : p.sym;
      var shown = hasErr ? fmtPair(p.v, q.u / (u.factor * applied)) : fmtNumber(p.v);
      return { text: shown + ' ' + sym, base: fmtPair(q.v, q.u) + ' ' + dimString(q.d) };
    }
    // Base units only: prefix the one unit in the numerator, if there is one.
    var pos = [];
    var neg = [];
    for (var j = 0; j < DIMS.length; j++) {
      var k = DIMS[j];
      var e = q.d[k];
      if (Math.abs(e) < 1e-9) continue;
      var r = Math.round(e * 1e6) / 1e6;
      if (r > 0) pos.push({ sym: k, exp: r });
      else neg.push(k + '^' + r);
    }
    if (pos.length === 1 && Math.abs(pos[0].exp - Math.round(pos[0].exp)) < 1e-9) {
      var leadU = pos[0];
      var pp = autoPrefix(q.v, leadU.sym, leadU.exp);
      var applied2 = q.v !== 0 ? q.v / pp.v : 1;
      var sym2 = Math.abs(leadU.exp) === 1 ? pp.sym : pp.sym + '^' + leadU.exp;
      var shown2 = hasErr ? fmtPair(pp.v, q.u / applied2) : fmtNumber(pp.v);
      return { text: shown2 + ' ' + [sym2].concat(neg).join('·'), base: null };
    }
    return { text: (hasErr ? fmtPair(q.v, q.u) : fmtNumber(q.v)) + ' ' + dimString(q.d), base: null };
  }

  /* The unit and multiplier a chart axis should use for values in `dims`, so a
   * tick reads 10.4 rather than 1.04e-11. */
  var AXIS_PREFIXES = [['G', 1e9], ['M', 1e6], ['k', 1e3], ['', 1], ['m', 1e-3], ['\u00b5', 1e-6], ['n', 1e-9], ['p', 1e-12], ['f', 1e-15], ['a', 1e-18]];

  function scaleFor(dims, maxAbs) {
    if (dimIsEmpty(dims)) return { factor: 1, label: '' };
    var u = displayUnit(dims);
    if (!u) {
      var pos = [];
      var neg = [];
      for (var i = 0; i < DIMS.length; i++) {
        var k = DIMS[i];
        var e = dims[k] || 0;
        if (Math.abs(e) < 1e-9) continue;
        var r = Math.round(e * 1e6) / 1e6;
        if (r > 0) pos.push(Math.abs(r - 1) < 1e-9 ? k : k + '^' + r);
        else neg.push(k + '^' + r);
      }
      var label = pos.concat(neg).join('\u00b7');
      // One base unit in the numerator still gets a prefix, so a current axis
      // reads in pA rather than in 2e-12 A.
      if (pos.length === 1 && neg.length === 0) {
        var only = DIMS.filter(function (k) { return Math.abs(dims[k]) > 1e-9; })[0];
        var ex = Math.round(dims[only] * 1e6) / 1e6;
        var ap = autoPrefix(maxAbs, only, ex);
        var fac = maxAbs / ap.v;
        if (isFinite(fac) && fac > 0 && ap.sym !== only) {
          return { factor: fac, label: Math.abs(ex - 1) < 1e-9 ? ap.sym : ap.sym + '^' + ex };
        }
      }
      return { factor: 1, label: label };
    }
    var v = maxAbs / u.factor;
    var pick = ['', 1];
    for (var j = 0; j < AXIS_PREFIXES.length; j++) {
      var m = v / AXIS_PREFIXES[j][1];
      if (Math.abs(m) >= 1 && Math.abs(m) < 1000) { pick = AXIS_PREFIXES[j]; break; }
    }
    var left = dimString(u.leftover);
    return { factor: u.factor * pick[1], label: pick[0] + u.sym + (left ? '\u00b7' + left : '') };
  }

  /* ---------- conversion ("5 eV -> J") ---------- */

  // The arrow has to be at the top level, so an arrow inside parentheses is
  // left alone rather than silently splitting the expression.
  function splitArrow(text) {
    var depth = 0;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (depth === 0) {
        if (c === '\u2192') return { left: text.slice(0, i), right: text.slice(i + 1) };
        if (c === '-' && text.charAt(i + 1) === '>') return { left: text.slice(0, i), right: text.slice(i + 2) };
      }
    }
    return null;
  }

  // The right-hand side of "->" is a unit expression, and may also name a cell
  // that holds a quantity ("-> step"), so it is parsed with the same env.
  function parseTarget(text, env) {
    var tokens = tokenize(text);
    if (!tokens.length) throw new Error('nothing to convert to');
    var P = new Parser(tokens, env);
    var q = parseExpr(P);
    if (P.peek()) throw new Error('unexpected "' + P.peek().v + '" in the unit after "->"');
    return q;
  }

  /* ---------- public entry point ---------- */

  /**
   * Evaluate one expression against an environment of earlier definitions.
   * A leading "name =" defines a variable in env.
   * A trailing "-> unit" shows the answer in that unit, and is refused when the
   * dimensions do not match.
   * Returns { ok, kind:'value'|'def', name, text, base, converted, quantity, error }.
   */
  function evaluate(src, env) {
    env = env || {};
    var text = String(src == null ? '' : src).trim();
    if (!text) return { ok: false, error: 'empty cell' };

    var arrow = splitArrow(text);
    var target = null;
    if (arrow) {
      target = arrow.right.trim();
      text = arrow.left.trim();
      if (!target) return { ok: false, error: 'nothing to convert to after "->"' };
      if (!text) return { ok: false, error: 'nothing to convert before "->"' };
    }

    try {
      var tokens = tokenize(text);
      if (!tokens.length) return { ok: false, error: 'empty cell' };

      var name = null;
      if (tokens.length > 2 && tokens[0].type === 'id' && tokens[1].v === '=') {
        name = tokens[0].name;
        tokens = tokens.slice(2);
        if (!tokens.length) return { ok: false, error: 'nothing to the right of "="' };
      }

      var P = new Parser(tokens, env);
      var q = parseExpr(P);
      if (P.peek()) throw new Error('unexpected "' + P.peek().v + '"');

      if (target) {
        var tq = parseTarget(target, env);
        if (!dimEq(q.d, tq.d)) throw new Error('cannot convert ' + unitLabel(q.d) + ' to "' + target + '"');
        if (!isFinite(tq.v) || tq.v === 0) throw new Error('"' + target + '" is not a usable unit');
        if (name) env[name] = q;
        var convText = hasU(q)
          ? fmtPair(q.v / tq.v, q.u / Math.abs(tq.v)) + ' ' + target
          : fmtNumber(q.v / tq.v) + ' ' + target;
        return {
          ok: true,
          kind: name ? 'def' : 'value',
          name: name,
          text: convText,
          base: formatQuantity(q).base,
          quantity: q,
          converted: target
        };
      }

      var fmt = formatQuantity(q);
      if (name) env[name] = q;
      return {
        ok: true,
        kind: name ? 'def' : 'value',
        name: name,
        text: fmt.text,
        base: fmt.base,
        quantity: q
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  // The pieces other modules need: the lexer (one definition of what a number,
  // a name and an operator look like), the dimension arithmetic, and a way to
  // build a quantity. mathx.js builds matrices, derivatives and integrals on
  // top of these rather than re-implementing dimension checks.
  return {
    evaluate: evaluate,
    formatQuantity: formatQuantity,
    fmtNumber: fmtNumber,
    fmtPair: fmtPair,
    hasU: hasU,
    dimString: dimString,
    unitLabel: unitLabel,
    scaleFor: scaleFor,
    scalar: function (v) { return { v: v, d: zeroDims() }; },
    quantity: function (v, d) { return { v: v, d: d }; },
    zeroDims: zeroDims,
    dimAdd: dimAdd,
    dimScale: dimScale,
    dimEq: dimEq,
    dimIsEmpty: dimIsEmpty,
    tokenize: tokenize,
    normalize: normalize,
    lookupUnit: lookupUnit,
    constants: CONST,
    UNITS: UNITS
  };
});
