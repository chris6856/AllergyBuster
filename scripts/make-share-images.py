"""Facebook/social share images (1200x630) for the article pages.

Usage: python scripts/make-share-images.py
Writes YourHealthIQWeb/assets/share/<slug>.png for each entry in CARDS.
"""
import pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'YourHealthIQWeb' / 'assets' / 'share'
LOGO = ROOT / 'YourHealthIQWeb' / 'assets' / 'logo-heart-256.png'
BOLD = 'C:/Windows/Fonts/segoeuib.ttf'
REG = 'C:/Windows/Fonts/segoeui.ttf'

CARDS = {
    'articles': ("What's behind your food", 'Everyday foods, explained: ingredients, processing and labels'),
    'whats-behind-milk': ("What's behind milk?", 'Lactose, added vitamins, pasteurization, labels, and lactose-free vs. milk allergy'),
    'whats-behind-butter': ("What's behind butter?", 'Cream, salt and color, ghee, and butter vs. margarine and plant-based spreads'),
    'banned-in-europe-additives': ('Banned in Europe, allowed here', '7 U.S. food additives the EU doesn\'t allow, and how to spot them'),
    'whats-behind-chocolate': ("What's behind chocolate?", 'What "% cacao" means, hidden milk, caffeine, and lead and cadmium'),
}

def wrap(draw, text, font, width):
    words, lines, line = text.split(), [], ''
    for w in words:
        test = f'{line} {w}'.strip()
        if draw.textlength(test, font=font) <= width:
            line = test
        else:
            lines.append(line)
            line = w
    lines.append(line)
    return lines

def card(slug, title, sub):
    W, H = 1200, 630
    im = Image.new('RGB', (W, H), '#1b5e20')
    top = Image.new('RGB', (W, H), '#2e7d32')
    mask = Image.linear_gradient('L').rotate(90).resize((W, H))
    im = Image.composite(im, top, mask)
    d = ImageDraw.Draw(im)
    d.rectangle([0, H - 14, W, H], fill='#f57f17')
    logo = Image.open(LOGO).convert('RGBA')
    logo = logo.resize((96, int(96 * logo.height / logo.width)))
    plate = Image.new('RGBA', (124, 124), (0, 0, 0, 0))
    ImageDraw.Draw(plate).rounded_rectangle([0, 0, 123, 123], 28, fill='white')
    plate.alpha_composite(logo, ((124 - logo.width) // 2, (124 - logo.height) // 2))
    im.paste(plate, (72, 64), plate)
    d.text((220, 88), 'YourHealthIQ', font=ImageFont.truetype(BOLD, 46), fill='white')
    d.text((222, 142), "WHAT'S BEHIND YOUR FOOD", font=ImageFont.truetype(BOLD, 22), fill='#ffcc80')
    tf = ImageFont.truetype(BOLD, 84)
    y = 300
    for line in wrap(d, title, tf, W - 144):
        d.text((72, y), line, font=tf, fill='white')
        y += 98
    sf = ImageFont.truetype(REG, 34)
    for line in wrap(d, sub, sf, W - 144)[:2]:
        d.text((72, y + 14), line, font=sf, fill='#c8e6c9')
        y += 46
    im.save(OUT / f'{slug}.png', optimize=True)
    print('wrote', slug)

for slug, (t, s) in CARDS.items():
    card(slug, t, s)
