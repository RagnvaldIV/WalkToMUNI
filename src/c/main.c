// main.c: WalkToMUNI watch app. Wires the phone messages (comm.c), the state (data.c) and the windows.
// The watch counts down by itself (decision 11): each minute it drops uncatchable departures, redraws,
// re-checks the auto theme (decision 8), and asks the phone for more only when a card runs out.
#include <pebble.h>
#include "ui.h"
#include "data.h"
#include "comm.h"
#include "windows.h"

static char s_last_go[24];

void windows_refresh_all(void) {
  cards_refresh();
  detail_refresh();
  menus_refresh();
}

// Vibrate once (short pulse) when the first card reaches "Go now"; only for favorites, not in the demo.
static void prv_check_go(time_t now) {
  if (S.mode != MODE_CARDS || !S.ncards || S.demo || S.cards[0].nearby || !S.cards[0].ndeps || data_leave(&S.cards[0], now) > 0) {
    s_last_go[0] = '\0';
    return;
  }
  char id[24];
  snprintf(id, sizeof(id), "%s%ld", S.cards[0].key, (long)S.cards[0].dep[0]);
  if (strcmp(id, s_last_go) != 0) {
    strcpy(s_last_go, id);
    vibes_short_pulse();
    APP_LOG(APP_LOG_LEVEL_INFO, "Go now: %s", S.cards[0].key);
  }
}

static void prv_on_change(Change what) {
  if (what == CHANGE_NEARBY) cards_on_nearby();
  // A failed refresh doesn't hide times that are still good: say so briefly and keep counting down.
  if (what == CHANGE_ERROR && data_usable()) { ui_toast(S.error); S.error[0] = '\0'; }
  windows_refresh_all();
  prv_check_go(time(NULL));
}

static void prv_tick(struct tm *tm, TimeUnits changed) {
  time_t now = time(NULL);
  if (S.mode == MODE_CARDS) {
    if (data_prune(now)) comm_get_nearby(false);
    cards_on_nearby();                                 // a nearby card may have been dropped
  }
  windows_refresh_all();
  prv_check_go(now);
}

int main(void) {
  ui_init();
  data_load();
  comm_init(prv_on_change);
  cards_window_push();
  windows_refresh_all();
  tick_timer_service_subscribe(MINUTE_UNIT, prv_tick);
  APP_LOG(APP_LOG_LEVEL_INFO, "WalkToMUNI started");
  app_event_loop();
  tick_timer_service_unsubscribe();
}
