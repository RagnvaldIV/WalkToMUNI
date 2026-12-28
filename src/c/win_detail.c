// win_detail.c: port of the prototype's DetailWin. Route + headsign, stop (two lines),
// "Walk 6 min · 480 m (+2)", then the next 3 (Duo) or 4 departures: time, live/scheduled dot, "in N min".
#include "windows.h"
#include "ui.h"
#include "data.h"

static Window *s_win;
static Layer *s_canvas;
static char s_key[12];

static void prv_dot(GContext *ctx, GPoint p, int r, bool live) {
  if (live) {
    graphics_context_set_fill_color(ctx, PBL_IF_COLOR_ELSE(ui_dark() ? GColorGreen : GColorIslamicGreen, ui_fg()));
    graphics_fill_circle(ctx, p, r);
  } else {
    graphics_context_set_stroke_color(ctx, ui_mute());
    graphics_context_set_stroke_width(ctx, 1);
    graphics_draw_circle(ctx, p, r);
  }
}

static void prv_draw(Layer *layer, GContext *ctx) {
  GRect b = layer_get_bounds(layer);
  int w = b.size.w, cx = w / 2;
  time_t now = time(NULL);
  graphics_context_set_fill_color(ctx, ui_bg());
  graphics_fill_rect(ctx, b, 0, GCornerNone);
  int i = data_find_card(s_key);
  if (i < 0) {
    ui_text(ctx, "No longer in range", F.msg, GRect(10, b.size.h / 2 - 16, w - 20, 40), GTextAlignmentCenter, ui_fg());
    return;
  }
  Card *c = &S.cards[i];

  // header: small pill + "to headsign"
  char head[48];
  snprintf(head, sizeof(head), "to %s", c->headsign);
  int y = PBL_IF_ROUND_ELSE(RND(30), 3), bh = ui_text_h(F.badge), hh = ui_text_h(F.sm_b);
  int pw = ui_pill_w(c->route, F.badge, 0), maxw = PBL_IF_ROUND_ELSE(RND(150), w - 16) - pw - 5;   // round: fit the chord
  int tw = ui_text_w(head, F.sm_b);
  if (tw > maxw) tw = maxw;
  int x = cx - (pw + 5 + tw) / 2;
  ui_pill(ctx, c->route, F.badge, x, y, 0, c->colour, c->text);
  ui_text(ctx, head, F.sm_b, GRect(x + pw + 5, y + (bh - hh) / 2 - 1, tw + 2, hh), GTextAlignmentLeft, ui_fg());
  y += bh + 1;

  // stop, two lines
  char stop[72];
  ui_stop_lines(c->stop, stop, sizeof(stop));
  int inset = PBL_IF_ROUND_ELSE(RND(36), 4);
  GRect sb = GRect(inset, y - 3, w - 2 * inset, 2 * ui_text_h(F.lg_b) + 2);
  GSize ss = graphics_text_layout_get_content_size(stop, F.lg_b, sb, GTextOverflowModeTrailingEllipsis,
                                                   GTextAlignmentCenter);
  ui_text(ctx, stop, F.lg_b, sb, GTextAlignmentCenter, ui_fg());
  y += (ss.h > sb.size.h ? sb.size.h : ss.h) - 3;

  // walk line
  char walk[40];
  if (S.demo) snprintf(walk, sizeof(walk), "Demo · sample times");
  else if (S.headroom) snprintf(walk, sizeof(walk), "Walk %d min · %d m · +%d", c->walk, c->metres, S.headroom);
  else snprintf(walk, sizeof(walk), "Walk %d min · %d m", c->walk, c->metres);
  ui_text(ctx, walk, F.xs, GRect(0, y, w, ui_text_h(F.xs)), GTextAlignmentCenter, ui_mute());
  y += ui_text_h(F.xs) + (g_small ? 0 : 3);

  // departures
  int n = g_small ? 3 : 4;
  if (!c->ndeps) {
    ui_text(ctx, "No catchable buses", F.sm_b, GRect(0, y + 10, w, 30), GTextAlignmentCenter, ui_fg());
    return;
  }
  int rl = PBL_IF_ROUND_ELSE(RND(50), 8), rr = w - PBL_IF_ROUND_ELSE(RND(50), 8), rh = ui_text_h(F.lg_b) - (g_small ? 2 : 3);
  for (int j = 0; j < c->ndeps && j < n; j++) {
    char t[8], in[16];
    ui_fmt_time(c->dep[j], t, sizeof(t));
    int m = (int)((c->dep[j] - now) / 60);
    snprintf(in, sizeof(in), "in %d min", m < 0 ? 0 : m);
    ui_text(ctx, t, F.lg_b, GRect(rl, y, rr - rl, rh + 4), GTextAlignmentLeft, ui_fg());
    int sh = ui_text_h(F.sm), iw = ui_text_w(in, F.sm), sy = y + rh - sh + 1;
    ui_text(ctx, in, F.sm, GRect(rr - iw - 1, sy, iw + 2, sh), GTextAlignmentLeft, ui_fg());
    int r = g_small ? 3 : 4;
    prv_dot(ctx, GPoint(rr - iw - r - 5, sy + sh / 2 + 2), r, c->live[j]);
    y += rh + (g_small ? 0 : 3);
  }
}

static void prv_load(Window *w) {
  Layer *root = window_get_root_layer(w);
  s_canvas = layer_create(layer_get_bounds(root));
  layer_set_update_proc(s_canvas, prv_draw);
  layer_add_child(root, s_canvas);
}
static void prv_unload(Window *w) {
  ui_toast_detach(w);
  layer_destroy(s_canvas);
  s_canvas = NULL;
  window_destroy(s_win);
  s_win = NULL;
}

void detail_window_push(const char *key) {
  strncpy(s_key, key, sizeof(s_key) - 1);
  s_key[sizeof(s_key) - 1] = '\0';
  if (s_win) return;
  s_win = window_create();
  window_set_background_color(s_win, ui_bg());
  window_set_window_handlers(s_win, (WindowHandlers) { .load = prv_load, .unload = prv_unload });
  window_stack_push(s_win, true);
}

void detail_refresh(void) {
  if (!s_canvas) return;
  window_set_background_color(s_win, ui_bg());
  layer_mark_dirty(s_canvas);
}
