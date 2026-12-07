"""Validate, build and incrementally import the independent Bks research catalog."""

import argparse
from collections import Counter, defaultdict
from datetime import date
from hashlib import sha256
import json
import os
from pathlib import Path, PurePosixPath
import re
from tempfile import NamedTemporaryFile
import unicodedata
from urllib.parse import urlsplit
from zipfile import BadZipFile, ZipFile


ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "tools/ce-research/catalog.json"
SCHEMAS = CATALOG.parent / "schema"
SHELF = ROOT / "shelf/bks/books.mjs"
ID_PATTERNS = {
    "papers": r"P[0-9]{2,}", "books": r"B[0-9]{3,}", "book_occurrences": r"BO[0-9]{3,}",
    "resources": r"X[0-9]{3,}", "elements": r"E[0-9]{3,}", "timeline": r"T[0-9]{3,}",
    "relations": r"REL[0-9]{3,}", "reading_plans": r"L[0-9]{2,}",
    "search_queries": r"Q[0-9]{3,}", "categories": r"B?C[0-9]{2,}",
}
KEY_FIELDS = {"book_occurrences": "occurrence_id", "reading_plans": "plan_id"}
URL_FIELDS = {"url", "alternate_url", "source_url", "worldcat_search", "search_url",
              "google_scholar", "semantic_scholar"}
STATUSES = {"未标记", "计划阅读", "在读", "已读", "搁置"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"Duplicate JSON property: {key}")
        result[key] = value
    return result


def decode(data):
    return json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique_object)


def encode(data):
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def row_key(table, row):
    key = row[KEY_FIELDS.get(table, "id")]
    return f"{key}:{row['step']}" if table == "reading_plans" else key


def tokens(value):
    return [token.strip() for token in value.split(";") if token.strip()]


def doi_key(value):
    return re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi:)", "", re.sub(r"\s+", "", value), flags=re.I)


def safe_url(value):
    if not value or re.search(r"[\s\x00-\x20\x7f\\]", value):
        return False
    parts = urlsplit(value)
    return parts.scheme in {"http", "https"} and bool(parts.hostname) and parts.username is None and parts.port != 0


def shelf_books():
    source = SHELF.read_text(encoding="utf-8")
    prefix = re.match(r"\s*const\s+BASE\s*=\s*", source)
    require(prefix, "Could not locate Bks BASE")
    books, _ = json.JSONDecoder(object_pairs_hook=unique_object).raw_decode(source, prefix.end())
    return {row["id"]: row for row in books}


def verify_schema(table, rows):
    # The supplied schemas use flat objects with required fields and primitive types.
    # Read their constraints directly so the existing standard-library Pages build can run them.
    schema = decode((SCHEMAS / f"{table}.schema.json").read_bytes())
    item = schema["items"]
    require(type(rows) is list, f"{table}: expected array")
    types = {"string": str, "integer": int, "null": type(None)}
    for index, row in enumerate(rows, 1):
        context = f"{table} row {index}"
        require(type(row) is dict, f"{context}: expected object")
        missing = set(item["required"]) - row.keys()
        extra = row.keys() - item["properties"].keys()
        require(not missing and (item["additionalProperties"] or not extra),
                f"{context}: missing {sorted(missing)}, unexpected {sorted(extra)}")
        for field, value in row.items():
            allowed = item["properties"][field]["type"]
            allowed = [allowed] if isinstance(allowed, str) else allowed
            require(type(value) in [types[t] for t in allowed], f"{context}.{field}: expected {allowed}")
            if field in URL_FIELDS and value:
                require(safe_url(value), f"{context}.{field}: unsafe URL")
        key = row[KEY_FIELDS.get(table, "id")]
        require(re.fullmatch(ID_PATTERNS[table], key), f"{context}: invalid stable ID {key!r}")


def verify(tables, legacy, shelf):
    require(set(tables) == set(ID_PATTERNS), "Catalog tables do not match the data dictionary")
    indexes = {}
    for table, rows in tables.items():
        verify_schema(table, rows)
        index = {row_key(table, row): row for row in rows}
        require(len(index) == len(rows), f"{table}: duplicate stable key")
        indexes[table] = index

    legacy_ids = set()
    for field, pattern in (("base_ids", r"bks-[0-9]+"), ("expansion_ids", r"R[0-9]+")):
        ids = legacy[field]
        require(len(set(ids)) == len(ids) and all(re.fullmatch(pattern, i) for i in ids),
                f"Invalid or duplicate IDs in {field}")
        legacy_ids.update(ids)

    catalog_ids = set().union(*(index.keys() for table, index in indexes.items() if table != "reading_plans"),
                              (row["plan_id"] for row in tables["reading_plans"]))
    endpoints = catalog_ids | legacy_ids | shelf.keys()
    categories = indexes["categories"]
    for row in categories.values():
        kind = "book" if row["id"].startswith("BC") else "paper"
        require(row["entity_type"] == kind and row["name_zh"].strip(), f"{row['id']}: invalid category")
    for table, category_type in (("papers", "paper"), ("books", "book")):
        for row in tables[table]:
            category = categories.get(row["category_id"], {})
            require(category.get("entity_type") == category_type and category["name_zh"] == row["category_zh"],
                    f"{row['id']}: invalid primary category")
            require(row["title"].strip() and row["priority"] in {"S", "A", "B"}, f"{row['id']}: invalid title/priority")
    for table, field in (("papers", "reading_status"), ("books", "reading_status"),
                         ("resources", "status"), ("reading_plans", "reading_status")):
        for row in tables[table]:
            require(row[field] in STATUSES or not row[field], f"{row_key(table, row)}: invalid reading status")

    dois = [doi_key(row["doi"]) for row in tables["papers"] if row["doi"].strip()]
    require(all(dois) and len(set(dois)) == len(dois), "Empty or duplicate normalized paper DOI")
    core = [row["core_order"] for row in tables["papers"] if row["core_order"] is not None]
    require(sorted(core) == list(range(1, len(core) + 1)), "Core orders must be unique and consecutive")

    occurrences = defaultdict(set)
    for row in tables["book_occurrences"]:
        require(row["book_id"] in indexes["books"], f"{row['occurrence_id']}: unknown book")
        occurrences[row["book_id"]].add(row["occurrence_id"])
    for row in tables["books"]:
        ids = tokens(row["occurrence_ids"])
        require(len(set(ids)) == len(ids) and set(ids) == occurrences[row["id"]],
                f"{row['id']}: inconsistent book occurrence references")
        existing = row["existing_book_id"]
        require(not existing or existing in legacy_ids or existing in shelf, f"{row['id']}: unknown original book {existing}")
    for row in tables["timeline"]:
        require(set(tokens(row["related_ids"])) <= endpoints, f"{row['id']}: unknown history reference")
    edges = set()
    for row in tables["relations"]:
        edge = (row["from_id"], row["to_id"], row["relation_type"])
        require(set(edge[:2]) <= endpoints and edge[0] != edge[1] and edge[2].strip(), f"{row['id']}: invalid endpoints/type")
        require(edge not in edges, f"{row['id']}: duplicate relation {edge}")
        edges.add(edge)
    plan_names = {}
    for row in tables["reading_plans"]:
        require(row["step"] > 0 and row["resource_id"] in endpoints, f"{row['plan_id']}: invalid step/resource ID")
        require(row["plan_name"].strip() and row["plan_name"] == plan_names.setdefault(row["plan_id"], row["plan_name"]),
                f"{row['plan_id']}: inconsistent plan name")
    return indexes


def verify_seed(tables, legacy, summary, *, check_snapshot_fields=True):
    counts = {**{name: len(rows) for name, rows in tables.items()},
              "original_base_books": len(legacy["base_ids"]), "original_expansion_books": len(legacy["expansion_ids"])}
    require(counts == summary["counts"], "Initial table counts differ from summary.json")
    require({row["id"] for row in tables["papers"]} == {f"P{i:02}" for i in range(1, 102)},
            "Seed P01–P101 are missing or renumbered")
    if not check_snapshot_fields:
        return
    for table, summary_field, group in (("papers", "paper_by_category", "category_zh"),
                                        ("books", "book_by_category", "category_zh"),
                                        ("resources", "resource_by_category", "category")):
        require(Counter(row[group] for row in tables[table]) == summary[summary_field], f"{table}: summary mismatch")
    require(sum(row["core_order"] is not None for row in tables["papers"]) == summary["core_papers_count"] == 16,
            "Initial core papers do not match summary.json")


def load_catalog(path, shelf):
    catalog = decode(path.read_bytes())
    require(catalog["format"] == 1, "Unknown research catalog format")
    indexes = verify(catalog["tables"], catalog["legacy"], shelf)
    recorded = defaultdict(list)
    revised = False
    for batch in catalog["imports"]:
        for table, keys in batch.get("revisions", {}).items():
            require(set(keys) <= set(recorded[table]), f"{table}: revision has an unknown stable key")
            revised |= bool(keys)
        for table, keys in batch["records"].items():
            recorded[table].extend(keys)
    require(all(Counter(recorded[table]) == Counter(index.keys()) for table, index in indexes.items()),
            "Import log must account for every stable key once")
    seed_rows = {table: [indexes[table][key] for key in catalog["imports"][0]["records"][table]] for table in indexes}
    verify_seed(seed_rows, catalog["legacy"], catalog["seed_summary"], check_snapshot_fields=not revised)
    return catalog


def normalize(value):
    return "".join(c for c in unicodedata.normalize("NFKC", value).casefold() if c.isalnum())


def isbn_key(value):
    code = re.sub(r"[\s-]+", "", value).upper()
    if re.fullmatch(r"[0-9]{9}[0-9X]", code):
        digits = [10 if c == "X" else int(c) for c in code]
        if sum((10 - i) * n for i, n in enumerate(digits)) % 11:
            return ""
        prefix = "978" + code[:9]
        return prefix + str(-sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(prefix)) % 10)
    if re.fullmatch(r"97[89][0-9]{10}", code) and not sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(code)) % 10:
        return code
    return ""


def author_key(value):
    return normalize(re.sub(r"\([^)]*\)|（[^）]*）", "", value))


def shelf_candidates(row, shelf):
    candidates = []
    isbn, title, author = isbn_key(row["isbn_en_raw"]), normalize(row["title"]), author_key(row["authors"])
    for book in shelf.values():
        evidence = []
        if book["id"] == row["existing_book_id"]:
            evidence.append("原包书架 ID")
        if isbn and any(e.get("language") == "en" and isbn_key(e["isbn"]) == isbn for e in book.get("editions", []) if e.get("isbn")):
            evidence.append("英文 ISBN 相同")
        if title and title == normalize(book.get("original", "")) and author and author == author_key(book.get("author", "")):
            evidence.append("英文题名及作者相同")
        if evidence:
            candidates.append({"id": book["id"], "title": book["title"], "evidence": evidence})
    return candidates


def read_batch(path):
    names = set(ID_PATTERNS) | {"original_base_books", "original_expansion_books", "summary"}
    if path.is_dir():
        data = path / "data" if (path / "data").is_dir() else path
        raw = {name: (data / f"{name}.json").read_bytes() for name in names if (data / f"{name}.json").exists()}
        digest = sha256()
        for name, content in sorted(raw.items()):
            digest.update(name.encode() + b":" + sha256(content).digest())
        fingerprint = digest.hexdigest()
    else:
        raw = {}
        with ZipFile(path) as archive:
            for entry in archive.namelist():
                file = PurePosixPath(entry)
                if file.parent.name == "data" and file.suffix == ".json" and file.stem in names:
                    require(file.stem not in raw, f"Duplicate ZIP entry for {file.stem}")
                    raw[file.stem] = archive.read(entry)
        fingerprint = sha256(path.read_bytes()).hexdigest()
    return {name: decode(content) for name, content in raw.items()}, fingerprint


def is_candidate(table, row, other):
    same_title = normalize(row["title"]) == normalize(other["title"])
    author = author_key(row["authors"])
    same_authors = author and author == author_key(other["authors"])
    if table == "books":
        isbn = isbn_key(row["isbn_en_raw"])
        return bool((isbn and isbn == isbn_key(other["isbn_en_raw"])) or
                    (same_title and (same_authors or not row["authors"] or not other["authors"])))
    return bool(same_title and (same_authors or not row["authors"] or not other["authors"]))


def stage(catalog, batch, shelf, keep_distinct, allowed_revisions):
    tables = {table: rows.copy() for table, rows in catalog["tables"].items()}
    added, revisions, unchanged, reviews, links = {}, {}, 0, {}, {}
    for table, rows in tables.items():
        incoming = batch.get(table, [])
        verify_schema(table, incoming)
        positions = {row_key(table, row): index for index, row in enumerate(rows)}
        incoming_keys = [row_key(table, row) for row in incoming]
        require(len(set(incoming_keys)) == len(incoming_keys), f"{table}: duplicate keys within import")
        for key, row in zip(incoming_keys, incoming):
            if key in positions:
                index = positions[key]
                if row == rows[index]:
                    unchanged += 1
                    continue
                require(key in allowed_revisions, f"{table} {key}: stable key already has different fields; review before --revise")
                rows[index] = row
                revisions.setdefault(table, []).append(key)
            else:
                rows.append(row)
                added.setdefault(table, []).append(key)
            if table in {"papers", "books"}:
                candidates = [other["id"] for other in rows if other["id"] != key and is_candidate(table, row, other)]
                if candidates:
                    reviews[key] = candidates
            if table == "books":
                matches = shelf_candidates(row, shelf)
                if matches or row["existing_book_id"]:
                    links[key] = {"supplied_id": row["existing_book_id"], "candidates": matches}
    verify(tables, catalog["legacy"], shelf)
    # A replay can carry the same review options and still be an idempotent no-op.
    if added or revisions:
        require(set(keep_distinct) <= reviews.keys(), "--keep-distinct must name imported IDs with review candidates")
    return tables, added, revisions, unchanged, reviews, links


def save_catalog(path, expected, catalog):
    data = encode(catalog)
    lock = path.with_suffix(".lock")
    with lock.open("x", encoding="utf-8"):
        pass
    temp = None
    try:
        current = path.read_bytes() if path.exists() else None
        require(current == expected, "Another import changed the catalog. Run the preview again.")
        with NamedTemporaryFile(dir=path.parent, delete=False) as file:
            temp = Path(file.name)
            file.write(data)
        os.replace(temp, path)
    finally:
        lock.unlink()
        if temp is not None:
            temp.unlink(missing_ok=True)


def build_research(destination):
    shelf = shelf_books()
    catalog = load_catalog(CATALOG, shelf)
    tables = catalog["tables"]
    ids = {r["existing_book_id"] for r in tables["books"]}
    ids.update(value for r in tables["relations"] for value in (r["from_id"], r["to_id"]))
    ids.update(value for r in tables["timeline"] for value in tokens(r["related_ids"]))
    ids.update(r["resource_id"] for r in tables["reading_plans"])
    catalog["shelf_links"] = links = {}
    for row in tables["books"]:
        matches = shelf_candidates(row, shelf)
        if matches or row["existing_book_id"]:
            links[row["id"]] = matches
    catalog["shelf_titles"] = {id_: shelf[id_]["title"] for id_ in sorted(ids & shelf.keys())}
    del catalog["legacy"]
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(encode(catalog))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", nargs="?", type=Path, help="ZIP or directory of research JSON tables")
    parser.add_argument("--initialize", action="store_true", help="Initialize from the complete v1.0 seed once")
    parser.add_argument("--catalog", type=Path, default=CATALOG, help="Catalog path, useful for testing imports")
    parser.add_argument("--source", help="Provenance label for this batch")
    parser.add_argument("--date", type=date.fromisoformat, default=date.today())
    parser.add_argument("--revise", action="append", default=[], metavar="ID", help="Revise a reviewed stable key, including PLAN:STEP keys")
    parser.add_argument("--keep-distinct", action="append", default=[], metavar="ID", help="Keep a reviewed duplicate candidate as a separate work/edition")
    parser.add_argument("--apply", action="store_true", help="Write the validated batch atomically")
    args = parser.parse_args()
    try:
        shelf = shelf_books()
        if args.input is None:
            catalog = load_catalog(args.catalog, shelf)
            print(json.dumps({k: len(v) for k, v in catalog["tables"].items()}, ensure_ascii=False))
            return
        batch, fingerprint = read_batch(args.input)
        require(set(batch) & ID_PATTERNS.keys(), "No research JSON tables found")
        expected = args.catalog.read_bytes() if args.catalog.exists() else None
        revisions = {}
        if args.initialize:
            require(expected is None, "Catalog already exists. Use an incremental import.")
            summary = batch["summary"]
            legacy = {"base_ids": [r["id"] for r in batch["original_base_books"]],
                      "expansion_ids": [r["编号"] for r in batch["original_expansion_books"]]}
            tables = {table: batch[table] for table in ID_PATTERNS}
            verify(tables, legacy, shelf)
            verify_seed(tables, legacy, summary)
            catalog = {"format": 1, "seed_summary": summary, "legacy": legacy, "tables": tables, "imports": []}
            added = {table: [row_key(table, row) for row in rows] for table, rows in tables.items()}
            unchanged, reviews, links = 0, {}, {}
        else:
            catalog = load_catalog(args.catalog, shelf)
            catalog["tables"], added, revisions, unchanged, reviews, links = stage(
                catalog, batch, shelf, args.keep_distinct, args.revise)
        waiting = reviews.keys() - set(args.keep_distinct)
        print(json.dumps({"added": {k: len(v) for k, v in added.items()}, "revised": revisions, "unchanged": unchanged,
                          "duplicate_candidates": reviews, "shelf_references": links}, ensure_ascii=False, indent=2))
        require(not waiting, f"Manual review required: {', '.join(sorted(waiting))}")
        if args.apply and (added or revisions):
            require(args.source and args.source.strip(), "--source is required to apply an import")
            catalog["imports"].append({"date": args.date.isoformat(), "source": args.source.strip(), "sha256": fingerprint,
                                       "records": added, "revisions": revisions,
                                       "reviewed_distinct": sorted(set(args.keep_distinct))})
            save_catalog(args.catalog, expected, catalog)
    except (ValueError, KeyError, OSError, BadZipFile) as error:
        parser.exit(1, f"Research data: {error}\n")


if __name__ == "__main__":
    main()
