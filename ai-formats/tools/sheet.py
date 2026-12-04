"""Contact sheets of the downloaded samples. Usage: python3 -I sheet.py B C D ... [--w 480]"""
import sys, os, glob
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); AI = os.path.dirname(HERE)
DL = os.path.join(AI, 'dl'); OUT = os.path.join(AI, 'sheets'); os.makedirs(OUT, exist_ok=True)
args = [a for a in sys.argv[1:] if not a.startswith('--')]
w = 480
if '--w' in sys.argv: w = int(sys.argv[sys.argv.index('--w') + 1])
h = int(w * 1.25)
font = ImageFont.truetype(os.path.join(AI, 'brand', 'fonts') + '/Arvo-Bold.ttf', 26)
for f in args:
    fs = sorted(glob.glob(os.path.join(DL, f + '[0-9].png')))
    if not fs: print('none for', f); continue
    sheet = Image.new('RGB', (len(fs) * (w + 10) + 10, h + 54), (30, 30, 30))
    d = ImageDraw.Draw(sheet)
    for i, p in enumerate(fs):
        im = Image.open(p).convert('RGB').resize((w, h), Image.LANCZOS)
        x = 10 + i * (w + 10)
        sheet.paste(im, (x, 44))
        d.text((x + 4, 6), os.path.basename(p)[:-4], fill=(255, 240, 200), font=font)
    o = os.path.join(OUT, f'sheet_{f}.jpg'); sheet.save(o, quality=86); print(o, sheet.size)
