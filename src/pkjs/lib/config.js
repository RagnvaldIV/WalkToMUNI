// config.js: the settings page's data, both ways. Pure, ES5. Used by index.js (phone) and, bundled by
// tools/build-site.js, by the settings page itself (site/index.html), so both sides read the same format.
//
// Phone → page: Pebble.openURL(openUrl(base, state)). state travels in the URL hash, so it never
// reaches a server: { v: 1, favs: [{ k, sch }], set: { range, pace, headroom, theme, sort },
//   keySet: bool (the 511 key itself is never sent to the page), idx: { built, feed } (the phone's stop
//   index), near: ["18|IB", ...] (keys with a stop in walk range at the last fix, for "nearby" tags) }.
// Page → phone: document.location = closeUrl(returnTo, result); PebbleKit JS gets it as e.response.
//   result: { v: 1, favs, set, key?: string (only when the user typed one; '' clears it), update?: true
//   (download the hosted stop index) }.

var VERSION = 1;
var DEFAULTS = { range: 10, pace: 'normal', headroom: 0, theme: 'a', sort: 'leave' };
var CHOICES = { pace: ['slow', 'normal', 'fast'], headroom: [0, 2, 5, 10], theme: ['a', 'l', 'd'],
  sort: ['leave', 'walk'] };
var KEY_RE = /^[A-Z0-9]{1,6}\|(IB|OB)$/;

function openUrl(base, state) {
  var s = {}, k;
  for (k in state) s[k] = state[k];
  s.v = VERSION;
  return base + '#' + encodeURIComponent(JSON.stringify(s));
}

// hash: location.hash (with or without the leading '#'). Returns the state or null.
function readHash(hash) {
  var h = String(hash || '').replace(/^#/, '');
  if (!h) return null;
  var o = parseJson(h);
  return o && typeof o === 'object' ? o : null;
}

function closeUrl(returnTo, result) {
  var r = {}, k;
  for (k in result) r[k] = result[k];
  r.v = VERSION;
  return (returnTo || 'pebblejs://close#') + encodeURIComponent(JSON.stringify(r));
}

// Tries the string as JSON, then URI-decoded (clients differ on whether e.response is decoded).
function parseJson(s) {
  try { return JSON.parse(s); } catch (e) { /* try decoded */ }
  try { return JSON.parse(decodeURIComponent(s)); } catch (e2) { return null; }
}

// Same rules as schedule.validate, kept here so the page needs no other module.
function schedError(sch) {
  if (!sch) return null;
  if (!sch.days || !sch.days.length) return 'Pick at least one day.';
  if (!(sch.to > sch.from)) return '“Until” has to be later than “From” (windows can’t cross midnight yet).';
  if (sch.from < 0 || sch.to > 1440) return 'Times must be within the day.';
  return null;
}

function isInt(x) { return typeof x === 'number' && isFinite(x) && Math.floor(x) === x; }

// Keeps well-formed favorites only, in order, without exact duplicates.
function cleanFavs(favs) {
  var out = [], seen = {};
  if (!favs || !favs.length) return out;
  for (var i = 0; i < favs.length && out.length < 40; i++) {
    var f = favs[i];
    if (!f || !KEY_RE.test(f.k)) continue;
    var sch = null;
    if (f.sch) {
      var days = [], d;
      for (d = 0; d < (f.sch.days || []).length; d++) {
        var x = f.sch.days[d];
        if (isInt(x) && x >= 0 && x <= 6 && days.indexOf(x) < 0) days.push(x);
      }
      days.sort();
      sch = { days: days, from: f.sch.from, to: f.sch.to };
      if (!isInt(sch.from) || !isInt(sch.to) || schedError(sch)) continue;
    }
    var sig = f.k + JSON.stringify(sch);
    if (seen[sig]) continue;
    seen[sig] = true;
    out.push({ k: f.k, sch: sch });
  }
  return out;
}

// Fills in defaults and drops values outside the allowed choices.
function cleanSettings(set) {
  var s = set || {}, out = {};
  out.range = isInt(s.range) && s.range >= 2 && s.range <= 20 ? s.range : DEFAULTS.range;
  for (var k in CHOICES) out[k] = CHOICES[k].indexOf(s[k]) >= 0 ? s[k] : DEFAULTS[k];
  return out;
}

// The page's answer (e.response) → { favs, set, key (undefined = unchanged), update } or null for a
// cancelled or unreadable answer.
function parseResult(response) {
  if (!response || response === 'CANCELLED') return null;
  var o = parseJson(response);
  if (!o || typeof o !== 'object' || o.v !== VERSION || !o.favs || !o.set) return null;
  var out = { favs: cleanFavs(o.favs), set: cleanSettings(o.set), update: o.update === true };
  if (typeof o.key === 'string') {
    var key = o.key.replace(/\s+/g, '');
    if (key === '' || /^[A-Za-z0-9_-]{8,100}$/.test(key)) out.key = key;
  }
  return out;
}

// Is a downloaded stop index usable, and newer than the one we have? (decision 14)
function indexUsable(idx) {
  return !!idx && idx.v === 1 && /^\d{4}-\d{2}-\d{2}$/.test(idx.built || '') &&
    Object.prototype.toString.call(idx.k) === '[object Array]' && idx.k.length > 0 &&
    Object.prototype.toString.call(idx.s) === '[object Array]' && idx.s.length > 100 && !!idx.r;
}
function indexNewer(a, b) { return indexUsable(a) && (!indexUsable(b) || a.built > b.built); }

module.exports = {
  VERSION: VERSION, DEFAULTS: DEFAULTS, CHOICES: CHOICES, openUrl: openUrl, readHash: readHash,
  closeUrl: closeUrl, parseResult: parseResult, cleanFavs: cleanFavs, cleanSettings: cleanSettings,
  schedError: schedError, indexUsable: indexUsable, indexNewer: indexNewer
};
