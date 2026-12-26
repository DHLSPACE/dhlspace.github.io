"""Install reading controls once, after assembling the public pages and before aliases."""
from base64 import b64encode
from hashlib import sha256

CHAPTERS = {
    'business/cps/index.html',
    'business/anthropic/index.html', 'business/us-stocks/index.html',
    'business/wise-ifast/index.html', 'business/cedc/awards/index.html',
    'business/cedc/2027/references/index.html', 'si/index.html',
    'si/research/chapters.html', 'sc/lab/bimetallic/guide.html',
    'life/shelf/knowledge/index.html',
}
DIRECTORIES = {'index.html', 'projects/index.html'}
ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14M5 14l7-6 7 6M12 8v12"/></svg>'
DOCK = f"""<div class="station-dock" role="group" aria-label="页面快捷操作" hidden>
<button type="button" data-edge="top" aria-label="回到顶部" title="回到顶部">{ARROW}</button>
<button type="button" data-edge="bottom" aria-label="跳到页底" title="跳到页底">{ARROW}</button>
</div>"""


def add_reading_controls(out):
    assets = out / 'site-assets'
    pages = [out / 'index.html']
    for root in ('life','business','projects','about','links','si','cii','sc','sch-doc'):
        pages.extend((out / root).rglob('index.html'))
    pages.extend((out / 'sc/network/research').glob('*.html'))
    pages.extend(out / name for name in (
        'si/research/chapters.html','sch-doc/help.html','sch-doc/snapshot-guide.html',
        'sc/lab/bimetallic/guide.html'))
    for page in pages:
        key = page.relative_to(out).as_posix()
        if key == 'sc/lab/bimetallic/index.html':  # frame only, the guide owns scrolling
            continue
        html = page.read_text(encoding='utf8')
        if key.startswith("sc/network/research/") and "</head>" not in html:
            html = html.replace("<main", "</head><body><main", 1).replace("</html>", "</body></html>", 1)
        strict = 'Content-Security-Policy' in html
        styles, scripts = ['reading.css'], ['dock.js']
        if key in CHAPTERS:
            scripts.append('chapters.js')
        if key in DIRECTORIES:
            styles.append('directory.css')
            scripts.append('directory.js')
        head, body = '', DOCK
        for name in styles + scripts:
            code = (assets / name).read_text(encoding='utf8')
            digest = sha256(code.encode())
            src = f'/site-assets/{name}?v={digest.hexdigest()[:12]}'
            if name in styles:
                head += f'<style>{code}</style>' if strict else f'<link rel="stylesheet" href="{src}">'
            elif strict:
                # Allow only the exact script body. No new origin or unsafe-inline for JS.
                token = b64encode(digest.digest()).decode()
                if "script-src 'sha256-" not in html:
                    raise ValueError(f'Check CSP for {page}')
                html = html.replace('script-src ', f"script-src 'sha256-{token}' ", 1)
                body += f'<script type="module">{code}</script>'
            else:
                body += f'<script type="module" src="{src}"></script>'
        if html.count('class="station-dock"') or '</head>' not in html or '</body>' not in html:
            raise ValueError(f'Check controls for {page}')
        html = html.replace('</head>', head + '</head>', 1)
        close = html.rindex('</body>')
        page.write_text(html[:close]+body+html[close:], encoding='utf8', newline='\n')
