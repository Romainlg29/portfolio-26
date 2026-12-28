"""Fetches the ground under the dogfight and what stands on it, and writes it for the rules and for the page."""

import shutil
import sys
from pathlib import Path

from . import buildings, heights, pictures, sources, tiles
from .place import FAR, NEAR

REPOSITORY = Path(__file__).resolve().parents[3]
RULES = REPOSITORY / "crates/combat/ground"
PAGE = REPOSITORY / "apps/portfolio/public/tiles/ground"
BUILDINGS = REPOSITORY / "apps/portfolio/public/tiles/buildings"
# Pixels a side of each square's picture: 3 m of ground in one, and 12.5 m
PICTURE_PIXELS = {NEAR: 8192, FAR: 16384}


def _empty(folder):
    """None of the last ones is left behind."""
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)


def make_ground():
    RULES.mkdir(parents=True, exist_ok=True)
    far = heights.far_steps(sources.read_heights(FAR), FAR)
    near = heights.near_steps(sources.read_heights(NEAR), NEAR, far, FAR)
    steps = {NEAR: near, FAR: far}
    plain = pictures.mean_color(far, FAR)
    colors = {}
    for square, corners in steps.items():
        (RULES / f"{square.name}.bin").write_bytes(heights.pack(corners))
        print(f"{square.name}: up to {corners.max() * heights.STEP_METERS} m")
        colors[square] = pictures.paint(corners, square, PICTURE_PIXELS[square], plain)
    _empty(PAGE)
    tiles.write(steps, colors, plain, PAGE)


def make_details():
    far = heights.far_steps(sources.read_heights(FAR), FAR)
    if heights.pack(far) != (RULES / "far.bin").read_bytes():
        raise SystemExit("The heights are no longer those of the tiles: make all of the ground anew")
    tiles.write_details({FAR: far}, pictures.mean_color(far, FAR), PAGE)


def make_buildings():
    features = buildings.read_features()
    _empty(BUILDINGS)
    buildings.write(features, PAGE, BUILDINGS)


def main():
    parts = {"ground": make_ground, "details": make_details, "buildings": make_buildings}
    chosen = sys.argv[1:] or ["ground", "buildings"]
    for part in chosen:
        if part not in parts:
            raise SystemExit(f"{part} is none of {', '.join(parts)}")
        parts[part]()
    files = [path.stat().st_size for path in PAGE.rglob("*.glb")]
    print(f"{len(files)} tiles: {sum(files)} bytes")


if __name__ == "__main__":
    main()
