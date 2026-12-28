// sf511.js: 511 SF Bay real-time departures for Muni (agency "SF").
// parse() is pure and tested; fetchStop() does the network call (XMLHttpRequest, which PebbleKit JS has).
//
// Verified against a real reply (milestone 1, test/fixtures/stopmonitoring.json):
//   ServiceDelivery.StopMonitoringDelivery (object, not array).MonitoredStopVisit[]
//     .MonitoredVehicleJourney: LineRef "33", DirectionRef "IB", DestinationName "Sacramento St & Cherry St",
//       VehicleRef ("5788" or null), VehicleLocation {Latitude, Longitude} (strings, "" when no vehicle)
//     .MonitoredVehicleJourney.MonitoredCall: StopPointRef "13322", StopPointName, DestinationDisplay
//       "Sacramento + Cherry", Aimed/ExpectedArrivalTime and Aimed/ExpectedDepartureTime (ISO UTC, "Z").
//       ExpectedDepartureTime is null even for tracked buses, so ExpectedArrivalTime is the live time.
//   Trips with no vehicle assigned still get an ExpectedArrivalTime (the delay of the bus ahead carried
//   forward); they count as scheduled (rt 0), not live.
//
// Known quirks:
// - Ask for format=json explicitly; the API defaults to XML.
// - JSON responses can start with a UTF-8 byte-order mark; strip it before JSON.parse.
// - Default rate limit is 60 requests per hour per key. See CLAUDE.md "Rate limit budget".

var BASE = 'https://api.511.org/transit/StopMonitoring';

function url(key, stopCode) {
  return BASE + '?api_key=' + encodeURIComponent(key) + '&agency=SF&format=json&stopCode=' + encodeURIComponent(stopCode);
}

function stripBom(text) { return text && text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text; }

function arr(x) { return x == null ? [] : (Array.isArray(x) ? x : [x]); }

// Returns [{ key: "N|IB", t: epochSec, rt: 0|1, dest: "..." }] sorted by time.
function parse(text) {
  var j = typeof text === 'string' ? JSON.parse(stripBom(text)) : text;
  var sd = j.ServiceDelivery || j.Siri && j.Siri.ServiceDelivery || {};
  var out = [];
  arr(sd.StopMonitoringDelivery).forEach(function (del) {
    arr(del.MonitoredStopVisit).forEach(function (v) {
      var mvj = v.MonitoredVehicleJourney || {};
      var call = mvj.MonitoredCall || {};
      var line = mvj.LineRef, dir = mvj.DirectionRef;
      var expected = call.ExpectedDepartureTime || call.ExpectedArrivalTime;
      var aimed = call.AimedDepartureTime || call.AimedArrivalTime;
      var when = expected || aimed;
      var loc = mvj.VehicleLocation || {};
      var tracked = !!(mvj.VehicleRef || loc.Latitude);
      if (!line || !dir || !when) return;
      out.push({
        key: line + '|' + dir,
        t: Math.round(Date.parse(when) / 1000),
        rt: expected && tracked ? 1 : 0,
        dest: call.DestinationDisplay || mvj.DestinationName || ''
      });
    });
  });
  return out.sort(function (a, b) { return a.t - b.t; });
}

// cb(err, departures, fromCache). Caches per stop for maxAgeSec to protect the rate limit.
// The cache is kept in localStorage ('cache511') so reopening the app within a minute costs nothing.
// Errors: 'rate_limited' (HTTP 429), 'bad_key' (401/403), 'http_<status>', 'network', 'timeout' (no answer in
// TIMEOUT_MS), or a parse error. cb is called exactly once.
var TIMEOUT_MS = 15000;
var CACHE_KEY = 'cache511';
function loadCache() {
  try { return (typeof localStorage !== 'undefined' && JSON.parse(localStorage.getItem(CACHE_KEY))) || {}; }
  catch (e) { return {}; }
}
function saveCache(cache, now, maxAgeSec) {
  if (typeof localStorage === 'undefined') return;
  var keep = {};
  for (var k in cache) if (now - cache[k].at < maxAgeSec) keep[k] = cache[k];
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(keep)); } catch (e) { /* full: skip */ }
}
var cache = null;
function fetchStop(key, stopCode, maxAgeSec, done) {
  var timer = null, over = false;
  function cb(err, deps, fromCache) {
    if (over) return;
    over = true;
    clearTimeout(timer);
    done(err, deps, fromCache);
  }
  if (!cache) cache = loadCache();
  var hit = cache[stopCode], now = Date.now() / 1000;
  if (hit && now - hit.at < maxAgeSec) return cb(null, hit.deps, true);
  var xhr = new XMLHttpRequest();
  xhr.onload = function () {
    if (xhr.status === 429) return cb(new Error('rate_limited'));
    if (xhr.status === 401 || xhr.status === 403) return cb(new Error('bad_key'));
    if (xhr.status !== 200) return cb(new Error('http_' + xhr.status));
    var deps;
    try { deps = parse(xhr.responseText); } catch (e) { return cb(e); }
    cache[stopCode] = { at: now, deps: deps };
    saveCache(cache, now, maxAgeSec);
    cb(null, deps, false);
  };
  xhr.onerror = function () { cb(new Error('network')); };
  xhr.open('GET', url(key, stopCode));
  timer = setTimeout(function () { cb(new Error('timeout')); }, TIMEOUT_MS);
  xhr.send();
}

module.exports = { url: url, stripBom: stripBom, parse: parse, fetchStop: fetchStop };
