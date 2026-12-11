"""Gera os ícones do app a partir do "A" estilizado da Apartt (preto e branco).
Uso: python3 scripts/make_icons.py   (requer Pillow; macOS para o .icns)
"""
import os, shutil, subprocess
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, 'build')

# Contorno do "A" (coordenadas no espaço 0..160), traçado da marca Apartt.
OUTER = [(50, 0), (81, 0), (106, 52), (145, 61), (145, 63), (118, 76), (152, 147),
         (115, 138), (90, 87), (89, 85), (87, 87), (27, 114), (1, 102)]
COUNTER = [(66, 37), (80, 67), (44, 82)]


def draw(size, bg, fg, radius_ratio=0.225, pad_ratio=0.19):
    s = size * 4
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if bg is not None:
        m = int(s * 0.098)  # margem do squircle do macOS (824/1024)
        d.rounded_rectangle([m, m, s - m, s - m], radius=int((s - 2 * m) * radius_ratio), fill=bg)
    inner = s * (1 - 2 * pad_ratio)
    scale = inner / 160
    W = max(x for x, _ in OUTER); H = max(y for _, y in OUTER)
    ox = (s - W * scale) / 2
    oy = (s - H * scale) / 2
    t = lambda pts: [(ox + x * scale, oy + y * scale) for x, y in pts]
    d.polygon(t(OUTER), fill=fg)
    d.polygon(t(COUNTER), fill=bg if bg is not None else (0, 0, 0, 0))
    return img.resize((size, size), Image.LANCZOS)


def svg(fg, bg=None):
    p = lambda pts: ' '.join(f'{x},{y}' for x, y in pts)
    rect = f'<rect x="-30" y="-36" width="220" height="220" rx="48" fill="{bg}"/>' if bg else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -36 220 220">{rect}'
            f'<path fill-rule="evenodd" fill="{fg}" d="M{p(OUTER)}Z M{p(COUNTER)}Z"/></svg>\n')


def main():
    os.makedirs(BUILD, exist_ok=True)
    black, white = (10, 10, 10, 255), (250, 250, 247, 255)
    draw(1024, black, white).save(os.path.join(BUILD, 'icon.png'))
    iconset = os.path.join(BUILD, 'icon.iconset')
    os.makedirs(iconset, exist_ok=True)
    for base in (16, 32, 128, 256, 512):
        for mult in (1, 2):
            px = base * mult
            name = f'icon_{base}x{base}' + ('@2x' if mult == 2 else '') + '.png'
            draw(px, black, white).save(os.path.join(iconset, name))
    if shutil.which('iconutil'):
        subprocess.run(['iconutil', '-c', 'icns', iconset, '-o', os.path.join(BUILD, 'icon.icns')], check=True)
    shutil.rmtree(iconset)
    res = os.path.join(ROOT, 'src', 'renderer', 'src', 'assets')
    os.makedirs(res, exist_ok=True)
    open(os.path.join(res, 'logo.svg'), 'w').write(svg('currentColor'))
    open(os.path.join(BUILD, 'logo.svg'), 'w').write(svg('#fafaf7', '#0a0a0a'))
    print('ícones gerados em build/')


if __name__ == '__main__':
    main()
