import { type FC, useCallback } from "react";
import type { KnownPasskey } from "./accountServer";
import { addPasskey, removePasskey } from "./deeds";
import { useAccount } from "./useAccount";

const MILLISECONDS = 1000;

export const formatDay = (seconds: number): string =>
  new Date(seconds * MILLISECONDS).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const Passkey: FC<{ passkey: KnownPasskey; canGo: boolean }> = ({
  passkey: { id, name, addedAt, usedAt },
  canGo,
}) => {
  const remove = useCallback(() => removePasskey(id), [id]);

  return (
    <li>
      <span>
        <strong>{name}</strong>
        <span className="help">
          Added {formatDay(addedAt)}, last used {formatDay(usedAt)}
        </span>
      </span>
      {canGo && (
        <button
          aria-label={`Remove ${name}, added ${formatDay(addedAt)}`}
          onClick={remove}
        >
          Remove
        </button>
      )}
    </li>
  );
};

/** What signs in, one for each kind of device. */
export const Passkeys: FC<{ passkeys: readonly KnownPasskey[] }> = ({
  passkeys,
}) => {
  const isBusy = useAccount((state) => state.isBusy);

  return (
    <section>
      <h2>Passkeys</h2>
      <p className="help">
        With a second one, on another device, you do not depend on the first.
      </p>
      <ul className="passkeys">
        {passkeys.map((passkey) => (
          <Passkey
            key={passkey.id}
            passkey={passkey}
            canGo={passkeys.length > 1 && !isBusy}
          />
        ))}
      </ul>
      <div className="keys">
        <button disabled={isBusy} onClick={addPasskey}>
          Add a passkey
        </button>
      </div>
    </section>
  );
};
