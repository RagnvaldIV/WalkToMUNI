// nearby.js: choose what the watch shows. Pure: no I/O. ES5 for PebbleKit JS and Node tests.
// Ported from the prototype (docs/prototype.html, "pkjs/nearby.js" section).
//
// Units: times are epoch SECONDS (what the watch's time() uses). Walk is in whole minutes.

var DETOUR = 1.3;                                   // street distance ≈ straight line × 1.3
var PACE = { slow: 65, normal: 80, fast: 95 };      // metres per minute

function metres(a, b) {                             // equirectangular; fine at city scale
  var R = 6371000, rad = Math.PI / 180;
  var x = (b.lon - a.lon) * rad * Math.cos((a.lat + b.lat) / 2 * rad);
  var y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * R;
}

// Offline walking estimate, used until (or instead of) a walking-directions API.
function estimateWalk(from, stop, pace) {
  var m = Math.round(metres(from, stop) * DETOUR);
  return { m: m, min: Math.max(1, Math.ceil(m / (PACE[pace] || PACE.normal))) };
}

// Stops worth looking at: within the walk range and serving at least one wanted key.
// stops: [{ id, n, lat, lon, rd: ["N|IB", ...] }]; wanted: array of keys (or null = any)
function candidates(loc, stops, rangeMin, pace, wanted) {
  var want = null, out = [], i, j;
  if (wanted) { want = {}; for (i = 0; i < wanted.length; i++) want[wanted[i]] = true; }
  for (i = 0; i < stops.length; i++) {
    var s = stops[i], w = estimateWalk(loc, s, pace);
    if (w.min > rangeMin) continue;
    for (j = 0; j < s.rd.length; j++) {
      if (!want || want[s.rd[j]]) out.push({ key: s.rd[j], stop: s, walk: w });
    }
  }
  return out;
}

// Departures you can still reach: leave now, spend headroom getting out, then walk.
function catchable(deps, needMin, now) {
  return deps.filter(function (d) { return d.t - now >= needMin * 60; });
}

// cands: [{ key, stop, walk, deps: [{ t: epochSec, rt: 0|1 }] }]
// One pick per key: the stop whose first catchable bus leaves soonest; ties go to the shorter walk.
// Each pick gets n = how many stops were compared for that key.
// hold (optional): makeHold() output of the previous refresh. The stop shown last time is kept for HOLD_SEC, so
// the card doesn't hop between stops while you set off, unless its bus is gone or has slipped.
var HOLD_SEC = 120, HOLD_SLIP_SEC = 120;
function pickSoonest(cands, now, headroomMin, hold) {
  var by = {}, order = [];
  cands.forEach(function (c) {
    var b = by[c.key];
    if (!b) { b = by[c.key] = { key: c.key, n: 0, catch: null }; order.push(c.key); }
    b.n++;
    var d = catchable(c.deps || [], c.walk.min + headroomMin, now);
    if (!d.length) return;
    if (!b.catch || d[0].t < b.catch[0].t || (d[0].t === b.catch[0].t && c.walk.min < b.walk.min)) {
      b.stop = c.stop; b.walk = c.walk; b.catch = d;
    }
    var h = hold && hold[c.key];
    if (h && h.stop === c.stop.id && now - h.at < HOLD_SEC && d[0].t <= h.t + HOLD_SLIP_SEC) {
      b.held = { stop: c.stop, walk: c.walk, catch: d };
    }
  });
  order.forEach(function (k) {
    var b = by[k];
    if (b.held) { b.stop = b.held.stop; b.walk = b.held.walk; b.catch = b.held.catch; delete b.held; }
  });
  return order.map(function (k) { return by[k]; }).filter(function (p) { return p.catch; });
}

// What to remember for the next pickSoonest: { key: { stop, at (when this stop was first chosen), t (its bus) } }
function makeHold(picks, now, old) {
  var out = {};
  picks.forEach(function (p) {
    var h = old && old[p.key];
    out[p.key] = { stop: p.stop.id, at: h && h.stop === p.stop.id ? h.at : now, t: p.catch[0].t };
  });
  return out;
}

// Nearest stop per key within range (for the "pick a nearby route" list).
function nearestPerKey(cands) {
  var best = {};
  cands.forEach(function (c) { if (!best[c.key] || c.walk.min < best[c.key].walk.min) best[c.key] = c; });
  return Object.keys(best).map(function (k) { return best[k]; })
    .sort(function (a, b) { return a.walk.min - b.walk.min || (a.key < b.key ? -1 : 1); });
}

// sort: 'leave' (leave soonest first) or 'walk' (shortest walk first)
function sortPicks(picks, sort, headroomMin) {
  function leave(p) { return p.catch[0].t - (p.walk.min + headroomMin) * 60; }
  return picks.slice().sort(sort === 'walk'
    ? function (a, b) { return a.walk.min - b.walk.min || a.catch[0].t - b.catch[0].t; }
    : function (a, b) { return leave(a) - leave(b) || a.walk.min - b.walk.min; });
}

module.exports = {
  DETOUR: DETOUR, PACE: PACE, metres: metres, estimateWalk: estimateWalk, candidates: candidates,
  catchable: catchable, pickSoonest: pickSoonest, makeHold: makeHold, nearestPerKey: nearestPerKey, sortPicks: sortPicks
};
