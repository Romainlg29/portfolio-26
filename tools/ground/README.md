# The ground under the dogfight

The Gulf of Porto, in Corsica: fetched once, made small, and kept in this repository. The site and the server ask nobody
for tiles.

```sh
pip install -r requirements.txt
python3 -m ground                       # a minute or two, over the network
pnpm --filter portfolio rules           # the heights are compiled into the page's rules
```

| file                                       | what                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------ |
| `crates/combat/ground/near.bin`            | 513 × 513 heights, 50 m apart: the arena, 12 km in radius                      |
| `crates/combat/ground/far.bin`             | as many, 200 m apart: the land round it, which sinks into the sea at its edges |
| `apps/portfolio/public/tiles/ground/`      | both as [3D Tiles](https://www.ogc.org/standards/3dtiles/), for the page       |

- **Tiles** (`tiles.py`) halve from one level to the next, from all of the land in one to 3.2 km of it, 12.5 m of ground in
  a pixel of its picture. A tile's triangles are as few as keep it within about a pixel of the heights (`triangles.py`),
  and its corners are on them: in steps and cells, which its node makes metres. Skirts hide what is between two that are
  not as fine. There are none for the open sea. Each has a part of its hash in its address, so that it can be kept for
  good.
- **Heights** are whole steps of 2 m, each written as what it is off a guess from its neighbours (`heights.pack`), which
  compresses to a tenth. The sea is at -20 m, for a clear coast. Along the edge of `near` the heights are those that `far`
  has between its corners, so the two meet without a gap.
- **Colours** are those of the ground without the sun that was on it (`pictures.py`): the page throws its own light and
  shadows. The sea is left out.

To go elsewhere, change `ground/place.py`: the middle, the map's zone, the squares of the pictures and the sun of that
day. Then the tests of `crates/combat/src/ground.rs` that name a mountain. Both jets begin at 4,500 m, 5.5 km north and
south of the middle.

## Whose it is

Both may be kept, changed and passed on, by anyone who shows these notices, as the dogfight's lobby does:

- [Copernicus DEM GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM):
  "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under
  COPERNICUS by the European Union and ESA; all rights reserved", and "The organisations in charge of the Copernicus
  programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30".
- [Sentinel-2](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice): "contains modified
  Copernicus Sentinel data 2026".

What earthkit's examples stream would not do here: the terms of Google's 3D tiles forbid to keep them, and the newer
cloudless pictures of EOX are not for commercial use.
