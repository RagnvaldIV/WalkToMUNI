#include "ui.h"
#include "data.h"

Fonts F;
bool g_small;

void ui_init(void) {
  g_small = PBL_DISPLAY_WIDTH < 200;
  // Prototype MODELS.f (CSS px) → system fonts. Gothic N renders about like CSS 0.8 N.
  if (g_small) {                                         // 144×168 and the 180 round: xs 11, sm 13, md 14, lg 16, big 36
    F.clock = fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
    F.xs = fonts_get_system_font(FONT_KEY_GOTHIC_14);
    F.xs_b = fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
    F.sm = fonts_get_system_font(FONT_KEY_GOTHIC_14);
    F.sm_b = fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
    F.md_b = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
    F.lg_b = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
    F.big = fonts_get_system_font(FONT_KEY_LECO_36_BOLD_NUMBERS);
    F.go = fonts_get_system_font(FONT_KEY_GOTHIC_28_BOLD);
    F.pill = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
    F.badge = fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
    F.msg = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
  } else {                                               // emery 200×228 and gabbro 260×260: big 50
    F.clock = fonts_get_system_font(PBL_IF_ROUND_ELSE(FONT_KEY_GOTHIC_18_BOLD, FONT_KEY_GOTHIC_14_BOLD));
    F.xs = fonts_get_system_font(FONT_KEY_GOTHIC_14);
    F.xs_b = fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
    F.sm = fonts_get_system_font(FONT_KEY_GOTHIC_18);
    F.sm_b = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
    F.md_b = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
    F.lg_b = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
    F.big = fonts_get_system_font(FONT_KEY_ROBOTO_BOLD_SUBSET_49);
    F.go = fonts_get_system_font(FONT_KEY_BITHAM_42_BOLD);
    F.pill = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
    F.badge = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
    F.msg = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
  }
}

int ui_text_h(GFont font) {
  return graphics_text_layout_get_content_size("Ag", font, GRect(0, 0, 500, 500), GTextOverflowModeWordWrap,
                                               GTextAlignmentLeft).h;
}

// ---- theme ----
static int prv_min_of_day(time_t t) { struct tm *tm = localtime(&t); return tm->tm_hour * 60 + tm->tm_min; }

bool ui_dark(void) {
  if (S.theme == THEME_DARK) return true;
  if (S.theme != THEME_AUTO || !S.sunrise || !S.sunset) return false;
  // Compare minutes of the day, so yesterday's sun times still work after midnight (they move ~1 min a day).
  int now = prv_min_of_day(time(NULL)), rise = prv_min_of_day(S.sunrise), set = prv_min_of_day(S.sunset);
  return now < rise || now >= set;
}

GColor ui_bg(void) { return ui_dark() ? GColorBlack : GColorWhite; }
GColor ui_fg(void) { return ui_dark() ? GColorWhite : GColorBlack; }
GColor ui_mute(void) { return PBL_IF_COLOR_ELSE(ui_dark() ? GColorLightGray : GColorDarkGray, ui_fg()); }
GColor ui_dim(void) { return PBL_IF_COLOR_ELSE(ui_dark() ? GColorDarkGray : GColorLightGray, ui_fg()); }
GColor ui_accent(void) { return PBL_IF_COLOR_ELSE(ui_dark() ? GColorPictonBlue : GColorCobaltBlue, ui_fg()); }
GColor ui_hl(void) { return PBL_IF_COLOR_ELSE(GColorCobaltBlue, ui_fg()); }
GColor ui_hl_fg(void) { return PBL_IF_COLOR_ELSE(GColorWhite, ui_bg()); }

GColor ui_leave_colour(int l) {
#ifdef PBL_COLOR
  if (ui_dark()) return GColorFromHEX(l <= 0 ? 0xFF5555 : l <= 2 ? 0xFFAA00 : 0x55FF55);
  return GColorFromHEX(l <= 0 ? 0xFF0000 : l <= 2 ? 0xFF5500 : 0x00AA00);
#else
  return ui_fg();
#endif
}

bool g_pill_on_highlight;
GColor ui_pill_bg(int rgb) { return PBL_IF_COLOR_ELSE(GColorFromHEX(rgb), g_pill_on_highlight ? ui_bg() : ui_fg()); }
GColor ui_pill_fg(int rgb, int text_rgb) {
  return PBL_IF_COLOR_ELSE(GColorFromHEX(text_rgb), g_pill_on_highlight ? ui_fg() : ui_bg());
}

// ---- text ----
void ui_fmt_time(time_t t, char *out, size_t n) {
  struct tm *tm = localtime(&t);
  strftime(out, n, clock_is_24h_style() ? "%H:%M" : "%I:%M", tm);
  if (out[0] == '0' && !clock_is_24h_style()) memmove(out, out + 1, strlen(out));
}

// Break before " & " so the cross street gets its own line.
void ui_stop_lines(const char *stop, char *out, size_t n) {
  const char *amp = strstr(stop, " & ");
  if (!amp) { snprintf(out, n, "%s", stop); return; }
  snprintf(out, n, "%.*s\n%s", (int)(amp - stop), stop, amp + 1);
}

void ui_text(GContext *ctx, const char *s, GFont f, GRect box, GTextAlignment a, GColor c) {
  graphics_context_set_text_color(ctx, c);
  graphics_draw_text(ctx, s, f, box, GTextOverflowModeTrailingEllipsis, a, NULL);
}

int ui_text_w(const char *s, GFont f) {
  return graphics_text_layout_get_content_size(s, f, GRect(0, 0, 400, 100), GTextOverflowModeTrailingEllipsis,
                                               GTextAlignmentLeft).w;
}

// ---- shapes ----
int ui_pill_w(const char *label, GFont f, int min_w) {
  int w = ui_text_w(label, f) + (g_small ? 10 : 16);
  return w < min_w ? min_w : w;
}

void ui_pill(GContext *ctx, const char *label, GFont f, int x, int y, int min_w, int rgb, int text_rgb) {
  int h = ui_text_h(f), w = ui_pill_w(label, f, min_w);
  graphics_context_set_fill_color(ctx, ui_pill_bg(rgb));
  graphics_fill_rect(ctx, GRect(x, y, w, h), h / 2 > 12 ? 12 : h / 2, GCornersAll);
  int off = h / 5;                                       // Gothic draws below the box top; pull the label up
  ui_text(ctx, label, f, GRect(x, y - off, w, h + off), GTextAlignmentCenter, ui_pill_fg(rgb, text_rgb));
}

void ui_clock_icon(GContext *ctx, GPoint c, int r, GColor col) {
  graphics_context_set_stroke_color(ctx, col);
  graphics_context_set_stroke_width(ctx, 1);
  graphics_draw_circle(ctx, c, r);
  graphics_draw_line(ctx, c, GPoint(c.x, c.y - r + 2));
  graphics_draw_line(ctx, c, GPoint(c.x + r - 2, c.y + 1));
}

// The prototype's bus: red body, windscreen, two wheels and two feet, 38×44 units scaled to size.
void ui_bus_icon(GContext *ctx, GPoint o, int size) {
#define S_(v) ((v) * size / 38)
  graphics_context_set_fill_color(ctx, PBL_IF_COLOR_ELSE(GColorDarkCandyAppleRed, ui_fg()));
  graphics_fill_rect(ctx, GRect(o.x + S_(2), o.y + S_(2), S_(34), S_(34)), S_(7), GCornersAll);
  graphics_context_set_fill_color(ctx, ui_bg());
  graphics_fill_rect(ctx, GRect(o.x + S_(7), o.y + S_(8), S_(24), S_(13)), S_(2), GCornersAll);
  graphics_fill_circle(ctx, GPoint(o.x + S_(11), o.y + S_(29)), S_(3));
  graphics_fill_circle(ctx, GPoint(o.x + S_(27), o.y + S_(29)), S_(3));
  graphics_context_set_fill_color(ctx, ui_fg());
  graphics_fill_rect(ctx, GRect(o.x + S_(6), o.y + S_(36), S_(6), S_(6)), S_(2), GCornersBottom);
  graphics_fill_rect(ctx, GRect(o.x + S_(26), o.y + S_(36), S_(6), S_(6)), S_(2), GCornersBottom);
#undef S_
}

void ui_select_hint(GContext *ctx, GRect b) {
  int sz = g_small ? 20 : 26;
  GPoint c = PBL_IF_ROUND_ELSE(GPoint(b.size.w - RND(34), b.size.h / 2), GPoint(b.size.w - sz / 2 - 3, b.size.h / 2));
  graphics_context_set_fill_color(ctx, ui_fg());
  graphics_fill_circle(ctx, c, sz / 2);
  graphics_context_set_stroke_color(ctx, ui_bg());
  graphics_context_set_stroke_width(ctx, 3);
  int a = sz / 6;
  graphics_draw_line(ctx, GPoint(c.x - a / 2, c.y - a), GPoint(c.x + a / 2 + 1, c.y));
  graphics_draw_line(ctx, GPoint(c.x + a / 2 + 1, c.y), GPoint(c.x - a / 2, c.y + a));
}

void ui_page_dots(GContext *ctx, GRect b, int n, int on) {
  const int max = 7;                                     // more would run off the edge of a round screen
  int first = 0, shown = n;
  if (n > max) {
    shown = max;
    first = on - max / 2;
    if (first < 0) first = 0;
    if (first > n - max) first = n - max;
  }
  int r = 2, gap = 9, x = b.size.w - PBL_IF_ROUND_ELSE(RND(14), 5);
  int y0 = b.size.h / 2 - (shown - 1) * gap / 2;
  if (on == 0) {
    GPoint p = GPoint(x - PBL_IF_ROUND_ELSE(2, 0), y0 - gap - 2);
    graphics_context_set_stroke_color(ctx, ui_accent());
    graphics_context_set_stroke_width(ctx, 1);
    graphics_draw_line(ctx, GPoint(p.x - 3, p.y), GPoint(p.x + 3, p.y));
    graphics_draw_line(ctx, GPoint(p.x, p.y - 3), GPoint(p.x, p.y + 3));
  }
  if (n < 2) return;
  for (int i = first; i < first + shown; i++) {
    GPoint p = GPoint(x, y0 + (i - first) * gap);
    if (i == on) { graphics_context_set_fill_color(ctx, ui_fg()); graphics_fill_circle(ctx, p, r + 1); }
    else {
#ifdef PBL_COLOR
      graphics_context_set_fill_color(ctx, ui_dim());
      graphics_fill_circle(ctx, p, r);
#else
      graphics_context_set_stroke_color(ctx, ui_fg());
      graphics_draw_circle(ctx, p, r);
#endif
    }
  }
}

void ui_status_clock(GContext *ctx, GRect b, int y, const char *label) {
  char t[8], line[24];
  ui_fmt_time(time(NULL), t, sizeof(t));
  if (label && PBL_IF_ROUND_ELSE(g_small, false)) snprintf(line, sizeof(line), "%s", label);   // chalk: no room for both
  else if (label) snprintf(line, sizeof(line), "%s · %s", t, label);
  else snprintf(line, sizeof(line), "%s", t);
  ui_text(ctx, line, F.clock, GRect(0, y, b.size.w, ui_text_h(F.clock)), GTextAlignmentCenter, ui_fg());
}

// ---- toast ----
static Layer *s_toast;
static AppTimer *s_toast_timer;
static char s_toast_text[40];

static void prv_toast_draw(Layer *l, GContext *ctx) {
  GRect b = layer_get_bounds(l);
  graphics_context_set_fill_color(ctx, ui_fg());
  graphics_fill_rect(ctx, b, b.size.h / 2, GCornersAll);
  ui_text(ctx, s_toast_text, F.xs_b, GRect(4, -1, b.size.w - 8, b.size.h), GTextAlignmentCenter, ui_bg());
}

static void prv_toast_hide(void *ctx) {
  s_toast_timer = NULL;
  if (s_toast) layer_remove_from_parent(s_toast);
}

void ui_toast(const char *text) {
  Window *top = window_stack_get_top_window();
  if (!top) return;
  snprintf(s_toast_text, sizeof(s_toast_text), "%s", text);
  GRect b = layer_get_bounds(window_get_root_layer(top));
  int w = ui_text_w(s_toast_text, F.xs_b) + 20, h = ui_text_h(F.xs_b) + 6;
  if (w > b.size.w - 20) w = b.size.w - 20;
  GRect f = GRect((b.size.w - w) / 2, b.size.h * 9 / 10 - h - PBL_IF_ROUND_ELSE(RND(10), 0), w, h);
  if (!s_toast) { s_toast = layer_create(f); layer_set_update_proc(s_toast, prv_toast_draw); }
  layer_remove_from_parent(s_toast);
  layer_set_frame(s_toast, f);
  layer_add_child(window_get_root_layer(top), s_toast);
  if (s_toast_timer) app_timer_cancel(s_toast_timer);
  s_toast_timer = app_timer_register(1600, prv_toast_hide, NULL);
}

void ui_toast_detach(Window *w) {
  if (s_toast && layer_get_window(s_toast) == w) layer_remove_from_parent(s_toast);
}
