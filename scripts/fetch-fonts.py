"""Download the project's IBM Plex Sans font files from Google Fonts."""
import re
import urllib.request
from pathlib import Path

out = Path(__file__).resolve().parents[1] / 'public' / 'fonts'
out.mkdir(parents=True, exist_ok=True)
url = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&display=swap'
css = urllib.request.urlopen(url, timeout=30).read().decode()
for weight in (400,500,600):
    block = next(b for b in css.split('@font-face') if f'font-weight: {weight};' in b)
    font_url = re.search(r'url\((https://[^)]+)\)', block).group(1)
    data = urllib.request.urlopen(font_url, timeout=30).read()
    suffix = '.woff2' if data[:4] == b'wOF2' else '.ttf'
    (out / f'ibm-plex-sans-{weight}{suffix}').write_bytes(data)
    print(f'IBM Plex Sans {weight}: {len(data)} bytes')
