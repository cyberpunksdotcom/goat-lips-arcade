"""QC crops at native resolution. Usage: python3 -I qc.py logos | details"""
import sys, os
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); AI = os.path.dirname(HERE)
DL = os.path.join(AI, 'dl'); OUT = os.path.join(AI, 'sheets')
font = ImageFont.truetype(os.path.join(AI, 'brand', 'fonts') + '/Arvo-Bold.ttf', 22)
LOGO = {'A': (.28, .72, .72, .99), 'B': (.02, .66, .52, .99), 'C': (.46, .02, 1.0, .44), 'D': (.26, .79, .74, 1.0), 'E': (.20, .72, .80, .99), 'F': (.02, .66, .48, .99)}
DET = {'A': (.50, .40, 1.0, .72), 'C': (.10, .30, .70, .62), 'D': (.55, .22, 1.0, .50), 'E': (.10, .05, .90, .28)}
def grid(spec, cell, name):
    cw, ch = cell
    rows = list(spec.items())
    sh = Image.new('RGB', (4 * (cw + 6) + 6, len(rows) * (ch + 6) + 6), (25, 25, 25))
    d = ImageDraw.Draw(sh)
    for r, (f, (x0, y0, x1, y1)) in enumerate(rows):
        for i in range(4):
            im = Image.open(os.path.join(DL, f'{f}{i+1}.png')).convert('RGB')
            W, H = im.size
            c = im.crop((int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)))
            c.thumbnail((cw, ch), Image.LANCZOS)
            x = 6 + i * (cw + 6); y = 6 + r * (ch + 6)
            sh.paste(c, (x, y))
            d.rectangle((x, y, x + 46, y + 28), fill=(0, 0, 0)); d.text((x + 4, y + 2), f'{f}{i+1}', fill=(255, 235, 150), font=font)
    o = os.path.join(OUT, name); sh.save(o, quality=88); print(o, sh.size)
if sys.argv[1] == 'logos': grid(LOGO, (490, 330), 'qc_logos.jpg')
else: grid(DET, (490, 300), 'qc_details.jpg')
