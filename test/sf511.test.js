// Parser tests. The inline sample is hand-made in the real reply's shape; the fixture is a real 511 reply
// (stop 13322, 18th St & Church St, saved 2026-12-20 with tools/check-511.js stop 13322 --save).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const sf511 = require('../src/pkjs/lib/sf511.js');

const SAMPLE = '\uFEFF' + JSON.stringify({ ServiceDelivery: { StopMonitoringDelivery: { MonitoredStopVisit: [
  { MonitoredVehicleJourney: { LineRef: 'N', DirectionRef: 'IB', DestinationName: 'Caltrain / Ballpark', VehicleRef: '2061',
    MonitoredCall: { StopPointRef: '16996', AimedArrivalTime: '2026-12-21T16:05:00Z', ExpectedArrivalTime: '2026-12-21T16:06:30Z' } } },
  { MonitoredVehicleJourney: { LineRef: 'J', DirectionRef: 'IB', DestinationName: 'Embarcadero',
    MonitoredCall: { StopPointRef: '16996', AimedArrivalTime: '2026-12-21T16:02:00Z', ExpectedArrivalTime: null } } }
] } } });

test('sf511: strips BOM, reads live and scheduled times, sorts', () => {
  const d = sf511.parse(SAMPLE);
  assert.equal(d.length, 2);
  assert.deepEqual(d.map(x => x.key), ['J|IB', 'N|IB']);
  assert.equal(d[0].rt, 0);
  assert.equal(d[1].rt, 1);
  assert.equal(d[1].t, Date.parse('2026-12-21T16:06:30Z') / 1000);
});

const FIX = path.join(__dirname, 'fixtures', 'stopmonitoring.json');
test('sf511: parses the real saved reply', () => {
  const d = sf511.parse(fs.readFileSync(FIX, 'utf8'));
  const iso = t => new Date(t * 1000).toISOString().replace('.000', '');
  assert.deepEqual(d.map(x => [x.key, iso(x.t), x.rt, x.dest]), [
    ['33|IB', '2026-12-21T03:00:49Z', 1, 'Sacramento + Cherry'],
    ['33|IB', '2026-12-21T03:18:17Z', 1, 'Sacramento + Cherry'],
    // no vehicle assigned: the expected time is only the delay carried forward, so it is not live
    ['33|IB', '2026-12-21T03:38:17Z', 0, 'Sacramento + Cherry'],
  ]);
});

test('sf511: a BOM-prefixed real reply parses the same', () => {
  const raw = fs.readFileSync(FIX, 'utf8');
  assert.deepEqual(sf511.parse('\uFEFF' + raw), sf511.parse(raw));
});
