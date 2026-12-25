import { create } from "zustand";
import { say } from "./useCockpit";

export type TestName = "radar" | "defence";

type Step = readonly [part: string, result: string];

/** What each test goes through. None drives a transmitter: it says so. */
export const TESTS: Readonly<Record<TestName, readonly Step[]>> = {
  radar: [
    ["Processor", "Pass"],
    ["Receiver", "Pass"],
    ["Array control", "Pass"],
    ["Cooling", "Pass"],
    ["Transmitter", "Not driven"],
  ],
  defence: [
    ["Jammer", "Pass"],
    ["Receiver", "Pass"],
    ["Dispensers", "Pass"],
    ["Transmitter", "Not driven"],
  ],
};

const SPOKEN: Readonly<Record<TestName, string>> = {
  radar: "Radar",
  defence: "Defence",
};

const STEP_MILLISECONDS = 420;

/** How many steps a test that goes on has done. Null, as at power-up: all. */
export const useBuiltInTests = create<Record<TestName, number | null>>()(
  () => ({ radar: null, defence: null }),
);

export const isTesting = (name: TestName): boolean =>
  useBuiltInTests.getState()[name] !== null;

const goOn = (name: TestName): void => {
  const done = (useBuiltInTests.getState()[name] ?? 0) + 1;

  if (done < TESTS[name].length) {
    useBuiltInTests.setState({ [name]: done });
    setTimeout(() => goOn(name), STEP_MILLISECONDS);
  } else {
    useBuiltInTests.setState({ [name]: null });
    say(`${SPOKEN[name]} test: pass, nothing radiated`);
  }
};

export const runTest = (name: TestName): void => {
  if (isTesting(name)) return;

  useBuiltInTests.setState({ [name]: 0 });
  say(`${SPOKEN[name]} test: running, transmitter not driven`);
  setTimeout(() => goOn(name), STEP_MILLISECONDS);
};

/** Each part with how it stands now. */
export const readTest = (name: TestName): readonly Step[] => {
  const done = useBuiltInTests.getState()[name] ?? TESTS[name].length;

  return TESTS[name].map(([part, result], index): Step => {
    if (index < done) return [part, result];

    return [part, index === done ? "Testing" : "–"];
  });
};
