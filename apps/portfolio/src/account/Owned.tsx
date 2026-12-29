import {
  type ChangeEvent,
  type FC,
  type SubmitEvent,
  useCallback,
  useState,
} from "react";
import type { Overview } from "./accountServer";
import {
  changeUsername,
  deleteAccount,
  exportAccount,
  renewCodes,
  signOut,
  signOutEverywhere,
} from "./deeds";
import { formatDay, Passkeys } from "./Passkeys";
import { CodeTyped } from "./CodeTyped";
import { readField } from "./readField";
import { useAccount } from "./useAccount";

const rename = (event: SubmitEvent<HTMLFormElement>): void =>
  changeUsername(readField(event, "username"));

const Username: FC<{ isBusy: boolean; username: string }> = ({
  isBusy,
  username,
}) => (
  <section>
    <h2>Username</h2>
    <form onSubmit={rename}>
      <label>
        New username
        <input
          key={username}
          name="username"
          required
          minLength={3}
          maxLength={20}
          defaultValue={username}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <p className="help">
        Everybody sees it, also in the fights you have flown.
      </p>
      <button disabled={isBusy}>Change it</button>
    </form>
  </section>
);

const Deletion: FC<{ isBusy: boolean; username: string }> = ({
  isBusy,
  username,
}) => {
  const [typed, setTyped] = useState("");
  const type = useCallback(
    ({ target }: ChangeEvent<HTMLInputElement>) => setTyped(target.value),
    [],
  );

  return (
    <section>
      <h2>Delete the account</h2>
      <p>
        Your rating, stars, settings and training flights go for good. Fights
        with others stay, without your name.
      </p>
      <label>
        Type {username} to be sure
        <input
          value={typed}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={type}
        />
      </label>
      <button
        className="danger"
        disabled={isBusy || typed.trim() !== username}
        onClick={deleteAccount}
      >
        Delete it for good
      </button>
    </section>
  );
};

/** For whoever is signed in. */
export const Owned: FC<{ overview: Overview }> = ({ overview }) => {
  const isBusy = useAccount((state) => state.isBusy);
  const { username, createdAt, passkeys, recoveryCodes, sessions } = overview;

  return (
    <>
      <p>You are signed in. Your account is from {formatDay(createdAt)}.</p>
      <div className="keys">
        <button disabled={isBusy} onClick={signOut}>
          Sign out
        </button>
        {sessions > 1 && (
          <button disabled={isBusy} onClick={signOutEverywhere}>
            Sign out in all {sessions} browsers
          </button>
        )}
      </div>
      <Passkeys passkeys={passkeys} />
      <CodeTyped />
      <section>
        <h2>Recovery codes</h2>
        <p>
          {recoveryCodes} left. New ones take the place of all you have now.
        </p>
        <button disabled={isBusy} onClick={renewCodes}>
          Get new codes
        </button>
      </section>
      <Username isBusy={isBusy} username={username} />
      <section>
        <h2>Your data</h2>
        <p>All that is kept of you, in one file that programs can read.</p>
        <button disabled={isBusy} onClick={exportAccount}>
          Download it
        </button>
      </section>
      <Deletion isBusy={isBusy} username={username} />
    </>
  );
};
