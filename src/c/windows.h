// windows.h: the watch's windows (CLAUDE.md "Watch UI").
#pragma once
#include <pebble.h>

// Cards window (root): one active favorite per page, then nearby routes (decision 15), or the prompt / no-stops / loading / error screens.
void cards_window_push(void);
void cards_on_nearby(void);        // keep the same card in view after the cards changed
void cards_refresh(void);

// Detail: route, stop, walk, the next 3–4 departures with live / scheduled dots.
void detail_window_push(const char *key);
void detail_refresh(void);

// Menus: main (long-press Select), headroom, theme, walk range, nearby routes.
typedef enum { MENU_MAIN, MENU_HEADROOM, MENU_THEME, MENU_RANGE, MENU_ROUTES } MenuKind;
// from_cards: opened straight from the cards window, so choosing goes back there.
void menu_window_push(MenuKind kind, bool from_cards);
void menus_refresh(void);

void windows_refresh_all(void);
