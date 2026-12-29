import { FULL_FUEL_KILOGRAMS } from "@/jet/fuel";
import type { Battle } from "../net/messages";

/**
 * What each battle begins with inside the jet, as `Terms` in
 * `crates/combat/src/battle.rs` has it. A fight that is come back to does not
 * tell it any more, as some is burnt. Tanks under the wings come on top.
 */
export const INTERNAL_FUEL_KILOGRAMS: Readonly<Record<Battle, number>> = {
  dogfight: FULL_FUEL_KILOGRAMS,
  bvr: 4200,
  guns: FULL_FUEL_KILOGRAMS,
};
