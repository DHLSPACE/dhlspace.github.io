"""Assemble the GitHub Pages artifact from the checked-in site sources."""

import re
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
OUT = ROOT / "_site"

# These are retained at their original direct URLs and are outside the site navigation.
PRESERVED = ("html-2d-svg-subagent", "date-invite")

DOCK = """<div class="station-dock" role="group" aria-label="页面快捷操作">
  <button type="button" data-edge="top" aria-label="回到顶部" title="回到顶部" hidden><span aria-hidden="true">&gt;</span></button>
  <button type="button" data-edge="bottom" aria-label="跳到页底" title="跳到页底" hidden><span aria-hidden="true">&gt;</span></button>
  <a href="/" aria-label="162383.xyz 首页" title="162383.xyz"><span aria-hidden="true"></span></a>
</div>
<script type="module" src="/site-assets/dock.js"></script>
"""

THEME = """<link rel="stylesheet" href="/site-assets/site.css">
<link rel="stylesheet" href="/site-assets/subsites.css">
"""


def add_station_style(page, route):
    html = page.read_text(encoding="utf-8")
    html = re.sub(r"<html\b", f'<html data-station-route="{route}"', html, count=1, flags=re.I)
    html = re.sub(r"</head\s*>", THEME + "</head>", html, count=1, flags=re.I)
    # Some single-file pages include HTML snippets in scripts, so use the final body close.
    close = html.lower().rfind("</body>")
    if close < 0:
        raise ValueError(f"Missing closing body in {page}")
    page.write_text(html[:close] + DOCK + html[close:], encoding="utf-8", newline="\n")


def redirect(from_page, target):
    from_page.parent.mkdir(parents=True, exist_ok=True)
    from_page.write_text(
        f'<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">'
        f'<meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<link rel="canonical" href="{target}"><title>162383.xyz</title>'
        f'<noscript><meta http-equiv="refresh" content="0;url={target}"></noscript>'
        f'<script>location.replace("{target}" + location.search + location.hash);</script>'
        f'</head><body><a href="{target}">{target}</a></body></html>\n',
        encoding="utf-8", newline="\n",
    )


def case_alias(route, previous):
    source = OUT / route
    alias = OUT / previous
    # Windows can already resolve either spelling to the same artifact.
    if alias.exists():
        return
    shutil.copytree(source, alias)
    for page in alias.rglob("*.html"):
        relative = page.relative_to(alias)
        if page.name == "index.html":
            suffix = relative.parent.as_posix()
            target = f"/{route}/" if suffix == "." else f"/{route}/{suffix}/"
        else:
            target = f"/{route}/{relative.as_posix()}"
        redirect(page, target)


def build():
    if OUT.is_symlink() or OUT.resolve().parent != ROOT:
        raise ValueError(f"Unsafe build directory: {OUT}")
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()

    for filename in ("index.html", "CNAME", ".nojekyll"):
        shutil.copy2(ROOT / filename, OUT / filename)
    shutil.copy2(PUBLIC / "favicon.svg", OUT / "favicon.svg")

    for route in PRESERVED:
        shutil.copytree(ROOT / route, OUT / route)
    for route in ("site-assets", "legacy-assets", "hm", "about", "projects", "links", "sc", "sch-doc"):
        shutil.copytree(PUBLIC / route, OUT / route)
    for source, route in (("Bks", "bks"), ("Business", "business"), ("shelf", "shelf"), ("si", "si")):
        shutil.copytree(ROOT / source, OUT / route, ignore=shutil.ignore_patterns("local-knowledge"))

    # Keep the project archives and mirrored source documents byte-identical.
    for route in ("bks", "business", "shelf", "si"):
        for page in (OUT / route).rglob("index.html"):
            add_station_style(page, route)
    for route, pages in {
        "sc": ("index.html", "network/index.html", "lab/bimetallic/index.html"),
        "sch-doc": ("index.html", "help.html", "snapshot-guide.html"),
    }.items():
        for page in pages:
            add_station_style(OUT / route / page, route)

    redirect(OUT / "project" / "index.html", "/projects/")
    shutil.copytree(OUT / "business" / "anthropic", OUT / "anthropic")
    redirect(OUT / "anthropic" / "index.html", "/business/anthropic/")
    case_alias("bks", "Bks")
    case_alias("business", "Business")


if __name__ == "__main__":
    build()
    print(f"Built {OUT}")
