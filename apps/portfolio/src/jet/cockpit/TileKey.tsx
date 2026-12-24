import { type FC, useCallback } from "react";
import { useLook } from "@/camera";
import { useCockpit } from "./useCockpit";

/** One place of the wide screen, as a button out of sight. */
export const TileKey: FC<{
  id: string;
  spoken: string;
  onPress: () => void;
}> = ({ id, spoken, onPress }) => {
  const focus = useCallback(() => {
    useCockpit.setState({ focusedTile: id });
    useLook.getState().turnTo({ yawRadians: 0, pitchRadians: 0 });
  }, [id]);
  const blur = useCallback(
    () => useCockpit.setState({ focusedTile: null }),
    [],
  );

  return (
    <button type="button" onFocus={focus} onBlur={blur} onClick={onPress}>
      {spoken}
    </button>
  );
};
