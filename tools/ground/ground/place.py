"""Where the fight is: Corsica, about the Gulf of Porto, and what was seen of it from above."""

from dataclasses import dataclass

LATITUDE = 42.27
LONGITUDE = 8.665
# Metres east and north: the map zone of Corsica
MAP = "EPSG:32632"

# Copernicus GLO-30, in tiles of a degree
_HEIGHTS = "https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif"
_HEIGHTS_NAME = "Copernicus_DSM_COG_10_N{north}_00_E{east:03d}_00_DEM"
HEIGHTS = [
    _HEIGHTS.format(name=_HEIGHTS_NAME.format(north=north, east=east))
    # The north of Cap Corse has one of its own, and west of it there is only sea
    for north, east in ((41, 8), (41, 9), (42, 8), (42, 9), (43, 9))
]

# IGN's aerial photographs, flown at 20 cm a pixel, as its map server resamples them
PHOTOGRAPHS = "https://data.geopf.fr/wms-r/wms"
PHOTOGRAPHS_LAYER = "ORTHOIMAGERY.ORTHOPHOTOS"
# Where the sun was in them, the south on 10 July 2024 and the north on the 17th: over the horizon, and from north by east
SUN_ELEVATION = 62.0
SUN_AZIMUTH = 140.0


@dataclass(frozen=True)
class Square:
    """A square about the middle, with a height at each corner of its cells."""

    name: str
    cells: int
    cell_meters: float

    @property
    def half_meters(self):
        return self.cells * self.cell_meters / 2


# Where the jets meet, and the whole island. `crates/combat/src/ground.rs` has the same two
NEAR = Square("near", 512, 50.0)
FAR = Square("far", 2048, 100.0)
