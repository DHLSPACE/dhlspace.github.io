"""Assemble the GitHub Pages artifact from the checked-in site sources."""

import re
import shutil
from hashlib import sha256
from pathlib import Path
from urllib.parse import urljoin

from build_bks_offline import bundled_books
from build_cross_study import SECTIONS, cross_module
from build_semester import build_semester
from ce_research import build_research
from build_cii_site import build_cii
from build_business import add_research_shell


ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
OUT = ROOT / "_site"

# These are retained at their original direct URLs and are outside the site navigation.
PRESERVED = ("html-2d-svg-subagent", "date-invite")

JUMP_PAGES = {
    "life/shelf/knowledge/index.html", "life/shelf/fl/index.html", "si/index.html",
    "business/index.html", "business/anthropic/index.html", "business/us-stocks/index.html",
}

DOCK = """<div class="station-dock" role="group" aria-label="页面快捷操作">
  <button type="button" data-edge="top" aria-label="回到顶部" title="回到顶部" hidden><span aria-hidden="true">&gt;</span></button>
  <button type="button" data-edge="bottom" aria-label="跳到页底" title="跳到页底" hidden><span aria-hidden="true">&gt;</span></button>
</div>
<script type="module" src="/site-assets/dock.js?v=2"></script>
"""

THEME = """<link rel="icon" href="/favicon.png" type="image/png" sizes="64x64">
<link rel="stylesheet" href="/site-assets/site.css?v=4">
<link rel="stylesheet" href="/site-assets/subsites.css?v=2">
"""

SHELF = "life/shelf"
BKS = f"/{SHELF}/bks/"
BKS_SECTIONS = (
    ("", "个人藏书"), ("recommendations/", "名人书单"),
    ("business-reading/", "商业书单"),
    ("reading-research/", "阅读研究"), ("Energy/", "能源与技术史"),
    ("research/", "化工、技术与文明"),
)
RESEARCH_TABS = (
    ("", "总览"), ("benchmarks/", "各地调查"), ("people/", "名人阅读"),
    ("conversion/", "字数换算"), ("planner/", "年龄模拟"),
    ("shelf/", "书架与记录"), ("data-center/", "数据与方法"),
)


def bks_links(parent, items, current, section_links=False):
    links = []
    for path, label in items:
        href = parent + path
        active = ' aria-current="page"' if href == current else ""
        if section_links and path and current.startswith(href) and not active:
            active = ' aria-current="location"'
        links.append(f'<a href="{href}"{active}>{label}</a>')
    return "\n      ".join(links)


def add_bks_navigation(page):
    html = page.read_text(encoding="utf-8")
    relative = page.relative_to(OUT / SHELF / "bks")
    directory = relative.parent.as_posix()
    current = BKS if directory == "." else f"{BKS}{directory}/"
    if directory == ".":
        # The bookshelf markup and its assets need to update together.
        for attribute, asset in (("href", "books.css"), ("data-bks-module", "books.mjs")):
            contents = (page.parent / asset).read_text(encoding="utf-8")
            version = sha256(contents.encode("utf-8")).hexdigest()[:12]
            html = html.replace(f'{attribute}="./{asset}"', f'{attribute}="./{asset}?v={version}"', 1)
    if directory in SECTIONS:
        for asset in ("study.css", "study.mjs"):
            path = page.parent / asset if asset.endswith("mjs") else page.parent.parent / "physics-math" / asset
            version = sha256(path.read_bytes()).hexdigest()[:12]
            html = html.replace(f'/{asset}"', f'/{asset}?v={version}"', 1)
    section = relative.parts[0] if directory != "." else ""
    secondary = ""
    for name, label, items in (
        ("reading-research", "阅读研究专题", RESEARCH_TABS),
        ("recommendations", "名人书单资料", (("", "查书单"), ("sources/", "来源与本地资料"))),
    ):
        hidden = "" if section == name else " hidden"
        links = bks_links(f"{BKS}{name}/", items, current)
        secondary += f'\n    <nav class="bks-tabs" data-bks-tabs="{name}" aria-label="{label}"{hidden}>{links}</nav>'
    shell = f"""<a class="bks-skip" href="#bks-content">跳到正文</a>
<header class="bks-shell" data-bks-shell>
  <div class="bks-shell-inner">
    <div class="bks-mast">
      <div class="bks-location"><a href="/life/">Life</a><span aria-hidden="true">/</span><a href="/{SHELF}/">Shelf</a><span aria-hidden="true">/</span><a href="{BKS}">Bks</a></div>
      <label class="bks-theme"><span>主题</span><select aria-label="主题" data-bks-theme-control>
        <option value="black">纯黑</option><option value="white">纯白</option><option value="gray">烟灰</option>
        <option value="gradient">灰阶渐变</option><option value="system">随系统</option>
      </select></label>
    </div>
    <nav class="bks-tabs bks-primary-tabs" aria-label="书库导航">{bks_links(BKS, BKS_SECTIONS, current, True)}</nav>{secondary}
  </div>
</header>"""
    assets = f"""<link rel="stylesheet" href="{BKS}ui/navigation.css">
<script type="module" src="{BKS}ui/navigation.mjs"></script>
"""
    # Styles and the theme loader stay mounted as the browser's URL changes.
    html = re.sub(r'(<(?:link|script)\b[^>]*?\b(?:href|src)=")([^"]+)"',
                  lambda m: m[1] + urljoin(current, m[2]) + '"', html, flags=re.I)
    html = re.sub(r"<!-- bks-nav -->.*?<!-- /bks-nav -->", "", html, count=1, flags=re.S)
    html = re.sub(r"</head>", assets + "</head>", html, count=1)
    html = re.sub(r"<body([^>]*)>", lambda m: (
        '<body class="bks-page">\n' + shell + f'\n<div id="bks-content" tabindex="-1"{m[1]}>'
    ), html, count=1)
    html = html.replace("</body>", "</div>\n" + DOCK + "</body>", 1)
    page.write_text(html, encoding="utf-8", newline="\n")


def add_station_style(page, route):
    html = page.read_text(encoding="utf-8")
    html = re.sub(r"<html\b", f'<html data-station-route="{route}"', html, count=1, flags=re.I)
    html = re.sub(r"""<link\b[^>]*\brel=["'](?:shortcut\s+)?icon["'][^>]*>\s*""", "", html, flags=re.I)
    html = re.sub(r"</head\s*>", THEME + "</head>", html, count=1, flags=re.I)
    if page.relative_to(OUT).as_posix() in JUMP_PAGES:
        close = html.lower().rfind("</body>")
        if close < 0:
            raise ValueError(f"Missing closing body in {page}")
        html = html[:close] + DOCK + html[close:]
    page.write_text(html, encoding="utf-8", newline="\n")


def wrap_si_chapters():
    page = OUT / "si" / "research" / "chapters.html"
    chapters = page.read_text(encoding="utf-8")
    # Citation targets are rendered on the SI landing page only.
    landing = (OUT / "si" / "index.html").read_text(encoding="utf-8")
    def citation(match):
        ref = match.group(1)
        if f'id="{ref}"' in chapters:
            return match[0]
        if f'id="{ref}"' not in landing:
            raise ValueError(f"Unknown SI reference: {ref}")
        return f'href="../#{ref}"'
    chapters = re.sub(r'href="#([A-Z]\d{2})"', citation, chapters)
    page.write_text(
        '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<title>SI · 专题章节</title><link rel="stylesheet" href="../style.css?v=20261201-mono">'
        '</head><body><main class="wrap">' + chapters + '</main></body></html>\n',
        encoding="utf-8", newline="\n",
    )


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


def update_shelf_links():
    attribute = re.compile(r"""(\b(?:href|src)=["'](?:https://162383\.xyz)?)/shelf/""")
    for route in (SHELF, "about", "projects", "links"):
        for page in (OUT / route).rglob("*.html"):
            html = page.read_text(encoding="utf-8")
            updated = attribute.sub(lambda match: f"{match[1]}/{SHELF}/", html)
            if html != updated:
                page.write_text(updated, encoding="utf-8", newline="\n")


def build():
    if OUT.is_symlink() or OUT.resolve().parent != ROOT:
        raise ValueError(f"Unsafe build directory: {OUT}")
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()

    for filename in ("index.html", "CNAME", ".nojekyll", "404.html"):
        shutil.copy2(ROOT / filename, OUT / filename)
    shutil.copy2(PUBLIC / "favicon.svg", OUT / "favicon.svg")
    shutil.copy2(PUBLIC / "favicon.png", OUT / "favicon.png")

    for route in PRESERVED:
        shutil.copytree(ROOT / route, OUT / route)
    for route in ("site-assets", "legacy-assets", "hm", "about", "projects", "links", "sc", "sch-doc", "life"):
        shutil.copytree(PUBLIC / route, OUT / route)
    shutil.copytree(ROOT / "shelf", OUT / SHELF,
                    ignore=shutil.ignore_patterns("local-knowledge", "__pycache__", "AGENTS.md"))
    (OUT / SHELF / "bks" / "books.mjs").write_text(bundled_books(), encoding="utf-8", newline="\n")
    shelf = OUT / SHELF / "bks"
    shared = cross_module()
    (shelf / "ui/cross-study.mjs").write_text(shared, encoding="utf-8", newline="\n")
    version = sha256(shared.encode()).hexdigest()[:12]
    for topic in SECTIONS:
        module = shelf / topic / "study.mjs"
        source = module.read_text(encoding="utf-8").replace("../ui/cross-study.mjs", f"../ui/cross-study.mjs?v={version}")
        data_version = sha256((module.parent / "data.mjs").read_bytes()).hexdigest()[:12]
        source = source.replace('"./data.mjs"', f'"./data.mjs?v={data_version}"')
        module.write_text(source, encoding="utf-8", newline="\n")
    build_research(OUT / SHELF / "bks" / "research" / "catalog.json")
    build_semester(OUT / "life")
    update_shelf_links()
    for source, route in (("Business", "business"), ("si", "si")):
        omitted = ["local-knowledge", "__pycache__"]
        if source == "Business":
            omitted.append("CEB")
        shutil.copytree(ROOT / source, OUT / route, ignore=shutil.ignore_patterns(*omitted))
    build_cii(ROOT / "Business" / "CEB", OUT / "cii")

    wrap_si_chapters()

    # Keep the project archives and mirrored source documents byte-identical.
    for route in ("business", "si"):
        for page in (OUT / route).rglob("index.html"):
            add_station_style(page, route)
    for page in (OUT / SHELF).rglob("index.html"):
        section = page.relative_to(OUT / SHELF).parts[0]
        route = {"knowledge": "shelf", "index.html": "collections"}.get(section, section)
        if section == "bks":
            add_bks_navigation(page)
        add_station_style(page, route)
    for route, pages in {
        "sc": ("index.html", "network/index.html", "lab/bimetallic/index.html", "lab/bimetallic/guide.html"),
        "sch-doc": ("index.html", "help.html", "snapshot-guide.html"),
        "si": ("research/chapters.html",),
    }.items():
        for page in pages:
            add_station_style(OUT / route / page, route)
    for page in (OUT / "sc" / "network" / "research").glob("*.html"):
        add_station_style(page, "sc")

    add_research_shell(OUT)

    redirect(OUT / "project" / "index.html", "/projects/")
    shutil.copytree(OUT / "business" / "anthropic", OUT / "anthropic")
    redirect(OUT / "anthropic" / "index.html", "/business/anthropic/")
    case_alias(SHELF, "shelf")
    case_alias(f"{SHELF}/bks", "bks")
    case_alias(f"{SHELF}/bks", "Bks")
    for alias in ("bks", "Bks"):
        redirect(OUT / alias / "shelf" / "index.html", BKS)
    redirect(OUT / "fl" / "index.html", f"/{SHELF}/fl/")
    case_alias("business", "Business")


if __name__ == "__main__":
    build()
    print(f"Built {OUT}")
