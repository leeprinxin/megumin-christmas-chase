from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BLINK_ART = ROOT / 'huihui-blink-Photoroom.png'
# Hand-drawn game frames (720x772 framing). Each one, when present, replaces the
# generated asset at the end of the build.
HAND_ART = {'huihui-empty.png': ROOT / 'huihui-empty-Photoroom.png',
            'huihui-empty-blink.png': ROOT / 'huihui-empty-blink-Photoroom.png',
            'huihui-caught.png': ROOT / 'huihui-caught-Photoroom.png',
            'huihui-caught-blink.png': ROOT / 'huihui-caught-blink-Photoroom.png'}
SOURCE = ROOT / '角色設定圖' / 'Gemini_Generated_Image_s8jcj5s8jcj5s8jc.jpeg'


def extract(name, box, width):
    rgb = np.array(Image.open(SOURCE).convert('RGB').crop(box))
    # The reference background and its guide lines are neutral. Flood from
    # the crop border so cream-coloured details inside the outline survive.
    low = rgb.min(axis=2).astype(np.int16)
    high = rgb.max(axis=2).astype(np.int16)
    background = ((low > 164) & ((high - low) < 35)).astype(np.uint8)
    count, labels = cv2.connectedComponents(background)
    border = np.unique(np.concatenate((labels[0], labels[-1], labels[:, 0], labels[:, -1])))
    exterior = np.isin(labels, border[border != 0])
    alpha = (~exterior).astype(np.uint8) * 255
    # Remove reference debris disconnected from the character.
    count, components, stats, _ = cv2.connectedComponentsWithStats(alpha)
    largest = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    alpha[components != largest] = 0
    rgba = np.dstack((rgb, alpha))
    im = Image.fromarray(rgba).resize((width, round(width * rgb.shape[0] / rgb.shape[1])), Image.Resampling.LANCZOS)
    im.save(ROOT / 'assets' / name)


def remove_parcels(shape, pairs=(('huihui-side.png', 'huihui-empty.png'), ('huihui-blink.png', 'huihui-empty-blink.png'))):
    """Erase the reference gift box from her mouth and repaint the chin."""
    character = np.zeros(shape, np.uint8)
    # Remove the reference parcel so only the ten actual game objects exist.
    parcel_mask = np.zeros(character.shape[:2], np.uint8)
    for points in [
        [(542, 380), (671, 355), (719, 416), (719, 540), (570, 540), (528, 445)],
        [(523, 341), (558, 341), (632, 385), (618, 412), (562, 388), (546, 405), (517, 405)],
    ]:
        cv2.fillPoly(parcel_mask, [np.array(points, np.int32)], 255)
    for source, target in pairs:
        rgba = np.array(Image.open(ROOT / 'assets' / source).convert('RGBA'))
        # Clear the gift box and ribbons cleanly without biting into the face/hood.
        rgba[:, :, 3][parcel_mask > 0] = 0
        # Supersample 3x for clean anti-aliased chin, jawline, smile and hair tips.
        hi = cv2.resize(rgba, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
        def sc(pts): return np.array(pts, np.int32) * 3
        def quad_curve(p0, p1, p2, n=28):
            p0, p1, p2 = np.array(p0, float), np.array(p1, float), np.array(p2, float)
            return np.array([((1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2) * 3 for t in np.linspace(0, 1, n)], np.int32)
        # Fill the small hood/neck gap left by the hanging left ribbon behind the chin.
        neck_inner = [(515, 360), (534, 362), (533, 392), (517, 386)]
        collar_trim = [(517, 376), (535, 373), (535, 405), (517, 405)]
        cv2.fillPoly(hi, [sc(collar_trim)], (162, 114, 83, 255), lineType=cv2.LINE_AA)
        cv2.fillPoly(hi, [sc(neck_inner)], (104, 68, 66, 255), lineType=cv2.LINE_AA)
        cv2.polylines(hi, [quad_curve((516, 382), (526, 379), (535, 376))], False, (74, 48, 38, 255), 5, cv2.LINE_AA)
        # Tapered hair strands tucked naturally behind the chin.
        strand2 = [(548, 358), (566, 353), (564, 382), (555, 412), (546, 434), (542, 428), (549, 398)]
        strand1 = [(526, 362), (552, 360), (553, 388), (545, 424), (534, 456), (528, 454), (533, 420), (525, 390)]
        cv2.fillPoly(hi, [sc(strand2)], (84, 60, 54, 255), lineType=cv2.LINE_AA)
        cv2.polylines(hi, [sc(strand2)], True, (58, 39, 35, 255), 4, cv2.LINE_AA)
        cv2.fillPoly(hi, [sc(strand1)], (96, 70, 62, 255), lineType=cv2.LINE_AA)
        cv2.polylines(hi, [sc(strand1)], True, (58, 39, 35, 255), 5, cv2.LINE_AA)
        cv2.polylines(hi, [quad_curve((541, 367), (540, 402), (532, 443))], False, (124, 92, 81, 255), 4, cv2.LINE_AA)
        # Reconstruct smooth chin/cheek skin where the ribbon left the mouth.
        jaw = quad_curve((518, 359), (549, 368), (575, 344))
        chin_poly = np.vstack([sc([(521, 336), (558, 336), (575, 344)]), jaw[::-1]])
        cv2.fillPoly(hi, [chin_poly], (255, 227, 201, 255), lineType=cv2.LINE_AA)
        cv2.polylines(hi, [jaw], False, (90, 56, 44, 255), 5, cv2.LINE_AA)
        # Clean mouth smile matching the original expression.
        cv2.polylines(hi, [quad_curve((532, 339), (542, 345), (552, 341))], False, (86, 52, 42, 255), 6, cv2.LINE_AA)
        Image.fromarray(hi).resize((character.shape[1], character.shape[0]), Image.Resampling.LANCZOS).save(ROOT / 'assets' / target)


if __name__ == '__main__':
    extract('huihui-side.png', (800, 85, 1985, 1355), 720)
    extract('huihui-front.png', (90, 85, 740, 1355), 440)
    # A closed-eye texture uses the same topology and skinning as the open eyes.
    character = np.array(Image.open(ROOT / 'assets' / 'huihui-side.png').convert('RGBA'))
    base_rgb = character[:, :, :3].astype(float)
    # Cover the eye AND the high open-eye double-eyelid crease (y=263..271) so the closed
    # lid doesn't read as a huge bulging eyeball dome; keep outer cheek contour sleek.
    eye_mask = np.zeros(character.shape[:2], np.uint8)
    for pts in [
        [(491, 275), (504, 263), (536, 264), (541, 275), (537, 302), (528, 312), (512, 313), (499, 305), (493, 292)],
        [(565, 276), (576, 265), (591, 266), (596, 278), (593, 286), (589, 298), (581, 312), (568, 312), (565, 300)],
    ]:
        cv2.fillPoly(eye_mask, [np.array(pts, np.int32)], 255)
    # Keep dark brown eyebrows, bangs, and outer hair edges crisp and untouched.
    yy, xx = np.indices(character.shape[:2])
    is_hair = (base_rgb[:, :, 0] < 140) & (base_rgb[:, :, 1] < 110) & (base_rgb[:, :, 2] < 100) & (
        ((xx < 495) & (yy > 280))
        | ((xx > 596) & (yy > 272))
        | (yy < 263)
        | ((xx >= 538) & (xx <= 572) & (yy < 276))
    )
    eye_mask[is_hair] = 0
    # Smooth cel-shaded vertical skin-to-blush gradient across each eye socket.
    filled = base_rgb.copy()
    for mask_pts, c_top, c_bot in [
        ([(491, 275), (504, 263), (536, 264), (541, 275), (537, 302), (528, 312), (512, 313), (499, 305), (493, 292)],
         np.array([255.0, 232.0, 206.0]), np.array([254.0, 217.0, 194.0])),
        ([(565, 276), (576, 265), (591, 266), (596, 278), (593, 286), (589, 298), (581, 312), (568, 312), (565, 300)],
         np.array([255.0, 232.0, 207.0]), np.array([254.0, 218.0, 196.0])),
    ]:
        sub = np.zeros(character.shape[:2], np.uint8)
        cv2.fillPoly(sub, [np.array(mask_pts, np.int32)], 255)
        sub[is_hair] = 0
        ys, xs = np.where(sub > 0)
        y0, y1 = int(ys.min()), int(ys.max())
        t = ((ys - y0) / max(1, y1 - y0))[:, None]
        w_bot = t * t
        filled[ys, xs] = c_top * (1 - w_bot) + c_bot * w_bot
    feather = cv2.GaussianBlur(eye_mask.astype(np.float32) / 255.0, (5, 5), 0)[:, :, None]
    blended = character.copy()
    blended[:, :, :3] = np.clip(base_rgb * (1 - feather) + filled * feather, 0, 255).astype(np.uint8)

    # Draw petite, natural anime closed lashes tucked cleanly inside the face width.
    closed = cv2.resize(blended, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
    def draw_tapered_lash(p0, p1, p2, w_start, w_mid, w_end, color):
        p0, p1, p2 = np.array(p0, float), np.array(p1, float), np.array(p2, float)
        ts = np.linspace(0, 1, 36)
        pts = [((1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2) * 3 for t in ts]
        for i in range(len(pts) - 1):
            t = i / (len(pts) - 2)
            w = w_start * (1 - 2 * t) + w_mid * (2 * t) if t < 0.5 else w_mid * (2 - 2 * t) + w_end * (2 * t - 1)
            cv2.line(closed, tuple(pts[i].astype(int)), tuple(pts[i + 1].astype(int)), color, max(1, int(round(w * 3))), cv2.LINE_AA)

    lash_color = (72, 39, 34, 255)
    draw_tapered_lash((498, 293), (515, 299), (531, 294), 2.5, 2.2, 1.2, lash_color)
    draw_tapered_lash((569, 295), (579, 298), (589, 292), 1.2, 2.0, 2.3, lash_color)

    generated = Image.fromarray(closed).resize((character.shape[1], character.shape[0]), Image.Resampling.LANCZOS)
    if BLINK_ART.exists():
        # Hand-drawn blink frame, already registered to huihui-side.png's framing.
        size = (character.shape[1], character.shape[0])
        Image.open(BLINK_ART).convert('RGBA').resize(size, Image.Resampling.LANCZOS).save(ROOT / 'assets' / 'huihui-blink.png')
    else:
        generated.save(ROOT / 'assets' / 'huihui-blink.png')
    remove_parcels(character.shape)
    Image.open(ROOT / '角色設定圖' / '00013-1619399923.png').resize((384, 576)).save(ROOT / 'assets' / 'portrait.webp', quality=88)

    # Extract the caught/lassoed side pose from the caught reference sheet and align it
    # pixel-for-pixel with huihui-empty.png (720x772) so tug-of-war swaps seamlessly.
    caught_src = np.array(Image.open(ROOT / 'Gemini_Generated_Image_dve6pldve6pldve6.jpeg').convert('RGB'))
    crop = caught_src[60:1360, 770:1995]
    low = crop.min(axis=2).astype(np.int16)
    high = crop.max(axis=2).astype(np.int16)
    bg = ((low > 170) & ((high - low) < 28)).astype(np.uint8)
    _, labels = cv2.connectedComponents(bg)
    border = np.unique(np.concatenate((labels[0], labels[-1], labels[:, 0], labels[:, -1])))
    alpha = (~np.isin(labels, border[border != 0])).astype(np.uint8) * 255
    _, comps, stats, _ = cv2.connectedComponentsWithStats(alpha)
    alpha[comps != (1 + np.argmax(stats[1:, cv2.CC_STAT_AREA]))] = 0
    caught_rgba = np.dstack((crop, alpha))

    # Trim the static diagonal rope tail exiting top-left of the back knot so renderer.js
    # attaches a live dynamic pulling rope right into the knot.
    rope_tail = np.zeros(alpha.shape, np.uint8)
    cv2.fillPoly(rope_tail, [np.array([(0, 0), (506, 0), (506, 618), (484, 648), (430, 660), (0, 600)], np.int32)], 255)
    caught_rgba[:, :, 3][rope_tail > 0] = 0

    # Remove the baked-in PS5 parcel & hanging ribbons while preserving the gritting-teeth mouth.
    parcel = np.zeros(alpha.shape, np.uint8)
    for pts in [
        [(922, 622), (1225, 580), (1225, 920), (922, 920)],
        [(902, 594), (960, 590), (1080, 660), (1055, 690), (962, 636), (945, 682), (900, 676)],
    ]:
        cv2.fillPoly(parcel, [np.array(pts, np.int32)], 255)
    caught_rgba[:, :, 3][parcel > 0] = 0

    def qcurve(p0, p1, p2, n=28):
        p0, p1, p2 = np.array(p0, float), np.array(p1, float), np.array(p2, float)
        return np.array([(1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2 for t in np.linspace(0, 1, n)], np.int32)

    # Reconstruct the tiny hood collar, hair strands and smooth chin under the gritting-teeth mouth.
    cv2.fillPoly(caught_rgba, [np.array([(900, 616), (940, 618), (938, 662), (900, 668)], np.int32)], (102, 64, 63, 255), lineType=cv2.LINE_AA)
    cv2.fillPoly(caught_rgba, [np.array([(898, 650), (934, 638), (938, 656), (900, 672)], np.int32)], (162, 114, 83, 255), lineType=cv2.LINE_AA)
    cv2.polylines(caught_rgba, [qcurve((894, 655), (916, 646), (936, 639))], False, (72, 46, 38, 255), 5, cv2.LINE_AA)
    cv2.polylines(caught_rgba, [qcurve((898, 671), (918, 663), (936, 656))], False, (72, 46, 38, 255), 4, cv2.LINE_AA)
    hair1 = np.array([(924, 622), (968, 612), (976, 652), (962, 704), (940, 744), (932, 738), (940, 694), (924, 652)], np.int32)
    cv2.fillPoly(caught_rgba, [hair1], (94, 68, 60, 255), lineType=cv2.LINE_AA)
    cv2.polylines(caught_rgba, [hair1], True, (58, 39, 35, 255), 5, cv2.LINE_AA)
    cv2.polylines(caught_rgba, [qcurve((952, 625), (950, 676), (938, 728))], False, (124, 92, 81, 255), 4, cv2.LINE_AA)
    jaw = qcurve((890, 621), (940, 630), (980, 598))
    chin_fill = np.vstack([np.array([(894, 594), (956, 584), (982, 596)], np.int32), jaw[::-1]])
    cv2.fillPoly(caught_rgba, [chin_fill], (255, 227, 201, 255), lineType=cv2.LINE_AA)
    cv2.polylines(caught_rgba, [jaw], False, (88, 55, 43, 255), 3, cv2.LINE_AA)
    # Restore crisp bottom outline of gritting-teeth mouth above the removed ribbon.
    cv2.polylines(caught_rgba, [qcurve((904, 594), (932, 595), (955, 588))], False, (82, 48, 38, 255), 3, cv2.LINE_AA)

    # Align directly into the exact 720x772 frame & body bounds of huihui-empty.png.
    body_ys, body_xs = np.where(caught_rgba[:, :, 3] > 0)
    x0, y0, x1, y1 = int(body_xs.min()), int(body_ys.min()), int(body_xs.max()) + 1, int(body_ys.max()) + 1
    body_crop = Image.fromarray(caught_rgba[y0:y1, x0:x1])
    target_w, target_h = 634, 747
    aligned = Image.new('RGBA', (720, 772), (0, 0, 0, 0))
    aligned.paste(body_crop.resize((target_w, target_h), Image.Resampling.LANCZOS), (5, 12))
    aligned.save(ROOT / 'assets' / 'huihui-caught.png')

    # Squeezed '> <' flustered eyes for caught/secure blink moments.
    cb = np.array(aligned)
    cb_rgb = cb[:, :, :3].astype(float)
    cmask = np.zeros(cb.shape[:2], np.uint8)
    for pts in [
        [(491, 275), (504, 263), (536, 264), (541, 275), (537, 302), (528, 312), (512, 313), (499, 305), (493, 292)],
        [(565, 276), (576, 265), (591, 266), (596, 278), (593, 286), (589, 298), (581, 312), (568, 312), (565, 300)],
    ]:
        cv2.fillPoly(cmask, [np.array(pts, np.int32)], 255)
    cmask[is_hair] = 0
    cfill = cb_rgb.copy()
    for mask_pts, c_top, c_bot in [
        ([(491, 275), (504, 263), (536, 264), (541, 275), (537, 302), (528, 312), (512, 313), (499, 305), (493, 292)],
         np.array([255.0, 232.0, 206.0]), np.array([254.0, 215.0, 192.0])),
        ([(565, 276), (576, 265), (591, 266), (596, 278), (593, 286), (589, 298), (581, 312), (568, 312), (565, 300)],
         np.array([255.0, 232.0, 207.0]), np.array([254.0, 216.0, 194.0])),
    ]:
        sub = np.zeros(cb.shape[:2], np.uint8)
        cv2.fillPoly(sub, [np.array(mask_pts, np.int32)], 255)
        sub[is_hair] = 0
        ys, xs = np.where(sub > 0)
        y0s, y1s = int(ys.min()), int(ys.max())
        w_bot = ((ys - y0s) / max(1, y1s - y0s))[:, None] ** 2
        cfill[ys, xs] = c_top * (1 - w_bot) + c_bot * w_bot
    cfeather = cv2.GaussianBlur(cmask.astype(np.float32) / 255.0, (5, 5), 0)[:, :, None]
    cb[:, :, :3] = np.clip(cb_rgb * (1 - cfeather) + cfill * cfeather, 0, 255).astype(np.uint8)
    cb_hi = cv2.resize(cb, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
    # Draw cute anime '> <' squeezed eyes!
    cv2.polylines(cb_hi, [np.array([(501, 284), (527, 292), (503, 300)], np.int32) * 3], False, (72, 39, 34, 255), 7, cv2.LINE_AA)
    cv2.polylines(cb_hi, [np.array([(588, 283), (570, 292), (586, 299)], np.int32) * 3], False, (72, 39, 34, 255), 7, cv2.LINE_AA)
    Image.fromarray(cb_hi).resize((720, 772), Image.Resampling.LANCZOS).save(ROOT / 'assets' / 'huihui-caught-blink.png')
    for target, art in HAND_ART.items():
        if art.exists():
            Image.open(art).convert('RGBA').resize((720, 772), Image.Resampling.LANCZOS).save(ROOT / 'assets' / target)
    print('Character assets exported.')
