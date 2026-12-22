# Phone ⇄ watch protocol

AppMessage dictionaries. Every message has `TYPE`. Keys go in `package.json` under `pebble.messageKeys`:

```
TYPE, MODE, RANGE, HEADROOM, NFAV, THEME, SUNRISE, SUNSET, CARDS, ROUTES, KEY, VALUE, TEXT
```

## Message types

| TYPE | Name | Direction | Other keys |
|---|---|---|---|
| 1 | GET_NEARBY | watch → phone | none. The phone uses its own GPS fix |
| 2 | NEARBY | phone → watch | MODE, RANGE, HEADROOM, NFAV, THEME, SUNRISE, SUNSET, and CARDS (mode cards) or ROUTES (mode prompt) |
| 3 | GET_ROUTES | watch → phone | none |
| 4 | ROUTES | phone → watch | ROUTES |
| 5 | ADD_FAV | watch → phone | KEY = "N\|IB". Saved as an always-on favorite |
| 6 | SET_RANGE | watch → phone | VALUE = minutes |
| 7 | SET_HEADROOM | watch → phone | VALUE = minutes |
| 8 | SET_THEME | watch → phone | VALUE = 0 auto, 1 light, 2 dark |
| 9 | ERROR | phone → watch | VALUE = code, TEXT = short message for the screen |

MODE: 0 cards, 1 prompt (no active favorite in range), 2 no stops in range, 3 loading.
ERROR codes: 1 no GPS fix, 2 no network, 3 no 511 key, 4 rate limited, 5 511 error.

After any change (ADD_FAV, SET_*), the phone replies with a fresh NEARBY (and ROUTES if the watch had
asked for routes since the app opened).

## Times

All times are **epoch seconds** (Int32), matching `time(NULL)` on the watch.
SUNRISE and SUNSET are today's, for the phone's location. The watch decides dark mode itself:
`dark = THEME==2 || (THEME==0 && (now < SUNRISE || now >= SUNSET))`, re-checked every minute tick.

The watch recomputes "leave in" every minute from absolute times:
`leave = (departure - now)/60 - walk - headroom`. When a card has no catchable departure left,
the watch sends GET_NEARBY.

## Packed strings

`CARDS` and `ROUTES` are strings. Records are separated by `\x1e` (RS), fields by `\x1f` (US).
Encoder and decoder: `src/pkjs/lib/protocol.js` (tested).

CARDS record fields, in order:

1. key, e.g. `N|IB`
2. route label, e.g. `N`
3. colour as a decimal int of 0xRRGGBB (use `GColorFromHEX`; on black-and-white use black)
4. headsign, e.g. `Caltrain`
5. stop name, e.g. `Church St & Duboce Ave` (the watch breaks the line before `&`)
6. walk minutes
7. walk metres
8. `1` if active only through a schedule (draw a small clock icon), else `0`
9. departures, comma-separated: `1800000000+` live prediction, `1800000600-` scheduled only
10. pill text colour as a decimal int of 0xRRGGBB (white or black; decision 13)

ROUTES record fields: key, route, colour, headsign, nearest stop name, walk minutes,
saved-as-always flag, active-through-schedule flag, pill text colour. At most 30 routes, nearest first.

## C side notes

- Open the inbox with `app_message_inbox_size_maximum()`.
- Don't use `strtok` (it skips empty fields). Split on RS and US by hand, in place.
- Cap at 8 cards and 4 departures per card. The phone already sends at most that.
- Keep parsed cards in a static array; no heap churn per minute tick.
