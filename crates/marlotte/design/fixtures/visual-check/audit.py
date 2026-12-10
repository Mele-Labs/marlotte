"""Scores every reference in a theme against the native component, through the Design Lab's own Compare.

    python3 -I audit.py [--theme midnight] [--out DIR]

Builds the `design-lab` example once, then opens it per reference in the manifest with that component, state and
theme, presses Compare and reads the score it writes. Prints one row per reference: the layout-and-colour score,
how many text boxes were masked and how many of them differ in ink, and how many regions differ. Writes the rows
as `audit-THEME.json` in DIR, beside the native captures and difference images Compare leaves there.
"""

import argparse
import json
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
CRATE = HERE.parents[2]
ROOT = CRATE.parents[1]
MANIFEST = CRATE / "design" / "reference" / "rendered" / "manifest.json"
LAB = ROOT / "target" / "debug" / "examples" / "design-lab"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--theme", default="midnight")
    parser.add_argument("--out", default=str(ROOT / "target" / "design-lab"))
    args = parser.parse_args()
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    subprocess.run(["cargo", "build", "-q", "-p", "marlotte", "--example", "design-lab"], cwd=ROOT, check=True)
    references = [r for r in json.loads(MANIFEST.read_text())["references"] if r["theme"] == args.theme]
    rows = []
    for reference in references:
        report = out / f"audit-{reference['id']}.json"
        report.unlink(missing_ok=True)
        command = [str(LAB), "--component", reference["component"], "--state", reference["state"],
                   "--theme", args.theme, "--compare", "--report", str(report)]
        if reference.get("character_art") is False:
            command += ["--character-art", "off"]
        if reference["component"] == "crew-avatar":
            command += ["--crew", "a"]
        if reference["component"] == "illustration-slot":
            command += ["--illustration"]
        subprocess.run(command, cwd=ROOT, check=True, capture_output=True)
        score = json.loads(report.read_text())
        rows.append({"reference": reference["id"], **score})

    width = max(len(row["reference"]) for row in rows)
    print(f"{'reference':<{width}}  layout+colour  text boxes  ink differs  regions")
    for row in rows:
        if "error" in row:
            print(f"{row['reference']:<{width}}  {row['error']}")
            continue
        print(f"{row['reference']:<{width}}  {row['score']:>12.1f}%  {row['text']['boxes']:>10}  "
              f"{len(row['text']['ink_differs']):>11}  {len(row['regions']):>7}")
    (out / f"audit-{args.theme}.json").write_text(json.dumps(rows, indent=2) + "\n")
    return 1 if any("error" in row for row in rows) else 0


if __name__ == "__main__":
    sys.exit(main())
