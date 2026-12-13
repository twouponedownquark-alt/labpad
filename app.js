/* app.js - Labpad: threaded messages, LaTeX, and unit-aware cells.
 * State lives in memory and in localStorage. No backend, no accounts.
 */
(function () {
  'use strict';

  var STORE = 'labpad.v1';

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
            }
          ]
        },
        {
          id: 't2',
          title: 'Osmotic pressure in pascals, not atm',
          messages: [
            {
              id: 'o1', author: 'priya', at: '10:02',
              text: 'Sanity check before we trust the core facility\'s osmolality number. Our buffer is $100\\,\\mathrm{mM}$ salt and the bench is at $310\\,\\mathrm{K}$.',
              replies: []
            },
            { id: 'o2', author: 'priya', at: '10:03', cell: 'c = 100 mM', replies: [] },
            { id: 'o3', author: 'priya', at: '10:04', cell: 'R = 8.314 J/(mol K)', replies: [] },
            { id: 'o4', author: 'priya', at: '10:05', cell: 'T = 310 K', replies: [] },
            {
              id: 'o5', author: 'priya', at: '10:06', cell: 'Pi_osm = c * R * T',
              replies: [
                {
                  id: 'o6', author: 'arjun', at: '10:20',
                  text: 'About $2.5\\,\\mathrm{atm}$, which is the salt alone. The core reported $290\\,\\mathrm{mOsm}$ for the full medium, so that is not a contradiction: theirs includes everything else in the recipe.'
                }
              ]
            }
          ]
        },
        {
          id: 't3',
          title: 'How long does a protein take to cross an E. coli?',
          messages: [
            {
              id: 'd1', author: 'arjun', at: '11:15',
              text: 'Quick one for the intro: is diffusion ever the slow part in the cytoplasm?',
              replies: []
            },
            { id: 'd2', author: 'arjun', at: '11:16', cell: 'D = 10 µm^2/s', replies: [] },
            { id: 'd3', author: 'arjun', at: '11:17', cell: 'L = 1 µm', replies: [] },
            {
              id: 'd4', author: 'arjun', at: '11:18', cell: 't_cross = L^2 / (6 * D)',
              replies: [
                {
                  id: 'd5', author: 'priya', at: '11:34',
                  text: 'And a small metabolite is two orders of magnitude faster, around $500\\,\\mathrm{µm^2/s}$, so crossing is never the limit. Reactions are.'
                }
              ]
            }
          ]
        },
        {
          id: 't4',
          title: 'Why does my rate constant keep coming out in mol/s?',
          messages: [
            {
              id: 'e1', author: 'you', at: '12:05',
              text: 'I keep getting nonsense out of the Michaelis-Menten algebra. I think I am adding a velocity to a concentration somewhere. Trying it here so the tool tells me where.',
              replies: []
            },
            { id: 'e2', author: 'you', at: '12:06', cell: 'v_max = 1e-6 mol/(L s)', replies: [] },
            { id: 'e3', author: 'you', at: '12:07', cell: 'K_M = 50 µM', replies: [] },
            {
              id: 'e4', author: 'you', at: '12:08', cell: 'v_max + K_M',
              replies: [
                {
                  id: 'e5', author: 'priya', at: '12:14',
                  text: 'That red box is the point of the thing. It refuses instead of handing you a number with the wrong units, which is what a plain calculator does.'
                }
              ]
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

  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.threads) && parsed.threads.length) return parsed;
      }
    } catch (e) { /* fall through to seed */ }
    return seed();
  }

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function uid(prefix) {
    return (prefix || 'x') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function nowLabel() {
    var d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function activeThread() {
    for (var i = 0; i < state.threads.length; i++) if (state.threads[i].id === activeId) return state.threads[i];
    return null;
  }

  /* ------------------------------------------------------------- computing */

  // Every cell in a thread is evaluated in reading order, so a cell can use any
  // name defined above it. Editing one cell recomputes everything below it.
  function computeThread(thread) {
    var env = {};
    thread.messages.forEach(function (msg) {
      msg._res = msg.cell ? Units.evaluate(msg.cell, env) : null;
      (msg.replies || []).forEach(function (rep) {
        rep._res = rep.cell ? Units.evaluate(rep.cell, env) : null;
      });
    });
  }

  function envAfterThread(thread) {
    var env = {};
    thread.messages.forEach(function (msg) {
      if (msg.cell) Units.evaluate(msg.cell, env);
      (msg.replies || []).forEach(function (rep) {
        if (rep.cell) Units.evaluate(rep.cell, env);
      });
    });
    return env;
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

  function fmtPlain(s) {
    var out = esc(s);
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    return out;
  }

  function renderText(text) {
    var out = '';
    var re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
    var last = 0;
    var m;
    while ((m = re.exec(text)) !== null) {
      out += fmtPlain(text.slice(last, m.index));
      if (m[1] != null) out += '<div class="math-block">' + mathHtml(m[1], true) + '</div>';
      else out += '<span class="math-inline">' + mathHtml(m[2], false) + '</span>';
      last = re.lastIndex;
    }
    out += fmtPlain(text.slice(last));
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

  function cellHtml(item) {
    var res = item._res || { ok: false, error: 'not evaluated' };
    var cls = res.ok ? 'cell' : 'cell cell-err';
    var out = '<div class="' + cls + '" data-cell="' + esc(item.id) + '">';
    out += '<div class="cell-expr"><span class="cell-eq">=</span><code>' + esc(item.cell) + '</code>' +
      '<span class="cell-tools"><button type="button" data-act="edit-cell" data-id="' + esc(item.id) + '">edit</button></span></div>';
    if (res.ok) {
      out += '<div class="cell-out"><span class="arrow">→</span><span class="val">' + esc(res.text) + '</span></div>';
      if (res.base) out += '<div class="cell-base">SI base units: ' + esc(res.base) + '</div>';
    } else {
      out += '<div class="cell-out"><span class="arrow">→</span><span class="val">' + esc(res.error) + '</span></div>';
    }
    out += '</div>';
    return out;
  }

  function messageHtml(msg, isReply) {
    var cls = 'msg' + (msg.cell && !msg.text ? ' msg-cell' : '');
    var out = '<article class="' + cls + '" data-msg="' + esc(msg.id) + '">';
    out += avatar(msg.author);
    out += '<div class="msg-body">';
    out += head(msg.author, msg.at);
    if (msg.text) out += '<div class="msg-text">' + renderText(msg.text) + '</div>';
    if (msg.cell) out += cellHtml(msg);
    if (!isReply) {
      out += '<div class="msg-actions"><button type="button" data-act="reply" data-id="' + esc(msg.id) + '">Reply</button></div>';
    }
    if (msg.replies && msg.replies.length) {
      out += '<div class="replies">';
      msg.replies.forEach(function (rep) { out += messageHtml(rep, true); });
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
      html += '<li><button type="button" data-thread="' + esc(t.id) + '"' +
        (t.id === activeId ? ' class="active"' : '') + '>' +
        '<span class="t-title">' + esc(t.title) + '</span>' +
        '<span class="t-meta">' + msgs + ' message' + (msgs === 1 ? '' : 's') + ' · ' + cells + ' cell' + (cells === 1 ? '' : 's') + '</span>' +
        '</button></li>';
    });
    list.innerHTML = html;
  }

  function render(opts) {
    renderSidebar();
    var thread = activeThread();
    if (!thread) return;
    computeThread(thread);
    document.getElementById('thread-title').textContent = thread.title;

    var cells = 0;
    thread.messages.forEach(function (m) {
      if (m.cell) cells++;
      (m.replies || []).forEach(function (r) { if (r.cell) cells++; });
    });
    document.getElementById('thread-sub').textContent =
      thread.messages.length + ' message' + (thread.messages.length === 1 ? '' : 's') +
      ' · ' + cells + ' live cell' + (cells === 1 ? '' : 's') +
      ' · every cell sees the names defined above it';

    var box = document.getElementById('messages');
    var html = '';
    thread.messages.forEach(function (m) { html += messageHtml(m, false); });
    box.innerHTML = html;
    if (opts && opts.scrollEnd) box.scrollTop = box.scrollHeight;

    renderReplyBanner();
  }

  function renderReplyBanner() {
    var host = document.querySelector('.composer-msg');
    var existing = document.getElementById('reply-banner');
    if (existing) existing.remove();
    if (!replyTo) return;
    var banner = document.createElement('div');
    banner.id = 'reply-banner';
    banner.className = 'reply-banner';
    banner.innerHTML = '<span>Replying in a thread under that message</span>' +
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
      out.innerHTML = '<span class="hint">Type an expression with units. It evaluates as you type.</span>';
      return;
    }
    var env = thread ? envAfterThread(thread) : {};
    var res = Units.evaluate(raw, env);
    if (res.ok) {
      out.className = 'cell-preview';
      out.innerHTML = '<span class="val">→ ' + esc(res.text) + '</span>' +
        (res.base ? ' <span class="base">· SI base: ' + esc(res.base) + '</span>' : '');
    } else {
      out.className = 'cell-preview error';
      out.innerHTML = '→ ' + esc(res.error);
    }
  }

  /* --------------------------------------------------------------- actions */

  function addCell(expr, author) {
    var thread = activeThread();
    if (!thread || !expr.trim()) return;
    var msg = { id: uid('c'), author: author || 'you', at: nowLabel(), cell: expr.trim(), replies: [] };
    if (replyTo) {
      var parent = findMessage(thread, replyTo);
      if (parent) parent.replies.push(msg);
      else thread.messages.push(msg);
    } else {
      thread.messages.push(msg);
    }
    save();
    render({ scrollEnd: true });
  }

  function addMessage(text, author) {
    var thread = activeThread();
    if (!thread || !text.trim()) return;
    var msg = { id: uid('m'), author: author || 'you', at: nowLabel(), text: text.trim(), replies: [] };
    if (replyTo) {
      var parent = findMessage(thread, replyTo);
      if (parent) parent.replies.push(msg);
      else thread.messages.push(msg);
    } else {
      thread.messages.push(msg);
    }
    save();
    render({ scrollEnd: true });
  }

  function findMessage(thread, id) {
    for (var i = 0; i < thread.messages.length; i++) {
      var m = thread.messages[i];
      if (m.id === id) return m;
      for (var j = 0; j < (m.replies || []).length; j++) if (m.replies[j].id === id) return m.replies[j];
    }
    return null;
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

  /* ----------------------------------------------------------------- wiring */

  document.addEventListener('click', function (e) {
    var target = e.target.closest('[data-thread],[data-act],#new-thread,#reset,#reply-cancel,#msg-send,#cell-add');
    if (!target) return;

    if (target.id === 'new-thread') {
      var t = { id: uid('t'), title: 'New thread', messages: [] };
      state.threads.push(t);
      activeId = t.id;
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
      save();
      render();
      return;
    }
    if (target.id === 'reply-cancel') {
      replyTo = null;
      renderReplyBanner();
      return;
    }
    if (target.id === 'msg-send') {
      var text = document.getElementById('msg-input').value;
      if (!text.trim()) return;
      addMessage(text);
      document.getElementById('msg-input').value = '';
      replyTo = null;
      renderReplyBanner();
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
      render();
      return;
    }
    var act = target.dataset.act;
    if (act === 'reply') {
      replyTo = target.dataset.id;
      renderReplyBanner();
      document.getElementById('msg-input').focus();
    } else if (act === 'edit-cell') {
      startEditCell(target.dataset.id);
    } else if (act === 'save-cell') {
      var item = findMessage(activeThread(), target.dataset.id);
      var input = target.parentNode.parentNode.querySelector('input');
      if (item && input) { item.cell = input.value; save(); render(); }
    } else if (act === 'cancel-cell') {
      render();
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
    if ((e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      var text = this.value;
      if (!text.trim()) return;
      addMessage(text);
      this.value = '';
      replyTo = null;
      renderReplyBanner();
    }
  });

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

  render();
  window.Labpad = { state: state, render: render, seed: seed, setState: function (s) { state = s; activeId = s.threads[0].id; render(); } };
})();
