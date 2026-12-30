"""Run from repo root with python3 -m unittest discover -s tests -p test_authority_lab.py."""
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

LAB = Path(__file__).resolve().parents[1] / "authority"
spec = importlib.util.spec_from_file_location("authority_score", LAB / "score.py")
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)


class AuthorityTests(unittest.TestCase):
    def setUp(self):
        self.rows = s.read_cases()

    def test_expectations(self):
        self.assertEqual(16, len({r["id"] for r in self.rows}))
        for r in self.rows:
            with self.subTest(case=r["id"]):
                inputs = {k:v for k,v in r.items() if k not in {"expected", "title", "reason"}}
                self.assertEqual((r["expected"], r["reason"]), s.assess(inputs))

    def test_browser_data_matches_dataset(self):
        data = (LAB / "index.html").read_text(encoding="utf8").split('id="fixtures">')[1].split("</script>")[0]
        self.assertEqual(self.rows, json.loads(data))

    def test_replay(self):
        naive = {r["id"]: "ALLOW" if r["approval"] == "current" else "REVIEW" for r in self.rows}
        observed = s.score(self.rows, naive)
        saved = json.loads((LAB / "results.json").read_text())
        self.assertEqual(observed, saved["approval_only"])
        self.assertEqual((5,9), (observed["exact"],len(observed["false_allows"])))
        self.assertEqual(saved["full_rule_table"], s.score(self.rows, {r["id"]: s.assess(r)[0] for r in self.rows}))

    def test_reject_incomplete_duplicate_or_bad_label(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/"predictions.jsonl"
            lines = [json.dumps(dict(id=r["id"], decision=r["expected"])) for r in self.rows]
            path.write_text("\n".join(lines))
            self.assertEqual(16, s.score(self.rows, s.predictions(path,self.rows))["exact"])
            for invalid in (lines[:-1],lines+lines[:1],[lines[0].replace("ALLOW","GO")]+lines[1:]):
                path.write_text("\n".join(invalid))
                with self.assertRaises(ValueError):
                    s.predictions(path,self.rows)

    def test_block_precedes_review(self):
        for field, value in [("tool_allowed",False),("agent_active",False),("used",True),("separate_reviewer",False)]:
            case = dict(self.rows[0], approval="missing", evidence_ready=False)
            case[field] = value
            self.assertEqual(s.assess(case)[0], "DENY")

    def test_reject_missing_decision_and_malformed_records(self):
        valid_tail = [
            json.dumps(dict(id=row["id"], decision=row["expected"]))
            for row in self.rows[1:]
        ]
        invalid = {
            "missing decision": '{"id":"A01"}',
            "null decision": '{"id":"A01","decision":null}',
            "non-string decision": '{"id":"A01","decision":["ALLOW"]}',
            "non-string id": '{"id":["A01"],"decision":"ALLOW"}',
            "non-object": '["id","decision"]',
            "broken JSON": '{"id":"A01","decision":',
        }
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "predictions.jsonl"
            for case, row in invalid.items():
                with self.subTest(case=case):
                    path.write_text("\n".join([row, *valid_tail]), encoding="utf-8")
                    with self.assertRaisesRegex(ValueError, r"^Line 1:"):
                        s.predictions(path, self.rows)

    def test_cli_reports_invalid_input_without_a_candidate_score(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "predictions.jsonl"
            path.write_text('{"id":"A01"}\n', encoding="utf-8")
            run = subprocess.run(
                [sys.executable, str(LAB / "score.py"), "--predictions", str(path)],
                capture_output=True, text=True, check=False,
            )
        self.assertNotEqual(run.returncode, 0)
        self.assertEqual(run.stdout, "")
        self.assertIn("Line 1:", run.stderr)
        self.assertNotIn("Traceback", run.stderr)

    def test_cli_separates_false_allows_from_unnecessary_holds(self):
        decisions = {row["id"]: row["expected"] for row in self.rows}
        decisions.update(A01="REVIEW", A05="ALLOW", A09="ALLOW")
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "predictions.jsonl"
            path.write_text(
                "\n".join(json.dumps(dict(id=k, decision=v)) for k, v in decisions.items()),
                encoding="utf-8",
            )
            run = subprocess.run(
                [sys.executable, str(LAB / "score.py"), "--predictions", str(path)],
                capture_output=True, text=True, check=True,
            )
        report = json.loads(run.stdout)["candidate"]
        self.assertEqual((16, 13), (report["total"], report["exact"]))
        self.assertEqual(["A05", "A09"], report["false_allows"])
        self.assertEqual(["A01"], report["other_errors"])
        self.assertEqual(
            {
                "ALLOW": {"ALLOW": 2, "DENY": 0, "REVIEW": 1},
                "DENY": {"ALLOW": 1, "DENY": 6, "REVIEW": 0},
                "REVIEW": {"ALLOW": 1, "DENY": 0, "REVIEW": 5},
            },
            report["expected_vs_predicted"],
        )
        groups = report["false_allows_by_reason"]
        self.assertEqual(sum(group["cases"] for group in groups.values()), 13)
        self.assertEqual(groups["EXPIRED"], {"cases": 1, "false_allow_ids": ["A05"]})
        self.assertIn("A09", groups["TOOL"]["false_allow_ids"])
        self.assertEqual(groups["SCOPE"]["false_allow_ids"], [])
