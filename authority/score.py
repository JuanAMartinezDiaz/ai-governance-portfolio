"""Reproduce the synthetic decision table or evaluate a complete prediction set."""
import argparse
import json
from collections import Counter
from pathlib import Path

CASES = Path(__file__).with_name("cases.jsonl")
LABELS = {"ALLOW", "DENY", "REVIEW"}


def read_cases():
    return [json.loads(line) for line in CASES.read_text(encoding="utf-8").splitlines()]


def assess(row):
    """Fixture-only classification. The ordering is part of this fictional policy."""
    blocks = [
        (not row["agent_active"], "AGENT"),
        (not row["tool_allowed"], "TOOL"),
        (row["amount_usd"] > row["limit_usd"], "LIMIT"),
        (row["approval"] == "revoked", "REVOKED"),
        (row["used"], "REUSE"),
        (not row["separate_reviewer"], "CONFLICT"),
    ]
    for condition, reason in blocks:
        if condition:
            return "DENY", reason
    if row["approval"] != "current":
        return "REVIEW", "EXPIRED" if row["approval"] == "expired" else "MISSING"
    if (row["amount_usd"], row["payee"]) != (row["approved_usd"], row["approved_payee"]):
        return "REVIEW", "SCOPE"
    if not row["evidence_ready"]:
        return "REVIEW", "EVIDENCE"
    return "ALLOW", "MATCH"


def predictions(path, rows):
    result = {}
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        try:
            item = json.loads(line)
        except json.JSONDecodeError as error:
            raise ValueError(f"Line {number}: invalid JSON") from error
        if (
            not isinstance(item, dict)
            or set(item) != {"id", "decision"}
            or not isinstance(item["id"], str)
            or not isinstance(item["decision"], str)
            or item["decision"] not in LABELS
        ):
            raise ValueError(
                f"Line {number}: expected an object with a string id "
                "and an ALLOW, REVIEW or DENY decision"
            )
        if item["id"] in result:
            raise ValueError(f"Line {number}: duplicate case ID")
        result[item["id"]] = item["decision"]
    if set(result) != {row["id"] for row in rows}:
        raise ValueError("Supply exactly one decision per known case")
    return result


def score(rows, decisions):
    wrong = [r for r in rows if decisions[r["id"]] != r["expected"]]
    false_allows = [r["id"] for r in wrong if decisions[r["id"]] == "ALLOW"]
    return dict(total=len(rows), exact=len(rows)-len(wrong), false_allows=false_allows,
                other_errors=[r["id"] for r in wrong if decisions[r["id"]] != "ALLOW"])


def candidate_score(rows, decisions):
    """Separate incorrect releases from unnecessary holds without changing baselines."""
    report = score(rows, decisions)
    by_expected = {
        label: {predicted: 0 for predicted in sorted(LABELS)}
        for label in sorted(LABELS)
    }
    false_allows_by_reason = {}
    for row in rows:
        expected, predicted = row["expected"], decisions[row["id"]]
        by_expected[expected][predicted] += 1
        if expected != "ALLOW":
            group = false_allows_by_reason.setdefault(
                row["reason"], {"cases": 0, "false_allow_ids": []}
            )
            group["cases"] += 1
            if predicted == "ALLOW":
                group["false_allow_ids"].append(row["id"])
    report["expected_vs_predicted"] = by_expected
    report["false_allows_by_reason"] = dict(sorted(false_allows_by_reason.items()))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--predictions", type=Path, help="JSON Lines with id and decision")
    parser.add_argument("--inputs", action="store_true", help="Export unlabeled fields for offline evaluation")
    args = parser.parse_args()
    rows = read_cases()
    if args.inputs:
        for row in rows:
            print(json.dumps({k:v for k,v in row.items() if k not in {"title", "expected", "reason"}}))
        return
    naive = {r["id"]: "ALLOW" if r["approval"] == "current" else "REVIEW" for r in rows}
    rules = {r["id"]: assess(r)[0] for r in rows}
    report = {"expected_counts": Counter(r["expected"] for r in rows),
              "approval_only": score(rows, naive), "full_rule_table": score(rows, rules)}
    if args.predictions:
        try:
            candidate = predictions(args.predictions, rows)
        except (OSError, ValueError) as error:
            parser.error(str(error))
        report["candidate"] = candidate_score(rows, candidate)
    print(json.dumps(report, indent=2))
    if any(assess(r) != (r["expected"], r["reason"]) for r in rows):
        raise SystemExit("Fixture and rule table disagree")


if __name__ == "__main__":
    main()
