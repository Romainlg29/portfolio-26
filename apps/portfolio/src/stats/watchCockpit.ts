import { answerKindOf } from "@/jet/cockpit/dataEntry/codes";
import { useDataEntry } from "@/jet/cockpit/dataEntry/useDataEntry";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { usePower } from "@/jet/power";
import { useSensors } from "@/jet/sensors";
import { useAct } from "@/stage/useAct";
import { record } from "./record";

const watchSwitches = (): (() => void) =>
  useCockpit.subscribe(({ page, switchedOn }, before) => {
    if (page !== before.page) record("cockpit-page", { page });
    // A procedure that runs by itself throws some, which nobody did
    const isAutomatic = usePower.getState().automatic !== null;

    if (isAutomatic || switchedOn === before.switchedOn) return;

    for (const id of switchedOn) {
      if (!before.switchedOn.has(id)) {
        record("cockpit-switch", { control: id, state: "on" });
      }
    }
    for (const id of before.switchedOn) {
      if (!switchedOn.has(id)) {
        record("cockpit-switch", { control: id, state: "off" });
      }
    }
  });

/** What is tried in the cockpit, and the quick way out of it. */
export const watchCockpit = (): (() => void) => {
  const stops = [
    watchSwitches(),
    useAct.subscribe(({ act }, before) => {
      if (act === "ejection" && act !== before.act) record("ejected");
    }),
    useSensors.subscribe(({ lockedId }, before) => {
      if (lockedId !== null && lockedId !== before.lockedId) {
        record("radar-lock");
      }
    }),
    // Which of its answers, never the line itself
    useDataEntry.subscribe(({ answer }, before) => {
      if (answer !== "" && answer !== before.answer) {
        record("keypad", { answer: answerKindOf(answer) });
      }
    }),
  ];

  return () => {
    for (const stop of stops) stop();
  };
};
