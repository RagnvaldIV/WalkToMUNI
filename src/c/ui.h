// ui.h: shared drawing for all windows: fonts per model, theme colours, pills, icons, toast.
// Layout rules (CLAUDE.md "Watch UI"): branch on PBL_ROUND and PBL_COLOR; sizes follow the prototype's
// MODELS.f table (docs/prototype.html), mapped to system fonts.
#pragma once
#include <pebble.h>

typedef struct {
  GFont clock;    // status-bar clock
  GFont xs, xs_b; // "Leave in", "then …", menu subtitles
  GFont sm, sm_b; // "8:09 · 6 min walk", detail rows
  GFont md_b;     // headsign, menu titles
  GFont lg_b;     // stop name
  GFont big;      // leave minutes (digits only)
  GFont go;       // "Go now"
  GFont pill;     // route label in the card pill
  GFont badge;    // route label in small pills (menus, detail)
  GFont msg;      // message-screen headline
} Fonts;

extern Fonts F;
extern bool g_small;   // small screen: 144 wide (flint, basalt, diorite) or the 180 round (chalk)
// Round layouts are tuned on gabbro (260 px); RND scales those numbers to the screen (chalk is 180).
#define RND(n) ((n) * PBL_DISPLAY_WIDTH / 260)

void ui_init(void);
int ui_text_h(GFont font);                       // height of one line of text in this font

// Theme (decision 8): dark = THEME dark, or auto and the sun is down. Re-checked on every draw.
bool ui_dark(void);
GColor ui_bg(void);
GColor ui_fg(void);
GColor ui_mute(void);
GColor ui_dim(void);
GColor ui_accent(void);
GColor ui_hl(void);                              // menu highlight: cobalt on colour, black/white on B&W
GColor ui_hl_fg(void);
GColor ui_leave_colour(int leave_min);
extern bool g_pill_on_highlight;                 // B&W: draw pills inverted on a highlighted menu row
GColor ui_pill_bg(int rgb);
GColor ui_pill_fg(int rgb, int text_rgb);

void ui_fmt_time(time_t t, char *out, size_t n);           // "8:09" or "20:09"
void ui_stop_lines(const char *stop, char *out, size_t n); // "Church St\n& Duboce Ave"

void ui_text(GContext *ctx, const char *s, GFont f, GRect box, GTextAlignment a, GColor c);
int ui_text_w(const char *s, GFont f);
// A rounded route pill with its label, its top-left at (x, y). Returns its width.
int ui_pill_w(const char *label, GFont f, int min_w);
void ui_pill(GContext *ctx, const char *label, GFont f, int x, int y, int min_w, int rgb, int text_rgb);
void ui_clock_icon(GContext *ctx, GPoint centre, int r, GColor c);
void ui_bus_icon(GContext *ctx, GPoint top_left, int size);
void ui_select_hint(GContext *ctx, GRect bounds);      // "›" bubble next to the Select button
void ui_page_dots(GContext *ctx, GRect bounds, int n, int on);   // a "+" above the first page: Up = headroom
void ui_status_clock(GContext *ctx, GRect bounds, int y, const char *label);   // "8:03 · label"; label can be NULL

// Toast: a short message over the top window, gone after 1.6 s.
void ui_toast(const char *text);
void ui_toast_detach(Window *w);                 // call from every window's unload
