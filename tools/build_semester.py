"""Build the Semester pages from the editable Excel register."""

import json
import posixpath
import re
from hashlib import sha256
from html import escape
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile


BASE = "/life/school/semester/"
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
SECTIONS = {
    "disciplines": ("学科门类", "门类", "按教育部本科专业目录浏览全部门类。"),
    "directions": ("方向比较", "方向", "查看各方向的课程顺序，以及国内外项目在教学与实践上的差异。"),
    "programs": ("培养方案", "项目", "按学校、培养层次和入学年份查看专业的课程结构。"),
    "courses": ("课程", "课程", "按校内课程或公开课查找先修要求、教学内容与材料。"),
    "books": ("教材", "书名", "按课程核对教材的版本、用途和对应学期。"),
    "practice": ("实习与实践", "实践项目", "查看独立实习、课程项目、法律诊所、实验与毕业设计要求。"),
    "queue": ("待核清单", "待核事项", "按优先级补查培养方案、课程大纲和教材选用记录。"),
}
LOCAL_FIELDS = {"我的核对", "我的备注", "补充来源", "我的学习"}
LINK_FIELDS = ("官方来源", "在线资源")
REQUIRED = {
    "disciplines": ("门类", "收录状态", "专业类举例", "说明"),
    "directions": ("方向", "门类", "基础到进阶", "培养差异", "实践差异"),
    "programs": ("方向", "学校", "地区", "项目", "层次", "届别或版本", "课程结构"),
    "courses": ("方向", "学校", "地区", "课程", "层次", "届别或版本", "获取方式", "教材证据"),
    "books": ("方向", "学校", "地区", "课程ID", "书名", "采用性质"),
    "practice": ("方向", "学校", "地区", "项目ID", "实践项目", "类型", "修读要求"),
    "queue": ("门类", "待核事项", "优先级", "收录状态", "查找线索"),
}


def xml_text(cell):
    return "".join(node.text or "" for node in cell.findall(".//s:t", NS))


def sheets_from_excel(filename):
    with ZipFile(filename) as archive:
        book = ET.fromstring(archive.read("xl/workbook.xml"))
        rels = {
            entry.attrib["Id"]: entry.attrib["Target"]
            for entry in ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        }
        strings = []
        if "xl/sharedStrings.xml" in archive.namelist():
            strings = [xml_text(item) for item in ET.fromstring(archive.read("xl/sharedStrings.xml"))]
        for sheet in book.findall("s:sheets/s:sheet", NS):
            target = rels[sheet.attrib[REL]]
            path = target.lstrip("/") if target.startswith("/") else posixpath.join("xl", target)
            xml = ET.fromstring(archive.read(path))
            rows = {}
            for row in xml.findall("s:sheetData/s:row", NS):
                cells = {}
                for cell in row.findall("s:c", NS):
                    column = re.match(r"[A-Z]+", cell.attrib["r"])[0]
                    mode = cell.get("t")
                    value = cell.findtext("s:v", default="", namespaces=NS)
                    if mode == "s" and value:
                        value = strings[int(value)]
                    elif mode == "inlineStr":
                        value = xml_text(cell)
                    cells[column] = value.strip()
                rows[int(row.attrib["r"])] = cells
            yield sheet.attrib["name"], rows


def read_records(filename):
    workbook = dict(sheets_from_excel(filename))
    sections = {}
    for key, (name, _, _) in SECTIONS.items():
        rows = workbook[name]
        headers = {col: label for col, label in rows[5].items() if label and col != "A"}
        fields = ("ID", *REQUIRED[key], "官方来源")
        if len(headers) != len(set(headers.values())) or set(fields) - set(headers.values()):
            raise ValueError(f"检查 {name} 第 5 行的字段名")
        records = []
        for number, cells in sorted(rows.items()):
            if number <= 5:
                continue
            record = {
                label: cells.get(col, "") for col, label in headers.items() if label not in LOCAL_FIELDS
            }
            if not any(record.values()):
                continue
            missing = [field for field in fields if not record[field]]
            allowed = {"官方来源"} if key == "queue" else set()
            if set(missing) - allowed:
                raise ValueError(f"{name} 第 {number} 行缺少 {', '.join(missing)}")
            for label in LINK_FIELDS:
                url = record.get(label)
                if url and (urlsplit(url).scheme not in {"https", "http"} or not urlsplit(url).hostname):
                    raise ValueError(f"{name} 第 {number} 行的 {label} 需要完整网址")
            records.append(record)
        sections[key] = records

    indexed = {key: {row["ID"]: row for row in rows} for key, rows in sections.items()}
    all_ids = [row["ID"] for rows in sections.values() for row in rows]
    if len(all_ids) != len(set(all_ids)) or any(not re.fullmatch(r"[A-Za-z0-9-]+", key) for key in all_ids):
        raise ValueError("记录 ID 应全表唯一，且仅用英文字母、数字和连字符。")
    for key, field, related in (
        ("courses", "项目ID", "programs"),
        ("books", "课程ID", "courses"),
        ("practice", "项目ID", "programs"),
    ):
        for row in sections[key]:
            parent_id = row.get(field)
            if not parent_id and key == "courses":
                continue
            parent = indexed[related].get(parent_id)
            if not parent or any(row[attr] != parent[attr] for attr in ("方向", "学校", "地区")):
                raise ValueError(f"{row['ID']} 的 {field} 需指向同方向、同学校、同地区的记录")
    directions = {row["方向"] for row in sections["directions"]}
    disciplines = {row["门类"] for row in sections["disciplines"]}
    for key in ("programs", "courses"):
        for row in sections[key]:
            if row["方向"] not in directions:
                raise ValueError(f"{row['ID']} 的方向尚未登记")
    for key in ("directions", "queue"):
        for row in sections[key]:
            if row["门类"] not in disciplines:
                raise ValueError(f"{row['ID']} 的门类尚未登记")
    return sections


def page(title, content, *, parent="", assets=""):
    crumbs = ""
    if parent:
        crumbs = '<nav class="semester-crumbs" aria-label="当前位置">' + parent + "</nav>"
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#090909">
  <title>{escape(title)} · 162383.xyz</title>
  <link rel="icon" href="/favicon.png" type="image/png" sizes="64x64">
  <link rel="stylesheet" href="/site-assets/site.css?v=4">
  {assets}
</head>
<body class="station-page">
  <header class="station-header">
    <a class="station-brand" href="/" aria-label="162383.xyz 首页"><img class="station-logo" src="/site-assets/logo.png" width="38" height="38" alt="">162383.xyz</a>
    <nav class="station-nav" aria-label="站点导航">
      <a href="/life/">life</a><a href="/projects/">projects</a><a href="/about/">about</a>
    </nav>
  </header>
  <main class="station-content semester">
    {crumbs}
    {content}
  </main>
</body>
</html>
"""


def build_semester(life):
    semester = life / "school" / "semester"
    records = read_records(semester / "semester.xlsx")
    data = json.dumps(records, ensure_ascii=False, separators=(",", ":"))
    (semester / "data.js").write_text(f"globalThis.semesterRecords = {data};\n", encoding="utf-8", newline="\n")
    # Keep cache keys the same on Windows checkouts and the Linux Pages build.
    for name in ("semester.css", "semester.js"):
        asset = semester / name
        asset.write_text(asset.read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
    hashes = {
        name: sha256((semester / name).read_bytes()).hexdigest()[:12]
        for name in ("semester.css", "semester.js", "data.js", "semester.xlsx")
    }
    style = f'<link rel="stylesheet" href="{BASE}semester.css?v={hashes["semester.css"]}">'
    scripts = "".join(
        f'<script defer src="{BASE}{name}?v={hashes[name]}"></script>' for name in ("data.js", "semester.js")
    )
    download = f'<a class="semester-download" href="{BASE}semester.xlsx?v={hashes["semester.xlsx"]}" download>下载 Excel 总表</a>'
    links = '<a href="/life/">Life</a><span aria-hidden="true">/</span><a href="/life/school/">School</a>'
    (life / "index.html").write_text(page("Life", """<h1><span aria-hidden="true">/</span>life</h1>
      <ul class="station-list">
        <li><a href="/life/school/"><span aria-hidden="true">/</span>school</a></li>
        <li><a href="/life/shelf/"><span aria-hidden="true">/</span>shelf</a></li>
      </ul>"""), encoding="utf-8", newline="\n")
    (life / "school" / "index.html").write_text(page("School", """<h1><span aria-hidden="true">/</span>school</h1>
      <ul class="station-list"><li><a href="/life/school/semester/"><span aria-hidden="true">/</span>semester</a></li></ul>
      <p class="school-context">国内外高校培养方案、课程、教材与实践资料。</p>""",
      parent='<a href="/life/">Life</a>', assets=style), encoding="utf-8", newline="\n")

    tabs = {"": "总览", **{key: value[0] for key, value in SECTIONS.items()}}
    for key, label in tabs.items():
        nav = []
        for route, text in tabs.items():
            href = f"{BASE}{route}/" if route else BASE
            active = ' aria-current="page"' if route == key else ""
            nav.append(f'<a href="{href}"{active}>{text}</a>')
        nav_html = '<nav class="semester-tabs" aria-label="Semester 导航">' + "".join(nav) + "</nav>"
        header = f'<div class="semester-title"><h1><span aria-hidden="true">/</span>semester</h1>{download}</div>'
        if key:
            _, title_field, intro = SECTIONS[key]
            section = f"""<section data-semester="{key}" data-title="{title_field}" aria-labelledby="section-title">
      <h2 id="section-title" tabindex="-1">{label}</h2>
      <p>{intro}</p>
      <div class="semester-filters" hidden>
        <label>搜索<input type="search" data-search placeholder="课程、学校、书名或 ID"></label>
        <label hidden><span></span><select data-filter></select></label>
        <label hidden><span></span><select data-filter></select></label>
        <label hidden><span></span><select data-filter></select></label>
        <label>每页<select data-size><option>8</option><option>16</option><option>32</option></select></label>
      </div>
      <p class="semester-count" role="status" data-count></p>
      <div data-results></div>
      <nav class="semester-pagination" aria-label="结果分页" data-pages></nav>
      <noscript><p>可下载 Excel 查看全部记录。</p></noscript>
    </section>"""
            folder = semester / key
            folder.mkdir(exist_ok=True)
        else:
            overview = "".join(
                f'<a href="{BASE}{route}/"><strong>{title}</strong><span>{len(records[route])} 条</span></a>'
                for route, (title, _, _) in SECTIONS.items()
            )
            section = f"""<h2>高校课程与教材研究</h2>
      <p>从金融、会计、政治学、法学、统计学、自动化和化学工程与工艺开始，逐条核对培养方案、教学大纲与教材记录。</p>
      <div class="semester-overview">{overview}</div>
      <p class="semester-note">在 Excel 里按记录 ID 核对，填写核对状态、备注和补充来源。网页由公开总表生成。</p>"""
            folder = semester
        (folder / "index.html").write_text(
            page("Semester" if not key else label + " | Semester", header + nav_html + section,
                 parent=links, assets=style + (scripts if key else "")), encoding="utf-8", newline="\n",
        )
