// Run with: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const sun = require('../src/pkjs/lib/sun.js');
const schedule = require('../src/pkjs/lib/schedule.js');
const nearby = require('../src/pkjs/lib/nearby.js');
const protocol = require('../src/pkjs/lib/protocol.js');

process.env.TZ = 'America/Los_Angeles';
const SF = { lat: 37.7793, lon: -122.4176 };
const hm = ms => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
const day = ms => new Date(ms).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' });

test('sun: San Francisco times land on the asked-for day and match published values (±3 min)', () => {
  const cases = [['2026-12-20', '7:20 AM', '4:53 PM'], ['2026-06-21', '5:47 AM', '8:34 PM']];
  for (const [d, rise, set] of cases) {
    const t = sun.times(new Date(d + 'T09:00:00-08:00'), SF.lat, SF.lon);
    assert.equal(day(t.rise), new Date(d + 'T12:00:00-08:00').toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles' }));
    const near = (a, b) => Math.abs(new Date('2000/1/1 ' + a) - new Date('2000/1/1 ' + b)) <= 3 * 60000;
    assert.ok(near(hm(t.rise), rise), `${d} rise ${hm(t.rise)} vs ${rise}`);
    assert.ok(near(hm(t.set), set), `${d} set ${hm(t.set)} vs ${set}`);
  }
});

test('sun: isDark', () => {
  assert.equal(sun.isDark('a', 100, 200, 50), true);
  assert.equal(sun.isDark('a', 100, 200, 150), false);
  assert.equal(sun.isDark('a', 100, 200, 200), true);
  assert.equal(sun.isDark('l', 100, 200, 50), false);
  assert.equal(sun.isDark('d', 100, 200, 150), true);
});

test('schedule: weekday morning window', () => {
  const f = { id: 'a', k: 'N|IB', sch: { days: [1, 2, 3, 4, 5], from: 420, to: 600 } };
  assert.equal(schedule.isActive(f, new Date('2026-12-21T08:00:00-08:00')), true);   // Mon 8:00
  assert.equal(schedule.isActive(f, new Date('2026-12-21T10:00:00-08:00')), false);  // end is exclusive
  assert.equal(schedule.isActive(f, new Date('2026-12-20T08:00:00-08:00')), false);  // Sunday
  const a = schedule.active([f, { id: 'b', k: 'J|IB', sch: null }], new Date('2026-12-21T08:00:00-08:00'));
  assert.deepEqual(a.keys.sort(), ['J|IB', 'N|IB']);
  assert.deepEqual(a.schedOnly, ['N|IB']);
  assert.equal(schedule.validate({ days: [], from: 1, to: 2 }), 'Pick at least one day.');
});

test('nearby: soonest catchable stop wins, headroom counts', () => {
  const now = 1_000_000;
  const near = { id: 'near', n: 'Near', lat: 0, lon: 0, rd: ['N|IB'] };
  const far = { id: 'far', n: 'Far', lat: 0, lon: 0, rd: ['N|IB'] };
  const cands = [
    { key: 'N|IB', stop: near, walk: { min: 2, m: 160 }, deps: [{ t: now + 60, rt: 1 }, { t: now + 900, rt: 1 }] },
    { key: 'N|IB', stop: far, walk: { min: 6, m: 480 }, deps: [{ t: now + 420, rt: 1 }] }
  ];
  let p = nearby.pickSoonest(cands, now, 0);
  assert.equal(p[0].stop.id, 'far');            // near's 1-min bus can't be caught; far's 7-min bus can
  assert.equal(p[0].n, 2);
  p = nearby.pickSoonest(cands, now, 5);          // with 5 min headroom, far needs 11 min: miss; near 7 min: 15-min bus
  assert.equal(p[0].stop.id, 'near');
  assert.equal(p[0].catch[0].t, now + 900);
});

test('nearby: walk estimate and range filter', () => {
  const loc = { lat: 37.7793, lon: -122.4176 };
  const stop = { id: 's', n: 'Civic Center Station', lat: 37.7795, lon: -122.4140, rd: ['N|IB', 'J|IB'] };
  const w = nearby.estimateWalk(loc, stop, 'normal');
  assert.ok(w.m > 350 && w.m < 500, String(w.m));
  assert.equal(nearby.candidates(loc, [stop], 10, 'normal', ['J|IB']).length, 1);
  assert.equal(nearby.candidates(loc, [stop], 2, 'normal', null).length, 0);
});

test('protocol: cards round-trip', () => {
  const cards = [{ k: 'N|IB', r: 'N', c: '#0055AA', h: 'Caltrain', s: 'Church St & Duboce Ave', w: 4, m: 310, sc: 1, d: [{ t: 1800000000, rt: 1 }, { t: 1800000600, rt: 0 }], tc: '#000000', nb: 1 }];
  const packed = protocol.packCards(cards);
  assert.ok(!packed.includes('{'));
  assert.deepEqual(protocol.unpackCards(packed), cards);
  assert.equal(protocol.unpackCards(protocol.packCards([{ ...cards[0], tc: undefined }]))[0].tc, '#FFFFFF');
});

test('protocol: routes round-trip', () => {
  const routes = [{ k: '33|IB', r: '33', c: '#55AA00', h: 'Sacramento + Cherry', s: '18th St & Church St', w: 1, fav: 1, sc: 0, tc: '#000000' }];
  assert.deepEqual(protocol.unpackRoutes(protocol.packRoutes(routes)), routes);
});

test('nearby: the chosen stop is held for 2 minutes unless its bus is gone or slipped', () => {
  const now = 1_000_000;
  const cand = (id, min, t) => ({ key: 'N|IB', stop: { id }, walk: { min, m: min * 80 }, deps: [{ t, rt: 1 }] });
  const first = nearby.pickSoonest([cand('a', 2, now + 600), cand('b', 3, now + 660)], now, 0);
  assert.equal(first[0].stop.id, 'a');
  const hold = nearby.makeHold(first, now, null);
  const at = (sec, ta, tb) => nearby.pickSoonest([cand('a', 2, ta), cand('b', 3, tb)], now + sec, 0, hold)[0].stop.id;
  assert.equal(at(60, now + 640, now + 610), 'a', 'b is a little sooner now, but a is held');
  assert.equal(at(130, now + 640, now + 610), 'b', 'the hold has run out');
  assert.equal(at(60, now + 900, now + 610), 'b', "a's bus slipped by 5 minutes");
  assert.equal(at(60, now + 100, now + 610), 'b', "a's bus can't be caught any more");
  const again = nearby.makeHold(first, now + 60, hold);
  assert.equal(again['N|IB'].at, now, 'the hold counts from when the stop was first chosen');
});
