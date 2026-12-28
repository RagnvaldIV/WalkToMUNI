// comm.h: AppMessage to and from the phone (docs/protocol.md). Outgoing messages are queued and sent one
// at a time; incoming NEARBY / ROUTES / ERROR update S (data.h) and then call the change callback.
#pragma once
#include <pebble.h>

typedef enum { CHANGE_NEARBY, CHANGE_ROUTES, CHANGE_ERROR } Change;

void comm_init(void (*on_change)(Change what));
void comm_get_nearby(bool force);      // not forced: at most once a minute; includes nearby routes if S.want_more
void comm_expect_reply(void);          // shows an error if the phone says nothing for a while
void comm_get_routes(void);
void comm_add_fav(const char *key);
void comm_set_range(int min);
void comm_set_headroom(int min);
void comm_set_theme(int theme);
