# WalkToMUNI (Muni times for Pebble)

A Pebble watch app for San Francisco Muni. For each of the user's favorite routes (route + direction)
that has a stop within walking range, it shows when the next catchable bus leaves and when to start
walking. If no favorite is nearby, it offers nearby routes to add.

The whole feature set was designed in a working browser prototype first: **`docs/prototype.html`**.
Open it in a browser; it simulates the phone app, the watch (all three models), GPS, the clock and the
phone ⇄ watch messages. When this file and the prototype disagree on behaviour, the prototype wins
unless a decision below says otherwise. Its script is split into sections named after the real files
(`pkjs/nearby.js`, `src/c (watch side)`, …), so lift logic from there.

## Status

- Done: prototype; pure phone-side logic ported to ES5 modules with Node tests (`src/pkjs/lib/`);
  protocol defined (`docs/protocol.md`); 511 check script (`tools/check-511.js`).
- Done: milestone 0. SDK 4.44 project (`package.json`, `wscript`, hello world in `src/c/main.c` and
  `src/pkjs/index.js`); builds and runs in the flint, emery and gabbro emulators.
- `package.json` uses manifest version 2 (SDK 4.44's default): the phone JS only gets the network domains
  and permissions listed in `pebble.usesPermissions` (now `Location` and `Internet` for `api.511.org`).
  Add any new domain there. A denied request can also mean the user hasn't approved it yet.
- Done: milestone 1. `sf511.parse` is tested against a real reply (`test/fixtures/stopmonitoring.json`,
  stop 13322 "18th St & Church St"). Checked live on 2026-12-21: DirectionRef is `IB`/`OB` for buses and
  Metro alike (33|OB at 13323, 22|OB at 14005, J|IB and J|OB at 14006). Direction belongs to the trip, not
  the stop: one stop's reply can hold both directions of a line, so filter by key. Replies seen so far
  held about 3 departures per route; the detail screen may get only 3, not 4.
- Done: milestone 2. `tools/build-stops.js` → `src/pkjs/stops.json` (3,240 stops, 135 keys, 204 KB,
  53 KB gzipped), unpacked by `lib/stops.js`; `test/stops.test.js` checks it against the prototype's
  sample places and the live 511 replies. Whether 204 KB can ship inside the .pbw is untested; the owner will decide later.
- Done: milestone 3. Works in all three emulators (GPS set with `pebble emu-set-location`) and on the real watch.
  On the real watch (2026-12-21, via `--cloudpebble`): prompt screen with no favorite nearby, then two 18
  cards from live 511 data; a Select refresh within 60 s was served from the cache (no requests spent). The per-stop cache is kept in `localStorage` (`cache511`) so it also survives reopening the app.
  `lib/plan.js` (pure, tested) does fix + favorites + 511 replies → NEARBY; `index.js` does the I/O, a
  50-requests-per-hour budget kept in `localStorage` (`stamps511`), and logs with a `[muni]` prefix.
  Until the settings page saves favorites once, `dev.SEED_FAVS` stands in; it is empty because the repo
  is public (the owner's commute is entered through the settings page instead). The .pbw is 539 KB with 244 KB of JS
  (the stop index included) and installs through the phone app too, so bundling the index works.
- Known limit: at most 3 stops per refresh means a 4th nearby favorite can be left out.
- Milestone 4 works in all three emulators: cards, detail, menu (headroom, theme, refresh, add nearby
  route, walk range), prompt, no-stops and error screens, countdown, Go-now vibration, auto/light/dark,
  rect + round, colour + B&W. Screenshots in `docs/screenshots/` (made with `tools/screenshots.sh` and
  demo data). Waiting on the owner's check on the real watch and a side-by-side look with the prototype.
  Watch code: `main.c` (tick, Go-now), `comm.c` (AppMessage queue), `data.c` (parsing, countdown,
  persist), `ui.c` (fonts per model, theme colours, pill, icons, toast), `win_cards.c`, `win_detail.c`,
  `win_menu.c`. Touch input is not done (optional, decision 9).
- Demo mode: `DEMO: true` in `src/pkjs/dev.js` gives made-up departures and no 511 requests, for
  emulator screenshots. Keep it false in anything installed for real use (index.js logs a warning).
- Font mapping used (prototype CSS px → system fonts): flint Gothic 14/18, LECO 36 numbers, Gothic 28
  for "Go now"; emery and gabbro Gothic 14/18/24, Roboto Bold 49 numbers, Bitham 42 Bold for "Go now".
- Milestone 5: built and published (2026-12-21); waiting on the owner's check on the phone. Public repo
  github.com/RagnvaldIV/WalkToMUNI, site https://ragnvaldiv.github.io/WalkToMUNI/ (`SITE` in
  `index.js`; its domain is in `pebble.usesPermissions`). `site/` holds the landing page (`index.html`),
  the settings page (`settings/index.html`, the prototype's Favorites and Settings tabs), the icon and
  the release `WalkToMUNI.pbw` (committed; the only .pbw not gitignored). `node tools/build-site.js` →
  `build/site/` adds `lib.js` (a bundle of `lib/config.js` + `lib/stops.js`) and `stops.json`.
  `lib/config.js` (pure, tested) owns both directions of the format: state in the URL hash, answer via
  `pebblejs://close#`. The 511 key is never sent to the page or logged; the page only sends a key back
  when one is typed ('' = remove). `index.js`: `showConfiguration`, `webviewclosed`, `updateIndex`
  (downloads `SITE/stops.json`, keeps it in `localStorage` `stopsIdx` if `config.indexNewer`).
  `.github/workflows/site.yml` rebuilds the index from GTFS, runs the tests and deploys to Pages monthly
  and on site pushes. Checked with jsdom + a fake Pebble in Node (page flows, round trip, update).
  Untested: the page on a real phone; whether a 204 KB `localStorage` item fits; whether the Pebble app
  opens a downloaded .pbw (README offers Developer Connection as the fallback).
- Name: WalkToMUNI (renamed from "Muni Times" on 2026-12-21; same UUID, so it installs over the old
  one). Icon: a "spaghetti" m (one continuous round-ended stroke with two arches) in a stopwatch, drawn
  by `tools/make-icon.js`; drawn from scratch in the style of Muni's lettering, not traced from SFMTA's
  worm logo (their trademark). The Pebble phone app shows the default icon for sideloaded apps; it takes
  icons from an app store listing, so the custom icon shows there only after the app is published.
  The watch's own launcher shows it.
- Public repo rules: no 511 key anywhere (the app takes it only from the settings page; there is no
  secrets file in `src/`), `dev.js` keeps `SEED_FAVS: []` and `DEMO: false`, and no screenshots or
  examples near the owner's home; use Church St & 18th St (37.76137, -122.42830) for examples.
- Milestone 6 (built 2026-12-28, version 1.0.0; demo mode added in 1.1.0; the owner confirmed the nearby cards on the real watch): nearby
  cards and Up = headroom (decisions 15 and 16), stop holding (`nearby.makeHold`), 15 s limit on 511 requests, 20 s on
  GPS, the timer waits 10 min after a 429, an error doesn't replace cards that are still good (toast), the
  watch shows its own error when the phone is silent. `test/index.test.js` runs `index.js` with a fake phone
  and clock. `site/WalkToMUNI.pbw` is 1.1.0 (2026-12-28; the appstore has 1.0.0 until the owner uploads it). Appstore
  listing drafted in `docs/store/` (text, icons, 5 screenshots per model; category Daily); live since 2026-12-28 at
  https://apps.repebble.com/baaeb0f3ee534c3198d6b72b.
- The owner has a Pebble Round 2 (`gabbro`) and a 511 API token. Friends with other models, some on
  iPhone, want to use it. Opening the downloaded .pbw on the owner's phone offered to install it (2026-12-21).

## Decisions (keep these unless the owner changes them)

1. **City: San Francisco, agency Muni** (511 agency code `SF`). Other agencies later, maybe.
2. **A favorite is a route + direction** (`N|IB`, `38R|OB`), not a stop. The app picks the stop.
3. **Stop choice: soonest catchable bus.** For each active favorite, every stop within the walk range
   that serves it is a candidate. A departure is catchable if `departure ≥ now + headroom + walk`.
   The stop whose first catchable departure is soonest wins; ties go to the shorter walk.
4. **Walk range** in minutes (2–20, default 10). Walk time is estimated: straight-line distance × 1.3,
   at a pace of 65/80/95 m per minute (relaxed/normal/brisk). A walking-directions API is optional, later.
5. **Headroom**: extra minutes to get out the door (0/2/5/10), added to every walk. Set from the watch
   menu or the phone. Stays until changed.
6. **Scheduled favorites**: a favorite is either always on, or on a schedule = set of weekdays + one time
   window (`from` ≤ t < `to`, minutes of day, no crossing midnight). The same route can have several
   entries. Typical use: a commute, one direction in the morning and the other in the evening.
   The phone decides which are active; schedules never go to the watch.
7. **Watch can add favorites (as always-on) but cannot remove them or edit schedules.** Removing from the
   watch was too easy to do by accident. All editing is on the phone.
8. **Theme**: light, dark, or auto (default). Auto is dark from sunset to sunrise at the phone's location.
   The phone sends today's sunrise and sunset; the watch flips by itself on its minute tick.
9. **Watch models**: Pebble 2 Duo (`flint`, 144×168, black & white, no touch), Pebble Time 2 (`emery`,
   200×228, 64 colours, touch), Pebble Round 2 (`gabbro`, 260×260 round, 64 colours, touch), and the
   older Pebble Time / Time Steel (`basalt`, 144×168 colour), Pebble Time Round (`chalk`, 180×180 round)
   and Pebble 2 (`diorite`, 144×168 B&W). One build targets all six. The 144 px screens and chalk use the
   small fonts (`g_small`); round layout numbers are tuned on gabbro and scaled with `RND()`. The original
   Pebble / Steel (`aplite`) is left out: the app is 2 KB over its 24 KB app memory before any heap.
   Buttons are the main input everywhere; touch is optional extra.
10. **Page order** on the watch: "leave soonest" first (default) or "shortest walk" first; a phone setting.
11. **The watch counts down by itself.** Departures travel as absolute epoch seconds; the watch redraws
    each minute and only asks the phone for more when a card runs out of catchable buses.
12. **Part-time lines** (owls, rail-substitution buses like `NBUS`, expresses, 714, 39) appear among
    nearby routes only while they run: from 30 min before a timetable window opens until it closes, or
    whenever a live 511 reply includes them (construction substitutions aren't in the timetable).
    Part-time = under 12 h of service on every day it runs. `stops.isRunning`. Favorites are not filtered.
13. **Route colours**: trams (Metro, F streetcar, cable cars) use Muni's real colours snapped to the
    Pebble palette; rail-substitution buses (`NBUS`…) take their line's colour; other buses use made-up
    Pebble colours (the prototype's table, rapids `AA0000`, owls `555555`, the rest from a fixed palette in
    `tools/build-stops.js`). The index stores each pill's colour and text colour.
14. **Stop index updates**: the settings page shows the index's age and prompts the user to update it when
    it is over 30 days old or its timetable has ended (`stops.freshness`). Updating downloads a hosted,
    prebuilt `stops.json` (rebuilt monthly) and caches it in `localStorage`; the bundled copy is the fallback.
15. **Nearby routes as cards** (owner's request, 2026-12-28): after the last favorite, Down goes on to
    cards for other routes in range, labelled "Nearby" (at most 8). Their live times are asked for only when
    the user scrolls there (GET_NEARBY VALUE 1, then kept on until the app closes), or straight away when no
    active favorite has a catchable bus. At most 3 extra stops, each route's nearest stop, favorites' requests
    first. No Go-now vibration for them.
16. **Up on the first card opens headroom** (a small "+" above the page dots hints at it).
17. **Demo mode** (owner's request, 2026-12-28; not in the prototype): with no 511 key and no saved favorites,
    the app shows sample times at Church St & 18th St (`lib/demo.js`), without GPS or requests. Every card says
    "Demo", a last page explains how to get real times, and it never vibrates. Meant for the appstore's
    browser preview, which runs the real app in an emulator (its location falls back to Palo Alto and its
    requests go through a relay, so nobody should enter a key there). Saving a favorite or key ends it.

## Architecture

```
watch (C, src/c/)            phone (PebbleKit JS, src/pkjs/)          outside
  cards / detail / menus  ⇄    index.js: messages, refresh policy  →  511 StopMonitoring (live times)
  layout: rect + round          lib/nearby.js   (pure, tested)          GPS (navigator.geolocation)
  countdown + theme flip        lib/schedule.js (pure, tested)
                                lib/sun.js      (pure, tested)
                                lib/sf511.js    (parse tested; fetch)
                                lib/protocol.js (pure, tested)
                                lib/plan.js     (pure, tested: fix + 511 → NEARBY)
                                lib/demo.js     (pure, tested: sample times before setup)
                                lib/stops.js    (pure, tested: unpacks stops.json)
                                stops.json      (stop index, built from GTFS)
                              settings page (HTML, opened from the Pebble app): favorites, schedules,
                                walk range, headroom, theme, pace, page order, 511 key
```

Message list and packing: `docs/protocol.md`. Keep payloads small and flat; the C side splits strings.

**511 StopMonitoring, real field names** (from the saved reply): `ServiceDelivery.StopMonitoringDelivery`
(a single object) `.MonitoredStopVisit[].MonitoredVehicleJourney` with `LineRef` ("33"), `DirectionRef`
("IB"), `DestinationName`, `VehicleRef` (null when no bus is assigned), `VehicleLocation.Latitude/Longitude`
(strings, "" when none), and `MonitoredCall` with `StopPointRef` ("13322", the 5-digit stop code),
`StopPointName`, `DestinationDisplay` (short headsign, "Sacramento + Cherry"), `Aimed/ExpectedArrivalTime`,
`Aimed/ExpectedDepartureTime` (ISO UTC). `ExpectedDepartureTime` is null even for tracked buses, so the
live time is `ExpectedArrivalTime`. Trips without a vehicle still get an expected time (the delay of the
bus ahead carried forward); the parser marks them scheduled (`rt` 0).

## Watch UI (see the prototype for exact layouts on all three models)

- **Cards window** (root): one active favorite per page, then nearby routes. Up/Down change page (Up on
  the first opens headroom), Select opens detail,
  long-press Select opens the menu, Back exits. Page dots on the right edge.
  Card, top to bottom: clock · route pill (route colour) + headsign ("to Caltrain") · "Leave in" label
  (+N headroom tag when set) · big number with "min", or "Go now" · **stop name, bold, up to two lines,
  broken before " & "** so the cross street reads · "8:09 · 6 min walk" (`*` = scheduled, not live) ·
  "then 8:22 · 8:33". Leave colour: green > 2 min, orange 1–2, red at Go now (black on the Duo).
  Vibrate once (short pulse) when the first card reaches Go now.
- **Prompt** (no catchable bus found, or no key and no favorite nearby): "No favorites nearby right now", Select → nearby routes.
- **No stops** in range: Select → walk-range menu.
- **Detail**: route + headsign, stop (two lines), walk min · metres (+headroom), next 3–4 departures
  with a filled dot for live and a hollow dot for scheduled.
- **Menu**: Headroom · Theme · Refresh · Add nearby route · Walk range.
- Layout rules: branch on `PBL_ROUND` (centred, insets for the circle) and `PBL_COLOR`
  (black-and-white: pills and highlights in black, white text). Font sizes in the prototype's `MODELS.f`
  table are a starting point; map them to the system fonts (Gothic, Bitham, Roboto/LECO).
- Dark theme: black background, white text; leave colours brighten (green 0x55FF55, orange 0xFFAA00,
  red 0xFF5555); menu highlight stays cobalt 0x0055AA on colour watches.

## Phone side

- PebbleKit JS runs only while the watch app is open. On `ready`: get a GPS fix, load settings from
  `localStorage`, build NEARBY, send. Then refresh on GET_NEARBY and on a timer while open.
- Every minute, compare `schedule.signature(favs, now)`; if it changed, re-send NEARBY.
- Departures: one 511 StopMonitoring request per candidate stop, with `format=json`, strip a leading
  byte-order mark before `JSON.parse`. Cache each stop's reply for 60 s.
- **Rate limit budget: 60 requests per hour per key (511's default).** So: query at most the best
  3 stops per refresh (nearest stop per active favorite first), refresh no more often than every
  3 minutes (6 when nearby routes are included, up to 6 stops) unless the watch asks because a bus left, and never in the background. Show ERROR code 4
  on the watch when rate limited. If testing burns through it, ask 511 for a higher limit
  (511sfbaydeveloperresources@googlegroups.com, without including the key).
- 511 key: each user enters their own in the settings page (`localStorage` `key511`). Nothing is built
  into the .pbw; `tools/check-511.js` reads `API_511_KEY` from the environment.

## Stop index

Needed for "stops near me" without a network call. `node tools/build-stops.js` downloads SFMTA's public
GTFS (`muni-gtfs.apps.sfmta.com/data/muni_gtfs-current.zip`, linked from sfmta.com/reports/gtfs-transit-data;
no 511 key, so it costs no rate budget) and writes `src/pkjs/stops.json`; pass a zip path to build offline.
Shape is documented in `src/pkjs/lib/stops.js`: key list, per-key route info (name, colour, most common
headsign, pill text colour), part-time service windows, and per stop
`[code, name, lat×1e5, lon×1e5, [key indexes]]`. Facts checked against live 511:
- StopMonitoring's stop code is GTFS `stop_code` (13322), which is `1` + `stop_id` (3322).
- `directions.txt` names each route's direction; 0 = Outbound, 1 = Inbound. LineRef = `route_short_name`.
- The most common `trip_headsign` equals 511's `DestinationDisplay` ("Sacramento + Cherry").
- `route_color` holds Muni's real colours (mostly 005B95 blue, BF2B45 red for rapids, A96614 for the J…);
  only the trams' colours are used (decision 13).
- Substitution buses run every day, not only during construction: `NBUS`/`KBUS`/`TBUS` 5:00–6:30 on
  weekdays (to ~8:30 at weekends) and around midnight; owls ~23:40–6:50. Windows come from `calendar.txt`;
  holiday-only services (in `calendar_dates.txt`) are left out.
- The feed's calendar ends 2027-01-15 (stored as `feed`); `built` is the build date (decision 14).
If 204 KB is too large to bundle in the app, host it with the settings page and cache it in
`localStorage` on first run.

## Milestones

Work through these in order; each ends with something the owner can check on the watch or in a test.

0. **SDK project.** Run `pebble new-project` in a temp folder (with PebbleKit JS) and merge its
   `package.json`, `wscript` and skeleton into this repo without overwriting our files. Set
   `targetPlatforms` to `flint`, `emery`, `gabbro`; `enableMultiJS: true`; capabilities `location`
   and `configurable`; message keys from `docs/protocol.md`. `pebble build` passes; hello world runs in
   `pebble install --emulator gabbro` (and emery, flint). Check SDK docs for exact field names.
1. **Real 511 data.** Owner runs `node tools/check-511.js find "Church St & 18th"` then
   `node tools/check-511.js stop <code> --save`. Make `test/sf511.test.js` pass on the saved fixture;
   fix `sf511.parse` and note the real field names here. Confirm Muni's DirectionRef values (IB/OB?).
2. **Stop index** (`tools/build-stops.js` → `src/pkjs/stops.json`), with a test that the prototype's
   sample stops come out with the same route keys.
3. **Phone end to end, minimal watch.** `index.js`: GPS → candidates → 511 → pickSoonest → NEARBY.
   Hard-code favorites and settings for now. Watch shows the first card as plain text. Check with
   `pebble logs` on the real watch.
4. **Watch UI.** Cards, detail, menu (headroom, theme, refresh, add nearby route, walk range), prompt
   and no-stops screens, countdown, Go-now vibration, auto theme; rect and round layouts, colour and
   black & white. Screenshot each emulator platform and compare with the prototype.
5. **Settings page.** Port the prototype's phone UI (Favorites with schedules, Settings) to a
   standalone HTML page opened with `Pebble.openURL`, returning JSON via `pebblejs://close#…`. Host on
   GitHub Pages. Include the 511 key field. Replace the hard-coded values from milestone 3.
   Stop index updates (decision 14): host `stops.json` next to the page, rebuilt monthly (a scheduled
   GitHub Action running `tools/build-stops.js`); show "Stop data from <date>" with an Update button,
   highlighted when `stops.freshness` says stale; add the hosting domain to `pebble.usesPermissions`.
6. **Hardening.** No GPS, no network, no key, rate-limited, 511 errors (ERROR message). Battery: no
   work while closed, minute tick only. Stop hopping (hold the chosen stop for 2 minutes unless it
   becomes uncatchable). Then app icon, metadata, and maybe the Pebble appstore.

## Commands

```sh
node --test test/*.test.js               # pure logic tests (no SDK needed)
node tools/build-site.js                 # site/ → build/site (python3 -m http.server -d build/site)
node tools/make-icon.js                  # redraw the icon files
pebble build
pebble install --emulator gabbro         # or emery, flint
pebble install --phone <IP>              # watch via the phone on the same Wi-Fi (Developer Connection)
pebble install --cloudpebble             # watch from any network, after `pebble login`
pebble logs --cloudpebble                # the owner's usual way (phone shows "connected to CloudPebble")
pebble login --no-open-browser           # in WSL: open the printed URL in the Windows browser
pebble logs --phone <IP>                 # app and PebbleKit JS logs
pebble screenshot                        # from the emulator or the watch
```

## Conventions

- `src/pkjs/lib/*` stays pure (no XHR, no `Pebble.*`, no `localStorage`) and covered by tests in `test/`.
  I/O lives in `src/pkjs/index.js` and `sf511.fetchStop`.
- Write PebbleKit JS as ES5 (`var`, functions, `module.exports`) unless the SDK confirms its runtime
  takes newer syntax. Tools and tests can use modern Node.
- Never commit the 511 key or put it in a URL that gets logged.
- When a decision changes, update the Decisions list here and, if it's visible, the prototype.

## Open questions (ask the owner before deciding)

- Should a scheduled favorite also show a few minutes before its window opens?
- Schedule windows that cross midnight.
- Walking directions API (cost, key) vs. the estimate.
- Metro stations (N, J…): platform walk is longer than street distance.
- Ship one 511 key with a public build, or ask each user for theirs.
