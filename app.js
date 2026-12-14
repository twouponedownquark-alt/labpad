/* app.js - Labpad: threaded messages, LaTeX, unit-aware cells, cell references,
 * per-thread documents, results shared between threads, sliders, and a message
 * box that evaluates, plots and converts on its own. A thread can also travel
 * as a link: the whole thread is packed into the URL, so two people can pass a
 * conversation back and forth without a server. A thread can be made live
 * instead: it is stored as one row in a Postgres table (Supabase) and both
 * sides follow that row over a realtime socket, so a message or a cell shows up
 * for the other person as it is posted.
 * Static single page: state lives in memory, in localStorage and, for a live
 * thread, in one row on the server.
 */
(function () {
  'use strict';

  var STORE = 'labpad.v7';
  var STORE_OLD = ['labpad.v6', 'labpad.v5', 'labpad.v4', 'labpad.v3'];

  // The version this page reports. CHANGELOG.md carries one line per release and
  // each release is tagged in git; the three move together.
  var VERSION = '7.0';

  // One entry per release, newest first. CHANGELOG.md says the same thing in the
  // repository, and each release carries a git tag of the same number.
  var CHANGELOG = [
    {
      v: '7.0',
      lines: [
        'Make live puts the thread on a server: one row, one short id, a link like #t=abc. Anyone who opens the live link sees a message or a cell as it is posted, without reloading.',
        'A write is debounced, so dragging a slider reaches the server once; a write that lands on top of someone else is merged against their version instead of overwriting it, so no message is lost.',
        'If the server cannot be reached the thread says it is offline, keeps every change in this browser, and sends them when the connection is back.',
        'The v6 link still works: a thread still travels as a URL with no server at all.'
      ]
    },
    {
      v: '6.0',
      lines: [
        'Share packs the whole thread into one link: messages, cells, documents and slider positions. No server, no account, nothing uploaded.',
        'Opening a shared link gives you your own copy, marked as shared, that you can reply in and share back.',
        'A thread too big to travel as a link says so, says what is in it and what to drop, instead of handing back a link that arrives cut off.'
      ]
    },
    {
      v: '5.0',
      lines: [
        'A value can be driven by a slider: step = 8 nm slider 6..10 nm. Dragging it recomputes every cell, chart, document and cross-thread reference that uses the name, and the handle stays where you left it after a reload.',
        'Charts zoom, pan and read a point out in its own units: wheel or the + and - buttons, drag to move, hover or touch to read.',
        'The page shows its own version, and every release has a line in CHANGELOG.md and a git tag.'
      ]
    },
    {
      v: '4.0',
      lines: [
        'Measured values carry their errors through + - * /, powers, functions and conversions.',
        '/fit exp, /fit gauss and /fit power give every parameter with its uncertainty and draw the curve.',
        'solve() names whether it went exact or numerical, and a LaTeX button on every calculation, chart and data block.'
      ]
    },
    {
      v: '3.0',
      lines: [
        'Matrices, determinants and eigenvalues; calculus in the box; a pasted column with its mean, spread and line.',
        'A symbol palette for the phone, a help panel generated from one table, and the written docs.'
      ]
    },
    {
      v: '2.0',
      lines: [
        'Cell handles (@m9), replies pinned to the value they were about, per-thread documents and results shared between threads.'
      ]
    },
    {
      v: '1.0',
      lines: [
        'Threads with LaTeX, unit-aware compute cells, a message box that evaluates and plots, and a mobile layout.'
      ]
    }
  ];

  // @m9 (a cell in this thread) or @t1.m9 / @t1.F_ceiling (a cell in another thread)
  var REF_RE = /@([A-Za-z][A-Za-z0-9_-]*)(?:\.([A-Za-z][A-Za-z0-9_-]*))?/g;

  var AUTHORS = {
    priya: { name: 'Priya Raman', role: 'PI', hue: 212 },
    arjun: { name: 'Arjun Nair', role: 'postdoc', hue: 340 },
    you: { name: 'You', role: '', hue: 152 }
  };

  // A shared thread arrives with the sender's messages marked "you" in their
  // copy. On the way in they become "guest" and carry the sender's name, so
  // nobody's words are shown under someone else's name.
  var GUEST_HUE = 268;

  // In a live thread the words carry the browser that wrote them, so the other
  // side shows a name instead of "You". Everywhere else the writer is "you".
  function ownAuthor(thread) {
    if (thread && thread.live && thread.live.me) return 'p:' + thread.live.me;
    return 'you';
  }

  function authorOf(thread, id) {
    if (id === 'guest') {
      var from = thread && thread.share && thread.share.from;
      return { name: from || 'Guest', role: 'shared with you', hue: GUEST_HUE };
    }
    // A live thread names its authors by browser ("p:7k3a"), because two people
    // writing at the same time must not both be "you".
    if (/^p:/.test(String(id))) {
      var cid = String(id).slice(2);
      var L = (thread && thread.live) || {};
      if (L.me === cid) return { name: myName() || 'You', role: '', hue: 152 };
      var people = L.people || {};
      return { name: people[cid] || 'Guest', role: 'live', hue: hueFor(cid) };
    }
    return AUTHORS[id] || { name: String(id), role: '', hue: 200 };
  }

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
        ,
        {
          id: 't9',
          title: 'A speed with its error, without the propagation step',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'priya', at: '19:02',
              text: 'The stage calibration run: a 1.234 mm traverse timed by hand. Every measured number here carries its error in the last digit, the way it is written on the bench sheet, and the arithmetic carries it through.'
            },
            { id: 'm2', author: 'priya', at: '19:03', cell: 'd = 1.234(5) mm' },
            { id: 'm3', author: 'priya', at: '19:03', cell: 't = 2.15(3) s' },
            {
              id: 'm4', author: 'priya', at: '19:04', cell: 'v = d / t',
              replies: [
                {
                  id: 'r1', author: 'arjun', at: '19:11',
                  text: 'No separate propagation line, which is the whole point. Writing 1.234(5) means 1.234 ± 0.005, and the division adds the two relative errors in quadrature.'
                }
              ]
            },
            {
              id: 'm5', author: 'arjun', at: '19:14',
              text: 'Same for a density: the mass of the sample follows the two measured numbers, and its error comes with it.'
            },
            { id: 'm6', author: 'arjun', at: '19:15', cell: 'density = 2.70(2) g/cm^3 -> g/cm^3' },
            { id: 'm7', author: 'arjun', at: '19:15', cell: 'V = 1.20(1) cm^3 -> cm^3' },
            { id: 'm8', author: 'arjun', at: '19:16', cell: 'm_sample = density * V -> g' },
            {
              id: 'm9', author: 'priya', at: '19:20',
              text: 'And it survives a conversion: the same value in the unit you asked for, with the error converted with it.'
            },
            { id: 'm10', author: 'priya', at: '19:21', eval: { expr: 'v -> µm/s' } },
            {
              id: 'm11', author: 'priya', at: '19:23',
              text: 'What it refuses: an exponent that carries an error, and an error written on the wrong side of the unit. Both say so instead of guessing.'
            },
            { id: 'm12', author: 'priya', at: '19:24', eval: { expr: '2^(1.0(1))' } },
            { id: 'm13', author: 'priya', at: '19:25', eval: { expr: '1.23 +/- 0.04 m' } }
          ]
        },
        {
          id: 't10',
          title: 'A decay and a peak: fits that are not straight lines',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'arjun', at: '19:40',
              text: 'The photodiode decay from this morning, pasted as two columns. `/fit exp` on the line after the numbers asks for an exponential rather than the default straight line:'
            },
            {
              id: 'm2', author: 'arjun', at: '19:41',
              parts: [{
                type: 'data',
                fit: 'exp',
                text: '0 µs, 1243 mV\n1 µs, 928 mV\n2 µs, 731 mV\n3 µs, 540 mV\n4 µs, 430 mV\n5 µs, 322 mV\n6 µs, 262 mV\n7 µs, 199 mV\n8 µs, 165 mV\n9 µs, 128 mV'
              }]
            },
            {
              id: 'm3', author: 'arjun', at: '19:43',
              text: 'Every parameter comes back with its own uncertainty, and r squared with them. That sentence used to take a separate fitting program and a hand-typed table.'
            },
            {
              id: 'm4', author: 'arjun', at: '19:46',
              text: 'The same box fits a peak. A gaussian has four parameters, so it needs four rows at least, and it says so when it does not have them:'
            },
            {
              id: 'm5', author: 'arjun', at: '19:47',
              parts: [{
                type: 'data',
                fit: 'gauss',
                text: '398.0 nm, 0.21 pA\n398.4 nm, 0.24 pA\n398.8 nm, 0.35 pA\n399.2 nm, 0.72 pA\n399.6 nm, 1.68 pA\n400.0 nm, 2.91 pA\n400.4 nm, 3.09 pA\n400.8 nm, 2.25 pA\n401.2 nm, 1.21 pA\n401.6 nm, 0.52 pA\n402.0 nm, 0.27 pA'
              }]
            },
            {
              id: 'm6', author: 'priya', at: '19:52',
              text: 'And a power law, when the thing is a scaling rather than a decay:'
            },
            {
              id: 'm7', author: 'priya', at: '19:53',
              parts: [{
                type: 'data',
                fit: 'power',
                text: '1.0 mm, 1.712 N\n1.5 mm, 0.951 N\n2.0 mm, 0.657 N\n2.5 mm, 0.463 N\n3.0 mm, 0.372 N\n3.5 mm, 0.288 N\n4.0 mm, 0.249 N\n4.5 mm, 0.203 N'
              }]
            },
            {
              id: 'm8', author: 'priya', at: '19:55',
              text: 'The exponent comes out at $-1.41 \\pm 0.01$, near the $-\\tfrac{3}{2}$ the model predicts, and the fit is drawn as the curve it is rather than as a line through points it does not follow.'
            }
          ]
        },
        {
          id: 't11',
          title: 'Solving, and the LaTeX that leaves with it',
          docs: [],
          messages: [
            {
              id: 'm1', author: 'priya', at: '20:10',
              text: 'How far can the trap pull before the bond takes 2 mJ? One equation, one unknown, and the unknown has units:'
            },
            { id: 'm2', author: 'priya', at: '20:11', cell: 'k_trap = 200 N/m' },
            { id: 'm3', author: 'priya', at: '20:11', cell: 'solve(0.5*k_trap*x^2 = 2 mJ, x)' },
            {
              id: 'm4', author: 'priya', at: '20:13',
              text: 'It says which route it took: this one is a quadratic, so it is solved with the formula and the answer is exact, to both signs. Where no formula exists it scans and bisects, and says that instead.'
            },
            { id: 'm5', author: 'priya', at: '20:14', cell: 'solve(exp(-x/2) = 0.3, x)' },
            { id: 'm6', author: 'priya', at: '20:15', cell: 'solve(x^3 - 2*x - 5 = 0, x)' },
            {
              id: 'm7', author: 'arjun', at: '20:22',
              text: 'And every block in the thread carries a **LaTeX** button: the calculation as the formula that was typed and the value it produced, the chart as a pgfplots axis, the pasted columns as a table with the fit under it. Copy it into Overleaf and nothing is retyped, so nothing drifts.'
            }
          ]
        },
        {
          id: 't12',
          title: 'Drag the trap stiffness and watch everything follow',
          docs: [
            {
              id: 'n1',
              title: 'Figure caption: force against pull',
              at: '21:40',
              body: 'The trap was set to a stiffness of @m2 and the stage pulled to @m3, which is a force of @m4. The ceiling from the kinesin thread is @t1.m9, so this load is @m5 of it.\n\nDrag the handle in the first cell: this caption, the cells above it and the chart all follow as you drag, and they are still where you left them after a reload.'
            }
          ],
          messages: [
            {
              id: 'm1', author: 'priya', at: '21:30',
              text: 'A slider on the stiffness, so we can see how the force scales before we commit to a trap. Drag it and everything below moves: the cells, the chart, the caption in Documents, and the ratio to the stall force.',
              replies: []
            },
            { id: 'm2', author: 'priya', at: '21:31', cell: 'k_trap = 200 \u00b5N/m slider 50..500 \u00b5N/m', replies: [] },
            { id: 'm3', author: 'priya', at: '21:32', cell: 'x_pull = 40 nm slider 10..100 nm', replies: [] },
            { id: 'm4', author: 'priya', at: '21:33', cell: 'F_pull = k_trap * x_pull', replies: [] },
            { id: 'm5', author: 'priya', at: '21:34', cell: 'load_fraction = F_pull / @t1.m9', replies: [] },
            {
              id: 'm6', author: 'arjun', at: '21:36',
              text: 'The chart is drawn from the same two sliders, so the line moves with them. Zoom it with the wheel or the + and \u2212 buttons, drag it sideways, and hover to read a point off it in its own units:',
              replies: []
            },
            { id: 'm7', author: 'arjun', at: '21:37', plot: { expr: 'k_trap * x * 1 nm', from: 0, to: 100 }, replies: [] },
            {
              id: 'm8', author: 'arjun', at: '21:39',
              text: 'Everything here is still a cell: @m4 is the force at the current handle positions, and any thread can pull it with @t12.F_pull.',
              replies: []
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
      var raw = localStorage.getItem(STORE);
      for (var k = 0; !raw && k < STORE_OLD.length; k++) raw = localStorage.getItem(STORE_OLD[k]);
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

  // Every local change lands here, so this is also where a live thread is told
  // it has something to send. A merge from the server passes remote: true, or
  // the answer would be written straight back out again.
  function save(opts) {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ }
    if (!(opts && opts.remote)) liveTouch(activeThread());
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
    var src = item.cell;
    var spec = sliderOf(item);
    if (spec) {
      if (spec.error) return { ok: false, error: spec.error };
      src = sliderExpr(item, spec);
    }
    var expanded;
    try {
      expanded = expandRefs(src, thread);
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

  /* ------------------------------------------------------------- sliders */
  // A value can be driven by a slider instead of typed:
  //     step = 8 nm slider 6..10 nm
  // The number before `slider` is where the handle starts; the range runs in the
  // same unit. Dragging it changes the value for every cell, chart, document and
  // cross-thread reference that uses the name. The position is kept in the saved
  // state, so a reload comes back to where the handle was left.

  var SLIDER_HEAD = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]*?)\s+slider\s+([\s\S]*)$/;
  var SLIDER_NUM = '(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?)';
  var SLIDER_DEF = new RegExp('^' + SLIDER_NUM + '\\s*([\\s\\S]*)$');
  var SLIDER_RANGE = new RegExp('^' + SLIDER_NUM + '\\s*([\\s\\S]*?)\\s*\\.\\.\\s*' + SLIDER_NUM + '\\s*([\\s\\S]*)$');

  function sliderSpec(expr) {
    var text = String(expr == null ? '' : expr);
    if (!/\s+slider\s+/.test(text)) return null;
    var m = SLIDER_HEAD.exec(text);
    if (!m) return { name: '', error: 'a slider goes on a named value: step = 8 nm slider 6..10 nm' };
    var spec = { name: m[1], defValue: null, defUnit: '', from: null, to: null, unit: '', error: null };
    var d = SLIDER_DEF.exec(m[2].trim());
    var r = SLIDER_RANGE.exec(m[3].trim());
    if (!d || !r) {
      spec.error = 'a slider needs a starting number and a range: ' + m[1] + ' = 8 nm slider 6..10 nm';
      return spec;
    }
    spec.defValue = parseFloat(d[1]);
    spec.defUnit = (d[2] || '').trim();
    spec.from = parseFloat(r[1]);
    spec.to = parseFloat(r[3]);
    spec.unit = (r[4] || '').trim() || spec.defUnit;
    if (!(spec.to > spec.from)) {
      spec.error = 'a slider range runs low to high: ' + m[1] + ' = 8 nm slider 6..10 nm';
      return spec;
    }
    var a = Units.evaluate(String(spec.defValue) + ' ' + spec.defUnit);
    if (!a.ok) { spec.error = 'the starting value does not read: ' + a.error; return spec; }
    var b = Units.evaluate('1 ' + spec.unit);
    if (!b.ok) { spec.error = 'the slider range has no unit this box knows: ' + b.error; return spec; }
    if (spec.defUnit && !Units.dimEq(a.quantity.d, b.quantity.d)) {
      spec.error = 'the slider range is in ' + spec.unit + ' but the value is in ' + spec.defUnit;
      return spec;
    }
    return spec;
  }

  function sliderOf(item) {
    if (!item || !item.cell) return null;
    if (!/\s+slider\s+/.test(item.cell)) return null;
    return sliderSpec(item.cell);
  }

  function sliderPos(item, spec) {
    var p = item.sliderPos;
    if (typeof p === 'number' && isFinite(p)) return Math.min(spec.to, Math.max(spec.from, p));
    return spec.defValue;
  }

  function sliderText(item, spec) {
    return Units.fmtNumber(sliderPos(item, spec)) + (spec.unit ? ' ' + spec.unit : '');
  }

  // What the cell evaluates: the handle's position, not the number typed when
  // the cell was written.
  function sliderExpr(item, spec) {
    return spec.name + ' = ' + sliderPos(item, spec) + (spec.unit ? ' ' + spec.unit : '');
  }

  // A step that lands on round numbers: 1, 2, 2.5 or 5 times a power of ten, so
  // a range like 50..500 moves in 2.5s and 400 is a position you can hit.
  function sliderStep(spec) {
    var raw = (spec.to - spec.from) / 200;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var r = raw / mag;
    var mult = r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10;
    return mult * mag;
  }

  function sliderHtml(item, spec) {
    var pos = sliderPos(item, spec);
    var step = sliderStep(spec);
    var range = spec.from + '..' + spec.to + (spec.unit ? ' ' + spec.unit : '');
    return '<div class="slider-row">' +
      '<input type="range" class="slider" data-slider="' + esc(item.id) + '"' +
      ' min="' + spec.from + '" max="' + spec.to + '" step="' + step + '" value="' + pos + '"' +
      ' aria-label="' + esc(spec.name + ' slider, ' + range) + '">' +
      '<span class="slider-val">' + esc(sliderText(item, spec)) + '</span>' +
      '<span class="slider-range">' + esc(range) + '</span>' +
      '</div>';
  }

  // Move the handle: quantise to the slider's own step, so the number the cell
  // evaluates is the number the label shows.
  function setSlider(id, raw, opts) {
    var thread = activeThread();
    if (!thread) return false;
    var item = itemById(thread, id);
    if (!item) return false;
    var spec = sliderOf(item);
    if (!spec || spec.error) return false;
    var step = sliderStep(spec);
    var v = parseFloat(raw);
    if (!isFinite(v)) return false;
    var pos = spec.from + Math.round((v - spec.from) / step) * step;
    pos = Math.min(spec.to, Math.max(spec.from, pos));
    // Four significant figures is what the label shows, so the number the cell
    // evaluates is the number the label reads.
    pos = parseFloat(pos.toPrecision(4));
    item.sliderPos = pos;
    item.t = Date.now();
    if (!(opts && opts.quiet)) save();
    refreshLive(thread);
    return true;
  }

  // Everything that reads the moved value, updated in place. The slider itself
  // is never rebuilt, or the drag would end the moment it started.
  function refreshLive(thread) {
    cellCache = {};
    computing = {};
    computeThread(thread);
    var box = document.getElementById('messages');
    if (box) {
      each(box.querySelectorAll('.cell[data-cell]'), function (node) {
        var item = itemById(thread, node.getAttribute('data-cell'));
        if (!item || !item.cell) return;
        var res = item._res || { ok: false, error: 'not evaluated' };
        var spec = sliderOf(item);
        var bad = spec && spec.error;
        node.className = 'cell' + (res.ok && !bad ? '' : ' cell-err') + (spec && !bad ? ' cell-slider' : '');
        var ex = node.querySelector('.cell-expr');
        if (ex) ex.outerHTML = cellExprHtml(item, res, spec);
        var body = node.querySelector('.cell-body');
        if (body) body.innerHTML = cellBodyHtml(item, res, thread);
        var val = node.querySelector('.slider-val');
        if (val && spec && !bad) val.textContent = sliderText(item, spec);
      });
      each(box.querySelectorAll('.msg[data-msg]'), function (node) {
        var item = itemById(thread, node.getAttribute('data-msg'));
        if (!item || !item.pin) return;
        var pin = node.querySelector('.pin');
        if (pin) pin.outerHTML = pinHtml(item.pin, thread);
      });
      each(box.querySelectorAll('.plot[data-plot]'), function (el) {
        var plot = el._plot;
        if (!plot || plot.error || !plotUsesSlider(plot, thread)) return;
        if (!resamplePlot(plot, thread)) return;
        el.innerHTML = plotInner(plot, plot._h || 170);
        bindPlot(el);
      });
    }
    if (!editingDoc) renderDocs(thread);
    previewComposer();
    previewCell();
  }

  function each(list, fn) {
    Array.prototype.forEach.call(list, fn);
  }

  /* ------------------------------------------- which plots read a slider */
  function sliderCells(thread) {
    var out = [];
    flatten(thread).forEach(function (it) {
      var spec = sliderOf(it);
      if (spec && !spec.error) out.push({ item: it, spec: spec });
    });
    return out;
  }

  function nameUsesSlider(name, thread, seen, depth) {
    if (!name || depth > 8 || seen[name]) return false;
    seen[name] = true;
    var it = lastDefiner(thread, name);
    if (!it) return false;
    var spec = sliderOf(it);
    if (spec && !spec.error) return true;
    var toks = String(it.cell).replace(REF_RE, ' ').match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
    for (var i = 0; i < toks.length; i++) if (nameUsesSlider(toks[i], thread, seen, depth + 1)) return true;
    return false;
  }

  function exprUsesSlider(expr, thread) {
    if (!thread) return false;
    var text = String(expr || '');
    var refs = [];
    text.replace(REF_RE, function (whole, a, b) { refs.push(b ? a + '.' + b : a); return whole; });
    for (var i = 0; i < refs.length; i++) {
      var t = thread;
      var target = refs[i];
      var dot = target.indexOf('.');
      if (dot > 0) { t = threadById(target.slice(0, dot)); target = target.slice(dot + 1); }
      if (!t) continue;
      var it = itemById(t, target) || lastDefiner(t, target);
      if (!it) continue;
      var s = sliderOf(it);
      if (s && !s.error) return true;
      var nm = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(it.cell || '');
      if (nm && nameUsesSlider(nm[1], t, {}, 0)) return true;
    }
    var toks = text.replace(REF_RE, ' ').match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
    for (var j = 0; j < toks.length; j++) if (nameUsesSlider(toks[j], thread, {}, 0)) return true;
    return false;
  }

  function plotUsesSlider(plot, thread) {
    return !!plot && exprUsesSlider(plot.expr, thread);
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

  function avatar(authorId, thread) {
    var a = authorOf(thread, authorId);
    return '<div class="avatar" style="--hue:' + a.hue + '">' + esc(initials(a.name)) + '</div>';
  }

  function head(authorId, at, thread) {
    var a = authorOf(thread, authorId);
    return '<div class="msg-head"><span class="who">' + esc(a.name) + '</span>' +
      (a.role ? '<span class="role">' + esc(a.role) + '</span>' : '') +
      '<span class="time">' + esc(at) + '</span></div>';
  }

  /* --------------------------------------------------------- LaTeX export */
  // Every block that shows a result can leave as LaTeX, so a number argued over
  // in the thread goes into the paper without being retyped.
  function latexBtn(text) {
    if (!text) return '';
    return '<button type="button" class="latex-btn" data-latex="' + esc(text) +
      '" title="Copy this as LaTeX for Overleaf">LaTeX</button>';
  }

  function blockTools(text) {
    var btn = latexBtn(text);
    return btn ? '<div class="block-tools">' + btn + '</div>' : '';
  }

  function latexForResult(expr, res) {
    if (!res || !res.ok) return '';
    try {
      if (res.latex) return Latex.display(res.latex);
      if (res.kind === 'solve') {
        var dims = res.dims || Units.zeroDims();
        var lhs = Latex.nameTex(res.varName || 'x');
        if (res.complexPair) {
          var re = Latex.valueTex(Units.formatQuantity({ v: res.complexPair.re, d: dims }).text);
          var im = Latex.valueTex(Units.formatQuantity({ v: Math.abs(res.complexPair.im), d: dims }).text);
          return Latex.display(lhs + ' = ' + re + ' \\pm ' + im + '\\,i');
        }
        return Latex.display(lhs + ' = ' + (res.roots || []).map(function (q) {
          return Latex.valueTex(Units.formatQuantity(q).text);
        }).join(',\\ '));
      }
      if (res.kind === 'formula') {
        return Latex.display(Latex.exprTex(expr) + ' = ' + Latex.exprTex(res.text));
      }
      return Latex.calcTex(expr, res.text);
    } catch (e) {
      return '';
    }
  }

  function copyLatex(btn) {
    var text = btn.getAttribute('data-latex') || '';
    if (!text) return;
    function done() {
      btn.classList.add('copied');
      btn.textContent = 'Copied';
      setTimeout(function () { btn.classList.remove('copied'); btn.textContent = 'LaTeX'; }, 1400);
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) done();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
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

  function cellExprHtml(item, res, spec) {
    var text = spec && !spec.error ? sliderExpr(item, spec) : item.cell;
    return '<div class="cell-expr"><span class="cell-eq">=</span><code>' + exprHtml(text) + '</code>' +
      '<span class="cell-tools">' +
      '<button type="button" class="cell-ref" data-act="use-ref" data-id="' + esc(item.id) +
      '" title="Insert @' + esc(item.id) + ' into the cell box">@' + esc(item.id) + '</button>' +
      '<button type="button" data-act="edit-cell" data-id="' + esc(item.id) + '">edit</button>' +
      latexBtn(latexForResult(text, res)) +
      '</span></div>';
  }

  // The part of a cell that moves when a slider does: the value, its extras, its
  // base units. Kept apart from the expression line and the slider itself.
  function cellBodyHtml(item, res, thread) {
    var out = '';
    if (res.ok) {
      if (res.latex) {
        out += '<div class="cell-out cell-drawn"><span class="arrow">\u2192</span><div class="math-inline">' + mathHtml(res.latex, false) + '</div></div>';
      } else {
        out += '<div class="cell-out"><span class="arrow">\u2192</span><span class="val">' + esc(res.text) + '</span></div>';
      }
      out += extraLines(res.extras);
      if (res.base) out += '<div class="cell-base">SI base units: ' + esc(res.base) + '</div>';
      if (res.name) {
        out += '<div class="cell-named">named result <b>' + esc(res.name) + '</b> \u00b7 any thread can use <code>@' +
          esc(thread.id) + '.' + esc(res.name) + '</code></div>';
      }
    } else {
      out += '<div class="cell-out"><span class="arrow">\u2192</span><span class="val">' + esc(res.error) + '</span></div>';
    }
    return out;
  }

  function cellHtml(item, thread) {
    var res = item._res || { ok: false, error: 'not evaluated' };
    var spec = sliderOf(item);
    var bad = spec && spec.error;
    var cls = 'cell' + (res.ok && !bad ? '' : ' cell-err') + (spec && !bad ? ' cell-slider' : '');
    return '<div class="' + cls + '" data-cell="' + esc(item.id) + '">' +
      cellExprHtml(item, res, spec) +
      (spec && !bad ? sliderHtml(item, spec) : '') +
      '<div class="cell-body">' + cellBodyHtml(item, res, thread) + '</div>' +
      '</div>';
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
    out += avatar(msg.author, thread);
    out += '<div class="msg-body">';
    out += head(msg.author, msg.at, thread);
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
        '<span class="t-title">' + esc(t.title) + (t.share ? ' <span class="t-share">link</span>' : '') + '</span>' +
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
    renderShareBanner(thread);
    renderLiveBanner(thread);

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
    resetPlotRefs();
    thread.messages.forEach(function (m) { html += messageHtml(m, false, thread); });
    box.innerHTML = html;
    bindPlots(box);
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
    var re = new RegExp('^' + prefix + '(\\d+)(?:-|$)');
    flatten(thread).forEach(function (it) {
      var m = re.exec(it.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    var id = prefix + (max + 1);
    // In a live thread two people can add the next message at the same moment.
    // The browser's tag keeps the two m12s apart, so neither is taken for the
    // other when the copies are merged.
    return thread && thread.live ? id + '-' + clientId() : id;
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
    var msg = { id: nextId(thread, 'm'), author: author || ownAuthor(thread), at: nowLabel(), t: Date.now(), cell: expr.trim(), replies: [] };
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
    var msg = { id: nextId(thread, 'm'), author: author || ownAuthor(thread), at: nowLabel(), t: Date.now(), replies: [] };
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

  // The models /fit accepts, and the names people actually type for them.
  var FIT_NAMES = {
    line: 'line', linear: 'line', straight: 'line',
    exp: 'exp', exponential: 'exp', decay: 'exp',
    gauss: 'gauss', gaussian: 'gauss', bell: 'gauss',
    power: 'power', pow: 'power', law: 'power'
  };

  function fitKind(word) {
    return FIT_NAMES[String(word || '').toLowerCase()] || null;
  }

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

  // A line of comma-separated numbers is a list, not a row: "1,2,3,4,5" is five
  // measurements typed on one line, and the summary is what was wanted. A row
  // with more than two columns is not a data block, so nothing is taken from
  // the two-column reading; the block says which reading it used.
  function dataList(line, env) {
    var raw = String(line).trim();
    if (raw.indexOf(',') < 0) return null;
    var cells = raw.split(',').map(function (c) { return c.trim(); })
      .filter(function (c) { return c.length; });
    if (cells.length < DATA_MIN_ROWS) return null;
    var rows = [];
    for (var i = 0; i < cells.length; i++) {
      var res = Units.evaluate(cells[i], env);
      if (!res.ok || !res.quantity) return null;
      rows.push([{ v: res.quantity.v, d: res.quantity.d }]);
    }
    return rows;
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
    if (rows.length >= DATA_MIN_ROWS) {
      return { segment: { type: 'data', rows: rows, cols: width }, next: i };
    }
    // Nothing that reads as a table, so try the one-line list. Consecutive list
    // lines are one column: two lines of five values are ten measurements.
    var list = dataList(lines[start], env);
    if (!list) return null;
    var flat = list.slice();
    var j = start + 1;
    for (; j < lines.length; j++) {
      var more = dataList(lines[j], env);
      if (!more) break;
      flat = flat.concat(more);
    }
    return { segment: { type: 'data', rows: flat, cols: 1, list: true }, next: j };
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
        var seg = run.segment;
        i = run.next;
        // "/fit exp" on the line after the numbers asks for a curve instead of a
        // straight line. The directive belongs to the block above it, so it is
        // read here rather than becoming prose.
        var dir = i < lines.length ? /^\s*\/fit\s+(\S+)\s*$/.exec(lines[i]) : null;
        if (dir) {
          var kind = fitKind(dir[1]);
          if (kind) seg.fit = kind;
          else seg.fitError = '"' + dir[1] + '" is not a model this box fits: use /fit line, /fit exp, /fit gauss or /fit power';
          i++;
        }
        segments.push(seg);
        continue;
      }
      if (/^\s*\/fit\b/.test(line)) {
        pushText(segments, 'a /fit line goes on the line after the numbers it fits.');
        i++;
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
      resolved: expanded,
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

  var PLOT_W = 320;
  var plotClipSeq = 0;
  var plotSeq = 0;
  var plotRefs = {};

  // The window a chart is drawn through. Zooming and panning move it; without
  // one the chart shows the whole range it was posted with.
  function plotView(plot) {
    var v = plot.view;
    if (!v || !isFinite(v.x0) || !isFinite(v.x1) || !(v.x1 > v.x0) || !isFinite(v.y0) || !isFinite(v.y1) || !(v.y1 > v.y0)) {
      return { x0: plot.from, x1: plot.to, y0: plot.yMin, y1: plot.yMax };
    }
    return { x0: v.x0, x1: v.x1, y0: v.y0, y1: v.y1 };
  }

  // Data to pixels and back, so the drawing and the pointer readout cannot
  // disagree about where a point is.
  function plotGeom(plot, height) {
    var H = height || 170;
    var W = PLOT_W, padL = 46, padR = 12, padT = 16, padB = 24;
    var iw = W - padL - padR, ih = H - padT - padB;
    var v = plotView(plot);
    var spanX = (v.x1 - v.x0) || 1, spanY = (v.y1 - v.y0) || 1;
    return {
      W: W, H: H, padL: padL, padR: padR, padT: padT, padB: padB, iw: iw, ih: ih, view: v,
      sx: function (x) { return padL + ((x - v.x0) / spanX) * iw; },
      sy: function (y) { return padT + ((v.y1 - y) / spanY) * ih; },
      dx: function (px) { return v.x0 + ((px - padL) / iw) * spanX; },
      dy: function (py) { return v.y1 - ((py - padT) / ih) * spanY; }
    };
  }

  function plotSvg(plot, height) {
    if (!plot || !plot.samples || !plot.samples.length) return '';
    var g = plotGeom(plot, height);
    var W = g.W, H = g.H, padL = g.padL, padT = g.padT, iw = g.iw, ih = g.ih;
    var f = plot.factor || 1;
    var v = g.view;
    var spanX = (v.x1 - v.x0) || 1, spanY = (v.y1 - v.y0) || 1;
    var i, x, y, px, py;
    var clip = 'plotclip' + (++plotClipSeq);

    var out = '<svg class="plot-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H +
      '" role="img" aria-label="' + esc('plot of ' + plot.expr + ' for x from ' + plot.from + ' to ' + plot.to) + '">';
    out += '<clipPath id="' + clip + '"><rect x="' + padL + '" y="' + padT + '" width="' + iw + '" height="' + ih + '"/></clipPath>';

    for (i = 0; i <= 4; i++) {
      x = v.x0 + spanX * (i / 4);
      px = g.sx(x);
      out += '<line class="plot-grid" x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (padT + ih) + '"/>';
      out += '<text class="plot-tick" x="' + px.toFixed(1) + '" y="' + (padT + ih + 13) + '" text-anchor="middle">' + esc(tickText(x)) + '</text>';
    }
    for (i = 0; i <= 3; i++) {
      y = v.y0 + spanY * (i / 3);
      py = g.sy(y);
      out += '<line class="plot-grid" x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (padL + iw) + '" y2="' + py.toFixed(1) + '"/>';
      out += '<text class="plot-tick" x="' + (padL - 6) + '" y="' + (py + 3).toFixed(1) + '" text-anchor="end">' + esc(tickText(y / f)) + '</text>';
    }
    if (v.y0 < 0 && v.y1 > 0) {
      py = g.sy(0);
      out += '<line class="plot-axis" x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (padL + iw) + '" y2="' + py.toFixed(1) + '"/>';
    }
    if (v.x0 < 0 && v.x1 > 0) {
      px = g.sx(0);
      out += '<line class="plot-axis" x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (padT + ih) + '"/>';
    }
    out += '<rect class="plot-frame" x="' + padL + '" y="' + padT + '" width="' + iw + '" height="' + ih + '" fill="none"/>';

    var d = '';
    var pen = false;
    plot.samples.forEach(function (pt) {
      if (pt[1] === null || !isFinite(pt[1])) { pen = false; return; }
      d += (pen ? 'L' : 'M') + g.sx(pt[0]).toFixed(1) + ' ' + g.sy(pt[1]).toFixed(1) + ' ';
      pen = true;
    });
    out += '<path class="plot-curve" clip-path="url(#' + clip + ')" d="' + d.trim() + '"/>';
    if (plot.unit) out += '<text class="plot-unit" x="' + padL + '" y="' + (padT - 5) + '">' + esc(plot.unit) + '</text>';
    out += '<g class="plot-readout" hidden>' +
      '<line class="plot-cross" x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (padT + ih) + '"/>' +
      '<circle class="plot-dot" cx="' + padL + '" cy="' + padT + '" r="3"/>' +
      '<text class="plot-readout-text" x="' + (padL + 5) + '" y="' + (padT + 11) + '"></text>' +
      '</g>';
    out += '</svg>';
    return out;
  }

  function plotInner(plot, height) {
    var cap = '<div class="plot-cap"><code>/plot ' + esc(plot.expr || '') + '</code>' +
      '<span class="plot-range">x = ' + esc(String(plot.from)) + '..' + esc(String(plot.to)) + '</span></div>';
    if (plot.error) return cap + '<div class="plot-msg">' + esc(plot.error) + '</div>';
    var tools = '<div class="block-tools plot-tools">' +
      '<button type="button" class="plot-zoom" data-plot-zoom="out" aria-label="Zoom out">\u2212</button>' +
      '<button type="button" class="plot-zoom" data-plot-zoom="in" aria-label="Zoom in">+</button>' +
      '<button type="button" class="plot-reset" data-plot-reset="1"' + (plot.view ? '' : ' hidden') + '>reset</button>' +
      latexBtn(Latex.plotTex(plot)) +
      '</div>';
    return cap + tools + '<div class="plot-wrap">' + plotSvg(plot, height) + '</div>';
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
    plot._h = height || 170;
    var key = 'p' + (plotSeq++);
    plotRefs[key] = plot;
    var cls = 'plot' + (plot.error ? ' plot-err' : '');
    return '<div class="' + cls + '" data-plot="' + key + '">' + plotInner(plot, plot._h) + '</div>';
  }

  function resetPlotRefs() {
    plotSeq = 0;
    plotRefs = {};
  }

  function bindPlot(el) {
    var plot = plotRefs[el.getAttribute('data-plot')];
    if (plot) el._plot = plot;
  }

  function bindPlots(root) {
    if (!root) return;
    each(root.querySelectorAll('.plot[data-plot]'), bindPlot);
  }

  // Sample a posted chart again, for the case a slider moves under it.
  function resamplePlot(plot, thread) {
    var fresh = plotSamples({ expr: plot.expr, from: plot.from, to: plot.to }, thread);
    if (!fresh.ok) { plot.error = fresh.error; return false; }
    delete plot.error;
    plot.samples = fresh.samples;
    plot.unit = fresh.unit;
    plot.factor = fresh.factor;
    plot.yMin = fresh.yMin;
    plot.yMax = fresh.yMax;
    return true;
  }

  /* ------------------------------------------- chart zoom, pan and readout */

  function svgPoint(svg, ev) {
    var rect = svg.getBoundingClientRect();
    var vb = svg.viewBox && svg.viewBox.baseVal;
    var w = vb && vb.width ? vb.width : PLOT_W;
    var h = vb && vb.height ? vb.height : 170;
    var kx = rect.width ? w / rect.width : 1;
    var ky = rect.height ? h / rect.height : 1;
    return { x: (ev.clientX - rect.left) * kx, y: (ev.clientY - rect.top) * ky };
  }

  function plotElOf(node) {
    var svg = node && node.closest ? node.closest('.plot-svg') : null;
    var el = svg ? svg.closest('.plot') : null;
    return el && el._plot ? el : null;
  }

  function redrawPlot(el) {
    var plot = el._plot;
    if (!plot) return;
    el.className = 'plot' + (plot.error ? ' plot-err' : '');
    el.innerHTML = plotInner(plot, plot._h || 170);
  }

  function zoomPlot(el, factor, at) {
    var plot = el._plot;
    if (!plot || plot.error) return false;
    var v = plotView(plot);
    var cx = at && isFinite(at.x) ? at.x : (v.x0 + v.x1) / 2;
    var cy = at && isFinite(at.y) ? at.y : (v.y0 + v.y1) / 2;
    var nx0 = cx - (cx - v.x0) / factor;
    var nx1 = cx + (v.x1 - cx) / factor;
    var ny0 = cy - (cy - v.y0) / factor;
    var ny1 = cy + (v.y1 - cy) / factor;
    if (!(nx1 > nx0) || !(ny1 > ny0)) return false;
    plot.view = { x0: nx0, x1: nx1, y0: ny0, y1: ny1 };
    redrawPlot(el);
    save();
    return true;
  }

  function resetPlot(el) {
    var plot = el._plot;
    if (!plot) return;
    delete plot.view;
    redrawPlot(el);
    save();
  }

  function sampleAt(plot, x) {
    var s = plot.samples || [];
    if (!s.length) return null;
    if (x <= s[0][0]) return s[0][1] === null ? null : s[0];
    var last = s[s.length - 1];
    if (x >= last[0]) return last[1] === null ? null : last;
    for (var i = 1; i < s.length; i++) {
      if (s[i][0] >= x) {
        var a = s[i - 1], b = s[i];
        if (a[1] === null || b[1] === null) return null;
        var t = (x - a[0]) / ((b[0] - a[0]) || 1);
        return [x, a[1] + (b[1] - a[1]) * t];
      }
    }
    return null;
  }

  function showReadout(el, px, py) {
    var plot = el._plot;
    if (!plot || plot.error) return;
    var svg = el.querySelector('.plot-svg');
    var g = svg ? svg.querySelector('.plot-readout') : null;
    if (!g) return;
    var geo = plotGeom(plot, plot._h || 170);
    if (px < geo.padL || px > geo.padL + geo.iw || py < geo.padT || py > geo.padT + geo.ih) { hideReadout(el); return; }
    var x = geo.dx(px);
    var pt = sampleAt(plot, x);
    var f = plot.factor || 1;
    var line = g.querySelector('.plot-cross');
    var dot = g.querySelector('.plot-dot');
    var text = g.querySelector('.plot-readout-text');
    line.setAttribute('x1', px.toFixed(1));
    line.setAttribute('x2', px.toFixed(1));
    var label = 'x = ' + Units.fmtNumber(x);
    if (pt) {
      dot.setAttribute('cx', px.toFixed(1));
      dot.setAttribute('cy', geo.sy(pt[1]).toFixed(1));
      dot.removeAttribute('hidden');
      label += '   y = ' + Units.fmtNumber(pt[1] / f) + (plot.unit ? ' ' + plot.unit : '');
    } else {
      dot.setAttribute('hidden', 'hidden');
    }
    text.textContent = label;
    g.removeAttribute('hidden');
  }

  function hideReadout(el) {
    var g = el && el.querySelector ? el.querySelector('.plot-readout') : null;
    if (g) g.setAttribute('hidden', 'hidden');
  }

  var plotDrag = null;
  var lastHover = null;

  function onPlotPointerDown(ev) {
    var el = plotElOf(ev.target);
    if (!el || !el._plot || el._plot.error) return;
    var svg = el.querySelector('.plot-svg');
    if (!svg) return;
    var p = svgPoint(svg, ev);
    plotDrag = { el: el, id: ev.pointerId, x: p.x, y: p.y, view: plotView(el._plot), geo: plotGeom(el._plot, el._plot._h || 170), moved: false };
    showReadout(el, p.x, p.y);
  }

  function onPlotPointerMove(ev) {
    if (plotDrag && ev.pointerId === plotDrag.id) {
      var d = plotDrag;
      var svg = d.el.querySelector('.plot-svg');
      if (!svg) return;
      var p = svgPoint(svg, ev);
      var perX = (d.view.x1 - d.view.x0) / d.geo.iw;
      var perY = (d.view.y1 - d.view.y0) / d.geo.ih;
      var dx = -(p.x - d.x) * perX;
      var dy = (p.y - d.y) * perY;
      if (Math.abs(p.x - d.x) > 1 || Math.abs(p.y - d.y) > 1) d.moved = true;
      d.el._plot.view = { x0: d.view.x0 + dx, x1: d.view.x1 + dx, y0: d.view.y0 + dy, y1: d.view.y1 + dy };
      redrawPlot(d.el);
      showReadout(d.el, p.x, p.y);
      return;
    }
    var el = plotElOf(ev.target);
    if (el) {
      var s2 = el.querySelector('.plot-svg');
      if (s2) { var q = svgPoint(s2, ev); showReadout(el, q.x, q.y); }
      lastHover = el;
      return;
    }
    if (lastHover) { hideReadout(lastHover); lastHover = null; }
  }

  function onPlotPointerUp(ev) {
    if (plotDrag && ev.pointerId === plotDrag.id) {
      if (plotDrag.moved) save();
      plotDrag = null;
    }
  }

  function onPlotWheel(ev) {
    var el = plotElOf(ev.target);
    if (!el || !el._plot || el._plot.error) return;
    ev.preventDefault();
    var svg = el.querySelector('.plot-svg');
    if (!svg) return;
    var p = svgPoint(svg, ev);
    var geo = plotGeom(el._plot, el._plot._h || 170);
    zoomPlot(el, ev.deltaY < 0 ? 1.25 : 1 / 1.25, { x: geo.dx(p.x), y: geo.dy(p.y) });
    showReadout(el, p.x, p.y);
  }

  /* ------------------------------------------------------------ data blocks */

  function fmtQuant(q) { return Units.formatQuantity(q).text; }

  // The summary a column earns: where it sits, how wide it is, and the curve
  // through two columns: a straight line unless the block asked for a model.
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
    var out = { lines: [], fit: null, model: null, scales: null, eqTex: null, err: null };
    if (seg.fitError) { out.err = seg.fitError; return out; }
    try {
      cols.forEach(function (col, i) {
        var st = Mathx.summarize(col);
        var label = seg.cols > 1 ? (i === 0 ? 'x · ' : 'y · ') : '';
        out.lines.push(label + st.n + ' values · mean ' + fmtQuant(st.mean) + ' · sd ' + fmtQuant(st.sd) +
          ' · sem ' + fmtQuant(st.sem));
        out.lines.push(label + 'median ' + fmtQuant(st.median) + ' · range ' + fmtQuant(st.min) +
          ' to ' + fmtQuant(st.max));
      });
      if (seg.cols < 2) {
        if (seg.fit) out.err = 'a /fit needs two columns: put x and y on each line, separated by a comma or a tab';
        return out;
      }
      // A slope is read against the two columns it came from, so its unit is
      // said as "the y unit per the x unit" rather than whatever the SI
      // formatter would pick for the combination. The unit is chosen from the
      // largest value in the column, the way the column itself reads.
      var biggest = function (col) {
        return col.reduce(function (a, b) { return Math.abs(b.v) > Math.abs(a.v) ? b : a; });
      };
      var xScale = columnUnit(biggest(cols[0]));
      var yScale = columnUnit(biggest(cols[1]));
      var fx = xScale.factor || 1;
      var fy = yScale.factor || 1;
      var yLab = yScale.label || '';
      var xLab = xScale.label || '';
      var kind = seg.fit || 'line';

      if (kind === 'line') {
        var fit = Mathx.fit(cols[0], cols[1]);
        out.fit = fit;
        out.scales = { fx: fx, fy: fy, xLab: xLab, yLab: yLab };
        var slopeShown = Units.fmtNumber(fit.slope.v * fx / fy) + (yLab ? ' ' + yLab : '') + (xLab ? ' per ' + xLab : '');
        var interShown = Units.fmtNumber(fit.intercept.v / fy) + (yLab ? ' ' + yLab : '');
        out.lines.push('line y = a + b·x · b = ' + slopeShown + ' · a = ' + interShown +
          ' · r² = ' + Units.fmtNumber(fit.r2));
        out.eqTex = 'y = ' + Latex.valueTex(interShown) + ' + ' + Latex.valueTex(slopeShown) + '\\,x';
        return out;
      }

      var xs = cols[0].map(function (q) { return q.v / fx; });
      var ys = cols[1].map(function (q) { return q.v / fy; });
      var mf = Mathx.modelFit(xs, ys, kind);
      out.model = mf;
      out.scales = { fx: fx, fy: fy, xLab: xLab, yLab: yLab };
      var names = { exp: ['A', 'τ', 'C'], gauss: ['A', 'μ', 'σ', 'C'], power: ['A', 'b'] }[kind];
      var bVal = kind === 'power' ? mf.values[1] : 0;
      var unitOf = function (i) {
        if (kind === 'exp') return i === 1 ? xLab : yLab;
        if (kind === 'gauss') return (i === 1 || i === 2) ? xLab : yLab;
        if (kind === 'power') return i === 0 ? (yLab ? yLab + (xLab ? '·' + xLab + '^' + Units.fmtNumber(-bVal) : '') : '') : '';
        return yLab;
      };
      var shown = function (i) {
        return Units.fmtPair(mf.values[i], mf.errors[i] || 0) + (unitOf(i) ? ' ' + unitOf(i) : '');
      };
      var head;
      if (kind === 'exp') head = 'exponential fit · y = A·exp(-(x - ' + Units.fmtNumber(mf.x0) + ')/τ) + C';
      else if (kind === 'gauss') head = 'gaussian fit · y = A·exp(-(x - μ)²/2σ²) + C';
      else head = 'power law fit · y = A·x^b';
      out.lines.push(head + ' · ' + mf.n + ' rows, ' + mf.p + ' parameters');
      out.lines.push(mf.values.map(function (_v, i) { return names[i] + ' = ' + shown(i); }).join(' · '));
      out.lines.push('r² = ' + Units.fmtNumber(mf.r2) + (mf.note ? ' · ' + mf.note : ''));

      var tex = function (i) { return Latex.valueTex(shown(i)); };
      if (kind === 'exp') {
        out.eqTex = 'y = ' + tex(0) + '\\exp\\left(-\\frac{x - ' +
          Latex.valueTex(Units.fmtNumber(mf.x0) + (xLab ? ' ' + xLab : '')) + '}{' + tex(1) + '}\\right) + ' + tex(2);
      } else if (kind === 'gauss') {
        out.eqTex = 'y = ' + tex(0) + '\\exp\\left(-\\frac{(x - ' + tex(1) + ')^2}{2\\left(' + tex(2) + '\\right)^2}\\right) + ' + tex(3);
      } else {
        out.eqTex = 'y = ' + tex(0) + '\\,x^{' + tex(1) + '}';
      }
    } catch (err) {
      out.err = err && err.message ? err.message : String(err);
    }
    return out;
  }

  // Points, and the fit through them when there is one.
  function dataSvg(seg, stats, height) {
    if (!seg) return '';
    var fit = stats && stats.fit;
    var model = stats && stats.model;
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
    // A model fit is drawn as the curve itself, sampled across the data, so a
    // gaussian or a decay is visible as the shape it is rather than as a line
    // that does not follow the points.
    if (model && stats.scales) {
      var path = '';
      var pen = false;
      var span = yMax - yMin;
      for (var k = 0; k <= 140; k++) {
        var xv = xMin + (xMax - xMin) * (k / 140);
        var yv = model.fn(xv / stats.scales.fx) * stats.scales.fy;
        if (!isFinite(yv) || yv < yMin - span || yv > yMax + span) { pen = false; continue; }
        path += (pen ? 'L' : 'M') + sx(xv).toFixed(1) + ' ' + sy(yv).toFixed(1) + ' ';
        pen = true;
      }
      if (path) out += '<path class="data-curve" d="' + path.trim() + '"/>';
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
    var cap = '<div class="data-cap">data · ' + seg.rows.length + ' rows' +
      (seg.cols > 1 ? ' · two columns' : '') +
      (seg.list ? ' · read as one column: a comma-separated line of values, not a row of columns' : '') +
      (seg.fit ? ' · /fit ' + seg.fit : '') + '</div>';
    if (stats.err) {
      return '<div class="data data-err">' + cap + '<div class="data-msg">' + esc(stats.err) + '</div></div>';
    }
    var body = stats.lines.map(function (l) { return '<div class="data-line">' + esc(l) + '</div>'; }).join('');
    var tex = Latex.dataTex(seg, { eqTex: stats.eqTex });
    return '<div class="data">' + cap + blockTools(tex) + dataSvg(seg, stats, height) + body + '</div>';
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
      if (res.kind) ev.kind = res.kind;
      if (res.roots) ev.roots = res.roots;
      if (res.dims) ev.dims = res.dims;
      if (res.complexPair) ev.complexPair = res.complexPair;
      if (res.varName) ev.varName = res.varName;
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
    if (ev.ok) out += blockTools(latexForResult(ev.expr, ev));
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
        'Paste a column of numbers for its mean and spread, and <b>/fit exp</b> under it for a curve. ' +
        'A measured value carries its error: <b>1.234(5) mm / 2.15(3) s</b>. <b>solve(x^2 = 4, x)</b> finds roots. ' +
        'The <b>&#8721;</b> button has symbols, units and functions, <b>Help</b> lists everything, and every result has a <b>LaTeX</b> button.</span>';
      return;
    }
    var html = '';
    var failed = false;
    resetPlotRefs();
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
    bindPlots(out);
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
        if (seg.type === 'data') return { type: 'data', rows: seg.rows, cols: seg.cols, list: seg.list, fit: seg.fit, fitError: seg.fitError };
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
        ['wheel, + \u2212, drag, hover', 'On any chart: zoom with the wheel or the buttons, drag it sideways to pan, hover or touch to read a point off it as x and y in the chart\'s own units. reset puts it back.'],
        ['1,2,3,4,5', 'A line of comma-separated numbers is a column of values: count, mean, spread, median and range, with the points drawn. Several lines of two values stay a two-column table.'],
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
        ['one column', 'The values are plotted against their row number.'],
        ['/fit exp', 'On the line after the numbers: fits an exponential instead of a straight line.'],
        ['/fit gauss   /fit power   /fit line', 'The other models. Each parameter comes back with its uncertainty, and r squared with them.']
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
        ['name = 8 nm slider 6..10 nm', 'A slider on the value. Drag it and every cell, chart, document and cross-thread reference that uses the name follows, live. The handle stays where you left it after a reload.'],
        ['@m9', 'The exact cell, even if the name it defines is redefined further down the thread.'],
        ['@t1.F_ceiling', 'Thread t1 current definition of that name.'],
        ['Reply', 'A reply to a cell pins the value it was about, and shows both values if the cell later changes.'],
        ['Documents tab', 'A thread can hold notes that quote cells, and the quotes stay live.']
      ]
    },
    {
      title: 'Measured values and their errors',
      rows: [
        ['1.234(5) mm', 'A measured value: 1.234 ± 0.005 mm, the error counted in the last written digit.'],
        ['1.234 mm +/- 0.005 mm', 'The same thing written out. The unit goes on both sides, or write 1.234(5) mm.'],
        ['d / t', 'The error propagates through + - * / and powers, and through sqrt, sin, cos, exp, ln.'],
        ['v -> µm/s', 'A conversion converts the error with the value.'],
        ['(4.28 ± 0.02)e-21 J', 'How a small value with an error is written back to you.'],
        ['2^(1.0(1))', 'Refused: an exponent with an error. Give the exponent as an exact number.'],
        ['1.23 +/- 0.04 m', 'Refused: the value has no unit and the error does. Say 1.23(4) m or 1.23 m +/- 0.04 m.']
      ]
    },
    {
      title: 'Fitting a model',
      rows: [
        ['/fit exp', 'y = A·exp(-(x - x0)/τ) + C, for a decay or a rise with a baseline.'],
        ['/fit gauss', 'y = A·exp(-(x - µ)²/2σ²) + C, for a peak. Four parameters, so four rows at least.'],
        ['/fit power', 'y = A·x^b, for a scaling. Needs every x and y positive.'],
        ['A = 3.00 ± 0.02 mV · τ = 0.356 ± 0.009 µs', 'Each parameter with the uncertainty from the fit, not typed in.'],
        ['r² = 0.9997', 'The fit quality, with the number of rows and parameters beside it.'],
        ['not enough rows', 'A fit with as many parameters as rows reports the values and says no errors can be given.']
      ]
    },
    {
      title: 'Solving',
      rows: [
        ['solve(x^2 - 3*x + 2 = 0, x)', 'Both roots: 1 and 2.'],
        ['solve(0.5*k*x^2 = 2 mJ, x)', 'With k defined above: the variable takes the units the equation requires, and both roots come back in mm.'],
        ['solve(exp(-x/2) = 0.3, x)', 'No formula, so the box scans for a sign change and bisects, and says it did.'],
        ['solve(x^2 + 1 = 0, x)', 'No real roots: the complex pair is reported rather than an empty answer.'],
        ['route: exact / numerical', 'Every answer says which way it was obtained, so a numerical root is never passed off as an exact one.']
      ]
    },
    {
      title: 'LaTeX out',
      rows: [
        ['LaTeX on any block', 'Copies the formula and the value, ready to paste into Overleaf.'],
        ['LaTeX on a chart', 'A pgfplots axis with the same expression, range and axis unit.'],
        ['LaTeX on a data block', 'The columns as a table, with the fit as an equation underneath.'],
        ['LaTeX on a solved equation', 'x = 4.472 mm, as display math.']
      ]
    },
    {
      title: 'Sharing a thread',
      rows: [
        ['Share (in the thread header)', 'Packs the whole thread into one link and puts it on the clipboard. Nothing is uploaded: the thread is inside the URL.'],
        ['What travels', 'Messages, replies, cells, documents, and where each slider is set. Charts are redrawn on the other side from their expression, so they cost almost nothing.'],
        ['Opening a shared link', 'It arrives as its own thread, tagged link, with a banner saying who sent it. Your own threads are untouched.'],
        ['Replying and sending it back', 'Reply or add cells in the shared copy, then Share again: the new link carries your messages too. Your name goes in the link so the other person sees who wrote what.'],
        ['Too big for a link', 'The panel says how long the link would be and what is in the thread. Past about 12,000 characters a chat app cuts it, so it offers to share without the documents, or tells you which messages to drop.'],
        ['A link that arrives broken', 'The page says the link was cut off rather than opening a half thread. Send it by email or as a file instead of through a chat app.'],
        ['On a phone', 'Copy link uses the clipboard if the browser allows it, and otherwise selects the whole link so you can press and hold and copy it. The link opens at phone width like any other.'],
        ['What a link is not', 'It is not live. Each side holds its own copy, and the exchange happens when the next link arrives. Two people in one thread at the same time is the backend, and that comes later.']
      ]
    },
    {
      title: 'A live thread',
      rows: [
        ['Make live (in the Share panel)', 'Publishes this thread as one row on a server and gives it a short id and a link like #t=abc123. Whoever opens that link sees what you post as you post it.'],
        ['Opening a live link', 'The thread opens by itself, tagged in the banner with its id, and both sides follow the same row: a message, a cell, a document edit or a slider position appears on the other side within a second or two, with no reload.'],
        ['The banner under the title', 'live: connected. connecting: the socket is still opening and your changes are queued. offline: the server cannot be reached, everything you add is kept in this browser and sent when it is back.'],
        ['Two people writing at once', 'A write only lands if nobody has written since; if someone has, their version is merged in and both messages survive. A new message carries the writing browser in its id, so two people adding one at the same time do not overwrite each other.'],
        ['Your name', 'Set it in the Share panel before you post, or the other side sees Guest.'],
        ['A slider drag', 'Posts once, when the drag settles, not once per pixel.'],
        ['What a live thread is not', 'There are no accounts and no permissions: anyone with the id can read and write it. The id is the only secret.'],
        ['The link is still there', 'Share still builds a snapshot link of the thread as it stands, and that link opens with no server at all.']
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
    var html = '<h3 id="help-version">This build: v' + esc(VERSION) + '</h3><table class="help-table">';
    CHANGELOG.forEach(function (c) {
      html += '<tr><td class="k">v' + esc(c.v) + '</td><td>' + c.lines.map(function (l) { return esc(l); }).join(' ') + '</td></tr>';
    });
    html += '</table>';
    html += '<p class="help-note">Every release is tagged in git, and <a href="https://github.com/twouponedownquark-alt/labpad/blob/main/CHANGELOG.md" target="_blank" rel="noopener">CHANGELOG.md</a> carries the same lines.</p>';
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

  /* ---------------------------------------------------------------- share */
  // A thread travels as a link. The whole thread is packed into the URL
  // fragment: compressed, base64url, no server and nothing uploaded. Whoever
  // opens the link gets their own copy, marked as shared, which they can reply
  // in and share back. Length is the one real limit, so it is measured and
  // reported rather than guessed at.

  var SHARE_TAG = '#s=';
  var SHARE_FORMAT = 1;
  var SHARE_COMFY = 2000;    // fits inside a chat message without being cut
  var SHARE_MAX = 12000;     // past this, chat apps and browsers start cutting
  var SHARE_CODECS = [['d', 'deflate-raw'], ['g', 'gzip']];
  var NAME_KEY = 'labpad.name';

  function myName() {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch (e) { return ''; }
  }

  function rememberName(n) {
    try { localStorage.setItem(NAME_KEY, String(n || '')); } catch (e) { /* private mode */ }
  }

  function shareBase() {
    return String(location.href).split('#')[0];
  }

  function b64url(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function unb64url(text) {
    var s = String(text).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // deflate-raw is the small one; gzip is the older fallback; plain text is the
  // last resort, so a browser without compression still shares, just longer.
  function packText(text) {
    var bytes = new TextEncoder().encode(text);
    var i = 0;
    function attempt() {
      if (i >= SHARE_CODECS.length || typeof CompressionStream !== 'function') {
        return Promise.resolve({ codec: 'r', bytes: bytes });
      }
      var pair = SHARE_CODECS[i++];
      try {
        var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream(pair[1]));
        return new Response(stream).arrayBuffer().then(function (buf) {
          return { codec: pair[0], bytes: new Uint8Array(buf) };
        }).catch(attempt);
      } catch (e) {
        return attempt();
      }
    }
    return attempt();
  }

  function unpackText(codec, bytes) {
    if (codec === 'r') return Promise.resolve(new TextDecoder().decode(bytes));
    var format = null;
    SHARE_CODECS.forEach(function (p) { if (p[0] === codec) format = p[1]; });
    if (!format || typeof DecompressionStream !== 'function') {
      return Promise.reject(new Error('this browser cannot unpack a compressed link'));
    }
    try {
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
      return new Response(stream).arrayBuffer().then(function (buf) {
        return new TextDecoder().decode(new Uint8Array(buf));
      }).catch(function () {
        throw new Error('the link is not readable, so it was probably cut off on the way');
      });
    } catch (e) {
      return Promise.reject(new Error('the link is not readable, so it was probably cut off on the way'));
    }
  }

  // What goes into a link: the thread without anything derived. Results, chart
  // samples and pinned values are recomputed on the other side, so a chart does
  // not cost a kilobyte of coordinates inside the URL.
  function shareClean(thread) {
    var copy = JSON.parse(JSON.stringify({
      id: thread.id,
      title: thread.title,
      messages: thread.messages || [],
      docs: thread.docs || []
    }));
    (function strip(node) {
      if (Array.isArray(node)) { node.forEach(strip); return; }
      if (!node || typeof node !== 'object') return;
      Object.keys(node).forEach(function (k) {
        if (k.charAt(0) === '_') { delete node[k]; return; }
        strip(node[k]);
      });
      if (node.samples) {
        delete node.samples; delete node.resolved; delete node.unit;
        delete node.factor; delete node.yMin; delete node.yMax; delete node.finite;
      }
    })(copy);
    return copy;
  }

  function shareBody(thread, from) {
    return {
      k: 'labpad-thread',
      v: SHARE_FORMAT,
      from: String(from || myName() || 'a colleague').trim(),
      at: new Date().toISOString(),
      thread: shareClean(thread)
    };
  }

  function encodeShare(thread, from) {
    var json = JSON.stringify(shareBody(thread, from));
    return packText(json).then(function (p) {
      return SHARE_FORMAT + p.codec + b64url(p.bytes);
    });
  }

  function decodeShare(token) {
    var text = String(token || '');
    if (text.length < 3) return Promise.reject(new Error('the link is empty'));
    if (text.charAt(0) !== String(SHARE_FORMAT)) {
      return Promise.reject(new Error('the link was made by a different version of Labpad'));
    }
    var bytes;
    try { bytes = unb64url(text.slice(2)); }
    catch (e) { return Promise.reject(new Error('the link is not readable, so it was probably cut off on the way')); }
    return unpackText(text.charAt(1), bytes).then(function (json) {
      var body;
      try { json = json; body = JSON.parse(json); }
      catch (e) { throw new Error('the link was cut off on the way, so its contents are incomplete'); }
      if (!body || body.k !== 'labpad-thread' || !body.thread) {
        throw new Error('this link does not hold a thread');
      }
      return body;
    });
  }

  function shareLevel(len) {
    if (len <= SHARE_COMFY) return 'ok';
    if (len <= SHARE_MAX) return 'long';
    return 'too-long';
  }

  function sizeOf(v) { return JSON.stringify(v).length; }

  // Where the characters go, so a thread that is too big says what to drop
  // instead of handing back a link that arrives truncated.
  function shareBreakdown(thread) {
    var clean = shareClean(thread);
    var items = [];
    (function walk(list) {
      (list || []).forEach(function (m) {
        var kind = 'a message';
        if (m.cell) kind = 'a cell';
        else if (m.parts && m.parts.some(function (p) { return p.type === 'data'; })) kind = 'a pasted column';
        else if (m.plot || (m.parts && m.parts.some(function (p) { return p.type === 'plot'; }))) kind = 'a chart';
        items.push({
          at: m.at || '',
          who: authorOf(thread, m.author).name,
          chars: sizeOf(m),
          kind: kind
        });
        if (m.replies) walk(m.replies);
      });
    })(clean.messages);
    items.sort(function (a, b) { return b.chars - a.chars; });
    return {
      messages: sizeOf(clean.messages),
      docs: sizeOf(clean.docs),
      count: items.length,
      docsCount: clean.docs.length,
      biggest: items.slice(0, 3)
    };
  }

  function shareCount(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function shareStatusText(info) {
    var b = info.breakdown;
    var out;
    if (info.level === 'ok') {
      out = shareCount(info.length) + ' characters. Short enough to paste into a chat message.';
    } else if (info.level === 'long') {
      out = shareCount(info.length) + ' characters. It opens in a browser, but a chat app may wrap or cut it. ' +
        'If it arrives broken, send it by email or as a file instead.';
    } else {
      out = 'Too big to travel as a link: ' + shareCount(info.length) + ' characters, and past about ' +
        shareCount(SHARE_MAX) + ' a chat app or a browser cuts it off, so it would arrive broken. ' +
        'This thread holds ' + b.count + ' messages and replies (' + shareCount(b.messages) + ' characters)' +
        (b.docsCount ? ' and ' + b.docsCount + ' document' + (b.docsCount === 1 ? '' : 's') +
          ' (' + shareCount(b.docs) + ' characters)' : '') + '.';
      if (b.biggest.length) {
        out += ' The biggest items are ' + b.biggest.map(function (it) {
          return (it.at ? it.at + ' ' : '') + it.who + ', ' + shareCount(it.chars) + ' characters (' + it.kind + ')';
        }).join('; ') + '.';
      }
      out += b.docsCount
        ? ' Dropping the documents is the safe cut: share without them, or remove the largest messages above and share again.'
        : ' Remove the largest messages above, or start a fresh thread with only what the other person needs.';
    }
    if (info.nameless && info.level !== 'too-long') {
      out += ' Add your name above so the other person sees who wrote what.';
    }
    return out;
  }

  var shareState = { thread: null, info: null, dropDocs: false, timer: null };

  function openShare() {
    var thread = activeThread();
    var overlay = document.getElementById('share-overlay');
    if (!thread || !overlay) return;
    shareState.thread = thread;
    shareState.dropDocs = false;
    shareState.info = null;
    var nameInput = document.getElementById('share-name');
    if (nameInput) nameInput.value = myName();
    overlay.hidden = false;
    buildSharePanel();
    buildLivePanel();
    if (nameInput) nameInput.focus();
  }

  function closeShare() {
    var overlay = document.getElementById('share-overlay');
    if (overlay) overlay.hidden = true;
    if (shareState.timer) { clearTimeout(shareState.timer); shareState.timer = null; }
  }

  function shareNote(msg) {
    var status = document.getElementById('share-status');
    if (!status || !shareState.info) return;
    status.textContent = shareStatusText(shareState.info) + ' ' + msg;
  }

  function buildSharePanel() {
    var thread = shareState.thread;
    if (!thread) return;
    var status = document.getElementById('share-status');
    var link = document.getElementById('share-link');
    var copy = document.getElementById('share-copy');
    var trim = document.getElementById('share-trim');
    var nameInput = document.getElementById('share-name');
    var from = (nameInput && nameInput.value) || myName();
    var payloadThread = shareState.dropDocs
      ? { id: thread.id, title: thread.title, messages: thread.messages || [], docs: [] }
      : thread;
    if (status) { status.className = 'share-status'; status.textContent = 'Packing the thread into a link...'; }
    if (link) link.value = '';
    if (copy) copy.hidden = true;
    if (trim) trim.hidden = true;
    encodeShare(payloadThread, from).then(function (token) {
      if (shareState.thread !== thread) return;
      var url = shareBase() + SHARE_TAG + token;
      var info = {
        url: url,
        token: token,
        length: url.length,
        level: shareLevel(url.length),
        nameless: !String(from || '').trim(),
        breakdown: shareBreakdown(thread)
      };
      shareState.info = info;
      if (status) {
        status.textContent = shareStatusText(info);
        status.className = 'share-status share-' + info.level;
      }
      if (link) link.value = info.level === 'too-long' ? '' : url;
      if (copy) copy.hidden = info.level === 'too-long';
      if (trim) trim.hidden = !(info.level === 'too-long' && !shareState.dropDocs && (thread.docs || []).length > 0);
    }).catch(function (err) {
      if (status) {
        status.className = 'share-status share-too-long';
        status.textContent = 'The link could not be built: ' + (err && err.message ? err.message : String(err));
      }
    });
  }

  // On a phone the clipboard API is the one that can refuse, so there is a
  // second path: select the whole link in the box and let the person copy it
  // from the menu they already know.
  function copyShareLink() {
    var link = document.getElementById('share-link');
    if (!link || !link.value) return Promise.resolve('none');
    var text = link.value;
    function selectIt() {
      try {
        link.focus();
        link.select();
        link.setSelectionRange(0, text.length);
      } catch (e) { /* some browsers refuse a range on a readonly box */ }
    }
    function fallback() {
      selectIt();
      var ok = false;
      try { ok = !!(document.execCommand && document.execCommand('copy')); } catch (e) { ok = false; }
      shareNote(ok ? 'Link copied.' : 'The link is selected: press and hold it and choose Copy.');
      return ok ? 'copied' : 'selected';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () {
        shareNote('Link copied.');
        return 'copied';
      }).catch(fallback);
    }
    return Promise.resolve(fallback());
  }

  function nextShareThreadId() {
    var max = 0;
    state.threads.forEach(function (t) {
      var m = /^sh(\d+)$/.exec(t.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return 'sh' + (max + 1);
  }

  // A cell that pointed at its own thread follows it to its new id.
  function renameRefs(node, fromId, toId) {
    var re = new RegExp('@' + String(fromId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.', 'g');
    (function walk(v) {
      if (!v || typeof v !== 'object') return;
      Object.keys(v).forEach(function (k) {
        var child = v[k];
        if (k === 'threadId' && child === fromId) { v[k] = toId; return; }
        if (typeof child === 'string') v[k] = child.replace(re, '@' + toId + '.');
        else walk(child);
      });
    })(node);
  }

  function importShared(body) {
    var src = body.thread || {};
    var id = nextShareThreadId();
    var from = String(body.from || '').trim() || 'a colleague';
    var thread = {
      id: id,
      title: String(src.title || 'Shared thread'),
      messages: src.messages || [],
      docs: src.docs || [],
      share: { from: from, at: body.at || '' }
    };
    if (src.id && src.id !== id) renameRefs(thread, src.id, id);
    // The sender's own messages were "you" in their copy. Here they belong to
    // the person who shared, unless that is the same name as yours.
    var mine = myName().trim().toLowerCase();
    var theirs = from.toLowerCase();
    var same = !!(mine && mine === theirs);
    flatten(thread).forEach(function (it) {
      if (it.author === 'you') it.author = same ? 'you' : 'guest';
    });
    state.threads.push(thread);
    // A reference into a thread that was not shared cannot resolve. Name it in
    // the banner rather than leaving a silent error in a cell.
    var missing = [];
    var texts = [];
    flatten(thread).forEach(function (it) {
      if (it.cell) texts.push(it.cell);
      if (it.text) texts.push(it.text);
    });
    (thread.docs || []).forEach(function (d) { if (d.body) texts.push(d.body); });
    texts.forEach(function (s) {
      String(s).replace(REF_RE, function (whole, a, b) {
        if (b) {
          var spec = '@' + a + '.' + b;
          if (!threadById(a) && missing.indexOf(spec) < 0) missing.push(spec);
        }
        return whole;
      });
    });
    thread.share.missing = missing;
    activeId = id;
    replyTo = null;
    editingDoc = null;
    view = 'thread';
    save();
    return thread;
  }

  function renderShareBanner(thread) {
    var el = document.getElementById('share-banner');
    if (!el) return;
    var sh = thread && thread.share;
    el.className = 'share-banner';
    if (!sh) { el.hidden = true; el.innerHTML = ''; return; }
    var when = '';
    if (sh.at) {
      var d = new Date(sh.at);
      if (!isNaN(d.getTime())) {
        when = ' on ' + d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) +
          ' at ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      }
    }
    var html = '<span class="share-tag">shared</span>A copy of a thread from <b>' + esc(sh.from) + '</b>' +
      esc(when) + '. Your own threads are untouched. Reply below, then Share to send a new link back.';
    if (sh.missing && sh.missing.length) {
      html += '<span class="share-missing">It points at ' + esc(sh.missing.slice(0, 3).join(', ')) +
        (sh.missing.length > 3 ? ' and ' + (sh.missing.length - 3) + ' more' : '') +
        ', which live in threads that were not in the link.</span>';
    }
    el.innerHTML = html;
    el.hidden = false;
  }

  function showShareError(err) {
    var el = document.getElementById('share-banner');
    if (!el) return;
    el.className = 'share-banner share-banner-error';
    el.innerHTML = '<span class="share-tag">link</span>This link could not be opened: ' +
      esc(err && err.message ? err.message : String(err)) +
      '. Ask for it again, or paste the whole link into the browser address bar instead of opening it from the chat.';
    el.hidden = false;
  }

  function shareTokenFromHash() {
    var m = /(?:^#|&)s=([A-Za-z0-9_-]+)/.exec(String(location.hash || ''));
    return m ? m[1] : null;
  }

  function openSharedLink() {
    var token = shareTokenFromHash();
    if (!token) return Promise.resolve(null);
    return decodeShare(token).then(function (body) {
      var thread = importShared(body);
      try { history.replaceState(null, '', shareBase()); } catch (e) { location.hash = ''; }
      render();
      return thread;
    }).catch(function (err) {
      showShareError(err);
      try { history.replaceState(null, '', shareBase()); } catch (e) { /* ignore */ }
      return null;
    });
  }

  /* ------------------------------------------------------------ live thread */
  // A live thread lives on the server: one row in a Postgres table, the whole
  // thread in a jsonb column, and a realtime subscription on that row. Two
  // people who hold the link see each other's messages and cells as they
  // arrive, without reloading. The v6 link is still there: a live thread can be
  // packed into a URL as well, and a URL still opens on its own with no server.
  //
  // What makes this safe to use:
  //  - a write is a compare-and-swap on updated_at, so a write that would land
  //    on top of someone else's is retried against their version instead;
  //  - the retry merges by message id, so both messages survive;
  //  - a write is debounced, so a slider drag reaches the server once;
  //  - a failed write keeps the change here and retries, and the thread says
  //    it is offline rather than pretending the write landed.

  var LIVE_TAG = '#t=';
  var LIVE_DEBOUNCE = 700;        // a slider drag writes once, not sixty times
  var LIVE_TIMEOUT = 8000;        // a request that hangs is a request that failed
  var LIVE_BACKOFF = [2000, 6000, 15000, 30000, 60000];
  var CLIENT_KEY = 'labpad.client';
  var livePushTimers = {};

  function liveConfig() {
    var conf = (typeof window !== 'undefined' && window.LABPAD_CONFIG) || {};
    var s = conf.supabase || {};
    if (!s.url || !s.key) return null;
    return { url: String(s.url).replace(/\/+$/, ''), key: String(s.key), table: s.table || 'threads' };
  }

  function liveHeaders(cfg, extra) {
    var h = {
      'apikey': cfg.key,
      'Authorization': 'Bearer ' + cfg.key,
      'Content-Type': 'application/json'
    };
    if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) h[k] = extra[k];
    return h;
  }

  function liveRand(n) {
    var alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
    var out = '';
    var buf = new Uint8Array(n);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(buf);
    else for (var j = 0; j < n; j++) buf[j] = Math.floor(Math.random() * 256);
    for (var i = 0; i < n; i++) out += alphabet.charAt(buf[i] % alphabet.length);
    return out;
  }

  // A short tag for this browser, so two people adding a cell at the same time
  // do not both call it m12.
  function clientId() {
    var v = '';
    try { v = localStorage.getItem(CLIENT_KEY) || ''; } catch (e) { /* private mode */ }
    if (!v) {
      v = liveRand(4);
      try { localStorage.setItem(CLIENT_KEY, v); } catch (e) { /* private mode */ }
    }
    return v;
  }

  function hueFor(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  function liveThreadById(id) {
    for (var i = 0; i < state.threads.length; i++) {
      if (state.threads[i].live && state.threads[i].live.id === id) return state.threads[i];
    }
    return null;
  }

  function nextLiveThreadId() {
    var max = 0;
    state.threads.forEach(function (t) {
      var m = /^lv(\d+)$/.exec(t.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return 'lv' + (max + 1);
  }

  function liveTokenFromHash() {
    var m = /(?:^#|&)t=([a-z0-9]{4,40})/.exec(String(location.hash || ''));
    return m ? m[1] : null;
  }

  function liveUrl(id) {
    return shareBase() + LIVE_TAG + id;
  }

  /* ------------------------------------------------------ what a row holds */

  // The row's jsonb is the thread as it reads, with every item stamped in
  // milliseconds so a merge can tell which of two versions of one message is
  // newer. Runtime values (_res, chart samples) stay out of it.
  function liveDoc(thread) {
    var L = thread.live || {};
    var clean = shareClean(thread);
    // Every write carries the writer's name, so the other side never has to
    // show a message from "Guest" because a name was set after the thread was
    // published.
    var people = {};
    var src = L.people || {};
    Object.keys(src).forEach(function (k) { people[k] = src[k]; });
    if (L.me && (myName() || src[L.me])) people[L.me] = myName() || src[L.me];
    return {
      v: 1,
      title: clean.title,
      titleAt: L.titleAt || 0,
      epoch: L.epoch || 0,
      people: people,
      messages: clean.messages || [],
      docs: clean.docs || []
    };
  }

  // A name identifies a person in a thread. When this browser has a name the
  // thread already knows, it takes that person's tag: a reload, a new tab or a
  // second device with the same name is the same person, not a new "Guest".
  function adoptPerson(thread) {
    var L = thread && thread.live;
    if (!L) return;
    var name = String(myName() || '').trim();
    if (!name) return;
    var lower = name.toLowerCase();
    if (L.people[L.me] && String(L.people[L.me]).trim().toLowerCase() === lower) return;
    var found = null;
    Object.keys(L.people).forEach(function (k) {
      if (!found && String(L.people[k]).trim().toLowerCase() === lower) found = k;
    });
    if (!found) { L.people[L.me] = name; return; }
    if (found === L.me) return;
    var old = L.me;
    L.me = found;
    flatten(thread).forEach(function (it) {
      if (it.author === 'p:' + old) it.author = 'p:' + found;
    });
    if (L.dirty) liveSchedule(L.id, 100);
  }

  // Everything a live thread needs before it can be published: a time stamp on
  // every message, and its author named by browser rather than "you", so the
  // other side sees a name instead of claiming the words.
  function livePrepare(thread) {
    thread.live.people = thread.live.people || {};
    adoptPerson(thread);
    var cid = thread.live.me;
    var base = thread.live.epoch || Date.now();
    thread.live.epoch = base;
    var i = 0;
    flatten(thread).forEach(function (it) {
      if (it.author === 'you') it.author = 'p:' + cid;
      if (typeof it.t !== 'number') it.t = base + (i++);
    });
    if (myName()) thread.live.people[cid] = myName();
  }

  /* ------------------------------------------------------------- transport */

  function liveFetch(url, opts) {
    if (typeof fetch !== 'function') return Promise.reject(new Error('this browser cannot reach the server'));
    // The row is the truth, and the browser is free to reuse an earlier answer
    // for a GET it has no validators for: a thread that was empty when it was
    // first read would stay empty. Ask for it fresh every time.
    opts.cache = 'no-store';
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (ctl) opts.signal = ctl.signal;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, LIVE_TIMEOUT);
    return fetch(url, opts).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) {
        return res.text().then(function (text) {
          var err = new Error(liveHttpMessage(res.status, text));
          err.status = res.status;
          throw err;
        }, function () {
          var err = new Error('the server answered ' + res.status);
          err.status = res.status;
          throw err;
        });
      }
      if (res.status === 204) return [];
      return res.json().catch(function () { return []; });
    }, function (err) {
      clearTimeout(timer);
      throw new Error(err && err.name === 'AbortError' ? 'the server did not answer in time' : 'the server could not be reached');
    });
  }

  function liveHttpMessage(status, text) {
    var detail = '';
    try { detail = JSON.parse(text).message || ''; } catch (e) { detail = String(text || '').slice(0, 120); }
    if (status === 401 || status === 403) return 'the server refused this browser: ' + (detail || 'permission denied');
    if (status === 404) return 'the thread is no longer on the server';
    if (status === 409) return 'that id is already taken';
    return 'the server answered ' + status + (detail ? ': ' + detail : '');
  }

  function liveRowUrl(cfg, id, extra) {
    var q = '/rest/v1/' + cfg.table + '?select=id,title,data,updated_at&id=eq.' + encodeURIComponent(id);
    return cfg.url + q + (extra || '');
  }

  function liveGetRow(cfg, id) {
    return liveFetch(liveRowUrl(cfg, id), { headers: liveHeaders(cfg) }).then(function (rows) {
      return rows && rows.length ? rows[0] : null;
    });
  }

  /* --------------------------------------------------------- making it live */

  function makeLive(thread, opts, attempt) {
    var cfg = liveConfig();
    if (!cfg) return Promise.reject(new Error('this build has no live server configured'));
    if (!thread) return Promise.reject(new Error('no thread to publish'));
    if (thread.live && thread.live.id) return Promise.resolve(thread.live.id);
    attempt = attempt || 0;
    var wanted = opts && opts.id ? String(opts.id) : '';
    var cid = clientId();
    thread.live = {
      me: cid,
      people: {},
      state: 'connecting',
      epoch: Date.now(),
      titleAt: 0,
      dirty: false
    };
    livePrepare(thread);
    var id = wanted || liveRand(10);
    var doc = liveDoc(thread);
    var iso = new Date().toISOString();
    save({ remote: true });
    render();
    return liveFetch(cfg.url + '/rest/v1/' + cfg.table, {
      method: 'POST',
      headers: liveHeaders(cfg, { Prefer: 'return=representation' }),
      body: JSON.stringify({ id: id, title: doc.title, data: doc, updated_at: iso })
    }).then(function (rows) {
      if (!rows || !rows.length) throw new Error('the server did not send back the row it stored');
      thread.live.id = id;
      thread.live.base = rows[0].updated_at || iso;
      thread.live.state = 'live';
      thread.live.error = '';
      livePublished(thread, id);
      return id;
    }).catch(function (err) {
      if (err.status === 409 && attempt < 3) {
        // That id is already a thread. Either the name is taken (a new one
        // costs nothing) or the caller asked for a particular id: then read
        // what is there, keep it, and write this thread on top of it.
        if (!wanted) {
          thread.live = null;
          return makeLive(thread, null, attempt + 1);
        }
        return liveGetRow(cfg, id).then(function (rec) {
          if (!rec) throw err;
          thread.live.id = id;
          thread.live.base = rec.updated_at;
          thread.live.state = 'connecting';
          mergeRemote(thread, rec);
          thread.live.dirty = true;
          livePublished(thread, id);
          livePush(id);
          return id;
        });
      }
      thread.live.state = 'offline';
      thread.live.error = err.message;
      save({ remote: true });
      render();
      throw err;
    });
  }

  // Whatever route made the thread live (a new row, or a row that was already
  // there), the page and the panel have to say so: the id goes in the address
  // bar and the Share panel shows the live link instead of the button.
  function livePublished(thread, id) {
    if (activeThread() === thread) {
      try { history.replaceState(null, '', LIVE_TAG + id); } catch (e) { /* file:// */ }
    }
    save({ remote: true });
    render();
    liveSubscribe(id);
    buildLivePanel();
    buildSharePanel();
  }

  /* ------------------------------------------------------------- publishing */

  function liveTouch(thread) {
    if (!thread || !thread.live || !thread.live.id) return;
    thread.live.dirty = true;
    liveSchedule(thread.live.id, LIVE_DEBOUNCE);
  }

  function liveSchedule(id, delay) {
    if (livePushTimers[id]) clearTimeout(livePushTimers[id]);
    livePushTimers[id] = setTimeout(function () {
      livePushTimers[id] = null;
      livePush(id);
    }, delay || 0);
  }

  function livePush(id) {
    var thread = liveThreadById(id);
    if (!thread || !thread.live) return;
    var cfg = liveConfig();
    var L = thread.live;
    if (!cfg) { L.state = 'offline'; L.error = 'no live server configured'; renderLiveBanner(); return; }
    if (L.pushing) { L.again = true; return; }
    L.pushing = true;
    var doc = liveDoc(thread);
    var iso = new Date().toISOString();
    // updated_at is the version: the write only lands if nobody wrote since we
    // read. If somebody did, the answer is an empty list, not an overwrite.
    var url = cfg.url + '/rest/v1/' + cfg.table + '?id=eq.' + encodeURIComponent(id) +
      (L.base ? '&updated_at=eq.' + encodeURIComponent(L.base) : '');
    liveFetch(url, {
      method: 'PATCH',
      headers: liveHeaders(cfg, { Prefer: 'return=representation' }),
      body: JSON.stringify({ title: doc.title, data: doc, updated_at: iso })
    }).then(function (rows) {
      L.pushing = false;
      if (!rows || !rows.length) return liveConflict(thread);
      L.base = rows[0].updated_at || iso;
      L.dirty = false;
      L.state = 'live';
      L.error = '';
      L.fails = 0;
      renderLiveBanner();
      if (L.again) { L.again = false; liveSchedule(id, 40); }
    }).catch(function (err) {
      L.pushing = false;
      liveFailed(thread, err);
    });
  }

  // Somebody else's write got there first. Read their version, merge it in (so
  // nothing they wrote is lost), then write the merged thread on top of it.
  function liveConflict(thread) {
    var L = thread.live;
    L.conflicts = (L.conflicts || 0) + 1;
    if (L.conflicts > 5) {
      L.conflicts = 0;
      return liveFailed(thread, new Error('someone else is writing at the same time; kept here and retried'));
    }
    return liveGetRow(liveConfig(), L.id).then(function (rec) {
      if (!rec) throw new Error('the thread is no longer on the server');
      mergeRemote(thread, rec);
      L.dirty = true;
      liveSchedule(L.id, 120);
    }).catch(function (err) { liveFailed(thread, err); });
  }

  function liveFailed(thread, err) {
    var L = thread.live;
    if (!L) return;
    L.state = 'offline';
    L.error = err && err.message ? err.message : String(err);
    L.dirty = true;
    L.fails = (L.fails || 0) + 1;
    var wait = LIVE_BACKOFF[Math.min(L.fails - 1, LIVE_BACKOFF.length - 1)];
    liveSchedule(L.id, wait);
    save({ remote: true });
    renderLiveBanner();
  }

  /* -------------------------------------------------------------- receiving */

  // Merge a row from the server into the local thread. Nothing local is thrown
  // away: items are matched by id, the newer copy of an item wins, and replies
  // are merged on their own.
  function mergeRemote(thread, rec) {
    var data = (rec && rec.data) || {};
    var L = thread.live;
    if (!L) return false;
    var changed = false;
    if (data.people) {
      L.people = L.people || {};
      Object.keys(data.people).forEach(function (k) {
        if (L.people[k] !== data.people[k]) { L.people[k] = data.people[k]; changed = true; }
      });
    }
    var titleAt = typeof data.titleAt === 'number' ? data.titleAt : 0;
    if (data.title && titleAt > (L.titleAt || 0) && data.title !== thread.title) {
      thread.title = String(data.title);
      L.titleAt = titleAt;
      changed = true;
    }
    if (mergeList(thread.messages, data.messages || [])) changed = true;
    if (!Array.isArray(thread.docs)) thread.docs = [];
    if (mergeList(thread.docs, data.docs || [])) changed = true;
    if (rec.updated_at) L.base = rec.updated_at;
    if (changed) {
      save({ remote: true });
      liveRepaint(thread);
    }
    return changed;
  }

  function itemText(it) {
    return String(it && it.text || '') + '\u0000' + String(it && it.cell || '') + '\u0000' + String(it && it.title || '');
  }

  function mergeList(local, remote) {
    var changed = false;
    var index = {};
    local.forEach(function (it) { index[it.id] = it; });
    remote.forEach(function (rit) {
      if (!rit || typeof rit.id !== 'string') return;
      var lit = index[rit.id];
      if (!lit) {
        local.push(rit);
        index[rit.id] = rit;
        changed = true;
        return;
      }
      // Two different items wearing the same id: keep both rather than letting
      // one message stand in for the other.
      if (lit.author !== rit.author || itemText(lit) !== itemText(rit)) {
        var alt = uniqueId(local, rit.id + '-' + clientTag(rit));
        rit = reidItem(rit, alt);
        local.push(rit);
        index[rit.id] = rit;
        changed = true;
        return;
      }
      if (mergeItem(lit, rit)) changed = true;
    });
    if (changed) sortByTime(local);
    return changed;
  }

  function mergeItem(lit, rit) {
    var changed = false;
    if ((rit.t || 0) > (lit.t || 0)) {
      Object.keys(rit).forEach(function (k) {
        if (k === 'replies' || k.charAt(0) === '_') return;
        lit[k] = rit[k];
      });
      changed = true;
    }
    if (Array.isArray(rit.replies)) {
      lit.replies = lit.replies || [];
      if (mergeList(lit.replies, rit.replies)) changed = true;
    }
    return changed;
  }

  function clientTag(it) {
    var m = /^p:([a-z0-9]+)$/.exec(String(it && it.author || ''));
    return m ? m[1] : 'x';
  }

  function uniqueId(list, base) {
    var have = {};
    list.forEach(function (it) { have[it.id] = true; });
    var id = base;
    var n = 2;
    while (have[id]) { id = base + '-' + n; n++; }
    return id;
  }

  // A renamed item's own references follow it, so a cell that pointed at it
  // still does.
  function reidItem(item, id) {
    var oldId = item.id;
    item.id = id;
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      Object.keys(node).forEach(function (k) {
        var v = node[k];
        if (typeof v === 'string') {
          node[k] = v.split('@' + oldId).join('@' + id);
        } else if (v && typeof v === 'object') {
          walk(v);
        }
      });
    })(item);
    item.id = id;
    return item;
  }

  function sortByTime(list) {
    var all = list.every(function (it) { return typeof it.t === 'number'; });
    if (!all) return;
    list.sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
  }

  // A new message while a slider is being dragged must not rebuild the slider
  // under the finger: wait for the drag to end.
  var livePendingRender = false;

  function liveRepaint(thread) {
    if (activeThread() !== thread) { renderSidebar(); return; }
    var el = document.activeElement;
    if (el && el.matches && el.matches('input[data-slider]')) { livePendingRender = true; return; }
    render();
  }

  /* -------------------------------------------------------------- realtime */

  var liveSock = { id: null, ws: null, ref: 0, beat: null, timer: null, fails: 0, lastMsg: 0, joined: false };

  function liveUnsubscribe() {
    if (liveSock.beat) { clearInterval(liveSock.beat); liveSock.beat = null; }
    if (liveSock.timer) { clearTimeout(liveSock.timer); liveSock.timer = null; }
    if (liveSock.ws) {
      var ws = liveSock.ws;
      liveSock.ws = null;
      liveSock.id = null;
      try { ws.close(); } catch (e) { /* already gone */ }
    }
  }

  function liveSubscribe(id) {
    liveUnsubscribe();
    liveSock.id = id;
    liveSock.fails = 0;
    liveConnect(id);
  }

  function liveConnect(id) {
    var cfg = liveConfig();
    if (!cfg || typeof WebSocket === 'undefined') return;
    var url = cfg.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' +
      encodeURIComponent(cfg.key) + '&vsn=1.0.0';
    var ws;
    try { ws = new WebSocket(url); } catch (e) { liveReconnect(id); return; }
    liveSock.ws = ws;
    liveSock.ref = 0;
    ws.onopen = function () {
      if (liveSock.ws !== ws) return;
      ws.send(JSON.stringify({
        topic: 'realtime:public:' + cfg.table + ':id=eq.' + id,
        event: 'phx_join',
        payload: {
          config: { postgres_changes: [{ event: '*', schema: 'public', table: cfg.table, filter: 'id=eq.' + id }] },
          access_token: cfg.key
        },
        ref: String(++liveSock.ref)
      }));
      liveSock.beat = setInterval(function () {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++liveSock.ref) }));
        }
      }, 25000);
    };
    ws.onmessage = function (ev) {
      if (liveSock.ws !== ws) return;
      liveSock.lastMsg = Date.now();
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.event === 'phx_reply' && msg.payload) {
        if (msg.payload.status === 'ok') {
          liveSock.fails = 0;
          liveSock.joined = true;
          liveState(id, 'live');
          // The socket can be away for a while: a phone in a pocket, a laptop
          // lid, a tunnel. Whatever was posted in that time is fetched now, so
          // coming back never means coming back to a stale thread.
          liveCatchUp(id);
        } else {
          liveState(id, 'offline', 'the server refused the subscription: ' +
            String((msg.payload.response && msg.payload.response.reason) || msg.payload.status));
        }
        return;
      }
      if (msg.event === 'postgres_changes') liveChange(id, msg.payload);
    };
    ws.onclose = function () {
      if (liveSock.ws !== ws) return;
      liveSock.ws = null;
      liveSock.joined = false;
      if (liveSock.beat) { clearInterval(liveSock.beat); liveSock.beat = null; }
      liveReconnect(id);
    };
    ws.onerror = function () { /* onclose carries the recovery */ };
  }

  function liveReconnect(id) {
    if (liveSock.id !== id) return;
    if (liveSock.timer) return;
    var wait = LIVE_BACKOFF[Math.min(liveSock.fails, LIVE_BACKOFF.length - 1)];
    liveSock.fails++;
    liveSock.timer = setTimeout(function () {
      liveSock.timer = null;
      if (liveSock.id === id) liveConnect(id);
    }, wait);
  }

  function liveState(id, stateName, detail) {
    var thread = liveThreadById(id);
    if (!thread || !thread.live) return;
    thread.live.state = stateName;
    if (detail) thread.live.error = detail;
    if (stateName === 'live') thread.live.error = '';
    renderLiveBanner();
    var panel = document.getElementById('share-overlay');
    if (panel && !panel.hidden) buildLivePanel();
  }

  // Read the row once and merge it in. This is what makes a resumed page
  // correct: the socket is the fast path, this is the one that cannot be missed.
  var liveCatching = {};

  function liveCatchUp(id, quiet) {
    var thread = liveThreadById(id);
    var cfg = liveConfig();
    if (!thread || !thread.live || !cfg) return Promise.resolve(false);
    if (liveCatching[id]) return liveCatching[id];
    liveCatching[id] = liveGetRow(cfg, id).then(function (rec) {
      delete liveCatching[id];
      if (!rec) return false;
      if (rec.updated_at && rec.updated_at === thread.live.base) {
        if (!quiet) liveState(id, 'live');
        return false;
      }
      var changed = mergeRemote(thread, rec);
      liveState(id, 'live');
      return changed;
    }, function (err) {
      delete liveCatching[id];
      liveFailed(thread, err);
      return false;
    });
    return liveCatching[id];
  }

  // Back from a background tab, a locked phone, a sleeping laptop or a lost
  // network: read the row and make sure the socket is alive again.
  function liveResume() {
    var t = activeThread();
    if (!t || !t.live || !t.live.id) return;
    adoptPerson(t);
    var id = t.live.id;
    liveCatchUp(id);
    var ws = liveSock.ws;
    if (liveSock.id !== id || !ws || ws.readyState !== 1 || !liveSock.joined) {
      liveSock.fails = 0;
      if (liveSock.timer) { clearTimeout(liveSock.timer); liveSock.timer = null; }
      liveSock.id = id;
      liveConnect(id);
    }
    if (t.live.dirty) liveSchedule(id, 200);
  }

  // A tab that is open but silent for half a minute is either quiet or dead,
  // and the two look the same from here. One small read settles it.
  function liveWatch() {
    var t = activeThread();
    if (!t || !t.live || !t.live.id) return;
    if (document.visibilityState && document.visibilityState !== 'visible') return;
    var id = t.live.id;
    var ws = liveSock.ws;
    var dead = liveSock.id !== id || !ws || ws.readyState !== 1 || !liveSock.joined;
    if (dead) { liveResume(); return; }
    if (Date.now() - (liveSock.lastMsg || 0) > 30000) liveCatchUp(id, true);
  }

  function liveChange(id, payload) {
    var rec = payload && payload.data && payload.data.record;
    if (!rec) return;
    var thread = liveThreadById(id);
    if (!thread || !thread.live) return;
    // Our own write coming back: nothing to do.
    if (rec.updated_at && rec.updated_at === thread.live.base) return;
    mergeRemote(thread, rec);
    if (thread.live.dirty) liveSchedule(id, LIVE_DEBOUNCE);
  }

  /* ------------------------------------------------------------ opening one */

  function openLive(id, attempt) {
    var cfg = liveConfig();
    if (!cfg) {
      showLiveError('this build has no live server configured');
      return Promise.resolve(null);
    }
    var have = liveThreadById(id);
    if (have) {
      activeId = have.id;
      replyTo = null;
      editingDoc = null;
      view = 'thread';
      render();
      liveSubscribe(id);
      if (have.live.dirty) liveSchedule(id, 200);
      return Promise.resolve(have);
    }
    return liveGetRow(cfg, id).then(function (rec) {
      if (!rec) throw new Error('there is no live thread with that id');
      var thread = importLive(rec);
      render();
      liveSubscribe(id);
      return thread;
    }).catch(function (err) {
      showLiveError(err.message, id);
      return null;
    });
  }

  function importLive(rec) {
    var data = rec.data || {};
    var cid = clientId();
    var thread = {
      id: nextLiveThreadId(),
      title: String(data.title || 'Live thread'),
      messages: data.messages || [],
      docs: data.docs || [],
      live: {
        id: rec.id,
        me: cid,
        base: rec.updated_at,
        people: data.people || {},
        titleAt: typeof data.titleAt === 'number' ? data.titleAt : 0,
        epoch: data.epoch || 0,
        state: 'connecting',
        error: '',
        dirty: false
      }
    };
    state.threads.push(thread);
    activeId = thread.id;
    replyTo = null;
    editingDoc = null;
    view = 'thread';
    adoptPerson(thread);
    save({ remote: true });
    return thread;
  }

  function showLiveError(message, id) {
    var el = document.getElementById('live-banner');
    if (!el) return;
    el.className = 'share-banner live-banner live-banner-error';
    el.innerHTML = '<span class="share-tag">live</span>This live thread did not load: ' +
      esc(message) + '. The rest of the page still works, and it will try again when the connection is back.';
    el.hidden = false;
    if (id && !liveRetryTimer) {
      liveRetryTimer = setTimeout(function () {
        liveRetryTimer = null;
        if (liveTokenFromHash() === id && !liveThreadById(id)) openLive(id);
      }, 15000);
    }
  }

  var liveRetryTimer = null;

  /* --------------------------------------------------------------- the UI */

  function renderLiveBanner(thread) {
    var el = document.getElementById('live-banner');
    if (!el) return;
    var t = thread || activeThread();
    var L = t && t.live;
    if (!L || !L.id) {
      el.hidden = true;
      el.innerHTML = '';
      el.className = 'share-banner live-banner';
      return;
    }
    var stateName = L.state || 'connecting';
    el.className = 'share-banner live-banner live-' + stateName;
    var html = '';
    if (stateName === 'offline') {
      html = '<span class="share-tag">offline</span><b>This thread is live, but the server cannot be reached.</b> ' +
        'Everything you add is kept in this browser and sent as soon as it is back.' +
        (L.error ? '<span class="share-missing">' + esc(L.error) + '</span>' : '');
    } else if (stateName === 'connecting') {
      html = '<span class="share-tag">live</span>Live thread <code>' + esc(L.id) + '</code>: connecting to the server, so you can already write.';
    } else {
      html = '<span class="share-tag">live</span>Live thread <code>' + esc(L.id) + '</code>. ' +
        'Anyone with the link sees a message or a cell as it is posted. ' +
        '<button type="button" class="link-btn" data-act="live-copy">Copy live link</button>';
    }
    el.innerHTML = html;
    el.hidden = false;
  }

  function liveStatusText() {
    var t = activeThread();
    var L = t && t.live;
    if (!L || !L.id) return '';
    var who = (L.people && Object.keys(L.people).length) ? Object.keys(L.people).map(function (k) { return L.people[k]; }).join(', ') : '';
    if (L.state === 'offline') return 'Offline. The thread is saved in this browser and will be sent when the server is back. ' + (L.error || '');
    if (L.state === 'connecting') return 'Connecting to the server. Your changes are kept here and will be sent.';
    return 'Live. Anyone with the link sees what you post as you post it' + (who ? '. In this thread: ' + who : '') + '.';
  }

  function buildLivePanel() {
    var t = activeThread();
    var L = t && t.live;
    var make = document.getElementById('live-make');
    var status = document.getElementById('live-status');
    var link = document.getElementById('live-link');
    var copy = document.getElementById('live-copy');
    var lead = document.getElementById('live-lead');
    if (!make || !status || !link) return;
    if (L && L.id) {
      make.hidden = true;
      if (lead) lead.hidden = true;
      link.hidden = false;
      link.value = liveUrl(L.id);
      copy.hidden = false;
      status.hidden = false;
      status.className = 'share-status' + (L.state === 'offline' ? ' share-long' : ' share-ok');
      status.textContent = liveStatusText();
    } else {
      make.hidden = false;
      make.disabled = !liveConfig();
      make.textContent = 'Make live';
      if (lead) lead.hidden = false;
      link.hidden = true;
      link.value = '';
      copy.hidden = true;
      status.hidden = true;
      status.textContent = '';
    }
  }

  function copyLiveLink() {
    var t = activeThread();
    if (!t || !t.live || !t.live.id) return;
    var url = liveUrl(t.live.id);
    function done(ok) {
      var status = document.getElementById('live-status');
      if (status) {
        status.hidden = false;
        status.textContent = (ok ? 'Live link copied. ' : 'The link is selected: press and hold and choose Copy. ') + url;
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(url).then(function () { return done(true); }, function () { return done(false); });
    }
    done(false);
    return Promise.resolve(false);
  }

  /* ----------------------------------------------------------------- wiring */

  document.addEventListener('click', function (e) {
    var target = e.target.closest('[data-thread],[data-act],#new-thread,#reset,#reply-cancel,#msg-send,#cell-add,#tab-thread,#tab-docs,#new-doc,#help-open,#help-close,#palette-close,.ptab,[data-insert],[data-latex],[data-plot-zoom],[data-plot-reset],#version-badge,#share-open,#share-close,#share-copy,#share-trim,#live-make,#live-copy');
    if (!target) return;

    if (target.id === 'share-open') { openShare(); return; }
    if (target.id === 'share-close') { closeShare(); return; }
    if (target.id === 'share-copy') { copyShareLink(); return; }
    if (target.id === 'share-trim') {
      shareState.dropDocs = true;
      buildSharePanel();
      return;
    }
    if (target.id === 'live-make') {
      var liveThread = activeThread();
      if (!liveThread) return;
      var liveBtn = target;
      liveBtn.disabled = true;
      liveBtn.textContent = 'Making it live...';
      rememberName((document.getElementById('share-name') || {}).value || myName());
      makeLive(liveThread).then(function (id) {
        liveBtn.disabled = false;
        buildLivePanel();
        buildSharePanel();
        return id;
      }).catch(function (err) {
        liveBtn.disabled = false;
        liveBtn.textContent = 'Make live';
        var st = document.getElementById('live-status');
        if (st) {
          st.hidden = false;
          st.className = 'share-status share-too-long';
          st.textContent = 'Could not make it live: ' + (err && err.message ? err.message : String(err)) +
            '. The thread is unchanged and still works here.';
        }
      });
      return;
    }
    if (target.id === 'live-copy') { copyLiveLink(); return; }
    if (target.hasAttribute('data-latex')) { copyLatex(target); return; }
    if (target.id === 'version-badge') {
      openHelp();
      var vsec = document.getElementById('help-version');
      if (vsec) vsec.scrollIntoView({ block: 'start' });
      return;
    }
    if (target.hasAttribute('data-plot-reset')) {
      var pReset = target.closest('.plot');
      if (pReset) resetPlot(pReset);
      return;
    }
    if (target.hasAttribute('data-plot-zoom')) {
      var pZoom = target.closest('.plot');
      if (pZoom) zoomPlot(pZoom, target.getAttribute('data-plot-zoom') === 'in' ? 1.6 : 1 / 1.6);
      return;
    }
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
      var picked = activeThread();
      var hash = picked && picked.live && picked.live.id ? LIVE_TAG + picked.live.id : '';
      if (String(location.hash || '') !== hash) {
        try {
          if (hash) history.replaceState(null, '', hash);
          else if (liveTokenFromHash()) history.replaceState(null, '', shareBase());
        } catch (err) { /* file:// */ }
      }
      if (picked && picked.live && picked.live.id) liveSubscribe(picked.live.id);
      else liveUnsubscribe();
      return;
    }
    var act = target.dataset.act;
    if (act === 'live-copy') { copyLiveLink(); return; }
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

  // A slider drag has to reach the cells, charts, documents and pins without
  // rebuilding the slider itself, or the drag would end where it started.
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('input[data-slider]')) setSlider(t.getAttribute('data-slider'), t.value);
  });

  document.addEventListener('pointerdown', onPlotPointerDown);
  document.addEventListener('pointermove', onPlotPointerMove);
  document.addEventListener('pointerup', function (e) {
    onPlotPointerUp(e);
    if (livePendingRender) {
      livePendingRender = false;
      render();
    }
  });
  document.addEventListener('pointercancel', onPlotPointerUp);
  document.addEventListener('wheel', onPlotWheel, { passive: false });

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
      if (thread.live) thread.live.titleAt = Date.now();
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

  var shareOverlay = document.getElementById('share-overlay');
  if (shareOverlay) {
    shareOverlay.addEventListener('click', function (e) {
      if (e.target === shareOverlay) closeShare();
    });
  }

  var shareNameInput = document.getElementById('share-name');
  if (shareNameInput) {
    shareNameInput.addEventListener('input', function () {
      rememberName(this.value.trim());
      if (shareState.timer) clearTimeout(shareState.timer);
      shareState.timer = setTimeout(buildSharePanel, 300);
      var lt = activeThread();
      if (lt && lt.live && lt.live.id) {
        lt.live.people = lt.live.people || {};
        adoptPerson(lt);
        if (this.value.trim()) lt.live.people[lt.live.me] = this.value.trim();
        save();
        renderLiveBanner();
        buildLivePanel();
      }
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var ov = document.getElementById('help-overlay');
    if (ov && !ov.hidden) { closeHelp(); return; }
    var sv = document.getElementById('share-overlay');
    if (sv && !sv.hidden) { closeShare(); return; }
    var pb = document.getElementById('palette');
    if (pb && !pb.hidden) togglePalette(false);
  });

  var badge = document.getElementById('version-badge');
  if (badge) {
    badge.textContent = 'v' + VERSION;
    badge.title = 'Labpad v' + VERSION + ' - what changed';
  }

  renderPalette('greek');
  render();
  // A link is opened once: the copy is kept in the page, and the fragment is
  // dropped so a reload does not make a second copy of it. A live id is kept in
  // the address bar instead, because the same id is the thread.
  function openFromHash() {
    var liveId = liveTokenFromHash();
    if (liveId) { openLive(liveId); return; }
    if (shareTokenFromHash()) openSharedLink();
  }
  openFromHash();
  window.addEventListener('hashchange', openFromHash);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') liveResume();
  });
  window.addEventListener('pageshow', function () { liveResume(); });
  window.addEventListener('focus', function () { liveResume(); });
  setInterval(liveWatch, 20000);
  window.addEventListener('online', function () {
    var t = activeThread();
    if (t && t.live && t.live.id) {
      liveSubscribe(t.live.id);
      if (t.live.dirty) liveSchedule(t.live.id, 200);
    }
    var pending = liveTokenFromHash();
    if (pending && !liveThreadById(pending)) openLive(pending);
  });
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
    latex: {
      expr: function (src) { return Latex.exprTex(src); },
      calc: function (expr, text) { return Latex.calcTex(expr, text); },
      plot: function (plot) { return Latex.plotTex(plot); },
      data: function (seg, info) { return Latex.dataTex(seg, info); },
      forCell: function (threadId, handle) {
        var t = threadById(threadId);
        var it = t ? itemById(t, handle) : null;
        if (!it || !it.cell) return '';
        return latexForResult(it.cell, computeCell(t, it.id));
      }
    },
    composer: {
      parse: parseMessage,
      evaluate: function (expr) { return evalComposerExpr(expr, activeThread()); },
      plot: function (expr) {
        var seg = parseMessage('/plot ' + expr)[0];
        return plotSamples(seg, activeThread());
      }
    },
    version: VERSION,
    changelog: CHANGELOG,
    slider: {
      parse: sliderSpec,
      of: sliderOf,
      set: function (id, v) { return setSlider(id, v); }
    },
    share: {
      encode: encodeShare,
      decode: decodeShare,
      build: function (thread, from) {
        var t = thread || activeThread();
        var who = from == null ? myName() : from;
        return encodeShare(t, who).then(function (token) {
          var url = shareBase() + SHARE_TAG + token;
          return {
            url: url,
            token: token,
            length: url.length,
            level: shareLevel(url.length),
            nameless: !String(who || '').trim(),
            breakdown: shareBreakdown(t)
          };
        });
      },
      importToken: function (token) { return decodeShare(token).then(importShared); },
      clean: shareClean,
      name: myName,
      limits: { comfy: SHARE_COMFY, max: SHARE_MAX, tag: SHARE_TAG }
    },
    plot: {
      view: plotView,
      geom: plotGeom,
      reset: resetPlot,
      zoom: zoomPlot,
      usesSlider: plotUsesSlider
    },
    live: {
      make: function (thread, opts) { return makeLive(thread || activeThread(), opts); },
      open: function (id) { return openLive(id); },
      current: function () {
        var t = activeThread();
        if (!t || !t.live || !t.live.id) return null;
        return {
          id: t.live.id,
          thread: t.id,
          url: liveUrl(t.live.id),
          state: t.live.state,
          dirty: !!t.live.dirty,
          base: t.live.base || '',
          people: t.live.people || {},
          me: t.live.me,
          messages: (t.messages || []).length,
          error: t.live.error || ''
        };
      },
      find: function (id) {
        var t = liveThreadById(id);
        return t ? t.id : null;
      },
      byId: function (id) { return liveThreadById(id); },
      flush: function (id) {
        var t = liveThreadById(id || (activeThread() && activeThread().live && activeThread().live.id));
        if (!t) return 'no live thread';
        if (livePushTimers[t.live.id]) { clearTimeout(livePushTimers[t.live.id]); livePushTimers[t.live.id] = null; }
        livePush(t.live.id);
        return 'pushing';
      },
      state: function (id) {
        var t = liveThreadById(id);
        return t ? t.live.state : 'none';
      },
      config: liveConfig,
      client: clientId,
      doc: function (id) { var t = liveThreadById(id); return t ? liveDoc(t) : null; },
      merge: mergeRemote,
      getRow: function (id) { return liveGetRow(liveConfig(), id); },
      url: liveUrl,
      tag: LIVE_TAG
    },
    refresh: function () { refreshLive(activeThread()); },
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
