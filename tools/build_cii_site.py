"""Publish the CII research workspace using an explicit asset allowlist."""

import json
import re
import runpy
import shutil
import subprocess
import sys


WEB_ASSETS = (
    "index.html", "cii.css", "app.mjs", "model.mjs", "labels.mjs", "ui.mjs",
    "detail.mjs", "graph.mjs",
)
DOCS = ("MASTER_RESEARCH_REPORT.md", "CASE_STUDIES.md", "schema.md")
REPORTS = ("CHANGELOG.md", "VALIDATION.md")


def build_cii(project, out):
    corpus = project / "cii"
    verification = subprocess.run(
        [sys.executable, "-X", "utf8", str(corpus / "build.py"), "--check"],
        check=False, capture_output=True, encoding="utf-8",
    )
    if verification.returncode:
        raise ValueError(verification.stdout + verification.stderr)

    table_names = runpy.run_path(str(corpus / "build.py"))["TABLES"]
    tables = {
        name: json.loads((corpus / "data" / f"{name}.json").read_bytes())
        for name in table_names
    }
    entity_ids = {r["id"] for rows in tables.values() for r in rows}
    profiles = sorted(
        p.stem for p in (corpus / "docs" / "profiles").glob("*.md")
        if re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9.-]*", p.stem) and p.stem in entity_ids
    )
    files = [(project / "web" / name, name) for name in WEB_ASSETS]
    files.extend((corpus / "data" / name, "data/" + name)
                 for name in ("manifest.json", "graph.json", "graph_extended.json"))
    files.extend((corpus / "data" / f"{name}.csv", f"data/{name}.csv") for name in table_names)
    files.extend((corpus / folder / name, f"{folder}/{name}")
                 for folder, names in (("docs", DOCS), ("reports", REPORTS)) for name in names)
    files.extend((corpus / "docs" / "profiles" / f"{name}.md", f"docs/profiles/{name}.md")
                 for name in profiles)
    for source, route in files:
        destination = out / route
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)

    payload = {"tables": tables, "profiles": profiles}
    (out / "data" / "catalog.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8",
    )
