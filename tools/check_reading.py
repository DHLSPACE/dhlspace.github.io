"""Check the built directory and shared reading controls without network access."""
import re
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from build_reading import CHAPTERS
from build_directory import ROOTS

out = Path(__file__).resolve().parents[1] / '_site'

def require(test, message):
    if not test:
        raise SystemExit(message)

def page(path):
    return (out / path).read_text(encoding='utf8')

def directory(path):
    doc = page(path)
    match = re.search(r'<nav aria-label="(?:站点|项目)目录">(.*?)</nav>', doc, re.S)
    require(match, f'No directory in {path}')
    links = re.findall(r'href="(/[^"]+)"', match[1])
    require(len(links) == len(set(links)), 'Duplicate entry')
    for url in links:
        target = out / url.lstrip('/')
        if url.endswith('/'):
            target /= 'index.html'
        require(target.is_file(), f'Missing directory target {url}')
        require(url.split('/')[1] in ROOTS, f'Unexpected root {url}')
    return links

home = page('index.html')
require('home-copy' not in home and '暂停动态' not in home, 'Check hero text')
require('id="particle-motion"' in home and 'aria-pressed=' in home, 'Missing icon toggle')
require(home.count('class="accent-picker"') == 1, 'Missing accent picker')
for target in [out/'index.html', out/'projects/index.html', out/'about/index.html',
               out/'links/index.html', *(out / 'business').rglob('index.html')]:
    content = target.read_text(encoding='utf8')
    for ext in ('js', 'css'):
        asset = f'site-assets/accent.{ext}'
        require((out/asset).is_file() and content.count(f'/{asset}?v=') == 1,
                f'Check {asset} on {target}')
    if target != out/'index.html':
        require('class="accent-picker"' not in content, f'Unexpected picker on {target}')
links = directory('projects/index.html')
require('/business/cedc/' in links, 'Missing contest overview')
require('@font-face' not in page('site-assets/site-system.css'), 'Unexpected web font')
for path in ('index.html', 'business/cedc/index.html', 'business/cedc/awards/index.html'):
    doc = page(path)
    require('/site-assets/site-system.css?v=' in doc, f'Check stylesheet on {path}')
    require(not re.search(r'github|dhlspace|研究专题', doc, re.I), f'Unexpected reference on {path}')
    targets = {urlsplit(urljoin('/' + path, href)) for href in re.findall(r'<a\b[^>]*href="([^"]+)"', doc)}
    for target in targets:
        if target.netloc:
            require(target.hostname in {'iche.zju.edu.cn', 'www.ciesc.cn', 'cce.upc.edu.cn'},
                    f'Check external source on {path}: {target.netloc}')
        else:
            require(target.path in ('/', '/index.html') or target.path.startswith('/business/cedc/'),
                    f'Unexpected destination on {path}: {target.path}')
    if path == 'index.html':
        require(any(t.path == '/business/cedc/' for t in targets), 'Missing home contest link')
    else:
        require(any(t.path == '/business/cedc/awards/index.html' for t in targets), 'Missing awards link')
require('/business/cedc/awards/' in links and '/cii/' in links, 'Missing project')
for path in CHAPTERS:
    html = page(path)
    require('chapters.js?' in html or 'className = \'chapter-fold\'' in html, path)
    require('<h2' in html, f'No chapter headings for {path}')
count = 0
for file in out.rglob('*.html'):
    path = file.relative_to(out).as_posix()
    html = file.read_text(encoding='utf8',errors='replace')
    controls = html.count('class="station-dock"')
    require(controls <= 1, f'Duplicate dock {path}')
    if path in CHAPTERS or path == 'index.html' or (
        path.split('/')[0] in ROOTS and path.endswith('/index.html')
        and path != 'sc/lab/bimetallic/index.html' and '/archive/' not in path
    ):
        require(controls == 1, f'Missing dock {path}')
    if controls:
        count += 1
        for edge in ('top','bottom'):
            require(html.count(f'data-edge="{edge}" aria-label=') == 1, f'Missing {edge} in {path}')
print(f'OK: {len(links)} routes, {len(CHAPTERS)} chapter pages, {count} dock-enabled pages')
