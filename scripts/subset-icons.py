"""Regenerate public UI icon fonts after changing icons (fonttools with Brotli)."""
import json
import re
from pathlib import Path

from fontTools import subset

root = Path(__file__).resolve().parents[1]
package = root / 'node_modules/@fortawesome/fontawesome-free'
icons = json.loads((package / 'metadata/icon-families.json').read_text())
names = set()
codes = set()
for folder in ('app', 'components', 'lib'):
    for path in (root / folder).rglob('*'):
        if path.suffix in ('.tsx', '.ts', '.css'):
            source = path.read_text()
            names.update(re.findall(r'\bfa-([a-z0-9-]+)', source))
            codes.update(re.findall(r"\\([ef][a-f0-9]{3})\b", source))

for name in names - {'solid', 'icon'}:
    codes.add(icons[name]['unicode'])

output = root / 'app/fonts'
output.mkdir(exist_ok=True)
for style, glyphs in [('solid', codes), ('regular', {'f017'})]:
    weight = 900 if style == 'solid' else 400
    subset.main([
        str(package / f'webfonts/fa-{style}-{weight}.woff2'),
        '--unicodes=' + ','.join(sorted(glyphs)),
        '--flavor=woff2',
        '--output-file=' + str(output / f'{style}.woff2'),
    ])
(output / 'LICENSE.txt').write_bytes((package / 'LICENSE.txt').read_bytes())
