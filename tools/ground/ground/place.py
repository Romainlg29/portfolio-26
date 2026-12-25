"""Where the fight is: the Gulf of Porto, in Corsica, and what was seen of it from space."""

from dataclasses import dataclass

LATITUDE = 42.27
LONGITUDE = 8.665
# Metres east and north, as Sentinel-2 has its pictures of Corsica
MAP = "EPSG:32632"

# Copernicus GLO-30, in tiles of a degree
_HEIGHTS = "https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif"
_HEIGHTS_NAME = "Copernicus_DSM_COG_10_N{north}_00_E{east:03d}_00_DEM"
HEIGHTS = [
    _HEIGHTS.format(name=_HEIGHTS_NAME.format(north=north, east=east))
    for north in (41, 42)
    for east in (8, 9)
]

# One pass of Sentinel-2B on a clear morning, with snow left on the summits
_PICTURE = (
    "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs"
    "/32/T/{square}/2026/4/S2B_32T{square}_20260425_0_L2A/TCI.tif"
)
PICTURES = [_PICTURE.format(square=square) for square in ("MN", "MM", "NN", "NM")]
# Where the sun was then, in degrees: over the horizon, and from north by east
SUN_ELEVATION = 58.5
SUN_AZIMUTH = 151.0


@dataclass(frozen=True)
class Square:
    """A square about the middle, with a height at each corner of its cells."""

    name: str
    cells: int
    cell_meters: float

    @property
    def half_meters(self):
        return self.cells * self.cell_meters / 2


# The arena is 12 km in radius. `crates/combat/src/ground.rs` has the same two
NEAR = Square("near", 512, 50.0)
FAR = Square("far", 512, 200.0)
