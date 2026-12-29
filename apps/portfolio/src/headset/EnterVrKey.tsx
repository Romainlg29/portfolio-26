import { Button } from "glisse";
import { type FC, useCallback } from "react";
import { Icon } from "@/shell/Icon";
import { useHeadset } from "./useHeadset";

const HEADSET_ICON = <Icon name="headset" />;

/** On a headset only: puts its wearer in the hangar. */
export const EnterVrKey: FC = () => {
  const enter = useHeadset((state) => state.enter);
  const isPreparing = useHeadset((state) => state.isPreparing);
  const isOpen = useHeadset((state) => state.isOpen);
  const hasFailed = useHeadset((state) => state.hasFailed);
  const press = useCallback(() => void enter?.(), [enter]);

  return (
    <>
      {hasFailed && (
        <p className="corner-note" role="status">
          VR did not start. Reload the page to try again.
        </p>
      )}
      {isPreparing && (
        <Button
          icon={HEADSET_ICON}
          loading
          title="Getting VR ready"
          aria-label="Getting VR ready"
        />
      )}
      {enter && !isOpen && (
        <Button
          icon={HEADSET_ICON}
          title="Enter VR"
          aria-label="Enter VR"
          onClick={press}
        />
      )}
    </>
  );
};
