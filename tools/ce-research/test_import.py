"""Regression tests for the research catalog's stable IDs and import transaction."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import ce_research as research


class Imports(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.path = root / "catalog.json"
        self.seed = research.CATALOG.read_bytes()
        self.path.write_bytes(self.seed)
        self.batch = root / "batch"
        self.batch.mkdir()
        self.shelf = research.shelf_books()
        self.catalog = research.load_catalog(self.path, self.shelf)

    def write(self, table, *rows):
        (self.batch / f"{table}.json").write_bytes(research.encode(rows))

    def command(self, *args):
        return subprocess.run([sys.executable, "-X", "utf8", str(TOOLS / "ce_research.py"), str(self.batch),
                               "--catalog", str(self.path), "--source", "synthetic test", *args],
                              capture_output=True, encoding="utf-8", check=False)

    def test_dry_run_apply_and_repeat(self):
        paper = dict(self.catalog["tables"]["papers"][0], id="P102", title="Synthetic new entry",
                     doi="", url="", core_order=None)
        self.write("papers", paper)
        self.write("relations", {"id": "REL131", "from_id": "P102", "to_id": "R081",
                                 "relation_type": "related_topic", "reason": "Synthetic", "provenance": "Test"})
        result = self.command()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.path.read_bytes(), self.seed)
        result = self.command("--apply")
        self.assertEqual(result.returncode, 0, result.stderr)
        saved = self.path.read_bytes()
        catalog = research.load_catalog(self.path, self.shelf)
        self.assertEqual(catalog["tables"]["papers"][-1], paper)
        self.assertEqual(catalog["imports"][-1]["records"], {"papers": ["P102"], "relations": ["REL131"]})
        repeat = self.command("--apply")
        self.assertEqual(json.loads(repeat.stdout)["unchanged"], 2)
        self.assertEqual(self.path.read_bytes(), saved)

    def test_schema_url_reference_and_doi_fail_atomically(self):
        first = self.catalog["tables"]["papers"][0]
        paper = dict(first, id="P102", title="Synthetic new entry", doi="", url="", core_order=None)
        for changed, expected in (({"year": True}, "expected"), ({"url": "javascript:alert(1)"}, "unsafe URL"),
                                  ({"category_id": "C99"}, "invalid primary category"),
                                  ({"doi": f"https://doi.org/ {first['doi']}"}, "duplicate normalized paper DOI")):
            with self.subTest(changed=changed):
                self.write("papers", dict(paper, **changed))
                result = self.command("--apply")
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(expected, result.stderr)
                self.assertEqual(self.path.read_bytes(), self.seed)

    def test_preserve_occurrence_and_review_a_book_collision(self):
        original = self.catalog["tables"]["books"][0]
        occurrence = dict(self.catalog["tables"]["book_occurrences"][0], occurrence_id="BO104", round="04")
        self.write("book_occurrences", occurrence)
        self.write("books", dict(original, occurrence_ids=original["occurrence_ids"] + ";BO104"))
        self.assertIn("stable key already has different fields", self.command("--apply").stderr)
        revised = self.command("--revise", "B001", "--apply")
        self.assertEqual(revised.returncode, 0, revised.stderr)
        catalog = research.load_catalog(self.path, self.shelf)
        self.assertEqual(catalog["imports"][-1]["revisions"], {"books": ["B001"]})
        self.assertEqual(catalog["tables"]["book_occurrences"][-1], occurrence)

        (self.batch / "book_occurrences.json").unlink()
        self.write("books", dict(original, id="B102", occurrence_ids="", year_raw="Synthetic other edition"))
        result = self.command("--apply")
        self.assertIn("Manual review required: B102", result.stderr)
        self.assertEqual(json.loads(result.stdout)["duplicate_candidates"], {"B102": ["B001"]})
        self.assertIn("bks-140", result.stdout)
        reviewed = self.command("--keep-distinct", "B102", "--apply")
        self.assertEqual(reviewed.returncode, 0, reviewed.stderr)

    def test_concurrent_edit_does_not_overwrite_and_releases_lock(self):
        with self.assertRaisesRegex(ValueError, "Another import changed"):
            research.save_catalog(self.path, b"old content", self.catalog)
        self.assertEqual(self.path.read_bytes(), self.seed)
        self.assertFalse(self.path.with_suffix(".lock").exists())


if __name__ == "__main__":
    unittest.main()
