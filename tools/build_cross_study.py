"""Compile direct, bidirectional links from catalog identifiers and reading themes."""
import json
from collections import defaultdict
from itertools import combinations
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "shelf/bks"
SECTIONS = ("civilizations", "psychology", "physics-math")


def compile_links():
    nodes = {}
    shelves = defaultdict(list)
    persons = defaultdict(list)
    edges = {}

    def add(section, id_, kind, title, shelf=None, person=None):
        key = f"{section}:{id_}"
        nodes[key] = [kind, title]
        if shelf:
            shelves[shelf].append(key)
        if person:
            persons[person.casefold()].append(key)

    for n, section in enumerate(SECTIONS):
        raw = (ROOT / section / "data.mjs").read_text(encoding="utf-8")
        data = json.loads(raw.removeprefix("export const DATA = ").strip().removesuffix(";"))
        if n < 2:
            for r in data["items"]:
                title = r["title"]
                if r["type"] == "T":
                    title = r["badge"] + " · " + title
                add(n, r["id"], r["type"], title, r.get("shelf"), r["en"] if r["type"] == "H" else None)
            for key, title in data["external"].items():
                add(n, key, "B", title, key)
        else:
            titles = {}
            for r in data["books"] + data["papers"]:
                titles[r["id"]] = r["title_zh"]
                add(n, r["id"], r["id"][3], r["title_zh"], r.get("shelf_id"))
            for r in data["people"]:
                add(n, r["id"], "H", r["name_zh"], person=r["name_en"])
            for r in data["concepts"]:
                add(n, r["id"], "C", r["concept_zh"])
            for r in data["interdisciplinary"]:
                add(n, r["id"], "X", r["title"])
            for r in data["routes"]:
                add(n, r["route_id"], "R", r["route_zh"])
            for r in data["timeline"]:
                year = str(r["year"])
                title = r.get("zh") or titles[r["related_id"]]
                add(n, r["id"], "T", ("公元前"+year[1:] if year.startswith("-") else year)+"年 · "+title)

    def connect(keys, reason):
        for a, b in combinations(sorted(keys), 2):
            if a[0] != b[0]:
                edges.setdefault((a, b), reason)

    for values in shelves.values():
        connect(values, "同一部书")
    for values in persons.values():
        connect(values, "同一人物")
    for line in (ROOT / "ui/cross-topics.txt").read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        reason, *groups = line.split("|")
        if len(groups) != 3:
            raise ValueError(line)
        keys = [f"{n}:{code}" for n, group in enumerate(groups) for code in group.split()]
        for key in keys:
            if key not in nodes:
                raise ValueError((key, line))
        connect(keys, reason)
    active = {key for pair in edges for key in pair}
    return {"nodes": {k: v for k, v in nodes.items() if k in active},
            "links": [[a, b, r] for (a, b), r in edges.items()]}


def cross_module():
    template = (ROOT / "ui/cross-study.mjs").read_text(encoding="utf-8")
    return template.replace("/* cross-study-data */ null", json.dumps(compile_links(), ensure_ascii=False, separators=(",", ":")), 1)
