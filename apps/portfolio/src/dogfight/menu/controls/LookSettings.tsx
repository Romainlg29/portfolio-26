import { type ChangeEvent, type FC, useCallback } from "react";
import { useControls } from "../../input/useControls";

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

/** Which way a drag turns the pilot's head. */
export const LookSettings: FC = () => (
  <fieldset className="look-settings">
    <legend>Looking round with a drag</legend>
    <Inversion setting="isLookUpInverted" name="Invert up and down" />
    <Inversion setting="isLookAsideInverted" name="Invert left and right" />
  </fieldset>
);
