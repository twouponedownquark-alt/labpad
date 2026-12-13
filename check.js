/* check.js - drive the Labpad page in headless Chrome over CDP.
 * Verifies rendering, math, unit evaluation and the interactive paths, then
 * writes the two screenshots. Run: node check.js  (needs Chrome at /usr/bin/google-chrome)
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = '/usr/bin/google-chrome';
const PAGE = 'file://' + path.resolve(__dirname, 'index.html');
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
  async shot(file, fullPage = true) {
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
        heading: document.querySelector('#thread-title').textContent,
        sub: document.querySelector('#thread-sub').textContent
      };
    `);
    check('page title', boot.title.includes('Labpad'), boot.title);
    check('sidebar threads', boot.threads === 4, boot.threads + ' threads');
    check('thread 1 renders 9 messages + 3 replies', boot.messages === 12 && boot.cells === 9, boot.messages + ' msg nodes, ' + boot.cells + ' cells');
    check('KaTeX rendered math', boot.katex > 0 && boot.fallback === 0, boot.katex + ' katex nodes, ' + boot.fallback + ' fallbacks');
    check('kinesin ceiling = 10.38 pN', boot.outputs.some(o => o.includes('10.38 pN')), boot.outputs.join(' | '));
    check('kT = 4.28e-21 J', boot.outputs.some(o => o.includes('4.28e-21 J')), '');
    check('ATP in kT = 19.4', boot.outputs.some(o => o.includes('19.4')), '');
    check('efficiency = 0.6745', boot.outputs.some(o => o.includes('0.6745')), '');
    check('SI base line present', boot.bases.some(b => b.includes('kg·m')), boot.bases.slice(0, 2).join(' | '));
    check('thread heading', boot.heading.startsWith('Kinesin stall force'), boot.heading);
    check('thread subtitle', /live cell/.test(boot.sub), boot.sub);

    // the other seeded threads, one by one
    const perThread = [];
    for (let i = 1; i < 4; i++) {
      const info = await cdp.evaluate(`
        document.querySelectorAll('#thread-list button')[${i}].click();
        await new Promise(r => setTimeout(r, 150));
        return {
          title: document.querySelector('#thread-title').textContent,
          outputs: Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent),
          errs: Array.from(document.querySelectorAll('#messages .cell-err .cell-out .val')).map(e => e.textContent)
        };
      `);
      perThread.push(info);
    }
    const t2 = perThread[0], t3 = perThread[1], t4 = perThread[2];
    check('osmotic pressure = 257.7 kPa', t2.outputs.some(o => o.includes('257.7 kPa')), t2.outputs.join(' | '));
    check('buffer concentration reads 100 mM', t2.outputs.some(o => o.includes('100 mM')), '');
    check('diffusion constant reads 10 µm^2·s^-1', t3.outputs.some(o => o.includes('µm^2·s^-1')), t3.outputs.join(' | '));
    check('crossing time = 16.67 ms', t3.outputs.some(o => o.includes('16.67 ms')), t3.outputs.join(' | '));
    check('rate constant reads 1 µM·s^-1', t4.outputs.some(o => o.includes('µM·s^-1')), t4.outputs.join(' | '));
    check('dimension error shown in thread 4', t4.errs.some(e => e.includes('cannot add')), t4.errs.join(' | '));

    await cdp.evaluate(`
      document.querySelectorAll('#thread-list button')[0].click();
      await new Promise(r => setTimeout(r, 150));
      return true;
    `);

    // live preview as you type
    const preview = await cdp.evaluate(`
      const inp = document.getElementById('cell-input');
      inp.value = 'F_ceiling / 1 pN';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const out = document.getElementById('cell-preview');
      return { text: out.textContent, cls: out.className };
    `);
    check('live preview evaluates', /10\.38/.test(preview.text), preview.text);
    check('live preview not in error state', !preview.cls.includes('error'), preview.cls);

    // preview of a bad expression
    const badPreview = await cdp.evaluate(`
      const inp = document.getElementById('cell-input');
      inp.value = '1 J + 1 K';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const out = document.getElementById('cell-preview');
      return { text: out.textContent, cls: out.className };
    `);
    check('preview flags dimension error', badPreview.cls.includes('error') && /cannot add/.test(badPreview.text), badPreview.text);

    // add a cell through the UI
    const added = await cdp.evaluate(`
      const inp = document.getElementById('cell-input');
      inp.value = 'F_ceiling / 1 pN';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('cell-add').click();
      await new Promise(r => setTimeout(r, 150));
      const cells = Array.from(document.querySelectorAll('#messages .cell'));
      const last = cells[cells.length - 1];
      return {
        count: cells.length,
        expr: last.querySelector('code').textContent,
        out: last.querySelector('.cell-out .val').textContent
      };
    `);
    check('added cell appears', added.count === boot.cells + 1, added.count + ' cells');
    check('added cell result', /10\.38/.test(added.out), added.expr + ' -> ' + added.out);

    // reply through the UI
    const replied = await cdp.evaluate(`
      const btn = document.querySelector('#messages .msg-actions button[data-act="reply"]');
      btn.click();
      await new Promise(r => setTimeout(r, 100));
      const banner = !!document.getElementById('reply-banner');
      const ta = document.getElementById('msg-input');
      ta.value = 'Checking that a reply lands under the right message, with $k_B T$ inline.';
      document.getElementById('msg-send').click();
      await new Promise(r => setTimeout(r, 150));
      const firstMsg = document.querySelector('#messages .msg');
      const own = firstMsg.querySelectorAll('.replies .msg');
      const last = own[own.length - 1];
      return {
        banner: banner,
        replyCount: document.querySelectorAll('#messages .replies .msg').length,
        ownReplies: own.length,
        lastText: last ? last.querySelector('.msg-text').textContent : '',
        lastHasMath: last ? last.querySelectorAll('.katex').length : 0
      };
    `);
    check('reply banner appeared', replied.banner, '');
    check('reply nested under its message', replied.ownReplies === 1 && replied.replyCount === 4, replied.ownReplies + ' under first message, ' + replied.replyCount + ' in thread');
    check('reply text rendered', replied.lastText.includes('lands under the right message'), replied.lastText.slice(0, 60));
    check('math in reply rendered', replied.lastHasMath > 0, replied.lastHasMath + ' katex nodes');

    // editing a cell recomputes downstream
    const edit = await cdp.evaluate(`
      const before = Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent);
      const cell = document.querySelector('#messages [data-cell]');
      cell.querySelector('button[data-act="edit-cell"]').click();
      await new Promise(r => setTimeout(r, 100));
      const input = cell.querySelector('input');
      input.value = 'k_B = 1.380649e-23 J/K * 2';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await new Promise(r => setTimeout(r, 150));
      const after = Array.from(document.querySelectorAll('#messages .cell-out .val')).map(e => e.textContent);
      return { before, after };
    `);
    const changed = JSON.stringify(edit.before) !== JSON.stringify(edit.after);
    check('editing a cell recomputes downstream', changed && edit.after.some(v => v.includes('8.56e-21 J')), edit.after.slice(0, 4).join(' | '));

    // reset back to the demo state for the screenshot
    await cdp.evaluate(`
      window.confirm = () => true;
      document.getElementById('reset').click();
      await new Promise(r => setTimeout(r, 200));
      const inp = document.getElementById('cell-input');
      inp.value = 'F_ceiling / 1 pN';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('messages').scrollTop = 0;
      return true;
    `);
    await sleep(300);
    const shot1 = await cdp.shot(path.join(OUT, 'screenshot.png'), false);

    // a second view: the units thread, to show the error state
    const shot2 = await cdp.evaluate(`
      const btns = Array.from(document.querySelectorAll('#thread-list button'));
      btns[3].click();
      await new Promise(r => setTimeout(r, 200));
      document.getElementById('messages').scrollTop = 0;
      return document.querySelector('#thread-title').textContent;
    `);
    await sleep(300);
    const shot2file = await cdp.shot(path.join(OUT, 'units-error.png'), false);

    // phone-sized layout: the thread strip must stay reachable
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: 'about:blank' });
    await sleep(400);
    await cdp.send('Page.navigate', { url: PAGE + '?mobile=1' });
    for (let i = 0; i < 24; i++) {
      await sleep(250);
      const n = await cdp.evaluate("return document.querySelectorAll('#messages .cell-out .val').length;");
      if (n >= 9) break;
    }
    await sleep(500);
    const mobile = await cdp.evaluate(`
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
        per: Array.from(document.querySelectorAll('#messages .cell')).map(c => (c.querySelector('.cell-out .val') ? 'out' : 'NOOUT:' + c.innerText.replace(/\s+/g, ' ').slice(0, 50))).slice(0, 4)
      };
    `);
    check('phone: thread strip visible', mobile.strip !== 'none' && mobile.threads === 4, mobile.strip + ', ' + mobile.threads + ' threads');
    check('phone: no sideways scroll', !mobile.overflow, 'scrollWidth vs vw ' + mobile.vw);
    check('phone: math and cells render', mobile.katex > 0 && mobile.vals.some(v => v.includes('10.38 pN')), JSON.stringify(mobile.per));
    const shot3 = await cdp.shot(path.join(OUT, 'mobile.png'), false);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

    const pass = checks.filter(c => c.pass).length;
    for (const c of checks) console.log((c.pass ? 'PASS ' : 'FAIL ') + c.name + (c.pass ? '' : '   >> ' + String(c.detail).slice(0, 500)));
    console.log('screenshots: ' + shot1 + ' , ' + shot2file + ' , ' + shot3 + ' (' + shot2 + ')');
    console.log(`\n${pass}/${checks.length} checks passed`);
    if (pass !== checks.length) process.exitCode = 1;
  } finally {
    chrome.kill('SIGKILL');
  }
})().catch(e => { console.error('FAILED', e); process.exit(1); });
