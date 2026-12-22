// data.h: what the phone last sent (docs/protocol.md), parsed into fixed arrays, plus the countdown.
#pragma once
#include <pebble.h>

#define MAX_CARDS 8
#define MAX_DEPS 4
#define MAX_ROUTES 30

enum { MODE_CARDS = 0, MODE_PROMPT = 1, MODE_NOSTOPS = 2, MODE_LOADING = 3 };
enum { THEME_AUTO = 0, THEME_LIGHT = 1, THEME_DARK = 2 };

typedef struct {
  char key[12], route[6], headsign[40], stop[64];
  int colour, text;           // 0xRRGGBB
  int walk, metres;
  bool sched;                 // active only through a schedule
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
bool data_prune(time_t now); // drop uncatchable departures; true if some card has none left
int data_leave(const Card *c, time_t now);  // minutes until you must leave for the first departure
int data_find_card(const char *key);
