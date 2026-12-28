<p align="center"><img src="site/icon.svg" width="96" alt=""></p>

# WalkToMUNI

A Pebble watch app for San Francisco Muni. You pick your favorite routes, each in one direction, like
"38R inbound". When you open the app, your watch shows, for each favorite with a stop within walking
distance:

- **the stop where you can catch the next bus soonest**, not just the nearest one;
- **how many minutes until you need to start walking** ("Leave in 4 min", then "Go now");
- the departure time, your walk time and the next few buses after it.

Times are live from 511 SF Bay where Muni tracks the vehicle, and scheduled otherwise (marked `*`).
Favorites can be **always on** or **on a schedule**, for example the inbound direction on weekday
mornings and the outbound direction on weekday evenings. Scroll past your favorites to see the other
routes near you; if none of your favorites has a bus you can catch nearby, those show straight away.

Works on the **Pebble Round 2**, **Pebble Time 2** and **Pebble 2 Duo**, and on the older **Pebble Time**,
**Pebble Time Steel**, **Pebble Time Round** and **Pebble 2** (SE and HR). Not on the original 2013 Pebble or
Pebble Steel: the app doesn't fit in their memory. It runs inside the Pebble phone app on Android and on
iPhone (so far tested on Android only).

**[Get it in the Pebble appstore](https://apps.repebble.com/baaeb0f3ee534c3198d6b72b)** · website: <https://ragnvaldiv.github.io/WalkToMUNI/>

<p align="center">
<img src="docs/screenshots/gabbro-card.png" width="200" alt="Round 2: a 38R card, leave in 4 min">
<img src="docs/screenshots/emery-card.png" width="176" alt="Time 2: a card">
<img src="docs/screenshots/flint-card.png" width="144" alt="2 Duo: a card">
</p>

---

## Setting it up

You need about 10 minutes, plus the wait for the 511 email.

### 1. Get your own 511 key (free)

WalkToMUNI doesn't come with a key: each person uses their own, so nobody runs out of anybody else's
requests.

1. Go to **<https://511.org/open-data/token>** and fill in the form (name, email, what it's for:
   "personal Pebble app" is fine).
2. 511 emails you a **token**, a long string of letters, digits and dashes. Keep that email; you'll
   paste the token in step 3.

A key allows 60 requests an hour. WalkToMUNI uses at most 3 each time it refreshes (about every 3
minutes while the app is open, and never when it's closed), or 6 about every 6 minutes once you scroll on
to nearby routes. It stops at 50 an hour.

### 2. Install the app on your watch

Make sure your watch is paired and connected in the **Pebble app** on your phone.

**The easy way:** on your phone, open [WalkToMUNI in the Pebble appstore](https://apps.repebble.com/baaeb0f3ee534c3198d6b72b) and install it from there.

**From a file:** on your phone, open <https://ragnvaldiv.github.io/WalkToMUNI/>, tap **download the .pbw file**,
then open the downloaded `WalkToMUNI.pbw` and choose the Pebble app. The Pebble app installs it on the watch.

- On Android, if the Pebble app isn't offered when you open the file, install Rebble's
  [Sideload Helper](https://help.rebble.io/sideloading) and open the file again.
- On iPhone (not tested yet): open the downloaded file from the Files app and look for the Pebble app
  under Share. If it isn't offered, use the developer install below.
- If your phone won't hand the file to the Pebble app at all, use the developer install below.

**The developer install** (always works; needs a computer with the Pebble SDK, see
[Building from source](#building-from-source)): in the Pebble app turn on **Developer Mode**, then
**Developer Connection**, and run `pebble install --phone <the IP it shows> WalkToMUNI.pbw`, or
`pebble login` once and then `pebble install --cloudpebble WalkToMUNI.pbw`.

### 3. Enter your key and favorites

In the Pebble app, find **WalkToMUNI** in your watch's apps and tap its **settings** (the gear). The
settings page opens:

1. **Settings tab → 511 SF Bay API key:** paste the token from the 511 email.
2. **Favorites tab → Add favorite:** search for a route (by number or name, "38R" or "Geary"), pick the
   direction, then choose **Always** or **On a schedule** (days plus a from–until time; the quick picks
   fill in weekday mornings 7–10 AM, weekday evenings 4–7 PM, or weekends). Add as many as you like. The
   same route can be added more than once with different schedules.
3. Look over the other settings (below), then tap **Save**. The watch updates straight away.

You can come back to this page whenever you like. Your key stays on your phone. The page shows only
whether a key is saved, never the key itself.

### 4. Open WalkToMUNI on the watch

The first time, your phone asks whether the Pebble app may use your location: allow it. The app needs
it to find the stops around you. You'll see "Finding buses…" and then a card for each favorite that
has a stop within walking range, or for the routes near you if none has.

---

## Using it

**Buttons:**

| Button | On a card | Elsewhere |
|---|---|---|
| Up / Down | previous / next card; after your favorites come nearby routes | move in lists |
| Up on the first card (the small **+**) | set headroom | |
| Select | details: the next 3–4 buses at that stop | choose; on a message screen, its action |
| Hold Select | menu | |
| Back | leave the app | go back |

**A card**, top to bottom: the time · route and where it's headed · **Leave in N min** (or **Go now**)
· the stop, with the cross street on its own line · when the bus leaves and how long the walk is · the
buses after it. A `*` after a time means scheduled only: no live tracking for that trip yet. The
colour of "Leave in" goes from green to orange (1–2 min) to red (Go now). The watch buzzes once when
your first favorite reaches Go now. Dots on the right show which card you're on. Cards marked **Nearby** are
routes that aren't among your active favorites: the 3 nearest stops with other routes are looked up.

**The menu** (hold Select):
- **Headroom:** extra minutes to get out the door (none, 2, 5 or 10), added to every walk. Handy
  while you're putting your shoes on. Quicker: press Up on the first card. It stays set until you change it.
- **Theme:** auto (dark from sunset to sunrise), light or dark.
- **Refresh:** ask for new times now.
- **Add nearby route:** the routes stopping near you; adding one makes it an always-on favorite.
  Edit its schedule or remove it in the settings page.
- **Walk range:** how far you're willing to walk, in minutes.

**Settings page options:**
- **Walk range** (2–20 min, default 10): stops further than this are ignored.
- **Headroom:** as in the watch menu.
- **Walking pace:** relaxed, normal or brisk. Walk times are estimated from the straight-line distance,
  plus 30% for streets that don't go straight there.
- **Watch page order:** "leave soonest" first, or "shortest walk" first.
- **Watch theme:** auto, light or dark.
- **Stop data:** the app carries Muni's stop and route list. It's highlighted when it's over a month
  old or Muni's timetable has changed, and **Update stop data** downloads the latest (rebuilt on the 1st
  of every month).

### Demo

Until you've added a 511 key or a favorite, the app shows sample times at Church St & 18th St, marked
**Demo** on every card. They aren't real departures. Setting up (step 3) ends the demo.

### Messages on the watch

| Message | What to do |
|---|---|
| No favorites nearby right now | None of your active favorites stops within your walk range, and no live times could be found for other routes. Select shows the routes that stop near you. Scheduled favorites only count during their time window. |
| No other buses within N min walk | You scrolled past your favorites and nothing else stops nearby. Select to widen the walk range. |
| Couldn't load nearby routes | The request limit or a network problem; Select to try again. |
| No Muni stops within N min walk | Select to widen the walk range. |
| Add your 511 key in settings | Step 3 above. |
| These are sample times | You're in the demo; see step 3 above to set the app up. |
| 511 key not accepted | Check the token was pasted whole (no spaces), or ask 511 for a new one. |
| 511 limit reached, try later | The key's 60 requests per hour are used up; it recovers within the hour. |
| Location is off for the Pebble app | Allow location for the Pebble app in your phone's settings. |
| No GPS fix | Step outside or near a window, then Select to try again. |
| Phone not connected | The watch has lost its phone; it asks again once it's back. |
| No answer from the phone | Check that the Pebble app is running on the phone, then Select to try again. |
| No network | Your phone is offline. |
| 511 error | 511 had a problem; Select to try again. |

### Privacy

Your location is used on your phone to pick nearby stops, and is not sent anywhere. 511 receives your
key and the stop codes being looked up. The settings page runs on GitHub Pages: what you enter is
passed between the page and the Pebble app in the page address, and is never sent to a server.
Favorites, settings and the key are kept in the Pebble app's storage on your phone.

### Limits

- San Francisco Muni only.
- At most 3 stops are looked up per refresh, so with many favorites nearby at the same time, one
  can be left out.
- Walk times are estimates, not walking directions. For Metro stations, add time for the stairs.
- Schedules can't cross midnight yet (use two entries).
- The app only works while it's open on the watch; it does nothing in the background.

---

## Building from source

For developers. The design, decisions and code layout are in [`CLAUDE.md`](CLAUDE.md). A working
browser prototype of the whole app (phone, watch, GPS and clock simulated) is in
[`docs/prototype.html`](docs/prototype.html).

### Tools (macOS or Linux; on Windows use WSL with Ubuntu)

1. Install the platform dependencies listed at <https://developer.repebble.com/sdk>. The emulator also
   needs SDL2: `sudo apt update && sudo apt install libsdl2-2.0-0` on Ubuntu.
2. Install `uv`, then the Pebble tool. It needs Python 3.10–3.13 (not 3.14):
   ```sh
   uv tool install pebble-tool --python 3.13
   pebble sdk install latest
   ```
3. Install Node 18 or newer (tests and tools).

### Build, test, run

```sh
node --test test/*.test.js           # phone-side logic, no SDK needed
pebble build                         # → build/<folder name>.pbw
pebble install --emulator gabbro     # Round 2; emery = Time 2, flint = 2 Duo, basalt = Time,
                                     # chalk = Time Round, diorite = Pebble 2
pebble emu-set-location 37.7614 -122.4283     # put the emulator's GPS somewhere in SF
pebble logs --emulator gabbro
```

To install on your watch: in the Pebble app turn on Developer Mode and Developer Connection, then
`pebble install --phone <IP>`. Or, from any network, `pebble login` once and then
`pebble install --cloudpebble` and `pebble logs --cloudpebble`. In WSL, use
`pebble login --no-open-browser` and open the printed link in your Windows browser.

The emulator's settings page needs a browser: `pebble emu-app-config --emulator gabbro`.

### Other tools

```sh
export API_511_KEY=your_token
node tools/check-511.js find "Church St & 18th"   # stop codes (1 request)
node tools/check-511.js stop 13322                # live departures at a stop (1 request)
node tools/build-stops.js                         # rebuild src/pkjs/stops.json from SFMTA's GTFS
node tools/build-site.js                          # site/ → build/site (then serve it to preview)
node tools/make-icon.js                           # redraw the icon files
tools/screenshots.sh                              # emulator screenshots (uses demo data)
```

`src/pkjs/dev.js` holds development switches: `DEMO: true` uses made-up departures (no 511 requests),
for screenshots. Keep it `false` in anything you share.

### Publishing

GitHub Pages serves `site/` (landing page, the settings page, the `.pbw`) plus a stop index rebuilt
from SFMTA's GTFS. `.github/workflows/site.yml` deploys it on the 1st of each month and whenever the
site changes. To publish a new app version, run `pebble build`, copy `build/pebble-muni.pbw` to
`site/WalkToMUNI.pbw`, and push. Then upload the same file as a new release in the
Pebble developer dashboard (the version in `package.json` must be a new one).

Never build a shared `.pbw` with a key or personal favorites in it: the app takes the key from the
settings page only, and `dev.js` must have `SEED_FAVS: []` and `DEMO: false`.

---

An independent project, not made or endorsed by SFMTA or 511.org. Live times:
[511 SF Bay Open Data](https://511.org/open-data). Stops and routes:
[SFMTA GTFS](https://www.sfmta.com/reports/gtfs-transit-data).
