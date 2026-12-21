"""Build the standalone Bks personal bookshelf from its site sources."""

import re
from build_cross_study import cross_module
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
BKS = ROOT / "shelf" / "bks"
OUTPUT = ROOT.parent / "Shelf" / "Bks" / "打开个人藏书.html"


def read(relative):
    return (BKS / relative).read_text(encoding="utf-8")


def inline_assets(page):
    def inline_style(match):
        return "<style>\n" + read(match[1]) + "</style>"

    def inline_script(match):
        return "<script>\n" + read(match[1]) + "</script>"

    page = re.sub(r'<link rel="stylesheet" href="\./([^"?]+)[^"]*"[^>]*>', inline_style, page)
    return re.sub(r'<script src="\./([^"?]+)[^"]*"></script>', inline_script, page)


def bundled_books():
    module = read("books.mjs")
    for filename, exported, name in (
        ("civilizations", "PENDING", "CIVILIZATIONS"),
        ("psychology", "PSYCHOLOGY", "PSYCHOLOGY"),
        ("physics-math", "PHYSICS_MATH", "PHYSICS_MATH"),
    ):
        binding = exported if name == exported else f"{exported} as {name}"
        path = f"to-be-listed/{filename}.mjs"
        specifier = f'import {{ {binding} }} from "./{path}";'
        data = read(path)
        prefix = f"export const {exported} = "
        if module.count(specifier) != 1 or not data.startswith(prefix):
            raise ValueError(f"Invalid pending catalog import for {path}")
        module = module.replace(specifier, f"const {name} = " + data.removeprefix(prefix))
    return module


def build_study(section, title):
    target = OUTPUT.parent / "To Be Listed" / title / "专题阅读.html"
    target.parent.mkdir(parents=True, exist_ok=True)
    html = read(f"{section}/index.html").replace("../physics-math/", "./physics-math/").replace("../ui/", "./ui/").replace("./study.css", "./physics-math/study.css")
    html = inline_assets(html)
    data = read(f"{section}/data.mjs").removeprefix("export ")
    module = read(f"{section}/study.mjs").replace('import { DATA } from "./data.mjs";', data, 1)
    shared = cross_module().replace("export function connectStudies(", "function connectStudies(", 1)
    module = module.replace('import { connectStudies } from "../ui/cross-study.mjs";', shared, 1)
    module = module.replace("export function init(", "function init(", 1)
    module = re.sub(r"</script", lambda match: "<\\/" + match[0][2:], module, flags=re.I)
    script = "<script>\n(() => {\n" + module + "\ninit(document.body, new URL(location.href));\n})();\n</script>"
    target.write_text(html.replace("</body>", script + "</body>"), encoding="utf-8", newline="\n")


def build():
    build_study("physics-math", "物理学与数学")
    build_study("psychology", "心理学与人类心智")
    build_study("civilizations", "文明史与思想史")
    page = inline_assets(read("index.html"))
    page = page.replace('<body data-bks-module="./books.mjs">', "<body>", 1)
    module = bundled_books().replace("export function init(", "function init(", 1)
    module = re.sub(r"</script", lambda match: "<\\/" + match[0][2:], module, flags=re.I)
    bootstrap = "init(document.body, new URL(location.href));"
    script = f"<script>\n(() => {{\n{module}\n{bootstrap}\n}})();\n</script>\n"
    page = page.replace("</body>", script + "</body>", 1)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(page, encoding="utf-8", newline="\n")
    return OUTPUT


if __name__ == "__main__":
    print(build())
