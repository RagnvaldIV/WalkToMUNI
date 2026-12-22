#!/bin/bash
# Emulator screenshots for comparing with docs/prototype.html. Set DEMO: true in src/pkjs/dev.js and
# `pebble build` first, so no 511 requests are spent (and set it back to false afterwards).
#
# usage: tools/screenshots.sh <platform> [step ...]
#   step = name:action, name "-" for no screenshot. Actions: install, loc=<lat> <lon>, up, down, select,
#   back, long (long-press Select), wait. Example:
#   tools/screenshots.sh gabbro "-:loc=37.76137 -122.42830" card1:install detail:select -:back menu:long
# Output: docs/screenshots/<platform>-<name>.png (or $SHOTS_DIR).
P=$1; shift
cd "$(dirname "$0")/.."
D=${SHOTS_DIR:-docs/screenshots}; mkdir -p "$D"
shot() { pebble screenshot --emulator $P --no-open $D/$P-$1.png >/dev/null 2>&1; echo "  $P-$1.png"; }
for step in "$@"; do
  name=${step%%:*}; act=${step#*:}
  case $act in
    install) pebble install --emulator $P >/dev/null 2>&1; sleep 4 ;;
    loc=*) pebble emu-set-location --emulator $P ${act#loc=} >/dev/null 2>&1; continue ;;
    long) pebble emu-button --emulator $P push select >/dev/null 2>&1; sleep 0.9; pebble emu-button --emulator $P release select >/dev/null 2>&1; sleep 1 ;;
    up|down|select|back) pebble emu-button --emulator $P click $act >/dev/null 2>&1; sleep 1.2 ;;
    wait) sleep 2 ;;
  esac
  [ "$name" != "-" ] && shot $name
done
