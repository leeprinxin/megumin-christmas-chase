"""Generate animated cover assets from 00126-3266869361.png:
- assets/cover-huihui.png        (560x840 clean foreground character)
- assets/cover-huihui-blink.png  (560x840 smooth cel-shaded blink sprite)
- assets/cover-bg.webp           (720x1280 9:16 backdrop cropped from BACKDROP_SOURCE)
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / '角色設定圖' / '00126-3266869361.png'
# Hand-cleaned cutout of SOURCE (same 768x1152 framing). Preferred over GrabCut.
CUTOUT = ROOT / '00126-3266869361-Photoroom.png'
# Hand-drawn blink frame (same framing as CUTOUT). Preferred over make_blink().
BLINK_ART = ROOT / 'cover-blink-Photoroom.png'


def segment_character(img):
    h, w = img.shape[:2]  # 1152 x 768
    mask = np.full((h, w), cv2.GC_PR_BGD, np.uint8)

    def fill(val, pts):
        cv2.fillPoly(mask, [np.array(pts, np.int32)], val)

    # Generous probable-foreground envelope
    fill(cv2.GC_PR_FGD, [
        (215, 0), (330, 0), (320, 95), (445, 95), (490, 0), (630, 0),
        (645, 115), (625, 220), (725, 360), (720, 445), (565, 650),
        (515, 815), (585, 905), (585, 1020), (545, 1045), (585, 1152),
        (120, 1152), (165, 900), (185, 610), (45, 395), (55, 305),
        (150, 190), (165, 60),
    ])

    # Sure-foreground interior seeds
    fill(cv2.GC_FGD, [
        (260, 180), (480, 170), (535, 320), (485, 560), (480, 880),
        (540, 1152), (155, 1152), (200, 820), (220, 520), (225, 320),
    ])
    fill(cv2.GC_FGD, [(165, 225), (215, 225), (165, 370), (235, 510), (190, 540), (85, 385), (85, 325)])
    fill(cv2.GC_FGD, [(185, 85), (215, 70), (242, 130), (215, 175), (195, 170)])
    fill(cv2.GC_FGD, [(565, 240), (620, 245), (695, 380), (675, 435), (540, 595), (510, 530), (595, 390)])
    fill(cv2.GC_FGD, [(575, 95), (618, 85), (598, 175), (550, 178), (555, 128)])
    fill(cv2.GC_FGD, [(240, 8), (265, 8), (275, 68), (295, 58), (290, 118), (262, 124), (240, 55)])
    fill(cv2.GC_FGD, [(568, 8), (598, 8), (568, 80), (515, 128), (492, 115), (515, 75), (545, 60)])
    fill(cv2.GC_FGD, [(522, 932), (565, 916), (566, 985), (540, 1005), (518, 975)])

    # Sure-background borders + the 3 tight background pockets (antler gaps & waist above tail)
    fill(cv2.GC_BGD, [(0, 0), (165, 0), (165, 195), (42, 315), (42, 410), (175, 625), (150, 920), (115, 1152), (0, 1152)])
    fill(cv2.GC_BGD, [(635, 0), (768, 0), (768, 1152), (595, 1152), (595, 900), (540, 810), (578, 655), (728, 445), (728, 355), (645, 210)])
    fill(cv2.GC_BGD, [(315, 0), (485, 0), (470, 90), (325, 90)])
    # Pocket 1: dark bricks between right antler tines & above right antler
    fill(cv2.GC_BGD, [(546, 0), (574, 0), (568, 32), (552, 42)])
    fill(cv2.GC_BGD, [(500, 38), (534, 42), (528, 72), (504, 80)])
    fill(cv2.GC_BGD, [(492, 0), (544, 0), (536, 52), (492, 52)])
    # Pocket 2: dark window/tree strip between left antler & left hand
    fill(cv2.GC_BGD, [(232, 68), (262, 100), (282, 134), (255, 140), (228, 104)])
    fill(cv2.GC_BGD, [(265, 0), (285, 0), (280, 44), (266, 44)])
    # Pocket 3: fireplace hearth & wood floor corner right above the tail
    fill(cv2.GC_BGD, [(494, 745), (568, 745), (572, 912), (528, 924), (506, 900), (492, 835)])

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(img, mask, None, bgd_model, fgd_model, 7, cv2.GC_INIT_WITH_MASK)

    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # Remove any tiny dark brick pockets tucked inside left/right antler forks
    antler_zone = np.zeros_like(fg)
    cv2.rectangle(antler_zone, (255, 0), (315, 95), 255, -1)
    cv2.rectangle(antler_zone, (485, 0), (590, 145), 255, -1)
    is_dark_brick = (img[:, :, 0] < 92) & (img[:, :, 1] < 80) & (img[:, :, 2] < 76)
    fg[(antler_zone > 0) & is_dark_brick] = 0

    _, comps, stats, _ = cv2.connectedComponentsWithStats(fg)
    largest = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    fg = np.where(comps == largest, 255, 0).astype(np.uint8)
    fg = cv2.GaussianBlur(fg, (3, 3), 0)
    fg = np.clip((fg.astype(float) - 30) * (255.0 / 195.0), 0, 255).astype(np.uint8)
    return fg


def make_blink(rgba):
    # Clean cel-shaded happy blink on 768x1152 cover Huihui (covering open-eye crease + lashes).
    base_rgb = rgba[:, :, :3].astype(float)
    eye_mask = np.zeros(rgba.shape[:2], np.uint8)
    for pts in [
        [(249, 384), (274, 366), (316, 368), (332, 386), (328, 426), (314, 441), (288, 442), (264, 431), (252, 412)],
        [(382, 384), (404, 364), (448, 368), (464, 386), (457, 418), (442, 439), (416, 441), (394, 429), (384, 408)],
    ]:
        cv2.fillPoly(eye_mask, [np.array(pts, np.int32)], 255)
    # Keep dark brown bangs strictly outside the eye sockets untouched.
    yy, xx = np.indices(rgba.shape[:2])
    is_bangs = (base_rgb[:, :, 0] < 130) & (base_rgb[:, :, 1] < 100) & (base_rgb[:, :, 2] < 92) & (
        (yy < 368) | ((xx > 325) & (xx < 386) & (yy < 392)) | ((xx > 462) & (yy < 404)) | ((xx < 252) & (yy < 396))
    )
    eye_mask[is_bangs] = 0

    filled = base_rgb.copy()
    for pts, c_top, c_bot in [
        ([(249, 384), (274, 366), (316, 368), (332, 386), (328, 426), (314, 441), (288, 442), (264, 431), (252, 412)],
         np.array([247.0, 230.0, 211.0]), np.array([249.0, 214.0, 198.0])),
        ([(382, 384), (404, 364), (448, 368), (464, 386), (457, 418), (442, 439), (416, 441), (394, 429), (384, 408)],
         np.array([247.0, 230.0, 211.0]), np.array([249.0, 214.0, 198.0])),
    ]:
        sub = np.zeros(rgba.shape[:2], np.uint8)
        cv2.fillPoly(sub, [np.array(pts, np.int32)], 255)
        sub[is_bangs] = 0
        ys, xs = np.where(sub > 0)
        y0, y1 = int(ys.min()), int(ys.max())
        w_bot = ((ys - y0) / max(1, y1 - y0))[:, None] ** 2
        filled[ys, xs] = c_top * (1 - w_bot) + c_bot * w_bot

    feather = cv2.GaussianBlur(eye_mask.astype(np.float32) / 255.0, (9, 9), 0)[:, :, None]
    out = rgba.copy()
    out[:, :, :3] = np.clip(base_rgb * (1 - feather) + filled * feather, 0, 255).astype(np.uint8)

    # Playful happy arched blink lashes matching her grinning pose
    hi = cv2.resize(out, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    def draw_tapered(p0, p1, p2, w0, wm, w1, color):
        p0, p1, p2 = np.array(p0, float), np.array(p1, float), np.array(p2, float)
        pts = [((1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2) * 2 for t in np.linspace(0, 1, 36)]
        for i in range(len(pts) - 1):
            t = i / (len(pts) - 2)
            w = w0 * (1 - 2 * t) + wm * (2 * t) if t < 0.5 else wm * (2 - 2 * t) + w1 * (2 * t - 1)
            cv2.line(hi, tuple(pts[i].astype(int)), tuple(pts[i + 1].astype(int)), color, max(1, int(round(w * 2))), cv2.LINE_AA)

    lash = (68, 38, 36, 255)
    draw_tapered((265, 412), (293, 394), (322, 409), 3.4, 4.8, 2.2, lash)
    draw_tapered((396, 409), (423, 394), (447, 412), 2.2, 4.8, 3.4, lash)
    return np.array(Image.fromarray(hi).resize((rgba.shape[1], rgba.shape[0]), Image.Resampling.LANCZOS))


# Clean Christmas living-room scene (no character) used as the cover backdrop.
BACKDROP_SOURCE = ROOT / 'Gemini_Generated_Image_330pra330pra330p.jpeg'
BACKDROP_SIZE = (720, 1280)
# Horizontal crop focus (0 = left edge, 1 = right edge). Slightly right of centre
# keeps both the tree and the fire visible beside the character.
BACKDROP_FOCUS_X = 0.6


def make_backdrop():
    src = Image.open(BACKDROP_SOURCE).convert('RGB')
    out_w, out_h = BACKDROP_SIZE
    # Cover-fit to 9:16: scale to fill, then crop the extra width.
    scale = max(out_w / src.width, out_h / src.height)
    sw, sh = round(src.width * scale), round(src.height * scale)
    scene = src.resize((sw, sh), Image.Resampling.LANCZOS)
    left = round((sw - out_w) * BACKDROP_FOCUS_X)
    top = sh - out_h
    canvas = np.asarray(scene.crop((left, top, left + out_w, top + out_h)), np.float32)

    # Dark warm gradient at the top keeps the gold title legible.
    yy = np.arange(out_h, dtype=np.float32)[:, None, None]
    top_shade = np.clip((0.30 - yy / out_h) / 0.30, 0, 1) ** 1.4
    tint = np.array([28.0, 20.0, 22.0])
    canvas = np.clip(canvas * (1 - 0.72 * top_shade) + tint * (0.72 * top_shade), 0, 255).astype(np.uint8)
    return Image.fromarray(canvas)


if __name__ == '__main__':
    if CUTOUT.exists():
        rgba = np.array(Image.open(CUTOUT).convert('RGBA'))
    else:
        img = np.array(Image.open(SOURCE).convert('RGB'))
        rgba = np.dstack((img, segment_character(img)))
    blink = np.array(Image.open(BLINK_ART).convert('RGBA').resize((rgba.shape[1], rgba.shape[0]), Image.Resampling.LANCZOS)) if BLINK_ART.exists() else make_blink(rgba)
    bg = make_backdrop()

    Image.fromarray(rgba).resize((560, 840), Image.Resampling.LANCZOS).save(ROOT / 'assets' / 'cover-huihui.png')
    Image.fromarray(blink).resize((560, 840), Image.Resampling.LANCZOS).save(ROOT / 'assets' / 'cover-huihui-blink.png')
    bg.save(ROOT / 'assets' / 'cover-bg.webp', quality=90, method=6)

    # Save visual check sheet (open cutout, blink closeup, backdrop)
    chk = Image.new('RGB', (560 + 540 + 20, 840), (225, 225, 225))
    chk.paste(Image.open(ROOT / 'assets' / 'cover-huihui.png').convert('RGBA'), (0, 0),
              Image.open(ROOT / 'assets' / 'cover-huihui.png').convert('RGBA'))
    chk.paste(bg.resize((472, 840), Image.Resampling.LANCZOS), (580, 0))
    chk.save(ROOT / 'artifacts' / 'cover-assets-check.png')
    Image.fromarray(blink[320:510, 200:510]).save(ROOT / 'artifacts' / 'cover-blink-check.png')
    print('Cover assets exported.')
