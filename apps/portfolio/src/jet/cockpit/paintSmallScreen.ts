import type { Paint, Painter } from "@/consoles";
import { countLeft, storeOf, summarize, useLoadout } from "../hardpoints";
import { FULL_FUEL_KILOGRAMS, inFuelKilograms } from "../fuel";
import { isOnWheels } from "../sensors";
import { flight, useJetSettings } from "../settings";
import { press } from "./actions";
import { paintDataEntry } from "./dataEntry/paintDataEntry";
import { type Arms, flyingSeat } from "./seat";
import { paintTile, type Tile } from "./tile";
import { paintAttitude } from "./paintAttitude";
import { isOn, showPage, type SmallPageId, useCockpit } from "./useCockpit";

const BIG = { size: 46, isMono: true, align: "center" } as const;
const ROW = { size: 38, isMono: true } as const;

const paintRows = (
  painter: Painter,
  title: string,
  rows: readonly (readonly [string, string])[],
): void => {
  const right = painter.width - 40;

  painter.text(title, painter.width / 2, 60, { ...BIG, shade: "bright" });
  for (const [index, [label, value]] of rows.entries()) {
    const y = 170 + index * 92;

    painter.text(label, 40, y, { ...ROW, shade: "dim" });
    painter.text(value, right, y, { ...ROW, align: "right" });
  }
};

const paintArms = (
  painter: Painter,
  { stores, weapon, rounds, flares, isBayOpen }: Readonly<Arms>,
): void =>
  paintRows(painter, isOn("master-arm") ? "ARM" : "SAFE", [
    [storeOf(weapon).shortName, `${countLeft(stores, weapon)} LEFT`],
    ["GUN", `${rounds}`],
    ["FLARES", `${flares}`],
    ["BAY", isBayOpen ? "OPEN" : "SHUT"],
  ]);

const paintWeapons = (painter: Painter): void => {
  const seat = flyingSeat();

  if (seat) {
    paintArms(painter, seat.readArms());

    return;
  }

  const { assignment, arePylonsFitted } = useLoadout.getState();
  const { storeCount, massKilograms } = summarize(assignment, arePylonsFitted);

  paintRows(painter, isOn("master-arm") ? "ARM" : "SAFE", [
    ["STORES", `${storeCount}`],
    ["LOAD", `${massKilograms} KG`],
    ["BAY", useJetSettings.getState().isBayOpen ? "OPEN" : "SHUT"],
    ["RELEASE", isOnWheels() ? "INHIBITED" : "FREE"],
  ]);
};

const paintSystems = (painter: Painter): void =>
  paintRows(painter, "SYSTEMS", [
    [
      "FUEL",
      `${inFuelKilograms(flyingSeat()?.readFuelKilograms() ?? FULL_FUEL_KILOGRAMS)} KG`,
    ],
    ["THROTTLE", `${Math.round(flight.values.throttle * 100)} %`],
    ["CANOPY", useJetSettings.getState().isCanopyOpen ? "OPEN" : "SHUT"],
    ["WHEELS", isOnWheels() ? "ON GROUND" : "FREE"],
  ]);

const MENU = [
  { id: "small-navigation", text: "NAV", control: "navigation" },
  { id: "small-weapons", text: "WPN", control: "weapons" },
  { id: "small-systems", text: "SYS", control: "systems" },
] as const;

const menuTiles = (): readonly Tile[] => [
  ...MENU.map(({ id, text, control }, index) => ({
    id,
    spoken: text,
    box: {
      x: 40 + (index % 2) * 330,
      y: 40 + Math.floor(index / 2) * 240,
      width: 310,
      height: 220,
    },
    text,
    value: null,
    isOn: false,
    textSize: 56,
    activate: () => press(control),
  })),
  {
    id: "small-lights",
    spoken: "Lights",
    box: { x: 370, y: 280, width: 310, height: 220 },
    text: "LIGHTS",
    value: null,
    isOn: false,
    textSize: 56,
    activate: () => showPage("lights"),
  },
];

const painters: Readonly<Record<SmallPageId, (painter: Painter) => void>> = {
  horizon: paintAttitude,
  menu: (painter) => {
    for (const tile of menuTiles()) paintTile(painter, tile);
  },
  weapons: paintWeapons,
  systems: paintSystems,
  entry: paintDataEntry,
};

/** The small screen under the wide one. A press on any page is its menu. */
export const paintSmallScreen: Paint = (painter) => {
  const { smallPage } = useCockpit.getState();

  painters[smallPage](painter);
  if (smallPage === "menu") return 0;

  if (painter.isActive("small-menu")) {
    painter.outline(
      { x: 6, y: 6, width: painter.width - 12, height: painter.height - 12 },
      "bright",
    );
  }
  painter.press(
    "small-menu",
    { x: 0, y: 0, width: painter.width, height: painter.height },
    () => press("menu"),
  );

  return 0;
};
