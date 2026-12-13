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
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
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
    check('six threads in the sidebar', boot.threads === 6, boot.threads + ' threads');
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
    check('phone: thread strip visible', mobile.strip !== 'none' && mobile.threads === 6, mobile.strip + ', ' + mobile.threads + ' threads');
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
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

    const pass = checks.filter(c => c.pass).length;
    for (const c of checks) console.log((c.pass ? 'PASS ' : 'FAIL ') + c.name + (c.pass ? '' : '   >> ' + String(c.detail).slice(0, 500)));
    console.log('screenshots: ' + Object.keys(shot).map(k => k + '=' + shot[k]).join(' , '));
    console.log(`\n${pass}/${checks.length} checks passed`);
    if (pass !== checks.length) process.exitCode = 1;
  } finally {
    chrome.kill('SIGKILL');
  }
})().catch(e => { console.error('FAILED', e); process.exit(1); });
