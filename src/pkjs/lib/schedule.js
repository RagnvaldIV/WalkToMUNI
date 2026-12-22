// schedule.js: which favorites are active at a given time.
// Pure: no I/O. ES5 so it runs in PebbleKit JS and in Node tests.
//
// A favorite is { id, k, sch }:
//   k   = "ROUTE|DIR", e.g. "N|IB" (DIR is IB or OB)
//   sch = null for always-on, or { days: [0..6] (0 = Sunday), from: minutes, to: minutes }
//         active when today is in days and from <= minute-of-day < to. Windows do not cross midnight.

function isActive(fav, date) {
  if (!fav.sch) return true;
  var day = date.getDay();
  var m = date.getHours() * 60 + date.getMinutes();
  return fav.sch.days.indexOf(day) >= 0 && m >= fav.sch.from && m < fav.sch.to;
}

// Returns { keys: [...active keys], schedOnly: [...keys active only through a schedule], always: [...] }
function active(favs, date) {
  var keys = {}, always = {}, i;
  for (i = 0; i < favs.length; i++) {
    if (!favs[i].sch) always[favs[i].k] = true;
    if (isActive(favs[i], date)) keys[favs[i].k] = true;
  }
  var k = Object.keys(keys);
  return {
    keys: k,
    schedOnly: k.filter(function (x) { return !always[x]; }),
    always: Object.keys(always)
  };
}

// A string that changes whenever the active set changes; compare it each minute to know when to re-send.
function signature(favs, date) { return active(favs, date).keys.sort().join(','); }

function validate(sch) {
  if (!sch) return null;
  if (!sch.days || !sch.days.length) return 'Pick at least one day.';
  if (!(sch.to > sch.from)) return 'The end time has to be later than the start (no windows across midnight yet).';
  if (sch.from < 0 || sch.to > 1440) return 'Times must be within the day.';
  return null;
}

module.exports = { isActive: isActive, active: active, signature: signature, validate: validate };
