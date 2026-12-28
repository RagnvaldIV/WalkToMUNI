// index.js with a fake phone: Pebble, GPS, XMLHttpRequest, localStorage and a clock the test moves by hand.
// Covers what the pure modules can't: the refresh policy, the failure messages, never getting stuck.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
process.env.TZ = 'America/Los_Angeles';
const DIR = path.join(__dirname, '..', 'src', 'pkjs');
const CORNER = { latitude: 37.76150, longitude: -122.42830, accuracy: 10 };          // 18th St & Church St
const START = Date.UTC(2026, 11, 21, 20, 0) ;                                        // Monday noon in SF
const NEARBY = 2, ERROR = 9;

// opts: store (localStorage), gps(ok, fail), reply(stopCode, xhr) → calls xhr.answer(status, text) or xhr.onerror()
function phone(opts) {
  let now = START, timers = [], id = 0;
  const sent = [], asked = [], on = {}, store = { ...opts.store };
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(now); }
    static now() { return now; }
  }
  class XHR {
    open(_, url) { this.url = url; }
    send() { const code = /stopCode=(\d+)/.exec(this.url)[1]; asked.push(code); opts.reply(code, this); }
    answer(status, text) { this.status = status; this.responseText = text; this.onload(); }
  }
  const g = { console: { log() {} }, Date: FakeDate, XMLHttpRequest: XHR, Math, JSON,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    navigator: { geolocation: { getCurrentPosition: opts.gps || (ok => ok({ coords: CORNER })) } },
    Pebble: { addEventListener: (n, f) => { on[n] = f; }, openURL() {},
      sendAppMessage: (d, ok) => { sent.push({ ...d }); ok(); } },
    setTimeout: (f, ms) => { timers.push({ id: ++id, at: now + ms, f }); return id; },
    clearTimeout: x => { timers = timers.filter(t => t.id !== x); },
    setInterval: (f, ms) => { timers.push({ id: ++id, at: now + ms, f, every: ms }); return id; } };
  vm.createContext(g);
  const mods = {};
  const load = file => {
    if (mods[file]) return mods[file].exports;
    const m = mods[file] = { exports: {} };
    if (file.endsWith('.json')) return (m.exports = JSON.parse(fs.readFileSync(file, 'utf8')));
    vm.runInContext('(function(module, exports, require) {' + fs.readFileSync(file, 'utf8') + '\n})', g, { filename: file })(
      m, m.exports, r => load(path.resolve(path.dirname(file), r.endsWith('.json') ? r : r + '.js')));
    return m.exports;
  };
  load(path.join(DIR, 'index.js'));
  const run = sec => {
    const end = now + sec * 1000;
    for (;;) {
      const t = timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!t) break;
      now = t.at;
      if (t.every) t.at += t.every; else timers = timers.filter(x => x !== t);
      t.f();
    }
    now = end;
  };
  return { sent, asked, store, run, now: () => now, ready: () => on.ready(), watch: p => on.appmessage({ payload: p }),
    last: () => sent[sent.length - 1] };
}
const visit = (key, t) => ({ MonitoredVehicleJourney: { LineRef: key.split('|')[0], DirectionRef: key.split('|')[1], VehicleRef: '1',
  MonitoredCall: { ExpectedArrivalTime: new Date(t).toISOString() } } });
const body = (keys, t0) => JSON.stringify({ ServiceDelivery: { StopMonitoringDelivery: { MonitoredStopVisit:
  keys.flatMap(k => [20, 40, 60, 80].map(m => visit(k, t0 + m * 60000))) } } });
const good = (code, xhr) => xhr.answer(200, body(['33|IB', '33|OB', 'J|IB', 'J|OB'], START));
const withKey = favs => ({ key511: '"test"', favs: JSON.stringify(favs.map(k => ({ k, sch: null }))) });
const flags = m => m.CARDS.split('\x1e').map(r => r.split('\x1f')).map(f => [f[0], f[10]]);

test('index: favorites only at first; nearby routes after the watch asks (VALUE 1), and from then on', () => {
  const p = phone({ store: withKey(['33|IB']), reply: good });
  p.ready();
  assert.equal(p.last().TYPE, NEARBY);
  assert.equal(p.last().MORE, 0);
  assert.deepEqual(flags(p.last()), [['33|IB', '0']]);
  const before = p.asked.length;
  assert.ok(before <= 3);
  p.watch({ TYPE: 1, VALUE: 1 });
  assert.equal(p.last().MORE, 1);
  assert.deepEqual(flags(p.last())[0], ['33|IB', '0']);
  assert.ok(flags(p.last()).length > 1 && flags(p.last()).slice(1).every(f => f[1] === '1'));
  assert.ok(p.asked.length - before <= 3, 'the favorites came from the cache');
  p.watch({ TYPE: 1, VALUE: 0 });
  assert.equal(p.last().MORE, 1);
});

test('index: nearby cards straight away without favorites; also when the favorite has no catchable bus', () => {
  const none = phone({ store: withKey([]), reply: good });
  none.ready();
  assert.equal(none.last().MODE, 0);
  assert.ok(flags(none.last()).every(f => f[1] === '1'));
  const gone = phone({ store: withKey(['33|IB']), reply: (c, x) => x.answer(200, body(['J|IB'], START)) });
  gone.ready();
  assert.equal(gone.sent.length, 1);
  assert.deepEqual(flags(gone.last()), [['J|IB', '1']]);
});

test('index: no key but favorites saved → key error, never a request', () => {
  const p = phone({ store: { favs: withKey(['33|IB']).favs }, reply: good });
  p.ready();
  assert.deepEqual([p.last().TYPE, p.last().VALUE], [ERROR, 3]);
  assert.equal(p.asked.length, 0);
});

test('index: demo without key and favorites: no GPS, no requests, times count down, ends when set up', () => {
  let gps = 0;
  const p = phone({ store: {}, reply: good, gps: ok => { gps++; ok({ coords: CORNER }); } });
  p.ready();
  const first = p.last();
  assert.deepEqual([first.TYPE, first.MODE, first.DEMO, first.NFAV], [NEARBY, 0, 1, 0]);
  assert.deepEqual(flags(first).slice(0, 2), [['33|IB', '0'], ['J|IB', '0']]);
  assert.ok(flags(first).slice(2).some(f => f[1] === '1'), 'nearby routes are there too');
  const dep = m => +m.CARDS.split('\x1f')[8].split(/[+-]/)[0];
  p.watch({ TYPE: 1, VALUE: 0 });
  assert.equal(dep(p.last()), dep(first), 'a refresh keeps the same bus');
  p.run(3600);
  assert.equal(p.last().DEMO, 1);
  assert.ok(dep(p.last()) > p.now() / 1000 - 600);
  assert.equal(gps + p.asked.length, 0);
  p.watch({ TYPE: 5, KEY: '33|IB' });                          // added a favorite: real use starts
  assert.deepEqual([p.last().TYPE, p.last().VALUE], [ERROR, 3]);
  p.store.key511 = '"test"';
  p.watch({ TYPE: 1, VALUE: 0 });
  assert.deepEqual([p.last().TYPE, p.last().DEMO], [NEARBY, 0]);
});

test('index: in the demo, "Add nearby route" still lists the routes really around you', () => {
  const p = phone({ store: {}, reply: good });
  p.ready();
  p.watch({ TYPE: 3 });
  assert.equal(p.last().TYPE, 4);
  assert.ok(p.last().ROUTES.length > 0);
});

test('index: GPS denied, or never answering, gives an error and the next try works', () => {
  let mode = 'silent';
  const gps = (ok, fail) => { if (mode === 'ok') ok({ coords: CORNER }); if (mode === 'denied') fail({ code: 1, message: '' }); };
  const p = phone({ store: withKey(['33|IB']), reply: good, gps });
  p.ready();
  assert.equal(p.sent.length, 0);
  p.run(21);
  assert.deepEqual([p.last().TYPE, p.last().VALUE], [ERROR, 1]);
  mode = 'denied';
  p.watch({ TYPE: 1, VALUE: 0 });
  assert.match(p.last().TEXT, /Location is off/);
  mode = 'ok';
  p.watch({ TYPE: 1, VALUE: 0 });
  assert.equal(p.last().TYPE, NEARBY);
});

test('index: 511 never answering → "No network" after 15 s, not stuck; offline costs no budget', () => {
  let mode = 'silent';
  const p = phone({ store: withKey(['33|IB']), reply: (c, x) => { if (mode === 'ok') good(c, x); if (mode === 'offline') x.onerror(); } });
  p.ready();
  p.run(16);
  assert.deepEqual([p.last().TYPE, p.last().VALUE], [ERROR, 2]);
  const stamps = JSON.parse(p.store.stamps511).length;
  mode = 'offline';
  p.watch({ TYPE: 1, VALUE: 0 });
  assert.equal(p.last().VALUE, 2);
  assert.equal(JSON.parse(p.store.stamps511).length, stamps);
  mode = 'ok';
  p.watch({ TYPE: 1, VALUE: 0 });
  assert.equal(p.last().TYPE, NEARBY);
});

test('index: rate limited by 511 → error 4, and the timer leaves 511 alone for 10 minutes', () => {
  const p = phone({ store: withKey(['33|IB']), reply: (c, x) => x.answer(429, '') });
  p.ready();
  assert.deepEqual([p.last().TYPE, p.last().VALUE], [ERROR, 4]);
  const n = p.asked.length;
  p.run(9 * 60);
  assert.equal(p.asked.length, n);
  p.run(2 * 60);
  assert.ok(p.asked.length > n);
});

test('index: an hour open on the nearby cards stays within the request budget', () => {
  const p = phone({ store: withKey(['33|IB']), reply: (c, x) => x.answer(200, body(['33|IB', '33|OB', 'J|IB', 'J|OB'], p.now())) });
  p.ready();
  p.watch({ TYPE: 1, VALUE: 1 });
  p.run(3590);                                    // just inside the sliding hour
  assert.ok(p.asked.length <= 50, String(p.asked.length));
  assert.ok(p.sent.every(m => m.TYPE === NEARBY));
});
