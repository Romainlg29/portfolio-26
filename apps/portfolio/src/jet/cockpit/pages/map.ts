import type { Painter } from "@/consoles";
import { type Blueprint, paintBlueprint } from "../../blueprint";
import type { Box, Page, Tile } from "../tile";
import {
  changeRange,
  isOn,
  MAP_RANGES_METERS,
  useCockpit,
} from "../useCockpit";
import { BODY_TOP, LABEL } from "./lines";

/** The hangar round the jet, in the jet's frame, metres. */
const HANGAR = { left: -18.4, right: 23.6, front: -31, back: 22 } as const;
const DESK = { x: -5.4, z: -17.6 } as const;
const DOOR_HALF_WIDTH_METERS = 9;
const DOOR_MIDDLE_METERS = 2.6;
const RINGS = 3;
const BEARING_STEP_DEGREES = 30;

const FULL_CIRCLE = 360;

type Center = { x: number; y: number };

const paintRings = (
  painter: Painter,
  center: Center,
  radius: number,
  rangeMeters: number,
): void => {
  for (let ring = 1; ring <= RINGS; ring += 1) {
    const reach = (radius * ring) / RINGS;

    painter.ring(center, reach, "line");
    painter.text(
      `${(rangeMeters * ring) / RINGS}`,
      center.x + reach + 4,
      center.y - 7,
      { ...LABEL, size: 9 },
    );
  }

  for (
    let bearing = 0;
    bearing < FULL_CIRCLE;
    bearing += BEARING_STEP_DEGREES
  ) {
    const angle = (bearing * Math.PI) / 180;
    const across = Math.sin(angle);
    const up = -Math.cos(angle);

    painter.stroke(
      [
        center.x + across * radius,
        center.y + up * radius,
        center.x + across * (radius - 5),
        center.y + up * (radius - 5),
      ],
      "body",
    );
  }
};

/** The walls, the doors and the desk, as far as the range goes. */
const paintHangar = (
  painter: Painter,
  center: Center,
  unitsPerMeter: number,
): void => {
  const at = (x: number, z: number) =>
    [center.x + x * unitsPerMeter, center.y + z * unitsPerMeter] as const;
  const { left, right, front, back } = HANGAR;
  const firstDoor = DOOR_MIDDLE_METERS - DOOR_HALF_WIDTH_METERS;
  const lastDoor = DOOR_MIDDLE_METERS + DOOR_HALF_WIDTH_METERS;
  const [deskX, deskY] = at(DESK.x, DESK.z);

  painter.stroke(
    [
      ...at(firstDoor, back),
      ...at(left, back),
      ...at(left, front),
      ...at(right, front),
      ...at(right, back),
      ...at(lastDoor, back),
    ],
    "dim",
  );
  painter.stroke([...at(firstDoor, back), ...at(lastDoor, back)], "body", 3);
  painter.outline(
    { x: deskX - 3, y: deskY - 2, width: 6, height: 4 },
    "bright",
  );
  painter.text("DESK", deskX - 8, deskY, { ...LABEL, size: 9, align: "right" });
};

/** What is round the jet: the hangar, for as long as it is parked in it. */
export const paintMap = (
  painter: Painter,
  blueprint: Blueprint | null,
  box: Box,
): void => {
  const { mapRangeMeters, areRingsShown } = useCockpit.getState();
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const radius = box.height / 2 - 2;
  const unitsPerMeter = radius / mapRangeMeters;

  painter.scrolled(box, 0, () => {
    if (areRingsShown) paintRings(painter, center, radius, mapRangeMeters);
    paintHangar(painter, center, unitsPerMeter);
    if (blueprint) {
      paintBlueprint(
        painter,
        blueprint,
        center,
        blueprint.lengthMeters * unitsPerMeter,
      );
    }
  });
};

/** In and out: a tile that does nothing more at the end says so by its shade. */
export const rangeTiles = (closer: Box, farther: Box): readonly Tile[] => {
  const { mapRangeMeters } = useCockpit.getState();

  return [
    {
      id: "range-in",
      spoken: `Map closer, now ${mapRangeMeters} metres`,
      box: closer,
      text: "+",
      value: null,
      isOn: mapRangeMeters > MAP_RANGES_METERS[0],
      textSize: 20,
      activate: () => changeRange(-1),
    },
    {
      id: "range-out",
      spoken: `Map farther, now ${mapRangeMeters} metres`,
      box: farther,
      text: "−",
      value: null,
      isOn: mapRangeMeters < MAP_RANGES_METERS.at(-1)!,
      textSize: 20,
      activate: () => changeRange(1),
    },
  ];
};

const ringsTile = (box: Box): Tile => {
  const { areRingsShown } = useCockpit.getState();

  return {
    id: "rings",
    spoken: `Range rings, ${areRingsShown ? "on" : "off"}`,
    box,
    text: "RINGS",
    value: areRingsShown ? "ON" : "OFF",
    isOn: areRingsShown,
    activate: () => useCockpit.setState({ areRingsShown: !areRingsShown }),
  };
};

export const mapPage = (blueprint: Blueprint | null): Page => ({
  tiles: () => [
    ...rangeTiles(
      { x: 560, y: BODY_TOP, width: 67, height: 50 },
      { x: 633, y: BODY_TOP, width: 67, height: 50 },
    ),
    ringsTile({ x: 560, y: BODY_TOP + 56, width: 140, height: 44 }),
  ],
  paint: (painter) => {
    const { mapRangeMeters } = useCockpit.getState();

    paintMap(painter, blueprint, {
      x: 20,
      y: BODY_TOP - 4,
      width: 520,
      height: painter.height - BODY_TOP - 16,
    });
    painter.text(`${mapRangeMeters} M`, 560, BODY_TOP + 122, LABEL);
    painter.text(
      isOn("radar") ? "RADAR ON" : "RADAR STANDBY",
      560,
      BODY_TOP + 138,
      LABEL,
    );
  },
});
