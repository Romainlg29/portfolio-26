import { type ChangeEvent, type FC, useCallback } from "react";
import { MOUSE_SPEED, useControls } from "../../input/useControls";

type InversionProps = {
  setting: "isLookUpInverted" | "isLookAsideInverted";
  name: string;
};

const Inversion: FC<InversionProps> = ({ setting, name }) => {
  const isOn = useControls((state) => state[setting]);
  const change = useCallback(
    ({ target }: ChangeEvent<HTMLInputElement>) =>
      useControls.setState({ [setting]: target.checked }),
    [setting],
  );

  return (
    <label>
      <input type="checkbox" checked={isOn} onChange={change} />
      {name}
    </label>
  );
};

const changeSpeed = ({ target }: ChangeEvent<HTMLInputElement>): void =>
  useControls.setState({ mouseSpeed: target.valueAsNumber });

const MouseSpeed: FC = () => {
  const speed = useControls(({ mouseSpeed }) => mouseSpeed);

  return (
    <label>
      Mouse speed
      <input
        type="range"
        min={MOUSE_SPEED.least}
        max={MOUSE_SPEED.most}
        step={MOUSE_SPEED.step}
        value={speed}
        onChange={changeSpeed}
      />
      <output>{speed.toFixed(1)}</output>
    </label>
  );
};

/** How the pilot's head is turned: how fast, and which way. */
export const LookSettings: FC = () => (
  <fieldset className="look-settings">
    <legend>Looking round</legend>
    <p>
      Click the picture, then move the mouse. Escape gives it back. On a
      controller it is the right stick, and on a phone a drag.
    </p>
    <MouseSpeed />
    <Inversion setting="isLookUpInverted" name="Invert up and down" />
    <Inversion setting="isLookAsideInverted" name="Invert left and right" />
  </fieldset>
);
