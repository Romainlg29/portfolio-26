"""`python -m jet.export --level 0..4 --out <dir>`, and `--stores`."""

import argparse
import json
import sys
import traceback
from pathlib import Path

from . import assemble, clips, gltf, reduce

# Level 3 and 4 are made from level 2
BUILT_LEVELS = 3


def _write(name, directory, report):
    directory.mkdir(parents=True, exist_ok=True)
    gltf.export(directory / f"{name}.glb")
    (directory / f"{name}.json").write_text(json.dumps(report, indent=2))


def export_level(level, directory):
    """Build one level and write it. Returns what went wrong."""
    root, report = assemble.jet(min(level, BUILT_LEVELS - 1))
    if level >= BUILT_LEVELS:
        try:
            reduce.to_level(root, level, report)
        except Exception as error:
            traceback.print_exc()
            report["problems"].append(f"not made: {type(error).__name__}: {error}")
            return report["problems"]
    else:
        report["clips"] = clips.normalize(root, report["problems"])
    _write(f"jet-{level}", directory, report)
    return report["problems"]


def export_stores(directory):
    """Build the missiles and the trolleys, a file of their own."""
    report = assemble.stores()
    _write("stores", directory, report)
    return report["problems"]


def main():
    parser = argparse.ArgumentParser(prog="python -m jet.export")
    parser.add_argument("--level", type=int, choices=range(5), action="append")
    parser.add_argument("--stores", action="store_true")
    parser.add_argument("--out", type=Path, default=Path("/tmp/jet/raw"))
    arguments = parser.parse_args()

    problems = []
    for level in arguments.level or ([] if arguments.stores else range(5)):
        problems += [f"level {level}: {each}" for each in export_level(level, arguments.out)]
    if arguments.stores:
        problems += [f"stores: {each}" for each in export_stores(arguments.out)]

    for problem in problems:
        print(f"PROBLEM {problem}", file=sys.stderr)
    # Whatever could be built is written, and the exit code says it is not whole
    sys.exit(2 if problems else 0)


main()
