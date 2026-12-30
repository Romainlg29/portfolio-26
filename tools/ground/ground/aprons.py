"""What is round the runways, of IGN's map: taxiways, parking and towers, and what is painted and parked there.

All of it is in metres along a runway, from its middle, and to the right of it."""

import json
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy
import shapely
from scipy.spatial import Voronoi
from shapely.geometry import LineString, shape

from . import airfields, place
from .sources import find_middle

# What the page paints as the runway itself, with its shoulders: `Runways.ts` has the same
RUNWAY_SHOULDER_METERS = 7
RUNWAY_PAST_METERS = 40
# An outline is as good as this
SIMPLER_METERS = 0.25

# Thinner than twice this is only how two outlines differ
SLIVER_METERS = 1.5

# Half of a taxiway: where it is wider, it is somewhere to turn or to park
TAXIWAY_HALF_METERS = (6, 25)
# A taxiway's middle has its two sides about opposite of each other
LEAST_OPPOSITE = 0.8
LEAST_LINE_METERS = 40
# A line that ends near the runway goes on as far as this to get there
REACHES_RUNWAY_METERS = 90
# Where a pilot holds before the runway, from its middle
HOLDS_AT_METERS = 75

APRON_HALF_METERS = 26
LEAST_APRON_SQUARE_METERS = 8000
STAND_EVERY_METERS = 45
STAND_CLEAR_METERS = 9
LEAST_STAND_METERS = 32
AIRLINER_HALF_METERS = 19
MAST_EVERY_METERS = 110
LAMP_EVERY_METERS = 60
SOCK_FROM_END_METERS = 380
SOCK_ASIDE_METERS = 62
TOWER_LEAST_METERS = 16


def _ask(layer, box):
    query = urlencode(
        {
            "SERVICE": "WFS",
            "VERSION": "2.0.0",
            "REQUEST": "GetFeature",
            "TYPENAMES": f"BDTOPO_V3:{layer}",
            "SRSNAME": place.MAP,
            "OUTPUTFORMAT": "application/json",
            "BBOX": ",".join(map(str, box)) + f",{place.MAP}",
            "SORTBY": "cleabs",
        }
    )
    with urlopen(f"{place.BUILDINGS}?{query}", timeout=120) as answer:
        return json.load(answer)["features"]


class Frame:
    """A runway, and what of the map is round it."""

    def __init__(self, airfield):
        first, last = (numpy.array([end["east"], end["south"]]) for end in airfield["ends"])
        self.airfield = airfield
        self.length = numpy.hypot(*(last - first))
        self.way = (last - first) / self.length
        self.middle = (first + last) / 2

    def read(self, layer):
        east, north = find_middle()
        reach = self.length / 2 + 400
        x, y = east + self.middle[0], north - self.middle[1]

        def turn(places):
            across, down = places[:, 0] - x, y - places[:, 1]
            ahead, aside = self.way
            return numpy.column_stack([across * ahead + down * aside, down * ahead - across * aside])

        features = _ask(layer, (x - reach, y - reach, x + reach, y + reach))
        return [
            (feature["properties"], shapely.transform(shapely.force_2d(shape(feature["geometry"])), turn))
            for feature in features
        ]

    def runway(self, wider=0.0, longer=0.0):
        half = self.length / 2 + longer
        wide = self.airfield["widthMeters"] / 2 + wider
        return shapely.box(-half, -wide, half, wide)

    def even_ground(self):
        return shapely.union_all(
            [
                shapely.box(pad["along"][0], pad["across"][0], pad["along"][1], pad["across"][1])
                for pad in airfields.pads(self.airfield)
            ]
        )


def _parts(shapes, kind="Polygon"):
    return [part for part in shapely.get_parts(shapes) if part.geom_type == kind]


def _lines(shapes):
    return [LineString(line.coords) for line in _parts(shapely.line_merge(shapes), "LineString")]


def _taxi_lines(paved, runway):
    """The middle of every taxiway, by the places that are as far from one of its sides as from the other."""
    sides = shapely.get_coordinates(shapely.segmentize(paved.boundary, 3.0))
    found = Voronoi(sides)
    least, most = TAXIWAY_HALF_METERS
    pieces = []
    for (one, other), (start, stop) in zip(found.ridge_points, found.ridge_vertices, strict=True):
        if start < 0 or stop < 0:
            continue
        ends = found.vertices[[start, stop]]
        half = numpy.hypot(*(ends[0] - sides[one]))
        apart = numpy.hypot(*(sides[one] - sides[other])) / 2
        if least < half < most and apart > LEAST_OPPOSITE * half:
            pieces.append(LineString(ends))
    inside = shapely.intersection(shapely.union_all(pieces), paved.difference(runway.buffer(12)))
    lines = [line.simplify(0.5) for line in _lines(inside) if line.length > LEAST_LINE_METERS]
    return [_reach_runway(line, paved) for line in lines]


def _reach_runway(line, paved):
    """Goes on from an end that points at the runway, as far as its middle line."""
    places = shapely.get_coordinates(line)
    for is_last in (False, True):
        places = places[::-1]
        end = places[-1]
        before = shapely.get_coordinates(LineString(places[::-1]).interpolate(min(15, line.length / 2)))[0]
        way = (end - before) / numpy.hypot(*(end - before))
        if abs(end[1]) > REACHES_RUNWAY_METERS or way[1] * end[1] > -0.4 * abs(end[1]):
            continue
        goal = end + way * abs(end[1] / way[1])
        if paved.buffer(1).contains(LineString([end, goal])):
            places = numpy.vstack([places, goal])
    return LineString(places)


def _holds(lines, paved):
    """Bars across the taxiways that lead to the runway, each with its two ends."""
    bars = []
    for side in (-1, 1):
        level = LineString([(-5000, side * HOLDS_AT_METERS), (5000, side * HOLDS_AT_METERS)])
        for line in lines:
            for spot in _parts(line.intersection(level), "Point"):
                near = spot.buffer(30)
                bar = [part for part in _lines(level.intersection(paved).intersection(near)) if part.distance(spot) < 1]
                if bar and bar[0].length < 58:
                    bars.append(bar[0])
    return bars


def _park(apron):
    """The lines of an apron: one that goes along it, and one to every stand, away from the runway."""
    corners = shapely.get_coordinates(shapely.minimum_rotated_rectangle(apron))
    sides = corners[1:3] - corners[:2]
    long = sides[numpy.argmax(numpy.hypot(*sides.T))]
    long = long / numpy.hypot(*long)
    centre = numpy.array([apron.centroid.x, apron.centroid.y])
    away = numpy.array([-long[1], long[0]])
    away = away if away @ [0, numpy.sign(centre[1])] >= 0 else -away
    clear = apron.buffer(-STAND_CLEAR_METERS)
    lane = clear.intersection(LineString([centre - long * 2000, centre + long * 2000]))
    lanes = [line for line in _lines(lane) if line.length > LEAST_LINE_METERS]
    stands = []
    for line in lanes:
        for along in numpy.arange(STAND_EVERY_METERS / 2, line.length, STAND_EVERY_METERS):
            start = shapely.get_coordinates(line.interpolate(along))[0]
            ways = _lines(clear.intersection(LineString([start, start + away * 400])))
            stand = next((way for way in ways if way.distance(shapely.Point(start)) < 1), None)
            if stand is None or stand.length < LEAST_STAND_METERS:
                continue
            ends = sorted(shapely.get_coordinates(stand)[[0, -1]], key=lambda end: numpy.hypot(*(end - start)))
            stands.append(LineString(ends))
    return lanes, stands


def _along(line, every):
    return [line.interpolate(at) for at in numpy.arange(every / 2, line.length, every)]


def _numbers(shapes):
    """Pairs one after the other, to a tenth of a metre."""
    return [[round(float(number), 1) for number in shapely.get_coordinates(part).ravel()] for part in shapes]


def _turned(way):
    """From along the runway to the right of it, in degrees."""
    return round(float(numpy.degrees(numpy.arctan2(way[1], way[0]))), 1)


def _parked(stands, paved):
    """Airliners with their noses at the ends of some of the stands, and small ones on none that is taken."""
    planes = []
    for index, stand in enumerate(stands):
        start, stop = shapely.get_coordinates(stand)[[0, -1]]
        way = (stop - start) / numpy.hypot(*(stop - start))
        middle = stop - way * AIRLINER_HALF_METERS
        if index % 3 == 1 or stand.length < 2 * AIRLINER_HALF_METERS:
            continue
        if paved.contains(shapely.Point(middle).buffer(AIRLINER_HALF_METERS)):
            planes.append([*(round(float(number), 1) for number in middle), _turned(way)])
    return planes


def _towers(frame, buildings):
    towers = []
    for properties, spot in frame.read("equipement_de_transport"):
        if properties["nature"] != "Tour de contrôle aérien":
            continue
        middle = spot.centroid
        if any(numpy.hypot(middle.x - other[0], middle.y - other[1]) < 60 for other in towers):
            continue
        under = [found["hauteur"] or 0 for found, outline in buildings if outline.distance(middle) < 3]
        height = max(TOWER_LEAST_METERS, max(under, default=0) + 5)
        towers.append([round(middle.x, 1), round(middle.y, 1), round(float(height), 1)])
    return towers


def find_places(airfield):
    frame = Frame(airfield)
    even = frame.even_ground()
    whole = shapely.union_all([outline for _, outline in frame.read("piste_d_aerodrome")]).intersection(even)
    strip = frame.runway(RUNWAY_SHOULDER_METERS, RUNWAY_PAST_METERS)
    paved = whole.difference(strip).buffer(-SLIVER_METERS).buffer(SLIVER_METERS).simplify(SIMPLER_METERS)
    lines = _taxi_lines(whole.union(strip), frame.runway())
    # What is painted on the runway is the page's own
    lines = [part for line in lines for part in _parts(line.difference(strip), "LineString")]
    beside = whole.difference(strip.buffer(20))
    aprons = [
        part
        for part in _parts(beside.buffer(-APRON_HALF_METERS).buffer(APRON_HALF_METERS + 1).intersection(beside))
        if part.area > LEAST_APRON_SQUARE_METERS
    ]
    lanes, stands = [], []
    for apron in aprons:
        more_lanes, more_stands = _park(apron)
        lanes += more_lanes
        stands += more_stands
    buildings = frame.read("batiment")
    built = shapely.union_all([outline for _, outline in buildings])
    edges = shapely.union_all([part.exterior for part in _parts(paved)]).difference(strip.buffer(3))
    masts = [
        spot
        for apron in aprons
        for spot in _along(apron.buffer(4).exterior, MAST_EVERY_METERS)
        if abs(spot.y) > abs(apron.centroid.y) and not paved.contains(spot) and spot.distance(built) > 2 and even.contains(spot)
    ]
    lamps = [spot for edge in _lines(edges) for spot in _along(edge, LAMP_EVERY_METERS)]
    # On the side that has less beside it
    side = 1 if shapely.box(-2000, 0, 2000, 900).intersection(paved).area < paved.area / 2 else -1
    at = frame.length / 2 - SOCK_FROM_END_METERS
    return {
        "name": airfield["name"],
        "paved": [_numbers([part.exterior, *part.interiors]) for part in _parts(paved) if part.area > 50],
        "aprons": [_numbers([part.exterior, *part.interiors]) for part in shapely.simplify(aprons, 0.5)],
        "lines": _numbers([*lines, *lanes, *stands]),
        "holds": _numbers(_holds(lines, whole)),
        "stops": _numbers([_stop(stand) for stand in stands]),
        "planes": _parked(stands, paved),
        "towers": _towers(frame, buildings),
        "masts": _numbers(masts),
        "lamps": _numbers(lamps),
        "socks": [[round(float(end * at), 1), float(side * SOCK_ASIDE_METERS)] for end in (-1, 1)],
    }


def _stop(stand):
    """A bar across the end of a stand."""
    start, stop = shapely.get_coordinates(stand)[[0, -1]]
    way = (stop - start) / numpy.hypot(*(stop - start))
    aside = numpy.array([-way[1], way[0]]) * 3
    return LineString([stop - aside, stop + aside])


def write(path):
    found = [find_places(airfield) for airfield in airfields.AIRFIELDS]
    path.write_text(json.dumps(found, separators=(",", ":")) + "\n")
    return found
