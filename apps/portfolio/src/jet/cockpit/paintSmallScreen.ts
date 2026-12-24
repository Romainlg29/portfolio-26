import type { Paint, Painter } from "@/consoles";
import { summarize, useLoadout } from "../hardpoints";
import { flight, useJetSettings } from "../settings";
import { press } from "./actions";
import { paintTile, type Tile } from "./tile";
import { isOn, showPage, type SmallPageId, useCockpit } from "./useCockpit";

const BIG = { size: 46, isMono: true, align: "center" } as const;
const ROW = { size: 38, isMono: true } as const;

/** A level horizon, for a jet that is parked. */
const paintHorizon = (painter: Painter): void => {
  const { width, height } = painter;
  const middle = height / 2;

  painter.fillBox({ x: 0, y: middle, width, height: height - middle }, "faint");
  painter.stroke([0, middle, width, middle], "body", 4);
  painter.stroke(
    [width * 0.36, middle, width * 0.45, middle, width * 0.5, middle + 34],
    "bright",
    8,
  );
  painter.stroke(
    [width * 0.5, middle + 34, width * 0.55, middle, width * 0.64, middle],
    "bright",
    8,
  );
  painter.text("PARKED", width / 2, height - 70, {
    ...BIG,
    shade: "dim",
    tracking: 8,
  });
};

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

const paintWeapons = (painter: Painter): void => {
  const { assignment, arePylonsFitted } = useLoadout.getState();
  const { storeCount, massKilograms } = summarize(assignment, arePylonsFitted);

  paintRows(painter, isOn("master-arm") ? "ARM" : "SAFE", [
    ["STORES", `${storeCount}`],
    ["LOAD", `${massKilograms} KG`],
    ["BAY", useJetSettings.getState().isBayOpen ? "OPEN" : "SHUT"],
  ]);
};

const paintSystems = (painter: Painter): void =>
  paintRows(painter, "SYSTEMS", [
    ["FUEL", "5 940 KG"],
    ["THROTTLE", `${Math.round(flight.values.throttle * 100)} %`],
    ["CANOPY", useJetSettings.getState().isCanopyOpen ? "OPEN" : "SHUT"],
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
  horizon: paintHorizon,
  menu: (painter) => {
    for (const tile of menuTiles()) paintTile(painter, tile);
  },
  weapons: paintWeapons,
  systems: paintSystems,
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
