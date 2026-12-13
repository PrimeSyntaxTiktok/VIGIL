# -*- coding: utf-8 -*-
"""Génère les SVG du logo Rempart (un R tracé d'un seul trait + la lumière de guet) à partir d'une seule géométrie.
Usage : python scripts/make_mark.py  (puis python scripts/make_brand.py pour les PNG / ICO)."""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Géométrie en unités 48×48 (même grille que window.Mark dans app/js/icons.js).
R = 'M15.5 39V11h10a7.5 7.5 0 0 1 0 15h-10m9.5 0 9.5 13'
DOT = (38.6, 8.4)
W = 5.5


def g(transform, body):
    return f'<g transform="{transform}">{body}</g>'


def mark(grad='url(#v)', glow=True, dot='#fff', dot_r=3.1, halo='#CBB8FF', w=W):
    out = ''
    if glow:
        out += f'<path d="{R}" fill="none" stroke="#7C5CFF" stroke-width="{w + 1.2}" stroke-linecap="round" stroke-linejoin="round" opacity=".55" filter="url(#blur)"/>'
    out += f'<path d="{R}" fill="none" stroke="{grad}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'
    if glow:
        out += f'<circle cx="{DOT[0]}" cy="{DOT[1]}" r="{dot_r * 1.3:.2f}" fill="{halo}" opacity=".9" filter="url(#soft)"/>'
    out += f'<circle cx="{DOT[0]}" cy="{DOT[1]}" r="{dot_r}" fill="{dot}"/>'
    return out


GRAD = '<linearGradient id="v" x1="10" y1="9" x2="38" y2="41" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#D9CCFF"/><stop offset=".45" stop-color="#8B5CF6"/><stop offset="1" stop-color="#4F8BFF"/></linearGradient>'
FILTERS = '<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter><filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1"/></filter>'

files = {}
files['brand/icon.svg'] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1E1440"/><stop offset=".55" stop-color="#0E0B1E"/><stop offset="1" stop-color="#0A0A1C"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".42" r=".55"><stop offset="0" stop-color="#7C5CFF" stop-opacity=".55"/><stop offset="1" stop-color="#7C5CFF" stop-opacity="0"/></radialGradient>
    <linearGradient id="edge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".4" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#fff" stop-opacity=".02"/></linearGradient>
    {GRAD}{FILTERS}
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="116" fill="url(#bg)"/>
  <rect x="16" y="16" width="480" height="480" rx="116" fill="url(#glow)"/>
  {g('translate(37 56) scale(8.6)', mark())}
  <rect x="17.5" y="17.5" width="477" height="477" rx="114.5" fill="none" stroke="url(#edge)" stroke-width="3"/>
</svg>
'''
files['brand/mark-flat.svg'] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>{GRAD}</defs>
  {g('translate(-31 -2) scale(11)', mark(glow=False))}
</svg>
'''
files['app/img/mark.svg'] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>{GRAD}{FILTERS}</defs>
  {g('translate(-31 -2) scale(11)', mark())}
</svg>
'''
TRAY_GRAD = '<linearGradient id="v" x1="10" y1="9" x2="38" y2="41" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#E4DAFF"/><stop offset=".5" stop-color="#A78BFA"/><stop offset="1" stop-color="#6E9BFF"/></linearGradient>'
files['brand/tray-on.svg'] = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>{TRAY_GRAD}</defs>{g("translate(-5 0.5) scale(1.42)", mark(glow=False, w=6.6, dot_r=4.4))}</svg>\n'
files['brand/tray-off.svg'] = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">{g("translate(-5 0.5) scale(1.42)", mark(grad="#8A879E", glow=False, dot="#B8B5CC", w=6.6, dot_r=4.4))}</svg>\n'

for rel, svg in files.items():
    with open(os.path.join(ROOT, rel), 'w', encoding='utf-8', newline='\n') as f:
        f.write(svg)
    print(rel)
print('path', R)
