/* check.js - drive the Labpad page in headless Chrome over CDP.
 * Verifies rendering, math, unit evaluation, cell references, per-thread
 * documents, cross-thread results and the interactive paths, then writes the
 * screenshots. Run: node check.js  (needs Chrome at /usr/bin/google-chrome)
 *
 * Point it at the deployed site instead of the local file with:
 *   LABPAD_URL=https://... node check.js
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = '/usr/bin/google-chrome';
const PAGE = process.env.LABPAD_URL || ('file://' + path.resolve(__dirname, 'index.html'));
const OUT = __dirname;
const PORT = 9333;
const PROFILE = '/tmp/labpad-profile-' + Date.now();

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function getJSON(url) {
  const res = await fetch(url);
  return res.json();
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.onEvent = null;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (!msg.id && this.onEvent) this.onEvent(msg);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      awaitPromise: true,
      returnByValue: true
    });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  }
  async shot(file, fullPage = false) {
    let clip;
    if (fullPage) {
      const m = await this.send('Page.getLayoutMetrics');
      const size = m.cssContentSize || m.contentSize;
      clip = { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 };
    }
    const params = { format: 'png', captureBeyondViewport: fullPage };
    if (clip) params.clip = clip;
    const r = await this.send('Page.captureScreenshot', params);
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    '--disable-dev-shm-usage', '--allow-file-access-from-files',
    '--force-device-scale-factor=1',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--window-size=1440,1000',
    'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let chromeErr = '';
  chrome.stderr.on('data', d => { chromeErr += d.toString(); });

  try {
    let targets = null;
    for (let i = 0; i < 50; i++) {
      try { targets = await getJSON(`http://127.0.0.1:${PORT}/json/list`); break; }
      catch (e) { await sleep(200); }
    }
    if (!targets) throw new Error('chrome did not expose a debug port:\n' + chromeErr);
    const page = targets.find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2500);

    const checks = [];
    const check = (name, pass, detail) => checks.push({ name, pass: !!pass, detail });

    /* ---------------------------------------------------------- thread 1 */

    const boot = await cdp.evaluate(`
      return {
        title: document.title,
        threads: document.querySelectorAll('#thread-list button').length,
        messages: document.querySelectorAll('#messages .msg').length,
        cells: document.querySelectorAll('#messages .cell').length,
        katex: document.querySelectorAll('#messages .katex').length,
        fallback: document.querySelectorAll('#messages .tex-fallback').length,
        outputs: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent),
        errs: Array.from(document.querySelectorAll('#messages .cell-err .cell-out .val')).map(e => e.textContent),
        bases: Array.from(document.querySelectorAll('#messages .cell-base')).map(e => e.textContent),
        exprRefs: Array.from(document.querySelectorAll('#messages .cell-expr .ref')).map(e => e.textContent),
        pins: Array.from(document.querySelectorAll('#messages .pin')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
        named: Array.from(document.querySelectorAll('#messages .cell-named')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
        docCount: document.getElementById('doc-count').textContent,
        heading: document.querySelector('#thread-title').textContent,
        sub: document.querySelector('#thread-sub').textContent
      };
    `);
    check('page title', boot.title.includes('Labpad'), boot.title);
    check('twelve threads in the sidebar', boot.threads === 12, boot.threads + ' threads');
    check('thread 1 renders 17 message nodes and 12 cells', boot.messages === 17 && boot.cells === 12, boot.messages + ' msg nodes, ' + boot.cells + ' cells');
    check('KaTeX rendered math', boot.katex > 0 && boot.fallback === 0, boot.katex + ' katex nodes, ' + boot.fallback + ' fallbacks');
    check('kinesin ceiling = 10.38 pN', boot.outputs.some(o => o.includes('10.38 pN')), boot.outputs.join(' | '));
    check('kT = 4.28e-21 J', boot.outputs.some(o => o.includes('4.28e-21 J')), '');
    check('ATP in kT = 19.4', boot.outputs.some(o => o.includes('19.4')), '');
    check('efficiency = 0.6745', boot.outputs.some(o => o.includes('0.6745')), '');
    check('recalibrated step ceiling = 10.13 pN', boot.outputs.some(o => o.includes('10.13 pN')), boot.outputs.join(' | '));
    check('@m9 stays at 10.38 after step is redefined (253.1 fN gap)', boot.outputs.some(o => o.includes('253.1 fN')), boot.outputs.join(' | '));
    check('SI base line present', boot.bases.some(b => b.includes('kg·m')), boot.bases.slice(0, 2).join(' | '));
    check('cells show a @handle', boot.exprRefs.includes('@m9'), boot.exprRefs.join(' '));
    check('reply shows the value it was pinned to', boot.pins.some(p => p.includes('@m9') && p.includes('10.38 pN')), boot.pins.join(' | '));
    check('named result advertises @t1.F_ceiling', boot.named.some(n => n.includes('@t1.F_ceiling')), boot.named.slice(0, 2).join(' | '));
    check('thread 1 shows a document count', boot.docCount === '1', 'count ' + boot.docCount);
    check('thread heading', boot.heading.startsWith('Kinesin stall force'), boot.heading);
    check('thread subtitle', /live cell/.test(boot.sub), boot.sub);

    /* --------------------------------------------------------- composer */

    const preview = await cdp.evaluate(`
      const inp = document.getElementById('cell-input');
      inp.value = 'F_ceiling / 1 pN';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const out = document.getElementById('cell-preview');
      return { text: out.textContent, cls: out.className };
    `);
    check('live preview evaluates', /10\.38/.test(preview.text), preview.text);
    check('live preview not in error state', !preview.cls.includes('error'), preview.cls);

    const badPreview = await cdp.evaluate(`
      const inp = document.getElementById('cell-input');
      inp.value = '1 J + 1 K';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const out = document.getElementById('cell-preview');
      return { text: out.textContent, cls: out.className };
    `);
    check('preview flags dimension error', badPreview.cls.includes('error') && /cannot add/.test(badPreview.text), badPreview.text);

    // the @handle button fills the composer with a reference
    const refInsert = await cdp.evaluate(`
      const box = document.getElementById('cell-input');
      box.value = '';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      const btn = document.querySelector('#messages .cell[data-cell="m9"] .cell-ref');
      btn.click();
      await new Promise(r => setTimeout(r, 50));
      const inp = document.getElementById('cell-input');
      const after = inp.value;
      inp.value = after + ' / 1 pN';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const preview = document.getElementById('cell-preview').textContent;
      return { after, preview };
    `);
    check('@handle button inserts the reference', refInsert.after.trim() === '@m9', refInsert.after);
    check('typed reference evaluates in the composer', /10\.38/.test(refInsert.preview), refInsert.preview);

    const added = await cdp.evaluate(`
      document.getElementById('cell-add').click();
      await new Promise(r => setTimeout(r, 200));
      const cells = Array.from(document.querySelectorAll('#messages .cell'));
      const last = cells[cells.length - 1];
      return {
        count: cells.length,
        expr: last.querySelector('code').textContent,
        out: last.querySelector('.cell-out .val').textContent
      };
    `);
    check('added cell appears', added.count === 13, added.count + ' cells');
    check('added cell resolves its reference', /10\.38/.test(added.out), added.expr + ' -> ' + added.out);

    // reply to a cell: the banner previews the pin, the reply records it
    const replied = await cdp.evaluate(`
      const msg = document.querySelector('#messages [data-msg="m9"]');
      msg.querySelector('.msg-actions button[data-act="reply"]').click();
      await new Promise(r => setTimeout(r, 100));
      const banner = document.getElementById('reply-banner');
      const bannerText = banner ? banner.textContent.replace(/\\s+/g, ' ').trim() : '';
      const ta = document.getElementById('msg-input');
      ta.value = 'Pinning this reply to the ceiling cell, with $k_B T$ inline.';
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 200));
      const fresh = document.querySelector('#messages [data-msg="m9"]');
      const replies = Array.from(fresh.querySelectorAll('.replies .msg'));
      const last = replies[replies.length - 1];
      return {
        bannerText,
        replyCount: fresh.querySelectorAll('.replies .msg').length,
        pin: last.querySelector('.pin') ? last.querySelector('.pin').textContent.replace(/\\s+/g, ' ').trim() : '',
        text: last.querySelector('.msg-text').textContent,
        math: last.querySelectorAll('.katex').length
      };
    `);
    check('reply banner names the pinned cell and value', /@m9/.test(replied.bannerText) && /10\.38/.test(replied.bannerText), replied.bannerText);
    check('reply lands under its message', replied.replyCount === 4, replied.replyCount + ' replies');
    check('reply records the pin', /@m9/.test(replied.pin) && /10\.38/.test(replied.pin), replied.pin);
    check('math in reply rendered', replied.math > 0, replied.math + ' katex nodes');

    // editing a cell recomputes downstream
    const edit = await cdp.evaluate(`
      const before = Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent);
      const cell = document.querySelector('#messages [data-cell="m2"]');
      cell.querySelector('button[data-act="edit-cell"]').click();
      await new Promise(r => setTimeout(r, 100));
      const input = cell.querySelector('input');
      input.value = 'k_B = 1.380649e-23 J/K * 2';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      const after = Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent);
      return { before, after };
    `);
    check('editing a cell recomputes downstream', edit.after.some(v => v.includes('8.56e-21 J')), edit.after.slice(0, 4).join(' | '));

    // a reference that loops back on itself is refused, not hung
    const cycle = await cdp.evaluate(`
      window.confirm = () => true;
      document.getElementById('reset').click();
      await new Promise(r => setTimeout(r, 200));
      window.Labpad.getState().threads[0].messages.push({ id: 'm99', author: 'you', at: '10:01', cell: 'zz = @zz + 1', replies: [] });
      window.Labpad.render();
      await new Promise(r => setTimeout(r, 200));
      const errs = Array.from(document.querySelectorAll('#messages .cell-err .cell-out .val')).map(e => e.textContent);
      document.getElementById('reset').click();
      await new Promise(r => setTimeout(r, 200));
      return errs;
    `);
    check('circular reference is caught', cycle.some(e => /circular/.test(e)), JSON.stringify(cycle));

    /* ------------------------------------------------- other seeded threads */

    const perThread = [];
    for (let i = 1; i < 5; i++) {
      const info = await cdp.evaluate(`
        document.querySelectorAll('#thread-list button')[${i}].click();
        await new Promise(r => setTimeout(r, 200));
        return {
          title: document.querySelector('#thread-title').textContent,
          outputs: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent),
          errs: Array.from(document.querySelectorAll('#messages .cell-err .cell-out .val')).map(e => e.textContent),
          docCount: document.getElementById('doc-count').textContent
        };
      `);
      perThread.push(info);
    }
    const t2 = perThread[0], t3 = perThread[1], t4 = perThread[2], t5 = perThread[3];
    check('osmotic pressure = 257.7 kPa', t2.outputs.some(o => o.includes('257.7 kPa')), t2.outputs.join(' | '));
    check('buffer concentration reads 100 mM', t2.outputs.some(o => o.includes('100 mM')), '');
    check('diffusion constant reads 10 µm^2·s^-1', t3.outputs.some(o => o.includes('µm^2·s^-1')), t3.outputs.join(' | '));
    check('crossing time = 16.67 ms', t3.outputs.some(o => o.includes('16.67 ms')), t3.outputs.join(' | '));
    check('rate constant reads 1 µM·s^-1', t4.outputs.some(o => o.includes('µM·s^-1')), t4.outputs.join(' | '));
    check('dimension error shown in thread 4', t4.errs.some(e => e.includes('cannot add')), t4.errs.join(' | '));
    check('unknown reference shown in thread 4', t4.errs.some(e => /unknown cell "@nope"/.test(e)), t4.errs.join(' | '));
    check('thread 5 pulls the ceiling from thread 1', t5.outputs.some(o => o.includes('10.38 pN')), t5.outputs.join(' | '));
    check('thread 5 headroom = 1.483', t5.outputs.some(o => o.includes('1.483')), t5.outputs.join(' | '));
    check('thread 5 named ref @t1.step = 8.2 nm', t5.outputs.some(o => o.includes('8.2 nm')), t5.outputs.join(' | '));
    check('thread 5 handle ref @t1.m8 = 8 nm', t5.outputs.some(o => o === '8 nm'), t5.outputs.join(' | '));
    check('thread 5 has its own document', t5.docCount === '1', t5.docCount);

    /* ------------------------- measured values, model fits, solving, LaTeX */

    const t9 = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[8].click();
      await new Promise(r => setTimeout(r, 250));
      return {
        title: document.querySelector('#thread-title').textContent,
        outputs: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent),
        errs: Array.from(document.querySelectorAll('#messages .cell-err .cell-out .val, #messages .msg-eval.err .cell-out .val')).map(e => e.textContent),
        latexBtns: document.querySelectorAll('#messages [data-latex]').length
      };
    `);
    check('thread 9 is the error thread', /error/i.test(t9.title), t9.title);
    check('1.234(5) mm reads as a value with its error', t9.outputs.some(o => o.includes('1.234 ± 0.005 mm')), t9.outputs.join(' | '));
    check('a division carries the error through', t9.outputs.some(o => /574 ± 8 µm·s\^-1/.test(o)), t9.outputs.join(' | '));
    check('a conversion converts the error with the value', t9.outputs.some(o => /574 ± 8 µm\/s/.test(o)), t9.outputs.join(' | '));
    check('density and volume keep their errors', t9.outputs.some(o => /2\.70 ± 0\.02 g\/cm\^3/.test(o)) && t9.outputs.some(o => /1\.200 ± 0\.010 cm\^3/.test(o)), t9.outputs.join(' | '));
    check('a product of two measured values has its own error', t9.outputs.some(o => /3\.24 ± 0\.04 g/.test(o)), t9.outputs.join(' | '));
    check('an exponent with an error is refused', t9.errs.some(e => /an exponent with an error/.test(e)), t9.errs.join(' | '));
    check('an error without its unit is refused with the fix', t9.errs.some(e => /1\.23\(4\) m/.test(e)), t9.errs.join(' | '));
    check('every cell in the error thread carries a LaTeX button', t9.latexBtns >= 6, t9.latexBtns + ' buttons');

    const t10 = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[9].click();
      await new Promise(r => setTimeout(r, 350));
      const lines = Array.from(document.querySelectorAll('#messages .data-line')).map(e => e.textContent);
      return {
        title: document.querySelector('#thread-title').textContent,
        caps: Array.from(document.querySelectorAll('#messages .data-cap')).map(e => e.textContent),
        lines,
        curves: document.querySelectorAll('#messages .data-curve').length,
        svgs: document.querySelectorAll('#messages .data-svg').length,
        errs: Array.from(document.querySelectorAll('#messages .data-err')).map(e => e.textContent.replace(/\\s+/g, ' ').trim())
      };
    `);
    check('thread 10 is the fitting thread', /fits that are not straight lines/.test(t10.title), t10.title);
    check('an exponential fit is recognised', t10.caps.some(c => /\/fit exp/.test(c)) && t10.lines.some(l => /exponential fit/.test(l)), t10.caps.join(' | '));
    check('every exponential parameter comes with its error', t10.lines.some(l => /A = 1\.200 ± 0\.012 V/.test(l) && /τ = 3\.5 ± 0\.1 µs/.test(l) && /C = 0\.039 ± 0\.012 V/.test(l)), t10.lines.filter(l => /A = /.test(l)).join(' | '));
    check('the exponential fit reports r²', t10.lines.some(l => /r² = 0\.9995/.test(l)), t10.lines.filter(l => /r²/.test(l)).join(' | '));
    check('a gaussian fit gives four parameters with errors', t10.lines.some(l => /A = 2\.95 ± 0\.04 pA/.test(l) && /μ = 400\.297 ± 0\.008 nm/.test(l) && /σ = 0\.596 ± 0\.011 nm/.test(l) && /C = 0\.22 ± 0\.03 pA/.test(l)), t10.lines.filter(l => /μ = /.test(l)).join(' | '));
    check('a power law gives its exponent with an error', t10.lines.some(l => /b = -1\.408 ± 0\.012/.test(l)) && t10.lines.some(l => /A = 1\.708 ± 0\.009 N·mm\^1\.408/.test(l)), t10.lines.filter(l => /b = /.test(l)).join(' | '));
    check('each model fit is drawn as a curve', t10.curves >= 3 && t10.svgs >= 3, t10.curves + ' curves, ' + t10.svgs + ' charts');
    check('no fit block is in an error state', t10.errs.length === 0, t10.errs.join(' | '));

    const fitPost = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      const post = async (text) => {
        ta.value = text;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('msg-send').click();
        await new Promise(r => setTimeout(r, 300));
        const msgs = document.querySelectorAll('#messages .msg');
        return msgs[msgs.length - 1];
      };
      const ok = await post('0 s, 100 mV\\n1 s, 61 mV\\n2 s, 37 mV\\n3 s, 23 mV\\n4 s, 15 mV\\n/fit exp');
      const okText = Array.from(ok.querySelectorAll('.data-line')).map(e => e.textContent).join(' | ');
      const okCap = ok.querySelector('.data-cap') ? ok.querySelector('.data-cap').textContent : '';
      const strayText = Array.from(ok.querySelectorAll('.msg-text')).map(e => e.textContent).join(' ');
      const bad = await post('1, 2\\n2, 3\\n3, 4\\n/fit wobble');
      const badText = bad.textContent.replace(/\\s+/g, ' ').trim();
      const oneCol = await post('1\\n2\\n3\\n/fit exp');
      const oneColText = oneCol.textContent.replace(/\\s+/g, ' ').trim();
      const noData = await post('/fit exp');
      const noDataText = noData.textContent.replace(/\\s+/g, ' ').trim();
      return { okText, okCap, strayText, badText, oneColText, noDataText };
    `);
    check('a typed /fit exp fits the column above it', /exponential fit/.test(fitPost.okText) && /\/fit exp/.test(fitPost.okCap), fitPost.okCap + ' :: ' + fitPost.okText.slice(0, 120));
    check('the /fit line does not become prose', !/\/fit/.test(fitPost.strayText), fitPost.strayText.slice(0, 120));
    check('an unknown fit model is refused by name', /is not a model this box fits/.test(fitPost.badText), fitPost.badText.slice(0, 140));
    check('a fit on one column says what it needs', /needs two columns/.test(fitPost.oneColText), fitPost.oneColText.slice(0, 140));
    check('a /fit with no numbers above it says where it goes', /goes on the line after the numbers/.test(fitPost.noDataText), fitPost.noDataText.slice(0, 140));

    const t11 = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[10].click();
      await new Promise(r => setTimeout(r, 300));
      return {
        title: document.querySelector('#thread-title').textContent,
        outputs: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent),
        extras: Array.from(document.querySelectorAll('#messages .cell-extra')).map(e => e.textContent),
        errs: Array.from(document.querySelectorAll('#messages .cell-err .cell-out .val')).map(e => e.textContent),
        latex: Array.from(document.querySelectorAll('#messages .cell [data-latex]')).map(b => b.getAttribute('data-latex'))
      };
    `);
    check('thread 11 is the solving thread', /Solving/.test(t11.title), t11.title);
    check('a quadratic with units is solved to both roots', t11.outputs.some(o => /x = -4\.472 mm, 4\.472 mm/.test(o)), t11.outputs.join(' | '));
    check('the exact route is named', t11.extras.some(e => /route: exact: a quadratic/.test(e)), t11.extras.join(' | ').slice(0, 200));
    check('the roots are checked against the equation', t11.extras.some(e => /check: f\(/.test(e)), t11.extras.filter(e => /check:/.test(e)).join(' | ').slice(0, 160));
    check('an equation with no formula is solved numerically and says so', t11.outputs.some(o => /x = 2\.408/.test(o)) && t11.extras.some(e => /route: numerical/.test(e)), t11.outputs.join(' | '));
    check('a cubic is solved numerically', t11.outputs.some(o => /x = 2\.095/.test(o)), t11.outputs.join(' | '));
    check('a solved equation exports as LaTeX', t11.latex.some(l => /x = -4\.472\\ \\mathrm\{mm\},\\ 4\.472\\ \\mathrm\{mm\}/.test(l)), t11.latex.join(' | ').slice(0, 200));

    const solveComposer = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      const out = document.getElementById('msg-preview');
      const set = (v) => { ta.value = v; ta.dispatchEvent(new Event('input', { bubbles: true })); return { text: out.textContent.replace(/\\s+/g, ' ').trim(), cls: out.className }; };
      const plain = set('= solve(x^2 - 3*x + 2 = 0, x)');
      const complex = set('= solve(x^2 + 1 = 0, x)');
      const wrongVar = set('= solve(x^2 = 4, t)');
      const noVar = set('= solve(2 = 2, x)');
      const unitClash = set('= solve(x^2 = 4 m^2, x)');
      set('');
      return { plain, complex, wrongVar, noVar, unitClash };
    `);
    check('solve works from the message box', /x = 1, 2/.test(solveComposer.plain.text) && !solveComposer.plain.cls.includes('error'), solveComposer.plain.text.slice(0, 120));
    check('no real roots are reported as a pair', /no real roots/.test(solveComposer.complex.text) && /0 ± 1i/.test(solveComposer.complex.text), solveComposer.complex.text.slice(0, 120));
    check('the wrong variable is named in the error', /does not depend on t|not defined here/.test(solveComposer.wrongVar.text) && solveComposer.wrongVar.cls.includes('error'), solveComposer.wrongVar.text.slice(0, 160));
    check('an equation with no variable is refused', /nothing to solve for/.test(solveComposer.noVar.text), solveComposer.noVar.text.slice(0, 140));
    check('an equation with clashing units still solves', /x = -2 m, 2 m/.test(solveComposer.unitClash.text), solveComposer.unitClash.text.slice(0, 140));

    const latexOut = await cdp.evaluate(`
      const calc = window.Labpad.latex.expr('1.23(4) m / 0.50(1) s');
      const val = window.Labpad.latex.calc('F_ceiling = dG_molecule / step', '10.38 pN');
      document.querySelectorAll('#thread-list button')[5].click();
      await new Promise(r => setTimeout(r, 300));
      const plot = document.querySelector('#messages .plot [data-latex]');
      const plotTex = plot ? plot.getAttribute('data-latex') : '';
      document.querySelectorAll('#thread-list button')[9].click();
      await new Promise(r => setTimeout(r, 350));
      const dataBtn = document.querySelector('#messages .data [data-latex]');
      const dataTex = dataBtn ? dataBtn.getAttribute('data-latex') : '';
      document.querySelectorAll('#thread-list button')[10].click();
      await new Promise(r => setTimeout(r, 300));
      const fitBlock = window.Labpad.latex.forCell('t11', 'm3');
      return { calc, val, fitBlock, plotTex, dataTex };
    `);
    check('an expression exports as real LaTeX', /\\frac\{1\.23 \\pm 0\.04\\,\\mathrm\{m\}\}\{0\.500 \\pm 0\.010\\,\\mathrm\{s\}\}/.test(latexOut.calc), latexOut.calc);
    check('a calculation exports its formula and its value', /F_\{\\mathrm\{ceiling\}\}.*=.*10\.38\\ \\mathrm\{pN\}/.test(latexOut.val), latexOut.val);
    check('a chart exports as a pgfplots axis', /\\begin\{axis\}/.test(latexOut.plotTex) && /\\addplot/.test(latexOut.plotTex) && /domain=0:8/.test(latexOut.plotTex), latexOut.plotTex.split('\n').slice(0, 4).join(' / '));
    check('a data block exports as a table with its fit', /\\begin\{tabular\}/.test(latexOut.dataTex) && /\\exp\\left/.test(latexOut.dataTex), latexOut.dataTex.split('\n').slice(0, 3).join(' / '));
    check('a solved equation exports as display math', /\\begin\{equation\*\}/.test(latexOut.fitBlock) && /4\.472/.test(latexOut.fitBlock), latexOut.fitBlock.replace(/\n/g, ' ').slice(0, 140));

    const copyPath = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[10].click();
      await new Promise(r => setTimeout(r, 250));
      const btn = document.querySelector('#messages .cell [data-latex]');
      const before = btn.textContent;
      btn.click();
      await new Promise(r => setTimeout(r, 250));
      const after = btn.textContent;
      await new Promise(r => setTimeout(r, 1400));
      return { before, after, restored: btn.textContent, cls: btn.className };
    `);
    check('the LaTeX button responds to a click', copyPath.before === 'LaTeX' && (copyPath.after === 'Copied' || copyPath.after === 'LaTeX'), copyPath.before + ' -> ' + copyPath.after);

    const helpNew = await cdp.evaluate(`
      document.getElementById('help-open').click();
      await new Promise(r => setTimeout(r, 200));
      const body = document.getElementById('help-body');
      const text = body.textContent.replace(/\\s+/g, ' ');
      const rows = body.querySelectorAll('tr').length;
      const titles = Array.from(body.querySelectorAll('h3')).map(h => h.textContent);
      document.getElementById('help-close').click();
      return { text, rows, titles };
    `);
    check('the help panel documents the new commands', helpNew.rows >= 45 && /1\.234\(5\)/.test(helpNew.text) && /\/fit exp/.test(helpNew.text) && /solve\(/.test(helpNew.text) && /LaTeX on any block/.test(helpNew.text), helpNew.rows + ' rows');
    check('the help panel has a section per new feature', ['Measured values and their errors', 'Fitting a model', 'Solving', 'LaTeX out'].every(t => helpNew.titles.includes(t)), helpNew.titles.join(' | '));


    /* ------------------------------------------------------------- documents */

    await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[0].click();
      await new Promise(r => setTimeout(r, 150));
      document.getElementById('tab-docs').click();
      await new Promise(r => setTimeout(r, 200));
      return true;
    `);
    const docsView = await cdp.evaluate(`
      const panel = document.getElementById('docs-panel');
      const body = document.querySelector('.doc .doc-body');
      return {
        panelVisible: !panel.hidden && getComputedStyle(panel).display !== 'none',
        messagesHidden: getComputedStyle(document.getElementById('messages')).display === 'none',
        tabActive: document.getElementById('tab-docs').classList.contains('active'),
        title: document.querySelector('.doc h3') ? document.querySelector('.doc h3').textContent : '',
        text: body ? body.textContent.replace(/\\s+/g, ' ').trim() : '',
        live: body ? Array.from(body.querySelectorAll('.ref-live')).map(e => e.textContent) : [],
        katex: body ? body.querySelectorAll('.katex').length : 0
      };
    `);
    check('documents tab shows the panel', docsView.panelVisible && docsView.messagesHidden && docsView.tabActive, JSON.stringify([docsView.panelVisible, docsView.messagesHidden, docsView.tabActive]));
    check('seeded document has its title', /Methods: the stall force paragraph/.test(docsView.title), docsView.title);
    check('document shows live cell values', ['10.38 pN', '0.6745', '10.13 pN', '253.1 fN'].every(v => docsView.live.includes(v)), docsView.live.join(' | '));
    check('document renders math', docsView.katex > 0, docsView.katex + ' katex nodes');

    // create a document through the UI
    const created = await cdp.evaluate(`
      document.getElementById('new-doc').click();
      await new Promise(r => setTimeout(r, 200));
      const title = document.querySelector('.doc-title-input');
      const body = document.querySelector('.doc-body-input');
      const editorOpen = !!title && !!body;
      title.value = 'Reagent check';
      body.value = 'Buffer salt load: @m5 at $310\\\\,\\\\mathrm{K}$.';
      document.querySelector('button[data-act="save-doc"]').click();
      await new Promise(r => setTimeout(r, 200));
      const cards = Array.from(document.querySelectorAll('.doc'));
      const last = cards[cards.length - 1];
      return {
        editorOpen,
        count: cards.length,
        title: last.querySelector('h3').textContent,
        live: Array.from(last.querySelectorAll('.ref-live')).map(e => e.textContent),
        docCount: document.getElementById('doc-count').textContent
      };
    `);
    check('new document opens an editor', created.editorOpen, '');
    check('saved document appears', created.count === 2 && created.title === 'Reagent check', created.count + ' docs, ' + created.title);
    check('new document resolves its own reference', created.live.some(v => v.includes('50 kJ·mol^-1')), created.live.join(' | '));
    check('document count updates', created.docCount === '2', created.docCount);

    // it survives a reload
    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2200);
    const afterReload = await cdp.evaluate(`
      document.getElementById('tab-docs').click();
      await new Promise(r => setTimeout(r, 200));
      return {
        titles: Array.from(document.querySelectorAll('.doc h3')).map(e => e.textContent),
        count: document.getElementById('doc-count').textContent
      };
    `);
    check('document survives a reload', afterReload.titles.includes('Reagent check') && afterReload.count === '2', afterReload.titles.join(' | '));

    // edit it
    const edited = await cdp.evaluate(`
      const cards = Array.from(document.querySelectorAll('.doc'));
      const target = cards.find(c => c.querySelector('h3').textContent === 'Reagent check');
      target.querySelector('button[data-act="edit-doc"]').click();
      await new Promise(r => setTimeout(r, 150));
      const body = document.querySelector('.doc-body-input');
      const prefilled = body.value;
      body.value = 'Edited: salt load is @m5 and the step is @m8.';
      document.querySelector('button[data-act="save-doc"]').click();
      await new Promise(r => setTimeout(r, 200));
      const again = Array.from(document.querySelectorAll('.doc')).find(c => c.querySelector('h3').textContent === 'Reagent check');
      return {
        prefilled,
        text: again.querySelector('.doc-body').textContent.replace(/\\s+/g, ' ').trim(),
        live: Array.from(again.querySelectorAll('.ref-live')).map(e => e.textContent)
      };
    `);
    check('editing a document loads its text', /Buffer salt load/.test(edited.prefilled), edited.prefilled.slice(0, 60));
    check('edited document shows the new text', /Edited: salt load/.test(edited.text), edited.text.slice(0, 80));
    check('edited document re-resolves references', edited.live.some(v => v.includes('8 nm')), edited.live.join(' | '));

    // delete it, and check the delete survives a reload
    const deleted = await cdp.evaluate(`
      window.confirm = () => true;
      const cards = Array.from(document.querySelectorAll('.doc'));
      const target = cards.find(c => c.querySelector('h3').textContent === 'Reagent check');
      target.querySelector('button[data-act="delete-doc"]').click();
      await new Promise(r => setTimeout(r, 200));
      return {
        titles: Array.from(document.querySelectorAll('.doc h3')).map(e => e.textContent),
        count: document.getElementById('doc-count').textContent
      };
    `);
    check('document deletes', !deleted.titles.includes('Reagent check') && deleted.count === '1', deleted.titles.join(' | '));
    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2200);
    const afterDeleteReload = await cdp.evaluate(`
      document.getElementById('tab-docs').click();
      await new Promise(r => setTimeout(r, 200));
      return Array.from(document.querySelectorAll('.doc h3')).map(e => e.textContent);
    `);
    check('delete survives a reload', !afterDeleteReload.includes('Reagent check'), afterDeleteReload.join(' | '));

    /* -------------------------------------------------------- the message box */

    const composerPreview = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[0].click();
      await new Promise(r => setTimeout(r, 200));
      const ta = document.getElementById('msg-input');
      const out = document.getElementById('msg-preview');
      const set = (v) => { ta.value = v; ta.dispatchEvent(new Event('input', { bubbles: true })); return { text: out.textContent.replace(/\\s+/g, ' ').trim(), cls: out.className }; };
      const idle = set('');
      const kT = set('= kB * 310 K');
      const conv = set('= 5 eV -> J');
      const bad = set('= 5 eV -> m');
      const unknown = set('= zz_bogus * 1 J');
      const plain = set('just a sentence about $k_B T$');
      set('');
      return { idle: idle.text, kT, conv, bad, unknown, plain: plain.text, plainCls: plain.cls };
    `);
    check('composer hint names the syntax', /work something out/.test(composerPreview.idle) && /plot/.test(composerPreview.idle) && /sentence/.test(composerPreview.idle), composerPreview.idle.slice(0, 90));
    check('composer evaluates kB*310 K live', /4\.28e-21 J/.test(composerPreview.kT.text) && !composerPreview.kT.cls.includes('error'), composerPreview.kT.text);
    check('composer converts 5 eV -> J live', /8\.01\de-19 J/.test(composerPreview.conv.text), composerPreview.conv.text);
    check('composer refuses a conversion with the wrong dimensions', composerPreview.bad.cls.includes('error') && /cannot convert/.test(composerPreview.bad.text), composerPreview.bad.text);
    check('composer refuses an unknown name', composerPreview.unknown.cls.includes('error') && /unknown name/.test(composerPreview.unknown.text), composerPreview.unknown.text);
    check('plain prose is not evaluated', composerPreview.plain === '' && !composerPreview.plainCls.includes('error'), JSON.stringify([composerPreview.plain, composerPreview.plainCls]));

    const posted = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      const before = document.querySelectorAll('#messages .msg').length;
      ta.value = '= 5 eV -> J';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 250));
      const msgs = document.querySelectorAll('#messages .msg');
      const last = msgs[msgs.length - 1];
      const block = last.querySelector('.msg-eval');
      return {
        before,
        after: msgs.length,
        cleared: ta.value,
        expr: block ? block.querySelector('code').textContent : '',
        eq: block ? (block.querySelector('.cell-eq') ? block.querySelector('.cell-eq').textContent : '') : '',
        val: block ? block.querySelector('.cell-out .val').textContent : '',
        cls: block ? block.className : 'no block'
      };
    `);
    check('a posted calculation becomes a message', posted.after === posted.before + 1 && /8\.011e-19 J/.test(posted.val), posted.val);
    check('the post keeps the expression it came from', posted.expr.trim() === '5 eV -> J' && posted.eq === '=', posted.expr + ' | eq ' + posted.eq);
    check('the composer clears after posting', posted.cleared === '' && !posted.cls.includes('err'), JSON.stringify(posted.cleared));

    const plotPreview = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      const out = document.getElementById('msg-preview');
      const set = (v) => { ta.value = v; ta.dispatchEvent(new Event('input', { bubbles: true })); return out; };
      const ok = set('/plot sin(x) x 0..6.28');
      const path = ok.querySelector('.plot-curve');
      const got = {
        svg: !!ok.querySelector('svg'),
        points: path ? (path.getAttribute('d').match(/[ML]/g) || []).length : 0,
        ticks: Array.from(ok.querySelectorAll('.plot-tick')).map(t => t.textContent),
        grid: ok.querySelectorAll('.plot-grid').length
      };
      set('/plot sin(x) x 5..1');
      const badText = out.textContent.replace(/\\s+/g, ' ').trim();
      const badCls = out.className;
      set('/plot sin(x)');
      const malformedText = out.textContent.replace(/\\s+/g, ' ').trim();
      set('/plot 1 J + x x 0..1');
      const unitErr = out.textContent.replace(/\\s+/g, ' ').trim();
      set('');
      return {
        svg: got.svg, points: got.points, ticks: got.ticks, grid: got.grid,
        badText, badCls, malformedText, unitErr
      };
    `);
    check('plot preview draws a curve', plotPreview.svg && plotPreview.points > 100, plotPreview.points + ' path points');
    check('plot draws axes and ticks', plotPreview.ticks.length >= 8 && plotPreview.grid >= 8, plotPreview.ticks.join(' ') + ' | ' + plotPreview.grid + ' grid lines');
    check('plot refuses a backwards range', plotPreview.badCls.includes('error') && /low to high/.test(plotPreview.badText), plotPreview.badText);
    check('plot refuses a missing range', /needs a range/.test(plotPreview.malformedText), plotPreview.malformedText);
    check('plot refuses an expression whose units change with x', /cannot add/.test(plotPreview.unitErr), plotPreview.unitErr);

    const postedPlot = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      ta.value = '/plot sin(x) x 0..6.2832';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 300));
      const blocks = Array.from(document.querySelectorAll('#messages .msg .plot'));
      const last = blocks[blocks.length - 1];
      const st = window.Labpad.getState().threads[0];
      const msg = st.messages[st.messages.length - 1];
      const pts = msg.plot ? msg.plot.samples : [];
      const at = (xv) => { let best = null; pts.forEach(p => { if (p[1] !== null && (best === null || Math.abs(p[0] - xv) < Math.abs(best[0] - xv))) best = p; }); return best ? best[1] : null; };
      return {
        blocks: blocks.length,
        svg: last ? !!last.querySelector('svg') : false,
        points: last ? (last.querySelector('.plot-curve').getAttribute('d').match(/[ML]/g) || []).length : 0,
        n: pts.length,
        y0: at(0), yhalf: at(Math.PI / 2), ypi: at(Math.PI),
        ticks: last ? Array.from(last.querySelectorAll('.plot-tick')).map(t => t.textContent) : []
      };
    `);
    check('a posted plot renders inline', postedPlot.svg && postedPlot.points > 100, postedPlot.points + ' path points');
    check('a posted plot keeps its samples', postedPlot.n === 161, postedPlot.n + ' samples');
    check('the drawn curve is sin(x)', Math.abs(postedPlot.y0) < 1e-9 && Math.abs(postedPlot.yhalf - 1) < 2e-3 && Math.abs(postedPlot.ypi) < 1e-3, JSON.stringify([postedPlot.y0, postedPlot.yhalf, postedPlot.ypi]));

    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2200);
    const afterPostReload = await cdp.evaluate(`
      const evs = Array.from(document.querySelectorAll('#messages .msg-eval'));
      const plots = Array.from(document.querySelectorAll('#messages .msg .plot'));
      const last = evs[evs.length - 1];
      return {
        evals: evs.length,
        val: last ? last.querySelector('.cell-out .val').textContent : '',
        plots: plots.length,
        plotPoints: plots.length ? (plots[plots.length - 1].querySelector('.plot-curve').getAttribute('d').match(/[ML]/g) || []).length : 0
      };
    `);
    check('a posted calculation survives a reload', /8\.011e-19 J/.test(afterPostReload.val), afterPostReload.val);
    check('a posted plot survives a reload', afterPostReload.plots >= 1 && afterPostReload.plotPoints > 100, afterPostReload.plots + ' plots, ' + afterPostReload.plotPoints + ' points');

    /* -------------------------------------------- constants in the cell box */

    const consts = await cdp.evaluate(`
      const inp = document.getElementById('cell-input');
      const out = document.getElementById('cell-preview');
      const set = (v) => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); return out.textContent.replace(/\\s+/g, ' ').trim(); };
      const r = { kB: set('kB'), hbar: set('hbar'), e: set('e'), me: set('me'), NA: set('NA'), c: set('c -> m/s'), conv: set('5 eV -> J'), bad: set('zz_bogus') };
      set('');
      return r;
    `);
    check('kB and hbar resolve in the cell box', /1\.381e-23 J.K\^-1/.test(consts.kB) && /1\.055e-34 J.s/.test(consts.hbar), consts.kB + ' | ' + consts.hbar);
    check('e, me and NA resolve in the cell box', /1\.602e-19 C/.test(consts.e) && /9\.109e-31 kg/.test(consts.me) && /6\.022e23 mol\^-1/.test(consts.NA), [consts.e, consts.me, consts.NA].join(' | '));
    check('c converts to m/s in the cell box', /2\.998e8 m\/s/.test(consts.c), consts.c);
    check('5 eV -> J in the cell box', /8\.011e-19 J/.test(consts.conv), consts.conv);
    check('an unknown constant is an error, not a number', /unknown name/.test(consts.bad), consts.bad);

    /* ------------------------------------------- the seeded composer thread */

    const seededBox = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[5].click();
      await new Promise(r => setTimeout(r, 300));
      const blocks = Array.from(document.querySelectorAll('#messages .plot'));
      const chart = blocks[0];
      const st = window.Labpad.getState().threads[5];
      const plotMsg = st.messages.find(m => m.plot || (m.parts || []).some(p => p.type === 'plot'));
      const plotPart = plotMsg ? (plotMsg.plot || (plotMsg.parts || []).find(p => p.type === 'plot')) : null;
      const honest = st.messages.filter(m => m.eval && m.eval.ok).map(m => {
        const now = window.Labpad.composer.evaluate(m.eval.expr);
        return { expr: m.eval.expr, stored: m.eval.text, now: now.ok ? now.text : 'ERR ' + now.error };
      });
      return {
        title: document.querySelector('#thread-title').textContent,
        blocks: blocks.length,
        unit: chart && chart.querySelector('.plot-unit') ? chart.querySelector('.plot-unit').textContent : '',
        cap: chart ? chart.querySelector('.plot-cap').textContent.replace(/\\s+/g, ' ').trim() : '',
        y0: plotPart && plotPart.samples ? plotPart.samples[0][1] : null,
        evals: Array.from(document.querySelectorAll('#messages .msg-eval')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
        honest
      };
    `);
    check('seeded composer thread exists', /message box/.test(seededBox.title), seededBox.title);
    check('seeded chart is drawn with its unit', seededBox.blocks >= 1 && /pN/.test(seededBox.unit), seededBox.unit + ' | ' + seededBox.cap);
    check('seeded chart starts at the kinesin ceiling (10.38 pN)', seededBox.y0 !== null && Math.abs(seededBox.y0 - 1.038e-11) / 1.038e-11 < 0.01, String(seededBox.y0));
    check('seeded thread shows evaluated posts', seededBox.evals.some(e => /4\.28e-21 J/.test(e)) && seededBox.evals.some(e => /8\.011e-19 J/.test(e)), seededBox.evals.join(' | '));
    check('seeded thread shows the refused conversion', seededBox.evals.some(e => /cannot convert J to "m"/.test(e)), seededBox.evals.join(' | '));
    check('seeded posts agree with a fresh evaluation', seededBox.honest.length >= 2 && seededBox.honest.every(r => r.stored === r.now), JSON.stringify(seededBox.honest));

    /* ---------------------------------------- a plot inside a sentence */

    const sentencePlot = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[0].click();
      await new Promise(r => setTimeout(r, 200));
      const ta = document.getElementById('msg-input');
      const out = document.getElementById('msg-preview');
      ta.value = '/plot cos(x) x 0..6.28 this graph is the what we want';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      const preview = {
        svg: !!out.querySelector('svg'),
        points: out.querySelector('.plot-curve') ? (out.querySelector('.plot-curve').getAttribute('d').match(/[ML]/g) || []).length : 0,
        text: out.textContent.replace(/\\s+/g, ' ').trim(),
        cls: out.className
      };
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 350));
      const msgs = Array.from(document.querySelectorAll('#messages .msg'));
      const last = msgs[msgs.length - 1];
      const st = window.Labpad.getState().threads[0];
      const posted = st.messages[st.messages.length - 1];
      const plotPart = (posted.parts || []).find(p => p.type === 'plot');
      const pts = plotPart && plotPart.samples ? plotPart.samples : [];
      const at = (xv) => { let best = null; pts.forEach(p => { if (p[1] !== null && (best === null || Math.abs(p[0] - xv) < Math.abs(best[0] - xv))) best = p; }); return best ? best[1] : null; };
      return {
        preview,
        parts: (posted.parts || []).map(p => p.type),
        chart: !!last.querySelector('.plot svg'),
        texts: Array.from(last.querySelectorAll('.msg-text')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
        order: Array.from(last.querySelectorAll('.msg-text, .plot')).map(e => e.classList.contains('plot') ? 'plot' : 'text'),
        y0: at(0), ypi: at(Math.PI), samples: pts.length
      };
    `);
    check('his sentence charts in the preview', sentencePlot.preview.svg && sentencePlot.preview.points > 100 && !sentencePlot.preview.cls.includes('error'), sentencePlot.preview.text.slice(0, 80));
    check('the command is read out of the sentence', sentencePlot.parts.join(',') === 'plot,text', sentencePlot.parts.join(','));
    check('the trailing words survive as text', sentencePlot.texts.some(t => /this graph is the what we want/.test(t)), sentencePlot.texts.join(' | '));
    check('the chart sits where the command was', sentencePlot.order.join(',') === 'plot,text', sentencePlot.order.join(','));
    check('the curve posted from a sentence is cos(x)', Math.abs(sentencePlot.y0 - 1) < 2e-3 && Math.abs(sentencePlot.ypi + 1) < 2e-3, JSON.stringify([sentencePlot.y0, sentencePlot.ypi]));

    const leadPlot = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      const out = document.getElementById('msg-preview');
      ta.value = 'Before the chart /plot exp(-x/2) x 0..8 and after it, then a second one /plot sin(x) x 0..3.14 the end.';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 250));
      const svgs = out.querySelectorAll('svg').length;
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 350));
      const msgs = Array.from(document.querySelectorAll('#messages .msg'));
      const last = msgs[msgs.length - 1];
      const seq = Array.from(last.querySelectorAll('.msg-text, .plot')).map(e => e.classList.contains('plot') ? 'plot' : e.textContent.replace(/\\s+/g, ' ').trim());
      return { svgs, seq };
    `);
    check('a sentence can carry two charts', leadPlot.svgs === 2, leadPlot.svgs + ' charts in the preview');
    check('prose and charts keep their order', leadPlot.seq.length === 5 && /^Before the chart/.test(leadPlot.seq[0]) && leadPlot.seq[1] === 'plot' && /^and after it/.test(leadPlot.seq[2]) && leadPlot.seq[3] === 'plot' && /the end/.test(leadPlot.seq[4]), JSON.stringify(leadPlot.seq).slice(0, 320));

    const proseEval = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      const out = document.getElementById('msg-preview');
      ta.value = '= 5 eV -> J is the number we want';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      const alone = { text: out.textContent.replace(/\\s+/g, ' ').trim(), cls: out.className };
      ta.value = 'The conversion gives\\n= 5 eV -> J\\nand that is the number to quote.';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      const mixed = { lines: out.querySelectorAll('.pv-line').length, text: out.textContent.replace(/\\s+/g, ' ').trim(), cls: out.className };
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 350));
      const msgs = Array.from(document.querySelectorAll('#messages .msg'));
      const last = msgs[msgs.length - 1];
      const seq = Array.from(last.querySelectorAll('.msg-text, .msg-eval')).map(e => e.classList.contains('msg-eval') ? 'eval' : 'text');
      return { alone, mixed, seq };
    `);
    check('prose glued to a calculation says what it expected', proseEval.alone.cls.includes('error') && /whole line/.test(proseEval.alone.text), proseEval.alone.text.slice(0, 200));
    check('that error is not silently posted as a number', !/8\.0\de-19/.test(proseEval.alone.text), proseEval.alone.text.slice(0, 120));
    check('a multi-line message mixes prose and a calculation', proseEval.mixed.lines === 1 && /8\.011e-19 J/.test(proseEval.mixed.text) && proseEval.seq.join(',') === 'text,eval,text', proseEval.seq.join(',') + ' | ' + proseEval.mixed.text.slice(0, 80));

    /* ------------------------------------------------------------ screenshots */

    const shot = {};
    const gotoThread = async (i, scrollTo, composer) => {
      await cdp.evaluate(`
        document.getElementById('tab-thread').click();
        document.querySelectorAll('#thread-list button')[${i}].click();
        await new Promise(r => setTimeout(r, 250));
        const box = document.getElementById('messages');
        ${scrollTo ? `
        const el = document.querySelector('${scrollTo}');
        if (el) box.scrollTop = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 10;
        ` : 'box.scrollTop = 0;'}
        const inp = document.getElementById('cell-input');
        inp.value = ${JSON.stringify(composer || '')};
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      `);
      await sleep(350);
    };

    await gotoThread(0, '[data-msg="m9"]', '@m9 / 1 pN');
    shot.main = await cdp.shot(path.join(OUT, 'screenshot.png'));

    await cdp.evaluate(`
      document.getElementById('tab-docs').click();
      await new Promise(r => setTimeout(r, 250));
      return true;
    `);
    await sleep(300);
    shot.docs = await cdp.shot(path.join(OUT, 'docs.png'));

    await gotoThread(4, '[data-msg="m4"]', '@t1.m9 / 1 pN');
    shot.cross = await cdp.shot(path.join(OUT, 'cross-thread.png'));

    await gotoThread(3, '[data-msg="m4"]', 'v_max / K_M');
    shot.err = await cdp.shot(path.join(OUT, 'units-error.png'));

    await cdp.evaluate(`
      document.getElementById('tab-thread').click();
      document.querySelectorAll('#thread-list button')[5].click();
      await new Promise(r => setTimeout(r, 250));
      const box = document.getElementById('messages');
      const el = document.querySelector('[data-msg="m5"]');
      if (el) box.scrollTop = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 10;
      const cellInp = document.getElementById('cell-input');
      cellInp.value = '';
      cellInp.dispatchEvent(new Event('input', { bubbles: true }));
      const ta = document.getElementById('msg-input');
      ta.value = '= kB * 310 K';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      return true;
    `);
    await sleep(350);
    shot.composer = await cdp.shot(path.join(OUT, 'composer.png'));

    /* ------------------------------------------------ matrices and calculus */

    const mx = await cdp.evaluate(`
      const ev = (e) => { const r = window.Labpad.composer.evaluate(e); return { ok: r.ok, text: r.text, error: r.error, extras: r.extras || [] }; };
      return {
        det: ev('det([[1,2],[3,4]])'),
        det3: ev('det([[6,1,1],[4,-2,5],[2,8,7]])'),
        eig: ev('eig([[2,1],[1,2]])'),
        eigComplex: ev('eig([[0,-1],[1,0]])'),
        eigUnits: ev('eig([[2 N/m, 0 N/m],[0 N/m, 5 N/m]])'),
        eigTooBig: ev('eig([[1,2,3,4],[5,6,7,8],[9,10,11,12],[1,1,1,1]])'),
        detRect: ev('det([[1,2,3],[4,5,6]])'),
        detMixed: ev('det([[1 J,2],[3,4]])'),
        matrix: ev('[[1,2],[3,4]]'),
        matrixBadRow: ev('[[1,2],[3]]'),
        vector: ev('[3,4]'),
        diff: ev('diff(3*x^2 + 2*x, x)'),
        diffAt: ev('diff(x^2, x, 3)'),
        diffWrongVar: ev('diff(x^2, t)'),
        diffBoth: ev('diff(x^x, x)'),
        intDef: ev('int(sin(x), x, 0, pi)'),
        intSym: ev('int(cos(x), x)'),
        intNone: ev('int(sqrt(x), x)'),
        intBadLimits: ev('int(x, x, 0 m, 1 s)'),
        plain: ev('5 eV -> J'),
        matrixUnits: ev('[[1 J, 2 J],[3 J, 4 J]]')
      };
    `);
    check('det of [[1,2],[3,4]] is -2', mx.det.ok && mx.det.text === '-2', mx.det.text || mx.det.error);
    check('det of a 3 by 3 is -306', mx.det3.ok && mx.det3.text === '-306', mx.det3.text || mx.det3.error);
    check('eig of [[2,1],[1,2]] is 1 and 3', mx.eig.ok && /^1, 3$/.test(mx.eig.text), mx.eig.text || mx.eig.error);
    check('a complex pair is reported, not hidden', mx.eigComplex.ok && /0 . 1i/.test(mx.eigComplex.text), mx.eigComplex.text || mx.eigComplex.error);
    check('eigenvalues keep the units of the matrix', mx.eigUnits.ok && /N.m\^-1/.test(mx.eigUnits.text), mx.eigUnits.text || mx.eigUnits.error);
    check('a 4 by 4 non-symmetric matrix is refused, with the limit named', !mx.eigTooBig.ok && /up to 3 by 3/.test(mx.eigTooBig.error), mx.eigTooBig.error);
    check('det of a rectangle is refused', !mx.detRect.ok && /square matrix/.test(mx.detRect.error), mx.detRect.error);
    check('a determinant whose terms disagree in units is refused', !mx.detMixed.ok && /cannot subtract/.test(mx.detMixed.error), mx.detMixed.error);
    check('a matrix literal is a value with a determinant and eigenvalues', mx.matrix.ok && /2.2 matrix/.test(mx.matrix.text) && mx.matrix.extras.some(e => /det = -2/.test(e)) && mx.matrix.extras.some(e => /eigenvalues/.test(e)), JSON.stringify(mx.matrix.extras));
    check('a ragged matrix says which row is wrong', !mx.matrixBadRow.ok && /same count in every row/.test(mx.matrixBadRow.error), mx.matrixBadRow.error);
    check('a vector reports its length', mx.vector.ok && mx.vector.extras.some(e => /5/.test(e) && /v/.test(e)), JSON.stringify(mx.vector.extras));
    check('a matrix of energies still has a determinant', mx.matrixUnits.ok && mx.matrixUnits.extras.some(e => /det =/.test(e)), JSON.stringify(mx.matrixUnits.extras));
    check('diff gives an exact formula', mx.diff.ok && mx.diff.text === '6*x + 2', mx.diff.text || mx.diff.error);
    check('diff at a point gives the slope', mx.diffAt.ok && mx.diffAt.text === '6', mx.diffAt.text || mx.diffAt.error);
    check('the wrong variable is named, not silently zero', !mx.diffWrongVar.ok && /depends on t/.test(mx.diffWrongVar.error), mx.diffWrongVar.error);
    check('x^x is refused with the rewrite to use', !mx.diffBoth.ok && /both the base and the exponent/.test(mx.diffBoth.error), mx.diffBoth.error);
    check('a definite integral is right (sin over 0..pi)', mx.intDef.ok && mx.intDef.text === '2', mx.intDef.text || mx.intDef.error);
    check('an antiderivative comes back with + C', mx.intSym.ok && /sin\(x\) \+ C/.test(mx.intSym.text), mx.intSym.text || mx.intSym.error);
    check('an integral with no closed form says so and asks for limits', !mx.intNone.ok && /no closed form/.test(mx.intNone.error), mx.intNone.error);
    check('limits with different units are refused', !mx.intBadLimits.ok && /same units/.test(mx.intBadLimits.error), mx.intBadLimits.error);
    check('the ordinary evaluator is untouched by all this', mx.plain.ok && mx.plain.text === '8.011e-19 J', mx.plain.text || mx.plain.error);

    /* ---------------------------------------------- the two new seeded threads */

    const t7 = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[6].click();
      await new Promise(r => setTimeout(r, 400));
      return {
        title: document.querySelector('#thread-title').textContent,
        drawn: document.querySelectorAll('#messages .cell-drawn .katex').length,
        outs: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent),
        extras: Array.from(document.querySelectorAll('#messages .cell-extra')).map(e => e.textContent),
        pins: Array.from(document.querySelectorAll('#messages .pin')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1
      };
    `);
    check('the matrix thread renders a drawn matrix', /Coupled oscillators/.test(t7.title) && t7.drawn >= 1, t7.title + ' | ' + t7.drawn + ' drawn');
    check('the drawn matrix carries its determinant and eigenvalues', t7.extras.some(e => /det =/.test(e)) && t7.extras.some(e => /eigenvalues/.test(e)), t7.extras.join(' | ').slice(0, 160));
    check('eigenvalues of the dynamical matrix are 1e13 and 3e13 s^-2', t7.outs.some(v => /1e13 s\^-2/.test(v)) && t7.outs.some(v => /3e13 s\^-2/.test(v)), t7.outs.join(' | '));
    check('the two mode frequencies are 503.3 kHz and 871.7 kHz', t7.outs.some(v => /503\.3 kHz/.test(v)) && t7.outs.some(v => /871\.7 kHz/.test(v)), t7.outs.join(' | '));
    check('a reply pinned to a mode frequency keeps that number', t7.pins.some(p => /@m8/.test(p) && /871\.7 kHz/.test(p)), t7.pins.join(' | '));
    check('the matrix thread does not scroll sideways', !t7.overflow, String(t7.overflow));

    const t8 = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[7].click();
      await new Promise(r => setTimeout(r, 400));
      const blocks = Array.from(document.querySelectorAll('#messages .data'));
      return {
        title: document.querySelector('#thread-title').textContent,
        blocks: blocks.length,
        lines: blocks.map(b => Array.from(b.querySelectorAll('.data-line')).map(e => e.textContent)),
        dots: blocks.map(b => b.querySelectorAll('.data-dot').length),
        fits: blocks.map(b => b.querySelectorAll('.data-fit').length),
        errs: Array.from(document.querySelectorAll('#messages .data-err')).length
      };
    `);
    check('the data thread shows two data blocks', /Trap stiffness/.test(t8.title) && t8.blocks === 2 && t8.errs === 0, t8.blocks + ' blocks, ' + t8.errs + ' errors');
    check('a pasted column gives mean, spread, sem, median and range', t8.lines[0].join(' ').includes('mean 42') && /sd 1\.65/.test(t8.lines[0].join(' ')) && /sem/.test(t8.lines[0].join(' ')) && /median/.test(t8.lines[0].join(' ')), t8.lines[0].join(' | ').slice(0, 200));
    check('one column is drawn against its row number', t8.dots[0] === 5 && t8.fits[0] === 0, t8.dots[0] + ' dots, ' + t8.fits[0] + ' fit lines');
    check('two columns get a line through them', t8.dots[1] === 5 && t8.fits[1] === 1, t8.dots[1] + ' dots, ' + t8.fits[1] + ' fit lines');
    check('the fit reports slope, intercept and r squared in the columns own units', /b = 3 .* per .m/.test(t8.lines[1][4]) && /a = 38\.48/.test(t8.lines[1][4]) && /r. = 0\.99/.test(t8.lines[1][4]), String(t8.lines[1][4]).slice(0, 240));

    /* ------------------------------------- pasting numbers, calculus in the box */

    const dataPaste = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[5].click();
      await new Promise(r => setTimeout(r, 250));
      const ta = document.getElementById('msg-input');
      const pv = document.getElementById('msg-preview');
      const before = document.querySelectorAll('#messages .msg').length;
      ta.value = 'Five repeats of the trap stiffness, in pN/nm:\\n0.0412 pN/nm\\n0.0441 pN/nm\\n0.0398 pN/nm\\n0.0430 pN/nm\\n0.0419 pN/nm';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 250));
      const preview = {
        blocks: pv.querySelectorAll('.data').length,
        lines: Array.from(pv.querySelectorAll('.data-line')).map(e => e.textContent).join(' | '),
        dots: pv.querySelectorAll('.data-dot').length
      };
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 400));
      const msgs = Array.from(document.querySelectorAll('#messages .msg'));
      const last = msgs[msgs.length - 1];
      const posted = {
        added: msgs.length - before,
        blocks: last.querySelectorAll('.data').length,
        dots: last.querySelectorAll('.data-dot').length,
        lines: Array.from(last.querySelectorAll('.data-line')).map(e => e.textContent).join(' | '),
        text: (last.querySelector('.msg-text') || {}).textContent || ''
      };
      ta.value = '0.5, 1.0\\n1.0, 1.4';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      const twoLines = pv.querySelectorAll('.data').length;
      ta.value = 'a mixed column:\\n0.0412 pN/nm\\n0.0441 J\\n0.0398 pN/nm';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 250));
      const mixed = {
        err: pv.querySelectorAll('.data-err').length,
        msg: (pv.querySelector('.data-msg') || {}).textContent || '',
        cls: pv.className
      };
      ta.value = '';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return { preview: preview, posted: posted, twoLines: twoLines, mixed: mixed };
    `);
    check('a pasted column previews as a data block with its mean', dataPaste.preview.blocks === 1 && /mean 42/.test(dataPaste.preview.lines) && dataPaste.preview.dots === 5, dataPaste.preview.lines.slice(0, 160));
    check('posting keeps the data block, drawn', dataPaste.posted.added === 1 && dataPaste.posted.blocks === 1 && dataPaste.posted.dots === 5, JSON.stringify(dataPaste.posted).slice(0, 200));
    check('the words above the column stay words', /Five repeats of the trap stiffness/.test(dataPaste.posted.text), dataPaste.posted.text.slice(0, 80));
    check('two numeric lines are prose, not a data block', dataPaste.twoLines === 0, String(dataPaste.twoLines));
    check('a column that mixes units is refused, loudly', dataPaste.mixed.err === 1 && /same units/.test(dataPaste.mixed.msg), dataPaste.mixed.msg);

    const calcBox = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      const pv = document.getElementById('msg-preview');
      const before = document.querySelectorAll('#messages .msg').length;
      ta.value = '= diff(0.5 * k_spring * x^2, x, 0.02 m)';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 250));
      const preview = pv.textContent.replace(/\\s+/g, ' ').trim();
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 350));
      const msgs = Array.from(document.querySelectorAll('#messages .msg'));
      const last = msgs[msgs.length - 1];
      const out = {
        preview: preview,
        added: msgs.length - before,
        val: (last.querySelector('.cell-out .val') || {}).textContent || '',
        extra: Array.from(last.querySelectorAll('.cell-extra')).map(e => e.textContent).join(' | '),
        expr: (last.querySelector('.cell-expr code') || {}).textContent || ''
      };
      ta.value = '= int(k_spring * x, x, 0 m, 0.02 m)';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      out.intPreview = pv.textContent.replace(/\\s+/g, ' ').trim();
      ta.value = '= int(sqrt(x), x)';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      out.intErr = pv.textContent.replace(/\\s+/g, ' ').trim();
      out.intErrCls = pv.className;
      ta.value = '';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return out;
    `);
    check('the box differentiates a thread value live', /200 mN/.test(calcBox.preview), calcBox.preview.slice(0, 120));
    check('a posted derivative keeps its value and the formula it came from', calcBox.added === 1 && /200 mN/.test(calcBox.val) && /d\/dx of 0\.5 \* k_spring \* x\^2/.test(calcBox.extra), calcBox.val + ' | ' + calcBox.extra.slice(0, 140));
    check('the posted calculation keeps the expression it was typed as', /diff\(0\.5 \* k_spring \* x\^2, x, 0\.02 m\)/.test(calcBox.expr), calcBox.expr);
    check('an integral of a thread value is 2 mJ', /2 mJ/.test(calcBox.intPreview), calcBox.intPreview.slice(0, 120));
    check('an integral with no closed form is an error in the preview, not a number', /no closed form/.test(calcBox.intErr) && /error/.test(calcBox.intErrCls), calcBox.intErr.slice(0, 140));

    // the data block and the calculation survive a reload
    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2200);
    const afterData = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[5].click();
      await new Promise(r => setTimeout(r, 350));
      return {
        blocks: document.querySelectorAll('#messages .data').length,
        dots: document.querySelectorAll('#messages .data-dot').length,
        evals: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent),
        extras: Array.from(document.querySelectorAll('#messages .cell-extra')).map(e => e.textContent)
      };
    `);
    check('a posted data block survives a reload', afterData.blocks >= 1 && afterData.dots >= 5, afterData.blocks + ' blocks, ' + afterData.dots + ' dots');
    check('a posted derivative survives a reload with its formula', afterData.evals.some(v => /200 mN/.test(v)) && afterData.extras.some(e => /d\/dx of/.test(e)), afterData.extras.join(' | ').slice(0, 160));

    /* --------------------------------------------------- the palette and help */

    const palette = await cdp.evaluate(`
      const btn = document.querySelector('.palette-btn');
      const box = document.getElementById('palette');
      const out = {};
      out.closedAtStart = box.hidden;
      btn.click();
      await new Promise(r => setTimeout(r, 150));
      out.opened = !box.hidden;
      out.expanded = btn.getAttribute('aria-expanded');
      out.greekKeys = document.querySelectorAll('#palette-keys button').length;
      out.note = (document.getElementById('palette-note') || {}).textContent || '';
      document.querySelectorAll('.ptab')[2].click();
      await new Promise(r => setTimeout(r, 120));
      out.unitKeys = Array.from(document.querySelectorAll('#palette-keys button')).map(b => b.dataset.insert);
      const inp = document.getElementById('cell-input');
      inp.focus();
      inp.value = '10 ';
      inp.setSelectionRange(3, 3);
      const pn = Array.from(document.querySelectorAll('#palette-keys button')).find(b => b.dataset.insert === 'pN');
      pn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      pn.click();
      await new Promise(r => setTimeout(r, 150));
      out.cellAfter = inp.value;
      out.lastBox = window.Labpad.debug.lastBox();
      out.cellPreview = document.getElementById('cell-preview').textContent.replace(/\\s+/g, ' ').trim();
      document.querySelectorAll('.ptab')[0].click();
      await new Promise(r => setTimeout(r, 120));
      const ta = document.getElementById('msg-input');
      ta.focus();
      ta.value = 'the coupling is ';
      ta.setSelectionRange(ta.value.length, ta.value.length);
      const lam = Array.from(document.querySelectorAll('#palette-keys button')).find(b => b.dataset.insert === 'λ');
      lam.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      lam.click();
      await new Promise(r => setTimeout(r, 150));
      out.msgAfter = ta.value;
      out.stillOpen = !box.hidden;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise(r => setTimeout(r, 150));
      out.closedByEscape = box.hidden;
      out.expandedAfter = btn.getAttribute('aria-expanded');
      document.querySelectorAll('.ptab')[3].click();
      document.querySelector('.palette-btn').click();
      await new Promise(r => setTimeout(r, 120));
      const fn = Array.from(document.querySelectorAll('#palette-keys button')).find(b => b.dataset.insert === 'sqrt(');
      ta.value = '';
      ta.focus();
      fn.click();
      await new Promise(r => setTimeout(r, 120));
      out.fnAfter = ta.value;
      out.caret = ta.selectionStart;
      document.querySelector('.palette-btn').click();
      ta.value = '';
      inp.value = '';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      return out;
    `);
    check('the palette opens from the box', palette.closedAtStart && palette.opened && palette.expanded === 'true', JSON.stringify([palette.closedAtStart, palette.opened, palette.expanded]));
    check('the greek group offers letters, with a note about names', palette.greekKeys >= 20 && /ordinary names/.test(palette.note), palette.greekKeys + ' keys');
    check('the units group offers real units', ['nm', 'pN', 'kJ/mol', 'eV', 'µM', 'kHz'].every(u => palette.unitKeys.includes(u)), palette.unitKeys.join(' ').slice(0, 120));
    check('a key inserts at the caret of the cell box', palette.cellAfter === '10 pN' && /10 pN/.test(palette.cellPreview), palette.cellAfter + ' -> ' + palette.cellPreview + ' | box ' + palette.lastBox);
    check('a key inserts at the caret of the message box', palette.msgAfter === 'the coupling is λ', palette.msgAfter);
    check('escape closes the palette', palette.closedByEscape && palette.expandedAfter === 'false', JSON.stringify([palette.closedByEscape, palette.expandedAfter]));
    check('a function key leaves the caret inside its bracket', palette.fnAfter === 'sqrt(' && palette.caret === 4, palette.fnAfter + ' caret ' + palette.caret);

    const help = await cdp.evaluate(`
      const overlay = document.getElementById('help-overlay');
      const out = { closedAtStart: overlay.hidden };
      document.getElementById('help-open').click();
      await new Promise(r => setTimeout(r, 200));
      out.opened = !overlay.hidden;
      const text = document.getElementById('help-body').textContent;
      out.sections = document.querySelectorAll('#help-body h3').length;
      out.rows = document.querySelectorAll('#help-body tr').length;
      out.has = ['/plot', 'diff(', 'int(', 'det(', 'eig(', 'kB', '@m9', '->', 'three or more lines', 'r squared'].map(k => text.indexOf(k) >= 0);
      out.links = Array.from(document.querySelectorAll('.help-foot a')).map(a => a.getAttribute('href'));
      out.overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      document.getElementById('help-close').click();
      await new Promise(r => setTimeout(r, 150));
      out.closed = overlay.hidden;
      const before = document.querySelectorAll('#messages .msg').length;
      const ta = document.getElementById('msg-input');
      ta.value = '/help';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 150));
      out.helpPreview = document.getElementById('msg-preview').textContent.replace(/\\s+/g, ' ').trim();
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 250));
      out.openedByCommand = !overlay.hidden;
      out.posted = document.querySelectorAll('#messages .msg').length - before;
      out.composerCleared = ta.value;
      document.getElementById('help-close').click();
      return out;
    `);
    check('the help panel opens from the button and closes', help.closedAtStart && help.opened && help.closed, JSON.stringify([help.closedAtStart, help.opened, help.closed]));
    check('the help panel lists every command family', help.sections >= 6 && help.rows >= 25 && help.has.every(Boolean), help.sections + ' sections, ' + help.rows + ' rows, missing: ' + help.has.map((h, i) => h ? '' : i).join(','));
    check('the help panel links the written docs', help.links.some(h => /docs\/chatbox\.md/.test(h)) && help.links.some(h => /docs\/design\.md/.test(h)), help.links.join(' '));
    check('the help panel does not scroll the page sideways', !help.overflow, String(help.overflow));
    check('/help opens the panel instead of posting', /not posted/.test(help.helpPreview) && help.openedByCommand && help.posted === 0 && help.composerCleared === '', JSON.stringify([help.openedByCommand, help.posted, help.composerCleared]));

    /* ------------------------------------------------------- v5: the slider */

    const slider = await cdp.evaluate(`
      const r = {};
      document.querySelectorAll('#thread-list button')[11].click();
      await new Promise(z => setTimeout(z, 350));
      r.title = document.querySelector('#thread-title').textContent;
      r.sliders = document.querySelectorAll('#messages input[type=range]').length;
      r.range = Array.from(document.querySelectorAll('#messages .slider-range')).map(e => e.textContent);
      r.exprs = Array.from(document.querySelectorAll('#messages .cell-slider .cell-expr code')).map(e => e.textContent);
      r.outs = Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent);
      const input = document.querySelector('#messages input[data-slider="m2"]');
      r.min = input.min;
      r.max = input.max;
      r.ticksBefore = Array.from(document.querySelectorAll('#messages .plot-tick')).map(e => e.textContent);
      input.value = 400;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(z => setTimeout(z, 220));
      r.afterOuts = Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent);
      r.afterExpr = document.querySelector('#messages .cell[data-cell="m2"] .cell-expr code').textContent;
      r.afterLabel = document.querySelector('#messages .cell[data-cell="m2"] .slider-val').textContent;
      r.ticksAfter = Array.from(document.querySelectorAll('#messages .plot-tick')).map(e => e.textContent);
      r.saved = JSON.parse(localStorage.getItem('labpad.v7')).threads.find(t => t.id === 't12').messages.find(m => m.id === 'm2').sliderPos;
      return r;
    `);
    check('thread 12 is the slider thread', /Drag the trap stiffness/.test(slider.title), slider.title);
    check('two sliders render, each with its range', slider.sliders === 2 && slider.range.join(' ') === '50..500 \u00b5N/m 10..100 nm', JSON.stringify(slider.range));
    check('a slider cell shows the value on the handle, not the number typed', slider.exprs[0] === 'k_trap = 200 \u00b5N/m' && slider.exprs[1] === 'x_pull = 40 nm', JSON.stringify(slider.exprs));
    check('the slider range becomes the input range', slider.min === '50' && slider.max === '500', slider.min + '..' + slider.max);
    check('the seeded cells read the seeded handle positions', slider.outs.includes('8 pN') && slider.outs.includes('0.7708'), JSON.stringify(slider.outs));
    check('dragging the slider recomputes the cell below it', slider.afterOuts.includes('16 pN') && slider.afterOuts.includes('1.542'), JSON.stringify(slider.afterOuts));
    check('the expression line and the label follow the handle', slider.afterExpr === 'k_trap = 400 \u00b5N/m' && slider.afterLabel === '400 \u00b5N/m', slider.afterExpr + ' / ' + slider.afterLabel);
    check('the chart is redrawn from the moved value', slider.ticksBefore.slice(5).join(' ') === '0 6.667 13.33 20' && slider.ticksAfter.slice(5).join(' ') === '0 13.33 26.67 40', slider.ticksBefore.slice(5).join(' ') + ' -> ' + slider.ticksAfter.slice(5).join(' '));
    check('the handle position is written to the saved state', Math.abs(slider.saved - 400) < 1e-6, String(slider.saved));
    shot.slider = await cdp.shot(path.join(OUT, 'slider.png'));

    const sliderDoc = await cdp.evaluate(`
      document.getElementById('tab-docs').click();
      await new Promise(z => setTimeout(z, 250));
      const text = document.querySelector('.doc-body').textContent.replace(/\\s+/g, ' ').trim();
      document.getElementById('tab-thread').click();
      await new Promise(z => setTimeout(z, 200));
      return { text: text };
    `);
    check('the document in the thread quotes the moved value', /16 pN/.test(sliderDoc.text) && /1\.542/.test(sliderDoc.text), sliderDoc.text.slice(0, 220));

    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2300);
    const sliderKept = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[11].click();
      await new Promise(z => setTimeout(z, 350));
      return {
        input: document.querySelector('#messages input[data-slider="m2"]').value,
        label: document.querySelector('#messages .cell[data-cell="m2"] .slider-val').textContent,
        out: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent)
      };
    `);
    check('the handle stays where it was left after a reload', sliderKept.input === '400' && sliderKept.label === '400 \u00b5N/m' && sliderKept.out.includes('16 pN'), JSON.stringify(sliderKept));

    const crossSlider = await cdp.evaluate(`
      const add = async (expr) => {
        document.getElementById('cell-input').value = expr;
        document.getElementById('cell-add').click();
        await new Promise(z => setTimeout(z, 300));
        const cells = document.querySelectorAll('#messages .cell');
        const last = cells[cells.length - 1];
        return (last.querySelector('.cell-out .val') || {}).textContent || '';
      };
      document.querySelectorAll('#thread-list button')[0].click();
      await new Promise(z => setTimeout(z, 300));
      const before = await add('probe_v5 = @t12.F_pull');
      document.querySelectorAll('#thread-list button')[11].click();
      await new Promise(z => setTimeout(z, 300));
      const input = document.querySelector('#messages input[data-slider="m2"]');
      input.value = 250;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(z => setTimeout(z, 200));
      document.querySelectorAll('#thread-list button')[0].click();
      await new Promise(z => setTimeout(z, 300));
      const cells = Array.from(document.querySelectorAll('#messages .cell'));
      const mine = cells.find(c => /probe_v5/.test(c.textContent));
      return { before: before, after: mine ? mine.querySelector('.cell-out .val').textContent : 'none' };
    `);
    check('a cell in another thread follows the slider', crossSlider.before === '16 pN' && /^10(\.0?\d)? pN$/.test(crossSlider.after), JSON.stringify(crossSlider));

    const sliderBad = await cdp.evaluate(`
      const add = async (expr) => {
        document.getElementById('cell-input').value = expr;
        document.getElementById('cell-add').click();
        await new Promise(z => setTimeout(z, 300));
        const cells = document.querySelectorAll('#messages .cell');
        const last = cells[cells.length - 1];
        return { err: last.className.indexOf('cell-err') >= 0, text: last.textContent.replace(/\\s+/g, ' ').trim(), sliders: document.querySelectorAll('#messages input[type=range]').length };
      };
      document.querySelectorAll('#thread-list button')[11].click();
      await new Promise(z => setTimeout(z, 300));
      const backwards = await add('bad_range = 3 nm slider 10..2');
      const noRange = await add('bad_shape = 3 nm slider 5');
      return { backwards: backwards, noRange: noRange };
    `);
    check('a backwards slider range is refused with the shape to use', sliderBad.backwards.err && /runs low to high/.test(sliderBad.backwards.text), sliderBad.backwards.text.slice(0, 160));
    check('a slider with no range is refused with the shape to use', sliderBad.noRange.err && /needs a starting number and a range/.test(sliderBad.noRange.text), sliderBad.noRange.text.slice(0, 160));
    check('a refused slider draws no handle', sliderBad.noRange.sliders === 2, String(sliderBad.noRange.sliders));

    /* --------------------------------------------------- v5: charts move */

    const chart = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[11].click();
      await new Promise(z => setTimeout(z, 350));
      const plot = document.querySelector('#messages .plot');
      const svg = plot.querySelector('.plot-svg');
      const rect = svg.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.6;
      const cy = rect.top + rect.height * 0.5;
      const r = { ticksBefore: Array.from(plot.querySelectorAll('.plot-tick')).map(e => e.textContent) };
      svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cx, clientY: cy, pointerId: 1, pointerType: 'mouse' }));
      await new Promise(z => setTimeout(z, 120));
      const ro = plot.querySelector('.plot-readout');
      r.readoutHidden = ro.hasAttribute('hidden');
      r.readout = ro.querySelector('.plot-readout-text').textContent;
      r.cross = !!ro.querySelector('.plot-cross');
      svg.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, deltaY: -120 }));
      await new Promise(z => setTimeout(z, 150));
      r.ticksZoomed = Array.from(document.querySelectorAll('#messages .plot .plot-tick')).map(e => e.textContent);
      r.viewZoomed = Labpad.plot.view(document.querySelector('#messages .plot')._plot);
      r.resetShown = !document.querySelector('#messages .plot [data-plot-reset]').hasAttribute('hidden');
      document.querySelector('#messages .plot').scrollIntoView({ block: 'center' });
      await new Promise(z => setTimeout(z, 200));
      const s2 = document.querySelector('#messages .plot .plot-svg');
      const r2 = s2.getBoundingClientRect();
      s2.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r2.left + r2.width * 0.42, clientY: r2.top + r2.height * 0.45, pointerId: 3, pointerType: 'mouse' }));
      await new Promise(z => setTimeout(z, 150));
      r.zoomReadout = document.querySelector('#messages .plot .plot-readout-text').textContent;
      return r;
    `);
    shot.chartZoom = await cdp.shot(path.join(OUT, 'chart-zoom.png'));

    const chart2 = await cdp.evaluate(`
      const r = {};
      document.querySelector('#messages .plot [data-plot-zoom="in"]').click();
      await new Promise(z => setTimeout(z, 120));
      r.viewButton = Labpad.plot.view(document.querySelector('#messages .plot')._plot);
      document.querySelector('#messages .plot [data-plot-reset]').click();
      await new Promise(z => setTimeout(z, 120));
      r.viewReset = Labpad.plot.view(document.querySelector('#messages .plot')._plot);
      r.resetHidden = document.querySelector('#messages .plot [data-plot-reset]').hasAttribute('hidden');
      const s3 = document.querySelector('#messages .plot .plot-svg');
      const rc = s3.getBoundingClientRect();
      s3.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rc.left + rc.width * 0.5, clientY: rc.top + rc.height * 0.5, pointerId: 2, pointerType: 'mouse' }));
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rc.left + rc.width * 0.3, clientY: rc.top + rc.height * 0.5, pointerId: 2, pointerType: 'mouse' }));
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: rc.left + rc.width * 0.3, clientY: rc.top + rc.height * 0.5, pointerId: 2, pointerType: 'mouse' }));
      await new Promise(z => setTimeout(z, 150));
      r.viewPanned = Labpad.plot.view(document.querySelector('#messages .plot')._plot);
      return r;
    `);
    check('hovering a chart reads the point in its own units', !chart.readoutHidden && chart.cross && /^x = [\d.]+   y = [\d.]+ pN$/.test(chart.readout), chart.readout);
    check('the wheel zooms the chart around the pointer', chart.ticksZoomed.join(' ') !== chart.ticksBefore.join(' ') && chart.viewZoomed.x1 - chart.viewZoomed.x0 < 100, JSON.stringify(chart.viewZoomed));
    check('the zoom buttons zoom in and reset puts it back', chart2.viewButton.x1 - chart2.viewButton.x0 < chart.viewZoomed.x1 - chart.viewZoomed.x0 && chart2.viewReset.x0 === 0 && chart2.viewReset.x1 === 100, JSON.stringify([chart2.viewButton, chart2.viewReset]));
    check('reset is offered only once the chart is zoomed', chart.resetShown && chart2.resetHidden, JSON.stringify([chart.resetShown, chart2.resetHidden]));
    check('dragging a chart pans it', Math.abs(chart2.viewPanned.x0 - 24) < 3 && Math.abs((chart2.viewPanned.x1 - chart2.viewPanned.x0) - 100) < 1e-6, JSON.stringify(chart2.viewPanned));
    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2300);
    const chartReload = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[11].click();
      await new Promise(z => setTimeout(z, 350));
      return {
        view: Labpad.plot.view(document.querySelector('#messages .plot')._plot),
        resetShown: !document.querySelector('#messages .plot [data-plot-reset]').hasAttribute('hidden')
      };
    `);
    check('a zoomed chart is still zoomed after a reload', chartReload.resetShown && Math.abs(chartReload.view.x0 - 24) < 3, JSON.stringify(chartReload.view));

    /* ----------------------------------------------------- v5: the version */

    const version = await cdp.evaluate(`
      const badge = document.getElementById('version-badge');
      const r = { badge: badge.textContent, title: badge.title };
      badge.click();
      await new Promise(z => setTimeout(z, 250));
      const overlay = document.getElementById('help-overlay');
      r.opened = !overlay.hidden;
      const sec = document.getElementById('help-version');
      r.section = sec ? sec.parentNode.textContent.replace(/\\s+/g, ' ').trim() : '';
      r.rows = sec ? sec.parentNode.querySelectorAll('tr').length : 0;
      r.changelogLink = !!Array.from(document.querySelectorAll('#help-body a')).find(a => /CHANGELOG\\.md/.test(a.getAttribute('href')));
      document.getElementById('help-close').click();
      r.api = Labpad.version;
      return r;
    `);
    check('the page shows its own version', version.badge === 'v7.0' && version.api === '7.0', version.badge + ' / ' + version.api);
    check('the version badge opens the changelog', version.opened && /v6\.0/.test(version.section) && /v5\.0/.test(version.section) && version.rows >= 6, version.section.slice(0, 160));
    check('the changelog links the file in the repository', version.changelogLink, String(version.changelogLink));

    /* ------------------------------------------------- the old saved page moves */

    const migrated = await cdp.evaluate(`
      localStorage.clear();
      localStorage.setItem('labpad.v3', JSON.stringify({
        threads: [{ id: 't1', title: 'Kinesin stall force: where is the factor of 2?', docs: [], messages: [
          { id: 'm1', author: 'you', at: '09:00', text: 'a message I typed before the update', replies: [] }
        ] }]
      }));
      return true;
    `);
    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2200);
    const afterMigrate = await cdp.evaluate(`
      const threads = Array.from(document.querySelectorAll('#thread-list button'));
      document.querySelectorAll('#thread-list button')[0].click();
      await new Promise(r => setTimeout(r, 300));
      return {
        threads: threads.length,
        titles: threads.map(t => t.querySelector('.t-title').textContent),
        mine: document.querySelectorAll('#messages .msg').length,
        text: document.body.textContent.indexOf('a message I typed before the update') >= 0,
        stored: !!localStorage.getItem('labpad.v7'),
        first: (document.querySelector('#messages .msg-text') || {}).textContent || ''
      };
    `);
    check('a saved page keeps its own messages and gains the new threads', afterMigrate.threads === 12 && afterMigrate.text && afterMigrate.stored, afterMigrate.threads + ' threads, mine: ' + afterMigrate.mine + ', text: ' + afterMigrate.text + ', stored: ' + afterMigrate.stored + ', first: ' + String(afterMigrate.first).slice(0, 60));

    // screenshots of the new surfaces, taken from the page as it is
    await cdp.evaluate(`
      document.querySelector('.palette-btn').click();
      await new Promise(r => setTimeout(r, 200));
      return true;
    `);
    shot.palette = await cdp.shot(path.join(OUT, 'palette.png'));
    await cdp.evaluate(`
      document.querySelector('.palette-btn').click();
      document.getElementById('help-open').click();
      await new Promise(r => setTimeout(r, 250));
      return true;
    `);
    shot.help = await cdp.shot(path.join(OUT, 'help.png'));
    await cdp.evaluate(`
      document.getElementById('help-close').click();
      document.querySelectorAll('#thread-list button')[6].click();
      await new Promise(r => setTimeout(r, 400));
      const box = document.getElementById('messages');
      const el = document.querySelector('[data-msg="m5"]');
      if (el) box.scrollTop = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 60;
      return true;
    `);
    await sleep(250);
    shot.matrix = await cdp.shot(path.join(OUT, 'matrix.png'));
    await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[7].click();
      await new Promise(r => setTimeout(r, 400));
      return true;
    `);
    shot.data = await cdp.shot(path.join(OUT, 'data.png'));
    await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[8].click();
      await new Promise(r => setTimeout(r, 250));
      return true;
    `);
    shot.uncertainty = await cdp.shot(path.join(OUT, 'uncertainty.png'));
    await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[9].click();
      await new Promise(r => setTimeout(r, 350));
      return true;
    `);
    shot.fit = await cdp.shot(path.join(OUT, 'fit.png'));
    await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[10].click();
      await new Promise(r => setTimeout(r, 300));
      return true;
    `);
    shot.solve = await cdp.shot(path.join(OUT, 'solve.png'));
    await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[0].click();
      await new Promise(r => setTimeout(r, 250));
      return true;
    `);

    /* ---------------------------------------------------------------- phone */

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: 'about:blank' });
    await sleep(400);
    await cdp.send('Page.navigate', { url: PAGE + '?mobile=1' });
    for (let i = 0; i < 24; i++) {
      await sleep(250);
      const n = await cdp.evaluate("return document.querySelectorAll('#messages .cell-out .val').length;");
      if (n >= 11) break;
    }
    await sleep(500);
    const mobile = await cdp.evaluate(`
      const box = document.getElementById('messages');
      const el = document.querySelector('[data-msg="m9"]');
      if (el) box.scrollTop = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
      await new Promise(r => setTimeout(r, 200));
      return {
        vw: window.innerWidth,
        heading: document.querySelector('#thread-title').textContent,
        msgs: document.querySelectorAll('#messages .msg').length,
        cells: document.querySelectorAll('#messages .cell').length,
        strip: getComputedStyle(document.querySelector('.sidebar')).display,
        threads: document.querySelectorAll('#thread-list button').length,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        katex: document.querySelectorAll('#messages .katex').length,
        vals: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent),
        pins: Array.from(document.querySelectorAll('#messages .pin')).map(e => e.textContent.replace(/\\s+/g, ' ').trim())
      };
    `);
    check('phone: thread strip visible', mobile.strip !== 'none' && mobile.threads === 12, mobile.strip + ', ' + mobile.threads + ' threads');
    check('phone: no sideways scroll', !mobile.overflow, 'scrollWidth vs vw ' + mobile.vw);
    check('phone: math and cells render', mobile.katex > 0 && mobile.vals.some(v => v.includes('10.38 pN')), mobile.cells + ' cells');
    check('phone: pinned reply visible', mobile.pins.some(p => p.includes('@m9')), mobile.pins.join(' | '));
    shot.mobile = await cdp.shot(path.join(OUT, 'mobile.png'));

    const mobileDocs = await cdp.evaluate(`
      document.getElementById('tab-docs').click();
      await new Promise(r => setTimeout(r, 250));
      const panel = document.getElementById('docs-panel');
      const body = document.querySelector('.doc .doc-body');
      return {
        visible: !panel.hidden,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        live: body ? Array.from(body.querySelectorAll('.ref-live')).map(e => e.textContent) : [],
        scrollable: panel.scrollHeight >= panel.clientHeight
      };
    `);
    check('phone: documents tab works', mobileDocs.visible && !mobileDocs.overflow && mobileDocs.live.length >= 3, JSON.stringify(mobileDocs.live));

    const mobileComposer = await cdp.evaluate(`
      document.getElementById('tab-thread').click();
      await new Promise(r => setTimeout(r, 200));
      const ta = document.getElementById('msg-input');
      ta.value = '/plot sin(x) x 0..6.28';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 250));
      const svg = document.querySelector('#msg-preview svg');
      const box = svg ? svg.getBoundingClientRect() : null;
      const after = {
        svg: !!svg,
        width: box ? Math.round(box.width) : 0,
        height: box ? Math.round(box.height) : 0,
        vw: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        docScroll: document.documentElement.scrollHeight > window.innerHeight + 1
      };
      ta.value = '= 5 eV -> J';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      after.evalText = document.getElementById('msg-preview').textContent.replace(/\s+/g, ' ').trim();
      ta.value = '';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return after;
    `);
    check('phone: plot preview fits the screen', mobileComposer.svg && mobileComposer.width <= mobileComposer.vw && !mobileComposer.overflow, mobileComposer.width + 'x' + mobileComposer.height + ' of ' + mobileComposer.vw);
    check('phone: composer evaluates without scrolling the page', !mobileComposer.docScroll && /8\.011e-19 J/.test(mobileComposer.evalText), mobileComposer.evalText);

    const phoneSentence = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      ta.value = '/plot cos(x) x 0..6.28 this graph is the what we want';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 250));
      const previewSvg = document.querySelector('#msg-preview svg');
      const previewBox = previewSvg ? previewSvg.getBoundingClientRect() : null;
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 400));
      const msgs = Array.from(document.querySelectorAll('#messages .msg'));
      const last = msgs[msgs.length - 1];
      const chart = last.querySelector('.plot svg');
      const box = chart ? chart.getBoundingClientRect() : null;
      return {
        previewFits: !!previewBox && previewBox.width <= window.innerWidth,
        chart: !!chart,
        width: box ? Math.round(box.width) : 0,
        vw: window.innerWidth,
        texts: Array.from(last.querySelectorAll('.msg-text')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()).join(' | '),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1
      };
    `);
    check('phone: his sentence renders the chart and the words', phoneSentence.chart && /this graph is the what we want/.test(phoneSentence.texts), phoneSentence.texts.slice(0, 90));
    check('phone: the chart written inside a sentence fits', phoneSentence.previewFits && phoneSentence.width > 0 && phoneSentence.width <= phoneSentence.vw && !phoneSentence.overflow, phoneSentence.width + ' of ' + phoneSentence.vw);

    await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[5].click();
      await new Promise(r => setTimeout(r, 300));
      const box = document.getElementById('messages');
      const el = document.querySelector('[data-msg="m5"]');
      if (el) box.scrollTop = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
      const ta = document.getElementById('msg-input');
      ta.value = '= 5 eV -> J';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 200));
      return true;
    `);
    await sleep(300);
    shot.phoneComposer = await cdp.shot(path.join(OUT, 'mobile-chatbox.png'));
    const phonePalette = await cdp.evaluate(`
      document.querySelector('.palette-btn').click();
      await new Promise(r => setTimeout(r, 220));
      const box = document.getElementById('palette');
      const rect = box.getBoundingClientRect();
      const keys = box.querySelectorAll('#palette-keys button').length;
      document.querySelectorAll('.ptab')[2].click();
      await new Promise(r => setTimeout(r, 180));
      const rect2 = box.getBoundingClientRect();
      const ta = document.getElementById('msg-input');
      ta.focus();
      ta.value = 'stiffness ';
      const pn = Array.from(box.querySelectorAll('#palette-keys button')).find(b => b.dataset.insert === 'pN');
      pn.click();
      await new Promise(r => setTimeout(r, 180));
      return {
        keys: keys,
        width: Math.round(rect.width),
        vw: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        height: Math.round(rect2.height),
        top: Math.round(rect2.top),
        bottom: Math.round(rect2.bottom),
        vh: window.innerHeight,
        inserted: ta.value
      };
    `);
    check('phone: the palette opens, fits and inserts', phonePalette.keys >= 20 && phonePalette.width <= phonePalette.vw && !phonePalette.overflow && phonePalette.inserted === 'stiffness pN', JSON.stringify(phonePalette).slice(0, 200));
    check('phone: the palette sits above the composer, inside the screen', phonePalette.top >= 0 && phonePalette.bottom <= phonePalette.vh, phonePalette.top + '..' + phonePalette.bottom + ' of ' + phonePalette.vh);
    await cdp.evaluate(`
      document.querySelector('.palette-btn').click();
      document.getElementById('msg-input').value = '';
      document.getElementById('msg-input').dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('.palette-btn').click();
      await new Promise(r => setTimeout(r, 200));
      return true;
    `);
    shot.phonePalette = await cdp.shot(path.join(OUT, 'mobile-palette.png'));

    const phoneHelp = await cdp.evaluate(`
      document.querySelector('.palette-btn').click();
      document.getElementById('help-open').click();
      await new Promise(r => setTimeout(r, 300));
      const overlay = document.getElementById('help-overlay');
      const panel = document.querySelector('.help-panel').getBoundingClientRect();
      const body = document.getElementById('help-body');
      return {
        visible: !overlay.hidden,
        width: Math.round(panel.width),
        height: Math.round(panel.height),
        vw: window.innerWidth,
        vh: window.innerHeight,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        scrolls: body.scrollHeight > body.clientHeight + 4,
        rows: body.querySelectorAll('tr').length
      };
    `);
    check('phone: the help panel fits and scrolls', phoneHelp.visible && phoneHelp.width <= phoneHelp.vw && phoneHelp.height <= phoneHelp.vh && !phoneHelp.overflow && phoneHelp.scrolls && phoneHelp.rows >= 25, JSON.stringify(phoneHelp));
    shot.phoneHelp = await cdp.shot(path.join(OUT, 'mobile-help.png'));
    await cdp.evaluate(`
      document.getElementById('help-close').click();
      return true;
    `);

    const phoneFit = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[9].click();
      await new Promise(r => setTimeout(r, 350));
      const block = document.querySelector('#messages .data');
      const svg = document.querySelector('#messages .data-svg');
      const btn = document.querySelector('#messages .data [data-latex]');
      const line = Array.from(document.querySelectorAll('#messages .data-line')).find(e => /exponential fit/.test(e.textContent));
      const box = (el) => { const r = el ? el.getBoundingClientRect() : null; return r ? { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) } : null; };
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        vw: window.innerWidth,
        block: box(block), svg: box(svg), btn: box(btn), line: box(line),
        lines: line ? line.textContent : '',
        ticks: Array.from(document.querySelectorAll('#messages .data-svg .plot-tick')).map(t => t.textContent).slice(0, 6)
      };
    `);
    check('phone: a fitted block fits the screen', !phoneFit.overflow && phoneFit.block && phoneFit.block.right <= phoneFit.vw, JSON.stringify(phoneFit.block) + ' vs ' + phoneFit.vw);
    check('phone: the fit line and its LaTeX button stay inside the block', phoneFit.line && phoneFit.line.right <= phoneFit.vw && phoneFit.btn && phoneFit.btn.right <= phoneFit.vw, JSON.stringify([phoneFit.line, phoneFit.btn]));
    check('phone: the fit axis ticks read in the column units', phoneFit.ticks.some(t => /^[\d.]+$/.test(t)), phoneFit.ticks.join(' '));
    shot.phoneFit = await cdp.shot(path.join(OUT, 'mobile-fit.png'));

    const phoneSlider = await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[11].click();
      await new Promise(r => setTimeout(r, 350));
      const cell = document.querySelector('#messages .cell-slider');
      const input = cell.querySelector('input[type=range]');
      const row = cell.querySelector('.slider-row');
      const box = (el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) }; };
      const before = cell.querySelector('.cell-out .val').textContent;
      input.value = 300;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 220));
      const after = cell.querySelector('.cell-out .val').textContent;
      const svg = document.querySelector('#messages .plot .plot-svg');
      const rc = svg.getBoundingClientRect();
      svg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rc.left + rc.width * 0.55, clientY: rc.top + rc.height * 0.5, pointerId: 9, pointerType: 'touch' }));
      await new Promise(r => setTimeout(r, 150));
      const ro = document.querySelector('#messages .plot .plot-readout');
      const out = {
        row: box(row),
        input: box(input),
        vw: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        before: before,
        after: after,
        touchReadout: ro.hasAttribute('hidden') ? '' : ro.querySelector('.plot-readout-text').textContent
      };
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 9, pointerType: 'touch' }));
      cell.scrollIntoView({ block: 'start' });
      await new Promise(r => setTimeout(r, 200));
      return out;
    `);
    check('phone: the slider fits the screen and moves under a finger', phoneSlider.row.right <= phoneSlider.vw && !phoneSlider.overflow && phoneSlider.input.height >= 20 && phoneSlider.after !== phoneSlider.before, JSON.stringify(phoneSlider));
    check('phone: touching a chart reads the point out', /^x = [0-9.]+   y = [0-9.]+ pN$/.test(phoneSlider.touchReadout), phoneSlider.touchReadout);
    shot.phoneSlider = await cdp.shot(path.join(OUT, 'mobile-slider.png'));

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

    /* ---------------------------------------------- v6: a thread as a link */

    // A link is built for the slider thread, so the round trip has something
    // live in it to carry: two handles, a chart and a document.
    const shareBuild = await cdp.evaluate(`
      const r = {};
      const buttons = document.querySelectorAll('#thread-list button');
      buttons[11].click();
      await new Promise(z => setTimeout(z, 350));
      const shareBtn = document.getElementById('share-open');
      r.button = !!shareBtn && shareBtn.getBoundingClientRect().width > 20;
      shareBtn.click();
      await new Promise(z => setTimeout(z, 700));
      const overlay = document.getElementById('share-overlay');
      r.opened = !overlay.hidden;
      r.status = document.getElementById('share-status').textContent;
      r.cls = document.getElementById('share-status').className;
      r.link = document.getElementById('share-link').value;
      r.base = location.href.split('#')[0];
      r.copyHidden = document.getElementById('share-copy').hidden;
      const panel = document.querySelector('.share-panel').getBoundingClientRect();
      r.panel = { l: Math.round(panel.left), r: Math.round(panel.right) };
      r.vw = window.innerWidth;
      const input = document.querySelector('#messages input[data-slider="m2"]');
      input.value = 400;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(z => setTimeout(z, 250));
      r.label = document.querySelector('#messages .cell[data-cell="m2"] .slider-val').textContent;
      const built = await Labpad.share.build(undefined, 'Jay');
      const payload = await Labpad.share.decode(built.token);
      const shared = payload.thread.messages.find(m => m.id === 'm2');
      r.url = built.url;
      r.length = built.length;
      r.level = built.level;
      r.sliderPos = shared ? shared.sliderPos : null;
      r.samples = JSON.stringify(payload.thread).indexOf('"samples"');
      r.from = payload.from;
      r.msgs = payload.thread.messages.length;
      r.docs = payload.thread.docs.length;
      r.title = payload.thread.title;
      document.getElementById('share-close').click();
      await new Promise(z => setTimeout(z, 150));
      r.closed = overlay.hidden;
      return r;
    `);
    check('v6: every thread header carries a Share button', shareBuild.button, String(shareBuild.button));
    check('v6: Share builds a link and says how long it is', shareBuild.opened && shareBuild.cls.indexOf('share-ok') >= 0 && shareBuild.link.length > 200 && /^[\d,]+ characters/.test(shareBuild.status) && !shareBuild.copyHidden, shareBuild.status.slice(0, 140));
    check('v6: the link is the page address with the thread in the fragment', shareBuild.link.indexOf(shareBuild.base + '#s=') === 0 && shareBuild.url.indexOf(shareBuild.base + '#s=') === 0, shareBuild.link.slice(0, 90));
    check('v6: the share panel fits the window', shareBuild.panel.l >= 0 && shareBuild.panel.r <= shareBuild.vw, JSON.stringify(shareBuild.panel) + ' in ' + shareBuild.vw);
    check('v6: the link carries the whole thread', shareBuild.title.indexOf('Drag the trap') === 0 && shareBuild.msgs >= 8 && shareBuild.docs === 1, shareBuild.msgs + ' messages, ' + shareBuild.docs + ' docs');
    check('v6: the link carries where the slider was left', shareBuild.sliderPos === 400 && /400/.test(shareBuild.label), String(shareBuild.sliderPos) + ' / ' + shareBuild.label);
    check('v6: chart samples are left out of the link', shareBuild.samples < 0, 'samples at ' + shareBuild.samples);
    check('v6: the sender name travels in the link', shareBuild.from === 'Jay', shareBuild.from);
    check('v6: the share panel closes', shareBuild.closed, String(shareBuild.closed));

    // The recipient: a browser that has never seen this page opens the link.
    await cdp.evaluate(`localStorage.clear(); return true;`);
    await cdp.send('Page.navigate', { url: shareBuild.url });
    await sleep(2600);
    const received = await cdp.evaluate(`
      const slider = document.querySelector('#messages input[data-slider="m2"]');
      return {
        threads: document.querySelectorAll('#thread-list button').length,
        tagged: document.querySelectorAll('#thread-list .t-share').length,
        bannerShown: !document.getElementById('share-banner').hidden,
        banner: document.getElementById('share-banner').textContent.replace(/\\s+/g, ' ').trim(),
        title: document.querySelector('#thread-title').textContent,
        slider: slider ? slider.value : 'none',
        label: (document.querySelector('#messages .cell[data-cell="m2"] .slider-val') || {}).textContent || '',
        cells: document.querySelectorAll('#messages .cell').length,
        hash: location.hash,
        stored: !!localStorage.getItem('labpad.v7')
      };
    `);
    check('v6: opening a link adds one thread and leaves the others alone', received.threads === 13 && received.cells > 0, received.threads + ' threads, ' + received.cells + ' cells');
    check('v6: the shared copy says who it came from', received.bannerShown && /A copy of a thread from Jay/.test(received.banner) && received.tagged === 1, received.banner.slice(0, 140));
    check('v6: the shared copy opens where the slider was left', received.slider === '400' && /400/.test(received.label), received.slider + ' / ' + received.label);
    check('v6: the link is consumed, so a reload cannot copy it twice', received.hash === '' && received.stored, 'hash "' + received.hash + '"');

    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2400);
    const reloadShared = await cdp.evaluate(`
      return {
        total: document.querySelectorAll('#thread-list button').length,
        shared: Labpad.state.threads.filter(t => t.share).length
      };
    `);
    check('v6: a reload keeps one copy of the shared thread', reloadShared.total === 13 && reloadShared.shared === 1, JSON.stringify(reloadShared));

    const replyBack = await cdp.evaluate(`
      const shared = Labpad.state.threads.filter(t => t.share)[0];
      const button = Array.from(document.querySelectorAll('#thread-list button')).find(b => b.getAttribute('data-thread') === shared.id);
      button.click();
      await new Promise(z => setTimeout(z, 350));
      const ta = document.getElementById('msg-input');
      ta.value = 'Replying from the other side of the link.';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('msg-send').click();
      await new Promise(z => setTimeout(z, 450));
      const posted = document.body.textContent.indexOf('Replying from the other side of the link.') >= 0;
      const ci = document.getElementById('cell-input');
      ci.value = 'k_trap / 2';
      ci.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(z => setTimeout(z, 200));
      const preview = document.getElementById('cell-preview').textContent;
      const previewCls = document.getElementById('cell-preview').className;
      document.getElementById('cell-add').click();
      await new Promise(z => setTimeout(z, 400));
      const slider = document.querySelector('#messages input[data-slider="m2"]');
      const before = slider.value;
      slider.value = 250;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(z => setTimeout(z, 250));
      const after = document.querySelector('#messages .cell[data-cell="m2"] .slider-val').textContent;
      document.getElementById('share-open').click();
      await new Promise(z => setTimeout(z, 700));
      const url = document.getElementById('share-link').value;
      const body = await Labpad.share.decode(url.split('#s=')[1]);
      document.getElementById('share-close').click();
      return {
        posted: posted,
        preview: preview,
        previewCls: previewCls,
        before: before,
        after: after,
        count: body.thread.messages.length,
        texts: body.thread.messages.map(m => m.text || m.cell || ''),
        sliderPos: (body.thread.messages.find(m => m.id === 'm2') || {}).sliderPos,
        title: document.querySelector('#thread-title').textContent
      };
    `);
    check('v6: a reply can be posted in the shared copy', replyBack.posted, String(replyBack.posted));
    check('v6: a new cell evaluates in the shared copy', /200 \u00b5N/.test(replyBack.preview) && replyBack.previewCls.indexOf('error') < 0, replyBack.preview);
    check('v6: dragging a slider in the shared copy moves the cells', replyBack.before === '400' && /250/.test(replyBack.after), replyBack.before + ' -> ' + replyBack.after);
    check('v6: the reply, the cell and the new slider position travel in the link back', replyBack.texts.some(t => /other side of the link/.test(t)) && replyBack.texts.some(t => t === 'k_trap / 2') && replyBack.sliderPos === 250, replyBack.count + ' messages, slider ' + replyBack.sliderPos);

    // Whose words are whose: the sender's messages arrive under the sender's
    // name, and your own link keeps your messages as yours.
    const ownership = await cdp.evaluate(`
      const out = {};
      const t = Labpad.state.threads.find(x => x.id === 't12');
      t.messages.push({ id: 'm97', author: 'you', at: '11:00', text: 'Mine, written before the link was made.', replies: [] });
      const built = await Labpad.share.build(t, 'Jay');
      localStorage.setItem('labpad.name', 'Mira');
      const theirs = await Labpad.share.importToken(built.token);
      Labpad.render();
      out.guestAuthor = theirs.messages[theirs.messages.length - 1].author;
      out.guestWho = Array.from(document.querySelectorAll('#messages .who')).map(e => e.textContent);
      out.guestRoles = Array.from(document.querySelectorAll('#messages .role')).map(e => e.textContent);
      localStorage.setItem('labpad.name', 'Jay');
      const mine = await Labpad.share.importToken(built.token);
      out.ownAuthor = mine.messages[mine.messages.length - 1].author;
      localStorage.setItem('labpad.name', '');
      return out;
    `);
    check('v6: the sender\'s messages arrive under the sender\'s name', ownership.guestAuthor === 'guest' && ownership.guestWho.indexOf('Jay') >= 0 && ownership.guestRoles.indexOf('shared with you') >= 0, ownership.guestAuthor + ' / ' + ownership.guestWho.slice(-2).join(', '));
    check('v6: opening your own link keeps your messages as yours', ownership.ownAuthor === 'you', ownership.ownAuthor);

    // Too big to travel: the panel refuses a link and says what to drop.
    const tooBig = await cdp.evaluate(`
      let seed = 987654321;
      const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
      const rows = [];
      for (let i = 0; i < 1400; i++) rows.push((1 + rnd() * 0.4).toFixed(6) + ',' + (2 + rnd() * 0.9).toFixed(6));
      const body = rows.join('\\n');
      const huge = {
        id: 'tx', title: 'A thread far too big for a link',
        docs: [{ id: 'd1', title: 'The whole run', at: '10:00', body: body }],
        messages: [{ id: 'm1', author: 'you', at: '10:01', text: 'Here is the whole run, in the document.', replies: [] }]
      };
      Labpad.state.threads.push(huge);
      Labpad.render();
      const buttons = document.querySelectorAll('#thread-list button');
      buttons[buttons.length - 1].click();
      await new Promise(z => setTimeout(z, 300));
      document.getElementById('share-open').click();
      await new Promise(z => setTimeout(z, 900));
      const r = {
        status: document.getElementById('share-status').textContent,
        cls: document.getElementById('share-status').className,
        link: document.getElementById('share-link').value.length,
        copyHidden: document.getElementById('share-copy').hidden,
        trimHidden: document.getElementById('share-trim').hidden
      };
      document.getElementById('share-trim').click();
      await new Promise(z => setTimeout(z, 900));
      r.afterTrimStatus = document.getElementById('share-status').textContent;
      r.afterTrimCls = document.getElementById('share-status').className;
      r.afterTrimLink = document.getElementById('share-link').value.length;
      r.afterTrimCopyHidden = document.getElementById('share-copy').hidden;
      document.getElementById('share-close').click();
      Labpad.state.threads = Labpad.state.threads.filter(t => t.id !== 'tx');
      Labpad.render();
      return r;
    `);
    check('v6: a thread too big for a link is refused, not truncated', tooBig.cls.indexOf('share-too-long') >= 0 && tooBig.link === 0 && tooBig.copyHidden, tooBig.status.slice(0, 200));
    check('v6: the refusal says what is in the thread and what to drop', /Too big to travel as a link/.test(tooBig.status) && /document/.test(tooBig.status) && /Drop|dropping/.test(tooBig.status), tooBig.status.slice(0, 240));
    check('v6: dropping the documents turns the same thread into a link', !tooBig.trimHidden && tooBig.afterTrimLink > 200 && !tooBig.afterTrimCopyHidden && tooBig.afterTrimCls.indexOf('share-ok') >= 0, tooBig.afterTrimStatus.slice(0, 160));

    // A link a chat app cut short says so instead of opening half a thread.
    const cutLink = await cdp.evaluate(`
      const built = await Labpad.share.build(Labpad.state.threads[0], 'Jay');
      const before = document.querySelectorAll('#thread-list button').length;
      location.hash = 's=' + built.url.split('#s=')[1].slice(0, built.url.length - 500);
      await new Promise(z => setTimeout(z, 1400));
      return {
        before: before,
        after: document.querySelectorAll('#thread-list button').length,
        banner: document.getElementById('share-banner').textContent.replace(/\\s+/g, ' ').trim(),
        cls: document.getElementById('share-banner').className,
        hidden: document.getElementById('share-banner').hidden
      };
    `);
    check('v6: a cut-off link says it was cut off instead of opening a half thread', !cutLink.hidden && cutLink.cls.indexOf('share-banner-error') >= 0 && /cut off/.test(cutLink.banner) && cutLink.after === cutLink.before, cutLink.banner.slice(0, 160));

    // The phone: the panel fits, copying does not need a permission, and the
    // link opens at phone width.
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(400);
    const phoneShare = await cdp.evaluate(`
      const r = {};
      document.querySelectorAll('#thread-list button')[1].click();
      await new Promise(z => setTimeout(z, 350));
      const btn = document.getElementById('share-open');
      const bb = btn.getBoundingClientRect();
      r.button = { l: Math.round(bb.left), r: Math.round(bb.right), h: Math.round(bb.height) };
      btn.click();
      await new Promise(z => setTimeout(z, 800));
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; };
      r.panel = box(document.querySelector('.share-panel'));
      r.link = box(document.getElementById('share-link'));
      r.copy = box(document.getElementById('share-copy'));
      r.vw = window.innerWidth;
      r.overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      r.linkValue = document.getElementById('share-link').value;
      document.getElementById('share-copy').click();
      await new Promise(z => setTimeout(z, 500));
      r.copyStatus = document.getElementById('share-status').textContent;
      r.selected = (function () { const l = document.getElementById('share-link'); return l.selectionEnd - l.selectionStart; })();
      return r;
    `);
    check('phone: the Share button fits the header', phoneShare.button.r <= phoneShare.vw && phoneShare.button.h >= 18, JSON.stringify(phoneShare.button) + ' in ' + phoneShare.vw);
    check('phone: the share panel fits the screen', phoneShare.panel.l >= 0 && phoneShare.panel.r <= phoneShare.vw && !phoneShare.overflow, JSON.stringify(phoneShare.panel));
    check('phone: the link box fits and holds the whole link', phoneShare.link.r <= phoneShare.vw && phoneShare.linkValue.length > 200, phoneShare.linkValue.length + ' characters');
    check('phone: copying ends in the link being on the clipboard or selected', /copied|selected/i.test(phoneShare.copyStatus) && (phoneShare.selected === phoneShare.linkValue.length || /Link copied/.test(phoneShare.copyStatus)), phoneShare.copyStatus.slice(-120) + ' selected ' + phoneShare.selected);
    shot.mobileShare = await cdp.shot(path.join(OUT, 'mobile-share.png'));

    await cdp.evaluate(`document.getElementById('share-close').click(); return true;`);
    await cdp.send('Page.navigate', { url: shareBuild.url });
    await sleep(2600);
    const phoneOpen = await cdp.evaluate(`
      const banner = document.getElementById('share-banner');
      const bb = banner.getBoundingClientRect();
      return {
        vw: window.innerWidth,
        banner: { l: Math.round(bb.left), r: Math.round(bb.right) },
        bannerText: banner.textContent.replace(/\\s+/g, ' ').trim().slice(0, 60),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        cells: document.querySelectorAll('#messages .cell').length,
        slider: (document.querySelector('#messages input[data-slider="m2"]') || {}).value || 'none',
        title: document.querySelector('#thread-title').textContent,
        threads: document.querySelectorAll('#thread-list button').length
      };
    `);
    check('phone: the link opens at phone width with the thread and its banner', phoneOpen.banner.r <= phoneOpen.vw && !phoneOpen.overflow && phoneOpen.cells > 0 && /A copy of a thread from Jay/.test(phoneOpen.bannerText) && phoneOpen.slider === '400', JSON.stringify(phoneOpen).slice(0, 200));
    shot.mobileSharedThread = await cdp.shot(path.join(OUT, 'mobile-shared-thread.png'));

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2400);
    const shareShot = await cdp.evaluate(`
      const buttons = document.querySelectorAll('#thread-list button');
      buttons[11].click();
      await new Promise(z => setTimeout(z, 350));
      document.getElementById('share-name').value = 'Jay';
      document.getElementById('share-open').click();
      await new Promise(z => setTimeout(z, 800));
      return true;
    `);
    shot.share = await cdp.shot(path.join(OUT, 'share.png'));
    await cdp.evaluate(`document.getElementById('share-close').click(); return true;`);


    /* --------------------------------------------------- v7: a live thread */

    // A second browser: its own profile, its own storage, its own cookies. The
    // only thing the two share is the row on the server.
    const chromeB = spawn(CHROME, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--disable-dev-shm-usage', '--allow-file-access-from-files',
      '--force-device-scale-factor=1',
      `--remote-debugging-port=${PORT + 1}`,
      `--user-data-dir=${PROFILE}-b`,
      '--window-size=1440,1000',
      'about:blank'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    let chromeBErr = '';
    chromeB.stderr.on('data', d => { chromeBErr += d.toString(); });
    let cdpB = null;
    try {
      let targetsB = null;
      for (let i = 0; i < 50; i++) {
        try { targetsB = await getJSON(`http://127.0.0.1:${PORT + 1}/json/list`); break; }
        catch (e) { await sleep(200); }
      }
      if (!targetsB) throw new Error('second chrome did not expose a debug port:\n' + chromeBErr);
      const pageB = targetsB.find(t => t.type === 'page');
      const wsB = new WebSocket(pageB.webSocketDebuggerUrl);
      await new Promise((res, rej) => { wsB.addEventListener('open', res); wsB.addEventListener('error', rej); });
      cdpB = new CDP(wsB);
      await cdpB.send('Page.enable');
      await cdpB.send('Runtime.enable');
      await cdpB.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

      // One row, reused by every run, so the checks do not leave a thread
      // behind each time they run.
      const LIVE_ID = 'checklive01';
      const RUN = 'r' + Date.now().toString(36).slice(-5);

      await cdp.send('Page.navigate', { url: PAGE });
      await sleep(1800);
      const made = await cdp.evaluate(`
        localStorage.setItem('labpad.name', 'Jay');
        document.querySelectorAll('#thread-list button')[11].click();
        await new Promise(z => setTimeout(z, 300));
        const title = document.querySelector('#thread-title').textContent;
        document.getElementById('share-open').click();
        await new Promise(z => setTimeout(z, 250));
        const btn = document.getElementById('live-make');
        const wired = !!btn && !btn.hidden && !btn.disabled && btn.textContent === 'Make live';
        // One fixed id, so running the suite does not leave a new row behind
        // every time; a second run adopts the row and merges into it.
        await Labpad.live.make(null, { id: 'checklive01' });
        let cur = null;
        for (let i = 0; i < 120; i++) {
          cur = Labpad.live.current();
          if (cur && (cur.state === 'live' || cur.state === 'offline')) break;
          await new Promise(z => setTimeout(z, 100));
        }
        const linkBox = document.getElementById('live-link');
        const status = document.getElementById('live-status');
        for (let i = 0; i < 50; i++) {
          if (/Live\./.test((status || {}).textContent || '')) break;
          await new Promise(z => setTimeout(z, 100));
        }
        const out = {
          title: title,
          cur: cur,
          hash: location.hash,
          link: linkBox ? linkBox.value : '',
          linkHidden: linkBox ? linkBox.hidden : true,
          status: status ? status.textContent : '',
          banner: (document.getElementById('live-banner') || {}).textContent || '',
          bannerHidden: (document.getElementById('live-banner') || {}).hidden,
          wired: wired
        };
        document.getElementById('share-close').click();
        return out;
      `);
      check('Make live publishes the thread and puts its id in the address bar',
        made.wired && made.cur && made.cur.id === 'checklive01' && made.hash === '#t=' + made.cur.id,
        JSON.stringify({ cur: made.cur, hash: made.hash }));
      check('the share panel shows the live link and says it is live',
        made.link === made.cur.url && /#t=/.test(made.link) && !made.linkHidden && /Live\./.test(made.status),
        made.link + ' | ' + made.status);
      check('the thread says it is live, with its id',
        !made.bannerHidden && /Live thread/.test(made.banner) && made.banner.indexOf(made.cur.id) >= 0,
        made.banner.slice(0, 160));

      const liveId = made.cur.id;
      const liveUrl = made.cur.url;
      const titleA = made.title;

      // The other person opens the live link in their own browser.
      await cdpB.send('Page.navigate', { url: liveUrl });
      await sleep(2000);
      const openB = await cdpB.evaluate(`
        localStorage.setItem('labpad.name', 'Sam');
        let cur = null;
        for (let i = 0; i < 120; i++) {
          cur = Labpad.live.current();
          if (cur && cur.state === 'live') break;
          await new Promise(z => setTimeout(z, 100));
        }
        return {
          cur: cur,
          title: document.querySelector('#thread-title').textContent,
          messages: document.querySelectorAll('#messages .msg').length,
          origin: performance.timeOrigin,
          banner: (document.getElementById('live-banner') || {}).textContent || ''
        };
      `);
      check('the live link opens the thread in a second browser',
        openB.cur && openB.cur.id === liveId && openB.cur.state === 'live' && openB.title === titleA,
        JSON.stringify({ cur: openB.cur, title: openB.title }));
      check('the second browser has the thread\'s messages and says it is live',
        openB.messages > 0 && /Live thread/.test(openB.banner), openB.messages + ' / ' + openB.banner.slice(0, 120));

      // One posts; the other must see it without reloading.
      const TEXT_A = 'From Jay ' + RUN + ': the trap reads 7 pN at 400 uN/m';
      await cdp.evaluate(`
        const ta = document.getElementById('msg-input');
        ta.value = ${JSON.stringify(TEXT_A)};
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('msg-send').click();
        await new Promise(z => setTimeout(z, 250));
        return true;
      `);
      const seenB = await cdpB.evaluate(`
        const box = document.getElementById('messages');
        for (let i = 0; i < 100; i++) {
          if (box.textContent.indexOf(${JSON.stringify(TEXT_A)}) >= 0) {
            const msg = Array.from(document.querySelectorAll('#messages .msg')).find(m => m.textContent.indexOf(${JSON.stringify(TEXT_A)}) >= 0);
            return { ok: true, ms: i * 100, who: msg ? msg.querySelector('.who').textContent : '', origin: performance.timeOrigin };
          }
          await new Promise(z => setTimeout(z, 100));
        }
        return { ok: false, ms: 10000, origin: performance.timeOrigin };
      `);
      check('a message posted in one browser appears in the other, without a reload',
        seenB.ok && seenB.origin === openB.origin,
        JSON.stringify(seenB) + ' origin ' + openB.origin);
      check('the message carries the name of who wrote it',
        seenB.who === 'Jay', seenB.who);

      const TEXT_B = 'From Sam ' + RUN + ': and the ceiling is 10.38 pN';
      await cdpB.evaluate(`
        const ta = document.getElementById('msg-input');
        ta.value = ${JSON.stringify(TEXT_B)};
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('msg-send').click();
        await new Promise(z => setTimeout(z, 250));
        return true;
      `);
      const seenA = await cdp.evaluate(`
        const box = document.getElementById('messages');
        for (let i = 0; i < 100; i++) {
          if (box.textContent.indexOf(${JSON.stringify(TEXT_B)}) >= 0) {
            const msg = Array.from(document.querySelectorAll('#messages .msg')).find(m => m.textContent.indexOf(${JSON.stringify(TEXT_B)}) >= 0);
            const hits = box.textContent.split(${JSON.stringify(TEXT_B)}).length - 1;
            return { ok: true, ms: i * 100, who: msg ? msg.querySelector('.who').textContent : '', hits: hits };
          }
          await new Promise(z => setTimeout(z, 100));
        }
        return { ok: false, ms: 10000 };
      `);
      check('the reply travels back the other way, without a reload',
        seenA.ok && seenA.who === 'Sam', JSON.stringify(seenA));
      check('neither side shows a message twice after the round trip',
        seenA.ok && seenA.hits === 1, JSON.stringify(seenA));

      // A cell, not just words.
      await cdpB.evaluate(`
        const input = document.getElementById('cell-input');
        input.value = 'k_B * 300 K';
        document.getElementById('cell-add').click();
        await new Promise(z => setTimeout(z, 250));
        return true;
      `);
      const cellA = await cdp.evaluate(`
        const box = document.getElementById('messages');
        for (let i = 0; i < 100; i++) {
          const cell = Array.from(document.querySelectorAll('#messages .cell')).find(c => c.textContent.indexOf('k_B * 300 K') >= 0);
          if (cell) {
            return {
              ok: true,
              ms: i * 100,
              value: (cell.querySelector('.cell-out .val') || {}).textContent || '',
              err: cell.className.indexOf('cell-err') >= 0
            };
          }
          await new Promise(z => setTimeout(z, 100));
        }
        return { ok: false };
      `);
      check('a cell added in one browser arrives in the other and works out its value',
        cellA.ok && !cellA.err && cellA.value.indexOf('4.14') >= 0, JSON.stringify(cellA));

      // A slider drag must reach the server once, not once per pixel.
      let patches = 0;
      cdp.onEvent = (m) => {
        if (m.method === 'Network.requestWillBeSent' && /\/rest\/v1\/threads/.test(m.params.request.url) &&
            (m.params.request.method === 'PATCH' || m.params.request.method === 'POST')) patches++;
      };
      await cdp.send('Network.enable');
      patches = 0;
      const drag = await cdp.evaluate(`
        const input = document.querySelector('#messages input[data-slider="m2"]');
        if (!input) return { found: false };
        for (let v = 210; v <= 400; v += 10) {
          input.value = String(v);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise(z => setTimeout(z, 40));
        }
        await new Promise(z => setTimeout(z, 2200));
        return { found: true, value: input.value, saved: Labpad.live.current() };
      `);
      check('dragging a slider writes to the server once, not twenty times',
        drag.found && patches === 1, patches + ' writes, value ' + (drag && drag.value));
      const sliderB = await cdpB.evaluate(`
        const input = document.querySelector('#messages input[data-slider="m2"]');
        for (let i = 0; i < 100; i++) {
          const el = document.querySelector('#messages input[data-slider="m2"]');
          if (el && el.value === '400') return { ok: true, ms: i * 100 };
          await new Promise(z => setTimeout(z, 100));
        }
        return { ok: false, value: el ? el.value : 'none' };
      `);
      check('the other browser follows the slider without a reload', sliderB.ok, JSON.stringify(sliderB));
      cdp.onEvent = null;
      await cdp.send('Network.disable');

      // The server goes away: the thread must keep working and say so.
      await cdp.send('Network.enable');
      await cdp.send('Network.setBlockedURLs', { urls: ['*evjgmxnvmllxhhrhtthf.supabase.co*'] });
      const TEXT_C = 'From Jay ' + RUN + ': written while the server is away';
      const offline = await cdp.evaluate(`
        const ta = document.getElementById('msg-input');
        ta.value = ${JSON.stringify(TEXT_C)};
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('msg-send').click();
        await new Promise(z => setTimeout(z, 2500));
        let banner = '';
        for (let i = 0; i < 40; i++) {
          banner = (document.getElementById('live-banner') || {}).textContent || '';
          if (/cannot be reached|offline/i.test(banner)) break;
          await new Promise(z => setTimeout(z, 150));
        }
        const stored = JSON.parse(localStorage.getItem('labpad.v7') || '{}');
        const t = (stored.threads || []).find(x => x.live && x.live.id === ${JSON.stringify(liveId)});
        return {
          banner: banner,
          inPage: document.getElementById('messages').textContent.indexOf(${JSON.stringify(TEXT_C)}) >= 0,
          inStore: !!t && JSON.stringify(t).indexOf(${JSON.stringify(TEXT_C)}) >= 0,
          state: Labpad.live.state(${JSON.stringify(liveId)}),
          stillComputes: !!document.querySelector('#messages .cell-out .val')
        };
      `);
      check('with the server unreachable the thread says it is offline',
        /offline|cannot be reached/i.test(offline.banner) && offline.state === 'offline', JSON.stringify(offline).slice(0, 240));
      check('nothing written while offline is lost: it is on the page and in this browser',
        offline.inPage && offline.inStore, JSON.stringify({ inPage: offline.inPage, inStore: offline.inStore }));
      check('the rest of the page still works offline', offline.stillComputes, String(offline.stillComputes));
      shot.liveOffline = await cdp.shot(path.join(OUT, 'live-offline.png'));

      // The server comes back: the held message goes out.
      await cdp.send('Network.setBlockedURLs', { urls: [] });
      await cdp.evaluate(`window.dispatchEvent(new Event('online')); return true;`);
      const recovered = await cdp.evaluate(`
        for (let i = 0; i < 120; i++) {
          if (Labpad.live.state(${JSON.stringify(liveId)}) === 'live') return { ok: true, ms: i * 100 };
          await new Promise(z => setTimeout(z, 150));
        }
        return { ok: false, state: Labpad.live.state(${JSON.stringify(liveId)}) };
      `);
      const delivered = await cdpB.evaluate(`
        for (let i = 0; i < 150; i++) {
          if (document.getElementById('messages').textContent.indexOf(${JSON.stringify(TEXT_C)}) >= 0) return { ok: true, ms: i * 100 };
          await new Promise(z => setTimeout(z, 100));
        }
        return { ok: false };
      `);
      check('when the server comes back the thread reconnects', recovered.ok, JSON.stringify(recovered));
      check('the message written offline reaches the other browser',
        delivered.ok, JSON.stringify(delivered));
      await cdp.send('Network.disable');

      // A link is still a link: v6 sharing has not been replaced.
      const stillShare = await cdp.evaluate(`
        document.getElementById('share-open').click();
        await new Promise(z => setTimeout(z, 900));
        const out = {
          link: document.getElementById('share-link').value,
          status: document.getElementById('share-status').textContent,
          liveLink: document.getElementById('live-link').value
        };
        document.getElementById('share-close').click();
        return out;
      `);
      check('the snapshot link still builds for a thread that is live',
        /#s=/.test(stillShare.link) && stillShare.liveLink === liveUrl,
        (stillShare.status || '').slice(0, 90));

      shot.live = await cdpB.shot(path.join(OUT, 'live.png'));
    } finally {
      try { chromeB.kill('SIGKILL'); } catch (e) { /* already gone */ }
    }


    /* --------------------------- a comma-separated line is a column of values */

    const listA = await cdp.evaluate(`
      document.getElementById('tab-thread').click();
      await new Promise(z => setTimeout(z, 200));
      const ta = document.getElementById('msg-input');
      ta.value = '1,2,3,4,5';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const prev = document.getElementById('msg-preview').textContent.replace(/\\s+/g, ' ').trim();
      document.getElementById('msg-send').click();
      await new Promise(z => setTimeout(z, 400));
      const blocks = document.querySelectorAll('#messages .data');
      const b = blocks[blocks.length - 1];
      return {
        prev: prev,
        cap: b ? b.querySelector('.data-cap').textContent : '',
        lines: b ? Array.from(b.querySelectorAll('.data-line')).map(e => e.textContent) : [],
        dots: b ? b.querySelectorAll('.data-dot').length : 0
      };
    `);
    check('one line of five comma-separated numbers becomes a data block',
      /5 rows/.test(listA.cap) && listA.dots === 5 && /5 values/.test(listA.lines.join(' ')),
      JSON.stringify(listA).slice(0, 220));
    check('the block says it read the line as one column, not a row',
      /read as one column/.test(listA.cap), listA.cap);
    check('the summary is the one a column of 1..5 gives',
      /mean 3/.test(listA.lines.join(' ')) && /range 1 to 5/.test(listA.lines.join(' ')),
      listA.lines.join(' | '));

    const listB = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      ta.value = '1,2,3,4,5,6,7,8,9';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('msg-send').click();
      await new Promise(z => setTimeout(z, 400));
      const blocks = document.querySelectorAll('#messages .data');
      const b = blocks[blocks.length - 1];
      return { cap: b.querySelector('.data-cap').textContent, lines: Array.from(b.querySelectorAll('.data-line')).map(e => e.textContent), dots: b.querySelectorAll('.data-dot').length };
    `);
    check('one line of nine numbers is nine values, mean 5',
      /9 rows/.test(listB.cap) && listB.dots === 9 && /mean 5/.test(listB.lines.join(' ')),
      JSON.stringify(listB).slice(0, 200));

    const listC = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      ta.value = '1,2\\n2,4\\n3,6\\n4,8';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('msg-send').click();
      await new Promise(z => setTimeout(z, 400));
      const blocks = document.querySelectorAll('#messages .data');
      const b = blocks[blocks.length - 1];
      return { cap: b.querySelector('.data-cap').textContent, lines: Array.from(b.querySelectorAll('.data-line')).map(e => e.textContent) };
    `);
    check('several lines of two values keep their meaning: two columns and a line through them',
      /two columns/.test(listC.cap) && /b = 2/.test(listC.lines.join(' ')) && !/read as one column/.test(listC.cap),
      JSON.stringify(listC).slice(0, 200));

    // The same thing at phone width, where a wide block would scroll the page.
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2400);
    const listPhone = await cdp.evaluate(`
      const ta = document.getElementById('msg-input');
      ta.value = '1,2,3,4,5';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('msg-send').click();
      await new Promise(z => setTimeout(z, 500));
      const blocks = document.querySelectorAll('#messages .data');
      const b = blocks[blocks.length - 1];
      const bb = b.getBoundingClientRect();
      return {
        cap: b.querySelector('.data-cap').textContent,
        dots: b.querySelectorAll('.data-dot').length,
        fits: bb.left >= 0 && bb.right <= window.innerWidth + 1,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1
      };
    `);
    check('at phone width the list block fits the screen and does not scroll sideways',
      /5 rows/.test(listPhone.cap) && listPhone.dots === 5 && listPhone.fits && !listPhone.overflow,
      JSON.stringify(listPhone).slice(0, 200));
    shot.listPhone = await cdp.shot(path.join(OUT, 'list-phone.png'));
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: PAGE });
    await sleep(2200);

    const pass = checks.filter(c => c.pass).length;
    for (const c of checks) console.log((c.pass ? 'PASS ' : 'FAIL ') + c.name + (c.pass ? '' : '   >> ' + String(c.detail).slice(0, 500)));
    console.log('screenshots: ' + Object.keys(shot).map(k => k + '=' + shot[k]).join(' , '));
    console.log(`\n${pass}/${checks.length} checks passed`);
    if (pass !== checks.length) process.exitCode = 1;
  } finally {
    chrome.kill('SIGKILL');
  }
})().catch(e => { console.error('FAILED', e); process.exit(1); });
