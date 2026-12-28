# Appstore listing

Live: https://apps.repebble.com/baaeb0f3ee534c3198d6b72b

Fields as asked for by the Pebble developer dashboard
(https://developer.repebble.com/guides/appstore-publishing/preparing-a-submission/).

- **Name:** WalkToMUNI
- **Category:** Daily
- **Website:** https://ragnvaldiv.github.io/WalkToMUNI/
- **Source code:** https://github.com/RagnvaldIV/WalkToMUNI
- **File:** `site/WalkToMUNI.pbw` (1.1.0)
- **Small icon:** `docs/store/icon-80.png` · **Large icon:** `site/icon-144.png`
- **Screenshots:** `docs/store/<platform>_1…5`, in number order (made-up departure times)
- **Banners:** `docs/store/<platform>_banner.png` (720×320, drawn by `tools/make-banner.py`)

| Name in the store | Platform |
|---|---|
| Pebble Time / Time Steel | `basalt` |
| Pebble Time Round | `chalk` |
| Pebble 2 (SE / HR) | `diorite` |
| Pebble 2 Duo | `flint` |
| Pebble Time 2 | `emery` |
| Pebble Round 2 | `gabbro` |

## Description (plain text; copy only what is between the ``` lines)

```
Know when to leave for your Muni bus or train.

WalkToMUNI finds the San Francisco Muni stops within walking distance and tells you how many minutes you have before you need to start walking. When it's time, your watch buzzes and says "Go now".

- Pick your favorite routes and directions. For each one, you see the stop where you can catch the next bus soonest, not just the nearest stop.
- Scroll past your favorites for other routes near you.
- Show a favorite all the time, or only at certain times, such as inbound on weekday mornings.
- Need a few minutes to get out the door? Press Up on the first card to add headroom.
- See the next few departures, and which ones are tracked live.
- Light, dark or automatic theme.

TRY IT
Until you set it up, the app shows sample times marked "Demo", so you can look around first. They aren't real departures.

BEFORE YOU START
You need your own free 511 SF Bay key for departure times. Request one at 511.org/open-data/token; it arrives by email. Then open WalkToMUNI's settings in the Pebble app on your phone, paste the key and add your favorites.

GOOD TO KNOW
- San Francisco Muni only.
- Tested with an Android phone. Not tested with iPhone yet, so it may not work there.
- Walking times are estimates based on distance.
- Times marked * come from the schedule, not live tracking.
- The app only updates, and only buzzes, while it's open on your watch.

PRIVACY
Your location is used on your phone to find nearby stops. The app sends 511 your key and the stops it looks up, never your coordinates.

Setup guide and help: github.com/RagnvaldIV/WalkToMUNI

An independent project, not made or endorsed by SFMTA or 511.org.
```

## Release notes for 1.1.0 (copy only what is between the ``` lines)

```
New: a demo with sample times, so you can look around before you add your 511 key.
```

## Release notes for 1.0.0

```
First appstore release.
- Scroll past your favorites to see other routes nearby.
- Press Up on the first card to set headroom.
- Clearer messages when GPS, the network or the phone doesn't respond.
```
