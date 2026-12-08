#!/usr/bin/env python3
"""Repair the ambassador_video patch fragments before apply_fix.mjs runs.

The patch was split into fragments without a trailing newline at one boundary,
and a few hunk length headers drifted from the source they now patch. Fix those
in place, then let apply_fix.mjs apply the result with bounded fuzz.

Safe to run more than once.
"""
from __future__ import annotations

import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent


def main() -> int:
    # 1) part000 must end with a newline, otherwise `cat part*` glues its last
    #    line to part001's first hunk header ("ok: true,@@ -9123,...").
    p0 = ROOT / "ambassador_video.patch.part000"
    text = p0.read_text()
    if not text.endswith("\n"):
        p0.write_text(text + "\n")

    # 2) Hunk headers whose declared line counts no longer match their bodies.
    fixes = [
        ("ambassador_video.patch.part002", "@@ -493,7 +497,7 @@", "@@ -493,8 +497,8 @@"),
        ("ambassador_video.patch.part008", "@@ -4389,9 +4402,7 @@", "@@ -4389,8 +4402,6 @@"),
        ("ambassador_video.patch.part008", "@@ -5467,6 +5478,6 @@", "@@ -5467,7 +5478,7 @@"),
    ]
    for name, old, new in fixes:
        path = ROOT / name
        text = path.read_text()
        if old in text:
            path.write_text(text.replace(old, new, 1))
        elif new not in text:
            print(f"patch fixup: neither form found in {name}: {old}", file=sys.stderr)
            return 1

    # 3) Apply with bounded fuzz. The branch has drifted from the patch's
    #    context; git apply rejects those hunks while GNU patch shifts them.
    script = ROOT / "apply_fix.mjs"
    src = script.read_text()
    old_apply = "execSync('git apply ambassador_video.patch', { stdio: 'inherit' });"
    new_apply = (
        "execSync('patch -p1 --forward --fuzz=3 --no-backup-if-mismatch "
        "-i ambassador_video.patch', { stdio: 'inherit' });"
    )
    if old_apply in src:
        script.write_text(src.replace(old_apply, new_apply, 1))
    elif new_apply not in src:
        print("patch fixup: apply step not found in apply_fix.mjs", file=sys.stderr)
        return 1

    print("patch fixup applied")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
