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
  /** Whether the jet's own cameras still give it a picture */
  hasCameras: boolean;
}>;

const AS_PUT_ON: Helmet = {
  isMarking: true,
  isSeeThrough: false,
  isNightView: false,
  isThermalView: false,
  hasCameras: true,
};

export const useHelmet = create<Helmet>()(() => AS_PUT_ON);

const KEYS: Readonly<
  Record<HelmetSetting, Exclude<keyof Helmet, "hasCameras">>
> = {
  helmetMarks: "isMarking",
  seeThrough: "isSeeThrough",
  nightView: "isNightView",
  thermalView: "isThermalView",
};

/** What the jet's cameras see: the night view is the helmet's own. */
const needsCameras = (setting: HelmetSetting): boolean =>
  setting === "seeThrough" || setting === "thermalView";

/** Turns one of the helmet's views on, or off again, if it has a picture. */
export const toggleHelmet = (setting: HelmetSetting): void => {
  const key = KEYS[setting];

  if (needsCameras(setting) && !useHelmet.getState().hasCameras) return;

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
  const { isNightView, isThermalView, hasCameras } = useHelmet.getState();

  if (!hasCameras) return "nightView";

  return isNightView || isThermalView ? "thermalView" : "nightView";
};

/** Says whether the jet's cameras work: what they show goes with them. */
export const setCameras = (hasCameras: boolean): void => {
  if (useHelmet.getState().hasCameras === hasCameras) return;

  useHelmet.setState({
    hasCameras,
    ...(!hasCameras && { isSeeThrough: false, isThermalView: false }),
  });
};

/** Has the helmet as it was put on. */
export const resetHelmet = (): void => {
  const helmet = useHelmet.getState();
  const isAsPutOn = Object.entries(AS_PUT_ON).every(
    ([key, value]) => helmet[key as keyof Helmet] === value,
  );

  if (!isAsPutOn) useHelmet.setState(AS_PUT_ON);
};
