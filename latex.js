/* latex.js - a posted result, as LaTeX.
 *
 * Every block the box draws can leave as LaTeX: a calculation as the formula
 * that was typed and the value it produced, a chart as a pgfplots axis, a data
 * block as a table with the fit beside it. The point is that a number argued
 * over in the thread can be pasted into the paper without being retyped, which
 * is where transcription errors come from.
 *
 * Works as a plain browser script (window.Latex) and under node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./units.js'));
  else root.Latex = factory(root.Units);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  /* ------------------------------------------------------------- notation */

  var GREEK = {
    alpha: '\\alpha', beta: '\\beta', gamma: '\\gamma', delta: '\\delta',
    epsilon: '\\epsilon', varepsilon: '\\varepsilon', zeta: '\\zeta', eta: '\\eta',
    theta: '\\theta', iota: '\\iota', kappa: '\\kappa', lambda: '\\lambda',
    mu: '\\mu', nu: '\\nu', xi: '\\xi', pi: '\\pi', rho: '\\rho', sigma: '\\sigma',
    tau: '\\tau', upsilon: '\\upsilon', phi: '\\phi', varphi: '\\varphi',
    chi: '\\chi', psi: '\\psi', omega: '\\omega',
    Gamma: '\\Gamma', Delta: '\\Delta', Theta: '\\Theta', Lambda: '\\Lambda',
    Xi: '\\Xi', Pi: '\\Pi', Sigma: '\\Sigma', Upsilon: '\\Upsilon',
    Phi: '\\Phi', Psi: '\\Psi', Omega: '\\Omega',
    'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma', 'δ': '\\delta',
    'ε': '\\epsilon', 'ζ': '\\zeta', 'η': '\\eta', 'θ': '\\theta',
    'ι': '\\iota', 'κ': '\\kappa', 'λ': '\\lambda', 'μ': '\\mu', 'µ': '\\mu',
    'ν': '\\nu', 'ξ': '\\xi', 'π': '\\pi', 'ρ': '\\rho', 'σ': '\\sigma',
    'τ': '\\tau', 'υ': '\\upsilon', 'φ': '\\phi', 'χ': '\\chi', 'ψ': '\\psi',
    'ω': '\\omega', 'Γ': '\\Gamma', 'Δ': '\\Delta', 'Θ': '\\Theta',
    'Λ': '\\Lambda', 'Ξ': '\\Xi', 'Π': '\\Pi', 'Σ': '\\Sigma', 'Φ': '\\Phi',
    'Ψ': '\\Psi', 'Ω': '\\Omega', 'ħ': '\\hbar', 'ℏ': '\\hbar'
  };

  // Names that are units (or built-in constants), which sit upright in a
  // formula rather than in italic.
  function isUnitName(name) {
    return !!U.lookupUnit(name);
  }

  function isConstantName(name) {
    return Object.prototype.hasOwnProperty.call(U.constants, name);
  }

  function nameTex(name) {
    if (GREEK[name]) return GREEK[name];
    var parts = String(name).split('_');
    var head = parts.shift();
    // F_ceiling is a force with a subscript, not a farad: a name that carries a
    // subscript is a variable, so its head stays italic.
    var upright = parts.length ? false : (isUnitName(head) || isConstantName(head));
    var base = GREEK[head] || (upright ? '\\mathrm{' + head + '}' : head);
    if (!parts.length) return base;
    var sub = parts.join('\\_');
    var subTex = GREEK[sub] || '\\mathrm{' + sub + '}';
    return base + '_{' + subTex + '}';
  }

  function numTex(v) {
    var s = U.fmtNumber(v);
    return sciTex(s);
  }

  // 4.28e-21 -> 4.28\times10^{-21}
  function sciTex(s) {
    var m = /^(-?[\d.]+)e([-+]?\d+)$/.exec(String(s));
    if (!m) return String(s);
    return m[1] + '\\times10^{' + parseInt(m[2], 10) + '}';
  }

  // A value with its error, from the formatter that draws it in the app, so the
  // paper and the screen cannot disagree.
  function pairTex(v, u) {
    var s = U.fmtPair(v, u);
    s = s.replace(/\s*±\s*/g, ' \\pm ');
    var m = /^\(([^)]+)\)e([-+]?\d+)$/.exec(s);
    if (m) return '\\left(' + m[1] + '\\right)\\times10^{' + parseInt(m[2], 10) + '}';
    return s;
  }

  /* ---------------------------------------------------------- unit strings */

  var UNIT_CH = /[A-Za-zµμÅΩħℏ]/;

  // "10.38 pN" -> { num: "10.38", unit: "pN" }, keeping an error in brackets
  // with its exponent, where the number itself contains spaces.
  function splitValue(text) {
    var s = String(text == null ? '' : text).trim();
    for (var i = 1; i < s.length; i++) {
      if (UNIT_CH.test(s.charAt(i)) && s.charAt(i - 1) === ' ') {
        return { num: s.slice(0, i).trim(), unit: s.slice(i).trim() };
      }
    }
    return { num: s, unit: '' };
  }

  function unitTex(unit) {
    if (!unit) return '';
    var pieces = String(unit).split('·');
    var out = pieces.map(function (piece) {
      var slash = String(piece).split('/');
      if (slash.length === 2) return unitTex(slash[0]) + '/' + unitTex(slash[1]);
      if (slash.length > 2) return '\\mathrm{' + piece + '}';
      var m = /^([A-Za-zµμÅΩħℏ]+)(?:\^(-?[\d.]+))?$/.exec(piece);
      if (!m) return '\\mathrm{' + piece + '}';
      var base = m[1];
      var exp = m[2];
      var tex;
      if (base.charAt(0) === 'µ' || base.charAt(0) === 'μ') tex = '\\mu\\mathrm{' + base.slice(1) + '}';
      else if (base === 'Ω') tex = '\\Omega';
      else if (base === 'Å') tex = '\\mathrm{\\AA}';
      else tex = '\\mathrm{' + base + '}';
      return exp === undefined ? tex : tex + '^{' + exp + '}';
    });
    return out.join('\\,\\cdot\\,');
  }

  // A result string from the box, as LaTeX: "1.23 ± 0.04 m/s" ->
  // "1.23 \pm 0.04\ \mathrm{m}\,\mathrm{s}^{-1}".
  function valueTex(text) {
    var parts = splitValue(text);
    var num = parts.num.replace(/\s*±\s*/g, ' \\pm ');
    var m = /^(.*?\)?)e([-+]?\d+)$/.exec(num);
    if (m) num = m[1] + '\\times10^{' + parseInt(m[2], 10) + '}';
    var u = unitTex(parts.unit);
    return num + (u ? '\\ ' + u : '');
  }

  /* ------------------------------------------------------- expression tree */

  // The same grammar and precedence as the box, over the same tokens, so what
  // leaves as LaTeX is the expression that was actually evaluated.
  function parseTree(src) {
    var tokens = U.tokenize(src);
    if (!tokens.length) throw new Error('nothing to convert');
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
        if (t && (t.type === 'num' || t.type === 'id' || t.v === '(')) left = { t: 'mul', a: left, b: unary(), implicit: true };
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
      if (t.type === 'num') return { t: 'num', v: t.v, u: t.u };
      if (t.v === '(') {
        var inner = expr();
        var close = take();
        if (!close || close.v !== ')') throw new Error('missing a closing ")"');
        return { t: 'group', a: inner };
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
        return { t: 'id', name: t.name };
      }
      throw new Error('unexpected "' + t.v + '"');
    }
    var out = expr();
    if (peek()) throw new Error('unexpected "' + peek().v + '"');
    return out;
  }

  function isUnitNode(node) {
    if (!node) return false;
    if (node.t === 'id') return isUnitName(node.name) || isConstantName(node.name);
    if (node.t === 'pow') return isUnitNode(node.a);
    if (node.t === 'mul') return isUnitNode(node.a) && isUnitNode(node.b);
    return false;
  }

  var FUNC_TEX = {
    sin: '\\sin', cos: '\\cos', tan: '\\tan', exp: '\\exp', ln: '\\ln',
    log10: '\\log_{10}', log: '\\log', abs: '\\left|', sqrt: '\\sqrt'
  };

  function tex(node, ctx) {
    ctx = ctx || 1;
    var s;
    if (!node) return '';
    if (node.t === 'num') {
      var txt = node.u ? pairTex(node.v, node.u) : numTex(node.v);
      return txt;
    }
    if (node.t === 'id') return nameTex(node.name);
    if (node.t === 'group') return '\\left(' + tex(node.a, 1) + '\\right)';
    if (node.t === 'neg') return '-' + tex(node.a, 3);
    if (node.t === 'add' || node.t === 'sub') {
      s = tex(node.a, 1) + (node.t === 'add' ? ' + ' : ' - ') + tex(node.b, 2);
      return ctx > 1 ? '\\left(' + s + '\\right)' : s;
    }
    if (node.t === 'mul') {
      // "8 nm" and "2 pi" read as a value and its unit, not a product.
      var glue = isUnitNode(node.b) ? '\\,' : ' \\cdot ';
      s = tex(node.a, 3) + glue + tex(node.b, 3);
      return ctx > 3 ? '\\left(' + s + '\\right)' : s;
    }
    if (node.t === 'div') return '\\frac{' + tex(node.a, 1) + '}{' + tex(node.b, 1) + '}';
    if (node.t === 'pow') return tex(node.a, 4) + '^{' + tex(node.b, 1) + '}';
    if (node.t === 'call') {
      var name = node.name;
      if (name === 'diff' && node.args.length >= 2) {
        var v = tex(node.args[1], 1);
        return '\\frac{\\mathrm{d}}{\\mathrm{d}' + v + '}\\left(' + tex(node.args[0], 1) + '\\right)';
      }
      if (name === 'int' && node.args.length === 4) {
        return '\\int_{' + tex(node.args[2], 1) + '}^{' + tex(node.args[3], 1) + '} ' +
          tex(node.args[0], 1) + '\\,\\mathrm{d}' + tex(node.args[1], 1);
      }
      if (name === 'int' && node.args.length === 2) {
        return '\\int ' + tex(node.args[0], 1) + '\\,\\mathrm{d}' + tex(node.args[1], 1);
      }
      if (name === 'solve' && node.args.length === 2) {
        return '\\text{solve}\\left(' + tex(node.args[0], 1) + ',\\ ' + tex(node.args[1], 1) + '\\right)';
      }
      if (name === 'sqrt') return '\\sqrt{' + tex(node.args[0], 1) + '}';
      if (name === 'abs') return '\\left|' + tex(node.args[0], 1) + '\\right|';
      var fn = FUNC_TEX[name] || ('\\mathrm{' + name + '}');
      return fn + '\\left(' + node.args.map(function (a) { return tex(a, 1); }).join(',\\ ') + '\\right)';
    }
    return '';
  }

  // "5 eV -> J" is two expressions and an arrow, so it is split at the top level
  // rather than handed to the parser, which only knows one expression.
  function arrowSplit(text) {
    var depth = 0;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (depth === 0 && c === '-' && text.charAt(i + 1) === '>') {
        return { left: text.slice(0, i), right: text.slice(i + 2) };
      }
      else if (depth === 0 && c === '\u2192') return { left: text.slice(0, i), right: text.slice(i + 1) };
    }
    return null;
  }

  /** The LaTeX for one expression as it was typed. */
  function exprTex(src) {
    var arrow = arrowSplit(String(src));
    if (arrow) {
      var target = String(arrow.right).trim();
      var targetTex = unitTex(target) || nameTex(target);
      return tex(parseTree(arrow.left), 1) + ' \\rightarrow ' + targetTex;
    }
    return tex(parseTree(src), 1);
  }

  /** A posted calculation: the formula, then the value it produced. */
  function calcTex(expr, text) {
    var left;
    try { left = exprTex(expr); } catch (e) { left = '\\text{' + String(expr).replace(/[\\{}$&#^_%~]/g, '') + '}'; }
    var m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)\s*([\s\S]*)$/.exec(String(expr).trim());
    if (m) {
      // a definition: name = expression = value
      return nameTex(m[1]) + ' &= ' + exprTex(m[2]) + ' = ' + valueTex(text);
    }
    return left + ' = ' + valueTex(text);
  }

  /** A cell result as a display equation. */
  function display(texBody) {
    return '\\begin{equation*}\n  ' + texBody + '\n\\end{equation*}';
  }

  /* ----------------------------------------------------------------- charts */

  /** A posted chart as a pgfplots axis, with the range and the axis unit. */
  function plotTex(plot) {
    if (!plot || !plot.expr) return '';
    // pgfplots evaluates its own math, so the body is the expression as it was
    // evaluated, not LaTeX: 1e-11 and exp(-x/2) are what pgfplots understands.
    var body = plot.resolved || plot.expr;
    var unit = plot.unit ? unitTex(plot.unit) : '';
    var lines = [];
    lines.push('\\begin{tikzpicture}');
    lines.push('\\begin{axis}[');
    lines.push('  width=9cm, height=6cm,');
    lines.push('  xlabel={$x$},');
    if (unit) lines.push('  ylabel={$' + unit + '$},');
    lines.push('  grid=major,');
    lines.push('  domain=' + plot.from + ':' + plot.to + ',');
    lines.push('  samples=200,');
    lines.push('  trig format=rad');
    lines.push(']');
    lines.push('  \\addplot[thick, blue] {' + body + '};');
    lines.push('\\end{axis}');
    lines.push('\\end{tikzpicture}');
    return lines.join('\n');
  }

  /* ------------------------------------------------------------- data blocks */

  /** A pasted column (or two) as a table, with the fit under it when there is one. */
  function dataTex(seg, info) {
    if (!seg || !seg.rows || !seg.rows.length) return '';
    var cols = seg.cols || 1;
    var lines = [];
    var heads = [];
    var factors = [];
    for (var c = 0; c < cols; c++) {
      var f = U.formatQuantity(seg.rows[0][c]);
      var parts = splitValue(f.text);
      heads.push(parts.unit);
      var shown = parseFloat(parts.num.replace(/[^\d.eE+-]/g, ''));
      factors.push(shown && seg.rows[0][c].v ? seg.rows[0][c].v / shown : 1);
    }
    lines.push('\\begin{tabular}{' + new Array(cols + 1).join('r') + '}');
    lines.push('\\hline');
    if (heads.some(function (h) { return !!h; })) {
      lines.push(heads.map(function (h) { return h ? '$' + unitTex(h) + '$' : ''; }).join(' & ') + ' \\\\');
    }
    seg.rows.forEach(function (row) {
      var cells = row.map(function (q, ci) {
        return '$' + numTex(q.v / (factors[ci] || 1)) + '$';
      });
      lines.push(cells.join(' & ') + ' \\\\');
    });
    lines.push('\\hline');
    lines.push('\\end{tabular}');
    if (info && info.eqTex) {
      lines.push('');
      lines.push('\\begin{equation*}');
      lines.push('  ' + info.eqTex);
      lines.push('\\end{equation*}');
    }
    return lines.join('\n');
  }

  return {
    exprTex: exprTex,
    calcTex: calcTex,
    valueTex: valueTex,
    unitTex: unitTex,
    nameTex: nameTex,
    plotTex: plotTex,
    dataTex: dataTex,
    display: display,
    splitValue: splitValue
  };
});
