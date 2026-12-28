import { create } from "zustand";
import type { HelmetSetting } from "@/jet/cockpit/seat";

/** How the pilot has set the helmet. It is worn anew for each fight. */
export type Helmet = Readonly<{
  /** Whether the tracks are marked wherever the pilot looks */
  isMarking: boolean;
  /** Whether the jet round the pilot fades, for the world behind it */
  isSeeThrough: boolean;
  /** Whether the world is shown as an infrared camera has it */
  isNightView: boolean;
}>;

const AS_PUT_ON: Helmet = {
  isMarking: true,
  isSeeThrough: false,
  isNightView: false,
};

export const useHelmet = create<Helmet>()(() => AS_PUT_ON);

const KEYS: Readonly<Record<HelmetSetting, keyof Helmet>> = {
  helmetMarks: "isMarking",
  seeThrough: "isSeeThrough",
  nightView: "isNightView",
};

/** Turns one of the helmet's views on, or off again. */
export const toggleHelmet = (setting: HelmetSetting): void => {
  const key = KEYS[setting];

  useHelmet.setState((helmet) => ({ [key]: !helmet[key] }));
};

/** Has the helmet as it was put on. */
export const resetHelmet = (): void => {
  const { isMarking, isSeeThrough, isNightView } = useHelmet.getState();

  if (!isMarking || isSeeThrough || isNightView) useHelmet.setState(AS_PUT_ON);
};
