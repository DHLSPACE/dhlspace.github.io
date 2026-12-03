"""Assemble the standalone FL reader from the public catalog pages and data."""

from argparse import ArgumentParser
from base64 import b64encode
from pathlib import Path
from shutil import copyfile
import re


ROOT = Path(__file__).resolve().parent.parent
SHELF = ROOT / "shelf"
FL = SHELF / "fl"
ONLINE = "https://162383.xyz"


def read(path):
    return path.read_text(encoding="utf-8")


def build(destination):
    data = destination / "数据"
    data.mkdir(parents=True, exist_ok=True)
    private_catalog = data / "影视库.json"
    if not private_catalog.exists():
        copyfile(FL / "catalog.json", private_catalog)
    for source, local in (
        (FL / "films.csv", "影视目录.csv"),
        (FL / "lists/data/lists.csv", "影视榜单.csv"),
        (FL / "lists/data/lists.json", "影视榜单.json"),
    ):
        copyfile(source, data / local)

    page = read(FL / "index.html")
    lists = read(FL / "lists/index.html")
    panel = re.search(r'<section class="catalogue" id="film-lists">.*?</section>', lists, re.S)[0]
    panel = panel.replace('id="film-lists"', 'id="film-lists" hidden', 1)
    panel = re.sub(r'\s*<p id="watch-message"[^>]*></p>', "", panel)
    panel = panel.replace('href="sources/"', f'href="{ONLINE}/shelf/fl/lists/sources/"')
    panel = panel.replace('href="data/lists.csv"', 'href="数据/影视榜单.csv"')
    panel = panel.replace('href="data/lists.json"', 'href="数据/影视榜单.json"')
    page = page.replace('href="lists/"', 'href="#film-lists" id="lists-tab"', 1)
    page = page.replace("</main>", panel + "\n</main>", 1)
    page = page.replace('href="/shelf/fl/"', 'href="打开影视库.html"')
    for path in ("/", "/shelf/", "/shelf/bks/"):
        page = page.replace(f'href="{path}"', f'href="{ONLINE}{path}"')
    logo = b64encode((ROOT / "public/site-assets/logo.png").read_bytes()).decode("ascii")
    page = page.replace('src="/site-assets/logo.png"', f'src="data:image/png;base64,{logo}"')
    page = page.replace('href="films.md"', 'href="Obsidian/影视收藏总览.md"')
    page = page.replace('href="films.csv"', 'href="数据/影视目录.csv"')
    page = page.replace('href="catalog.json"', 'href="数据/影视库.json"')
    styles = {
        "../bks/ui/theme.css": SHELF / "bks/ui/theme.css",
        "../library.css": SHELF / "library.css",
        "fl.css": FL / "fl.css",
    }
    scripts = {
        "../bks/ui/theme.js": SHELF / "bks/ui/theme.js",
        "watch.js": FL / "watch.js",
        "filter.js?v=2": FL / "filter.js",
        "watch-log.js": FL / "watch-log.js",
    }
    for tag, path in styles.items():
        page = page.replace(f'<link rel="stylesheet" href="{tag}">', "<style>\n" + read(path) + "</style>")
    for tag, path in scripts.items():
        page = page.replace(f'<script src="{tag}"></script>', "<script>\n" + read(path) + "</script>")
    payload = read(FL / "lists/data/lists.json").replace("<", "\\u003c")
    embedding = "<script>window.flLists = " + payload + "</script>\n<script>\n" + read(FL / "lists/lists.js") + "</script>\n"
    output = destination / "打开影视库.html"
    output.write_text(page.replace("</body>", embedding + "</body>", 1), encoding="utf-8", newline="\n")
    return output


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("destination", nargs="?", type=Path, default=ROOT.parent / "Shelf" / "FL")
    args = parser.parse_args()
    print(build(args.destination))
