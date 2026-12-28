// index.js: PebbleKit JS entry point. All phone-side I/O lives here: GPS, 511, AppMessage, localStorage,
// timers. The decisions are in lib/ (pure, tested): plan.js turns a fix + 511 replies into NEARBY.
// Runs only while the watch app is open (CLAUDE.md "Phone side").
//
// Favorites and settings live in localStorage ('favs', 'settings', 'key511'). The settings page
// (site/settings/index.html, hosted at SITE) edits them; the watch can add favorites and set range, headroom, theme.

var protocol = require('./lib/protocol');
var plan = require('./lib/plan');
var stops = require('./lib/stops');
var sf511 = require('./lib/sf511');
var schedule = require('./lib/schedule');
var sun = require('./lib/sun');
var BUNDLED_IDX = require('./stops.json');
var config = require('./lib/config');
var demo = require('./lib/demo');
var dev = require('./dev');

// The settings page, hosted with the stop index it offers as an update (decision 14). Its domain is also
// in package.json pebble.usesPermissions (needed for the stops.json download).
var SITE = 'https://ragnvaldiv.github.io/WalkToMUNI/';     // settings page at SITE + 'settings/'
var DEFAULTS = config.DEFAULTS;

var T = { GET_NEARBY: 1, NEARBY: 2, GET_ROUTES: 3, ROUTES: 4, ADD_FAV: 5, SET_RANGE: 6, SET_HEADROOM: 7,
  SET_THEME: 8, ERROR: 9 };
var ERR = { gps: 1, network: 2, key: 3, rate: 4, api: 5 };
var THEME_CODE = { a: 0, l: 1, d: 2 }, THEME_NAME = ['a', 'l', 'd'];

var BUDGET_PER_HOUR = 50;       // 511 allows 60; leave room for tools/check-511.js
var CACHE_SEC = 60;             // reuse a stop's reply for a minute
var TIMER_REFRESH_SEC = 180;    // refresh no more often than every 3 minutes on our own (6 when a refresh costs over 3)
var RETRY_SEC = 60, RATE_RETRY_SEC = 600;       // after an error, the timer waits this long
var GPS_GUARD_MS = 20000;       // some phones never call back at all
var GPS_MAX_AGE_MS = 60000;

// The stop index: a downloaded one (localStorage 'stopsIdx') when it is newer than the bundled copy.
var IDX = BUNDLED_IDX, ALL;
(function () {
  try {
    var saved = JSON.parse(localStorage.getItem('stopsIdx') || 'null');
    if (config.indexNewer(saved, BUNDLED_IDX)) IDX = saved;
  } catch (e) { /* bundled copy */ }
  ALL = stops.expand(IDX);
})();
var state = { loc: null, locAt: 0, sig: '', lastRefresh: 0, busy: false, again: null, wantsRoutes: false, near: [],
  more: false, hold: null, cost: 0, retryAt: 0, demoStart: 0 };

function log(s) { console.log('[muni] ' + s); }

// ---- storage ----
function load(name, dflt) {
  try { var v = localStorage.getItem(name); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; }
}
function save(name, v) { localStorage.setItem(name, JSON.stringify(v)); }
function settings() {
  var s = load('settings', {}), out = {};
  for (var k in DEFAULTS) out[k] = s[k] !== undefined ? s[k] : DEFAULTS[k];
  return out;
}
function setSetting(k, v) { var s = load('settings', {}); s[k] = v; save('settings', s); }
// Until the owner saves favorites once, dev.SEED_FAVS stands in (empty in a public build).
function favs() { return load('favs', dev.SEED_FAVS || []); }
function apiKey() {
  // Each user enters their own key in the settings page; nothing is built into the app.
  var k = load('key511', '');
  return /paste|^$/.test(k) ? '' : k;
}

// ---- messages: one in flight at a time ----
var outbox = [], sending = false;
function send(dict) {
  outbox.push(dict);
  pump();
}
function pump() {
  if (sending || !outbox.length) return;
  sending = true;
  var d = outbox[0];
  Pebble.sendAppMessage(d, function () {
    outbox.shift(); sending = false; pump();
  }, function (e) {
    d.tries = (d.tries || 0) + 1;
    log('send failed (type ' + d.TYPE + ', try ' + d.tries + ')');
    if (d.tries >= 3) outbox.shift();
    sending = false;
    setTimeout(pump, 500);
  });
}
function sendError(code, text) {
  log('ERROR ' + code + ' ' + text);
  send({ TYPE: T.ERROR, VALUE: code, TEXT: text });
}

// ---- GPS ----
function withFix(cb) {
  if (state.loc && Date.now() - state.locAt < GPS_MAX_AGE_MS) return cb(state.loc);
  var over = false, guard = setTimeout(function () { failed({ code: 3, message: 'no callback' }); }, GPS_GUARD_MS);
  navigator.geolocation.getCurrentPosition(function (pos) {
    if (over) return;
    over = true;
    clearTimeout(guard);
    state.loc = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    state.locAt = Date.now();
    log('fix ' + state.loc.lat.toFixed(5) + ',' + state.loc.lon.toFixed(5) + ' ±' + Math.round(pos.coords.accuracy) + ' m');
    cb(state.loc);
  }, failed, { enableHighAccuracy: true, timeout: 15000, maximumAge: GPS_MAX_AGE_MS });
  function failed(e) {
    if (over) return;
    over = true;
    clearTimeout(guard);
    log('no fix: ' + e.code + ' ' + e.message);
    if (state.loc) return cb(state.loc);                     // an older fix beats nothing
    sendError(ERR.gps, e.code === 1 ? 'Location is off for the Pebble app' : 'No GPS fix');
    cb(null);
  }
}

// ---- 511 with the request budget ----
function budget() {
  var now = Date.now() / 1000;
  var stamps = plan.pruneStamps(load('stamps511', []), now);
  save('stamps511', stamps);
  return plan.budgetLeft(stamps, now, BUDGET_PER_HOUR);
}
function spend() {
  var stamps = load('stamps511', []);
  stamps.push(Math.round(Date.now() / 1000));
  save('stamps511', stamps);
}
function demoDeps(code) {
  var now = Math.floor(Date.now() / 1000), out = [];
  var stop = ALL.filter(function (s) { return s.id === code; })[0];
  (stop ? stop.rd : []).forEach(function (key, j) {
    dev.DEMO_MIN.forEach(function (m, i) { out.push({ key: key, t: now + (m + 2 * j) * 60 + 30, rt: i === 2 ? 0 : 1, dest: '' }); });
  });
  return out.sort(function (a, b) { return a.t - b.t; });
}
// demoOn: sample departures instead of 511 (lib/demo.js); never a request.
function fetchAll(codes, demoOn, cb) {
  var key = apiKey(), deps = {}, errors = [], left = codes.length;
  if (!left) return cb(deps, errors);
  if (demoOn) {
    var now = Math.floor(Date.now() / 1000);
    ALL.forEach(function (s) { if (codes.indexOf(s.id) >= 0) deps[s.id] = demo.departures(s.rd, state.demoStart, now); });
    return cb(deps, errors);
  }
  if (dev.DEMO) {
    log('DEMO DATA, not 511');
    codes.forEach(function (code) { deps[code] = demoDeps(code); });
    return cb(deps, errors);
  }
  codes.forEach(function (code) {
    sf511.fetchStop(key, code, CACHE_SEC, function (err, d, fromCache) {
      if (!fromCache && !(err && err.message === 'network')) spend();     // never reached 511: not counted
      if (err) { errors.push(err.message); log('511 stop ' + code + ': ' + err.message); }
      else { deps[code] = d; log('511 stop ' + code + ': ' + d.length + ' departures' + (fromCache ? ' (cached)' : '')); }
      if (--left === 0) cb(deps, errors);
    });
  });
}
function errorFor(errors) {
  if (errors.indexOf('rate_limited') >= 0) return [ERR.rate, '511 limit reached, try later'];
  if (errors.indexOf('bad_key') >= 0) return [ERR.key, '511 key not accepted'];
  if (errors.indexOf('network') >= 0 || errors.indexOf('timeout') >= 0) return [ERR.network, 'No network'];
  return [ERR.api, '511 error'];
}

// ---- NEARBY ----
// reason: 'ready', 'watch' (GET_NEARBY: a bus left or the user asked), 'timer', 'schedule', 'change'
function refresh(reason) {
  if (state.busy) { state.again = reason; return; }
  var watchAsked = reason === 'watch' || reason === 'ready' || reason === 'change';
  var nowSec = Date.now() / 1000;
  if (reason === 'timer' && (nowSec < state.retryAt ||
      nowSec - state.lastRefresh < TIMER_REFRESH_SEC * (state.cost > plan.MAX_STOPS ? 2 : 1))) return;
  state.busy = true;
  var demoOn = !dev.DEMO && demo.active(apiKey(), favs());
  if (demoOn && !state.demoStart) state.demoStart = Math.floor(nowSec);
  if (!demoOn) state.demoStart = 0;
  if (demoOn) withLoc(demo.LOC); else withFix(withLoc);       // the demo doesn't ask for your location
  function withLoc(loc) {
    if (!loc) return done();
    var set = settings(), f = demoOn ? demo.FAVS : favs(), date = new Date();
    state.sig = schedule.signature(favs(), date);
    var keyOk = !!apiKey() || dev.DEMO || demoOn;
    look(state.more || demoOn);

    // more: also look up nearby routes that aren't favorites. If no favorite has a catchable bus, look()
    // runs once more with more = true (the stops already asked come from the cache).
    function look(more) {
      var left = keyOk ? budget() : 0;
      var p = plan.prepare(IDX, ALL, loc, f, set, date, left, more);
      state.near = demoOn ? [] : nearKeys(p);
      log('refresh (' + reason + (demoOn ? ', DEMO' : '') + '): mode ' + p.mode + ', ' + p.mine.length + ' candidates' +
        (p.looked ? ' + ' + p.others.length + ' nearby' : '') + ', fetch ' + (p.fetch.join(' ') || 'none') + ', budget ' + left + '/h');
      if (p.mode === plan.MODE.cards && !p.fetch.length) {
        if (!keyOk) sendError(ERR.key, 'Add your 511 key in settings');
        else if (watchAsked) sendError(ERR.rate, '511 limit reached, try later');
        return done();
      }
      fetchAll(p.fetch, demoOn, function (deps, errors) {
        if (p.fetch.length && !Object.keys(deps).length) {
          var e = errorFor(errors);
          state.retryAt = Date.now() / 1000 + (e[0] === ERR.rate ? RATE_RETRY_SEC : RETRY_SEC);
          sendError(e[0], e[1]);
          return done();
        }
        var now = Date.now() / 1000, m = plan.finish(IDX, p, deps, set, date, now, state.hold);
        if (!m.cards && p.mode === plan.MODE.cards && !p.looked) return look(true);
        state.lastRefresh = now;
        state.cost = p.fetch.length;
        state.hold = m.hold || null;
        sendNearby(m, set, f, loc, date, demoOn);
        if (state.wantsRoutes && !demoOn) sendRoutes(p, date, deps);
        done();
      });
    }
  }
  function done() {
    state.busy = false;
    if (state.again) { var r = state.again; state.again = null; refresh(r); }
  }
}

function sendNearby(m, set, f, loc, date, demoOn) {
  var st = sun.times(date, loc.lat, loc.lon);
  var msg = { TYPE: T.NEARBY, MODE: m.mode, RANGE: set.range, HEADROOM: set.headroom, NFAV: demoOn ? 0 : f.length, MORE: m.more || 0,
    DEMO: demoOn ? 1 : 0,
    THEME: THEME_CODE[set.theme] || 0,
    SUNRISE: st ? Math.round(st.rise / 1000) : 0, SUNSET: st ? Math.round(st.set / 1000) : 0 };
  if (m.cards) msg.CARDS = protocol.packCards(m.cards);
  if (m.routes) msg.ROUTES = protocol.packRoutes(m.routes);
  log('NEARBY mode ' + m.mode + (m.cards ? ': ' + m.cards.map(function (c) {
    return (c.nb ? '+' : '') + c.k + ' @' + c.s + ' walk ' + c.w + ' min, next ' + c.d.map(function (d) {
      return Math.round((d.t - Date.now() / 1000) / 60) + (d.rt ? '' : '*');
    }).join('/') + ' min';
  }).join('; ') : m.routes ? ': ' + m.routes.length + ' nearby routes' : ''));
  send(msg);
}

function sendRoutes(p, date, deps) {
  var live = {};
  Object.keys(deps || {}).forEach(function (id) { deps[id].forEach(function (d) { live[d.key] = true; }); });
  send({ TYPE: T.ROUTES, ROUTES: protocol.packRoutes(plan.routes(IDX, p, date, live)) });
}

function routesNow() {
  withFix(function (loc) {
    if (!loc) return;
    var date = new Date();
    sendRoutes(plan.prepare(IDX, ALL, loc, favs(), settings(), date, 0), date, {});
  });
}

function nearKeys(p) {
  var seen = {}, out = [];
  p.inRange.forEach(function (c) { if (!seen[c.key] && out.length < 60) { seen[c.key] = true; out.push(c.key); } });
  return out;
}

// ---- settings page ----
function openSettings() {
  var url = config.openUrl(SITE + 'settings/', { favs: favs(), set: settings(), keySet: !!apiKey(),
    idx: { built: IDX.built, feed: IDX.feed }, near: state.near });
  log('opening settings page (' + url.length + ' chars)');      // not the URL: keep the log short
  Pebble.openURL(url);
}
function settingsClosed(response) {
  var r = config.parseResult(response);                         // never log response: it can hold the key
  if (!r) return log('settings page closed without saving');
  save('favs', r.favs);
  save('settings', r.set);
  if (r.key !== undefined) save('key511', r.key);
  log('settings saved: ' + r.favs.length + ' favorites, range ' + r.set.range + ', headroom ' + r.set.headroom +
    ', theme ' + r.set.theme + (r.key !== undefined ? (r.key ? ', new 511 key' : ', 511 key removed') : '') +
    (r.update ? ', stop data update asked' : ''));
  if (r.update) updateIndex(function () { refresh('change'); });
  else refresh('change');
}
// Downloads SITE/stops.json and keeps it if it is usable and newer (decision 14). Costs no 511 budget.
function updateIndex(cb) {
  var xhr = new XMLHttpRequest();
  xhr.onload = function () {
    var j = null;
    try { j = xhr.status === 200 ? JSON.parse(xhr.responseText) : null; } catch (e) { j = null; }
    if (!config.indexNewer(j, IDX)) { log('stop data: nothing newer (HTTP ' + xhr.status + ')'); return cb(); }
    IDX = j; ALL = stops.expand(IDX);
    try { localStorage.setItem('stopsIdx', xhr.responseText); log('stop data updated to ' + IDX.built + ' (' + ALL.length + ' stops)'); }
    catch (e) { log('stop data updated to ' + IDX.built + ' for this session only: could not store it (' + e.message + ')'); }
    cb();
  };
  xhr.onerror = function () { log('stop data: download failed'); cb(); };
  xhr.open('GET', SITE + 'stops.json');
  xhr.send();
}

// ---- events ----
Pebble.addEventListener('showConfiguration', openSettings);
Pebble.addEventListener('webviewclosed', function (e) { settingsClosed(e && e.response); });

Pebble.addEventListener('ready', function () {
  var fresh = stops.freshness(IDX, new Date());
  if (dev.DEMO) log('*** DEMO MODE: made-up departures (src/pkjs/dev.js) ***');
  log('ready. ' + ALL.length + ' stops, index built ' + IDX.built + (fresh.stale ? ' (STALE)' : '') +
    ', 511 key ' + (apiKey() ? 'set' : 'MISSING') + ', budget ' + budget() + '/h');
  refresh('ready');
  setInterval(function () {
    if (schedule.signature(favs(), new Date()) !== state.sig) refresh('schedule');
    else refresh('timer');
  }, 60000);
});

Pebble.addEventListener('appmessage', function (e) {
  var p = e.payload, type = p.TYPE;
  log('watch says type ' + type);
  switch (type) {
    case T.GET_NEARBY:
      if (p.VALUE) state.more = true;                          // scrolled past the favorites; stays on while open
      return refresh('watch');
    case T.GET_ROUTES: state.wantsRoutes = true; return routesNow();
    case T.ADD_FAV:
      var f = favs();
      if (!f.some(function (x) { return x.k === p.KEY && !x.sch; })) { f.push({ k: p.KEY, sch: null }); save('favs', f); }
      break;
    case T.SET_RANGE: setSetting('range', p.VALUE); break;
    case T.SET_HEADROOM: setSetting('headroom', p.VALUE); break;
    case T.SET_THEME: setSetting('theme', THEME_NAME[p.VALUE] || 'a'); break;
    default: return;
  }
  refresh('change');
});
