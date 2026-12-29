import { type FC, useCallback } from "react";
import { useHeadset } from "./useHeadset";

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
        <button type="button" className="corner-key" disabled>
          Getting VR ready…
        </button>
      )}
      {enter && !isOpen && (
        <button type="button" className="corner-key" onClick={press}>
          Enter VR
        </button>
      )}
    </>
  );
};
