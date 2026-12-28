"""Fetches the ground under the dogfight and writes it for the rules and for the page."""

import shutil
from pathlib import Path

from . import heights, pictures, sources, tiles
from .place import FAR, NEAR

REPOSITORY = Path(__file__).resolve().parents[3]
RULES = REPOSITORY / "crates/combat/ground"
PAGE = REPOSITORY / "apps/portfolio/public/tiles/ground"
# Pixels a side of each square's picture: 3 m of ground in one, and 12.5 m
PICTURE_PIXELS = {NEAR: 8192, FAR: 16384}


def main():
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
    # None of the last ones is left behind
    shutil.rmtree(PAGE, ignore_errors=True)
    PAGE.mkdir(parents=True)
    tiles.write(steps, colors, PAGE)
    files = [path.stat().st_size for path in PAGE.rglob("*.glb")]
    print(f"{len(files)} tiles: {sum(files)} bytes")


if __name__ == "__main__":
    main()
