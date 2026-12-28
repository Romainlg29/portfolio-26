import { create } from "zustand";
import type { HelmetSetting } from "@/jet/cockpit/seat";

/** How the pilot has set the helmet. It is worn anew for each fight. */
export type Helmet = Readonly<{
  /** Whether the tracks are marked wherever the pilot looks */
  isMarking: boolean;
  /** Whether the jet round the pilot fades, for the world behind it */
  isSeeThrough: boolean;
  /** Whether the light there is gets amplified, for the world to be seen by it */
  isNightView: boolean;
  /** Whether it is shown by its warmth alone, whatever light there is */
  isThermalView: boolean;
}>;

const AS_PUT_ON: Helmet = {
  isMarking: true,
  isSeeThrough: false,
  isNightView: false,
  isThermalView: false,
};

export const useHelmet = create<Helmet>()(() => AS_PUT_ON);

const KEYS: Readonly<Record<HelmetSetting, keyof Helmet>> = {
  helmetMarks: "isMarking",
  seeThrough: "isSeeThrough",
  nightView: "isNightView",
  thermalView: "isThermalView",
};

/** Turns one of the helmet's views on, or off again. */
export const toggleHelmet = (setting: HelmetSetting): void => {
  const key = KEYS[setting];

  useHelmet.setState((helmet) => ({
    // One picture at a time: either camera puts the other away
    ...(isCamera(setting) && NO_CAMERA),
    [key]: !helmet[key],
  }));
};

const NO_CAMERA = { isNightView: false, isThermalView: false };

const isCamera = (setting: HelmetSetting): boolean =>
  setting === "nightView" || setting === "thermalView";

/**
 * What one button for both cameras turns next: night vision, on to the thermal
 * picture, and back to the bare eyes.
 */
export const nextCamera = (): "nightView" | "thermalView" => {
  const { isNightView, isThermalView } = useHelmet.getState();

  return isNightView || isThermalView ? "thermalView" : "nightView";
};

/** Has the helmet as it was put on. */
export const resetHelmet = (): void => {
  const { isMarking, isSeeThrough, isNightView, isThermalView } =
    useHelmet.getState();

  if (!isMarking || isSeeThrough || isNightView || isThermalView) {
    useHelmet.setState(AS_PUT_ON);
  }
};
