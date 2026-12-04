"""Final 1080x1350 JPEGs of the six picks, a contact sheet, and the prompt record."""
import os, json
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); AI = os.path.dirname(HERE)
OUT = os.path.join(AI, 'final'); os.makedirs(OUT, exist_ok=True)
FB = os.path.join(AI, 'brand', 'fonts') + '/Arvo-Bold.ttf'; FR = os.path.join(AI, 'brand', 'fonts') + '/Arvo-Regular.ttf'
PICKS = [
    ('A', 'Night poster', 'weekly nights: karaoke, blues, open mic, poker', 'fin/A2.png', 'ai-a-night-poster-karaoke'),
    ('B', 'Holiday greeting', 'Christmas, New Year, Mardi Gras, special dates', 'fin/B2.png', 'ai-b-holiday-greeting-christmas'),
    ('C', 'Mascot scene', 'a picture for any caption, no words in it', 'dl/C3.png', 'ai-c-mascot-scene-ukulele-club'),
    ('D', 'Gig poster', 'bands and loud nights', 'fin/D1.png', 'ai-d-gig-poster-saturday-bands'),
    ('E', 'Beer badge', 'one per house beer', 'fin/E1.png', 'ai-e-beer-badge-jalapeno-cream-ale'),
    ('F', 'Weekly board', 'line-ups and notices, text typeset afterward', 'fin/F_board.png', 'ai-f-weekly-board'),
]
cw, ch, m, band, title = 640, 800, 24, 78, 96
sheet = Image.new('RGB', (3 * cw + 4 * m, title + 2 * (ch + band) + 3 * m), (28, 22, 20))
d = ImageDraw.Draw(sheet)
d.text((m, title // 2 + 4), 'AI format tests: six formats, one pick each', font=ImageFont.truetype(FB, 40), fill=(255, 246, 224), anchor='lm')
d.text((sheet.width - m, title // 2 + 6), 'Dec 3, 2026 · real logo artwork dropped in on A, B, D, E, F', font=ImageFont.truetype(FR, 24), fill=(241, 237, 118), anchor='rm')
for i, (k, name, use, src, fn) in enumerate(PICKS):
    im = Image.open(os.path.join(AI, src)).convert('RGB')
    full = im.resize((1080, 1350), Image.LANCZOS)
    full.save(os.path.join(OUT, fn + '.jpg'), quality=92, subsampling=0)
    x = m + (i % 3) * (cw + m); y = title + (i // 3) * (ch + band + m)
    sheet.paste(im.resize((cw, ch), Image.LANCZOS), (x, y))
    d.text((x + 2, y + ch + 26), f'{k}  {name}', font=ImageFont.truetype(FB, 32), fill=(255, 246, 224), anchor='lm')
    d.text((x + 2, y + ch + 58), use, font=ImageFont.truetype(FR, 22), fill=(249, 199, 213), anchor='lm')
sheet.save(os.path.join(OUT, 'ai_format_tests_sheet_2026-12-03.jpg'), quality=88)
print(sheet.size, sorted(os.listdir(OUT)))
