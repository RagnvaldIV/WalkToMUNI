#!/usr/bin/env node
// check-511.js: try your 511 key against real Muni data, from your own computer (Node 18+).
//
//   export API_511_KEY=your_token
//   node tools/check-511.js find "Church St & 18th"     # look up Muni stop codes by name
//   node tools/check-511.js stop 13999                   # live departures for one stop code
//   node tools/check-511.js stop 13999 --save            # also save the raw reply as a test fixture
//
// Each run uses 1 request of the key's hourly budget (default 60/hour).

const fs = require('fs');
const path = require('path');
const sf511 = require('../src/pkjs/lib/sf511.js');

const key = process.env.API_511_KEY;
const [cmd, arg, flag] = process.argv.slice(2);
if (!key) { console.error('Set API_511_KEY first: export API_511_KEY=your_token'); process.exit(1); }
if (!cmd || !arg) { console.error('Usage: node tools/check-511.js find "<name>" | stop <stopCode> [--save]'); process.exit(1); }

async function get(url) {
  const res = await fetch(url);
  const text = sf511.stripBom(await res.text());
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text;
}

(async () => {
  if (cmd === 'find') {
    const text = await get(`https://api.511.org/transit/stops?api_key=${encodeURIComponent(key)}&operator_id=SF&format=json`);
    const j = JSON.parse(text);
    // Expected shape: Contents.dataObjects.ScheduledStopPoint[] with id, Name, Location. Printed raw if different.
    const list = (j.Contents && j.Contents.dataObjects && j.Contents.dataObjects.ScheduledStopPoint) || [];
    if (!list.length) { console.log('Unexpected shape; top-level keys:', Object.keys(j)); console.log(text.slice(0, 1500)); return; }
    const q = arg.toLowerCase().split(/\s*(?:&|and)\s*/);
    const hits = list.filter(s => q.every(part => String(s.Name || '').toLowerCase().includes(part.replace(/\b(st|ave|blvd)\b\.?/g, '').trim())));
    console.log(`${list.length} Muni stops; ${hits.length} match "${arg}":`);
    hits.slice(0, 20).forEach(s => console.log(`  ${s.id}\t${s.Name}\t${s.Location ? s.Location.Latitude + ', ' + s.Location.Longitude : ''}`));
    return;
  }
  if (cmd === 'stop') {
    const text = await get(sf511.url(key, arg));
    if (flag === '--save') {
      const out = path.join(__dirname, '..', 'test', 'fixtures', 'stopmonitoring.json');
      fs.writeFileSync(out, text);
      console.log('Saved', out);
    }
    let deps;
    try { deps = sf511.parse(text); } catch (e) { console.log('Parse failed:', e.message); console.log(text.slice(0, 1500)); return; }
    if (!deps.length) { console.log('Parsed 0 departures. Raw start of reply:'); console.log(text.slice(0, 1500)); return; }
    const now = Date.now() / 1000;
    deps.forEach(d => console.log(`  ${d.key.padEnd(7)} in ${Math.round((d.t - now) / 60)} min  ${new Date(d.t * 1000).toLocaleTimeString()}  ${d.rt ? 'live' : 'scheduled'}  ${d.dest}`));
    return;
  }
  console.error('Unknown command', cmd);
})().catch(e => { console.error(e.message); process.exit(1); });
