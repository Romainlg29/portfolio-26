import type { Area, Track } from "../../../sensors";
import { readSightings, readTracks } from "../../readTracks";
import type { Box, Tile } from "../../tile";
import { paintScope } from "../radar";
import {
  paintRowFrames,
  paintScale,
  radarTile,
  scaleTiles,
  sightingTiles,
  trackTiles,
  tracksOf,
} from "../sensorParts";
import { paintFromAbove } from "../tactical";
import { isWide, type Pane } from "./pane";

const SIDE_WIDTH = 46;
const POWER_HEIGHT = 34;
const GAP = 6;
const LIST_WIDTH = 104;
/** Under the scope: its bearings. */
const FOOT_HEIGHT = 16;

/** The picture has all that its keys and the list of its tracks leave. */
const pictureIn = (box: Box): Area => ({
  ...box,
  x: box.x + SIDE_WIDTH + GAP,
  width: box.width - SIDE_WIDTH - GAP - (isWide(box) ? LIST_WIDTH + GAP : 0),
});

const rowsIn = ({ x, y, width }: Box) => ({
  box: { x: x + width - LIST_WIDTH, y, width: LIST_WIDTH, height: 22 },
  count: 5,
  gap: 5,
});

const scaleY = ({ y }: Box): number => y + POWER_HEIGHT + 14;

/** The radar's switch and the range, at the left. */
const sideTiles = (box: Box): readonly Tile[] => {
  const side = { x: box.x, width: SIDE_WIDTH };

  return [
    radarTile({ ...side, y: box.y, height: POWER_HEIGHT }),
    ...scaleTiles(scaleY(box), side),
  ];
};

const listTiles = (box: Box, tracks: readonly Track[]): readonly Tile[] =>
  isWide(box) ? trackTiles(tracks, rowsIn(box)) : [];

export const radarPane: Pane = {
  tiles: (box) => [...sideTiles(box), ...listTiles(box, tracksOf("radar"))],
  paint: (painter, box) => {
    const scope = pictureIn(box);

    paintScale(painter, scaleY(box), { x: box.x, width: SIDE_WIDTH });
    paintScope(painter, { ...scope, height: scope.height - FOOT_HEIGHT });
    if (isWide(box)) paintRowFrames(painter, tracksOf("radar"), rowsIn(box));
  },
};

export const tacticalPane: Pane = {
  tiles: (box) => {
    if (!isWide(box)) return sideTiles(box);

    const rows = rowsIn(box);
    const sightings = readSightings().slice(0, rows.count);
    const taken = sightings.length;
    const y = rows.box.y + taken * (rows.box.height + rows.gap);

    return [
      ...sideTiles(box),
      ...sightingTiles(sightings, rows),
      ...trackTiles(readTracks(), {
        ...rows,
        box: { ...rows.box, y },
        count: rows.count - taken,
      }),
    ];
  },
  paint: (painter, box, blueprint) => {
    paintScale(painter, scaleY(box), { x: box.x, width: SIDE_WIDTH });
    paintFromAbove(painter, blueprint, pictureIn(box));
    if (isWide(box)) {
      const rows = [...readSightings(), ...readTracks()];

      paintRowFrames(painter, rows, rowsIn(box));
    }
  },
};
