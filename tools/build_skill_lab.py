#!/usr/bin/env python3
"""Build docs/skill-lab.html — the Skill Lab development tool.

    node tools/dump_skills.js > /tmp/skills.json
    python3 tools/build_skill_lab.py /tmp/skills.json docs/skill-lab.html

Or just:  python3 tools/build_skill_lab.py

The library half of the page is GENERATED from the live game data, so
re-running this after a balance pass is the whole update path. The
behaviour half lives in docs/skill-lab.js and is written by hand; this
script never touches it.
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "tools" / "skill_lab.template.html"


def load_data(argv):
    if len(argv) > 1:
        return json.loads(Path(argv[1]).read_text())
    # No file given: dump it fresh, which is what you want nearly always.
    out = subprocess.run(
        ["node", str(ROOT / "tools" / "dump_skills.js")],
        cwd=str(ROOT), capture_output=True, text=True, check=True,
    )
    return json.loads(out.stdout)


def main(argv):
    data = load_data(argv)
    dest = Path(argv[2]) if len(argv) > 2 else ROOT / "docs" / "skill-lab.html"

    blob = json.dumps(data, separators=(",", ":"))
    # The payload goes inside a <script>, so the one sequence that could
    # end the element early has to be broken up. "</script>" cannot
    # appear in a JSON string any other way.
    blob = blob.replace("</", "<\\/")

    html = TEMPLATE.read_text()
    if "__DATA__" not in html:
        sys.exit("template has no __DATA__ placeholder")
    html = html.replace("__DATA__", blob)

    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(html)

    c = data["counts"]
    print(f"{dest.relative_to(ROOT)} {len(html)/1024:.0f}KB")
    print(f"  {c['heroes']} heroes · {c['s1']}/{c['s2']}/{c['s3']} skills · "
          f"{c['passive']} passives · {c['positional']} positionals")
    print(f"  {len(data['icons'])} icons available · built {data['generated']}")
    non_ascii = [ch for ch in html if ord(ch) > 127]
    print(f"  non-ascii: {len(set(non_ascii))} distinct" if non_ascii else "  non-ascii: none")


if __name__ == "__main__":
    main(sys.argv)
