#!/usr/bin/env node
// build-stops.js: build src/pkjs/stops.json (the offline stop index) from Muni's GTFS feed. Node 18+, no deps.
//
//   node tools/build-stops.js                 # download SFMTA's public feed (no 511 key needed) and build
//   node tools/build-stops.js path/to/gtfs.zip  # build from a zip you already have
//
// Rebuild when Muni changes schedules (the feed's calendar end date is printed and stored as "feed").
// Output shape: see src/pkjs/lib/stops.js.
//
// Facts about the feed (checked 2026-12-21 against live 511 replies):
// - StopMonitoring's stopCode is GTFS stop_code (13322), not stop_id (3322).
// - directions.txt names each route's direction_id ("Outbound"/"Inbound"); in this feed 0 = OB, 1 = IB.
// - route_short_name is what 511 sends as LineRef ("33", "J", "5R").
// - route_type 0 = Metro and the F streetcar, 5 = cable cars, 3 = bus. NBUS/KBUS/TBUS/FBUS are buses
//   that stand in for a rail line (early mornings, late nights, construction).

// Route colours (decision 13). Trams keep Muni's colour, snapped to Pebble's 64-colour palette.
// Buses get made-up Pebble colours: the prototype's table, rapids red, owls grey, the rest from PALETTE.
// Each colour carries its text colour for the route pill.
const BUS_COLOURS = {
  '1': '555555', '5': 'AA0055', '7': '5500AA', '14': '550055', '22': '0000AA', '33': '55AA00',
  '38': '005555', '44': 'AA00AA', '49': 'FF5500',
};
const RAPID = 'AA0000', OWL = '555555';
const PALETTE = ['005555', '5500AA', '0000AA', 'AA00AA', 'AA0055', 'FF5500', '550055', '55AA00', '005500', '0055FF'];
const DARK_TEXT = new Set(['55AA00', 'AAAA55', 'FFAA00', 'AAAA00', '55AAAA', 'AAAAAA', 'FFFF55', 'FFFFFF']);
const PART_TIME_MAX = 12 * 60;     // a line serving under 12 h on every day it runs is part-time (decision 12)
const MERGE_GAP = 60;              // trips less than an hour apart belong to one service window

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FEED_URL = 'https://muni-gtfs.apps.sfmta.com/data/muni_gtfs-current.zip'; // linked from sfmta.com/reports/gtfs-transit-data
const OUT = path.join(__dirname, '..', 'src', 'pkjs', 'stops.json');

// Minimal zip reader: central directory → stored or deflated entries. Enough for GTFS zips.
function unzip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip central directory');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    files[path.basename(name)] = () => method === 0 ? data : zlib.inflateRawSync(data);
    p += 46 + nlen + xlen + clen;
  }
  return files;
}

// CSV → array of objects keyed by header. Handles quoted fields; trims values.
function csv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const head = rows.shift().map(h => h.trim());
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}

// stop_times.txt is ~66 MB: scan it for trip_id, stop_id and departure minute without building objects.
function eachStopTime(text, fn) {
  let nl = text.indexOf('\n');
  const head = text.slice(0, nl).replace(/^\uFEFF/, '').trim().split(',');
  const ti = head.indexOf('trip_id'), si = head.indexOf('stop_id');
  const di = head.indexOf('departure_time') >= 0 ? head.indexOf('departure_time') : head.indexOf('arrival_time');
  let p = nl + 1;
  while (p < text.length) {
    nl = text.indexOf('\n', p);
    if (nl < 0) nl = text.length;
    const cols = text.slice(p, nl).replace(/\r$/, '').split(',');
    if (cols.length > Math.max(ti, si, di)) {
      const hm = cols[di].trim().split(':');
      fn(cols[ti].trim(), cols[si].trim(), hm.length > 1 ? +hm[0] * 60 + +hm[1] : NaN);
    }
    p = nl + 1;
  }
}

// Nearest Pebble colour: each channel snapped to 00, 55, AA or FF.
function pebbleColour(hex) {
  const h = (hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return '';
  return [0, 2, 4].map(i => ['00', '55', 'AA', 'FF'][Math.round(parseInt(h.substr(i, 2), 16) / 85)]).join('');
}

function routeColour(r, railColour) {
  const name = r.route_short_name;
  let c;
  if (r.route_type === '0' || r.route_type === '5') c = pebbleColour(r.route_color);
  else if (/BUS$/.test(name) && railColour[name.slice(0, -3)]) c = railColour[name.slice(0, -3)];
  else if (BUS_COLOURS[name]) c = BUS_COLOURS[name];
  else if (/^\d+R$/.test(name)) c = RAPID;
  else if (/OWL$/.test(name) || /OWL/i.test(r.route_long_name)) c = OWL;
  else {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    c = PALETTE[h % PALETTE.length];
  }
  return [c, DARK_TEXT.has(c) ? '000000' : 'FFFFFF'];
}

// Trip spans [first, last] (minutes, may pass 1440) → merged windows.
function mergeSpans(spans) {
  const out = [];
  spans.slice().sort((a, b) => a[0] - b[0]).forEach(([a, b]) => {
    const last = out[out.length - 1];
    if (last && a <= last[1] + MERGE_GAP) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  });
  return out;
}

function build(files) {
  const need = n => { if (!files[n]) throw new Error('feed has no ' + n); return files[n]().toString('utf8'); };
  const routes = {}, dirName = {}, keyOfTrip = {}, svcOfTrip = {}, headsigns = {}, railColour = {};
  csv(need('routes.txt')).forEach(r => {
    routes[r.route_id] = r;
    if (r.route_type === '0' || r.route_type === '5') railColour[r.route_short_name] = pebbleColour(r.route_color);
  });
  const days = {};                                 // service_id → [0..6] (0 = Sunday), from calendar.txt
  const DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  if (files['calendar.txt']) csv(need('calendar.txt')).forEach(c => { days[c.service_id] = DAY.map((d, i) => c[d] === '1' ? i : -1).filter(i => i >= 0); });
  if (files['directions.txt']) csv(need('directions.txt')).forEach(d => { dirName[d.route_id + '|' + d.direction_id] = d.direction; });
  const dir = (routeId, id) => {
    const n = (dirName[routeId + '|' + id] || '').toLowerCase();
    if (n.startsWith('in')) return 'IB';
    if (n.startsWith('out')) return 'OB';
    return id === '1' ? 'IB' : 'OB';            // this feed's convention when directions.txt is silent
  };
  csv(need('trips.txt')).forEach(t => {
    const r = routes[t.route_id];
    if (!r) return;
    const key = r.route_short_name + '|' + dir(t.route_id, t.direction_id);
    keyOfTrip[t.trip_id] = key;
    svcOfTrip[t.trip_id] = t.service_id;
    const h = headsigns[key] || (headsigns[key] = { r, n: {} });
    const hs = t.trip_headsign.replace(/`/g, "'");    // the feed writes "Fisherman`s Wharf"
    if (hs) h.n[hs] = (h.n[hs] || 0) + 1;
  });
  const keysAt = {};                               // stop_id → Set of keys
  const span = {};                                 // trip_id → [first, last] departure minute
  eachStopTime(need('stop_times.txt'), (trip, stop, min) => {
    const key = keyOfTrip[trip];
    if (!key) return;
    (keysAt[stop] || (keysAt[stop] = new Set())).add(key);
    if (isNaN(min)) return;
    const sp = span[trip];
    if (!sp) span[trip] = [min, min];
    else { if (min < sp[0]) sp[0] = min; if (min > sp[1]) sp[1] = min; }
  });

  // Service windows per key and weekday, from the weekly calendar (holiday-only services are left out).
  const spansByKeyDay = {};
  Object.keys(span).forEach(trip => {
    (days[svcOfTrip[trip]] || []).forEach(d => {
      const kd = spansByKeyDay[keyOfTrip[trip]] || (spansByKeyDay[keyOfTrip[trip]] = {});
      (kd[d] || (kd[d] = [])).push(span[trip]);
    });
  });
  const a = {};                                    // part-time keys only: [[dayMask, from, to], ...]
  Object.keys(spansByKeyDay).forEach(key => {
    const perDay = spansByKeyDay[key], windows = {};
    let partTime = true;
    Object.keys(perDay).forEach(d => {
      const w = mergeSpans(perDay[d]);
      if (w.reduce((n, x) => n + x[1] - x[0], 0) >= PART_TIME_MAX) partTime = false;
      w.forEach(x => { const id = x[0] + '-' + x[1]; windows[id] = (windows[id] || 0) | (1 << d); });
    });
    if (!partTime) return;
    a[key] = Object.keys(windows).map(id => [windows[id]].concat(id.split('-').map(Number)))
      .sort((x, y) => x[1] - y[1] || x[0] - y[0]);
  });

  const usedKeys = new Set();
  Object.values(keysAt).forEach(s => s.forEach(k => usedKeys.add(k)));
  const k = [...usedKeys].sort(byKey);
  const ki = Object.fromEntries(k.map((x, i) => [x, i]));
  const r = {};
  k.forEach(key => {
    const h = headsigns[key];
    const top = Object.entries(h.n).sort((a, b) => b[1] - a[1])[0];
    const [colour, text] = routeColour(h.r, railColour);
    r[key] = [titleCase(h.r.route_long_name), colour, top ? top[0] : '', text];
  });
  const s = csv(need('stops.txt'))
    .filter(st => keysAt[st.stop_id] && (st.location_type || '0') === '0')
    .map(st => [st.stop_code || st.stop_id, st.stop_name,
      Math.round(+st.stop_lat * 1e5), Math.round(+st.stop_lon * 1e5),
      [...keysAt[st.stop_id]].map(x => ki[x]).sort((a, b) => a - b)])
    .sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

  let feed = '';
  if (files['feed_info.txt']) feed = (csv(need('feed_info.txt'))[0] || {}).feed_version || '';
  if (!feed && files['calendar.txt']) {
    const cal = csv(need('calendar.txt'));
    feed = cal.map(c => c.start_date).sort()[0] + '-' + cal.map(c => c.end_date).sort().pop();
  }
  Object.keys(a).forEach(key => { if (!(key in ki)) delete a[key]; });
  return { v: 1, built: localDate(new Date()), feed, k, r, a, s };
}

// Route order for the key list: numbers numerically, then letters ("1" < "1X" < "2" < "J").
function byKey(a, b) {
  const [ra, da] = a.split('|'), [rb, db] = b.split('|');
  const na = parseInt(ra, 10), nb = parseInt(rb, 10);
  if (isNaN(na) !== isNaN(nb)) return isNaN(na) ? 1 : -1;
  if (!isNaN(na) && na !== nb) return na - nb;
  return ra < rb ? -1 : ra > rb ? 1 : da < db ? -1 : da > db ? 1 : 0;
}

// The build date as the builder's local calendar date (stops.freshness reads it as a local date too).
function localDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function titleCase(s) {
  return s.toLowerCase().replace(/(^|[\s\-\/(])([a-z])/g, (m, p, c) => p + c.toUpperCase());
}

async function main() {
  const arg = process.argv[2];
  let buf;
  if (arg) buf = fs.readFileSync(arg);
  else {
    console.log('Downloading', FEED_URL);
    const res = await fetch(FEED_URL);
    if (!res.ok) throw new Error('HTTP ' + res.status + ' from ' + FEED_URL);
    buf = Buffer.from(await res.arrayBuffer());
  }
  const idx = build(unzip(buf));
  const text = JSON.stringify(idx);
  fs.writeFileSync(OUT, text);
  console.log(`${idx.s.length} stops, ${idx.k.length} route|direction keys, feed ${idx.feed}`);
  const fmt = m => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
  const dayNames = mask => ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].filter((d, i) => mask & (1 << i)).join('');
  console.log('Part-time:');
  Object.keys(idx.a).forEach(key => console.log('  ' + key.padEnd(8) + idx.a[key].map(([m, f, t]) => dayNames(m) + ' ' + fmt(f) + '-' + fmt(t)).join(', ')));
  console.log(`Wrote ${OUT}: ${(text.length / 1024).toFixed(0)} KB (${(zlib.gzipSync(text).length / 1024).toFixed(0)} KB gzipped)`);
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { unzip, csv, build, byKey, pebbleColour, mergeSpans };
