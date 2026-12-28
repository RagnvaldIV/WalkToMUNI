#!/usr/bin/env python3
"""Draws the app store banners: docs/store/<platform>_banner.png, 720x320, one per watch model, from the
store screenshots (docs/store/<platform>_1-card.png and _2-nearby.png) and site/icon-144.png.

The font is Nunito (OFL), not kept in the repo:
  curl -L -o Nunito.ttf "https://raw.githubusercontent.com/google/fonts/main/ofl/nunito/Nunito%5Bwght%5D.ttf"
  uv run --with pillow python tools/make-banner.py Nunito.ttf
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / 'docs' / 'store'
W, H, K = 720, 320, 3                    # drawn at 3x, then scaled down
RED, WHITE, PALE = (191, 30, 46), (255, 255, 255), (255, 224, 226)
ROUND = ('chalk', 'gabbro')


def font(size, weight):
    f = ImageFont.truetype(sys.argv[1], size * K)
    f.set_variation_by_axes([weight])
    return f


def screen(platform, name, height):
    """A screenshot at the given height with its corners (or circle) cut out and a dark rim."""
    im = Image.open(STORE / f'{platform}_{name}.png').convert('RGB')
    h = height * K
    w = round(im.width * h / im.height)
    im = im.resize((im.width * 6, im.height * 6), Image.NEAREST).resize((w, h), Image.LANCZOS)
    rim = 5 * K
    out = Image.new('RGBA', (w + 2 * rim, h + 2 * rim))
    mask = Image.new('L', (w, h))
    d, m = ImageDraw.Draw(out), ImageDraw.Draw(mask)
    if platform in ROUND:
        d.ellipse((0, 0, out.width - 1, out.height - 1), fill=(35, 20, 24))
        m.ellipse((0, 0, w - 1, h - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, out.width - 1, out.height - 1), 14 * K, fill=(35, 20, 24))
        m.rounded_rectangle((0, 0, w - 1, h - 1), 9 * K, fill=255)
    out.paste(im, (rim, rim), mask)
    return out


def banner(platform):
    im = Image.new('RGB', (W * K, H * K), RED)
    d = ImageDraw.Draw(im)
    alpha = Image.open(ROOT / 'site' / 'icon-144.png').convert('RGBA').getchannel('A')
    alpha = alpha.resize((76 * K, 76 * K), Image.LANCZOS)
    im.paste(WHITE, (34 * K, 44 * K), alpha)
    d.text((36 * K, 126 * K), 'WalkToMUNI', font=font(46, 900), fill=WHITE)
    d.text((38 * K, 190 * K), 'Know when to leave for your\nMuni bus or train', font=font(21, 700), fill=PALE, spacing=4 * K)
    back = screen(platform, '2-nearby', 178)
    front = screen(platform, '1-card', 200 if platform in ROUND else 214)
    right = (W - 24) * K
    im.paste(back, (right - back.width, (16 if platform in ROUND else 24) * K), back)
    im.paste(front, (right - back.width - front.width + (44 if platform in ROUND else 24) * K, (94 if platform in ROUND else 80) * K), front)
    im.resize((W, H), Image.LANCZOS).save(STORE / f'{platform}_banner.png', optimize=True)


for p in ('basalt', 'chalk', 'diorite', 'flint', 'emery', 'gabbro'):
    banner(p)
print('wrote docs/store/<platform>_banner.png for 6 platforms')
