import { useCockpit } from "@/jet/cockpit/useCockpit";

/** What the knobs of a cockpit leave of a tone: 1 where they are left. */
export const volumeOf = (knob: "first-volume" | "second-volume"): number => {
  const { knobs } = useCockpit.getState();

  return 4 * (knobs[knob] ?? 0.5) * (knobs["panel-volume"] ?? 0.5);
};
