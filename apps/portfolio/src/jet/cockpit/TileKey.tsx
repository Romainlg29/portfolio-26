import { type FC, useCallback } from "react";
import { useLook } from "@/camera";
import { playCue } from "@/sound/cues";
import { PANEL_AT } from "@/sound/places";
import { useCockpit } from "./useCockpit";

/** One place of the wide screen, as a button out of sight. */
export const TileKey: FC<{
  id: string;
  spoken: string;
  onPress: () => void;
}> = ({ id, spoken, onPress }) => {
  const focus = useCallback(() => {
    useCockpit.setState({ focusedTile: id });
    // Who reads the dogfight's menu looks at the screen as it is
    if (useCockpit.getState().page !== "dogfight") {
      useLook.getState().turnTo({ yawRadians: 0, pitchRadians: 0 });
    }
  }, [id]);
  const blur = useCallback(
    () => useCockpit.setState({ focusedTile: null }),
    [],
  );
  const press = useCallback(() => {
    playCue("tile", PANEL_AT);
    onPress();
  }, [onPress]);

  return (
    <button type="button" onFocus={focus} onBlur={blur} onClick={press}>
      {spoken}
    </button>
  );
};
