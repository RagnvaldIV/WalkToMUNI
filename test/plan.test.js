// plan.js: GPS fix + favorites + 511 replies → NEARBY message, on the real stop index and the real
// saved 511 reply (stop 13322, 18th St & Church St, three 33 inbound buses).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
process.env.TZ = 'America/Los_Angeles';          // schedules and part-time windows use local time
const plan = require('../src/pkjs/lib/plan.js');
const stops = require('../src/pkjs/lib/stops.js');
const sf511 = require('../src/pkjs/lib/sf511.js');

const IDX = require('../src/pkjs/stops.json');
const ALL = stops.expand(IDX);
const DEPS = sf511.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'stopmonitoring.json'), 'utf8'));
const CORNER = { lat: 37.76150, lon: -122.42830 };            // 18th St & Church St
const SET = { range: 10, pace: 'normal', headroom: 0, sort: 'leave' };
const DATE = new Date(Date.UTC(2026, 11, 21, 2, 45));         // Sunday 6:45 pm in SF, just after the reply
const NOW = DATE.getTime() / 1000;
const always = k => ({ k, sch: null });

test('plan: cards for an always-on favorite, from the real 511 reply', () => {
  const p = plan.prepare(IDX, ALL, CORNER, [always('33|IB')], SET, DATE, 50);
  assert.equal(p.mode, plan.MODE.cards);
  assert.ok(p.fetch.length >= 1 && p.fetch.length <= 3);
  assert.equal(p.fetch[0], '13322', 'the nearest 33 inbound stop is asked first');
  const m = plan.finish(IDX, p, { 13322: DEPS }, SET, DATE, NOW);
  assert.equal(m.mode, plan.MODE.cards);
  assert.equal(m.cards.length, 1);
  const c = m.cards[0];
  assert.equal(c.k, '33|IB');
  assert.equal(c.s, '18th St & Church St');
  assert.equal(c.h, 'Sacramento + Cherry');
  assert.equal(c.c, '#55AA00');
  assert.equal(c.w, 1);
  assert.equal(c.d.length, 3);
  assert.deepEqual(c.d.map(d => d.rt), [1, 1, 0]);
});

test('plan: headroom and walk make the first bus uncatchable', () => {
  const p = plan.prepare(IDX, ALL, CORNER, [always('33|IB')], SET, DATE, 50);
  const late = NOW + 15 * 60;                                  // 7:00 pm: first bus is 49 s away
  const m = plan.finish(IDX, p, { 13322: DEPS }, { ...SET, headroom: 5 }, DATE, late);
  assert.equal(m.cards[0].d.length, 2);
});

test('plan: departures of other routes at the stop are ignored', () => {
  const p = plan.prepare(IDX, ALL, CORNER, [always('33|IB'), always('J|IB')], SET, DATE, 50);
  const m = plan.finish(IDX, p, { 13322: DEPS }, SET, DATE, NOW);
  assert.deepEqual(m.cards.map(c => c.k), ['33|IB'], 'no J departures in this reply, so no J card');
});

test('plan: prompt when no favorite is active nearby; routes list nearby keys', () => {
  const p = plan.prepare(IDX, ALL, CORNER, [always('38R|IB')], SET, DATE, 50);
  assert.equal(p.mode, plan.MODE.prompt);
  assert.ok(p.looked && p.fetch.length >= 1 && p.fetch.length <= 3, 'nearby routes are looked up instead');
  const m = plan.finish(IDX, p, {}, SET, DATE, NOW);
  assert.equal(m.mode, plan.MODE.prompt);
  const keys = m.routes.map(r => r.k);
  assert.ok(keys.includes('33|IB') && keys.includes('J|IB'));
  assert.ok(!keys.includes('NOWL|IB'), 'owl is not running at 6:45 pm');
  assert.equal(m.routes[0].w, 1, 'nearest first');
});

test('plan: a scheduled favorite outside its window gives the prompt; inside it, a card marked sc', () => {
  const fav = { k: '33|IB', sch: { days: [0], from: 18 * 60, to: 19 * 60 } };   // Sundays 6–7 pm
  const pIn = plan.prepare(IDX, ALL, CORNER, [fav], SET, DATE, 50);
  const m = plan.finish(IDX, pIn, { 13322: DEPS }, SET, DATE, NOW);
  assert.equal(m.cards[0].sc, 1);
  const later = new Date(DATE.getTime() + 2 * 3600e3);
  assert.equal(plan.prepare(IDX, ALL, CORNER, [fav], SET, later, 50).mode, plan.MODE.prompt);
});

test('plan: no stops in range out at sea', () => {
  const p = plan.prepare(IDX, ALL, { lat: 37.70, lon: -122.60 }, [always('33|IB')], SET, DATE, 50);
  assert.equal(p.mode, plan.MODE.nostops);
  assert.deepEqual(plan.finish(IDX, p, {}, SET, DATE, NOW), { mode: plan.MODE.nostops });
});

test('plan: no catchable bus at the fetched stops falls back to the prompt', () => {
  const p = plan.prepare(IDX, ALL, CORNER, [always('33|IB')], SET, DATE, 50);
  const m = plan.finish(IDX, p, { 13322: DEPS }, SET, DATE, NOW + 3 * 3600);
  assert.equal(m.mode, plan.MODE.prompt);
});

test('plan: no budget → nothing to fetch', () => {
  assert.deepEqual(plan.prepare(IDX, ALL, CORNER, [always('33|IB')], SET, DATE, 0).fetch, []);
});

test('plan: chooseStops takes the nearest stop of each key first, no repeats', () => {
  const c = (key, id, m) => ({ key, stop: { id }, walk: { m, min: 1 } });
  const cands = [c('A', 's1', 100), c('A', 's2', 200), c('B', 's1', 100), c('B', 's3', 150), c('C', 's4', 300), c('A', 's5', 50)];
  assert.deepEqual(plan.chooseStops(cands, 3), ['s5', 's1', 's4']);
  assert.deepEqual(plan.chooseStops(cands, 10), ['s5', 's1', 's4', 's3', 's2']);
});

test('plan: request budget over a sliding hour', () => {
  const now = 1e9;
  assert.equal(plan.budgetLeft([], now, 50), 50);
  assert.equal(plan.budgetLeft([now - 10, now - 3599, now - 3600, now - 7200], now, 50), 48);
  assert.deepEqual(plan.pruneStamps([now - 10, now - 4000], now), [now - 10]);
});

test('plan: no favorite nearby → cards for nearby routes (decision 15)', () => {
  const p = plan.prepare(IDX, ALL, CORNER, [always('38R|IB')], SET, DATE, 50);
  const m = plan.finish(IDX, p, { 13322: DEPS }, SET, DATE, NOW);
  assert.equal(m.mode, plan.MODE.cards);
  assert.deepEqual(m.cards.map(c => [c.k, c.nb]), [['33|IB', 1]]);
  assert.equal(m.more, plan.MORE.yes);
});

test('plan: nearby routes follow the favorites, only when asked, without repeating them', () => {
  const now = DATE.getTime() / 1000, d = (key, min) => ({ key, t: now + min * 60, rt: 1 });
  const favs = [always('33|IB')];
  const less = plan.prepare(IDX, ALL, CORNER, favs, SET, DATE, 50);
  assert.equal(less.looked, false);
  assert.equal(plan.finish(IDX, less, { 13322: DEPS }, SET, DATE, NOW).more, plan.MORE.no);
  const p = plan.prepare(IDX, ALL, CORNER, favs, SET, DATE, 50, true);
  assert.ok(p.fetch.length <= 6 && new Set(p.fetch).size === p.fetch.length);
  assert.deepEqual(p.fetch.slice(0, less.fetch.length), less.fetch, 'favorites keep their requests');
  assert.ok(p.others.every(c => c.key !== '33|IB' && c.key !== 'NOWL|IB'));
  const deps = {};
  p.fetch.forEach(id => { deps[id] = [d('33|IB', 30), d('33|OB', 12), d('J|IB', 14), d('J|OB', 16)]; });
  const m = plan.finish(IDX, p, deps, SET, DATE, now);
  assert.equal(m.cards[0].k, '33|IB', 'the favorite is first although it leaves last');
  assert.ok(m.cards.length > 1);
  assert.deepEqual(m.cards.map(c => c.nb), m.cards.map((c, i) => i ? 1 : 0));
});

test('plan: the budget goes to favorites first; more = failed when nearby stops got no answer', () => {
  const p = plan.prepare(IDX, ALL, CORNER, [always('33|IB')], SET, DATE, 1, true);
  assert.deepEqual(p.fetch, ['13322']);
  const far = plan.prepare(IDX, ALL, CORNER, [always('33|IB')], SET, DATE, 50, true);
  far.others = far.others.filter(c => c.stop.id !== '13322');
  const m = plan.finish(IDX, far, { 13322: DEPS }, SET, DATE, NOW);
  assert.equal(m.more, plan.MORE.failed);
  assert.equal(m.cards.length, 1, 'the favorite still shows');
});
