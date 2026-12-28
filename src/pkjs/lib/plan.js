// plan.js: from a GPS fix and 511 replies to the NEARBY message. Pure, ES5.
// index.js does the I/O in two steps:
//   1. p = plan.prepare(...)          → which stops to ask 511 about (p.fetch), or a final answer already
//   2. plan.finish(p, depsByStop, ...) → the NEARBY message once the replies are in
// Mirrors the prototype's phone.pushNearby (docs/prototype.html, "pkjs/index.js").

var nearby = require('./nearby');
var schedule = require('./schedule');
var stops = require('./stops');

var MODE = { cards: 0, prompt: 1, nostops: 2, loading: 3 };
var MAX_STOPS = 3;       // 511 requests per refresh for favorites, and again for nearby routes when asked
var MORE = { no: 0, yes: 1, failed: 2 };            // did this refresh look up nearby non-favorites?
var MAX_CARDS = 8, MAX_NEAR = 8, MAX_DEPS = 4, MAX_ROUTES = 30;   // the watch keeps at most this many

// Stops worth a 511 request: the nearest stop of each active key first, then the next-nearest stops,
// never the same stop twice, at most max. cands: nearby.candidates() output.
// have (optional): stops already being fetched; rounds (optional): 1 = only each key's nearest stop.
function chooseStops(cands, max, have, rounds) {
  var byKey = {}, keys = [], i, out = [], seen = {};
  (have || []).forEach(function (id) { seen[id] = true; });
  var sorted = cands.slice().sort(function (a, b) { return a.walk.m - b.walk.m; });
  for (i = 0; i < sorted.length; i++) {
    var c = sorted[i];
    if (!byKey[c.key]) { byKey[c.key] = []; keys.push(c.key); }
    byKey[c.key].push(c.stop.id);
  }
  for (var round = 0; out.length < max && round < (rounds || Infinity); round++) {
    var any = false;
    for (i = 0; i < keys.length && out.length < max; i++) {
      var id = byKey[keys[i]][round];
      if (id === undefined) continue;
      any = true;
      if (!seen[id]) { seen[id] = true; out.push(id); }
    }
    if (!any) break;
  }
  return out;
}

// Step 1. idx: stops.json; all: stops.expand(idx); favs: [{ k, sch }];
// set: { range, pace, headroom, sort }; date: local Date; maxFetch: requests the budget allows now.
// more: also look up nearby routes that aren't active favorites (decision 15). Always done when no active
// favorite is in range. Returns { mode, fetch: [stop codes], ... } — when fetch is empty the message can be
// finished at once.
function prepare(idx, all, loc, favs, set, date, maxFetch, more) {
  var inRange = nearby.candidates(loc, all, set.range, set.pace, null);
  var act = schedule.active(favs, date);
  var want = {};
  act.keys.forEach(function (k) { want[k] = true; });
  var mine = inRange.filter(function (c) { return want[c.key]; });
  var p = { inRange: inRange, mine: mine, act: act, fetch: [], looked: false, others: [] };
  if (!inRange.length) p.mode = MODE.nostops;
  else {
    p.mode = mine.length ? MODE.cards : MODE.prompt;
    p.fetch = chooseStops(mine, Math.min(MAX_STOPS, Math.max(0, maxFetch)));
    if (more || !mine.length) {
      p.looked = true;
      p.others = inRange.filter(function (c) { return !want[c.key] && stops.isRunning(idx, c.key, date, 30, null); });
      p.fetch = p.fetch.concat(chooseStops(p.others, Math.min(MAX_STOPS, Math.max(0, maxFetch - p.fetch.length)), p.fetch, 1));
    }
  }
  return p;
}

function card(idx, key, stop, walk, deps, schedOnly, near) {
  var r = stops.route(idx, key) || { colour: '000000', headsign: '', text: 'FFFFFF' };
  return { k: key, r: key.split('|')[0], c: '#' + r.colour, tc: '#' + r.text, h: r.headsign, s: stop.n, w: walk.min,
    m: walk.m, sc: schedOnly ? 1 : 0, nb: near ? 1 : 0, d: deps.slice(0, MAX_DEPS) };
}

// Nearby routes for the prompt: nearest stop per key, part-time lines only while they run (decision 12).
// liveKeys: { key: true } for keys seen in this refresh's 511 replies.
function routes(idx, p, date, liveKeys) {
  var always = {}, active = {};
  p.act.always.forEach(function (k) { always[k] = true; });
  p.act.keys.forEach(function (k) { active[k] = true; });
  return nearby.nearestPerKey(p.inRange)
    .filter(function (c) { return stops.isRunning(idx, c.key, date, 30, liveKeys); })
    .slice(0, MAX_ROUTES)
    .map(function (c) {
      var r = stops.route(idx, c.key) || { colour: '000000', headsign: '', text: 'FFFFFF' };
      return { k: c.key, r: c.key.split('|')[0], c: '#' + r.colour, tc: '#' + r.text, h: r.headsign, s: c.stop.n,
        w: c.walk.min, fav: always[c.key] ? 1 : 0, sc: active[c.key] && !always[c.key] ? 1 : 0 };
    });
}

// Step 2. depsByStop: { stopCode: [sf511.parse() departures] } for the stops that were fetched.
// now: epoch seconds. hold: the previous result's hold (see nearby.pickSoonest).
// Returns { mode: cards, cards, more, hold }, favorites first and then nearby routes (nb 1), or
// { mode: prompt, routes, more } when nothing is catchable. more: see MORE.
function finish(idx, p, depsByStop, set, date, now, hold) {
  var liveKeys = {};
  Object.keys(depsByStop).forEach(function (id) {
    depsByStop[id].forEach(function (d) { liveKeys[d.key] = true; });
  });
  if (p.mode === MODE.nostops) return { mode: MODE.nostops };
  function pick(list) {
    var cands = list.filter(function (c) { return depsByStop[c.stop.id]; }).map(function (c) {
      return { key: c.key, stop: c.stop, walk: c.walk,
        deps: depsByStop[c.stop.id].filter(function (d) { return d.key === c.key; }) };
    });
    return nearby.sortPicks(nearby.pickSoonest(cands, now, set.headroom, hold), set.sort, set.headroom);
  }
  var got = p.others.some(function (c) { return depsByStop[c.stop.id]; });
  var more = !p.looked ? MORE.no : p.others.length && !got ? MORE.failed : MORE.yes;
  var favs = pick(p.mine).slice(0, MAX_CARDS), near = pick(p.others).slice(0, MAX_NEAR);
  if (!favs.length && !near.length) return { mode: MODE.prompt, routes: routes(idx, p, date, liveKeys), more: more };
  var sched = {};
  p.act.schedOnly.forEach(function (k) { sched[k] = true; });
  return { mode: MODE.cards, more: more, hold: nearby.makeHold(favs.concat(near), now, hold),
    cards: favs.map(function (x) { return card(idx, x.key, x.stop, x.walk, x.catch, sched[x.key], false); })
      .concat(near.map(function (x) { return card(idx, x.key, x.stop, x.walk, x.catch, false, true); })) };
}

// Request budget, so the app stays under 511's 60 requests per hour per key.
// stamps: epoch seconds of past requests (index.js keeps them in localStorage). Returns how many are left.
function budgetLeft(stamps, now, perHour) {
  var n = 0;
  for (var i = 0; i < stamps.length; i++) if (now - stamps[i] < 3600) n++;
  return Math.max(0, perHour - n);
}

function pruneStamps(stamps, now) {
  return stamps.filter(function (t) { return now - t < 3600; });
}

module.exports = { MODE: MODE, MORE: MORE, MAX_STOPS: MAX_STOPS, chooseStops: chooseStops, prepare: prepare, finish: finish,
  routes: routes, budgetLeft: budgetLeft, pruneStamps: pruneStamps };
