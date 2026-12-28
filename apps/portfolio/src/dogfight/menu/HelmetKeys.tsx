import { type FC, useCallback } from "react";
import { type Helmet, useHelmet } from "../hud/useHelmet";
import { pressSeatKey } from "../seat/seatKeys";

type HelmetKeyProps = {
  setting: "seeThrough" | "nightView" | "helmetMarks";
  state: keyof Helmet;
  name: string;
};

const HelmetKey: FC<HelmetKeyProps> = ({ setting, state, name }) => {
  const isOn = useHelmet((helmet) => helmet[state]);
  const press = useCallback(() => pressSeatKey(setting), [setting]);

  return (
    <button
      type="button"
      className="touch-helmet-key"
      aria-pressed={isOn}
      // As the other keys of a fight: a second finger makes no click
      onPointerDown={press}
    >
      {name}
    </button>
  );
};

/** The helmet's views, for a screen that is touched. */
export const HelmetKeys: FC = () => (
  <div className="touch-helmet">
    <HelmetKey setting="seeThrough" state="isSeeThrough" name="DAS" />
    <HelmetKey setting="nightView" state="isNightView" name="Night" />
    <HelmetKey setting="helmetMarks" state="isMarking" name="Marks" />
  </div>
);
