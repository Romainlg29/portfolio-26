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

# Where the ground is worth more than the island's usual 12.5 m in a pixel: runways and the towns that are flown
# over low. Longitude, latitude, and how far round it in metres
DETAILED = {
    "Ajaccio": (8.737, 41.922, 1500),
    "Ajaccio's airport": (8.802, 41.924, 1300),
    "Bastia": (9.448, 42.697, 1500),
    "Bastia's airport": (9.484, 42.553, 1300),
    "Calvi": (8.757, 42.566, 700),
    "Calvi's airport": (8.793, 42.524, 1200),
    "Solenzara's air base": (9.406, 41.924, 1300),
    "Figari's airport": (9.098, 41.501, 1300),
    "Bonifacio": (9.158, 41.388, 600),
    "Corte": (9.150, 42.306, 500),
    "Porto-Vecchio": (9.280, 41.591, 600),
}
# IGN's buildings, each with its outline and how high it is
BUILDINGS = "https://data.geopf.fr/wfs/ows"
BUILDINGS_LAYER = "BDTOPO_V3:batiment"
# Degrees: west, south, east and north of the island
BUILDINGS_BOX = "8.5,41.33,9.6,43.05,EPSG:4326"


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
