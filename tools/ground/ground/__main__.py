"""Fetches the ground under the dogfight and writes it for the rules and for the page."""

from pathlib import Path

from . import heights, pictures, sources
from .place import FAR, NEAR

REPOSITORY = Path(__file__).resolve().parents[3]
RULES = REPOSITORY / "crates/combat/ground"
PAGE = REPOSITORY / "apps/portfolio/public/textures/ground"
# Each square's pictures, by their pixels a side
PICTURES = ((NEAR, (1024, 2048)), (FAR, (512, 1024)))


def main():
    for folder in (RULES, PAGE):
        folder.mkdir(parents=True, exist_ok=True)
    far = heights.far_steps(sources.read_heights(FAR), FAR)
    near = heights.near_steps(sources.read_heights(NEAR), NEAR, far, FAR)
    steps = {NEAR: near, FAR: far}
    for square, corners in steps.items():
        (RULES / f"{square.name}.bin").write_bytes(heights.pack(corners))
        print(f"{square.name}: up to {corners.max() * heights.STEP_METERS} m")
    for square, sizes in PICTURES:
        for pixels in sizes:
            path = PAGE / f"{square.name}_{pixels}.avif"
            pictures.paint(sources.read_picture(square, pixels), steps[square], square, path)
            print(f"{path.name}: {path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
