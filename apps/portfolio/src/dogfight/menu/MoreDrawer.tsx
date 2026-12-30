import { type FC, useCallback, useState } from "react";
import { press } from "@/jet/cockpit/actions";
import type { HelmetSetting } from "@/jet/cockpit/seat";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { FullscreenKey } from "@/shell/FullscreenKey";
import { Icon, type IconName } from "@/shell/Icon";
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

/** What is seen of a key: a round of glass, lit while it is on, and its name under it. */
const Face: FC<{ icon: IconName; name: string }> = ({ icon, name }) => (
  <>
    <span className="touch-face">
      <Icon name={icon} />
    </span>
    <span className="touch-drawer-name">{name}</span>
  </>
);

type HelmetKeyProps = {
  icon: IconName;
  setting: HelmetSetting;
  state: keyof Helmet;
  name: string;
};

const HelmetKey: FC<HelmetKeyProps> = ({ setting, state, icon, name }) => {
  const isOn = useHelmet((helmet) => helmet[state]);
  const press = usePress(useCallback(() => pressSeatKey(setting), [setting]));

  return (
    <button
      type="button"
      className="touch-drawer-key"
      aria-pressed={isOn}
      {...press}
    >
      <Face icon={icon} name={name} />
    </button>
  );
};

type JetKeyProps = {
  dogfight: Dogfight;
  icon: IconName;
  action: "toggleLimiter" | "switchRadar" | "switchWeapon";
  name: string;
  isOn?: boolean;
};

const JetKey: FC<JetKeyProps> = ({ dogfight, action, icon, name, isOn }) => {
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
      <Face icon={icon} name={name} />
    </button>
  );
};

const flipAirBrake = (): void => press("air-brake");

const AirBrakeKey: FC = () => {
  const isOut = useTouchKeys((keys) => keys.isBrakeOut);
  const flip = usePress(flipAirBrake);

  return (
    <button
      type="button"
      className="touch-drawer-key"
      aria-pressed={isOut}
      {...flip}
    >
      <Face icon="airBrake" name="Air brake" />
    </button>
  );
};

const flipGear = (): void => press("gear");

const GearKey: FC = () => {
  const isDown = useCockpit(({ switchedOn }) => switchedOn.has("gear"));
  const flip = usePress(flipGear);

  return (
    <button
      type="button"
      className="touch-drawer-key"
      aria-pressed={isDown}
      {...flip}
    >
      <Face icon="gear" name="Landing gear" />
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
          icon="missile"
          name={isRadarMissile ? "Radar missile" : "Heat missile"}
        />
      ) : null}
      <AirBrakeKey />
      <GearKey />
      <JetKey
        dogfight={dogfight}
        action="switchRadar"
        icon="radar"
        name="Radar"
        isOn={isRadarOn}
      />
      <JetKey
        dogfight={dogfight}
        action="toggleLimiter"
        icon="limiter"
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
      <Face icon="vibration" name="Vibration" />
    </button>
  );
};

const openMenu = (): void => useDogfight.setState({ isPaused: true });

const MenuKey: FC = () => {
  const press = usePress(openMenu, "lift");

  return (
    <button type="button" className="touch-drawer-key" {...press}>
      <Face icon="menu" name="Menu" />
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
            icon="through"
            name="DAS view"
          />
          <HelmetKey
            setting="nightView"
            state="isNightView"
            icon="night"
            name="Night vision"
          />
          <HelmetKey
            setting="thermalView"
            state="isThermalView"
            icon="thermal"
            name="Thermal view"
          />
          <HelmetKey
            setting="helmetMarks"
            state="isMarking"
            icon="marks"
            name="Symbology"
          />
          <VibrationKey />
          <FullscreenKey className="touch-drawer-key">
            <Face icon="larger" name="Fullscreen" />
          </FullscreenKey>
          <MenuKey />
        </div>
      ) : null}
    </div>
  );
};
