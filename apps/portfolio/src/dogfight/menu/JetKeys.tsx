import { type FC, useCallback } from "react";
import { press } from "@/jet/cockpit/actions";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import type { IconName } from "@/shell/Icon";
import { usePress } from "@/shell/usePress";
import type { Dogfight } from "../combat/Dogfight";
import { KeyFace } from "./KeyFace";
import { useTouchKeys } from "./useTouchKeys";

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
      <KeyFace icon={icon} name={name} />
    </button>
  );
};

type LeverKeyProps = {
  icon: IconName;
  control: "air-brake" | "gear";
  name: string;
  isOut: boolean;
};

const LeverKey: FC<LeverKeyProps> = ({ control, icon, name, isOut }) => {
  const flip = usePress(useCallback(() => press(control), [control]));

  return (
    <button
      type="button"
      className="touch-drawer-key"
      aria-pressed={isOut}
      {...flip}
    >
      <KeyFace icon={icon} name={name} />
    </button>
  );
};

/** The keys that say how the jet is set, and change it. */
export const JetKeys: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const isRadarOn = useTouchKeys((keys) => keys.isRadarOn);
  const isLimiterOff = useTouchKeys((keys) => keys.isLimiterOff);
  const isBrakeOut = useTouchKeys((keys) => keys.isBrakeOut);
  const isGearDown = useCockpit(({ switchedOn }) => switchedOn.has("gear"));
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
      <LeverKey
        control="air-brake"
        icon="airBrake"
        name="Air brake"
        isOut={isBrakeOut}
      />
      <LeverKey
        control="gear"
        icon="gear"
        name="Landing gear"
        isOut={isGearDown}
      />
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
