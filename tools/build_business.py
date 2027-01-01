"""Add a shared station header and the existing Bks theme to published pages."""
import re
from hashlib import sha256

THEME = """<link rel="stylesheet" href="/life/shelf/bks/ui/theme.css">
<script src="/life/shelf/bks/ui/theme.js"></script>
<noscript><style>.research-bar .bks-theme{display:none}</style></noscript>"""

LINKS = (
    ('/business/', '研究目录'),
    ('/business/cedc/', '设计竞赛'),
    ('/cii/', '化工企业'),
    ('/business/wise-ifast/', '跨境金融'),
    ('/business/us-stocks/', '美股'),
    ('/business/anthropic/', 'Anthropic'),
)

def station_bar(route):
    items = []
    links = LINKS
    if route == '/':
        links = (('/business/cedc/', '化工设计大赛'),)
    elif route.startswith('/business/cedc/'):
        # The contest pages already have their own navigation.
        links = ()
    for href, title in links:
        current = ''
        if route == href:
            current = ' aria-current="page"'
        items.append(f'<a href="{href}"{current}>{title}</a>')
    label = '站点' if route == '/' else '研究专题'
    navigation = f'<div role="navigation" aria-label="{label}">{"".join(items)}</div>' if items else ''
    picker = """<details class="accent-picker" hidden>
<summary><span>强调色</span></summary>
<div class="accent-menu"><p>强调色</p><div role="group" aria-label="强调色"></div></div>
</details>""" if route == '/' else ''
    appearance = """<label class="bks-theme"><span>主题</span><select aria-label="主题" data-bks-theme-control>
<option value="black">纯黑</option><option value="white">纯白</option>
<option value="gray">烟灰</option><option value="gradient">灰阶渐变</option><option value="system">随系统</option>
</select></label>"""
    if picker:
        appearance = f'<section class="appearance" aria-label="外观">{appearance}{picker}</section>'
    return f"""<div class="research-bar">
<a class="research-brand" href="/#directory"><i aria-hidden="true"></i>162383.xyz</a>
{navigation}
{appearance}</div>"""

def add_accents(out):
    def asset(name):
        version = sha256((out/'site-assets'/name).read_bytes()).hexdigest()[:12]
        return f'/site-assets/{name}?v={version}'

    # Share the layout without loading a web font on the contest path.
    css = (out/'site-assets/site.css').read_text(encoding='utf8')
    system_css = re.sub(r'@font-face\s*\{[^}]*\}\s*', '', css)
    system_css = system_css.replace('--station-sans: Inter, ', '--station-sans: ')
    (out/'site-assets/site-system.css').write_text(system_css, encoding='utf8', newline='\n')
    palette = (f'<link rel="stylesheet" href="{asset("accent.css")}">\n'
               f'<script src="{asset("accent.js")}"></script>\n')
    pages = [out/'index.html', *sorted((out/'business').rglob('index.html'))]
    pages.extend(out/section/'index.html' for section in ('projects', 'about', 'links'))
    for page in pages:
        html = page.read_text(encoding='utf8')
        html = html.replace('</head>', palette + '</head>', 1)
        system = page == out/'index.html' or page.is_relative_to(out/'business/cedc')
        for name in ('site.css', 'particle.js'):
            if f'/site-assets/{name}?' in html:
                target = 'site-system.css' if system and name == 'site.css' else name
                html = re.sub(r'/site-assets/' + re.escape(name) + r'\?v=\w+', asset(target), html)
        page.write_text(html, encoding='utf8', newline='\n')


def add_research_shell(out):
    version = sha256((out/'site-assets/research.css').read_bytes()).hexdigest()[:12]
    for page in [out/'index.html', *sorted((out/'business').rglob('index.html'))]:
        route = '/' + page.relative_to(out).as_posix()[:-len('index.html')]
        html = page.read_text(encoding='utf8')
        kind = 'home' if route == '/' else route.split('/')[2] or 'index'
        html = html.replace('<html ', f'<html data-research="{kind}" ', 1)
        if 'name="theme-color"' not in html:
            html = html.replace('<head>', '<head><meta name="theme-color" content="#090909">', 1)
        html = html.replace('</head>', THEME + f'\n<link rel="stylesheet" href="/site-assets/research.css?v={version}">\n</head>', 1)
        # Keep self-contained source reports readable without the build step.
        if kind == 'cedc':
            html, n = re.subn(r'(<nav class="mast"[^>]*>).*?(<div>)', r'\1\2', html, count=1, flags=re.S)
            if n != 1:
                raise ValueError(f'Missing competition navigation in {page}')
        elif kind in ('wise-ifast','us-stocks'):
            html = re.sub(r'<header\b.*?</header>', '', html, count=1, flags=re.S)
        html = re.sub(r'<body\b[^>]*>', lambda m: m[0] + '\n' + station_bar(route), html, count=1)
        page.write_text(html, encoding='utf8', newline='\n')
