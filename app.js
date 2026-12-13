/* app.js - Labpad: threaded messages, LaTeX, unit-aware cells, cell references,
 * per-thread documents, results shared between threads, and a message box that
 * evaluates, plots and converts on its own.
 * Static single page: state lives in memory and in localStorage. No backend.
 */
(function () {
  'use strict';

  var STORE = 'labpad.v4';
  var STORE_OLD = 'labpad.v3';

  // @m9 (a cell in this thread) or @t1.m9 / @t1.F_ceiling (a cell in another thread)
  var REF_RE = /@([A-Za-z][A-Za-z0-9_-]*)(?:\.([A-Za-z][A-Za-z0-9_-]*))?/g;

  var AUTHORS = {
    priya: { name: 'Priya Raman', role: 'PI', hue: 212 },
    arjun: { name: 'Arjun Nair', role: 'postdoc', hue: 340 },
    you: { name: 'You', role: '', hue: 152 }
  };

  /* ------------------------------------------------------------------ seed */

  function seed() {
    return {
      threads: [
        {
          id: 't1',
          title: 'Kinesin stall force: where is the factor of 2?',
          docs: [
            {
              id: 'n1',
              title: 'Methods: the stall force paragraph',
              at: '09:56',
              body: 'The stall force of the construct was measured at $7\\,\\mathrm{pN}$ in the optical trap. Dividing the free energy of ATP hydrolysis by the $8\\,\\mathrm{nm}$ step gives a ceiling of @m9, so the motor converts about @r1 of the available free energy into work. With the recalibrated step the ceiling is @m12, a difference of @m14.\n\nThese numbers are live: edit a cell above and this paragraph follows it.'
            }
          ],
          messages: [
            {
              id: 'm1', author: 'priya', at: '09:12',
              text: 'Before Thursday\'s group meeting. The trap says the motor stalls near $7\\,\\mathrm{pN}$. The back-of-envelope from ATP free energy over an $8\\,\\mathrm{nm}$ step says about $10\\,\\mathrm{pN}$. One of those is wrong, or we are missing a factor. Working it through below.',
              replies: []
            },
            { id: 'm2', author: 'priya', at: '09:14', cell: 'k_B = 1.380649e-23 J/K', replies: [] },
            { id: 'm3', author: 'priya', at: '09:15', cell: 'T = 310 K', replies: [] },
            { id: 'm4', author: 'priya', at: '09:16', cell: 'kT = k_B * T', replies: [] },
            { id: 'm5', author: 'priya', at: '09:18', cell: 'dG_ATP = 50 kJ/mol', replies: [] },
            { id: 'm6', author: 'priya', at: '09:19', cell: 'dG_molecule = dG_ATP / N_A', replies: [] },
            { id: 'm7', author: 'priya', at: '09:20', cell: 'dG_in_kT = dG_molecule / kT', replies: [] },
            { id: 'm8', author: 'priya', at: '09:22', cell: 'step = 8 nm', replies: [] },
            {
              id: 'm9', author: 'priya', at: '09:23',
              cell: 'F_ceiling = dG_molecule / step',
              replies: [
                {
                  id: 'r1', author: 'arjun', at: '09:31',
                  pin: { threadId: 't1', handle: 'm9', text: '10.38 pN' },
                  text: 'That $10\\,\\mathrm{pN}$ is a ceiling, not a prediction. Dividing $\\Delta G$ by the step assumes every joule of hydrolysis becomes mechanical work. Multiply the measured stall force by the step and you get the work the motor actually does:',
                  cell: 'efficiency = (7 pN * step) / dG_molecule'
                },
                {
                  id: 'r2', author: 'arjun', at: '09:33',
                  text: 'About 70%. Neither number is wrong: the trap measures force, the free energy bounds it. Nothing to fix, just a sentence in the methods so nobody re-derives this at review time.'
                },
                {
                  id: 'r3', author: 'priya', at: '09:40',
                  text: 'Good. Then the trap is not the problem. Arjun, put the ceiling and the efficiency number in the draft.'
                }
              ]
            },
            {
              id: 'm10', author: 'priya', at: '09:52',
              text: 'One more check before the draft goes out. The trap calibration note says the step is closer to $8.2\\,\\mathrm{nm}$, not $8$. I am redefining it below, but the number already in the draft came from the $8\\,\\mathrm{nm}$ cell, so I want both visible.'
            },
            { id: 'm11', author: 'priya', at: '09:53', cell: 'step = 8.2 nm', replies: [] },
            { id: 'm12', author: 'priya', at: '09:53', cell: 'F_ceiling_recal = dG_molecule / step', replies: [] },
            {
              id: 'm13', author: 'priya', at: '09:54',
              text: 'The first cell is pinned to the cell that produced the draft number: @m9 still reads 10.38 pN even though step was redefined above it. What the calibration costs us is the difference below.',
              replies: []
            },
            { id: 'm14', author: 'priya', at: '09:55', cell: 'draft_vs_recal = @m9 - F_ceiling_recal', replies: [] }
          ]
        },
        {
          id: 't2',
          title: 'Osmotic pressure in pascals, not atm',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'priya', at: '10:02',
              text: 'Sanity check before we trust the core facility\'s osmolality number. Our buffer is $100\\,\\mathrm{mM}$ salt and the bench is at $310\\,\\mathrm{K}$.',
              replies: []
            },
            { id: 'm2', author: 'priya', at: '10:03', cell: 'c = 100 mM', replies: [] },
            { id: 'm3', author: 'priya', at: '10:04', cell: 'R = 8.314 J/(mol K)', replies: [] },
            { id: 'm4', author: 'priya', at: '10:05', cell: 'T = 310 K', replies: [] },
            {
              id: 'm5', author: 'priya', at: '10:06', cell: 'Pi_osm = c * R * T',
              replies: [
                {
                  id: 'r1', author: 'arjun', at: '10:20',
                  text: 'About $2.5\\,\\mathrm{atm}$, which is the salt alone. The core reported $290\\,\\mathrm{mOsm}$ for the full medium, so that is not a contradiction: theirs includes everything else in the recipe.'
                }
              ]
            }
          ]
        },
        {
          id: 't3',
          title: 'How long does a protein take to cross an E. coli?',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'arjun', at: '11:15',
              text: 'Quick one for the intro: is diffusion ever the slow part in the cytoplasm?',
              replies: []
            },
            { id: 'm2', author: 'arjun', at: '11:16', cell: 'D = 10 µm^2/s', replies: [] },
            { id: 'm3', author: 'arjun', at: '11:17', cell: 'L = 1 µm', replies: [] },
            {
              id: 'm4', author: 'arjun', at: '11:18', cell: 't_cross = L^2 / (6 * D)',
              replies: [
                {
                  id: 'r1', author: 'priya', at: '11:34',
                  text: 'And a small metabolite is two orders of magnitude faster, around $500\\,\\mathrm{µm^2/s}$, so crossing is never the limit. Reactions are.'
                }
              ]
            }
          ]
        },
        {
          id: 't4',
          title: 'Why does my rate constant keep coming out in mol/s?',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'you', at: '12:05',
              text: 'I keep getting nonsense out of the Michaelis-Menten algebra. I think I am adding a velocity to a concentration somewhere. Trying it here so the tool tells me where.',
              replies: []
            },
            { id: 'm2', author: 'you', at: '12:06', cell: 'v_max = 1e-6 mol/(L s)', replies: [] },
            { id: 'm3', author: 'you', at: '12:07', cell: 'K_M = 50 µM', replies: [] },
            {
              id: 'm4', author: 'you', at: '12:08', cell: 'v_max + K_M',
              replies: [
                {
                  id: 'r1', author: 'priya', at: '12:14',
                  text: 'That red box is the point of the thing. It refuses instead of handing you a number with the wrong units, which is what a plain calculator does.'
                }
              ]
            },
            {
              id: 'm5', author: 'you', at: '12:10',
              text: 'And pointing at a cell that does not exist should fail the same way, instead of quietly guessing:',
              replies: []
            },
            { id: 'm6', author: 'you', at: '12:11', cell: 'K_M + @nope', replies: [] }
          ]
        },
        {
          id: 't5',
          title: 'Figure 1 caption: numbers pulled from the kinesin thread',
          docs: [
            {
              id: 'n1',
              title: 'Figure 1 caption (draft)',
              at: '15:08',
              body: 'Measured stall force ($7\\,\\mathrm{pN}$) against the computed ceiling of @t1.F_ceiling, which leaves headroom of @headroom. The draft used a step of @t1.m8; the recalibrated step is @t1.step.\n\nNothing here is retyped: every number is a reference into the kinesin thread.'
            }
          ],
          messages: [
            {
              id: 'm1', author: 'priya', at: '15:02',
              text: 'Caption for Fig 1. Instead of retyping the ceiling, this thread pulls it out of the kinesin thread. If a cell there changes, this thread follows.',
              replies: []
            },
            { id: 'm2', author: 'priya', at: '15:03', cell: 'F_ceiling_now = @t1.F_ceiling', replies: [] },
            { id: 'm3', author: 'priya', at: '15:04', cell: 'headroom = F_ceiling_now / 7 pN', replies: [] },
            {
              id: 'm4', author: 'arjun', at: '15:06',
              text: 'Worth keeping straight in the caption: a handle pins the exact cell (@t1.m8 is the step we started from), a name follows that thread\'s current definition (@t1.step is the recalibrated one).',
              replies: []
            },
            { id: 'm5', author: 'arjun', at: '15:06', cell: 'step_then = @t1.m8', replies: [] },
            { id: 'm6', author: 'arjun', at: '15:07', cell: 'step_now = @t1.step', replies: [] }
          ]
        },
        {
          id: 't6',
          title: 'The message box itself: evaluate, plot, convert',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'priya', at: '16:10',
              text: 'Everything in this thread happens in the message box, with no cell needed. Start a message with `=` and it is worked out with units before you post it, and the post keeps the number it was posted with.',
              replies: []
            },
            { id: 'm2', author: 'priya', at: '16:11', eval: { expr: 'kB * 310 K', text: '4.28e-21 J', ok: true }, replies: [] },
            {
              id: 'm3', author: 'priya', at: '16:12',
              text: 'The constants are built in, so nothing has to be defined above: `kB`, `hbar`, `e`, `me`, `c`, `NA`, `R`, `G`, `eps0`. And `->` puts the answer in the unit that was asked for, refusing when the dimensions do not match.',
              replies: []
            },
            { id: 'm4', author: 'priya', at: '16:13', eval: { expr: '5 eV -> J', text: '8.011e-19 J', ok: true }, replies: [] },
            {
              id: 'm5', author: 'arjun', at: '16:18',
              parts: [
                { type: 'text', text: '`/plot` draws the expression inside the sentence it is written in. Here is the ceiling from @t1.m9 decaying over eight nanometres of travel,' },
                { type: 'plot', expr: '@t1.m9 * exp(-x/2)', from: 0, to: 8 },
                { type: 'text', text: 'and half of it is gone within about 1.4 nm, which is the point of the figure. The words on either side of the command are still words.' }
              ],
              replies: []
            },
            {
              id: 'm6', author: 'you', at: '16:26',
              text: 'And a conversion that cannot work is refused, rather than quietly giving me a number in the wrong units:',
              replies: []
            },
            { id: 'm7', author: 'you', at: '16:27', eval: { expr: '5 eV -> m', ok: false, error: 'cannot convert J to "m"' }, replies: [] },
            { id: 'm8', author: 'priya', at: '16:31', cell: 'k_spring = 10 N/m', replies: [] },
            {
              id: 'm9', author: 'priya', at: '16:32',
              text: 'Calculus happens here too, and exactly: the box differentiates the expression instead of taking a difference of nearby points. The energy of that spring, differentiated with respect to extension:',
              replies: []
            },
            { id: 'm10', author: 'priya', at: '16:33', eval: { expr: 'diff(0.5 * k_spring * x^2, x)' }, replies: [] },
            {
              id: 'm11', author: 'priya', at: '16:34',
              text: 'Which is the force, $kx$. At two centimetres of extension, and the work done getting it there:',
              replies: []
            },
            { id: 'm12', author: 'priya', at: '16:34', eval: { expr: 'diff(0.5 * k_spring * x^2, x, 0.02 m)' }, replies: [] },
            { id: 'm13', author: 'priya', at: '16:35', eval: { expr: 'int(k_spring * x, x, 0 m, 0.02 m)' }, replies: [] },
            {
              id: 'm14', author: 'arjun', at: '16:41',
              text: 'Matrices come back drawn, and a pasted column of numbers comes back summarised. Those two have their own threads so this one stays about the box.'
            }
          ]
        },
        {
          id: 't7',
          title: 'Coupled oscillators: eigenvalues without leaving the thread',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'arjun', at: '17:02',
              text: 'Two equal masses on a spring, the coupled-oscillator problem from the first-year course. The dynamical matrix is 2 by 2, and its eigenvalues are the squared angular frequencies. Doing it in the thread so the arithmetic stays visible.'
            },
            { id: 'm2', author: 'arjun', at: '17:03', cell: 'k = 10 N/m' },
            { id: 'm3', author: 'arjun', at: '17:03', cell: 'm = 1e-12 kg' },
            {
              id: 'm4', author: 'arjun', at: '17:04',
              text: 'The matrix, written the way it would be on paper. It comes back drawn, with the determinant and the eigenvalues underneath it:'
            },
            { id: 'm5', author: 'arjun', at: '17:05', cell: '[[2*k/m, -k/m], [-k/m, 2*k/m]]' },
            {
              id: 'm6', author: 'arjun', at: '17:06',
              text: 'So the eigenvalues are $10^{13}$ and $3\\times 10^{13}\\,\\mathrm{s^{-2}}$, and the two modes sit at $\\sqrt{k/m}$ and $\\sqrt{3k/m}$.'
            },
            { id: 'm7', author: 'priya', at: '17:12', cell: 'f_1 = sqrt(k/m) / (2*pi) -> kHz' },
            { id: 'm8', author: 'priya', at: '17:12', cell: 'f_2 = sqrt(3*k/m) / (2*pi) -> kHz' },
            {
              id: 'm9', author: 'priya', at: '17:13',
              text: 'About 503 kHz and 872 kHz. The ratio is $\\sqrt{3}$, which is the number worth remembering: the optical mode of two equal masses sits at $\\sqrt{3}$ times the acoustic one.'
            },
            {
              id: 'm10', author: 'arjun', at: '17:18',
              text: 'And the eigenvalues on their own, when the drawing is in the way:',
              replies: [
                { id: 'r1', author: 'priya', at: '17:21', pin: { threadId: 't7', handle: 'm8', text: '871.7 kHz' }, text: 'Pinned to the optical frequency, so the reply still means that number if the spring constant changes later.' }
              ]
            },
            { id: 'm11', author: 'arjun', at: '17:19', cell: 'eig([[2*k/m, -k/m], [-k/m, 2*k/m]])' }
          ]
        },
        {
          id: 't8',
          title: 'Trap stiffness: five repeats and a drift check',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'priya', at: '18:05',
              text: 'Five repeats of the trap stiffness calibration, in pN/nm. Pasting the column here instead of opening a statistics tool:'
            },
            {
              id: 'm2', author: 'priya', at: '18:06',
              parts: [{ type: 'data', text: '0.0412 pN/nm\n0.0441 pN/nm\n0.0398 pN/nm\n0.0430 pN/nm\n0.0419 pN/nm' }]
            },
            {
              id: 'm3', author: 'priya', at: '18:07',
              text: 'Mean 42 µN·m^-1, spread 1.65 µN·m^-1, which is about 4% of the reading. That is the sentence for the methods, and nobody retypes it.'
            },
            {
              id: 'm4', author: 'priya', at: '18:09',
              text: 'The same calibration against the piezo reading, to see whether it drifts with displacement. Two columns this time, separated by a comma, each value with its own unit:'
            },
            {
              id: 'm5', author: 'priya', at: '18:10',
              parts: [{ type: 'data', text: '0.5 µm, 0.0400 pN/nm\n1.0 µm, 0.0414 pN/nm\n1.5 µm, 0.0431 pN/nm\n2.0 µm, 0.0444 pN/nm\n2.5 µm, 0.0460 pN/nm' }]
            },
            {
              id: 'm6', author: 'arjun', at: '18:22',
              text: 'A slope of 3 µN·m^-1 per µm, so the calibration does drift, and $r^2$ says how well a line holds it. Worth a line in the methods before the next set of runs.'
            }
          ]
        }
      ]
    };
  }

  /* ----------------------------------------------------------------- state */

  var state = load();
  var activeId = state.threads.length ? state.threads[0].id : null;
  var replyTo = null;
  var view = 'thread';       // 'thread' | 'docs'
  var editingDoc = null;     // doc id being edited
  var cellCache = {};        // "threadId|itemId" -> result
  var computing = {};        // cycle guard

  function load() {
    var saved = null;
    try {
      var raw = localStorage.getItem(STORE) || localStorage.getItem(STORE_OLD);
      if (raw) saved = JSON.parse(raw);
    } catch (e) { saved = null; }
    if (!saved || !Array.isArray(saved.threads) || !saved.threads.length) return seed();
    var moved = migrate(saved);
    // Keep the migrated page under the current key, so the old one is read once.
    try { localStorage.setItem(STORE, JSON.stringify(moved)); } catch (e) { /* private mode */ }
    return moved;
  }

  // A saved page from an older build keeps its messages, and picks up any
  // seeded thread or seeded message it has not seen yet. Nothing the user wrote
  // is removed, and running it twice changes nothing.
  function migrate(saved) {
    saved.threads.forEach(function (t) { if (!Array.isArray(t.docs)) t.docs = []; });
    var fresh = seed();
    fresh.threads.forEach(function (ft) {
      var have = null;
      saved.threads.forEach(function (t) { if (t.id === ft.id) have = t; });
      if (!have) { saved.threads.push(ft); return; }
      have.messages = have.messages || [];
      var known = {};
      have.messages.forEach(function (m) { known[m.id] = true; });
      ft.messages.forEach(function (m) { if (!known[m.id]) have.messages.push(m); });
      if (!have.docs.length && ft.docs && ft.docs.length) have.docs = ft.docs;
    });
    return saved;
  }

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function nowLabel() {
    var d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function activeThread() {
    for (var i = 0; i < state.threads.length; i++) if (state.threads[i].id === activeId) return state.threads[i];
    return null;
  }

  function threadById(id) {
    for (var i = 0; i < state.threads.length; i++) if (state.threads[i].id === id) return state.threads[i];
    return null;
  }

  /* ------------------------------------------------------- reading order */

  // A thread reads top to bottom, with each message's replies counted as part
  // of that message. Cells are evaluated in this order, so a cell can use any
  // name defined above it.
  function flatten(thread) {
    var out = [];
    (thread.messages || []).forEach(function (m) {
      out.push(m);
      (m.replies || []).forEach(function (r) { out.push(r); });
    });
    return out;
  }

  function itemById(thread, id) {
    var items = flatten(thread);
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }

  // The last cell in a thread that defines `name`. So @t1.step is that thread's
  // current value of step, while @t1.m8 is the exact cell, whatever came later.
  function lastDefiner(thread, name) {
    var found = null;
    flatten(thread).forEach(function (it) {
      if (!it.cell) return;
      var m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(it.cell);
      if (m && m[1] === name) found = it;
    });
    return found;
  }

  /* --------------------------------------------------------- references */

  // A referenced cell's value is substituted as an SI literal, so the unit
  // engine sees a plain quantity and keeps checking dimensions as usual.
  function siLiteral(q) {
    var s = '(' + String(q.v);
    var d = Units.dimString(q.d);
    if (d) s += ' * ' + d.split('·').join(' * ');
    return s + ')';
  }

  function resolveRef(spec, fromThread) {
    var threadId = fromThread.id;
    var target = spec;
    var dot = spec.indexOf('.');
    if (dot > 0) { threadId = spec.slice(0, dot); target = spec.slice(dot + 1); }
    var thread = threadById(threadId);
    if (!thread) throw new Error('no thread "@' + threadId + '"');
    var item = itemById(thread, target) || lastDefiner(thread, target);
    if (!item) throw new Error('unknown cell "@' + spec + '"');
    if (!item.cell) throw new Error('"@' + spec + '" is a message, not a cell');
    var res = computeCell(thread, item.id);
    if (!res || !res.ok) throw new Error('"@' + spec + '" has an error: ' + (res ? res.error : 'not evaluated'));
    return res.quantity;
  }

  function expandRefs(expr, thread) {
    return String(expr).replace(REF_RE, function (whole, a, b) {
      return siLiteral(resolveRef(b ? a + '.' + b : a, thread));
    });
  }

  function evalCell(item, thread, env) {
    var expanded;
    try {
      expanded = expandRefs(item.cell, thread);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
    return Units.evaluate(expanded, env);
  }

  function computeCell(thread, handle) {
    var key = thread.id + '|' + handle;
    if (Object.prototype.hasOwnProperty.call(cellCache, key)) return cellCache[key];
    if (computing[key]) throw new Error('circular reference at "@' + handle + '"');
    computing[key] = true;
    try {
      var env = {};
      var items = flatten(thread);
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var res = it.cell ? evalCell(it, thread, env) : null;
        cellCache[thread.id + '|' + it.id] = res;
        if (it.id === handle) {
          if (!it.cell) throw new Error('"@' + handle + '" is a message, not a cell');
          return res;
        }
      }
      throw new Error('unknown cell "@' + handle + '"');
    } finally {
      delete computing[key];
    }
  }

  function computeThread(thread) {
    var env = {};
    flatten(thread).forEach(function (it) {
      var res = it.cell ? evalCell(it, thread, env) : null;
      it._res = res;
      cellCache[thread.id + '|' + it.id] = res;
    });
  }

  /* ------------------------------------------------------------- rendering */

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function mathHtml(tex, display) {
    if (window.katex) {
      try {
        return window.katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' });
      } catch (e) { /* fall through */ }
    }
    return '<code class="tex-fallback">' + esc(tex) + '</code>';
  }

  function refChip(spec) {
    return '<span class="ref" title="cell reference">@' + esc(spec) + '</span>';
  }

  // In a document a reference shows the cell's current value; in a message it
  // is just marked as a reference.
  function liveRef(spec, thread) {
    try {
      var q = resolveRef(spec, thread);
      var f = Units.formatQuantity(q);
      return '<span class="ref ref-live" title="@' + esc(spec) + '">' + esc(f.text) + '</span>';
    } catch (err) {
      return '<span class="ref ref-err" title="' + esc(err.message || String(err)) + '">@' + esc(spec) + '</span>';
    }
  }

  function fmtPlain(s, thread, live) {
    var out = esc(s);
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(REF_RE, function (whole, a, b) {
      var spec = b ? a + '.' + b : a;
      return live ? liveRef(spec, thread) : refChip(spec);
    });
    return out;
  }

  function renderText(text, thread, live) {
    var out = '';
    var re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
    var last = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      out += fmtPlain(text.slice(last, m.index), thread, live);
      if (m[1] != null) out += '<div class="math-block">' + mathHtml(m[1], true) + '</div>';
      else out += '<span class="math-inline">' + mathHtml(m[2], false) + '</span>';
      last = re.lastIndex;
    }
    out += fmtPlain(text.slice(last), thread, live);
    return out;
  }

  function initials(name) {
    return name.split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase();
  }

  function avatar(authorId) {
    var a = AUTHORS[authorId] || { name: authorId, hue: 200 };
    return '<div class="avatar" style="--hue:' + a.hue + '">' + esc(initials(a.name)) + '</div>';
  }

  function head(authorId, at) {
    var a = AUTHORS[authorId] || { name: authorId, role: '' };
    return '<div class="msg-head"><span class="who">' + esc(a.name) + '</span>' +
      (a.role ? '<span class="role">' + esc(a.role) + '</span>' : '') +
      '<span class="time">' + esc(at) + '</span></div>';
  }

  function exprHtml(expr) {
    return esc(expr).replace(REF_RE, function (whole, a, b) {
      return refChip(b ? a + '.' + b : a);
    });
  }

  // The second and third lines a result earns: the formula a derivative came
  // from, where it was evaluated, the determinant of a matrix.
  function extraLines(extras) {
    if (!extras || !extras.length) return '';
    return extras.map(function (e) {
      return '<div class="cell-extra">' + esc(e) + '</div>';
    }).join('');
  }

  function cellHtml(item, thread) {
    var res = item._res || { ok: false, error: 'not evaluated' };
    var cls = res.ok ? 'cell' : 'cell cell-err';
    var out = '<div class="' + cls + '" data-cell="' + esc(item.id) + '">';
    out += '<div class="cell-expr"><span class="cell-eq">=</span><code>' + exprHtml(item.cell) + '</code>' +
      '<span class="cell-tools">' +
      '<button type="button" class="cell-ref" data-act="use-ref" data-id="' + esc(item.id) +
      '" title="Insert @' + esc(item.id) + ' into the cell box">@' + esc(item.id) + '</button>' +
      '<button type="button" data-act="edit-cell" data-id="' + esc(item.id) + '">edit</button>' +
      '</span></div>';
    if (res.ok) {
      if (res.latex) {
        out += '<div class="cell-out cell-drawn"><span class="arrow">→</span><div class="math-inline">' + mathHtml(res.latex, false) + '</div></div>';
      } else {
        out += '<div class="cell-out"><span class="arrow">→</span><span class="val">' + esc(res.text) + '</span></div>';
      }
      out += extraLines(res.extras);
      if (res.base) out += '<div class="cell-base">SI base units: ' + esc(res.base) + '</div>';
      if (res.name) {
        out += '<div class="cell-named">named result <b>' + esc(res.name) + '</b> · any thread can use <code>@' +
          esc(thread.id) + '.' + esc(res.name) + '</code></div>';
      }
    } else {
      out += '<div class="cell-out"><span class="arrow">→</span><span class="val">' + esc(res.error) + '</span></div>';
    }
    out += '</div>';
    return out;
  }

  function partHtml(part, thread) {
    if (!part) return '';
    if (part.type === 'text') return '<div class="msg-text">' + renderText(part.text, thread, false) + '</div>';
    if (part.type === 'eval') return evalBlock(part, thread);
    if (part.type === 'plot') return plotBlock(part, thread);
    if (part.type === 'data') return dataHtml(part);
    return '';
  }

  function pinHtml(pin, thread) {
    var now = null;
    try {
      var t = threadById(pin.threadId) || thread;
      var it = itemById(t, pin.handle);
      if (it && it.cell) {
        var res = computeCell(t, it.id);
        if (res && res.ok) now = res.text;
      }
    } catch (e) { now = null; }
    var out = '<div class="pin">pinned to <span class="ref">@' + esc(pin.handle) + '</span>' +
      (pin.text ? ' <span class="pin-val">' + esc(pin.text) + '</span>' : '');
    if (now && pin.text && now !== pin.text) out += ' <span class="pin-drift">now ' + esc(now) + '</span>';
    return out + '</div>';
  }

  function messageHtml(msg, isReply, thread) {
    var cls = 'msg' + (msg.cell && !msg.text ? ' msg-cell' : '');
    var out = '<article class="' + cls + '" data-msg="' + esc(msg.id) + '">';
    out += avatar(msg.author);
    out += '<div class="msg-body">';
    out += head(msg.author, msg.at);
    if (msg.pin) out += pinHtml(msg.pin, thread);
    if (msg.text) out += '<div class="msg-text">' + renderText(msg.text, thread, false) + '</div>';
    if (msg.parts) msg.parts.forEach(function (part) { out += partHtml(part, thread); });
    if (msg.eval) out += evalBlock(msg.eval, thread);
    if (msg.plot) out += plotBlock(msg.plot, thread);
    if (msg.cell) out += cellHtml(msg, thread);
    if (!isReply) {
      out += '<div class="msg-actions"><button type="button" data-act="reply" data-id="' + esc(msg.id) + '">Reply</button></div>';
    }
    if (msg.replies && msg.replies.length) {
      out += '<div class="replies">';
      msg.replies.forEach(function (rep) { out += messageHtml(rep, true, thread); });
      out += '</div>';
    }
    out += '</div></article>';
    return out;
  }

  function renderSidebar() {
    var list = document.getElementById('thread-list');
    var html = '';
    state.threads.forEach(function (t) {
      var msgs = t.messages.length;
      var cells = 0;
      t.messages.forEach(function (m) {
        if (m.cell) cells++;
        (m.replies || []).forEach(function (r) { if (r.cell) cells++; });
      });
      var docs = (t.docs || []).length;
      html += '<li><button type="button" data-thread="' + esc(t.id) + '"' +
        (t.id === activeId ? ' class="active"' : '') + '>' +
        '<span class="t-title">' + esc(t.title) + '</span>' +
        '<span class="t-meta">' + msgs + ' message' + (msgs === 1 ? '' : 's') + ' · ' + cells + ' cell' + (cells === 1 ? '' : 's') +
        (docs ? ' · ' + docs + ' doc' + (docs === 1 ? '' : 's') : '') + '</span>' +
        '</button></li>';
    });
    list.innerHTML = html;
  }

  function docHtml(doc, thread) {
    if (editingDoc === doc.id) {
      return '<div class="doc doc-editing" data-doc="' + esc(doc.id) + '">' +
        '<input class="doc-title-input" type="text" value="' + esc(doc.title) + '" placeholder="Document title" aria-label="Document title">' +
        '<textarea class="doc-body-input" rows="7" aria-label="Document body" placeholder="Write the note. $k_B T$ renders as math, @m9 shows a cell\'s current value.">' + esc(doc.body) + '</textarea>' +
        '<div class="doc-actions"><button type="button" class="primary" data-act="save-doc" data-id="' + esc(doc.id) + '">Save</button>' +
        '<button type="button" data-act="cancel-doc">Cancel</button></div></div>';
    }
    return '<div class="doc" data-doc="' + esc(doc.id) + '">' +
      '<div class="doc-head"><h3>' + esc(doc.title) + '</h3>' +
      (doc.at ? '<span class="doc-meta">' + esc(doc.at) + '</span>' : '') +
      '<span class="doc-actions"><button type="button" data-act="edit-doc" data-id="' + esc(doc.id) + '">Edit</button>' +
      '<button type="button" class="danger" data-act="delete-doc" data-id="' + esc(doc.id) + '">Delete</button></span></div>' +
      '<div class="doc-body">' + (doc.body && doc.body.trim() ? renderText(doc.body, thread, true) : '<span class="hint">Empty document.</span>') + '</div></div>';
  }

  function renderDocs(thread) {
    var docs = thread.docs || [];
    document.getElementById('doc-count').textContent = String(docs.length);
    var list = document.getElementById('doc-list');
    if (!docs.length) {
      list.innerHTML = '<p class="hint docs-empty">No documents in this thread yet. A document is where a thread leaves an artifact: the methods paragraph, the figure caption, the result someone comes back to.</p>';
      return;
    }
    var html = '';
    docs.forEach(function (d) { html += docHtml(d, thread); });
    list.innerHTML = html;
  }

  function setView(v) {
    view = v;
    var main = document.querySelector('.main');
    var docsPanel = document.getElementById('docs-panel');
    var messages = document.getElementById('messages');
    var composer = document.querySelector('.composer');
    var tabThread = document.getElementById('tab-thread');
    var tabDocs = document.getElementById('tab-docs');
    var docs = v === 'docs';
    main.classList.toggle('docs-view', docs);
    docsPanel.hidden = !docs;
    messages.hidden = docs;
    composer.hidden = docs;
    tabThread.classList.toggle('active', !docs);
    tabDocs.classList.toggle('active', docs);
    tabThread.setAttribute('aria-selected', String(!docs));
    tabDocs.setAttribute('aria-selected', String(docs));
  }

  function render(opts) {
    cellCache = {};
    computing = {};
    renderSidebar();
    var thread = activeThread();
    if (!thread) return;
    computeThread(thread);
    document.getElementById('thread-title').textContent = thread.title;

    var cells = 0;
    flatten(thread).forEach(function (it) { if (it.cell) cells++; });
    var docs = (thread.docs || []).length;
    document.getElementById('thread-sub').textContent =
      thread.messages.length + ' message' + (thread.messages.length === 1 ? '' : 's') +
      ' · ' + cells + ' live cell' + (cells === 1 ? '' : 's') +
      (docs ? ' · ' + docs + ' document' + (docs === 1 ? '' : 's') : '') +
      ' · cells can point at other cells with @m9';

    var box = document.getElementById('messages');
    var html = '';
    thread.messages.forEach(function (m) { html += messageHtml(m, false, thread); });
    box.innerHTML = html;
    renderDocs(thread);
    setView(view);
    if (opts && opts.scrollEnd) box.scrollTop = box.scrollHeight;
    renderReplyBanner();
    previewComposer();
  }

  function renderReplyBanner() {
    var host = document.querySelector('.composer-msg');
    var existing = document.getElementById('reply-banner');
    if (existing) existing.remove();
    if (!replyTo) return;
    var thread = activeThread();
    var target = thread ? itemById(thread, replyTo) : null;
    var who = target ? (AUTHORS[target.author] || { name: target.author }).name : 'that message';
    var label = 'Replying to ' + who;
    if (target && target.cell) {
      var res = target._res;
      label += ' · pinned to <span class="ref">@' + esc(target.id) + '</span>' +
        (res && res.ok ? ' <span class="pin-val">→ ' + esc(res.text) + '</span>' : '');
    }
    var banner = document.createElement('div');
    banner.id = 'reply-banner';
    banner.className = 'reply-banner';
    banner.innerHTML = '<span>' + label + '</span>' +
      '<button type="button" id="reply-cancel">Cancel</button>';
    host.parentNode.insertBefore(banner, host);
  }

  function previewCell() {
    var input = document.getElementById('cell-input');
    var out = document.getElementById('cell-preview');
    var thread = activeThread();
    var raw = input.value.trim();
    if (!raw) {
      out.className = 'cell-preview';
      out.innerHTML = '<span class="hint">Type an expression with units, a built-in constant like kB, a conversion like 5 eV -&gt; J, or @m9 to use another cell\'s value.</span>';
      return;
    }
    var res = thread ? evalCell({ cell: raw }, thread, envAfterThread(thread)) : { ok: false, error: 'no thread' };
    if (res.ok) {
      out.className = 'cell-preview';
      if (res.latex) {
        out.innerHTML = '<div class="math-inline">' + mathHtml(res.latex, false) + '</div>' + extraLines(res.extras);
      } else {
        out.innerHTML = '<span class="val">→ ' + esc(res.text) + '</span>' +
          (res.base ? ' <span class="base">· SI base: ' + esc(res.base) + '</span>' : '') +
          (res.extras && res.extras.length ? '<div class="pv-extra">' + esc(res.extras[0]) + '</div>' : '');
      }
    } else {
      out.className = 'cell-preview error';
      out.innerHTML = '→ ' + esc(res.error);
    }
  }

  function envAfterThread(thread) {
    var env = {};
    flatten(thread).forEach(function (it) {
      if (it.cell) evalCell(it, thread, env);
    });
    return env;
  }

  /* --------------------------------------------------------------- actions */

  function nextId(thread, prefix) {
    var max = 0;
    var re = new RegExp('^' + prefix + '(\\d+)$');
    flatten(thread).forEach(function (it) {
      var m = re.exec(it.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + (max + 1);
  }

  function nextThreadId() {
    var max = 0;
    state.threads.forEach(function (t) {
      var m = /^t(\d+)$/.exec(t.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return 't' + (max + 1);
  }

  function pinFor(thread, parent) {
    if (!parent || !parent.cell) return null;
    var res = parent._res;
    return { threadId: thread.id, handle: parent.id, text: res && res.ok ? res.text : '' };
  }

  function addCell(expr, author) {
    var thread = activeThread();
    if (!thread || !expr.trim()) return;
    var msg = { id: nextId(thread, 'm'), author: author || 'you', at: nowLabel(), cell: expr.trim(), replies: [] };
    if (replyTo) {
      var parent = itemById(thread, replyTo);
      if (parent && thread.messages.indexOf(parent) >= 0) {
        msg.id = nextId(thread, 'r');
        msg.pin = pinFor(thread, parent);
        parent.replies = parent.replies || [];
        parent.replies.push(msg);
        finishAdd(thread);
        return;
      }
    }
    thread.messages.push(msg);
    finishAdd(thread);
  }

  function addMessage(text, author, extra) {
    var thread = activeThread();
    if (!thread) return;
    if (!text && !extra) return;
    var msg = { id: nextId(thread, 'm'), author: author || 'you', at: nowLabel(), replies: [] };
    if (text) msg.text = text.trim();
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) msg[k] = extra[k];
      }
    }
    if (replyTo) {
      var parent = itemById(thread, replyTo);
      if (parent && thread.messages.indexOf(parent) >= 0) {
        msg.id = nextId(thread, 'r');
        msg.pin = pinFor(thread, parent);
        parent.replies = parent.replies || [];
        parent.replies.push(msg);
        finishAdd(thread);
        return;
      }
    }
    thread.messages.push(msg);
    finishAdd(thread);
  }

  function finishAdd(thread) {
    save();
    render({ scrollEnd: true });
  }

  function findMessage(thread, id) {
    return itemById(thread, id);
  }

  function startEditCell(id) {
    var thread = activeThread();
    var item = findMessage(thread, id);
    if (!item) return;
    var host = document.querySelector('[data-cell="' + id + '"]');
    if (!host) return;
    host.innerHTML =
      '<div class="cell-edit">' +
      '<input type="text" spellcheck="false" value="' + esc(item.cell) + '">' +
      '<div class="row"><button type="button" class="primary" data-act="save-cell" data-id="' + esc(id) + '">Save</button>' +
      '<button type="button" data-act="cancel-cell">Cancel</button></div></div>';
    var input = host.querySelector('input');
    input.focus();
    input.select();
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        item.cell = input.value;
        save();
        render();
      } else if (e.key === 'Escape') {
        render();
      }
    });
  }

  function newDoc() {
    var thread = activeThread();
    if (!thread) return;
    thread.docs = thread.docs || [];
    var n = 1;
    thread.docs.forEach(function (d) {
      var m = /^n(\d+)$/.exec(d.id);
      if (m) n = Math.max(n, parseInt(m[1], 10) + 1);
    });
    var doc = { id: 'n' + n, title: 'Untitled document', body: '', at: nowLabel() };
    thread.docs.push(doc);
    editingDoc = doc.id;
    save();
    view = 'docs';
    render();
    var title = document.querySelector('.doc-title-input');
    if (title) { title.focus(); title.select(); }
  }

  function saveDoc(id) {
    var thread = activeThread();
    var doc = null;
    (thread.docs || []).forEach(function (d) { if (d.id === id) doc = d; });
    if (!doc) return;
    var host = document.querySelector('[data-doc="' + id + '"]');
    var titleInput = host.querySelector('.doc-title-input');
    var bodyInput = host.querySelector('.doc-body-input');
    doc.title = (titleInput.value || '').trim() || 'Untitled document';
    doc.body = bodyInput.value;
    doc.at = nowLabel();
    editingDoc = null;
    save();
    render();
  }

  function deleteDoc(id) {
    var thread = activeThread();
    var doc = null;
    (thread.docs || []).forEach(function (d) { if (d.id === id) doc = d; });
    if (!doc) return;
    if (!window.confirm('Delete "' + doc.title + '"? The document is removed from this thread.')) return;
    thread.docs = thread.docs.filter(function (d) { return d.id !== id; });
    if (editingDoc === id) editingDoc = null;
    save();
    render();
  }

  function useRef(id) {
    var inp = document.getElementById('cell-input');
    var ref = '@' + id;
    var v = inp.value;
    inp.value = v && !/[\s(]$/.test(v) ? v + ' ' + ref : v + ref;
    inp.focus();
    previewCell();
  }

  /* ------------------------------------------------- the message composer */
  // Three things the box does on its own, so a physicist does not have to leave
  // for a calculator, a plotting tool and a unit converter:
  //   = <expr>                  evaluate with units, live and then in the post
  //   /plot <expr> x <a>..<b>   draw the expression inline
  //   <expr> -> <unit>          show the answer in the unit that was asked for
  // Built-in constants (kB, hbar, e, me, c, NA, R, ...) resolve in both boxes.

  var PLOT_N = 161;

  // A message is a list of segments: prose, calculations and charts, in the
  // order they were written.
  //   a line starting with =   is a calculation
  //   /plot <expr> x <a>..<b>  is a chart, and may sit inside a sentence,
  //                            because the range is where the command ends
  //   anything else            is prose
  // Blank lines are ignored, since the text renderer collapses them anyway.

  // A pasted column of numbers is a data block: three or more lines that each
  // read as one value, or as two values separated by a comma or a tab. Every
  // value goes through the unit engine, so a column of pN/nm is a column of
  // pN/nm and a column that mixes units is refused.
  var DATA_MIN_ROWS = 3;

  function dataRow(line, env) {
    var raw = String(line).trim();
    if (!/^[+-]?[.\d]/.test(raw)) return null;
    var cells = raw.split(/[,\t]|\s{2,}/).map(function (c) { return c.trim(); })
      .filter(function (c) { return c.length; });
    if (!cells.length || cells.length > 2) return null;
    var out = [];
    for (var i = 0; i < cells.length; i++) {
      var res = Units.evaluate(cells[i], env);
      if (!res.ok || !res.quantity) return null;
      out.push({ v: res.quantity.v, d: res.quantity.d });
    }
    return out;
  }

  function dataRun(lines, start, thread) {
    var env = thread ? envAfterThread(thread) : {};
    var rows = [];
    var width = 0;
    var i = start;
    for (; i < lines.length; i++) {
      var row = dataRow(lines[i], env);
      if (!row) break;
      if (!rows.length) width = row.length;
      else if (row.length !== width) break;
      rows.push(row);
    }
    if (rows.length < DATA_MIN_ROWS) return null;
    return { segment: { type: 'data', rows: rows, cols: width }, next: i };
  }

  function parseMessage(raw, thread) {
    var text = String(raw == null ? '' : raw);
    var segments = [];
    var lines = text.split('\n');
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      var t = line.trim();
      if (!t) { i++; continue; }
      if (t.charAt(0) === '=') {
        segments.push({ type: 'eval', expr: t.slice(1).trim() });
        i++;
        continue;
      }
      var run = dataRun(lines, i, thread);
      if (run) {
        segments.push(run.segment);
        i = run.next;
        continue;
      }
      splitPlotLine(line, segments);
      i++;
    }
    return segments;
  }

  function pushText(segments, text) {
    if (!text || !text.trim()) return;
    var last = segments[segments.length - 1];
    if (last && last.type === 'text') last.text += text;
    else segments.push({ type: 'text', text: text });
  }

  // Pull every /plot command out of one line. Text before, between and after
  // the commands is kept, so the chart lands where the command was written.
  function splitPlotLine(line, segments) {
    var rest = line;
    var guard = 0;
    while (guard++ < 20) {
      var m = /(^|\s)\/plot\b/.exec(rest);
      if (!m) break;
      var start = m.index + (m[1] ? m[1].length : 0);
      var before = rest.slice(0, start);
      var from = rest.slice(start);
      var parsed = parsePlotAt(from);
      pushText(segments, before);
      if (parsed.error) {
        segments.push({ type: 'plot', expr: parsed.expr || '', from: parsed.from, to: parsed.to, error: parsed.error });
        return;
      }
      segments.push({ type: 'plot', expr: parsed.expr, from: parsed.from, to: parsed.to });
      rest = from.slice(parsed.length);
    }
    pushText(segments, rest);
  }

  // The command ends at the end of the range, so anything after it is prose.
  function parsePlotAt(text) {
    var body = text.replace(/^\/plot\b/, '');
    var num = '(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?)';
    var m = new RegExp('^\\s+([\\s\\S]*?[A-Za-z0-9_)\\u00b5\\u03bc\\u00c5\\u03a9\\u0127])\\s+x\\s+' + num + '\\s*\\.\\.\\s*' + num).exec(body);
    if (!m) {
      var tail = body.trim();
      return {
        error: tail
          ? 'a plot needs a range: /plot sin(x) x 0..6.28'
          : 'nothing to plot: /plot sin(x) x 0..6.28',
        expr: tail.slice(0, 60)
      };
    }
    var from = parseFloat(m[2]);
    var to = parseFloat(m[3]);
    var length = (text.length - body.length) + m[0].length;
    if (!isFinite(from) || !isFinite(to)) return { error: 'the plot range needs two numbers, like x 0..10', length: length };
    if (!(to > from)) {
      return { error: 'the plot range must run from low to high, not ' + m[2] + '..' + m[3], expr: m[1].trim(), from: from, to: to, length: length };
    }
    return { expr: m[1].trim(), from: from, to: to, length: length };
  }

  // A calculation is a whole line, so prose glued onto one is an error rather
  // than a silent partial read. When the failure looks like words in the
  // expression, the error says what to do instead.
  function evalSegment(seg, thread) {
    if (!seg.expr || !seg.expr.trim()) return { ok: false, error: 'nothing after "="' };
    var res = evalComposerExpr(seg.expr, thread);
    if (!res.ok && /^(unexpected |unknown name |the expression ends too early|missing )/.test(res.error || '')) {
      res.hint = 'a calculation is a whole line: put the words before or after it on their own line.';
    }
    return res;
  }

  function evalComposerExpr(expr, thread) {
    if (/^[A-Za-z_][A-Za-z0-9_]*\s*=(?!=)/.test(expr)) {
      return { ok: false, error: 'that is a definition, not a calculation: put it in the cell box above and press Enter, so the thread can use the name' };
    }
    var expanded;
    try { expanded = expandRefs(expr, thread); }
    catch (err) { return { ok: false, error: err && err.message ? err.message : String(err) }; }
    return Units.evaluate(expanded, envAfterThread(thread));
  }

  // Sample an expression over [from, to]. The samples are kept with the
  // message, so a posted chart stays the chart that was posted.
  function plotSamples(cmd, thread) {
    if (!cmd) return { ok: false, error: 'nothing to plot' };
    if (cmd.error) return { ok: false, error: cmd.error };
    if (!thread) return { ok: false, error: 'no thread' };
    var expanded;
    try { expanded = expandRefs(cmd.expr, thread); }
    catch (err) { return { ok: false, error: err && err.message ? err.message : String(err) }; }

    var env = envAfterThread(thread);
    var samples = [];
    var dims = null;
    var firstErr = null;
    for (var i = 0; i < PLOT_N; i++) {
      var x = cmd.from + (cmd.to - cmd.from) * (i / (PLOT_N - 1));
      env.x = Units.scalar(x);
      var res = Units.evaluate(expanded, env);
      if (res.ok && res.quantity && isFinite(res.quantity.v)) {
        if (!dims) dims = res.quantity.d;
        samples.push([x, res.quantity.v]);
      } else {
        if (!firstErr && !res.ok) firstErr = res.error;
        samples.push([x, null]);
      }
    }
    var ys = [];
    samples.forEach(function (pt) { if (pt[1] !== null) ys.push(pt[1]); });
    if (ys.length < 2) {
      return { ok: false, error: firstErr || 'nothing finite to draw between ' + cmd.from + ' and ' + cmd.to };
    }
    var maxAbs = 0;
    ys.forEach(function (y) { if (Math.abs(y) > maxAbs) maxAbs = Math.abs(y); });
    var scale = Units.scaleFor(dims, maxAbs);
    var yMin = Math.min.apply(null, ys);
    var yMax = Math.max.apply(null, ys);
    if (yMax - yMin < 1e-12 * (Math.abs(yMax) || 1)) {
      var pad = (Math.abs(yMax) || 1) * 0.1;
      yMin -= pad;
      yMax += pad;
    }
    return {
      ok: true,
      expr: cmd.expr,
      from: cmd.from,
      to: cmd.to,
      samples: samples,
      unit: scale.label,
      factor: scale.factor,
      yMin: yMin,
      yMax: yMax,
      finite: ys.length
    };
  }

  function tickText(v) {
    return v === 0 ? '0' : Units.fmtNumber(v);
  }

  function plotSvg(plot, height) {
    if (!plot || !plot.samples || !plot.samples.length) return '';
    var H = height || 170;
    var W = 320;
    var padL = 46;
    var padR = 12;
    var padT = 16;
    var padB = 24;
    var iw = W - padL - padR;
    var ih = H - padT - padB;
    var f = plot.factor || 1;
    var spanX = (plot.to - plot.from) || 1;
    var spanY = (plot.yMax - plot.yMin) || 1;
    var i, x, y, px, py;

    function sx(v) { return padL + ((v - plot.from) / spanX) * iw; }
    function sy(v) { return padT + ((plot.yMax - v) / spanY) * ih; }

    var out = '<svg class="plot-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H +
      '" role="img" aria-label="' + esc('plot of ' + plot.expr + ' for x from ' + plot.from + ' to ' + plot.to) + '">';

    for (i = 0; i <= 4; i++) {
      x = plot.from + spanX * (i / 4);
      px = sx(x);
      out += '<line class="plot-grid" x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (padT + ih) + '"/>';
      out += '<text class="plot-tick" x="' + px.toFixed(1) + '" y="' + (padT + ih + 13) + '" text-anchor="middle">' + esc(tickText(x)) + '</text>';
    }
    for (i = 0; i <= 3; i++) {
      y = plot.yMin + spanY * (i / 3);
      py = sy(y);
      out += '<line class="plot-grid" x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (padL + iw) + '" y2="' + py.toFixed(1) + '"/>';
      out += '<text class="plot-tick" x="' + (padL - 6) + '" y="' + (py + 3).toFixed(1) + '" text-anchor="end">' + esc(tickText(y / f)) + '</text>';
    }
    if (plot.yMin < 0 && plot.yMax > 0) {
      py = sy(0);
      out += '<line class="plot-axis" x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (padL + iw) + '" y2="' + py.toFixed(1) + '"/>';
    }
    if (plot.from < 0 && plot.to > 0) {
      px = sx(0);
      out += '<line class="plot-axis" x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (padT + ih) + '"/>';
    }
    out += '<rect class="plot-frame" x="' + padL + '" y="' + padT + '" width="' + iw + '" height="' + ih + '" fill="none"/>';

    var d = '';
    var pen = false;
    plot.samples.forEach(function (pt) {
      if (pt[1] === null || !isFinite(pt[1])) { pen = false; return; }
      d += (pen ? 'L' : 'M') + sx(pt[0]).toFixed(1) + ' ' + sy(pt[1]).toFixed(1) + ' ';
      pen = true;
    });
    out += '<path class="plot-curve" d="' + d.trim() + '"/>';
    if (plot.unit) out += '<text class="plot-unit" x="' + padL + '" y="' + (padT - 5) + '">' + esc(plot.unit) + '</text>';
    out += '</svg>';
    return out;
  }

  function plotBlock(plot, thread, height) {
    if (!plot) return '';
    // A seeded plot carries no samples until it is first drawn.
    if (!plot.samples && plot.expr && !plot.error) {
      var fresh = plotSamples({ expr: plot.expr, from: plot.from, to: plot.to }, thread);
      if (fresh.ok) {
        plot.samples = fresh.samples;
        plot.unit = fresh.unit;
        plot.factor = fresh.factor;
        plot.yMin = fresh.yMin;
        plot.yMax = fresh.yMax;
      } else {
        plot.error = fresh.error;
      }
    }
    var cap = '<div class="plot-cap"><code>/plot ' + esc(plot.expr || '') + '</code>' +
      '<span class="plot-range">x = ' + esc(String(plot.from)) + '..' + esc(String(plot.to)) + '</span></div>';
    if (plot.error) {
      return '<div class="plot plot-err">' + cap + '<div class="plot-msg">' + esc(plot.error) + '</div></div>';
    }
    return '<div class="plot">' + cap + plotSvg(plot, height) + '</div>';
  }

  /* ------------------------------------------------------------ data blocks */

  function fmtQuant(q) { return Units.formatQuantity(q).text; }

  // The summary a column earns: where it sits, how wide it is, and, for two
  // columns, the straight line through them.
  // A seeded data block carries its text, not its parsed rows, so the numbers in
  // the demo are the numbers the parser reads.
  function ensureData(seg) {
    if (seg.rows && seg.rows.length) return seg;
    var rows = [];
    var cols = 0;
    String(seg.text || '').split('\n').forEach(function (line) {
      var r = dataRow(line, {});
      if (!r) return;
      if (!cols) cols = r.length;
      if (r.length === cols) rows.push(r);
    });
    seg.rows = rows;
    seg.cols = cols || 1;
    return seg;
  }

  // The unit and multiplier the formatter already uses for a value of this size,
  // so a slope is reported in the units the column is written in.
  function columnUnit(q) {
    var f = Units.formatQuantity(q);
    var m = /^(-?[\d.]+(?:e[-+]?\d+)?)\s+(.*)$/.exec(f.text);
    if (!m) return { factor: 1, label: '' };
    var num = parseFloat(m[1]);
    return { factor: num !== 0 ? Math.abs(q.v) / Math.abs(num) : 1, label: m[2] || '' };
  }

  function dataStats(seg) {
    ensureData(seg);
    var cols = [];
    for (var c = 0; c < seg.cols; c++) {
      cols.push(seg.rows.map(function (r) { return r[c]; }));
    }
    var out = { lines: [], fit: null, err: null };
    try {
      cols.forEach(function (col, i) {
        var st = Mathx.summarize(col);
        var label = seg.cols > 1 ? (i === 0 ? 'x · ' : 'y · ') : '';
        out.lines.push(label + st.n + ' values · mean ' + fmtQuant(st.mean) + ' · sd ' + fmtQuant(st.sd) +
          ' · sem ' + fmtQuant(st.sem));
        out.lines.push(label + 'median ' + fmtQuant(st.median) + ' · range ' + fmtQuant(st.min) +
          ' to ' + fmtQuant(st.max));
      });
      if (seg.cols > 1) {
        var fit = Mathx.fit(cols[0], cols[1]);
        out.fit = fit;
        // A slope is read against the two columns it came from, so its unit is
        // said as "the y unit per the x unit" rather than whatever the SI
        // formatter would pick for the combination.
        // The unit is chosen from the largest value in the column, the way the
        // column itself reads.
        var biggest = function (col) {
          return col.reduce(function (a, b) { return Math.abs(b.v) > Math.abs(a.v) ? b : a; });
        };
        var xScale = columnUnit(biggest(cols[0]));
        var yScale = columnUnit(biggest(cols[1]));
        var fx = xScale.factor || 1;
        var fy = yScale.factor || 1;
        var yLab = yScale.label || '';
        var xLab = xScale.label || '';
        var slopeShown = Units.fmtNumber(fit.slope.v * fx / fy) + (yLab ? ' ' + yLab : '') + (xLab ? ' per ' + xLab : '');
        var interShown = Units.fmtNumber(fit.intercept.v / fy) + (yLab ? ' ' + yLab : '');
        out.lines.push('line y = a + b·x · b = ' + slopeShown + ' · a = ' + interShown +
          ' · r² = ' + Units.fmtNumber(fit.r2));
      }
    } catch (err) {
      out.err = err && err.message ? err.message : String(err);
    }
    return out;
  }

  // Points, and the fit through them when there is one.
  function dataSvg(seg, fit, height) {
    if (!seg) return '';
    ensureData(seg);
    if (!seg.rows || !seg.rows.length) return '';
    var H = height || 150;
    var W = 320;
    var padL = 46;
    var padR = 12;
    var padT = 14;
    var padB = 22;
    var iw = W - padL - padR;
    var ih = H - padT - padB;
    var xs = [];
    var ys = [];
    seg.rows.forEach(function (r, i) {
      xs.push(seg.cols > 1 ? r[0].v : i + 1);
      ys.push(r[seg.cols - 1].v);
    });
    var xMin = Math.min.apply(null, xs);
    var xMax = Math.max.apply(null, xs);
    var yMin = Math.min.apply(null, ys);
    var yMax = Math.max.apply(null, ys);
    if (!(xMax > xMin)) { xMin -= 1; xMax += 1; }
    var yPad = (yMax - yMin) * 0.15;
    if (!(yPad > 0)) yPad = Math.abs(yMax) * 0.1 || 1;
    yMin -= yPad;
    yMax += yPad;
    var yScale = Units.scaleFor(seg.rows[0][seg.cols - 1].d, Math.max(Math.abs(yMin), Math.abs(yMax)));
    var f = yScale.factor || 1;
    function sx(v) { return padL + ((v - xMin) / (xMax - xMin)) * iw; }
    function sy(v) { return padT + ((yMax - v) / (yMax - yMin)) * ih; }

    var out = '<svg class="data-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H +
      '" role="img" aria-label="' + esc('plot of ' + seg.rows.length + ' values') + '">';
    var i, v, py;
    for (i = 0; i <= 3; i++) {
      v = yMin + (yMax - yMin) * (i / 3);
      py = sy(v);
      out += '<line class="plot-grid" x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (padL + iw) + '" y2="' + py.toFixed(1) + '"/>';
      out += '<text class="plot-tick" x="' + (padL - 6) + '" y="' + (py + 3).toFixed(1) + '" text-anchor="end">' + esc(Units.fmtNumber(v / f)) + '</text>';
    }
    // x ticks in the units the column is written in, not in SI
    var xUnit = { factor: 1, label: '' };
    if (seg.cols > 1) {
      var xq = seg.rows.reduce(function (a, b) { return Math.abs(b[0].v) > Math.abs(a[0].v) ? b : a; })[0];
      xUnit = columnUnit(xq);
    }
    var xf = xUnit.factor || 1;
    for (i = 0; i <= 2; i++) {
      var xv = xMin + (xMax - xMin) * (i / 2);
      var px = sx(xv);
      out += '<text class="plot-tick" x="' + px.toFixed(1) + '" y="' + (padT + ih + 13) + '" text-anchor="middle">' + esc(Units.fmtNumber(xv / xf)) + '</text>';
    }
    if (xUnit.label) {
      out += '<text class="plot-unit" x="' + (padL + iw) + '" y="' + (padT - 4) + '" text-anchor="end">' + esc('x: ' + xUnit.label) + '</text>';
    }
    out += '<rect class="plot-frame" x="' + padL + '" y="' + padT + '" width="' + iw + '" height="' + ih + '" fill="none"/>';
    if (fit) {
      var y1 = fit.intercept.v + fit.slope.v * xMin;
      var y2 = fit.intercept.v + fit.slope.v * xMax;
      out += '<line class="data-fit" x1="' + sx(xMin).toFixed(1) + '" y1="' + sy(y1).toFixed(1) +
        '" x2="' + sx(xMax).toFixed(1) + '" y2="' + sy(y2).toFixed(1) + '"/>';
    }
    seg.rows.forEach(function (r, k) {
      var x = seg.cols > 1 ? r[0].v : k + 1;
      var y = r[seg.cols - 1].v;
      out += '<circle class="data-dot" cx="' + sx(x).toFixed(1) + '" cy="' + sy(y).toFixed(1) + '" r="2.6"/>';
    });
    if (yScale.label) out += '<text class="plot-unit" x="' + padL + '" y="' + (padT - 4) + '">' + esc(yScale.label) + '</text>';
    out += '</svg>';
    return out;
  }

  function dataHtml(seg, height) {
    ensureData(seg);
    var stats = dataStats(seg);
    var cap = '<div class="data-cap">data · ' + seg.rows.length + ' rows' + (seg.cols > 1 ? ' · two columns' : '') + '</div>';
    if (stats.err) {
      return '<div class="data data-err">' + cap + '<div class="data-msg">' + esc(stats.err) + '</div></div>';
    }
    var body = stats.lines.map(function (l) { return '<div class="data-line">' + esc(l) + '</div>'; }).join('');
    return '<div class="data">' + cap + dataSvg(seg, stats.fit, height) + body + '</div>';
  }

  // A posted calculation keeps the value it was posted with. If it points at a
  // cell that has since changed, it says so instead of quietly moving.
  // A seeded calculation carries only its expression; it is worked out the first
  // time it is drawn, so the demo cannot show a hand-typed number.
  function ensureEval(ev, thread) {
    if (!ev || !ev.expr) return ev;
    if (ev.text !== undefined || ev.error !== undefined) return ev;
    var res = evalSegment(ev, thread);
    ev.ok = res.ok;
    if (res.ok) {
      ev.text = res.text;
      if (res.latex) ev.latex = res.latex;
      if (res.extras && res.extras.length) ev.extras = res.extras;
    } else {
      ev.error = res.error + (res.hint ? ' ' + res.hint : '');
    }
    return ev;
  }

  function evalBlock(ev, thread) {
    ensureEval(ev, thread);
    var out = '<div class="msg-eval' + (ev.ok ? '' : ' err') + '">';
    out += '<div class="cell-expr"><span class="cell-eq">=</span><code>' + exprHtml(ev.expr) + '</code></div>';
    if (ev.ok && ev.latex) {
      out += '<div class="cell-out cell-drawn"><span class="arrow">&#8594;</span>' +
        '<div class="math-inline">' + mathHtml(ev.latex, false) + '</div></div>';
    } else {
      out += '<div class="cell-out"><span class="arrow">&#8594;</span><span class="val">' +
        esc(ev.ok ? ev.text : ev.error) + '</span>';
      REF_RE.lastIndex = 0;
      if (ev.ok && thread && REF_RE.test(ev.expr)) {
        REF_RE.lastIndex = 0;
        var now = evalComposerExpr(ev.expr, thread);
        if (now.ok && now.text !== ev.text) out += ' <span class="pin-drift">now ' + esc(now.text) + '</span>';
      }
      REF_RE.lastIndex = 0;
      out += '</div>';
    }
    if (ev.ok) out += extraLines(ev.extras);
    out += '</div>';
    return out;
  }

  function previewComposer() {
    var ta = document.getElementById('msg-input');
    var out = document.getElementById('msg-preview');
    if (!ta || !out) return;
    var thread = activeThread();
    if (ta.value.trim() === '/help') {
      out.className = 'msg-preview';
      out.innerHTML = '<span class="hint">/help opens the reference panel. It is not posted.</span>';
      return;
    }
    var segments = parseMessage(ta.value, thread);
    if (!segments.length) {
      out.className = 'msg-preview';
      out.innerHTML = '<span class="hint">Start a line with <b>=</b> to work something out, or write <b>/plot sin(x) x 0..6.28</b> anywhere in a sentence to chart it. ' +
        'Constants (kB, hbar, e, me, c, NA, R) and <b>5 eV -&gt; J</b> work here and in the cell box. ' +
        'Paste a column of numbers for its mean and spread. The <b>&#8721;</b> button has symbols, units and functions, and <b>Help</b> lists everything.</span>';
      return;
    }
    var html = '';
    var failed = false;
    segments.forEach(function (seg) {
      if (seg.type === 'text') return;
      if (seg.type === 'eval') {
        var res = thread ? evalSegment(seg, thread) : { ok: false, error: 'no thread' };
        if (res.ok) {
          if (res.latex) {
            html += '<div class="pv-line"><div class="math-inline">' + mathHtml(res.latex, false) + '</div></div>';
          } else {
            html += '<div class="pv-line"><span class="val">&#8594; ' + esc(res.text) + '</span>' +
              (res.base ? ' <span class="base">&#183; SI base: ' + esc(res.base) + '</span>' : '') + '</div>';
          }
          (res.extras || []).forEach(function (e) {
            html += '<div class="pv-line pv-extra">' + esc(e) + '</div>';
          });
        } else {
          failed = true;
          html += '<div class="pv-line err"><span class="val">&#8594; ' + esc(res.error) + '</span>' +
            (res.hint ? '<div class="pv-hint">' + esc(res.hint) + '</div>' : '') + '</div>';
        }
        return;
      }
      if (seg.type === 'data') {
        html += dataHtml(seg, window.innerWidth < 860 ? 96 : 128);
        return;
      }
      var plot = thread ? plotSamples(seg, thread) : { ok: false, error: 'no thread' };
      if (!plot.ok) {
        failed = true;
        html += '<div class="pv-line err"><span class="val">&#8594; ' + esc(plot.error) + '</span></div>';
        return;
      }
      html += plotBlock(plot, thread, window.innerWidth < 860 ? 96 : 128);
    });
    if (!html) {
      out.className = 'msg-preview';
      out.innerHTML = '';
      return;
    }
    out.className = 'msg-preview' + (failed ? ' error' : '');
    out.innerHTML = html;
  }

  function postComposer() {
    var ta = document.getElementById('msg-input');
    var thread = activeThread();
    if (!ta || !thread) return false;
    if (ta.value.trim() === '/help') {
      ta.value = '';
      previewComposer();
      openHelp();
      return true;
    }
    var segments = parseMessage(ta.value, thread);
    if (!segments.length) return false;
    if (segments.length === 1 && segments[0].type === 'text') {
      addMessage(segments[0].text);
    } else {
      var parts = segments.map(function (seg) {
        if (seg.type === 'text') return { type: 'text', text: seg.text };
        if (seg.type === 'eval') {
          var res = evalSegment(seg, thread);
          if (!res.ok) return { type: 'eval', expr: seg.expr, ok: false, error: res.error + (res.hint ? ' ' + res.hint : '') };
          var ev = { type: 'eval', expr: seg.expr, ok: true, text: res.text };
          if (res.latex) ev.latex = res.latex;
          if (res.extras && res.extras.length) ev.extras = res.extras;
          return ev;
        }
        if (seg.type === 'data') return { type: 'data', rows: seg.rows, cols: seg.cols };
        var plot = plotSamples(seg, thread);
        return plot.ok
          ? { type: 'plot', expr: plot.expr, from: plot.from, to: plot.to, unit: plot.unit, factor: plot.factor, yMin: plot.yMin, yMax: plot.yMax, samples: plot.samples }
          : { type: 'plot', expr: seg.expr || '', from: seg.from, to: seg.to, error: plot.error };
      });
      if (parts.length === 1 && parts[0].type === 'eval') {
        // One command on its own keeps the simple shape the seeded threads use.
        addMessage(null, null, { eval: parts[0] });
      } else if (parts.length === 1 && parts[0].type === 'plot') {
        addMessage(null, null, { plot: parts[0] });
      } else {
        addMessage(null, null, { parts: parts });
      }
    }
    ta.value = '';
    replyTo = null;
    renderReplyBanner();
    previewComposer();
    return true;
  }

  /* ------------------------------------------------------- the symbol palette */
  // One table for the palette, so the keys on the phone and the list in the help
  // panel cannot drift apart.
  var PALETTE = [
    {
      group: 'greek', label: 'Greek',
      note: 'Greek letters are ordinary names in both boxes: alpha = 0.1 1/K, or α = 0.1 1/K.',
      keys: [
        ['α', 'alpha'], ['β', 'beta'], ['γ', 'gamma'], ['δ', 'delta'], ['Δ', 'Delta'],
        ['ε', 'epsilon'], ['ζ', 'zeta'], ['η', 'eta'], ['θ', 'theta'], ['κ', 'kappa'],
        ['λ', 'lambda'], ['μ', 'mu'], ['ν', 'nu'], ['ξ', 'xi'], ['π', 'pi'],
        ['ρ', 'rho'], ['σ', 'sigma'], ['Σ', 'Sigma'], ['τ', 'tau'], ['φ', 'phi'],
        ['χ', 'chi'], ['ψ', 'psi'], ['ω', 'omega'], ['Ω', 'Omega']
      ]
    },
    {
      group: 'ops', label: 'Operators',
      note: 'For writing: ∇ and ∂ read as themselves in a message. The box cannot calculate with them, and says so.',
      keys: [
        ['∇', 'nabla'], ['∂', 'partial'], ['∫', 'integral'], ['∮', 'contour integral'],
        ['∑', 'sum'], ['∏', 'product'], ['√', 'square root'], ['∞', 'infinity'],
        ['≈', 'approximately'], ['≤', 'less or equal'], ['≥', 'greater or equal'],
        ['≠', 'not equal'], ['±', 'plus or minus'], ['×', 'times'], ['·', 'dot'],
        ['->', 'conversion, as in 5 eV -> J'], ['^', 'power'], ['_', 'subscript in a name']
      ]
    },
    {
      group: 'units', label: 'Units',
      note: 'Prefixes work on any unit: pN, fA, THz, µM, kPa. Units are checked, not converted silently.',
      keys: [
        ['nm', 'nanometre'], ['µm', 'micrometre'], ['Å', 'angstrom'], ['pm', 'picometre'],
        ['pN', 'piconewton'], ['nN', 'nanonewton'], ['fN', 'femtonewton'],
        ['kJ/mol', 'kilojoule per mole'], ['kcal/mol', 'kilocalorie per mole'], ['kT', 'use kB*T'],
        ['eV', 'electronvolt'], ['meV', 'millielectronvolt'], ['J', 'joule'],
        ['K', 'kelvin'], ['ms', 'millisecond'], ['µs', 'microsecond'], ['ns', 'nanosecond'],
        ['ps', 'picosecond'], ['fs', 'femtosecond'], ['Hz', 'hertz'], ['kHz', 'kilohertz'],
        ['MHz', 'megahertz'], ['THz', 'terahertz'], ['µM', 'micromolar'], ['mM', 'millimolar'],
        ['nM', 'nanomolar'], ['M', 'molar'], ['Pa', 'pascal'], ['kPa', 'kilopascal'],
        ['MPa', 'megapascal'], ['atm', 'atmosphere'], ['bar', 'bar'], ['Torr', 'torr'],
        ['T', 'tesla'], ['mT', 'millitesla'], ['V', 'volt'], ['mV', 'millivolt'],
        ['nA', 'nanoampere'], ['pA', 'picoampere'], ['Ω', 'ohm'], ['nF', 'nanofarad'],
        ['pF', 'picofarad'], ['Da', 'dalton'], ['kDa', 'kilodalton'], ['rad', 'radian']
      ]
    },
    {
      group: 'funcs', label: 'Functions',
      note: 'The caret lands inside the bracket, so you can type the argument straight away.',
      keys: [
        ['sin(', 'sine'], ['cos(', 'cosine'], ['tan(', 'tangent'], ['exp(', 'exponential'],
        ['ln(', 'natural log'], ['log10(', 'log base ten'], ['sqrt(', 'square root'],
        ['abs(', 'absolute value'], ['diff(', 'derivative'], ['int(', 'integral'],
        ['det(', 'determinant'], ['eig(', 'eigenvalues']
      ]
    }
  ];

  var lastBox = null;
  var paletteGroup = 'greek';

  function renderPalette(group) {
    var keys = document.getElementById('palette-keys');
    var note = document.getElementById('palette-note');
    if (!keys) return;
    paletteGroup = group || paletteGroup;
    var g = PALETTE[0];
    PALETTE.forEach(function (p) { if (p.group === paletteGroup) g = p; });
    keys.innerHTML = g.keys.map(function (k) {
      return '<button type="button" data-insert="' + esc(k[0]) + '" title="' + esc(k[1]) +
        '" aria-label="' + esc(k[1]) + '">' + esc(k[0]) + '</button>';
    }).join('');
    if (note) note.textContent = g.note || '';
    Array.prototype.forEach.call(document.querySelectorAll('.ptab'), function (b) {
      var on = b.dataset.group === paletteGroup;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
  }

  function togglePalette(open) {
    var box = document.getElementById('palette');
    if (!box) return;
    var next = open === undefined ? box.hidden : !!open;
    box.hidden = !next;
    Array.prototype.forEach.call(document.querySelectorAll('.palette-btn'), function (b) {
      b.setAttribute('aria-expanded', String(next));
    });
    if (next) renderPalette(paletteGroup);
  }

  // Insert at the caret of whichever box was last used, so a symbol lands where
  // the person is typing rather than at the end.
  function insertAtCursor(text) {
    var el = lastBox;
    if (!el || !el.isConnected) {
      var active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) el = active;
    }
    if (!el || !el.isConnected) el = document.getElementById('msg-input');
    if (!el) return;
    el.focus();
    var start = el.selectionStart == null ? el.value.length : el.selectionStart;
    var end = el.selectionEnd == null ? el.value.length : el.selectionEnd;
    var caret = start + text.length;
    if (/\($/.test(text)) caret = start + text.length - 1;
    el.value = el.value.slice(0, start) + text + el.value.slice(end);
    try { el.setSelectionRange(caret, caret); } catch (e) { /* not every input */ }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* -------------------------------------------------------------- the help */
  // The panel is generated from this table, and docs/chatbox.md says the same
  // things in longer form. If a command is not here, it does not exist.
  var HELP = [
    {
      title: 'The message box',
      rows: [
        ['= <expression>', 'Works it out with units before you post, and the post keeps the number it was posted with. A calculation is a whole line.'],
        ['= 5 eV -> J', 'Puts the answer in the unit you asked for. Refused when the dimensions do not match.'],
        ['/plot <expr> x <a>..<b>', 'Draws the expression inline, inside a sentence. The command ends where the range ends, so the words around it stay words.'],
        ['@m9   @t1.m9', 'That exact cell here, or that cell in thread t1.'],
        ['/help', 'Opens this panel.']
      ]
    },
    {
      title: 'Calculus',
      rows: [
        ['diff(<expr>, x)', 'The derivative with respect to x, exactly, as a formula you can read and retype.'],
        ['diff(<expr>, x, <value>)', 'The slope at one point, with units.'],
        ['int(<expr>, x, <a>, <b>)', 'A definite integral. Units carry through: a force over a distance comes out in joules.'],
        ['int(<expr>, x)', 'An antiderivative when this box knows one; otherwise it says so and asks for limits.'],
        ['diff(0.5*k*x^2, x)', 'With k defined above: gives k*x.'],
        ['diff(sin(x)*exp(-x), x, 1)', 'Gives the slope at x = 1.'],
        ['int(sin(x), x, 0, pi)', 'Gives 2.'],
        ['int(1/x, x)', 'Gives ln(x) + C.']
      ]
    },
    {
      title: 'Matrices and vectors',
      rows: [
        ['[[1,2],[3,4]]', 'A matrix, drawn as one, with its determinant and eigenvalues underneath.'],
        ['[3,4]', 'A vector, drawn as a column, with its length.'],
        ['det([[6,1,1],[4,-2,5],[2,8,7]])', 'The determinant.'],
        ['eig([[2,1],[1,2]])', 'The eigenvalues: 1 and 3.'],
        ['eig([[0,-1],[1,0]])', 'A complex pair is reported as 0 ± 1i, not hidden.'],
        ['up to 6 by 6', 'Symmetric matrices of any size to 6 by 6; a non-symmetric one to 3 by 3. Every entry may carry units, as long as they agree.']
      ]
    },
    {
      title: 'A pasted column of numbers',
      rows: [
        ['three or more lines of numbers', 'Becomes a data block: n, mean, sample sd, sem, median and range, with the points drawn.'],
        ['two columns, comma or tab', 'Also a least-squares line: slope, intercept and r squared, with units.'],
        ['0.041, 1.2', 'Columns are separated by a comma or a tab. Each value may carry a unit.'],
        ['one column', 'The values are plotted against their row number.']
      ]
    },
    {
      title: 'Constants, units and names',
      rows: [
        ['kB  hbar  h_planck  e  me  mp  mn  c', 'Built in, as SI quantities, so they carry units through the arithmetic.'],
        ['NA  R  G  eps0  mu0  sigma_SB  alpha  a0  muB  Ry  F_faraday', 'Also built in.'],
        ['pi, π, euler', 'The numbers. e on its own is the elementary charge.'],
        ['m, s, kg, A, K, mol, cd', 'SI base units, with prefixes: nm, µs, pN, THz, kPa, µM.'],
        ['Greek names', 'alpha, α and the rest are ordinary names: define them with = in a cell and use them below.']
      ]
    },
    {
      title: 'The cell box and references',
      rows: [
        ['name = <expression>', 'A cell that names a result. Every cell below it, and any thread, can use the name.'],
        ['@m9', 'The exact cell, even if the name it defines is redefined further down the thread.'],
        ['@t1.F_ceiling', 'Thread t1 current definition of that name.'],
        ['Reply', 'A reply to a cell pins the value it was about, and shows both values if the cell later changes.'],
        ['Documents tab', 'A thread can hold notes that quote cells, and the quotes stay live.']
      ]
    },
    {
      title: 'When something is wrong',
      rows: [
        ['cannot add J and a plain number', 'The dimensions disagree. This box refuses rather than handing back a number.'],
        ['unknown name "x"', 'No cell above defines it, it is not a constant, and it is not a unit.'],
        ['a calculation is a whole line', 'Prose glued onto a = line. Put the words on their own line.'],
        ['nothing in "x^2" depends on t', 'The variable you named is not the one in the expression.'],
        ['no closed form for the integral', 'Give the limits instead: int(expr, x, a, b).']
      ]
    }
  ];

  function renderHelp() {
    var body = document.getElementById('help-body');
    if (!body) return;
    var html = '';
    HELP.forEach(function (sec) {
      html += '<h3>' + esc(sec.title) + '</h3><table class="help-table">';
      sec.rows.forEach(function (r) {
        html += '<tr><td class="k">' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>';
      });
      html += '</table>';
    });
    body.innerHTML = html;
  }

  function openHelp() {
    var overlay = document.getElementById('help-overlay');
    if (!overlay) return;
    renderHelp();
    overlay.hidden = false;
    var close = document.getElementById('help-close');
    if (close) close.focus();
  }

  function closeHelp() {
    var overlay = document.getElementById('help-overlay');
    if (overlay) overlay.hidden = true;
  }

  /* ----------------------------------------------------------------- wiring */

  document.addEventListener('click', function (e) {
    var target = e.target.closest('[data-thread],[data-act],#new-thread,#reset,#reply-cancel,#msg-send,#cell-add,#tab-thread,#tab-docs,#new-doc,#help-open,#help-close,#palette-close,.ptab,[data-insert]');
    if (!target) return;

    if (target.id === 'help-open') { openHelp(); return; }
    if (target.id === 'help-close') { closeHelp(); return; }
    if (target.id === 'palette-close') { togglePalette(false); return; }
    if (target.classList.contains('ptab')) { renderPalette(target.dataset.group); return; }
    if (target.dataset.insert) { insertAtCursor(target.dataset.insert); return; }
    if (target.id === 'new-thread') {
      var t = { id: nextThreadId(), title: 'New thread', messages: [], docs: [] };
      state.threads.push(t);
      activeId = t.id;
      replyTo = null;
      editingDoc = null;
      view = 'thread';
      save();
      render();
      document.getElementById('thread-title').focus();
      return;
    }
    if (target.id === 'reset') {
      if (!window.confirm('Reset to the demo threads? Anything you added here will be removed.')) return;
      state = seed();
      activeId = state.threads[0].id;
      replyTo = null;
      editingDoc = null;
      view = 'thread';
      save();
      render();
      return;
    }
    if (target.id === 'reply-cancel') {
      replyTo = null;
      renderReplyBanner();
      return;
    }
    if (target.id === 'tab-thread') { setView('thread'); return; }
    if (target.id === 'tab-docs') { setView('docs'); return; }
    if (target.id === 'new-doc') { newDoc(); return; }
    if (target.id === 'msg-send') {
      postComposer();
      return;
    }
    if (target.id === 'cell-add') {
      var expr = document.getElementById('cell-input').value;
      if (!expr.trim()) return;
      addCell(expr);
      document.getElementById('cell-input').value = '';
      previewCell();
      replyTo = null;
      renderReplyBanner();
      return;
    }
    if (target.dataset.thread) {
      activeId = target.dataset.thread;
      replyTo = null;
      editingDoc = null;
      render();
      return;
    }
    var act = target.dataset.act;
    if (act === 'palette') {
      togglePalette();
      return;
    }
    if (act === 'reply') {
      replyTo = target.dataset.id;
      renderReplyBanner();
      document.getElementById('msg-input').focus();
    } else if (act === 'edit-cell') {
      startEditCell(target.dataset.id);
    } else if (act === 'use-ref') {
      useRef(target.dataset.id);
    } else if (act === 'save-cell') {
      var item = findMessage(activeThread(), target.dataset.id);
      var input = target.parentNode.parentNode.querySelector('input');
      if (item && input) { item.cell = input.value; save(); render(); }
    } else if (act === 'cancel-cell') {
      render();
    } else if (act === 'edit-doc') {
      editingDoc = target.dataset.id;
      view = 'docs';
      render();
      var ti = document.querySelector('.doc-title-input');
      if (ti) ti.focus();
    } else if (act === 'save-doc') {
      saveDoc(target.dataset.id);
    } else if (act === 'cancel-doc') {
      editingDoc = null;
      render();
    } else if (act === 'delete-doc') {
      deleteDoc(target.dataset.id);
    }
  });

  document.getElementById('cell-input').addEventListener('input', previewCell);
  document.getElementById('cell-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      var expr = this.value;
      if (!expr.trim()) return;
      addCell(expr);
      this.value = '';
      previewCell();
      replyTo = null;
      renderReplyBanner();
    }
  });

  document.getElementById('msg-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      postComposer();
    }
  });
  document.getElementById('msg-input').addEventListener('input', previewComposer);

  document.getElementById('thread-title').addEventListener('blur', function () {
    var thread = activeThread();
    if (!thread) return;
    var next = this.textContent.trim() || 'Untitled thread';
    if (next !== thread.title) {
      thread.title = next;
      save();
      renderSidebar();
    }
    this.textContent = next;
  });

  // The palette must not take the caret out of the box it is inserting into.
  var paletteHost = document.getElementById('palette');
  if (paletteHost) {
    paletteHost.addEventListener('mousedown', function (e) {
      if (e.target.closest('button')) e.preventDefault();
    });
  }

  document.addEventListener('focusin', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'cell-input' || t.id === 'msg-input' || (t.classList && t.classList.contains('doc-body-input'))) {
      lastBox = t;
    }
  });

  var helpOverlay = document.getElementById('help-overlay');
  if (helpOverlay) {
    helpOverlay.addEventListener('click', function (e) {
      if (e.target === helpOverlay) closeHelp();
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var ov = document.getElementById('help-overlay');
    if (ov && !ov.hidden) { closeHelp(); return; }
    var pb = document.getElementById('palette');
    if (pb && !pb.hidden) togglePalette(false);
  });

  renderPalette('greek');
  render();
  window.Labpad = {
    state: state,
    getState: function () { return state; },
    render: render,
    seed: seed,
    setState: function (s) { state = s; activeId = s.threads[0].id; view = 'thread'; editingDoc = null; render(); },
    help: { open: openHelp, close: closeHelp, data: HELP },
    debug: { lastBox: function () { return lastBox ? (lastBox.id || lastBox.className) : 'none'; } },
    palette: { data: PALETTE, render: renderPalette, insert: insertAtCursor, toggle: togglePalette },
    data: { stats: dataStats, parse: dataRow },
    composer: {
      parse: parseMessage,
      evaluate: function (expr) { return evalComposerExpr(expr, activeThread()); },
      plot: function (expr) {
        var seg = parseMessage('/plot ' + expr)[0];
        return plotSamples(seg, activeThread());
      }
    },
    valueOf: function (threadId, handle) {
      var t = threadById(threadId);
      if (!t) return 'no thread';
      try {
        var res = computeCell(t, handle);
        return res && res.ok ? res.text : (res ? res.error : 'none');
      } catch (err) { return err.message; }
    }
  };
})();
