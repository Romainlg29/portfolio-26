import type { Painter } from "@/consoles";
import { countLeft, storeOf } from "../../../hardpoints";
import { type Arms, flyingSeat } from "../../seat";
import type { Box, Tile } from "../../tile";
import { paintLock, paintPlace } from "../flyingStores";
import { paintLines } from "../lines";
import { ROWS } from "../stores";
import type { Pane } from "./pane";

const GAP = 4;
const PLACE_HEIGHT = 34;
const LOCK_HEIGHT = 6;
/** Of the width, what the key has beside the numbers. */
const KEY_SHARE = 0.5;

const placeBox = ({ x, y, width }: Box, row: number, column: number): Box => {
  const count = ROWS[row]!.length;
  const wide = (width - GAP * (count - 1)) / count;

  return {
    x: x + column * (wide + GAP),
    y: y + row * (PLACE_HEIGHT + GAP),
    width: wide,
    height: PLACE_HEIGHT,
  };
};

/** Under the places, down to the seeker's bar. */
const footOf = ({ x, y, width, height }: Box): Box => {
  const top = y + ROWS.length * (PLACE_HEIGHT + GAP) + 2;

  return { x, y: top, width, height: y + height - top - LOCK_HEIGHT - GAP };
};

/** Which weapon is chosen and how many there are: a press takes the next. */
const weaponTile = ({ stores, weapon }: Readonly<Arms>, box: Box): Tile => {
  const { shortName, name } = storeOf(weapon);
  const left = countLeft(stores, weapon);

  return {
    id: "next-weapon",
    spoken: `Next weapon, now ${name}, ${left} left`,
    box,
    text: "WEAPON",
    value: `${shortName} ${left}`,
    isOn: true,
    textSize: 15,
    activate: () => flyingSeat()?.act("nextWeapon"),
  };
};

const paintNumbers = (
  painter: Painter,
  { rounds, flares, chaff }: Readonly<Arms>,
  box: Box,
): void => {
  const foot = footOf(box);
  const x = foot.x + foot.width * KEY_SHARE + GAP * 2;

  paintLines(
    painter,
    { x, width: foot.x + foot.width - x, spacing: 14 },
    [
      ["Gun", `${rounds}`],
      ["Flares", `${flares}`],
      ["Chaff", `${chaff}`],
    ],
    foot.y + foot.height / 2 - 14,
  );
};

/** What is left to fire and to throw out. */
export const storesPane: Pane = {
  tiles: (box) => {
    const seat = flyingSeat();
    const foot = footOf(box);

    return seat
      ? [
          weaponTile(seat.readArms(), {
            ...foot,
            width: foot.width * KEY_SHARE,
          }),
        ]
      : [];
  },
  paint: (painter, box) => {
    const arms = flyingSeat()?.readArms();

    if (!arms) return;

    for (const [row, ids] of ROWS.entries()) {
      for (const [column, id] of ids.entries()) {
        paintPlace(painter, arms, id, placeBox(box, row, column));
      }
    }
    paintNumbers(painter, arms, box);
    paintLock(painter, arms.lockShare, {
      ...box,
      y: box.y + box.height - LOCK_HEIGHT,
      height: LOCK_HEIGHT,
    });
  },
};
