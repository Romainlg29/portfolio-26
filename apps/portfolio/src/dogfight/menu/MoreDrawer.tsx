import { type FC, useCallback, useState } from "react";
import type { HelmetSetting } from "@/jet/cockpit/seat";
import { FullscreenKey } from "@/shell/FullscreenKey";
import type { IconName } from "@/shell/Icon";
import { usePress } from "@/shell/usePress";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { canFeel, isVibrationOn } from "../haptics/vibration";
import { useControls } from "../input/useControls";
import { type Helmet, useHelmet } from "../hud/useHelmet";
import { pressSeatKey } from "../seat/seatKeys";
import { JetKeys } from "./JetKeys";
import { keepTouch } from "./keepTouch";
import { KeyFace } from "./KeyFace";
import { TouchPicture } from "./TouchPicture";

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
      <KeyFace icon={icon} name={name} />
    </button>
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
      <KeyFace icon="vibration" name="Vibration" />
    </button>
  );
};

const openMenu = (): void => useDogfight.setState({ isPaused: true });

const MenuKey: FC = () => {
  const press = usePress(openMenu, "lift");

  return (
    <button type="button" className="touch-drawer-key" {...press}>
      <KeyFace icon="menu" name="Menu" />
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
            <KeyFace icon="larger" name="Fullscreen" />
          </FullscreenKey>
          <MenuKey />
        </div>
      ) : null}
    </div>
  );
};
