// protocol.js: pack data for AppMessage so the C side can parse it with simple splitting.
// Pure. ES5. See docs/protocol.md for the full message list and the C parsing notes.
//
// Records are separated by RS (\x1e), fields by US (\x1f), list items by ',' .
// A card's departures are "epochSec+" (live prediction) or "epochSec-" (scheduled only).

var RS = '\x1e', US = '\x1f';

function clean(s) { return String(s == null ? '' : s).replace(/[\x1e\x1f,]/g, ' '); }

function hexToInt(hex) { return parseInt(String(hex).replace('#', ''), 16) || 0; }

function intToHex(n) { return '#' + ('000000' + (+n || 0).toString(16).toUpperCase()).slice(-6); }

// card: { k, r, c (#RRGGBB), h (headsign), s (stop name), w (walk min), m (walk metres), sc (0|1), d: [{t, rt}],
//         tc (#RRGGBB pill text colour, default white), nb (0|1: a nearby route, not a favorite) }
function packCards(cards) {
  return cards.map(function (c) {
    return [clean(c.k), clean(c.r), String(hexToInt(c.c)), clean(c.h), clean(c.s), String(c.w), String(c.m), c.sc ? '1' : '0',
      c.d.map(function (d) { return d.t + (d.rt ? '+' : '-'); }).join(','), String(hexToInt(c.tc || '#FFFFFF')),
      c.nb ? '1' : '0'].join(US);
  }).join(RS);
}

function unpackCards(str) {
  if (!str) return [];
  return str.split(RS).map(function (rec) {
    var f = rec.split(US);
    return { k: f[0], r: f[1], c: intToHex(f[2]), h: f[3], s: f[4], w: +f[5], m: +f[6], sc: f[7] === '1' ? 1 : 0,
      d: f[8] ? f[8].split(',').map(function (x) { return { t: parseInt(x, 10), rt: x.slice(-1) === '+' ? 1 : 0 }; }) : [],
      tc: f[9] === undefined ? '#FFFFFF' : intToHex(f[9]), nb: f[10] === '1' ? 1 : 0 };
  });
}

// route item for the "nearby routes" list: { k, r, c, h, s, w, fav (0|1), sc (0|1), tc }
function packRoutes(items) {
  return items.map(function (i) {
    return [clean(i.k), clean(i.r), String(hexToInt(i.c)), clean(i.h), clean(i.s), String(i.w), i.fav ? '1' : '0', i.sc ? '1' : '0',
      String(hexToInt(i.tc || '#FFFFFF'))].join(US);
  }).join(RS);
}

function unpackRoutes(str) {
  if (!str) return [];
  return str.split(RS).map(function (rec) {
    var f = rec.split(US);
    return { k: f[0], r: f[1], c: intToHex(f[2]), h: f[3], s: f[4], w: +f[5], fav: +f[6], sc: +f[7],
      tc: f[8] === undefined ? '#FFFFFF' : intToHex(f[8]) };
  });
}

module.exports = { RS: RS, US: US, packCards: packCards, unpackCards: unpackCards, packRoutes: packRoutes, unpackRoutes: unpackRoutes };
