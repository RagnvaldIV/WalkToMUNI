#include "comm.h"
#include "data.h"

enum { T_GET_NEARBY = 1, T_NEARBY = 2, T_GET_ROUTES = 3, T_ROUTES = 4, T_ADD_FAV = 5, T_SET_RANGE = 6,
       T_SET_HEADROOM = 7, T_SET_THEME = 8, T_ERROR = 9 };

typedef struct { int type; int value; bool has_value; char key[12]; } Msg;

#define QLEN 6
static Msg s_q[QLEN];
static int s_qn;
static bool s_busy;
static int s_tries;
static time_t s_asked_at;
static void (*s_on_change)(Change);

static AppTimer *s_reply_timer;
#define REPLY_MS 45000                                 // the phone may need 20 s for GPS and 15 s for 511

static void prv_pump(void);

static void prv_fail(const char *text) {
  snprintf(S.error, sizeof(S.error), "%s", text);
  if (S.want_more && S.more == MORE_NO) S.more = MORE_FAILED;
  if (s_on_change) s_on_change(CHANGE_ERROR);
}

static void prv_no_reply(void *ctx) {
  s_reply_timer = NULL;
  APP_LOG(APP_LOG_LEVEL_WARNING, "no reply from the phone");
  prv_fail(connection_service_peek_pebble_app_connection() ? "No answer from the phone" : "Phone not connected");
}

static void prv_reply_seen(void) {
  if (s_reply_timer) { app_timer_cancel(s_reply_timer); s_reply_timer = NULL; }
}

void comm_expect_reply(void) {
  prv_reply_seen();
  s_reply_timer = app_timer_register(connection_service_peek_pebble_app_connection() ? REPLY_MS : 3000,
                                     prv_no_reply, NULL);
}

// The phone came back: ask again if there is nothing useful on the screen.
static void prv_connection(bool connected) { if (connected && !data_usable()) comm_get_nearby(true); }

static void prv_retry(void *ctx) { prv_pump(); }

static void prv_pump(void) {
  if (s_busy || !s_qn) return;
  DictionaryIterator *it;
  if (app_message_outbox_begin(&it) != APP_MSG_OK) { app_timer_register(300, prv_retry, NULL); return; }
  Msg *m = &s_q[0];
  dict_write_int32(it, MESSAGE_KEY_TYPE, m->type);
  if (m->has_value) dict_write_int32(it, MESSAGE_KEY_VALUE, m->value);
  if (m->key[0]) dict_write_cstring(it, MESSAGE_KEY_KEY, m->key);
  if (app_message_outbox_send() == APP_MSG_OK) s_busy = true;
  else app_timer_register(300, prv_retry, NULL);
}

static void prv_shift(void) {
  if (!s_qn) return;
  memmove(&s_q[0], &s_q[1], sizeof(Msg) * (QLEN - 1));
  s_qn--;
  s_tries = 0;
}

static void prv_sent(DictionaryIterator *it, void *ctx) { s_busy = false; prv_shift(); prv_pump(); }

static void prv_failed(DictionaryIterator *it, AppMessageResult reason, void *ctx) {
  s_busy = false;
  APP_LOG(APP_LOG_LEVEL_WARNING, "send failed: %d", (int)reason);
  if (++s_tries >= 3) prv_shift();
  app_timer_register(500, prv_retry, NULL);
}

static void prv_queue(int type, bool has_value, int value, const char *key) {
  for (int i = 0; i < s_qn; i++)                       // a newer request of the same kind replaces the old
    if (s_q[i].type == type && !key && (i > 0 || !s_busy)) { s_q[i].value = value; return; }
  if (s_qn == QLEN) return;
  Msg *m = &s_q[s_qn++];
  m->type = type; m->has_value = has_value; m->value = value;
  m->key[0] = '\0';
  if (key) { strncpy(m->key, key, sizeof(m->key) - 1); m->key[sizeof(m->key) - 1] = '\0'; }
  prv_pump();
}

void comm_get_nearby(bool force) {
  time_t now = time(NULL);
  if (!force && now - s_asked_at < 60) return;
  s_asked_at = now;
  APP_LOG(APP_LOG_LEVEL_INFO, "GET_NEARBY%s", force ? " (forced)" : "");
  comm_expect_reply();
  prv_queue(T_GET_NEARBY, true, S.want_more ? 1 : 0, NULL);
}
void comm_get_routes(void) { S.routes_loaded = false; prv_queue(T_GET_ROUTES, false, 0, NULL); }
void comm_add_fav(const char *key) { prv_queue(T_ADD_FAV, false, 0, key); }
void comm_set_range(int min) { comm_expect_reply(); prv_queue(T_SET_RANGE, true, min, NULL); }
void comm_set_headroom(int min) { prv_queue(T_SET_HEADROOM, true, min, NULL); }
void comm_set_theme(int theme) { prv_queue(T_SET_THEME, true, theme, NULL); }

static int prv_int(DictionaryIterator *it, uint32_t key, int dflt) {
  Tuple *t = dict_find(it, key);
  return t ? (int)t->value->int32 : dflt;
}

static void prv_inbox(DictionaryIterator *it, void *ctx) {
  int type = prv_int(it, MESSAGE_KEY_TYPE, 0);
  Tuple *t;
  if (type == T_ERROR || type == T_NEARBY) prv_reply_seen();
  if (type == T_ERROR) {
    t = dict_find(it, MESSAGE_KEY_TEXT);
    APP_LOG(APP_LOG_LEVEL_WARNING, "ERROR %d: %s", prv_int(it, MESSAGE_KEY_VALUE, 0), t ? t->value->cstring : "");
    prv_fail(t ? t->value->cstring : "Phone error");
  } else if (type == T_NEARBY) {
    S.error[0] = '\0';
    S.mode = prv_int(it, MESSAGE_KEY_MODE, MODE_LOADING);
    S.range = prv_int(it, MESSAGE_KEY_RANGE, S.range);
    S.headroom = prv_int(it, MESSAGE_KEY_HEADROOM, S.headroom);
    S.nfav = prv_int(it, MESSAGE_KEY_NFAV, S.nfav);
    S.theme = prv_int(it, MESSAGE_KEY_THEME, S.theme);
    S.sunrise = prv_int(it, MESSAGE_KEY_SUNRISE, S.sunrise);
    S.sunset = prv_int(it, MESSAGE_KEY_SUNSET, S.sunset);
    S.more = prv_int(it, MESSAGE_KEY_MORE, MORE_NO);
    S.demo = prv_int(it, MESSAGE_KEY_DEMO, 0) != 0;
    S.ncards = 0;
    if ((t = dict_find(it, MESSAGE_KEY_CARDS))) data_parse_cards(t->value->cstring);
    if ((t = dict_find(it, MESSAGE_KEY_ROUTES))) data_parse_routes(t->value->cstring);
    data_prune(time(NULL));
    data_save();
    APP_LOG(APP_LOG_LEVEL_INFO, "NEARBY mode %d, %d cards, %d routes", S.mode, S.ncards, S.nroutes);
    if (s_on_change) s_on_change(CHANGE_NEARBY);
  } else if (type == T_ROUTES) {
    t = dict_find(it, MESSAGE_KEY_ROUTES);
    data_parse_routes(t ? t->value->cstring : "");
    APP_LOG(APP_LOG_LEVEL_INFO, "ROUTES %d", S.nroutes);
    if (s_on_change) s_on_change(CHANGE_ROUTES);
  }
}

static void prv_dropped(AppMessageResult reason, void *ctx) {
  APP_LOG(APP_LOG_LEVEL_WARNING, "inbox dropped: %d", (int)reason);
}

void comm_init(void (*on_change)(Change)) {
  s_on_change = on_change;
  app_message_register_inbox_received(prv_inbox);
  app_message_register_inbox_dropped(prv_dropped);
  app_message_register_outbox_sent(prv_sent);
  app_message_register_outbox_failed(prv_failed);
  app_message_open(app_message_inbox_size_maximum(), 128);
  connection_service_subscribe((ConnectionHandlers) { .pebble_app_connection_handler = prv_connection });
  comm_expect_reply();                                 // the phone sends the first NEARBY by itself
}
