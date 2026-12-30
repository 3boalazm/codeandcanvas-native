#!/usr/bin/env python3
"""Rebuild the Poppins/Raleway .woff2 files from the .ttf masters, Latin only.

The masters also carry Devanagari, Cyrillic and Vietnamese, which the site never
sets in these families; browsers downloaded all of it. Any other character that
appears in the site's own source and exists in the master is kept as well.

    pip install fonttools brotli && python3 scripts/subset-fonts.py
"""
import subprocess
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / 'assets/fonts'
LATIN = ('U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,'
         'U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD')

files = subprocess.run(['git', 'ls-files', '-z', '*.html', '*.js', '*.css', '*.py'], cwd=ROOT,
                       capture_output=True, text=True, check=True).stdout.split('\0')
used = {ord(c) for f in files if f for c in (ROOT / f).read_text(encoding='utf-8')}

total = [0, 0]
for ttf in sorted([*FONTS.glob('Poppins-*.ttf'), *FONTS.glob('Raleway-*.ttf')]):
    out = ttf.with_suffix('.woff2')
    before = out.stat().st_size
    options = subset.Options(flavor='woff2', layout_features=['*'], notdef_outline=True)
    font = TTFont(ttf)
    s = subset.Subsetter(options)
    s.populate(unicodes=set(subset.parse_unicodes(LATIN)) | used)
    s.subset(font)
    subset.save_font(font, str(out), options)
    total[0] += before; total[1] += out.stat().st_size
    print(f'{out.name}: {before // 1024} -> {out.stat().st_size // 1024} KB')
print(f'total {total[0] // 1024} -> {total[1] // 1024} KB')
