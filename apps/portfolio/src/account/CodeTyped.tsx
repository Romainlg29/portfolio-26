import type { FC, SubmitEvent } from "react";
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
            On the headset, open this page and choose “Show a code”.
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
