// data.h: what the phone last sent (docs/protocol.md), parsed into fixed arrays, plus the countdown.
#pragma once
#include <pebble.h>

#define MAX_CARDS 16         // up to 8 favorites, then up to 8 nearby routes
#define MAX_DEPS 4
#define MAX_ROUTES 30

enum { MODE_CARDS = 0, MODE_PROMPT = 1, MODE_NOSTOPS = 2, MODE_LOADING = 3 };
enum { MORE_NO = 0, MORE_YES = 1, MORE_FAILED = 2 };   // did the phone look up nearby routes?
enum { THEME_AUTO = 0, THEME_LIGHT = 1, THEME_DARK = 2 };

typedef struct {
  char key[12], route[6], headsign[40], stop[64];
  int colour, text;           // 0xRRGGBB
  int walk, metres;
  bool sched;                 // active only through a schedule
  bool nearby;                // a nearby route that isn't a favorite (after the favorites)
  int ndeps;
  time_t dep[MAX_DEPS];
  bool live[MAX_DEPS];
} Card;

typedef struct {
  char key[12], route[6], headsign[40], stop[64];
  int colour, text, walk;
  bool fav, sched;
} Route;

typedef struct {
  int mode, range, headroom, nfav, theme;
  time_t sunrise, sunset;
  Card cards[MAX_CARDS];
  int ncards;
  int more;                   // MORE_*: whether cards include the nearby routes
  bool demo;                  // sample times: no 511 key and no favorites yet (decision 17)
  bool want_more;             // the user scrolled past the favorites; ask for nearby routes too
  Route routes[MAX_ROUTES];
  int nroutes;
  bool routes_loaded;
  char error[64];             // non-empty while an ERROR from the phone is showing
} State;

extern State S;

void data_load(void);        // theme, sun times, headroom, range from the last session
void data_save(void);
void data_parse_cards(const char *packed);
void data_parse_routes(const char *packed);
bool data_prune(time_t now); // drop uncatchable departures and empty nearby cards; true if new data is needed
bool data_usable(void);      // some card still has a catchable departure
int data_leave(const Card *c, time_t now);  // minutes until you must leave for the first departure
int data_find_card(const char *key);
