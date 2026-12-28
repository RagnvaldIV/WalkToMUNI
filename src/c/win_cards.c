// win_cards.c: the root window: favorites, then nearby routes (label "Nearby"). Port of the prototype's CardsWin / cardScreen / msgScreen.
// Card, top to bottom: clock · pill + "to headsign" · "Leave in" (+N) · big minutes or "Go now" ·
// stop (bold, two lines, broken before " & ") · "8:09 · 6 min walk" · "then 8:22 · 8:33".
#include "windows.h"
#include "ui.h"
#include "data.h"
#include "comm.h"

static Window *s_win;
static Layer *s_canvas;
static int s_idx;
static char s_key[12];
static bool s_past_favs;   // the page in view is a nearby card or the page after the favorites

// Vertical fine-tuning: system fonts draw below the top of their box by a font-dependent amount.
#define BIG_PULL PBL_IF_ROUND_ELSE(RND(10), g_small ? 8 : 10)

static void prv_centered_pair(GContext *ctx, int cx, int y, const char *a, GFont fa, GColor ca,
                              const char *b, GFont fb, GColor cb, int max_w) {
  int wa = ui_text_w(a, fa), wb = b ? ui_text_w(b, fb) : 0;
  if (wa + wb > max_w) wb = max_w - wa > 0 ? max_w - wa : 0;
  int x = cx - (wa + wb) / 2;
  ui_text(ctx, a, fa, GRect(x, y, wa + 2, ui_text_h(fa)), GTextAlignmentLeft, ca);
  if (b && wb) ui_text(ctx, b, fb, GRect(x + wa, y + ui_text_h(fa) - ui_text_h(fb), wb + 2, ui_text_h(fb)),
                       GTextAlignmentLeft, cb);
}

static void prv_draw_card(GContext *ctx, GRect b, Card *c, time_t now) {
  int w = b.size.w, cx = w / 2;
  char head[48], t[8], stop[72];
  snprintf(head, sizeof(head), "to %s", c->headsign);
  ui_stop_lines(c->stop, stop, sizeof(stop));

  // Measure every row first, then share the spare height out as gaps (same code on all three models).
  int ph = ui_text_h(F.pill), hh = ui_text_h(F.md_b), bh = ui_text_h(F.big), sh = ui_text_h(F.sm);
  int inset = PBL_IF_ROUND_ELSE(RND(30), 4);
  GRect sb = GRect(inset, 0, w - 2 * inset, 2 * ui_text_h(F.lg_b) + 2);
  int stop_h = graphics_text_layout_get_content_size(stop, F.lg_b, sb, GTextOverflowModeTrailingEllipsis,
                                                     GTextAlignmentCenter).h;
  if (stop_h > sb.size.h) stop_h = sb.size.h;
  enum { R_CLOCK, R_PILL, R_LEAVE, R_BIG, R_STOP, R_DEP, R_THEN, R_N };
  int h[R_N] = {
    ui_text_h(F.clock) - 2,
    PBL_IF_ROUND_ELSE(ph + 2 + hh, ph),
    ui_text_h(F.xs) - 3,
    bh - BIG_PULL,
    stop_h - 3,
    sh - 2,
    c->ndeps > 1 ? ui_text_h(F.xs) : 0,
  };
  int top = PBL_IF_ROUND_ELSE(RND(4), 0), bottom = PBL_IF_ROUND_ELSE(RND(14), 2), total = 0;
  for (int i = 0; i < R_N; i++) total += h[i];
  int gap = (b.size.h - top - bottom - total) / (R_N - 1);
  if (gap < 0) gap = 0;
  if (gap > PBL_IF_ROUND_ELSE(RND(5), 7)) gap = PBL_IF_ROUND_ELSE(RND(5), 7);
  int y = top + (b.size.h - top - bottom - total - gap * (R_N - 1)) / 2;
  if (y < top) y = top;

  // clock
  ui_status_clock(ctx, b, y - 1, S.demo ? "Demo" : c->nearby ? "Nearby" : NULL);
  y += h[R_CLOCK] + gap;

  // pill + headsign
  int pmin = g_small ? 30 : 40;
  int pw = ui_pill_w(c->route, F.pill, pmin), icon = c->sched ? (g_small ? 11 : 13) : 0;
#ifdef PBL_ROUND
  ui_pill(ctx, c->route, F.pill, cx - pw / 2, y, pmin, c->colour, c->text);
  int hy = y + ph + 2, tw = ui_text_w(head, F.md_b), maxw = w - RND(68) - icon;
  if (tw > maxw) tw = maxw;
  int hx = cx - (tw + icon) / 2;
  if (icon) ui_clock_icon(ctx, GPoint(hx + 5, hy + hh / 2 + 2), 5, ui_fg());
  ui_text(ctx, head, F.md_b, GRect(hx + icon, hy, tw + 2, hh), GTextAlignmentLeft, ui_fg());
#else
  int maxw = w - 12 - pw - 4 - icon, tw = ui_text_w(head, F.md_b);
  if (tw > maxw) tw = maxw;
  int px = cx - (pw + 4 + icon + tw) / 2, ty = y + (ph - hh) / 2 - 1;
  ui_pill(ctx, c->route, F.pill, px, y, pmin, c->colour, c->text);
  if (icon) ui_clock_icon(ctx, GPoint(px + pw + 4 + icon / 2 - 1, ty + hh / 2 + 2), icon / 2 - 1, ui_fg());
  ui_text(ctx, head, F.md_b, GRect(px + pw + 4 + icon, ty, tw + 2, hh), GTextAlignmentLeft, ui_fg());
#endif
  y += h[R_PILL] + gap;

  if (!c->ndeps) {
    ui_text(ctx, "Updating…", F.md_b, GRect(0, y + 20, w, hh), GTextAlignmentCenter, ui_fg());
    return;
  }
  int leave = data_leave(c, now);

  // "Leave in" + headroom tag
  char tag[20] = "";
  if (S.headroom) snprintf(tag, sizeof(tag), PBL_IF_ROUND_ELSE(" +%d headroom", " +%d"), S.headroom);
  prv_centered_pair(ctx, cx, y - 2, leave <= 0 ? "" : "Leave in", F.xs, ui_fg(), S.headroom ? tag : NULL, F.xs_b,
                    ui_accent(), w - 20);
  y += h[R_LEAVE] + gap;

  // big number or "Go now"
  GColor lc = ui_leave_colour(leave);
  if (leave <= 0) {
    int gh = ui_text_h(F.go);
    ui_text(ctx, "Go now", F.go, GRect(0, y + h[R_BIG] / 2 - gh / 2 - (g_small ? 3 : 6), w, gh + 4),
            GTextAlignmentCenter, lc);
  } else {
    char n[6];
    snprintf(n, sizeof(n), "%d", leave > 999 ? 999 : leave);
    int nw = ui_text_w(n, F.big), mw = ui_text_w(" min", F.md_b), x = cx - (nw + mw) / 2;
    ui_text(ctx, n, F.big, GRect(x, y - BIG_PULL, nw + 2, bh), GTextAlignmentLeft, lc);
    ui_text(ctx, " min", F.md_b, GRect(x + nw, y + h[R_BIG] - hh + (g_small ? 1 : 0), mw + 2, hh),
            GTextAlignmentLeft, lc);
  }
  y += h[R_BIG] + gap;

  // stop name, two lines
  sb.origin.y = y - 4;
  ui_text(ctx, stop, F.lg_b, sb, GTextAlignmentCenter, ui_fg());
  y += h[R_STOP] + gap;

  // "8:09* · 6 min walk"
  char first[12], rest[24];
  ui_fmt_time(c->dep[0], t, sizeof(t));
  snprintf(first, sizeof(first), "%s%s", t, c->live[0] ? "" : "*");
  snprintf(rest, sizeof(rest), " · %d min walk", c->walk);
  int fw = ui_text_w(first, F.sm_b), rw = ui_text_w(rest, F.sm), fx = cx - (fw + rw) / 2;
  ui_text(ctx, first, F.sm_b, GRect(fx, y - 2, fw + 2, sh), GTextAlignmentLeft, ui_fg());
  ui_text(ctx, rest, F.sm, GRect(fx + fw, y - 2, rw + 2, sh), GTextAlignmentLeft, ui_fg());
  y += h[R_DEP] + gap;

  // "then 8:22 · 8:33"
  if (c->ndeps > 1) {
    char then[40] = "then ", t2[8];
    for (int i = 1; i < c->ndeps && i < 3; i++) {
      ui_fmt_time(c->dep[i], t2, sizeof(t2));
      if (i > 1) strcat(then, " · ");
      strcat(then, t2);
      if (!c->live[i]) strcat(then, "*");
    }
    int ti = PBL_IF_ROUND_ELSE(RND(56), 4);
    ui_text(ctx, then, F.xs, GRect(ti, y - 3, w - 2 * ti, ui_text_h(F.xs)), GTextAlignmentCenter, ui_mute());
  }
}

static void prv_draw_msg(GContext *ctx, GRect b, const char *head, const char *sub, bool hint) {
  int w = b.size.w;
#ifdef PBL_ROUND
  ui_status_clock(ctx, b, RND(8), NULL);
  ui_bus_icon(ctx, GPoint(w / 2 - RND(19), RND(38)), RND(38));
  GRect hb = GRect(RND(40), RND(92), w - RND(88), 3 * ui_text_h(F.msg));   // clear of the Select hint at the right
  GSize hs = graphics_text_layout_get_content_size(head, F.msg, hb, GTextOverflowModeWordWrap, GTextAlignmentCenter);
  ui_text(ctx, head, F.msg, hb, GTextAlignmentCenter, ui_fg());
  int sy = hb.origin.y + hs.h + 4;
  if (sy < RND(160)) sy = RND(160);
  ui_text(ctx, sub, F.sm, GRect(RND(40), sy, w - RND(90), 2 * ui_text_h(F.sm)), GTextAlignmentCenter, ui_mute());
#else
  ui_status_clock(ctx, b, 0, NULL);
  int size = g_small ? 26 : 34, y = ui_text_h(F.clock) + 6;
  ui_bus_icon(ctx, GPoint(w / 2 - size / 2 - 9, y), size);
  y += size * 115 / 100 + 4;
  GRect hb = GRect(6, y, w - 12 - 22, 3 * ui_text_h(F.msg));
  GSize hs = graphics_text_layout_get_content_size(head, F.msg, hb, GTextOverflowModeWordWrap, GTextAlignmentCenter);
  ui_text(ctx, head, F.msg, hb, GTextAlignmentCenter, ui_fg());
  y += hs.h + 4;
  ui_text(ctx, sub, F.sm, GRect(6, y, w - 12 - 22, 2 * ui_text_h(F.sm)), GTextAlignmentCenter, ui_mute());
#endif
  if (hint) ui_select_hint(ctx, b);
}

// The page after the last favorite, until the nearby routes are in (then their cards take its place).
// In the demo it is always there, after all cards, and says how to get real times.
static bool prv_has_tail(void) { return S.mode == MODE_CARDS && S.ncards && (S.demo || !S.cards[S.ncards - 1].nearby); }
static int prv_pages(void) { return S.ncards + (prv_has_tail() ? 1 : 0); }
static bool prv_on_tail(void) { return S.mode == MODE_CARDS && S.ncards && s_idx >= S.ncards; }

static void prv_draw(Layer *layer, GContext *ctx) {
  GRect b = layer_get_bounds(layer);
  time_t now = time(NULL);
  graphics_context_set_fill_color(ctx, ui_bg());
  graphics_fill_rect(ctx, b, 0, GCornerNone);
  char buf[48];
  if (S.error[0]) {
    prv_draw_msg(ctx, b, S.error, "Select to try again", true);
  } else if (S.mode == MODE_LOADING) {
    ui_status_clock(ctx, b, PBL_IF_ROUND_ELSE(RND(8), 0), NULL);
    ui_text(ctx, "Finding buses…", F.msg, GRect(10, b.size.h / 2 - ui_text_h(F.msg) / 2 - 4, b.size.w - 20,
            ui_text_h(F.msg)), GTextAlignmentCenter, ui_fg());
  } else if (S.mode == MODE_NOSTOPS) {
    snprintf(buf, sizeof(buf), "No Muni stops within %d min walk", S.range);
    prv_draw_msg(ctx, b, buf, "Select to widen range", true);
  } else if (S.mode == MODE_PROMPT || !S.ncards) {
    prv_draw_msg(ctx, b, "No favorites nearby right now", "Select to pick a nearby route", true);
  } else if (prv_on_tail()) {
    if (S.demo) {
      prv_draw_msg(ctx, b, "These are sample times", "For real ones, add a 511 key in settings", false);
      ui_page_dots(ctx, b, prv_pages(), s_idx);
    } else if (S.more == MORE_YES) {
      snprintf(buf, sizeof(buf), "No other buses within %d min walk", S.range);
      prv_draw_msg(ctx, b, buf, "Select to widen range", true);
    } else if (S.more == MORE_FAILED) {
      prv_draw_msg(ctx, b, "Couldn't load nearby routes", "Select to try again", true);
    } else {
      prv_draw_msg(ctx, b, "Nearby routes", "Finding buses…", false);
      ui_page_dots(ctx, b, prv_pages(), s_idx);
    }
  } else {
    prv_draw_card(ctx, b, &S.cards[s_idx], now);
    ui_page_dots(ctx, b, prv_pages(), s_idx);
  }
}

// ---- buttons ----
static void prv_remember(void) {
  if (S.mode == MODE_CARDS && s_idx < S.ncards) strncpy(s_key, S.cards[s_idx].key, sizeof(s_key) - 1);
  else s_key[0] = '\0';
  s_past_favs = S.mode == MODE_CARDS && S.ncards && (s_idx >= S.ncards || S.cards[s_idx].nearby);
}
static void prv_ask_more(void) {
  S.want_more = true;
  S.more = MORE_NO;
  comm_get_nearby(true);
}
// Up on the first card opens headroom; Down after the last favorite goes on to nearby routes.
static void prv_up(ClickRecognizerRef r, void *ctx) {
  if (S.mode != MODE_CARDS || !S.ncards || S.error[0]) return;
  if (s_idx == 0) { menu_window_push(MENU_HEADROOM, true); return; }
  s_idx--;
  prv_remember();
  layer_mark_dirty(s_canvas);
}
static void prv_down(ClickRecognizerRef r, void *ctx) {
  if (S.mode != MODE_CARDS || S.error[0] || s_idx >= prv_pages() - 1) return;
  s_idx++;
  prv_remember();
  if (prv_on_tail() && !S.demo && !S.want_more) prv_ask_more();
  layer_mark_dirty(s_canvas);
}
static void prv_select(ClickRecognizerRef r, void *ctx) {
  if (S.error[0]) { comm_get_nearby(true); ui_toast("Refreshing"); return; }
  if (prv_on_tail()) {
    if (S.demo) return;
    if (S.more == MORE_YES) menu_window_push(MENU_RANGE, true);
    else if (S.more == MORE_FAILED) { prv_ask_more(); layer_mark_dirty(s_canvas); }
  }
  else if (S.mode == MODE_CARDS && S.ncards) detail_window_push(S.cards[s_idx].key);
  else if (S.mode == MODE_PROMPT) menu_window_push(MENU_ROUTES, true);
  else if (S.mode == MODE_NOSTOPS) menu_window_push(MENU_RANGE, true);
}
static void prv_long_select(ClickRecognizerRef r, void *ctx) { menu_window_push(MENU_MAIN, false); }
static void prv_clicks(void *ctx) {
  window_single_click_subscribe(BUTTON_ID_UP, prv_up);
  window_single_click_subscribe(BUTTON_ID_DOWN, prv_down);
  window_single_click_subscribe(BUTTON_ID_SELECT, prv_select);
  window_long_click_subscribe(BUTTON_ID_SELECT, 500, prv_long_select, NULL);
}

// ---- window ----
static void prv_load(Window *w) {
  Layer *root = window_get_root_layer(w);
  s_canvas = layer_create(layer_get_bounds(root));
  layer_set_update_proc(s_canvas, prv_draw);
  layer_add_child(root, s_canvas);
}
static void prv_unload(Window *w) { ui_toast_detach(w); layer_destroy(s_canvas); s_canvas = NULL; }

void cards_window_push(void) {
  s_win = window_create();
  window_set_click_config_provider(s_win, prv_clicks);
  window_set_window_handlers(s_win, (WindowHandlers) { .load = prv_load, .unload = prv_unload });
  window_stack_push(s_win, true);
}

void cards_on_nearby(void) {
  // On the page after the favorites (or on a nearby card that has gone) stay at that position: the first
  // nearby card takes the waiting page's place. A favorite that has gone sends you back to the first card.
  int i = s_key[0] ? data_find_card(s_key) : -1, last = prv_pages() - 1;
  if (i >= 0) s_idx = i;
  else if (!s_past_favs) s_idx = 0;
  if (s_idx > last) s_idx = last < 0 ? 0 : last;
  prv_remember();
}

void cards_refresh(void) {
  if (!s_canvas) return;
  window_set_background_color(s_win, ui_bg());
  layer_mark_dirty(s_canvas);
}
