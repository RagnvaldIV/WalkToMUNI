// Stop index tests: src/pkjs/stops.json (built by tools/build-stops.js) against the prototype's sample
// places and against stops checked live with tools/check-511.js on 2026-12-21.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const nearby = require('../src/pkjs/lib/nearby.js');
const stops = require('../src/pkjs/lib/stops.js');
const builder = require('../tools/build-stops.js');

const IDX = require('../src/pkjs/stops.json');
const ALL = stops.expand(IDX);
const byId = Object.fromEntries(ALL.map(s => [s.id, s]));

// The prototype's sample places (docs/prototype.html, "data" section), read from the page itself.
function prototypeStops() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'docs', 'prototype.html'), 'utf8');
  const a = html.indexOf('const both='), b = html.indexOf('].map(([n,lat,lon,rd]', a);
  const src = html.slice(a, b + 1).replace('const STOPS=', 'return (') + ')';
  return new Function(src)().map(([n, lat, lon, rd]) => ({ n, lat, lon, rd }));
}

test('stops: index shape', () => {
  assert.equal(IDX.v, 1);
  assert.ok(ALL.length > 3000, 'Muni has about 3,200 stops');
  for (const s of ALL) {
    assert.match(s.id, /^1\d{4}$/, 'stop codes are 5 digits starting with 1');
    assert.ok(s.lat > 37.6 && s.lat < 37.9 && s.lon > -122.6 && s.lon < -122.3, s.id + ' is in SF');
    assert.ok(s.rd.length > 0);
    for (const k of s.rd) assert.match(k, /^[A-Z0-9]+\|(IB|OB)$/);
  }
});

test('stops: matches what 511 reported live at these stop codes', () => {
  assert.deepEqual(byId['13322'].rd, ['33|IB']);
  assert.deepEqual(byId['13323'].rd, ['33|OB']);
  assert.ok(byId['14005'].rd.includes('22|OB'));
  assert.ok(byId['14006'].rd.includes('J|IB') && byId['14006'].rd.includes('J|OB'));
  assert.equal(byId['13322'].n, '18th St & Church St');
});

test('stops: route info gives the headsign 511 shows', () => {
  assert.equal(stops.route(IDX, '33|IB').headsign, 'Sacramento + Cherry');
  assert.equal(stops.route(IDX, '33|OB').headsign, 'Potrero + 25th Street');
  assert.match(stops.route(IDX, 'N|IB').colour, /^[0-9A-F]{6}$/);
  assert.equal(stops.route(IDX, 'nope|IB'), null);
});

// Each prototype place stands for both sides of a street, so compare with every real stop within 150 m.
test("stops: the prototype's sample places come out with the same route keys", () => {
  const sample = prototypeStops();
  assert.equal(sample.length, 21);
  for (const p of sample) {
    const keys = new Set(ALL.filter(s => nearby.metres(p, s) <= 150).flatMap(s => s.rd));
    const missing = p.rd.filter(k => !keys.has(k));
    assert.deepEqual(missing, [], `${p.n}: real stops within 150 m lack ${missing.join(', ')}`);
  }
});

test('stops: candidates() works on the real index', () => {
  const dolores = { lat: 37.7596, lon: -122.4269 };          // prototype sample place "Dolores Park"
  const c = nearby.candidates(dolores, ALL, 5, 'normal', ['33|IB', 'J|IB']);
  assert.ok(c.some(x => x.key === '33|IB' && x.stop.id === '13322'));
  assert.ok(c.some(x => x.key === 'J|IB'));
});

// Builder on a tiny hand-made feed: quoted CSV, directions.txt, stop_code, unused stops dropped.
test('build-stops: builds from a minimal feed', () => {
  const f = t => () => Buffer.from(t);
  const idx = builder.build({
    'routes.txt': f('route_id,route_short_name,route_long_name,route_color\nr33,33,ASHBURY-18TH ST,005B95 \n'),
    'directions.txt': f('route_id,direction_id,direction\nr33,0,Inbound\nr33,1,Outbound\n'),
    'calendar.txt': f('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday\nwk,1,1,1,1,1,0,0\n'),
    'trips.txt': f('route_id,service_id,trip_id,trip_headsign,direction_id\nr33,wk,t1,"Sacramento + Cherry",0\nr33,wk,t2,Potrero,1\n'),
    'stop_times.txt': f('trip_id,arrival_time,departure_time,stop_id,stop_sequence\r\nt1,8:00:00,8:00:00,3322,1\r\nt1,8:20:00,8:20:00,3323,2\r\nt2,25:05:00,25:05:00,3323,1\r\n'),
    'stops.txt': f('stop_id,stop_code,stop_name,stop_lat,stop_lon\n3322,13322,"18th St & Church St",37.76137,-122.428195\n3323,13323,x,37.761245,-122.428138\n9999,19999,unused,37.7,-122.4\n'),
  });
  assert.deepEqual(idx.k, ['33|IB', '33|OB']);                // directions.txt wins over the 0 = OB default
  assert.deepEqual(idx.s, [['13322', '18th St & Church St', 3776137, -12242819, [0]], ['13323', 'x', 3776125, -12242814, [0, 1]]]);
  assert.deepEqual(idx.r['33|IB'], ['Ashbury-18th St', '55AA00', 'Sacramento + Cherry', '000000']);  // bus: made-up colour
  assert.deepEqual(idx.a['33|IB'], [[0b0111110, 480, 500]]);   // one short weekday window → part-time
  assert.deepEqual(idx.a['33|OB'], [[0b0111110, 1505, 1505]]); // after midnight stays on the service day
});

test('build-stops: route order', () => {
  assert.deepEqual(['J|IB', '14R|IB', '1X|IB', '2|IB', '14|IB', '1|OB', '1|IB'].sort(builder.byKey),
    ['1|IB', '1|OB', '1X|IB', '2|IB', '14|IB', '14R|IB', 'J|IB']);
});

// Decision 12: part-time lines (owls, rail-substitution buses, expresses) only while they run.
// new Date(y, m, d, h, min) is local time, so these hold in any time zone. 2026-12-21 is a Monday.
const at = (d, h, m) => new Date(2026, 11, d, h, m || 0);

test('stops: owl, substitution and express lines are part-time; regular lines are not', () => {
  for (const k of ['NOWL|IB', 'LOWL|OB', '90|IB', '91|OB', 'NBUS|IB', 'KBUS|OB', 'TBUS|IB', '714|IB', '8AX|IB'])
    assert.ok(IDX.a[k], k + ' should be part-time');
  for (const k of ['N|IB', 'J|OB', '33|IB', '38R|OB', '14|IB', 'F|IB'])
    assert.equal(IDX.a[k], undefined, k + ' should be full-time');
});

test('stops: isRunning follows the timetable windows', () => {
  const run = (k, d) => stops.isRunning(IDX, k, d);
  assert.ok(run('N|IB', at(21, 14)), 'full-time lines always run');
  assert.ok(run('NOWL|IB', at(22, 2)), 'owl at 2 am Tuesday (Monday night service)');
  assert.ok(!run('NOWL|IB', at(21, 14)), 'no owl at 2 pm');
  assert.ok(run('NBUS|IB', at(21, 5, 30)), 'N bus on a weekday at 5:30');
  assert.ok(run('NBUS|IB', at(21, 4, 40)), '30 min lead before the 5:05 first trip');
  assert.ok(!run('NBUS|IB', at(21, 7, 30)), 'trains run by 7:30 on a weekday');
  assert.ok(run('NBUS|IB', at(26, 7, 30)), 'still the bus at 7:30 on a Saturday');
  assert.ok(run('8AX|IB', at(21, 8)) && !run('8AX|IB', at(26, 8)), 'express: weekday mornings only');
  assert.ok(stops.isRunning(IDX, 'NBUS|IB', at(21, 14), 30, { 'NBUS|IB': true }), 'seen live (construction) → shown');
});

test('stops: isRunning edge cases on a hand-made window', () => {
  const idx = { a: { 'X|IB': [[1 << 5, 1430, 1530]], 'Y|IB': [[1 << 1, 10, 60]] } };  // Fri 23:50-01:30, Mon 0:10-1:00
  const run = (k, d, lead) => stops.isRunning(idx, k, d, lead);
  assert.ok(run('X|IB', at(25, 23, 55), 0), 'Friday 23:55');
  assert.ok(run('X|IB', at(26, 1, 0), 0), 'Saturday 1:00 is still Friday service');
  assert.ok(!run('X|IB', at(26, 1, 30), 0), 'window end is exclusive');
  assert.ok(!run('X|IB', at(26, 23, 55), 0), 'not Saturday night');
  assert.ok(run('Y|IB', at(20, 23, 50), 30), 'lead crosses back into Sunday evening');
  assert.ok(!run('Y|IB', at(20, 23, 30), 30), 'but not earlier than the lead');
});

// Decision 13: real (Pebble-snapped) colours for trams, made-up Pebble colours for buses.
test('stops: route colours', () => {
  const pebble = /^(00|55|AA|FF){3}$/;
  for (const k of IDX.k) {
    const r = stops.route(IDX, k);
    assert.match(r.colour, pebble, k);
    assert.ok(r.text === '000000' || r.text === 'FFFFFF', k);
  }
  assert.equal(stops.route(IDX, 'N|IB').colour, '0055AA');     // Muni 005B95
  assert.equal(stops.route(IDX, 'J|IB').colour, 'AA5500');     // Muni A96614
  assert.equal(stops.route(IDX, 'NBUS|IB').colour, '0055AA');  // stands in for the N
  assert.equal(stops.route(IDX, 'F|IB').text, '000000');
  assert.equal(stops.route(IDX, '33|IB').colour, '55AA00');    // prototype's made-up colour
  assert.equal(stops.route(IDX, '38R|IB').colour, 'AA0000');   // rapids red
  assert.equal(builder.pebbleColour('A96614'), 'AA5500');
  assert.equal(builder.pebbleColour('#ffffff'), 'FFFFFF');
});

// Decision 14: prompt to update the index monthly, or once its timetable has ended.
test('stops: freshness', () => {
  const idx = { built: '2026-12-01', feed: '20260829-20270115' };
  assert.deepEqual(stops.freshness(idx, at(21, 12)), { stale: false, ageDays: 20, ended: false });
  assert.equal(stops.freshness(idx, new Date(2027, 0, 1, 12)).stale, true, 'over 30 days');
  assert.equal(stops.freshness({ built: '2027-01-10', feed: idx.feed }, new Date(2027, 0, 15, 23)).ended, false);
  assert.equal(stops.freshness({ built: '2027-01-10', feed: idx.feed }, new Date(2027, 0, 16, 1)).stale, true, 'timetable ended');
  assert.equal(stops.freshness({}, at(21, 12)).stale, true, 'no build date');
});
