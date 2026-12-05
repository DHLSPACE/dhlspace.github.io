"""Build the site and open the Semester pages on this computer."""

import argparse
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import quote, urlsplit

from build_semester import BASE, page
from build_site import OUT, ROOT, build


COURSEWORK = ROOT.parent / "Business" / "semester" / "化工热力学"
LOCAL_ROUTE = BASE + "local/"
FILES_ROUTE = LOCAL_ROUTE + "files/"


def local_index():
    resources = {
        "05_工艺讲解与四题解答.html": "课设讲解",
        "06_原图定位.html": "原图定位",
        "04_数据位置与计算.xlsx": "数据与计算表",
        "化工热力学课设资料.zip": "课设资料包",
    }
    items = "".join(
        f'<li><a href="{FILES_ROUTE}{quote(filename)}">{label}</a></li>'
        for filename, label in resources.items() if (COURSEWORK / filename).is_file()
    )
    parent = f'<a href="{BASE}">Semester</a>'
    return page("本地课程资料", f"""<h1>本地课程资料</h1>
      <h2>化工热力学课程设计</h2>
      <ul class="station-list">{items}</ul>
      <p><a href="{BASE}courses/?q=C-SCUT-05">华南理工课程对照</a> ·
      <a href="{BASE}courses/?q=C-MIT-213">MIT 课程对照</a></p>""",
      parent=parent, assets=f'<link rel="stylesheet" href="{BASE}semester.css">')


class SiteHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        requested = Path(super().translate_path(path))
        files = OUT / FILES_ROUTE.strip("/")
        if requested.is_relative_to(files):
            candidate = (COURSEWORK / requested.relative_to(files)).resolve()
            if candidate.is_relative_to(COURSEWORK.resolve()) and candidate.is_file():
                return str(candidate)
        return str(requested)

    def send_head(self):
        route = urlsplit(self.path).path
        if not COURSEWORK.is_dir():
            return super().send_head()
        if route in (BASE, BASE + "index.html"):
            overview = OUT / BASE.strip("/") / "index.html"
            html = overview.read_text(encoding="utf-8").replace(
                '<div class="semester-overview">',
                f'<div class="semester-overview"><a href="{LOCAL_ROUTE}"><strong>本地课程资料</strong></a>',
                1,
            )
        elif route == LOCAL_ROUTE:
            html = local_index()
        else:
            return super().send_head()
        data = html.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        return BytesIO(data)

    def list_directory(self, path):
        self.send_error(404, "Page not found")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--no-browser", action="store_true")
    options = parser.parse_args()
    build()
    with ThreadingHTTPServer(("127.0.0.1", options.port), partial(SiteHandler, directory=OUT)) as server:
        url = f"http://127.0.0.1:{server.server_port}/life/school/semester/"
        print(url, flush=True)
        if not options.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
