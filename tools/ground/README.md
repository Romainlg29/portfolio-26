# The ground under the dogfight

All of Corsica, about the Gulf of Porto where the jets meet: fetched once, made small, and kept in this repository. The site and the server ask nobody
for tiles.

```sh
pip install -r requirements.txt
python3 -m ground                       # some twenty minutes, over the network, and 3 GB of memory
python3 -m ground details               # only the places of more detail, in the tiles that are there
python3 -m ground buildings             # only the buildings, on the tiles that are there
python3 -m ground aprons                # only what is round the runways: some seconds
pnpm --filter portfolio rules           # the heights are compiled into the page's rules
```

| file                                     | what                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `crates/combat/ground/near.bin`          | 513 × 513 heights, 50 m apart: 25.6 km a side, where the jets meet         |
| `crates/combat/ground/far.bin`           | 2,049 × 2,049 heights, 100 m apart: the island, 205 km a side with its sea |
| `apps/portfolio/public/tiles/ground/`    | both as [3D Tiles](https://www.ogc.org/standards/3dtiles/), for the page   |
| `apps/portfolio/public/tiles/buildings/` | the island's buildings, a file for each 3.2 km with some                   |

- **Tiles** (`tiles.py`) halve from one level to the next, from all of the island in one to 800 m of it, 3 m of ground in
  a pixel of its picture. Outside of `near` they end at 3.2 km, 12.5 m in a pixel, but at the towns and runways of
  `DETAILED` (`place.py`), which go on to 800 m as well. The page fetches those that are near
  enough to be seen that fine, and drops them again. A tile's triangles are as few as keep it within about a pixel of the heights (`triangles.py`), and the finest within 4 m,
  and its corners are on them: in steps and cells, which its node makes metres. Skirts hide what is between two that are
  not as fine. There are none for the open sea. Each has a part of its hash in its address, so that it can be kept for
  good.
- **Heights** are whole steps of 2 m, each written as what it is off a guess from its neighbours (`heights.pack`), and how
  many in a row are as guessed: the open sea takes next to nothing. The sea is at -20 m, for a clear coast. Along the edge of `near` the heights are those that `far`
  has between its corners, so the two meet without a gap.
- **Airfields** (`airfields.py`) are levelled by `crates/combat/ground/airfields.json`: an even slope from one end of a
  runway to the other, on its `pads` too, and back to the land as it was further out. The finest tiles there count their heights in steps of 0.1 m, for the
  wheels to stand on what is seen. Make the details and the rules anew after a change to that file.
- **Aprons** (`aprons.py`) are what is round the runways, for `dogfight/airfields/places.json` of the page. IGN's map has the
  outlines of what is paved, and the towers. The rest is worked out from those: a yellow line goes where both sides of a
  taxiway are as far off, and stands, airliners, masts and lamps are where there is room for them.
- **Colours** are those of the ground without the sun that was on it (`pictures.py`): the page throws its own light and
  shadows. The sea is left out, and so is Capraia, which is Italy's and on no French photograph.
- **Buildings** (`buildings.py`) are turned boxes with a roof. An outline that fills its box badly, as an L does, is cut
  into a few. Each stands on the finest tile's own triangles, and not on the true ground, so make them anew after the
  tiles. Sheds under 25 m², light structures and greenhouses are left out. One takes 16 bytes, in three lists
  that the graphics card has as they are: `_pack` says what is in them, and `buildingFile.ts` reads them. Nothing is
  flown into but the ground: the rules know of no buildings.
- **The map** ends 120 km from the middle, all round: `MAP_METERS` in `crates/combat/src/ground.rs`, which the fight, the
  server and the page all have it from.

To go elsewhere, change `ground/place.py`: the middle, the map's zone, the squares of the pictures and the sun of that
day. Then the tests of `crates/combat/src/ground.rs` that name a mountain. Both jets begin at 4,500 m, 5.5 km north and
south of the middle.

## Whose it is

All may be kept, changed and passed on, by anyone who shows these notices, as the dogfight's lobby does:

- [Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM):
  "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under
  COPERNICUS by the European Union and ESA; all rights reserved", and "The organisations in charge of the Copernicus
  programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30".
- [IGN BD ORTHO](https://www.data.gouv.fr/datasets/bd-ortho-r/), the aerial photographs, flown over the south on
  10 July 2024 and over the north on the 17th, under the [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/): who made them
  and when has to be said, as the lobby does. They are asked of IGN's Géoplateforme once, as the tiles are made.
- [IGN BD TOPO](https://www.data.gouv.fr/datasets/bd-topo-r), the buildings with how high each is, as they were in
  December 2026, under the same licence. They are asked of the Géoplateforme once too.

What earthkit's examples stream would not do here: the terms of Google's 3D tiles forbid to keep them, and the newer
cloudless pictures of EOX are not for commercial use.
