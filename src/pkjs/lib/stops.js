// stops.js: unpack the compact stop index (src/pkjs/stops.json, built by tools/build-stops.js).
// Pure, ES5. Output matches what nearby.candidates() takes: [{ id, n, lat, lon, rd: ["N|IB", ...] }].
//
// stops.json shape (version 1):
//   { v: 1, built: "YYYY-MM-DD", feed: "<feed_version>",
//     k: ["1|IB", "1|OB", ...],                       route|direction keys, sorted
//     r: { "1|IB": [longName, "RRGGBB", headsign, "RRGGBB text"] },  per key: route name, pill colour
//                                                    (a Pebble colour), most common headsign, pill text colour
//     a: { "NOWL|IB": [[dayMask, from, to], ...] },   part-time keys only: when they run. dayMask bit d =
//                                                    weekday d (0 = Sunday); from/to are minutes of that
//                                                    service day and can pass 1440 (after midnight)
//     s: [[code, name, lat×1e5, lon×1e5, [keyIndex, ...]], ...] }
// code is the 5-digit stop code StopMonitoring takes (e.g. "13322").

function expand(idx) {
  var k = idx.k, out = new Array(idx.s.length);
  for (var i = 0; i < idx.s.length; i++) {
    var s = idx.s[i], rd = new Array(s[4].length);
    for (var j = 0; j < s[4].length; j++) rd[j] = k[s[4][j]];
    out[i] = { id: s[0], n: s[1], lat: s[2] / 1e5, lon: s[3] / 1e5, rd: rd };
  }
  return out;
}

// Route info for a key: { name, colour, headsign, text } or null.
function route(idx, key) {
  var r = idx.r && idx.r[key];
  return r ? { name: r[0], colour: r[1], headsign: r[2], text: r[3] || 'FFFFFF' } : null;
}

// Is this key worth offering in the nearby list right now? (decision 12)
// Full-time keys always are. Part-time keys (owls, rail-substitution buses, expresses) are from leadMin
// before a timetable window opens until it closes, or whenever liveKeys (keys seen in 511 replies, as an
// object { "NBUS|IB": true }) has them: that catches construction substitutions the timetable lacks.
// date is local phone time.
function isRunning(idx, key, date, leadMin, liveKeys) {
  var w = idx.a && idx.a[key];
  if (!w) return true;
  if (liveKeys && liveKeys[key]) return true;
  var lead = leadMin == null ? 30 : leadMin;
  var day = date.getDay(), m = date.getHours() * 60 + date.getMinutes();
  var yesterday = (day + 6) % 7;
  for (var i = 0; i < w.length; i++) {
    var mask = w[i][0], from = w[i][1] - lead, to = w[i][2];
    if ((mask & (1 << day)) && m >= from && m < to) return true;
    if ((mask & (1 << yesterday)) && m + 1440 >= from && m + 1440 < to) return true;   // after midnight
    if ((mask & (1 << ((day + 1) % 7))) && from < 0 && m - 1440 >= from) return true;  // lead before midnight
  }
  return false;
}

// The index needs updating when it is over maxAgeDays old (default 30) or its timetable has ended.
// Returns { stale, ageDays, ended }. (decision 14)
function freshness(idx, date, maxAgeDays) {
  var max = maxAgeDays == null ? 30 : maxAgeDays;
  var b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(idx.built || '');           // local date; no Date.parse quirks
  var ageDays = b ? Math.floor((date.getTime() - new Date(+b[1], +b[2] - 1, +b[3]).getTime()) / 86400000) : Infinity;
  var end = /-(\d{4})(\d{2})(\d{2})$/.exec(idx.feed || '');
  var ended = !!end && date.getTime() >= new Date(+end[1], +end[2] - 1, +end[3] + 1).getTime();
  return { stale: ageDays > max || ended, ageDays: ageDays, ended: ended };
}

module.exports = { expand: expand, route: route, isRunning: isRunning, freshness: freshness };
