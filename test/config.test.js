const test = require('node:test');
const assert = require('node:assert');
const config = require('../src/pkjs/lib/config');
const IDX = require('../src/pkjs/stops.json');

const favs = [
  { k: '38R|IB', sch: { days: [5, 1, 2, 3, 4], from: 420, to: 600 } },
  { k: '18|OB', sch: null }
];
const set = { range: 12, pace: 'fast', headroom: 5, theme: 'd', sort: 'walk' };

test('state survives the trip through the URL hash', () => {
  const url = config.openUrl('https://example.org/muni/', { favs, set, keySet: true, idx: { built: '2026-12-21' } });
  assert.ok(url.startsWith('https://example.org/muni/#'));
  assert.ok(!/[ "{}]/.test(url.split('#')[1]), 'hash is URI-encoded');
  const st = config.readHash(url.slice(url.indexOf('#')));
  assert.deepStrictEqual(st.favs, favs);
  assert.strictEqual(st.keySet, true);
  assert.strictEqual(st.v, 1);
  assert.strictEqual(config.readHash(''), null);
  assert.strictEqual(config.readHash('#garbage'), null);
});

test('the page answer parses, encoded or not', () => {
  const url = config.closeUrl(null, { favs, set, key: ' abc-12345678 ', update: true });
  assert.ok(url.startsWith('pebblejs://close#'));
  const enc = url.slice('pebblejs://close#'.length);
  for (const resp of [enc, decodeURIComponent(enc)]) {
    const r = config.parseResult(resp);
    assert.strictEqual(r.favs.length, 2);
    assert.deepStrictEqual(r.favs[0].sch.days, [1, 2, 3, 4, 5], 'days sorted');
    assert.deepStrictEqual(r.set, set);
    assert.strictEqual(r.key, 'abc-12345678', 'whitespace removed');
    assert.strictEqual(r.update, true);
  }
  assert.strictEqual(config.parseResult('CANCELLED'), null);
  assert.strictEqual(config.parseResult(''), null);
  assert.strictEqual(config.parseResult('{"v":2,"favs":[],"set":{}}'), null);
});

test('key: missing means unchanged, empty clears, junk is ignored', () => {
  const p = (key) => config.parseResult(JSON.stringify({ v: 1, favs: [], set: {}, key }));
  assert.ok(!('key' in p(undefined)));
  assert.strictEqual(p('').key, '');
  assert.ok(!('key' in p('<script>')));
});

test('bad favorites and settings are cleaned', () => {
  const r = config.parseResult(JSON.stringify({ v: 1, set: { range: 99, pace: 'run', headroom: 3, theme: 'l' }, favs: [
    { k: '18|OB', sch: null }, { k: '18|OB', sch: null },                    // duplicate
    { k: 'bad key', sch: null },
    { k: 'N|IB', sch: { days: [], from: 0, to: 60 } },                        // no days
    { k: 'N|OB', sch: { days: [1], from: 600, to: 500 } },                    // backwards
    { k: 'J|IB', sch: { days: [1, 1, 9], from: 0, to: 1440 } }                // day 9 dropped, dup 1 dropped
  ] }));
  assert.deepStrictEqual(r.favs, [{ k: '18|OB', sch: null }, { k: 'J|IB', sch: { days: [1], from: 0, to: 1440 } }]);
  assert.deepStrictEqual(r.set, { range: 10, pace: 'normal', headroom: 0, theme: 'l', sort: 'leave' });
});

test('downloaded index is checked before use', () => {
  assert.ok(config.indexUsable(IDX));
  assert.ok(!config.indexUsable({ v: 1, built: '2027-01-01', k: [], s: [] }));
  assert.ok(!config.indexUsable(null));
  const newer = Object.assign({}, IDX, { built: '2027-01-20' });
  assert.ok(config.indexNewer(newer, IDX));
  assert.ok(!config.indexNewer(IDX, IDX));
  assert.ok(config.indexNewer(IDX, null));
});
