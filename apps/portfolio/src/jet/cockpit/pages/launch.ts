import type { Painter } from "@/consoles";
import { storeOf } from "../../hardpoints";
import { launchCue, launchZone, type LaunchZone } from "../../sensors";
import type { Box, Tile } from "../tile";
import { isOn } from "../useCockpit";
import { chooseNextWeapon, chosenWeapon, weaponsAboard } from "../weapon";
import { LABEL } from "./lines";
import { inKilometers, lockedTrack } from "./sensorParts";

const LEFT = 582;
const WIDTH = 118;

/** All of the page that a moving target changes. */
export const launchPart: Box = { x: 578, y: 142, width: 126, height: 56 };

/** What the trigger is for: a press goes on to the next kind aboard. */
export const weaponTile = (): Tile => {
  const weapon = chosenWeapon();
  const count = weapon === null ? 0 : weaponsAboard().get(weapon);
  const name = weapon === null ? "None" : storeOf(weapon).name;

  return {
    id: "weapon",
    spoken: `Weapon, ${name}, ${count} aboard`,
    box: { x: LEFT, y: 106, width: WIDTH, height: 34 },
    text: "WEAPON",
    value: weapon === null ? "NONE" : `${storeOf(weapon).shortName} ×${count}`,
    isOn: weapon !== null,
    activate: chooseNextWeapon,
  };
};

const BAR = { y: 172, height: 7 } as const;
/** Farther than the zone, for a target to be seen on its way in. */
const BEYOND = 1.25;

const paintZone = (
  painter: Painter,
  { leastMeters, mostMeters, noEscapeMeters }: LaunchZone,
  rangeMeters: number,
): void => {
  const whole = mostMeters * BEYOND;
  const at = (meters: number): number =>
    LEFT + WIDTH * Math.min(meters / whole, 1);
  const target = at(rangeMeters);

  painter.stroke([LEFT, BAR.y + 3.5, LEFT + WIDTH, BAR.y + 3.5], "line");
  painter.outline(
    {
      x: at(leastMeters),
      y: BAR.y,
      width: at(mostMeters) - at(leastMeters),
      height: BAR.height,
    },
    "body",
  );
  painter.fillBox(
    {
      x: at(leastMeters),
      y: BAR.y,
      width: at(noEscapeMeters) - at(leastMeters),
      height: BAR.height,
    },
    "dim",
  );
  painter.stroke(
    [target - 4, BAR.y - 7, target, BAR.y - 1, target + 4, BAR.y - 7],
    "bright",
    1.6,
  );
  painter.text(inKilometers(mostMeters), at(mostMeters), BAR.y + 15, {
    ...LABEL,
    size: 9,
    tracking: 0,
    align: "center",
  });
};

/** Whether a missile would reach what the radar is locked on. */
export const paintLaunch = (painter: Painter): void => {
  const target = lockedTrack();
  const weapon = chosenWeapon();
  const zone = target && weapon ? launchZone(weapon, target) : null;
  const small = { ...LABEL, size: 10, tracking: 0 } as const;

  if (!target || !zone) {
    painter.text(target ? "NO ZONE" : "NO RADAR LOCK", LEFT, 156, small);
  } else {
    painter.text(launchCue(zone, target.rangeMeters), LEFT, 154, {
      ...small,
      shade: "bright",
      size: 12,
    });
    painter.text(
      `SIM ${inKilometers(target.rangeMeters)} KM`,
      LEFT + WIDTH,
      154,
      { ...small, align: "right" },
    );
    paintZone(painter, zone, target.rangeMeters);
  }
  if (isOn("master-arm") && !zone) {
    painter.text("INHIBIT: ON WHEELS", LEFT, 174, {
      ...small,
      shade: "bright",
    });
  }
};
