// Manejo minimo de Chrome por el protocolo DevTools, sin dependencias: usa el Chrome instalado y el
// WebSocket que ya trae Node. Lo usa scripts/capturas/capturar.mjs.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHROME_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

// el puerto de depuracion lo elige Chrome (0 = uno libre al azar) y lo escribe en DevToolsActivePort: con un
// puerto fijo, otro script en la misma maquina puede conectarse a esta pestaña y alterar las capturas
export async function launchChrome({ chrome } = {}) {
  const exe = chrome ?? CHROME_PATHS.find((p) => existsSync(p));
  if (!exe) throw new Error('No encontre Chrome ni Edge; pasa la ruta con --chrome.');
  const userDir = mkdtempSync(join(tmpdir(), 'capturas-'));
  const proc = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${userDir}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--lang=es-MX',
    '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try {
      const [port] = readFileSync(join(userDir, 'DevToolsActivePort'), 'utf8').split(/\s+/);
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) {
        const cdp = new Cdp(page.webSocketDebuggerUrl);
        await cdp.open();
        return {
          cdp,
          close: async () => {
            try { await cdp.send('Browser.close'); } catch { /* ya cerrado */ }
            proc.kill();
            await sleep(500);
            try { rmSync(userDir, { recursive: true, force: true }); } catch { /* Windows a veces lo retiene */ }
          },
        };
      }
    } catch { /* todavia arrancando */ }
    await sleep(200);
  }
  proc.kill();
  throw new Error('Chrome no abrio el puerto de depuracion.');
}

class Cdp {
  constructor(url) {
    this.url = url;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Set();
  }

  open() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (e) => reject(e));
      this.ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: ok, reject: ko } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) ko(new Error(`${msg.error.message} (${msg.error.code})`));
          else ok(msg.result);
        } else if (msg.method) {
          for (const l of this.listeners) l(msg);
        }
      });
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  waitFor(method, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.listeners.delete(l); reject(new Error(`Tiempo agotado esperando ${method}`)); }, timeout);
      const l = (msg) => {
        if (msg.method === method) { clearTimeout(t); this.listeners.delete(l); resolve(msg.params); }
      };
      this.listeners.add(l);
    });
  }
}

// busca un elemento visible por etiqueta accesible, title, placeholder o texto exacto; con `within` busca
// dentro de otro elemento. Devuelve el rectangulo del elemento clicable mas cercano, ya centrado en pantalla.
const FINDER = `(q) => {
  const norm = (t) => (t || '').replace(/\\s+/g, ' ').trim();
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const CLICKABLE = 'button, a, [role=button], [role=option], [role=tab], [role=combobox], [role=menuitem], [role=checkbox], [role=switch], input, textarea, select, label, summary';
  const matches = (el, c) => {
    if (c.has && !el.querySelector(c.has)) return false;
    if (c.label !== undefined) return norm(el.getAttribute('aria-label')) === c.label || norm(el.getAttribute('title')) === c.label;
    if (c.labelStarts !== undefined) return norm(el.getAttribute('aria-label')).startsWith(c.labelStarts) || norm(el.getAttribute('title')).startsWith(c.labelStarts);
    if (c.placeholder !== undefined) return el.getAttribute('placeholder') === c.placeholder;
    if (c.text !== undefined) return norm(el.innerText ?? el.value) === c.text;
    if (c.textStarts !== undefined) return norm(el.innerText).startsWith(c.textStarts);
    if (c.textHas !== undefined) return norm(el.innerText).includes(c.textHas);
    return true;
  };
  const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
  const resolve = (c, root) => {
    const pool = Array.from(root.querySelectorAll(c.css || '*')).filter(visible).filter((el) => matches(el, c));
    pool.sort((a, b) => area(a) - area(b));
    return pool[c.nth || 0] || null;
  };
  let root = document;
  if (q.within) { root = resolve(q.within, document); if (!root) return { error: 'no encontre el contenedor ' + JSON.stringify(q.within) }; }
  let el = resolve(q, root);
  if (!el) return { error: 'no encontre ' + JSON.stringify(q) };
  if (!q.exact) el = el.closest(CLICKABLE) || el;
  el.scrollIntoView({ block: 'center', inline: 'center' });
  document.querySelectorAll('[data-cap-target]').forEach((x) => x.removeAttribute('data-cap-target'));
  el.setAttribute('data-cap-target', '1');
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, tag: el.tagName, text: norm(el.innerText).slice(0, 60) };
}`;

export class Page {
  constructor(cdp, base) {
    this.cdp = cdp;
    this.base = base;
  }

  async init() {
    await this.cdp.send('Page.enable');
    await this.cdp.send('Runtime.enable');
    await this.cdp.send('Network.enable');
  }

  async viewport(width, height, mobile = false) {
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await this.cdp.send('Emulation.setTouchEmulationEnabled', mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  }

  async setCookie(cookieHeader) {
    await this.cdp.send('Network.clearBrowserCookies');
    for (const pair of cookieHeader.split(';').map((s) => s.trim()).filter(Boolean)) {
      const i = pair.indexOf('=');
      await this.cdp.send('Network.setCookie', {
        name: pair.slice(0, i), value: pair.slice(i + 1), domain: new URL(this.base).hostname, path: '/', httpOnly: true,
      });
    }
  }

  async eval(expression) {
    const r = await this.cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`Error en la pagina: ${r.exceptionDetails.text} ${r.exceptionDetails.exception?.description ?? ''}`);
    return r.result.value;
  }

  async goto(path) {
    const loaded = this.cdp.waitFor('Page.loadEventFired', 30000);
    await this.cdp.send('Page.navigate', { url: this.base + path });
    await loaded;
    await this.settle();
  }

  // espera a que la pagina deje de cambiar (sin peticiones de red visibles para nosotros: pausa fija)
  async settle(ms = 900) {
    await sleep(ms);
  }

  async waitText(text, timeout = 15000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await this.eval(`document.body.innerText.includes(${JSON.stringify(text)})`)) return;
      await sleep(200);
    }
    throw new Error(`No aparecio el texto "${text}"`);
  }

  async waitGone(text, timeout = 15000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (!(await this.eval(`document.body.innerText.includes(${JSON.stringify(text)})`))) return;
      await sleep(200);
    }
    throw new Error(`El texto "${text}" no desaparecio`);
  }

  async find(q, timeout = 10000) {
    const end = Date.now() + timeout;
    let last;
    while (Date.now() < end) {
      last = await this.eval(`(${FINDER})(${JSON.stringify(q)})`);
      if (last && !last.error) return last;
      await sleep(250);
    }
    throw new Error(last?.error ?? `no encontre ${JSON.stringify(q)}`);
  }

  async click(q) {
    const r = await this.find(q);
    await sleep(150);
    const x = r.x + r.w / 2;
    const y = r.y + r.h / 2;
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await this.settle(500);
    return r;
  }

  // escribe como una persona: enfoca, borra lo que hubiera y teclea el texto
  async type(q, text) {
    await this.click(q);
    await this.eval(`(() => { const el = document.querySelector('[data-cap-target]'); el.focus(); if (el.select) el.select(); })()`);
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    if (text) await this.cdp.send('Input.insertText', { text });
    await this.settle(400);
  }

  // pega texto con tabuladores (como al copiar de Excel) en el elemento con foco
  async paste(q, text) {
    await this.click(q);
    await this.eval(`(() => {
      const el = document.activeElement || document.querySelector('[data-cap-target]');
      const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)});
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    })()`);
    await this.settle(600);
  }

  // recuadro rojo alrededor de lo que hay que pulsar
  async highlight(q) {
    await this.find(q);
    await this.eval(`(() => {
      const el = document.querySelector('[data-cap-target]');
      el.dataset.capOutline = el.style.outline; el.dataset.capOffset = el.style.outlineOffset; el.dataset.capShadow = el.style.boxShadow;
      el.style.outline = '3px solid #dc2626'; el.style.outlineOffset = '3px'; el.style.boxShadow = '0 0 0 6px rgba(220,38,38,0.18)';
      el.classList.add('cap-highlight');
    })()`);
  }

  async clearHighlights() {
    await this.eval(`document.querySelectorAll('.cap-highlight').forEach((el) => {
      el.style.outline = el.dataset.capOutline || ''; el.style.outlineOffset = el.dataset.capOffset || ''; el.style.boxShadow = el.dataset.capShadow || '';
      el.classList.remove('cap-highlight');
    })`);
  }

  async screenshot() {
    const { data } = await this.cdp.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }

  // elige una opcion de una lista nativa del navegador (<select>) por el comienzo de su texto
  async selectNative(q, optionStarts, { notHas } = {}) {
    await this.find(q);
    const ok = await this.eval(`(() => {
      const el = document.querySelector('[data-cap-target]');
      const opt = Array.from(el.options).find((o) => o.text.trim().startsWith(${JSON.stringify(optionStarts)}) && !(${JSON.stringify(notHas ?? null)} && o.text.includes(${JSON.stringify(notHas ?? '')})));
      if (!opt) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, opt.value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`La lista no tiene la opción "${optionStarts}"`);
    await this.settle(500);
  }

  // los recibos se abren en otra pestana: se intercepta la direccion para abrirla en esta
  async captureWindowOpen() {
    await this.eval(`window.open = (u) => { window.__capOpen = u; return null; }`);
  }

  async lastWindowOpen() {
    return this.eval('window.__capOpen || null');
  }

  async pressEscape() {
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await this.settle(500);
  }
}
