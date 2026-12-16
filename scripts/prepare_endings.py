"""Build the ending assets: a transparent Huihui sprite per ending plus a clean
9:16 room backdrop. The sprite is animated by EndingCharacter in src/rig.js and
drawn over the static backdrop.

If a hand-cleaned cutout (for example from Photoroom) exists at
CUTOUTS[key], it is used as-is. Otherwise the character is segmented with
OpenCV GrabCut seeded by the polygons below (768x1152 source coordinates).

  python scripts/prepare_endings.py
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BACKDROP_SIZE = (720, 1280)

ENDINGS = {
    'won': {
        'source': ROOT / '00022-499449663CC.png',
        'cutout': ROOT / '00022-499449663CC-Photoroom.png',
        'backdrop': ROOT / 'Gemini_Generated_Image_3xqg7w3xqg7w3xqg.jpeg',
        'focus_x': 0.5,
        # Generous envelope around hood, raised arms, torso, legs and her ribbons.
        'probable': [
            [(130, 40), (205, 30), (255, 120), (300, 135), (420, 125), (450, 10), (540, 15), (565, 135),
             (620, 210), (700, 320), (730, 430), (650, 500), (590, 560), (600, 690), (520, 760),
             (460, 860), (450, 1010), (400, 1110), (270, 1130), (170, 1040), (90, 880), (70, 700),
             (120, 600), (60, 450), (75, 300), (120, 225), (160, 160)],
        ],
        'sure_fg': [
            [(250, 230), (520, 230), (560, 420), (470, 600), (300, 600), (230, 430)],
            [(150, 660), (300, 640), (380, 760), (390, 980), (300, 1060), (210, 980), (140, 800)],
            [(185, 85), (215, 70), (240, 130), (215, 170)],
            [(480, 40), (520, 40), (520, 120), (480, 130)],
            [(110, 300), (200, 300), (200, 440), (120, 440)],
            [(600, 300), (680, 360), (660, 430), (600, 420)],
            # Red nose, white chest under the bell, ribbon-wrapped legs.
            [(335, 165), (385, 165), (390, 215), (335, 220)],
            [(340, 600), (560, 600), (560, 720), (420, 780), (330, 700)],
            [(110, 640), (330, 630), (420, 720), (440, 900), (400, 1060), (280, 1110), (180, 1040), (100, 860)],
        ],
        'sure_bg': [
            [(0, 0), (120, 0), (120, 220), (40, 300), (40, 440), (0, 440)],
            [(320, 0), (430, 0), (410, 110), (330, 110)],
            [(570, 0), (768, 0), (768, 300), (680, 300), (600, 180)],
            [(0, 1040), (130, 1152), (0, 1152)],
            [(560, 1152), (768, 1152), (768, 760), (650, 760), (560, 900)],
            [(203, 85), (240, 88), (242, 150), (210, 148)],
        ],
    },
    'lost': {
        'source': ROOT / '00013-1619399923.png',
        'cutout': ROOT / '00013-1619399923-Photoroom.png',
        'backdrop': ROOT / 'Gemini_Generated_Image_91krhu91krhu91kr.jpeg',
        'focus_x': 0.5,
        'probable': [
            [(95, 0), (565, 0), (600, 95), (672, 125), (668, 195), (612, 240), (628, 540), (692, 690),
             (700, 960), (670, 1152), (110, 1152), (92, 960), (85, 690), (110, 545), (85, 420),
             (78, 240), (12, 205), (5, 150), (88, 118)],
        ],
        'sure_fg': [
            [(200, 40), (480, 40), (560, 300), (520, 560), (220, 560), (150, 300)],
            [(170, 600), (600, 600), (640, 900), (620, 1140), (160, 1140), (130, 900)],
            # Antlers and ears reach past the hood into the window and wall.
            [(25, 10), (170, 5), (185, 90), (120, 105), (45, 65)],
            [(500, 8), (630, 5), (615, 80), (520, 95)],
            [(15, 165), (95, 125), (150, 195), (70, 215)],
            [(590, 110), (665, 130), (660, 190), (600, 200)],
        ],
        'sure_bg': [
            [(0, 230), (60, 260), (60, 1152), (0, 1152)],
            [(720, 0), (768, 0), (768, 1152), (720, 1152)],
            [(640, 260), (720, 260), (720, 560), (660, 560)],
            # Window glass between and beside the antlers, bricks by her shoulder.
            [(185, 0), (290, 0), (282, 28), (200, 48)],
            [(410, 0), (500, 0), (497, 48), (425, 30)],
            [(640, 0), (768, 0), (768, 240), (692, 225), (680, 118)],
            [(0, 230), (95, 265), (100, 540), (0, 560)],
            # Wooden window frame beside the antlers and wall above the left ear.
            [(185, 0), (300, 0), (290, 25), (240, 40), (200, 70), (185, 55)],
            [(585, 20), (640, 20), (640, 70), (600, 75)],
            [(0, 95), (90, 100), (85, 125), (20, 150), (0, 160)],
            [(642, 202), (700, 195), (700, 262), (640, 252)],
            [(160, 40), (205, 38), (205, 75), (175, 80)],
            [(552, 42), (600, 35), (600, 95), (562, 95)],
            [(622, 192), (665, 180), (665, 230), (622, 230)],
        ],
        # Night-sky window glass: the costume has no blue, so drop blue pixels here.
        'blue_key': [(470, 0, 768, 320), (0, 0, 220, 120)],
    },
}


def grabcut(img, spec):
    mask = np.full(img.shape[:2], cv2.GC_BGD, np.uint8)
    for poly in spec['probable']:
        cv2.fillPoly(mask, [np.array(poly, np.int32)], cv2.GC_PR_FGD)
    for poly in spec['sure_fg']:
        cv2.fillPoly(mask, [np.array(poly, np.int32)], cv2.GC_FGD)
    for poly in spec['sure_bg']:
        cv2.fillPoly(mask, [np.array(poly, np.int32)], cv2.GC_BGD)
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(img, mask, None, bgd, fgd, 8, cv2.GC_INIT_WITH_MASK)
    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # Keep the largest piece and fill pinholes, then soften the edge by ~1px.
    count, labels, stats, _ = cv2.connectedComponentsWithStats(fg)
    if count > 1:
        fg = np.where(labels == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA]), 255, 0).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    # Fill enclosed holes (eyes, nose, bell gaps): background is whatever is
    # reachable from the top, left or right edge. The bottom edge is skipped
    # because the character is cropped there.
    h, w = fg.shape
    flood = fg.copy()
    seeds = [(x, 0) for x in range(w)] + [(0, y) for y in range(h)] + [(w - 1, y) for y in range(h)]
    for x, y in seeds:
        if flood[y, x] == 0:
            cv2.floodFill(flood, np.zeros((h + 2, w + 2), np.uint8), (x, y), 128)
    fg = np.where(flood == 128, 0, 255).astype(np.uint8)
    rgb = img.astype(int)
    for x0, y0, x1, y1 in spec.get('blue_key', []):
        region = (slice(y0, y1), slice(x0, x1))
        blue = (rgb[..., 2] > rgb[..., 0] + 12)[region]
        fg[region][blue] = 0
    if spec.get('blue_key'):
        count, labels, stats, _ = cv2.connectedComponentsWithStats(fg)
        fg = np.where(labels == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA]), 255, 0).astype(np.uint8)
        fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    # Gaps the artist closed off (between antler and hood) stay transparent.
    for poly in spec['sure_bg']:
        cv2.fillPoly(fg, [np.array(poly, np.int32)], 0)
    fg = cv2.GaussianBlur(fg, (3, 3), 0)
    return np.dstack((img, fg))


def backdrop(path, focus_x):
    src = Image.open(path).convert('RGB')
    out_w, out_h = BACKDROP_SIZE
    scale = max(out_w / src.width, out_h / src.height)
    sw, sh = round(src.width * scale), round(src.height * scale)
    scene = src.resize((sw, sh), Image.Resampling.LANCZOS)
    left = round((sw - out_w) * focus_x)
    top = round((sh - out_h) / 2)
    return scene.crop((left, top, left + out_w, top + out_h))


def main():
    sheet = Image.new('RGB', (768 * 2, 1152), (255, 0, 255))
    for i, (key, spec) in enumerate(ENDINGS.items()):
        if spec['cutout'].exists():
            rgba = np.array(Image.open(spec['cutout']).convert('RGBA'))
            how = 'cutout file'
        else:
            rgba = grabcut(np.array(Image.open(spec['source']).convert('RGB')), spec)
            how = 'GrabCut'
        sprite = Image.fromarray(rgba)
        sprite.save(ROOT / 'assets' / f'ending-{key}-huihui.webp', quality=92, alpha_quality=100, method=6)
        backdrop(spec['backdrop'], spec['focus_x']).save(ROOT / 'assets' / f'ending-{key}-bg.webp', quality=90, method=6)
        sheet.paste(sprite, (768 * i, 0), sprite)
        print(f'{key}: sprite from {how}')
    sheet.save(ROOT / 'artifacts' / 'ending-cutout-check.png')


if __name__ == '__main__':
    main()
