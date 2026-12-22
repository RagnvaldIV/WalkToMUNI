// sun.js: sunrise and sunset for a day and place (sunrise equation, about 1 minute accuracy).
// Pure: no I/O. ES5 so it runs in PebbleKit JS and in Node tests.

var RAD = Math.PI / 180;

// date: any moment on the LOCAL calendar day wanted (uses the phone's time zone).
// Returns { rise: epochMs, set: epochMs }, or null when the sun never rises or never sets (polar).
function times(date, lat, lon) {
  var noonUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  var n = Math.round(noonUtc / 86400000 + 2440587.5 - 2451545); // days since J2000 at noon
  var J = n - lon / 360;                                          // mean solar noon
  var Mdeg = (357.5291 + 0.98560028 * J) % 360;
  var M = Mdeg * RAD;
  var C = 1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M);
  var L = ((Mdeg + C + 180 + 102.9372) % 360) * RAD;              // ecliptic longitude
  var Jtransit = 2451545 + J + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  var dec = Math.asin(Math.sin(L) * Math.sin(23.4397 * RAD));
  var phi = lat * RAD;
  var cosW = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  if (cosW < -1 || cosW > 1) return null;
  var w = Math.acos(cosW) / RAD / 360;
  function toMs(j) { return Math.round((j - 2440587.5) * 86400000); }
  return { rise: toMs(Jtransit - w), set: toMs(Jtransit + w) };
}

// mode: 'a' auto, 'l' light, 'd' dark. sr/ss/now in the same unit (the watch uses epoch seconds).
function isDark(mode, sr, ss, now) {
  if (mode === 'd') return true;
  if (mode !== 'a' || sr == null || ss == null) return false;
  return now < sr || now >= ss;
}

module.exports = { times: times, isDark: isDark };
