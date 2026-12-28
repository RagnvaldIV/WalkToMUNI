// win_menu.c: port of the prototype's MenuWin family. Main menu (long-press Select on the cards):
// Headroom · Theme · Refresh · Add nearby route · Walk range. The watch can add favorites (always-on)
// but never remove them or edit schedules (decision 7).
#include "windows.h"
#include "ui.h"
#include "data.h"
#include "comm.h"

typedef struct {
  MenuKind kind;
  bool from_cards;
  Window *win;
  Layer *title;
  MenuLayer *menu;
  Layer *msg;
} MenuWin;

#define MAX_OPEN 4
static MenuWin *s_open[MAX_OPEN];

static const int HEADROOM[] = { 0, 2, 5, 10 };
static const int RANGE[] = { 5, 10, 15, 20 };
static const char *THEME_NAME[] = { "Auto", "Light", "Dark" };

static const char *prv_title(MenuKind k) {
  switch (k) {
    case MENU_MAIN: return "Menu";
    case MENU_HEADROOM: return "Headroom";
    case MENU_THEME: return "Theme";
    case MENU_RANGE: return "Walk range";
    default: return "Nearby routes";
  }
}

static int prv_count(MenuKind k) {
  switch (k) {
    case MENU_MAIN: return 5;
    case MENU_HEADROOM: return 4;
    case MENU_THEME: return 3;
    case MENU_RANGE: return 4;
    default: return S.routes_loaded ? S.nroutes : -1;   // -1 = still loading
  }
}

// Fills title / subtitle (and the route for a badge) for row i.
static void prv_item(MenuKind k, int i, char *t, char *s, size_t n, Route **badge) {
  *badge = NULL;
  s[0] = '\0';
  switch (k) {
    case MENU_MAIN: {
      const char *titles[] = { "Headroom", "Theme", "Refresh", "Add nearby route", "Walk range" };
      snprintf(t, n, "%s", titles[i]);
      if (i == 0) { if (S.headroom) snprintf(s, n, "+%d min", S.headroom); else snprintf(s, n, "None"); }
      if (i == 1) snprintf(s, n, "%s%s", THEME_NAME[S.theme],
                           S.theme == THEME_AUTO ? (ui_dark() ? " · night" : " · day") : "");
      if (i == 3) snprintf(s, n, "within %d min", S.range);
      if (i == 4) snprintf(s, n, "%d min", S.range);
      break;
    }
    case MENU_HEADROOM:
      if (HEADROOM[i]) snprintf(t, n, "+%d min", HEADROOM[i]); else snprintf(t, n, "None");
      snprintf(s, n, "%s", HEADROOM[i] == S.headroom ? "current" : HEADROOM[i] ? "to get out the door" : "leave as you walk");
      break;
    case MENU_THEME:
      snprintf(t, n, "%s", THEME_NAME[i]);
      snprintf(s, n, "%s", i == S.theme ? "current" : i == THEME_AUTO ? "sunrise / sunset" : "");
      break;
    case MENU_RANGE:
      snprintf(t, n, "%d min", RANGE[i]);
      snprintf(s, n, "%s", RANGE[i] == S.range ? "current" : "");
      break;
    case MENU_ROUTES: {
      Route *r = &S.routes[i];
      *badge = r;
      snprintf(t, n, "to %s", r->headsign);
      snprintf(s, n, "%s%d min walk", r->fav ? "saved · " : r->sched ? "scheduled · " : "", r->walk);
      break;
    }
  }
}

static void prv_pop(int n) { while (n-- > 0) window_stack_pop(true); }

static void prv_select(MenuWin *m, int i) {
  char buf[32];
  switch (m->kind) {
    case MENU_MAIN:
      if (i == 0) menu_window_push(MENU_HEADROOM, false);
      if (i == 1) menu_window_push(MENU_THEME, false);
      if (i == 2) { prv_pop(1); comm_get_nearby(true); ui_toast("Refreshing"); }
      if (i == 3) menu_window_push(MENU_ROUTES, false);
      if (i == 4) menu_window_push(MENU_RANGE, false);
      return;
    case MENU_HEADROOM:
      S.headroom = HEADROOM[i];
      data_prune(time(NULL));                            // the phone's reply brings back any that fit again
      cards_on_nearby();
      data_save();
      comm_set_headroom(S.headroom);
      prv_pop(m->from_cards ? 1 : 2);
      if (S.headroom) { snprintf(buf, sizeof(buf), "Leaving %d min earlier", S.headroom); ui_toast(buf); }
      else ui_toast("No headroom");
      break;
    case MENU_THEME:
      S.theme = i;
      data_save();
      comm_set_theme(i);
      prv_pop(2);
      snprintf(buf, sizeof(buf), "Theme: %s", THEME_NAME[i]);
      ui_toast(buf);
      break;
    case MENU_RANGE:
      S.range = RANGE[i];
      S.mode = MODE_LOADING;
      data_save();
      comm_set_range(S.range);
      prv_pop(1);
      snprintf(buf, sizeof(buf), "Range %d min", S.range);
      ui_toast(buf);
      break;
    case MENU_ROUTES: {
      Route *r = &S.routes[i];
      if (r->fav) { ui_toast("Already a favorite"); return; }
      comm_add_fav(r->key);
      r->fav = true;
      snprintf(buf, sizeof(buf), "Added %s", r->route);
      if (m->from_cards) { S.mode = MODE_LOADING; prv_pop(1); }
      else menu_layer_reload_data(m->menu);
      ui_toast(buf);
      break;
    }
  }
  windows_refresh_all();
}

// ---- MenuLayer callbacks ----
static uint16_t prv_rows(MenuLayer *ml, uint16_t section, void *ctx) {
  int n = prv_count(((MenuWin *)ctx)->kind);
  return n < 0 ? 0 : n;
}

static int16_t prv_row_h(MenuLayer *ml, MenuIndex *idx, void *ctx) {
#ifdef PBL_ROUND
  return menu_layer_is_index_selected(ml, idx) ? RND(58) : (g_small ? 32 : 42);
#else
  return g_small ? 36 : 46;
#endif
}

static void prv_draw_row(GContext *ctx, const Layer *cell, MenuIndex *idx, void *data) {
  MenuWin *m = data;
  GRect b = layer_get_bounds(cell);
  bool hl = menu_cell_layer_is_highlighted(cell);
  char t[48], s[40];
  Route *badge;
  prv_item(m->kind, idx->row, t, s, sizeof(t), &badge);
  GColor fg = hl ? ui_hl_fg() : ui_fg(), sub = hl ? ui_hl_fg() : ui_mute();
#ifdef PBL_ROUND
  GFont tf = g_small ? (hl ? F.lg_b : F.sm_b) : fonts_get_system_font(hl ? FONT_KEY_GOTHIC_24_BOLD : FONT_KEY_GOTHIC_18_BOLD);
  GTextAlignment al = GTextAlignmentCenter;
  int inset = RND(36);
#else
  GFont tf = F.md_b;
  GTextAlignment al = GTextAlignmentLeft;
  int inset = g_small ? 5 : 8;
#endif
  int th = ui_text_h(tf), sh = s[0] ? ui_text_h(F.xs) - 2 : 0;
  int y = (b.size.h - th - sh) / 2 - 2;
  int x = inset, avail = b.size.w - 2 * inset;
  if (badge) {
    int pw = ui_pill_w(badge->route, F.badge, 0), bh = ui_text_h(F.badge);
    int tw = ui_text_w(t, tf);
    if (tw > avail - pw - 5) tw = avail - pw - 5;
    int bx = PBL_IF_ROUND_ELSE(b.size.w / 2 - (pw + 5 + tw) / 2, x);
    g_pill_on_highlight = hl;
    ui_pill(ctx, badge->route, F.badge, bx, y + (th - bh) / 2 + 2, 0, badge->colour, badge->text);
    g_pill_on_highlight = false;
    ui_text(ctx, t, tf, GRect(bx + pw + 5, y, tw + 2, th), GTextAlignmentLeft, fg);
  } else {
    ui_text(ctx, t, tf, GRect(x, y, avail, th), al, fg);
  }
  if (s[0]) ui_text(ctx, s, F.xs, GRect(x, y + th - 3, avail, sh + 4), al, sub);
}

static void prv_click(MenuLayer *ml, MenuIndex *idx, void *ctx) { prv_select((MenuWin *)ctx, idx->row); }

// ---- title and message layers ----
static MenuWin *prv_of_layer(Layer *l) {
  for (int i = 0; i < MAX_OPEN; i++) if (s_open[i] && (s_open[i]->title == l || s_open[i]->msg == l)) return s_open[i];
  return NULL;
}

static void prv_draw_title(Layer *l, GContext *ctx) {
  MenuWin *m = prv_of_layer(l);
  GRect b = layer_get_bounds(l);
  graphics_context_set_fill_color(ctx, ui_bg());
  graphics_fill_rect(ctx, b, 0, GCornerNone);
#ifdef PBL_ROUND
  ui_text(ctx, prv_title(m->kind), F.xs_b, GRect(0, RND(10), b.size.w, 20), GTextAlignmentCenter, ui_mute());
#else
  ui_text(ctx, prv_title(m->kind), F.xs_b, GRect(0, 1, b.size.w, b.size.h), GTextAlignmentCenter, ui_fg());
  graphics_context_set_stroke_color(ctx, ui_fg());
  graphics_draw_line(ctx, GPoint(0, b.size.h - 1), GPoint(b.size.w, b.size.h - 1));
#endif
}

static void prv_draw_msg(Layer *l, GContext *ctx) {
  MenuWin *m = prv_of_layer(l);
  GRect b = layer_get_bounds(l);
  graphics_context_set_fill_color(ctx, ui_bg());
  graphics_fill_rect(ctx, b, 0, GCornerNone);
  const char *t = prv_count(m->kind) < 0 ? "Loading…" : "No routes in range";
  ui_text(ctx, t, F.msg, GRect(10, b.size.h / 2 - ui_text_h(F.msg), b.size.w - 20, 2 * ui_text_h(F.msg)),
          GTextAlignmentCenter, ui_fg());
}

static void prv_apply(MenuWin *m) {
  window_set_background_color(m->win, ui_bg());
  menu_layer_set_normal_colors(m->menu, ui_bg(), ui_fg());
  menu_layer_set_highlight_colors(m->menu, ui_hl(), ui_hl_fg());
  bool empty = prv_count(m->kind) <= 0;
  layer_set_hidden(menu_layer_get_layer(m->menu), empty);
  layer_set_hidden(m->msg, !empty);
  menu_layer_reload_data(m->menu);
  layer_mark_dirty(m->title);
  layer_mark_dirty(m->msg);
}

static void prv_load(Window *w) {
  MenuWin *m = window_get_user_data(w);
  Layer *root = window_get_root_layer(w);
  GRect b = layer_get_bounds(root);
  int th = PBL_IF_ROUND_ELSE(RND(34), ui_text_h(F.xs_b) + 4);
  GRect mf = PBL_IF_ROUND_ELSE(b, GRect(0, th, b.size.w, b.size.h - th));
  m->menu = menu_layer_create(mf);
  menu_layer_set_callbacks(m->menu, m, (MenuLayerCallbacks) {
    .get_num_rows = prv_rows, .get_cell_height = prv_row_h, .draw_row = prv_draw_row, .select_click = prv_click });
  menu_layer_set_click_config_onto_window(m->menu, w);
  layer_add_child(root, menu_layer_get_layer(m->menu));
  m->msg = layer_create(mf);
  layer_set_update_proc(m->msg, prv_draw_msg);
  layer_add_child(root, m->msg);
  m->title = layer_create(GRect(0, 0, b.size.w, th));
  layer_set_update_proc(m->title, prv_draw_title);
  layer_add_child(root, m->title);
  if (m->kind == MENU_HEADROOM || m->kind == MENU_THEME || m->kind == MENU_RANGE) {   // start on the current value
    int cur = 0;
    for (int i = 0; i < 4; i++) {
      if (m->kind == MENU_HEADROOM && HEADROOM[i] == S.headroom) cur = i;
      if (m->kind == MENU_RANGE && RANGE[i] == S.range) cur = i;
    }
    if (m->kind == MENU_THEME) cur = S.theme;
    menu_layer_set_selected_index(m->menu, (MenuIndex) { 0, cur }, MenuRowAlignCenter, false);
  }
  prv_apply(m);
}

static void prv_unload(Window *w) {
  MenuWin *m = window_get_user_data(w);
  ui_toast_detach(w);
  for (int i = 0; i < MAX_OPEN; i++) if (s_open[i] == m) s_open[i] = NULL;
  menu_layer_destroy(m->menu);
  layer_destroy(m->title);
  layer_destroy(m->msg);
  window_destroy(w);
  free(m);
}

void menu_window_push(MenuKind kind, bool from_cards) {
  int slot = -1;
  for (int i = 0; i < MAX_OPEN; i++) if (!s_open[i]) { slot = i; break; }
  if (slot < 0) return;
  MenuWin *m = calloc(1, sizeof(MenuWin));
  if (!m) return;
  m->kind = kind;
  m->from_cards = from_cards;
  m->win = window_create();
  s_open[slot] = m;
  window_set_user_data(m->win, m);
  window_set_window_handlers(m->win, (WindowHandlers) { .load = prv_load, .unload = prv_unload });
  if (kind == MENU_ROUTES) comm_get_routes();          // fresh list each time (prototype: onPush)
  window_stack_push(m->win, true);
}

void menus_refresh(void) {
  for (int i = 0; i < MAX_OPEN; i++) if (s_open[i] && s_open[i]->menu) prv_apply(s_open[i]);
}
