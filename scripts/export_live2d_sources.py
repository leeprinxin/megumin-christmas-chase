"""Build a Live2D-ready layered PSD, transparent parts and Cubism motion files.

Uses the giftless character sprite (assets/huihui-empty.png) so the 10 dynamic
in-game gifts never duplicate a baked-in gift box. Fills skin behind the eyes
and joint margins behind limbs so Cubism deformation/blinking leaves no gaps.
"""
import json
import struct
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'models' / 'huihui-source'
OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'parts').mkdir(exist_ok=True)
(OUT / 'motions').mkdir(exist_ok=True)

image = np.array(Image.open(ROOT / 'assets' / 'huihui-empty.png').convert('RGBA'))
height, width = image.shape[:2]


def polygon(points):
    mask = np.zeros((height, width), np.uint8)
    cv2.fillPoly(mask, [np.array(points, np.int32)], 255)
    return mask


def dilate(mask, radius):
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (radius * 2 + 1, radius * 2 + 1))
    return cv2.dilate(mask, k)


def draw_closed_eye(curve, thickness=7):
    canvas = np.zeros((height * 3, width * 3, 4), np.uint8)
    p0, p1, p2 = np.array(curve, dtype=float)
    line = [((1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2) * 3 for t in np.linspace(0, 1, 24)]
    cv2.polylines(canvas, [np.array(line, np.int32)], False, (77, 44, 36, 255), thickness, cv2.LINE_AA)
    return np.array(Image.fromarray(canvas).resize((width, height), Image.Resampling.LANCZOS))


# Exact open-eye regions matching prepare_assets.py so no stray iris stays on Head.
eye_left_poly = [(489, 274), (505, 267), (524, 268), (539, 275), (537, 301), (528, 312), (514, 313), (501, 305), (494, 293)]
eye_right_poly = [(565, 278), (577, 272), (590, 274), (599, 277), (592, 298), (582, 312), (571, 312), (564, 300)]

eye_left_mask = polygon(eye_left_poly)
eye_right_mask = polygon(eye_right_poly)
antler_left_mask = polygon([(335, 0), (470, 0), (464, 108), (446, 144), (414, 144), (371, 115), (344, 71)])
antler_right_mask = polygon([(545, 0), (650, 0), (650, 118), (605, 132), (556, 126), (550, 70)])
head_mask = polygon([(328, 95), (664, 95), (657, 355), (600, 415), (556, 466), (486, 443), (435, 414), (407, 376), (353, 344), (324, 279)])
tail_mask = polygon([(110, 334), (180, 327), (219, 405), (195, 442), (123, 428)])
front_arm_mask = polygon([(368, 420), (409, 402), (453, 432), (473, 524), (513, 650), (603, 685), (615, 747), (482, 771), (434, 727), (401, 636)])
hind_leg_mask = polygon([(98, 513), (178, 469), (260, 502), (287, 573), (298, 651), (287, 729), (174, 755), (0, 755), (0, 609), (81, 609)])

# Non-overlapping base partition first to verify full pixel coverage.
base_alpha = image[:, :, 3].copy()
remaining = base_alpha.copy()


def take_part(mask):
    global remaining
    alpha = np.minimum(remaining, mask)
    rgba = image.copy()
    rgba[:, :, 3] = alpha
    remaining[mask > 0] = 0
    return rgba


eye_left_rgba = take_part(eye_left_mask)
eye_right_rgba = take_part(eye_right_mask)
antler_left_rgba = take_part(antler_left_mask)
antler_right_rgba = take_part(antler_right_mask)
head_rgba = take_part(head_mask)
tail_rgba = take_part(tail_mask)
front_arm_rgba = take_part(front_arm_mask)
hind_leg_rgba = take_part(hind_leg_mask)
body_rgba = image.copy()
body_rgba[:, :, 3] = remaining.copy()

# Fill clean skin color behind eyes on Head so blinking/eye motion never exposes holes.
head_filled = head_rgba.copy()
cv2.fillPoly(head_filled, [np.array(eye_left_poly, np.int32)], (255, 228, 202, 255), lineType=cv2.LINE_AA)
cv2.fillPoly(head_filled, [np.array(eye_right_poly, np.int32)], (255, 230, 205, 255), lineType=cv2.LINE_AA)

# Extend Body slightly behind adjacent limb/head seams (inside character silhouette)
# so minor rotations in Cubism do not show sharp transparent gaps.
seam_overlap = (
    (dilate(body_rgba[:, :, 3], 10) > 0)
    & (body_rgba[:, :, 3] == 0)
    & (base_alpha > 0)
    & ((head_mask > 0) | (front_arm_mask > 0) | (hind_leg_mask > 0) | (tail_mask > 0))
)
body_filled = body_rgba.copy()
body_filled[:, :, 3] = np.where(seam_overlap, base_alpha, body_filled[:, :, 3])

# Extend Antlers slightly downward behind Head so antler sway stays anchored.
for antler_rgba, antler_m in [(antler_left_rgba, antler_left_mask), (antler_right_rgba, antler_right_mask)]:
    ext = (dilate(antler_rgba[:, :, 3], 8) > 0) & (antler_rgba[:, :, 3] == 0) & (head_mask > 0) & (base_alpha > 0)
    antler_rgba[:, :, :3] = cv2.inpaint(antler_rgba[:, :, :3], (ext.astype(np.uint8) * 255), 5, cv2.INPAINT_TELEA)
    antler_rgba[:, :, 3] = np.where(ext, base_alpha, antler_rgba[:, :, 3])

eye_left_closed_rgba = draw_closed_eye([(494, 284), (513, 300), (535, 286)])
eye_right_closed_rgba = draw_closed_eye([(568, 290), (578, 301), (593, 285)])

# Visual top-to-bottom painter's order.
layers = [
    ('EyeLeftClosed', eye_left_closed_rgba),
    ('EyeRightClosed', eye_right_closed_rgba),
    ('EyeLeft', eye_left_rgba),
    ('EyeRight', eye_right_rgba),
    ('Head', head_filled),
    ('AntlerLeft', antler_left_rgba),
    ('AntlerRight', antler_right_rgba),
    ('FrontArm', front_arm_rgba),
    ('HindLeg', hind_leg_rgba),
    ('Body', body_filled),
    ('Tail', tail_rgba),
]

# Remove stale Gift.png if left from older runs.
stale_gift = OUT / 'parts' / 'Gift.png'
if stale_gift.exists():
    stale_gift.unlink()

for name, rgba in layers:
    Image.fromarray(rgba).save(OUT / 'parts' / (name + '.png'))


def u16(value): return struct.pack('>H', value)
def u32(value): return struct.pack('>I', value)
def s16(value): return struct.pack('>h', value)
def s32(value): return struct.pack('>i', value)


def write_psd(path):
    records = []
    channel_data = []
    # PSD specification stores layers bottom-to-top (first record is bottom layer).
    psd_layers = list(reversed(layers))
    for name, rgba in psd_layers:
        ys, xs = np.where(rgba[:, :, 3] > 0)
        top, left, bottom, right = int(ys.min()), int(xs.min()), int(ys.max()) + 1, int(xs.max()) + 1
        crop = rgba[top:bottom, left:right]
        channels = [u16(0) + crop[:, :, c].tobytes() for c in [0, 1, 2, 3]]
        record = s32(top) + s32(left) + s32(bottom) + s32(right) + u16(4)
        for channel_id, data in zip([0, 1, 2, -1], channels):
            record += s16(channel_id) + u32(len(data))
        # Hide closed-eye layers? Keep opacity 255 & visible=True so Cubism imports
        # them cleanly; toggle opacity via ParamEyeLOpen/ParamEyeROpen in Cubism.
        record += b'8BIMnorm' + bytes([255, 0, 0, 0])
        pascal = bytes([len(name)]) + name.encode('ascii')
        pascal += b'\0' * ((-len(pascal)) % 4)
        extra = u32(0) + u32(0) + pascal
        record += u32(len(extra)) + extra
        records.append(record)
        channel_data.extend(channels)
    layer_info = s16(-len(psd_layers)) + b''.join(records) + b''.join(channel_data)
    layer_info += b'\0' * (len(layer_info) % 2)
    layer_mask = u32(len(layer_info)) + layer_info + u32(0)
    header = b'8BPS' + u16(1) + b'\0' * 6 + u16(4) + u32(height) + u32(width) + u16(8) + u16(3)
    composite = u16(0) + b''.join(image[:, :, c].tobytes() for c in range(4))
    # Cubism expects a Photoshop image-resource block even when optional
    # metadata is otherwise empty. Include the standard 72 dpi resolution.
    resolution = u32(72 * 65536) + u16(1) + u16(1) + u32(72 * 65536) + u16(1) + u16(1)
    resources = b'8BIM' + u16(1005) + b'\0\0' + u32(len(resolution)) + resolution
    path.write_bytes(header + u32(0) + u32(len(resources)) + resources + u32(len(layer_mask)) + layer_mask + composite)


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def motion(name, duration, loops, curves):
    formatted = []
    for parameter, points in curves.items():
        segments = list(points[0])
        for time, value in points[1:]:
            segments.extend([0, time, value])
        formatted.append({'Target': 'Parameter', 'Id': parameter, 'Segments': segments})
    write_json(OUT / 'motions' / (name + '.motion3.json'), {
        'Version': 3,
        'Meta': {'Duration': duration, 'Fps': 30, 'Loop': loops, 'AreBeziersRestricted': True,
                 'CurveCount': len(formatted), 'TotalSegmentCount': sum(len(v) - 1 for v in curves.values()),
                 'TotalPointCount': sum(len(v) for v in curves.values()), 'UserDataCount': 0, 'TotalUserDataSize': 0},
        'Curves': formatted,
    })


write_psd(OUT / 'huihui-layered.psd')
write_json(OUT / 'rig.json', {
    'format': 'huihui-skeletal-source-v2', 'texture': '../../assets/huihui-empty.png',
    'size': [width, height], 'mesh': {'columns': 14, 'rows': 20, 'skinning': 'linear-blend'},
    'bones': [
        {'name': 'body', 'parent': None, 'pivot': [310, 590]},
        {'name': 'head', 'parent': 'body', 'pivot': [448, 376]},
        {'name': 'antlers', 'parent': 'head', 'pivot': [500, 175]},
        {'name': 'frontArm', 'parent': 'body', 'pivot': [398, 452]},
        {'name': 'hindLeg', 'parent': 'body', 'pivot': [228, 530]},
        {'name': 'tail', 'parent': 'body', 'pivot': [171, 421]},
    ],
    'parameters': [
        {'id': 'ParamAngleX', 'min': -30, 'default': 0, 'max': 30, 'parts': ['Head', 'EyeLeft', 'EyeRight']},
        {'id': 'ParamAngleZ', 'min': -30, 'default': 0, 'max': 30, 'parts': ['Head', 'AntlerLeft', 'AntlerRight']},
        {'id': 'ParamBodyAngleX', 'min': -10, 'default': 0, 'max': 10, 'parts': ['Body', 'FrontArm', 'HindLeg']},
        {'id': 'ParamBreath', 'min': 0, 'default': 0, 'max': 1, 'parts': ['Body']},
        {'id': 'ParamEyeLOpen', 'min': 0, 'default': 1, 'max': 1, 'parts': ['EyeLeft', 'EyeLeftClosed']},
        {'id': 'ParamEyeROpen', 'min': 0, 'default': 1, 'max': 1, 'parts': ['EyeRight', 'EyeRightClosed']},
        {'id': 'ParamTail', 'min': -1, 'default': 0, 'max': 1, 'parts': ['Tail']},
        {'id': 'ParamPull', 'min': 0, 'default': 0, 'max': 1, 'parts': ['Body', 'FrontArm']},
    ],
    'notes': 'Cubism 5.3 匯入用來源 PSD（無硬烤禮物、圖層由下至上排序、眼底與關節已補色）。匯出 .moc3 時建議選 SDK 4.2 相容。',
})
motion('idle', 4, True, {
    'ParamBreath': [(0, 0), (1, 1), (2, 0), (3, 1), (4, 0)],
    'ParamAngleZ': [(0, 0), (1, -3), (2, 0), (3, 3), (4, 0)],
    'ParamEyeLOpen': [(0, 1), (2.8, 1), (2.9, 0), (3.05, 1), (4, 1)],
    'ParamEyeROpen': [(0, 1), (2.8, 1), (2.9, 0), (3.05, 1), (4, 1)],
    'ParamTail': [(0, -0.5), (1, 0.5), (2, -0.5), (3, 0.5), (4, -0.5)],
})
motion('struggle', .8, True, {
    'ParamAngleZ': [(0, -8), (.2, 8), (.4, -8), (.6, 8), (.8, -8)],
    'ParamBodyAngleX': [(0, -5), (.2, 5), (.4, -5), (.6, 5), (.8, -5)],
    'ParamPull': [(0, .2), (.2, 1), (.4, .2), (.6, 1), (.8, .2)],
    'ParamTail': [(0, -1), (.2, 1), (.4, -1), (.6, 1), (.8, -1)],
})
motion('caught', 1.3, False, {
    'ParamAngleZ': [(0, 0), (.3, -12), (.7, 8), (1.3, 3)],
    'ParamBodyAngleX': [(0, 0), (.3, -6), (.7, 2), (1.3, 0)],
    'ParamEyeLOpen': [(0, 1), (.2, 0), (.7, 0), (1.3, 1)],
    'ParamEyeROpen': [(0, 1), (.2, 0), (.7, 0), (1.3, 1)],
})

# Confirm open-eye assembly preserves full silhouette and PSD preview opens cleanly.
assembled = Image.new('RGBA', (width, height))
for name, layer in reversed(layers):
    if name.endswith('Closed'):
        continue
    assembled = Image.alpha_composite(assembled, Image.fromarray(layer))
assert np.array_equal(np.array(assembled)[:, :, 3] > 0, base_alpha > 0)
preview = Image.open(OUT / 'huihui-layered.psd')
assert preview.size == (width, height)
print(f'Exported {len(layers)} layers (bottom-to-top PSD), rig and 3 Cubism motions to {OUT}')
