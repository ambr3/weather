const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { boot, read, ROOT } = require('./harness.cjs');

const index = read('index.html');
const offline = read('offline.html');
const scripts = fs.readdirSync(path.join(ROOT, 'js')).map((f) => [`js/${f}`, read(`js/${f}`)]);
const csp = (html) => Object.fromEntries(html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]
  .split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));

test('Only the named weather services can be contacted', () => {
  const { CONFIG } = boot();
  const policy = csp(index);
  assert.deepEqual(policy['default-src'], ["'none'"]);
  assert.deepEqual(policy['script-src'], ["'self'"]);
  assert.deepEqual(policy['style-src'], ["'self'"]);
  assert.deepEqual(policy['img-src'], ["'self'"]);
  assert.deepEqual(policy['font-src'], ["'none'"]);
  assert.deepEqual(policy['connect-src'].sort(), ["'self'", CONFIG.WEATHER_BASE, CONFIG.AIR_QUALITY_BASE, CONFIG.GEOCODING_BASE, CONFIG.MARINE_BASE, CONFIG.ARCHIVE_BASE, CONFIG.SEASONAL_BASE].sort());
  assert.deepEqual(csp(offline)['connect-src'], ["'none'"]);
  for (const html of [index, offline]) {
    assert.doesNotMatch(html.match(/Content-Security-Policy" content="([^"]+)"/)[1], /unsafe|\*/);
    assert.match(html, /<meta name="referrer" content="no-referrer">/);
  }
});

test('Pages load only their own files and have no inline scripts or styles', () => {
  for (const html of [index, offline]) {
    for (const [, src] of html.matchAll(/\ssrc="([^"]+)"/g)) assert.doesNotMatch(src, /^(https?:)?\/\//, src);
    for (const [tag] of html.matchAll(/<link[^>]*>/g)) assert.doesNotMatch(tag, /href="(https?:)?\/\//, tag);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)/);
    assert.doesNotMatch(html, /<style|\sstyle="|\son[a-z]+="/);
    for (const [tag] of html.matchAll(/<a [^>]*target="_blank"[^>]*>/g)) assert.match(tag, /rel="noopener noreferrer"/, tag);
  }
  for (const css of ['seclusa-base.css', 'css/style.css', 'css/responsive.css']) {
    assert.doesNotMatch(read(css), /@import|url\(\s*['"]?(https?:)?\/\//, css);
  }
});

test('The code avoids risky and tracking features', () => {
  const banned = /\beval\(|new Function\b|document\.write|insertAdjacentHTML|\.outerHTML|XMLHttpRequest|WebSocket|sendBeacon|geolocation|getUserMedia|document\.cookie|localStorage\.clear|Notification\b|indexedDB/;
  for (const [file, src] of scripts) {
    assert.doesNotMatch(src, banned, file);
    const hosts = [...src.matchAll(/https?:\/\/([\w.-]+)/g)].map((m) => m[1]).filter((h) => h !== 'www.w3.org');
    for (const h of hosts) assert.match(h, /(^|\.)open-meteo\.com$/, `${file}: ${h}`);
    if (file !== 'js/api.js') assert.doesNotMatch(src, /\bfetch\(/, file);
  }
});

test('The drawn page has no inline styles and each dynamic style is one rule', async () => {
  const a = boot({ timers: true });
  await a.load();
  a.flush();
  for (const mode of a.UI.CHART_MODES) {
    a.UI._setMode(mode);
    assert.equal(a.doc.querySelectorAll('[style]').length, 0);
  }
  assert.ok(a.Utils.dynCSS._map.size > 0);
  for (const [key, rule] of a.Utils.dynCSS._map) {
    assert.match(rule, /^[^{}]+\{[^{}]*\}$/, key);
    assert.doesNotMatch(rule, /NaN|undefined/, key);
  }
});

test('Weather blanks itself when loaded inside another website', () => {
  const a = boot();
  a.win.top = {};
  a.App.init();
  assert.equal(a.doc.body.childElementCount, 0);

  let cleared = false;
  const window = { top: {}, self: {} };
  vm.runInNewContext(read('js/offline.js'), { window, document: { body: { replaceChildren: () => { cleared = true; } } } });
  assert.ok(cleared);
});

test('Every file uses the same version number', () => {
  const sw = read('sw.js');
  const version = sw.match(/const ASSET_VER = '([^']+)'/)[1];
  assert.equal(sw.match(/const VERSION = 'v([^']+)'/)[1], version);
  assert.equal(JSON.parse(read('manifest.json')).version, version);
  for (const html of [index, offline]) {
    const found = [...html.matchAll(/\?v=([\d.]+)/g)].map((m) => m[1]);
    assert.ok(found.length > 0);
    for (const v of found) assert.equal(v, version);
  }
  assert.ok(index.includes(`Version ${version} `));
  assert.ok(index.includes(`Seclusa Weather v${version} `));
});

test('The install manifest points at Weather’s own folder and icons', () => {
  const m = JSON.parse(read('manifest.json'));
  assert.equal(m.start_url, '/weather/');
  assert.equal(m.scope, '/weather/');
  for (const icon of m.icons) assert.ok(fs.existsSync(path.join(ROOT, icon.src)), icon.src);
});

test('Star backgrounds are drawn as small tiles so scrolling stays smooth', () => {
  const css = read('css/style.css');
  const stars = css.split('\n').filter((l) => /radial-gradient\([\d.]+px [\d.]+px at/.test(l));
  assert.ok(stars.length > 100);
  for (const l of stars) assert.match(l, /\/ \d+px \d+px no-repeat[,;]$/, l);
});
