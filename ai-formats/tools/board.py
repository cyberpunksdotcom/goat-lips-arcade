"""Weekly board (format F): AI-drawn chalkboard frame + real logo + real mascot + typeset line-up.
Usage: python3 board.py [F2]"""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import finish as F
AI = F.AI; DL = F.DL; FIN = F.FIN
GOAT = os.path.join(F.BRAND, 'goat.png')
FB = os.path.join(F.BRAND, 'fonts', 'Arvo-Bold.ttf'); FR = os.path.join(F.BRAND, 'fonts', 'Arvo-Regular.ttf')
BLANK = os.path.join(AI, 'bases', 'board_blank.png')   # chalkboard with the THIS WEEK header, nothing else on it
GOLD = (244, 178, 35); CHALK = (243, 239, 230)
# the approved weekly line-up, as on the "Every week at the Goat" card
SPILL = {'F2': (880, 1125)}   # rows where the drawn goat overlaps the right-hand frame
WEEK = [('MON', [('Open Mic Night', '6–9 PM')]),
        ('TUE', [('Karaoke Night', '7 PM')]),
        ('WED', [('Blues Night', '7 PM')]),
        ('THU', [('Open Mic', '7 PM')]),
        ('FRI', [('Mike Boccia & Friends', '7 PM'), ('High Stax Poker Night', '7 PM')]),
        ('SAT', [('Ukulele Club', '11 AM'), ('Rockin’ Live Bands', '7:30 PM')]),
        ('SUN', [('Afternoon Delight', '11 AM–1 PM'), ('Open Mic', '3–9 PM')])]

def interior(rgb):
    h, s, v = F.hsv01(rgb)
    dark = ((v < 0.27) & (s < 0.45)).astype(np.uint8)
    dark = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(dark, 8)
    k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    x, y, w, hh = st[k, :4]
    return int(x), int(y), int(x + w), int(y + hh), (lab == k)

def chalk(layer, seed=3, lo=0.62):
    """rough up a text layer so it reads as chalk"""
    a = np.array(layer).astype(np.float32)
    rng = np.random.default_rng(seed)
    n1 = cv2.GaussianBlur(rng.random(a.shape[:2]).astype(np.float32), (0, 0), 0.8)
    n1 = (n1 - n1.min()) / (np.ptp(n1) + 1e-6)
    n2 = cv2.GaussianBlur(rng.random(a.shape[:2]).astype(np.float32), (0, 0), 5)
    n2 = (n2 - n2.min()) / (np.ptp(n2) + 1e-6)
    k = np.clip(lo + 0.55 * n1 + 0.25 * (n2 - 0.5), 0.45, 1.0)
    a[..., 3] *= k
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.35))

def build(name='blank', out='F_board', week=None):
    """name='blank' starts from bases/board_blank.png; any other name is a raw generation in dl/ that still has a drawn logo and goat on it"""
    week = week or WEEK
    src = BLANK if name == 'blank' else os.path.join(DL, name + '.png')
    rgb = np.array(Image.open(src).convert('RGB'))
    H, W = rgb.shape[:2]
    ix0, iy0, ix1, iy1, inner = interior(rgb)
    lb = gb = None
    if name != 'blank':
        # 1) logo out
        col, lb = F.find_logo(rgb, (.02, .62, .50, .995))
        rgb, _, _ = F.erase(rgb, col, lb)
        # 2) where the drawn goat spills over the right-hand frame, rebuild the frame by mirroring the clean stretch above it
        h, s_, v = F.hsv01(rgb)
        ylo = int(iy0 + 0.50 * (iy1 - iy0))
        spill = SPILL.get(name)
        if spill:
            ry0, ry1 = spill
            yt = ry0; n = ry1 - yt; xs0 = ix1 - 3
            strip = rgb[yt - n:yt, xs0:W][::-1].copy()
            dst = rgb[yt:yt + n, xs0:W].astype(np.float32)
            wgt = np.ones((n, 1, 1), np.float32); k = min(18, n // 3)
            wgt[-k:, 0, 0] = np.linspace(1, 0, k)
            rgb[yt:yt + n, xs0:W] = np.clip(strip * wgt + dst * (1 - wgt), 0, 255).astype(np.uint8)
        # 3) drawn goat and corner doodles out (everything bright on the lower part of the slate)
        h, s_, v = F.hsv01(rgb)
        zone = np.zeros((H, W), bool); zone[ylo:iy1 - 3, ix0 + 5:ix1 - 3] = True
        obj = zone & ((v > 0.34) | ((s_ > 0.5) & (v > 0.2)))
        obj = cv2.morphologyEx(obj.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
        ys, xs = np.where(obj)
        gb = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
        rgb, _, _ = F.erase(rgb, obj, gb, pad=7)
        print('spill rows', spill)
        Image.fromarray(rgb).save(BLANK)
    base = Image.fromarray(rgb).convert('RGBA')
    # 4) real artwork back in, smaller
    logo = F.trim(Image.open(F.LOGO).convert('RGBA')); lw = 218; lg = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    goat = F.trim(Image.open(GOAT).convert('RGBA')); gw = 262; gt = goat.resize((gw, round(goat.height * gw / goat.width)), Image.LANCZOS)
    by = iy1 - 30
    base.alpha_composite(lg, (ix0 + 40, by - lg.height))
    base.alpha_composite(gt, (ix1 - 30 - gw, by - gt.height + 4))
    # 5) header bottom = lowest cream row in the top third
    top = np.array(base.convert('RGB'))[:int(H * 0.36)]
    hh, ss, vv = F.hsv01(top)
    cream = ((vv > 0.72) & (ss < 0.45)).sum(1)
    hb = int(np.where(cream > 40)[0].max())
    # 6) the line-up
    tx0, tx1 = ix0 + 62, ix1 - 62
    y0, y1 = hb + 46, by - max(lg.height, gt.height) - 34
    nlines = sum(len(p) for _, p in week); ngaps = len(week) - 1
    pitch = min(56, int((y1 - y0) / (nlines + ngaps * 0.36))); gap = int(pitch * 0.36)
    fs = int(pitch * 0.74)
    fb = ImageFont.truetype(FB, fs); fr = ImageFont.truetype(FR, int(fs * 0.9)); fd = ImageFont.truetype(FB, int(fs * 0.9))
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    used = nlines * pitch + ngaps * gap
    y = y0 + max(0, (y1 - y0 - used) // 2)
    dayw = int(fs * 3.05)
    for day, progs in week:
        for i, (prog, when) in enumerate(progs):
            base_y = y + int(pitch * 0.5)
            if i == 0: d.text((tx0, base_y), day, font=fd, fill=GOLD + (255,), anchor='lm')
            d.text((tx0 + dayw, base_y), prog, font=fb, fill=CHALK + (255,), anchor='lm')
            d.text((tx1, base_y), when, font=fr, fill=CHALK + (235,), anchor='rm')
            xa = tx0 + dayw + d.textlength(prog, font=fb) + 16; xb = tx1 - d.textlength(when, font=fr) - 16
            for x in range(int(xa), int(xb), 13):
                d.ellipse((x, base_y + fs * 0.24, x + 3, base_y + fs * 0.24 + 3), fill=CHALK + (120,))
            y += pitch
        y += gap
    # address between logo and goat
    fa = ImageFont.truetype(FR, 23)
    cx = ((ix0 + 40 + lw) + (ix1 - 30 - gw)) // 2
    d.text((cx, by - 62), '2811 Copter Rd', font=fa, fill=CHALK + (225,), anchor='mm')
    d.text((cx, by - 30), 'goatlips.com', font=fa, fill=GOLD + (235,), anchor='mm')
    base.alpha_composite(chalk(layer))
    o = os.path.join(FIN, out + '.png'); base.convert('RGB').save(o)
    print(json.dumps(dict(interior=[ix0, iy0, ix1, iy1], header_bottom=hb, text=[tx0, y0, tx1, y1], pitch=pitch, fs=fs, logo_box=lb, goat_box=gb)))
    return o

if __name__ == '__main__':
    o = build(*(sys.argv[1:2] or ['blank']))
    print(o)
