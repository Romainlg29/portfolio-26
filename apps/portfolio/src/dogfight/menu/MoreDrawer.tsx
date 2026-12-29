import { type FC, useCallback, useState } from "react";
import type { HelmetSetting } from "@/jet/cockpit/seat";
import { FullscreenKey } from "@/shell/FullscreenKey";
import { usePress } from "@/shell/usePress";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { canFeel, isVibrationOn } from "../haptics/vibration";
import { useControls } from "../input/useControls";
import { type Helmet, useHelmet } from "../hud/useHelmet";
import { pressSeatKey } from "../seat/seatKeys";
import { keepTouch } from "./keepTouch";
import { TouchPicture } from "./TouchPicture";
import { useTouchKeys } from "./useTouchKeys";

type HelmetKeyProps = {
  setting: HelmetSetting;
  state: keyof Helmet;
  name: string;
};

const HelmetKey: FC<HelmetKeyProps> = ({ setting, state, name }) => {
  const isOn = useHelmet((helmet) => helmet[state]);
  const press = usePress(useCallback(() => pressSeatKey(setting), [setting]));

  return (
    <button
      type="button"
      className="touch-drawer-key"
      aria-pressed={isOn}
      {...press}
    >
      {name}
    </button>
  );
};

type JetKeyProps = {
  dogfight: Dogfight;
  action: "toggleLimiter" | "switchRadar" | "switchWeapon";
  name: string;
  isOn?: boolean;
};

const JetKey: FC<JetKeyProps> = ({ dogfight, action, name, isOn }) => {
  const press = usePress(
    useCallback(() => dogfight.combat.act(action), [dogfight, action]),
  );

  return (
    <button
      type="button"
      className="touch-drawer-key"
      aria-pressed={isOn}
      {...press}
    >
      {name}
    </button>
  );
};

/** The keys that say how the jet is set, and change it. */
const JetKeys: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const isRadarOn = useTouchKeys((keys) => keys.isRadarOn);
  const isLimiterOff = useTouchKeys((keys) => keys.isLimiterOff);
  const hasMissiles = useTouchKeys(({ isGunsOnly }) => !isGunsOnly);
  const isRadarMissile = useTouchKeys(
    ({ weapon }) => weapon === "aam_long_range",
  );

  return (
    <>
      {hasMissiles ? (
        <JetKey
          dogfight={dogfight}
          action="switchWeapon"
          name={isRadarMissile ? "Radar missile" : "Heat missile"}
        />
      ) : null}
      <JetKey
        dogfight={dogfight}
        action="switchRadar"
        name="Radar"
        isOn={isRadarOn}
      />
      <JetKey
        dogfight={dogfight}
        action="toggleLimiter"
        name="AoA limiter"
        isOn={!isLimiterOff}
      />
    </>
  );
};

/** Only where the phone can: there is no saying so of the others. */
const VibrationKey: FC = () => {
  const isOn = useControls((controls) => isVibrationOn(controls.isVibrationOn));
  const press = usePress(
    useCallback(() => useControls.setState({ isVibrationOn: !isOn }), [isOn]),
  );

  if (!canFeel()) return null;

  return (
    <button
      type="button"
      className="touch-drawer-key"
      aria-pressed={isOn}
      {...press}
    >
      Vibration
    </button>
  );
};

const openMenu = (): void => useDogfight.setState({ isPaused: true });

const MenuKey: FC = () => {
  const press = usePress(openMenu, "lift");

  return (
    <button type="button" className="touch-drawer-key" {...press}>
      Menu
    </button>
  );
};

/**
 * All that is pressed now and then, behind one key: the screen stays clear for
 * flying.
 */
export const MoreDrawer: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const [isOpen, setIsOpen] = useState(false);
  const flip = usePress(useCallback(() => setIsOpen((was) => !was), []));

  return (
    <div className="touch-more">
      <button
        ref={keepTouch}
        type="button"
        className="touch-more-key"
        aria-label={isOpen ? "Close" : "More"}
        aria-expanded={isOpen}
        {...flip}
      >
        <span className="touch-face">
          <TouchPicture name={isOpen ? "close" : "more"} />
        </span>
      </button>
      {isOpen ? (
        <div className="touch-drawer glass-sheet">
          <JetKeys dogfight={dogfight} />
          <HelmetKey
            setting="seeThrough"
            state="isSeeThrough"
            name="DAS view"
          />
          <HelmetKey
            setting="nightView"
            state="isNightView"
            name="Night vision"
          />
          <HelmetKey
            setting="thermalView"
            state="isThermalView"
            name="Thermal view"
          />
          <HelmetKey setting="helmetMarks" state="isMarking" name="Symbology" />
          <VibrationKey />
          <FullscreenKey className="touch-drawer-key" />
          <MenuKey />
        </div>
      ) : null}
    </div>
  );
};
