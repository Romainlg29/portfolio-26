import { type FC, useCallback, useState } from "react";
import type { HelmetSetting } from "@/jet/cockpit/seat";
import { FullscreenKey } from "@/shell/FullscreenKey";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { type Helmet, useHelmet } from "../hud/useHelmet";
import { pressSeatKey } from "../seat/seatKeys";
import { usePress } from "./usePress";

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
};

const JetKey: FC<JetKeyProps> = ({ dogfight, action, name }) => {
  const press = usePress(
    useCallback(() => dogfight.combat.act(action), [dogfight, action]),
  );

  return (
    <button type="button" className="touch-drawer-key" {...press}>
      {name}
    </button>
  );
};

const openMenu = (): void => useDogfight.setState({ isPaused: true });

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
        type="button"
        className="touch-drawer-key"
        aria-expanded={isOpen}
        {...flip}
      >
        {isOpen ? "Close" : "More"}
      </button>
      {isOpen ? (
        <div className="touch-drawer">
          <HelmetKey setting="seeThrough" state="isSeeThrough" name="DAS" />
          <HelmetKey setting="nightView" state="isNightView" name="Night" />
          <HelmetKey
            setting="thermalView"
            state="isThermalView"
            name="Thermal"
          />
          <HelmetKey setting="helmetMarks" state="isMarking" name="Marks" />
          <JetKey dogfight={dogfight} action="switchRadar" name="Radar" />
          <JetKey dogfight={dogfight} action="switchWeapon" name="Weapon" />
          <JetKey dogfight={dogfight} action="toggleLimiter" name="Limiter" />
          <FullscreenKey className="touch-drawer-key" />
          <button type="button" className="touch-drawer-key" onClick={openMenu}>
            Menu
          </button>
        </div>
      ) : null}
    </div>
  );
};
