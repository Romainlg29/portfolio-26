import type { Painter } from "@/consoles";
import {
  countLeft,
  type HardpointId,
  readLoad,
  storeOf,
} from "../../hardpoints";
import { type Arms, flyingSeat } from "../seat";
import type { Box, Page } from "../tile";
import { BODY_TOP, LABEL, paintLines } from "./lines";
import { masterArmTile } from "./masterArm";
import { ROWS } from "./stores";

const PLACE = { x: 20, y: BODY_TOP, width: 62, height: 50, gap: 5 } as const;
const LINES = { x: 372, width: 186 } as const;
const ARM: Box = { x: 582, y: BODY_TOP, width: 118, height: 54 };
const NEXT: Box = { x: 582, y: BODY_TOP + 60, width: 118, height: 44 };
const LOCK: Box = { x: 372, y: 176, width: 328, height: 10 };

/** What hangs at a hardpoint, and how much of a rack is left. */
export const nameOf = (load: ReturnType<typeof readLoad>): string => {
  if (!load) return "–";

  const { shortName } = storeOf(load.kind);

  return load.count > 1 ? `${shortName}×${load.left}` : shortName;
};

export const paintPlace = (
  painter: Painter,
  { stores, weapon }: Readonly<Arms>,
  id: HardpointId,
  box: Box,
): void => {
  const load = readLoad(stores[id] ?? "");
  const isLoaded = load !== undefined && load.left > 0;
  const isChosen = isLoaded && load.kind === weapon;
  const middle = box.x + box.width / 2;

  if (isChosen) painter.fillBox(box, "faint");
  painter.outline(box, isChosen ? "bright" : isLoaded ? "body" : "line");
  painter.text(
    `${id.at(0)!.toUpperCase()}${id.at(-1)}`,
    middle,
    box.y + box.height * 0.28,
    {
      ...LABEL,
      align: "center",
    },
  );
  painter.text(nameOf(load), middle, box.y + box.height * 0.68, {
    size: Math.min(13, box.width * 0.21),
    isMono: true,
    align: "center",
    shade: isChosen ? "bright" : isLoaded ? "body" : "dim",
  });
};

/** How far the seeker is to its lock, as a bar. */
export const paintLock = (
  painter: Painter,
  lockShare: number,
  box: Box,
): void => {
  painter.outline(box, "dim");
  painter.fillBox(
    { ...box, width: box.width * Math.min(lockShare, 1) },
    lockShare >= 1 ? "bright" : "body",
  );
};

const paintArms = (painter: Painter, arms: Readonly<Arms>): void => {
  const { stores, weapon, rounds, flares, chaff, lockShare, isBayOpen } = arms;

  for (const [row, ids] of ROWS.entries()) {
    for (const [column, id] of ids.entries()) {
      paintPlace(painter, arms, id, {
        x: PLACE.x + column * (PLACE.width + PLACE.gap),
        y: PLACE.y + row * (PLACE.height + PLACE.gap),
        width: PLACE.width,
        height: PLACE.height,
      });
    }
  }
  paintLines(
    painter,
    LINES,
    [
      ["Weapon", storeOf(weapon).shortName],
      ["Left", `${countLeft(stores, weapon)}`],
      ["Gun", `${rounds} rounds`],
      ["Flares", `${flares}`],
      ["Chaff", `${chaff}`],
      ["Weapon bay", isBayOpen ? "Open" : "Shut"],
    ],
    BODY_TOP + 6,
  );
  painter.text(
    lockShare >= 1 ? "SEEKER LOCKED" : "SEEKER",
    LOCK.x,
    LOCK.y - 12,
    { ...LABEL, shade: lockShare >= 1 ? "bright" : "dim" },
  );
  paintLock(painter, lockShare, LOCK);
};

/** What is left to use in the air, where nothing is hung any more. */
export const flyingStoresPage: Page = {
  live: { milliseconds: 250, part: null, wholeEvery: 1 },
  tiles: () => [
    masterArmTile(ARM),
    {
      id: "next-weapon",
      spoken: "Next weapon",
      box: NEXT,
      text: "NEXT",
      value: "WEAPON",
      isOn: false,
      textSize: 13,
      activate: () => flyingSeat()?.act("nextWeapon"),
    },
  ],
  paint: (painter) => {
    const seat = flyingSeat();

    if (seat) paintArms(painter, seat.readArms());
  },
};
