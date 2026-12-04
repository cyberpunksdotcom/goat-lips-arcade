"""Finishing pass for the AI samples: take out the model-drawn logo and put in the real artwork.
Fill = smooth tone fitted to the clean background around the logo + texture borrowed from a clean patch.
Usage: python3 -I finish.py swap"""
import os, sys, json
import numpy as np, cv2
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); AI = os.path.dirname(HERE)
DL = os.path.join(AI, 'dl'); FIN = os.path.join(AI, 'fin'); os.makedirs(FIN, exist_ok=True)
BRAND = os.path.join(AI, 'brand')
LOGO = os.path.join(BRAND, 'logo_stacked.png')        # square lockup
LOGO_WIDE = os.path.join(BRAND, 'logo_wide.png')      # horizontal wordmark, no lockup

def ell(r): return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))

def trim(im):
    a = np.array(im)[:, :, 3]; ys, xs = np.where(a > 8)
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))

def hsv01(rgb):
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    return hsv[..., 0] / 180.0, hsv[..., 1] / 255.0, hsv[..., 2] / 255.0

def logo_colors(rgb):
    h, s, v = hsv01(rgb)
    red = ((h < 0.035) | (h > 0.95)) & (s > 0.45) & (v > 0.30)
    pink = ((h > 0.88) | (h < 0.04)) & (s > 0.10) & (s <= 0.55) & (v > 0.78)
    yel = (h > 0.105) & (h < 0.18) & (s > 0.45) & (v > 0.85)
    return red, pink | yel

def find_logo(rgb, box):
    H, W = rgb.shape[:2]
    x0, y0, x1, y1 = int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)
    red, trimc = logo_colors(rgb)
    inbox = np.zeros((H, W), bool); inbox[y0:y1, x0:x1] = True
    m = cv2.morphologyEx((red & inbox).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(m, ell(20)), 8)
    k = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    comp = lab == k
    sel = comp & (m > 0)
    near = cv2.dilate(sel.astype(np.uint8), ell(12)) > 0
    col = sel | (trimc & near & inbox)
    ys, xs = np.where(sel)
    return col, (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)

def polyfit_surface(rgb, fitmask, evalmask):
    H, W = rgb.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    ys, xs = np.where(evalmask | fitmask)
    cx, cy, sc = xs.mean(), ys.mean(), max(np.ptp(xs), np.ptp(ys)) / 2 + 1
    def feats(x, y):
        u, v = (x - cx) / sc, (y - cy) / sc
        return np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], 1)
    fy, fx = np.where(fitmask)
    A = feats(fx.astype(np.float32), fy.astype(np.float32))
    ey, ex = np.where(evalmask)
    B = feats(ex.astype(np.float32), ey.astype(np.float32))
    out = np.zeros((H, W, 3), np.float32)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A, rgb[fy, fx, c].astype(np.float32), rcond=None)
        out[ey, ex, c] = B @ coef
    return out

def clean_patch(rgb, bgok, avoid, center, sizes=(150, 120, 96, 72, 56), reach=520):
    """lowest-detail window made of clean background, near the logo"""
    H, W = rgb.shape[:2]
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    bad = (~bgok | avoid).astype(np.float32)
    for sz in sizes:
        k = (sz, sz)
        mean = cv2.boxFilter(g, -1, k, normalize=True); sq = cv2.boxFilter(g * g, -1, k, normalize=True)
        var = np.maximum(sq - mean * mean, 0)
        badfrac = cv2.boxFilter(bad, -1, k, normalize=True)
        cost = var.copy(); cost[badfrac > 0.004] = 1e9
        yy, xx = np.mgrid[0:H, 0:W]
        far = (np.abs(xx - center[0]) > reach) | (np.abs(yy - center[1]) > reach)
        cost[far] = 1e9
        h2 = sz // 2
        cost[:h2 + 1, :] = 1e9; cost[-h2 - 1:, :] = 1e9; cost[:, :h2 + 1] = 1e9; cost[:, -h2 - 1:] = 1e9
        if cost.min() < 1e8:
            y, x = np.unravel_index(np.argmin(cost), cost.shape)
            return rgb[y - h2:y - h2 + sz, x - h2:x - h2 + sz].copy(), (int(x - h2), int(y - h2), sz)
    return None, None

def tile_mirror(patch, H, W):
    p = np.concatenate([patch, patch[:, ::-1]], 1); p = np.concatenate([p, p[::-1]], 0)
    reps = (H // p.shape[0] + 2, W // p.shape[1] + 2, 1)
    return np.tile(p, reps)[:H, :W]

def erase(rgb, col, bbox, pad=9, tex_gain=1.0, **_):
    """replace the whole logo block with background: smooth tone + borrowed texture, blended in so no edge shows"""
    H, W = rgb.shape[:2]
    x0, y0, x1, y1 = bbox
    pts = np.argwhere(col)[:, ::-1].astype(np.int32)
    hull = np.zeros((H, W), np.uint8); cv2.fillConvexPoly(hull, cv2.convexHull(pts), 1)
    mask = cv2.dilate((cv2.dilate(col.astype(np.uint8), ell(6)) | hull), ell(pad)) > 0
    ring = (cv2.dilate(mask.astype(np.uint8), ell(46)) > 0) & ~(cv2.dilate(mask.astype(np.uint8), ell(4)) > 0)
    f = rgb.astype(np.float32)
    med = np.median(f[ring], axis=0)
    dist = np.linalg.norm(f - med, axis=2)
    dr = dist[ring]; thr = max(24.0, float(np.median(dr) + 2.5 * 1.4826 * np.median(np.abs(dr - np.median(dr)))))
    bgok = dist < thr
    red, trimc = logo_colors(rgb)
    # things that are neither background nor logo (a hoof, a mic stand, a banner) stay as they are
    obj = ~bgok & ~(cv2.dilate(col.astype(np.uint8), ell(8)) > 0) & ~hull.astype(bool)
    obj = cv2.morphologyEx(obj.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    obj = cv2.dilate(obj, ell(3)) > 0
    mask &= ~obj
    wide = cv2.dilate(mask.astype(np.uint8), ell(50)) > 0
    base = polyfit_surface(rgb, ring & bgok, wide)
    patch, where = clean_patch(rgb, bgok, cv2.dilate(mask.astype(np.uint8), ell(6)) > 0, ((x0 + x1) // 2, (y0 + y1) // 2))
    src = base.copy()
    if patch is not None:
        pf = patch.astype(np.float32)
        src = src + tex_gain * tile_mirror(pf - cv2.GaussianBlur(pf, (0, 0), 14), H, W) * wide[..., None]
    src = np.where(wide[..., None], src, f)
    # boundary colours come from clean background only, so nearby objects cannot smear in
    cleaned = f.copy(); swap_px = wide & ~bgok
    cleaned[swap_px] = base[swap_px]
    m8 = (mask.astype(np.uint8)) * 255
    bx, by, bw, bh = cv2.boundingRect(m8)
    blend = cv2.seamlessClone(np.clip(src, 0, 255).astype(np.uint8)[:, :, ::-1].copy(), np.clip(cleaned, 0, 255).astype(np.uint8)[:, :, ::-1].copy(), m8, (bx + bw // 2, by + bh // 2), cv2.NORMAL_CLONE)[:, :, ::-1]
    soft = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 1.0)[..., None]
    out = f * (1 - soft) + blend.astype(np.float32) * soft
    return np.clip(out, 0, 255).astype(np.uint8), mask, where

def place_logo(rgb, bbox, scale=1.0, dx=0, dy=0, width=None, logo_path=None):
    base = Image.fromarray(rgb)
    logo = trim(Image.open(logo_path or LOGO).convert('RGBA'))
    x0, y0, x1, y1 = bbox
    th = int(round((y1 - y0) * scale)) if width is None else int(round(width * logo.height / logo.width))
    tw = int(round(logo.width * th / logo.height))
    lg = logo.resize((tw, th), Image.LANCZOS)
    px, py = (x0 + x1) // 2 - tw // 2 + dx, (y0 + y1) // 2 - th // 2 + dy
    base.paste(lg, (px, py), lg)
    return base, [px, py, tw, th]

PICKS = {
    'A2': dict(box=(.28, .74, .72, .995), scale=0.97),
    'B2': dict(box=(.02, .68, .50, .995)),
    'D1': dict(box=(.24, .805, .76, 1.0)),
    'E1': dict(box=(.18, .7445, .82, .995)),
}

def swap(name, box, scale=1.0, dx=0, dy=0, **kw):
    rgb = np.array(Image.open(os.path.join(DL, name + '.png')).convert('RGB'))
    col, bbox = find_logo(rgb, box)
    filled, mask, where = erase(rgb, col, bbox, **kw)
    Image.fromarray(filled).save(os.path.join(FIN, name + '_erased.png'))
    out, pos = place_logo(filled, bbox, scale, dx, dy)
    out.save(os.path.join(FIN, name + '.png'))
    return {'name': name, 'bbox': list(bbox), 'logo': pos, 'patch': where}

if __name__ == '__main__':
    only = sys.argv[2:] or list(PICKS)
    info = [swap(n, **PICKS[n]) for n in only]
    print(json.dumps(info))
    cells = []
    for it in info:
        x0, y0, x1, y1 = it['bbox']; pad = 70
        for src in (os.path.join(DL, it['name'] + '.png'), os.path.join(FIN, it['name'] + '_erased.png'), os.path.join(FIN, it['name'] + '.png')):
            im = Image.open(src).convert('RGB'); W, H = im.size
            c = im.crop((max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)))
            c.thumbnail((440, 360)); cells.append(c)
    sh = Image.new('RGB', (3 * 446 + 6, len(info) * 366 + 6), (25, 25, 25))
    for i, c in enumerate(cells): sh.paste(c, (6 + (i % 3) * 446, 6 + (i // 3) * 366))
    sh.save(os.path.join(AI, 'sheets', 'swap_check.jpg'), quality=90); print(sh.size)
