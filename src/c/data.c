#include "data.h"

#define RS '\x1e'
#define US '\x1f'
enum { P_THEME = 1, P_SUNRISE, P_SUNSET, P_HEADROOM, P_RANGE };

State S = { .mode = MODE_LOADING, .range = 10 };
static char s_scratch[4096];

void data_load(void) {
  if (persist_exists(P_THEME)) S.theme = persist_read_int(P_THEME);
  if (persist_exists(P_SUNRISE)) S.sunrise = persist_read_int(P_SUNRISE);
  if (persist_exists(P_SUNSET)) S.sunset = persist_read_int(P_SUNSET);
  if (persist_exists(P_HEADROOM)) S.headroom = persist_read_int(P_HEADROOM);
  if (persist_exists(P_RANGE)) S.range = persist_read_int(P_RANGE);
}

void data_save(void) {
  persist_write_int(P_THEME, S.theme);
  persist_write_int(P_SUNRISE, (int)S.sunrise);
  persist_write_int(P_SUNSET, (int)S.sunset);
  persist_write_int(P_HEADROOM, S.headroom);
  persist_write_int(P_RANGE, S.range);
}

// Split *s at sep in place and return the part before it; keeps empty fields (unlike strtok).
static char *prv_next(char **s, char sep) {
  if (!*s) return NULL;
  char *start = *s, *p = strchr(start, sep);
  if (p) { *p = '\0'; *s = p + 1; } else *s = NULL;
  return start;
}

static void prv_copy(char *dst, const char *src, size_t n) {
  strncpy(dst, src ? src : "", n - 1);
  dst[n - 1] = '\0';
}

static int prv_fields(char *rec, char **f, int n) {
  int i = 0;
  for (; i < n; i++) { f[i] = prv_next(&rec, US); if (!f[i]) break; }
  for (int j = i; j < n; j++) f[j] = NULL;
  return i;
}

void data_parse_cards(const char *packed) {
  prv_copy(s_scratch, packed, sizeof(s_scratch));
  S.ncards = 0;
  char *rest = s_scratch, *rec;
  while (S.ncards < MAX_CARDS && (rec = prv_next(&rest, RS))) {
    char *f[11];
    if (prv_fields(rec, f, 11) < 9) continue;     // malformed record
    Card *c = &S.cards[S.ncards];
    prv_copy(c->key, f[0], sizeof(c->key));
    prv_copy(c->route, f[1], sizeof(c->route));
    c->colour = atoi(f[2]);
    prv_copy(c->headsign, f[3], sizeof(c->headsign));
    prv_copy(c->stop, f[4], sizeof(c->stop));
    c->walk = atoi(f[5]);
    c->metres = atoi(f[6]);
    c->sched = f[7][0] == '1';
    c->text = f[9] ? atoi(f[9]) : 0xFFFFFF;
    c->nearby = f[10] && f[10][0] == '1';
    c->ndeps = 0;
    char *deps = f[8], *d;
    while (c->ndeps < MAX_DEPS && (d = prv_next(&deps, ',')) && *d) {
      c->live[c->ndeps] = d[strlen(d) - 1] == '+';
      c->dep[c->ndeps] = (time_t)atoi(d);
      c->ndeps++;
    }
    S.ncards++;
  }
}

void data_parse_routes(const char *packed) {
  prv_copy(s_scratch, packed, sizeof(s_scratch));
  S.nroutes = 0;
  char *rest = s_scratch, *rec;
  while (S.nroutes < MAX_ROUTES && (rec = prv_next(&rest, RS))) {
    char *f[9];
    if (prv_fields(rec, f, 9) < 8) continue;
    Route *r = &S.routes[S.nroutes];
    prv_copy(r->key, f[0], sizeof(r->key));
    prv_copy(r->route, f[1], sizeof(r->route));
    r->colour = atoi(f[2]);
    prv_copy(r->headsign, f[3], sizeof(r->headsign));
    prv_copy(r->stop, f[4], sizeof(r->stop));
    r->walk = atoi(f[5]);
    r->fav = f[6][0] == '1';
    r->sched = f[7][0] == '1';
    r->text = f[8] ? atoi(f[8]) : 0xFFFFFF;
    S.nroutes++;
  }
  S.routes_loaded = true;
}

// Catchable: departure >= now + (walk + headroom) minutes (decision 3).
// A favorite without departures stays ("Updating…"); a nearby route is just dropped.
bool data_prune(time_t now) {
  bool empty = false;
  int kept = 0;
  for (int i = 0; i < S.ncards; i++) {
    Card *c = &S.cards[i];
    int k = 0;
    for (int j = 0; j < c->ndeps; j++) {
      if (c->dep[j] - now >= (c->walk + S.headroom) * 60) { c->dep[k] = c->dep[j]; c->live[k] = c->live[j]; k++; }
    }
    c->ndeps = k;
    if (!k && c->nearby) continue;
    if (!k) empty = true;
    if (kept != i) S.cards[kept] = *c;
    kept++;
  }
  S.ncards = kept;
  return empty || !kept;
}

bool data_usable(void) {
  if (S.mode != MODE_CARDS) return false;
  for (int i = 0; i < S.ncards; i++) if (S.cards[i].ndeps) return true;
  return false;
}

int data_leave(const Card *c, time_t now) {
  if (!c->ndeps) return 0;
  return (int)((c->dep[0] - now) / 60) - c->walk - S.headroom;
}

int data_find_card(const char *key) {
  for (int i = 0; i < S.ncards; i++) if (strcmp(S.cards[i].key, key) == 0) return i;
  return -1;
}
