// demo.js: sample cards for someone who hasn't set the app up: no 511 key and no saved favorites (decision 17).
// That is a new install, or a visitor trying the app in the appstore's browser preview. Pure, ES5.
// The place, stops and routes are real; the times are made up, and the watch marks every card "Demo".

var LOC = { lat: 37.76137, lon: -122.42830 };                 // Church St & 18th St
var FAVS = [{ k: '33|IB', sch: null }, { k: 'J|IB', sch: null }];
// First departure (minutes after the demo started), then one every `every` minutes.
var TIMES = { '33|IB': [7, 12], 'J|IB': [10, 11], 'J|OB': [6, 10], '33|OB': [13, 13] };
var COUNT = 6;

function active(key, favs) { return !key && !favs.length; }

// Departures at a stop serving these keys, in sf511.parse()'s form. start: when the demo began, now: both epoch
// seconds. The times are fixed by start, so they count down and pass like real ones.
function departures(keys, start, now) {
  var out = [];
  keys.forEach(function (key) {
    var t = TIMES[key];
    if (!t) return;
    var step = t[1] * 60, first = start + t[0] * 60 + 50;
    var i = Math.max(0, Math.ceil((now - first) / step));
    for (var n = 0; n < COUNT; n++, i++) out.push({ key: key, t: first + i * step, rt: i % 3 === 2 ? 0 : 1, dest: '' });
  });
  return out.sort(function (a, b) { return a.t - b.t; });
}

module.exports = { LOC: LOC, FAVS: FAVS, active: active, departures: departures };
