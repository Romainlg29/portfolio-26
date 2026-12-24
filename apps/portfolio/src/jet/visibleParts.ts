import type { Object3D } from "three";

/** Which of the jet's insides can be seen. */
export type Openings = {
  isInCockpit: boolean;
  isCanopyOpen: boolean;
  isBayOpen: boolean;
};

const NEVER = /^(?:CKPT_Hit|SNS_Radar|GUN_)/;
const COCKPIT = /^CKPT_/;
const BAY = /^(?:BAY_|DOOR_BayInside_|HP_Bay_)/;
/** What the pilot cannot see from the seat */
const UNDERSIDE = /^(?:GEAR_|NOZ_|ENG_|DOOR_|LIGHT_)/;

/**
 * Whether a part can be seen. The jet's insides are half its draws, and are
 * behind a skin or gold glass until something opens.
 */
export const isPartSeen = (name: string, openings: Openings): boolean => {
  if (NEVER.test(name)) return false;
  if (COCKPIT.test(name)) return openings.isInCockpit || openings.isCanopyOpen;
  if (BAY.test(name)) return openings.isBayOpen && !openings.isInCockpit;

  return !(openings.isInCockpit && UNDERSIDE.test(name));
};

const isHiddenByDefault = (node: Object3D): boolean =>
  (node.userData as { visible_default?: boolean }).visible_default === false;

/** Shows the parts that can be seen, and none of the others. */
export const showParts = (model: Object3D, openings: Openings): void => {
  model.traverse((node) => {
    node.visible = !isHiddenByDefault(node) && isPartSeen(node.name, openings);
  });
};
