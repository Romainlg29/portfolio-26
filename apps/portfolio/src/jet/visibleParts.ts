import type { Material, Mesh, Object3D } from "three";
import { SheerMaterial } from "./SheerMaterial";

/** Which of the jet's insides can be seen. */
export type Openings = {
  isInCockpit: boolean;
  isCanopyOpen: boolean;
  isBayOpen: boolean;
};

/** A jet in flight, seen from outside. */
export const SHUT: Openings = {
  isInCockpit: false,
  isCanopyOpen: false,
  isBayOpen: false,
};

/** Where a part is, as far as seeing it goes. */
export type PartPlace =
  | "hidden"
  | "cockpit"
  | "standIn"
  | "bay"
  | "underside"
  | "outside";

/** The name of what a shut canopy shows of the cockpit. */
export const STAND_IN = "SHUT_Cockpit";

const PLACES: readonly (readonly [PartPlace, RegExp])[] = [
  ["hidden", /^(?:CKPT_Hit|SNS_Radar|GUN_)/],
  ["cockpit", /^CKPT_/],
  ["standIn", new RegExp(`^${STAND_IN}`)],
  ["bay", /^(?:BAY_|HP_Bay_)/],
  // What the pilot cannot see from the seat
  ["underside", /^(?:GEAR_|NOZ_|ENG_|DOOR_|LIGHT_)/],
];

/** Where a part is, by its name. */
export const placeOf = (name: string): PartPlace =>
  PLACES.find(([, pattern]) => pattern.test(name))?.[0] ?? "outside";

/**
 * Whether a part can be seen. The jet's insides are half its draws, and are
 * behind a skin or tinted glass until something opens.
 */
export const isPartSeen = (name: string, openings: Openings): boolean => {
  const { isInCockpit, isCanopyOpen, isBayOpen } = openings;

  const isSeen: Readonly<Record<PartPlace, boolean>> = {
    hidden: false,
    cockpit: isInCockpit || isCanopyOpen,
    standIn: !isInCockpit && !isCanopyOpen,
    bay: isBayOpen && !isInCockpit,
    underside: !isInCockpit,
    outside: true,
  };

  return isSeen[placeOf(name)];
};

/** Whether the model itself says a part is not to be drawn. */
export const isHiddenByDefault = (node: Object3D): boolean =>
  (node.userData as { visible_default?: boolean }).visible_default === false;

/** The canopy's glass outside, and the one the pilot sees from the inside. */
const OUTER_GLASS = "Canopy_Glass_Gold";
const INNER_GLASS = "Canopy_Glass_Inner";

/** Whether it is the glass that is out of sight under a shut canopy. */
export const isInnerGlass = ({ name }: Material): boolean =>
  name === INNER_GLASS;

/** Dark, and still showing the seat and the coaming of what stands in. */
const SHUT_COVER = 0.75;
const SHUT_SHEEN = 0.012;
/** The tint of the raised canopy, whose inner glass faces the hangar. */
const RAISED_COVER = 0.38;
const RAISED_SHEEN = 0.05;

/**
 * Shows the parts that can be seen, and none of the others: under a shut
 * canopy, a cockpit coarse enough for its tint.
 */
export const showParts = (model: Object3D, openings: Openings): void => {
  const isCockpitSeen = openings.isInCockpit || openings.isCanopyOpen;

  model.traverse((node) => {
    node.visible = !isHiddenByDefault(node) && isPartSeen(node.name, openings);

    const { material } = node as Partial<Mesh>;

    if (!(material instanceof SheerMaterial)) return;
    if (material.name === OUTER_GLASS) {
      if (isCockpitSeen) material.cover();
      else material.cover(SHUT_COVER, SHUT_SHEEN);
    }
    if (isInnerGlass(material)) {
      if (openings.isInCockpit) material.cover();
      else material.cover(RAISED_COVER, RAISED_SHEEN);
      node.visible = isCockpitSeen;
    }
  });
};
