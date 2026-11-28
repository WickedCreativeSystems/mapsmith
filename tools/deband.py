# Usage: python3 -I deband.py <wrap dir> <out dir> name[:blurcols] ...
# A wrapped texture with a shaded band along one row and one column: roll the band to the edge, cut it off,
# and make what is left wrap again by cross-fading its edges. Prints where it found the band.
import sys, os
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
def profile(im, axis):
    g = im.convert('L'); w, h = g.size
    line = g.resize((w, 1), Image.BOX) if axis == 0 else g.resize((1, h), Image.BOX)
    return list(line.getdata())
def band(p):
    n = len(p); k = 48  # window
    mean = sum(p) / n
    best, at = -1, 0
    for i in range(0, n, 4):
        dev = sum(abs(p[(i + j) % n] - mean) for j in range(k)) / k
        if dev > best: best, at = dev, i
    return (at + k // 2) % n, best
def roll(im, dx, dy):
    w, h = im.size; t = Image.new('RGB', (w * 2, h * 2))
    for i in range(2):
        for j in range(2): t.paste(im, (i * w, j * h))
    return t.crop((dx % w, dy % h, dx % w + w, dy % h + h))
def fade(im, n, o):
    # im is (n+o) square; returns n square that wraps
    def one(im, horiz):
        w, h = im.size
        mask = Image.new('L', (o, 1)); mask.putdata([int(255 * x / (o - 1)) for x in range(o)])
        if horiz:
            a = im.crop((0, 0, o, h)); b = im.crop((n, 0, n + o, h))
            m = mask.resize((o, h)); mix = Image.composite(a, b, m)
            res = im.crop((0, 0, n, h)).copy(); res.paste(mix, (0, 0)); return res
        a = im.crop((0, 0, w, o)); b = im.crop((0, n, w, n + o))
        m = mask.rotate(-90, expand=True).resize((w, o)); mix = Image.composite(a, b, m)
        res = im.crop((0, 0, w, n)).copy(); res.paste(mix, (0, 0)); return res
    return one(one(im, True), False)
cells = []
for name in sys.argv[3:]:
    im = Image.open(f'{src}/{name}.jpg').convert('RGB'); W = im.size[0]
    cx, sx = band(profile(im, 0)); cy, sy = band(profile(im, 1))
    cut, o = 150, 96   # band half-width to drop, overlap to fade
    r = roll(im, cx + cut, cy + cut)         # band now sits in the last 2*cut px of each axis
    keep = W - 2 * cut                        # band-free square
    n = keep - o
    t = fade(r.crop((0, 0, keep, keep)), n, o)
    big = Image.new('RGB', (n * 3, n * 3))
    for i in range(3):
        for j in range(3): big.paste(t, (i * n, j * n))
    s = big.resize((1536, 1536), Image.LANCZOS).crop((512, 512, 1024, 1024))
    s.save(f'{out}/{name}-cut.jpg', quality=90, optimize=True)
    print(name, 'band col', cx, round(sx, 1), 'row', cy, round(sy, 1), 'kept', n, os.path.getsize(f'{out}/{name}-cut.jpg'))
    cells.append((name, s))
C = 256
sheet = Image.new('RGB', (len(cells) * (C * 2 + 8), C * 2 + 20), '#222'); d = ImageDraw.Draw(sheet)
for k, (name, t) in enumerate(cells):
    for i in range(2):
        for j in range(2): sheet.paste(t, (k * (C * 2 + 8) + i * C, 20 + j * C))
    d.text((k * (C * 2 + 8) + 2, 4), name, fill='#fff')
sheet.save(f'{out}/cut-sheet.jpg', quality=85)
