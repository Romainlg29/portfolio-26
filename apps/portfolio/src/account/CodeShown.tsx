import type { FC } from "react";
import { showCode } from "./link";
import { useAccount } from "./useAccount";

const HALF = 4;

/** For a browser without a passkey of the owner's, such as a headset's. */
export const CodeShown: FC = () => {
  const code = useAccount((state) => state.link);
  const isBusy = useAccount((state) => state.isBusy);

  return (
    <section>
      <h2>In a headset?</h2>
      {code === null ? (
        <>
          <p>
            Get a code here, and type it on a phone or computer where you are
            signed in.
          </p>
          <button disabled={isBusy} onClick={showCode}>
            Show a code
          </button>
        </>
      ) : (
        <>
          <p>
            On a phone or computer where you are signed in, on the same Wi-Fi,
            open {location.host}/account and type this under “Sign in a
            headset”:
          </p>
          <p className="shown">
            {code.slice(0, HALF)}-{code.slice(HALF)}
          </p>
          <p className="help">It is good for five minutes. Keep this open.</p>
        </>
      )}
    </section>
  );
};
