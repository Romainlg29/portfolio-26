import type { FC, SubmitEvent } from "react";
import { createAccount, recover, signIn } from "./deeds";
import { useAccount } from "./useAccount";

const read = (event: SubmitEvent<HTMLFormElement>, name: string): string => {
  event.preventDefault();

  return String(new FormData(event.currentTarget).get(name) ?? "").trim();
};

const create = (event: SubmitEvent<HTMLFormElement>): void =>
  createAccount(read(event, "username"));

const comeBack = (event: SubmitEvent<HTMLFormElement>): void =>
  recover(read(event, "code"));

type FormProps = { isBusy: boolean };

const Creation: FC<FormProps> = ({ isBusy }) => (
  <section>
    <h2>Create an account</h2>
    <p>
      There is no password and no email. Your device makes a passkey, and you
      sign in with your finger, your face or its PIN.
    </p>
    <form onSubmit={create}>
      <label>
        Username
        <input
          name="username"
          required
          minLength={3}
          maxLength={20}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <p className="help">
        Everybody sees it, so do not take your real name. 3 to 20 letters,
        digits, - or _. What you flew in this browser so far comes along.
      </p>
      <button disabled={isBusy}>Create an account</button>
    </form>
  </section>
);

const Recovery: FC<FormProps> = ({ isBusy }) => (
  <section>
    <h2>Lost your passkeys?</h2>
    <form onSubmit={comeBack}>
      <label>
        Recovery code
        <input
          name="code"
          required
          placeholder="ABCDE-FGHJK-MNPQR-STUVW"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </label>
      <button disabled={isBusy}>Get back in with a new passkey</button>
    </form>
  </section>
);

/** For whoever is not signed in. */
export const Welcome: FC = () => {
  const isBusy = useAccount((state) => state.isBusy);

  return (
    <>
      <p>
        An account keeps your rating, stars, paints and settings, and has them
        in every browser you sign in with.
      </p>
      <section>
        <h2>Sign in</h2>
        <p className="help">
          This browser then takes over the settings of your account.
        </p>
        <button className="main" disabled={isBusy} onClick={signIn}>
          Sign in with a passkey
        </button>
      </section>
      <Creation isBusy={isBusy} />
      <Recovery isBusy={isBusy} />
    </>
  );
};
