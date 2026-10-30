import collections
import re
import urllib.request
from pathlib import Path
from urllib.parse import urljoin

url='https://www.checkpointgroup.ca/'
root=Path('.taste-skill/brand');root.mkdir(parents=True,exist_ok=True)
headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'}
html=urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=30).read().decode()
(root/'homepage.html').write_text(html,encoding='utf-8')
links=re.findall(r'<link\b[^>]*>',html,re.I)
css_urls=[]
for tag in links:
    if '.css' in tag:
        m=re.search(r'href=[\"\']([^\"\']+)',tag)
        if m:css_urls.append(urljoin(url,m.group(1)))
print('STYLESHEETS',*css_urls,sep='\n')
texts=[]
for i,link in enumerate(css_urls):
    try:
        css=urllib.request.urlopen(link.replace('&amp;','&'),timeout=30).read().decode()
        (root/f'style-{i}.css').write_text(css,encoding='utf-8');texts.append(css)
    except Exception as e: print('CSS not fetched:',type(e).__name__)
text='\n'.join(texts)
print('COLORS',collections.Counter(re.findall(r'#[0-9a-fA-F]{3,8}\b',text)).most_common(22))
print('FONTS',collections.Counter(re.findall(r'font-family\s*:\s*([^;}]+)',text)).most_common(12))
print('LOGO TAGS')
for tag in re.findall(r'<img\b[^>]*>',html,re.I):
    if 'CPG+White' in tag: print(tag[:500])
assets=Path('public/brand');assets.mkdir(parents=True,exist_ok=True)
logo='https://irp.cdn-website.com/9c9a822b/dms3rep/multi/CPG+White.svg'
(assets/'checkpoint-group-white.svg').write_bytes(urllib.request.urlopen(logo,timeout=30).read())
for family in ('Roboto','Montserrat'):
    blocks=re.findall(r'@font-face\s*\{[^}]+\}',html)
    block=next(b for b in blocks if re.search(r'font-family:\s*'+family+r'[;}]',b) and 'font-style:normal' in b)
    font_url=re.search(r'src:url\(([^)]+)\)',block).group(1)
    (assets/(family.lower()+'.woff2')).write_bytes(urllib.request.urlopen(font_url,timeout=30).read())
    print('BRAND FONT',family,font_url)
