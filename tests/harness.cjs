// A small stand-in browser so the real Weather scripts can run under Node.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const NOW = Date.parse('2026-12-29T10:00:00Z');

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const decode = (s) => s.replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos|nbsp|mdash|ndash|rarr|times|middot);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rarr: '→', times: '×', middot: '·' }[e.toLowerCase()];
});

const selectors = new Map();
function parseSelector(sel) {
  if (!selectors.has(sel)) selectors.set(sel, compileSelector(sel));
  return selectors.get(sel);
}

function compileSelector(sel) {
  return sel.split(',').map((part) => part.trim().split(/\s+/).map((chunk) => {
    const tests = [];
    const re = /:not\(([^)]*)\)|\[([\w-]+)(?:="([^"]*)")?\]|\.([\w-]+)|#([\w-]+)|^([\w-]+)/g;
    let m;
    let used = 0;
    while ((m = re.exec(chunk))) {
      used += m[0].length;
      const [, not, attr, val, cls, id, tag] = m;
      if (not) { const inner = parseSelector(not); tests.push((el) => !inner.some((c) => c[0](el))); }
      else if (attr) tests.push((el) => el.hasAttribute(attr) && (val === undefined || el.getAttribute(attr) === val));
      else if (cls) tests.push((el) => el.classList.contains(cls));
      else if (id) tests.push((el) => el.id === id);
      else if (tag) tests.push((el) => el.tag === tag);
    }
    if (used !== chunk.length) throw new Error(`Unsupported selector ${sel}`);
    return (el) => tests.every((t) => t(el));
  }));
}

function matchesChain(el, chain) {
  let i = chain.length - 1;
  if (!chain[i](el)) return false;
  for (let p = el.parentElement; i > 0 && p; p = p.parentElement) if (chain[i - 1](p)) i--;
  return i === 0;
}

class Target {
  constructor() { this.listeners = {}; }
  addEventListener(type, fn, opts) { (this.listeners[type] ||= []).push({ fn, once: opts && opts.once }); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((l) => l.fn !== fn); }
  fire(type, init = {}) {
    const e = { type, target: this, detail: 1, button: 0, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...init };
    for (let n = this; n && !e.stopped; n = n.parentElement || n.bubbleTo) {
      e.currentTarget = n;
      for (const l of [...(n.listeners[type] || [])]) {
        if (l.once) n.removeEventListener(type, l.fn);
        l.fn.call(n, e);
      }
    }
    return e;
  }
}

class El extends Target {
  constructor(doc, tag) {
    super();
    this.doc = doc;
    this.tag = tag.toLowerCase();
    this.attrs = new Map();
    this.nodes = [];
    this.parentElement = null;
    this.value = '';
    this.scrollLeft = 0;
    this.clientWidth = 600;
    this.offsetHeight = 100;
    this.scrollWidth = 600;
    const el = this;
    this.classList = {
      contains: (c) => el.className.split(/\s+/).includes(c),
      add: (...cs) => { el.className = [...new Set([...el._classes(), ...cs])].join(' '); },
      remove: (...cs) => { el.className = el._classes().filter((c) => !cs.includes(c)).join(' '); },
      toggle: (c, on = !el.classList.contains(c)) => { if (on) el.classList.add(c); else el.classList.remove(c); return !!on; },
    };
    const name = (k) => 'data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
    this.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === 'string' && el.hasAttribute(name(k)) ? el.getAttribute(name(k)) : undefined),
      set: (_, k, v) => { el.setAttribute(name(k), v); return true; },
    });
  }
  _classes() { return this.className.split(/\s+/).filter(Boolean); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  get open() { return this.hasAttribute('open'); }
  set open(v) { this.toggleAttribute('open', !!v); }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(v) { this.toggleAttribute('hidden', !!v); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  removeAttribute(k) { this.attrs.delete(k); }
  hasAttribute(k) { return this.attrs.has(k); }
  toggleAttribute(k, on = !this.hasAttribute(k)) { if (on) this.setAttribute(k, ''); else this.removeAttribute(k); return !!on; }
  get children() { return this.nodes.filter((n) => typeof n !== 'string'); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] || null; }
  get nextElementSibling() {
    const sibs = this.parentElement ? this.parentElement.children : [];
    return sibs[sibs.indexOf(this) + 1] || null;
  }
  get isConnected() { let n = this; while (n.parentElement) n = n.parentElement; return n === this.doc.documentElement; }
  appendChild(c) { c.remove(); c.parentElement = this; this.nodes.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  remove() {
    if (!this.parentElement) return;
    this.parentElement.nodes = this.parentElement.nodes.filter((n) => n !== this);
    this.parentElement = null;
  }
  replaceChildren(...cs) { this.nodes.forEach((n) => { if (n instanceof El) n.parentElement = null; }); this.nodes = []; this.append(...cs); }
  contains(o) { for (let n = o; n; n = n.parentElement) if (n === this) return true; return false; }
  get textContent() { return this.nodes.map((n) => (n instanceof El ? n.textContent : n)).join(''); }
  set textContent(v) { this.replaceChildren(); if (v !== '' && v != null) this.nodes.push(String(v)); }
  set innerHTML(html) { this.replaceChildren(); parseHTML(this.doc, this, String(html)); }
  get innerHTML() { return this.nodes.map((n) => (n instanceof El ? n.outerHTML : n)).join(''); }
  get outerHTML() {
    const a = [...this.attrs].map(([k, v]) => ` ${k}="${v}"`).join('');
    return `<${this.tag}${a}>${this.innerHTML}</${this.tag}>`;
  }
  matches(sel) { return parseSelector(sel).some((c) => matchesChain(this, c)); }
  closest(sel) {
    const chains = parseSelector(sel);
    for (let n = this; n; n = n.parentElement) if (chains.some((c) => matchesChain(n, c))) return n;
    return null;
  }
  querySelectorAll(sel) {
    const chains = parseSelector(sel);
    const out = [];
    const walk = (n) => { for (const c of n.children) { if (chains.some((ch) => matchesChain(c, ch))) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) {
    const chains = parseSelector(sel);
    const walk = (n) => {
      for (const c of n.nodes) {
        if (typeof c === 'string') continue;
        if (chains.some((ch) => matchesChain(c, ch))) return c;
        const found = walk(c);
        if (found) return found;
      }
      return null;
    };
    return walk(this);
  }
  focus() { this.doc.activeElement = this; }
  blur() { if (this.doc.activeElement === this) this.doc.activeElement = this.doc.body; }
  scrollTo(o) { if (o && o.left != null) this.scrollLeft = o.left; }
  scrollIntoView() {}
  setPointerCapture() {}
  getBoundingClientRect() {
    const width = this.parentElement?.classList.contains('hourly-measure') ? 60 : 600;
    return { left: 0, top: 0, width, height: 320, right: width, bottom: 320 };
  }
  getContext() { return null; }
}

function parseHTML(doc, root, html) {
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+|<)/gi;
  let cur = root;
  let m;
  while ((m = re.exec(html))) {
    const [, close, open, attrs, self, text] = m;
    if (text) cur.nodes.push(decode(text));
    else if (close) {
      for (let n = cur; n && n !== root; n = n.parentElement) if (n.tag === close.toLowerCase()) { cur = n.parentElement; break; }
    } else if (open) {
      const el = new El(doc, open);
      for (const a of attrs.matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        el.setAttribute(a[1], decode(a[2] ?? a[3] ?? a[4] ?? ''));
      }
      cur.appendChild(el);
      if (!self && !VOID.has(el.tag)) cur = el;
    }
  }
}

function forecast({ rain = [0, 0, 0.2, 0.6, 0.8, 0.4, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0] } = {}) {
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2026, 11, 29 + i)).toISOString().slice(0, 10));
  const time = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`));
  const high = (i) => 10 + (i % 5);
  const low = (i) => 2 + (i % 3);
  const hourly = { time };
  const H = {
    temperature_2m: (i) => { const d = Math.floor(i / 24), h = i % 24; return h >= 8 && h < 16 ? (h === 12 ? high(d) : high(d) - 2) : low(d); },
    apparent_temperature: (i) => H.temperature_2m(i) - 2,
    dew_point_2m: (i) => H.temperature_2m(i) - 4,
    weather_code: () => 3,
    precipitation_probability: () => 20,
    precipitation: () => 0,
    snowfall: () => 0,
    wind_speed_10m: () => 10,
    wind_direction_10m: () => 225,
    wind_gusts_10m: () => 18,
    relative_humidity_2m: () => 70,
    cloud_cover: () => 80,
    visibility: () => 16000,
    pressure_msl: () => 1012,
    shortwave_radiation: (i) => (i % 24 >= 8 && i % 24 < 16 ? 300 : 0),
    is_day: (i) => (i % 24 >= 8 && i % 24 < 16 ? 1 : 0),
  };
  for (const k in H) hourly[k] = time.map((_, i) => H[k](i));
  const D = {
    temperature_2m_max: high, temperature_2m_min: low,
    apparent_temperature_max: (i) => high(i) - 2, apparent_temperature_min: (i) => low(i) - 2,
    sunrise: (i) => `${days[i]}T08:00`, sunset: (i) => `${days[i]}T16:00`,
    precipitation_probability_max: () => 20, uv_index_max: () => 1, uv_index_clear_sky_max: () => 1,
    sunshine_duration: () => 3600, daylight_duration: () => 28800, shortwave_radiation_sum: () => 2.5,
  };
  const daily = { time: days };
  for (const k in D) daily[k] = days.map((_, i) => D[k](i));
  const current = {
    time: '2026-12-29T10:00', temperature_2m: 8, relative_humidity_2m: 70, apparent_temperature: 6, weather_code: 3,
    wind_speed_10m: 10, wind_direction_10m: 225, wind_gusts_10m: 18, is_day: 1, surface_pressure: 1010,
    pressure_msl: 1012, cloud_cover: 80, precipitation: 0, snowfall: 0, visibility: 16000, dew_point_2m: 4, cape: 0,
  };
  const minutely_15 = {
    time: rain.map((_, i) => new Date(NOW + i * 15 * 60000).toISOString().slice(0, 16)),
    precipitation: rain,
  };
  return { latitude: 51.51, longitude: -0.13, timezone: 'UTC', utc_offset_seconds: 0, current, hourly, daily, minutely_15 };
}

const page = read('index.html');
const scripts = [...page.matchAll(/<script src="([^"?]+)/g)].map((m) => m[1]);
const bundle = new vm.Script(`${scripts.map(read).join('\n;\n')}\n;({ App, UI, Utils, API, CONFIG, WeatherIcons, EarthSky, Store: window.Store })`);

function boot({ storage = new Map(), online = true, weather = forecast(), blocked = false, timers = false } = {}) {
  const doc = new Target();
  const root = new El(doc, 'root');
  parseHTML(doc, root, page);
  doc.documentElement = root.children[0];
  doc.documentElement.parentElement = null;
  doc.documentElement.bubbleTo = doc;
  doc.body = doc.documentElement.querySelector('body');
  doc.activeElement = doc.body;
  doc.hidden = false;
  doc.adoptedStyleSheets = [];
  doc.createElement = (t) => new El(doc, t);
  doc.querySelector = (s) => doc.documentElement.querySelector(s);
  doc.querySelectorAll = (s) => doc.documentElement.querySelectorAll(s);
  doc.getElementById = (id) => doc.querySelector('#' + id);

  const guard = () => { if (blocked) throw new Error('Storage is blocked'); };
  const localStorage = {
    getItem: (k) => { guard(); return storage.has(k) ? storage.get(k) : null; },
    setItem: (k, v) => { guard(); storage.set(k, String(v)); },
    removeItem: (k) => { guard(); storage.delete(k); },
    clear: () => { throw new Error('localStorage.clear() must not be used'); },
  };
  const net = { online, fail: false, calls: [], weather };
  const fetch = async (url, opts) => {
    net.calls.push({ url: String(url), opts });
    if (!net.online || net.fail) throw new TypeError('Failed to fetch');
    const u = new URL(url);
    let body;
    if (u.hostname.startsWith('geocoding')) body = { results: [{ name: u.searchParams.get('name'), latitude: 51.5074, longitude: -0.1278, country_code: 'GB' }] };
    else if (u.hostname.startsWith('air-quality')) body = { current: { european_aqi: 30, pm2_5: 5 } };
    else body = JSON.parse(JSON.stringify(net.weather));
    return { ok: true, status: 200, json: async () => body };
  };
  const clock = { now: NOW };
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.now); }
    static now() { return clock.now; }
  }
  const logs = [];
  const queue = new Map();
  let timerId = 0;
  // Runs queued timers that were due straight away.
  const flush = () => {
    for (const [id, t] of [...queue]) {
      if (t.ms > 0 || !queue.has(id)) continue;
      queue.delete(id);
      t.fn();
    }
  };
  const win = new Target();
  doc.bubbleTo = win;
  const ctx = Object.assign(win, {
    document: doc, localStorage, fetch, Date: FixedDate, URL, AbortController, Intl,
    console: { log() {}, warn: (...a) => logs.push(a), error: (...a) => logs.push(a), debug: (...a) => logs.push(a) },
    navigator: { get onLine() { return net.online; } },
    setTimeout: (fn, ms = 0) => { if (!timers) return 1; queue.set(++timerId, { fn, ms }); return timerId; },
    clearTimeout: (id) => { queue.delete(id); },
    setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: (fn) => { fn(); return 1; },
    performance: { now: () => 0 },
    getComputedStyle: () => ({}),
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    Image: class {},
    innerWidth: 1000, scrollY: 0, scrollTo() {}, scrollBy(o) { ctx.scrollY += o.top || 0; },
    confirm: () => true,
    location: { reloaded: false, reload() { this.reloaded = true; } },
  });
  ctx.window = ctx.self = ctx.top = ctx;
  vm.createContext(ctx);
  const app = bundle.runInContext(ctx);
  app.App.init();
  const $ = (id) => doc.getElementById(id);
  const shown = (id) => !$(id).classList.contains('hidden');
  const load = (name = 'London', lat = 51.51, lon = -0.13) => app.App.loadWeather(lat, lon, name, 'GB');
  return { ...app, doc, win: ctx, storage, net, clock, logs, $, shown, load, flush };
}

const settle = () => new Promise((r) => setImmediate(r));

module.exports = { boot, forecast, settle, read, ROOT, NOW };
