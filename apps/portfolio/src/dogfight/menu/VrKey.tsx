import { type FC, useCallback } from "react";
import { isHeadset } from "@/quality/isHeadset";
import { useVr } from "../vr/useVr";

/** On a headset: takes its wearer into the cockpit. */
export const VrKey: FC = () => {
  const enter = useVr((state) => state.enter);
  const isOpen = useVr((state) => state.isOpen);
  const hasFailed = useVr((state) => state.hasFailed);
  const press = useCallback(() => void enter?.(), [enter]);

  if (!isHeadset()) return null;

  return (
    <section>
      <h2>In your headset</h2>
      <div className="keys">
        <button
          type="button"
          className="key main"
          disabled={!enter || isOpen}
          onClick={press}
        >
          Fly in VR
        </button>
      </div>
      {hasFailed && (
        <p className="refusal" role="alert">
          VR did not start. Reload the page to try again.
        </p>
      )}
    </section>
  );
};
