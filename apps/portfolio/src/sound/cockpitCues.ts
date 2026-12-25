import {
  type ControlId,
  type ControlKind,
  controlNamed,
} from "@/jet/cockpit/controls";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { type CueName, playCue } from "./cues";
import { cockpitPlace } from "./places";

/** What a control that stays where it is put sounds like as it goes there. */
const SWITCHED: ReadonlyMap<ControlKind, CueName> = new Map([
  ["guard", "guard"],
  ["toggle", "switch"],
]);
/** Clicks a knob has over its travel. */
const DETENTS = 12;

const click = (id: ControlId, name: CueName | undefined): void => {
  if (name) playCue(name, cockpitPlace(controlNamed(id).node));
};

/** Those in one of two sets, and not in both. */
const changed = (
  left: ReadonlySet<ControlId>,
  right: ReadonlySet<ControlId>,
): ControlId[] => [
  ...[...left].filter((id) => !right.has(id)),
  ...[...right].filter((id) => !left.has(id)),
];

const detentOf = (share = 0): number => Math.round(share * DETENTS);

/**
 * Hears the cockpit's controls as they move, whoever moves them: a hand, a
 * key, or the sequence that starts the engines by itself.
 * @returns How to stop
 */
export const hearCockpit = (): (() => void) =>
  useCockpit.subscribe((now, before) => {
    if (now.switchedOn !== before.switchedOn) {
      for (const id of changed(now.switchedOn, before.switchedOn)) {
        click(id, SWITCHED.get(controlNamed(id).kind));
      }
    }
    if (now.pressed !== before.pressed) {
      for (const id of now.pressed) {
        if (!before.pressed.has(id)) click(id, "push");
      }
    }
    if (now.knobs === before.knobs) return;

    for (const [id, share] of Object.entries(now.knobs)) {
      const knob = id as ControlId;

      if (detentOf(share) !== detentOf(before.knobs[knob])) {
        click(knob, "detent");
      }
    }
  });
