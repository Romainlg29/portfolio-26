import type { FC, SubmitEvent } from "react";
import { showOffer } from "./offer";
import { letIn, lookAtCode, turnAway } from "./link";
import { readField } from "./readField";
import { useAccount } from "./useAccount";

const look = (event: SubmitEvent<HTMLFormElement>): void =>
  lookAtCode(readField(event, "code"));

/** Where the owner lets in a browser that shows a code. */
export const CodeTyped: FC = () => {
  const guest = useAccount((state) => state.guest);
  const isBusy = useAccount((state) => state.isBusy);

  return (
    <section>
      <h2>Sign in a headset</h2>
      {guest ? (
        <>
          <p>
            <strong>{guest.name}</strong> wants to sign in as you. Is its code
            on a screen in front of you? If somebody has sent it to you, say no:
            they would be in your account.
          </p>
          <div className="keys">
            <button disabled={isBusy} onClick={letIn}>
              Yes, let it in
            </button>
            <button disabled={isBusy} onClick={turnAway}>
              No
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={look}>
          <p className="help">
            A Quest 3 or 3S can read a QR code with its camera: there, choose
            Account and “Scan a QR code”.
          </p>
          <button type="button" disabled={isBusy} onClick={showOffer}>
            Show a QR code
          </button>
          <p className="help">
            Or choose “Show a code” there, and type it here.
          </p>
          <label>
            Code on the headset
            <input
              name="code"
              required
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </label>
          <button disabled={isBusy}>Go on</button>
        </form>
      )}
    </section>
  );
};
