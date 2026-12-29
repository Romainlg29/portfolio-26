import { type FC, useEffect } from "react";
import { Icon } from "@/shell/Icon";
import { CodeShown } from "./CodeShown";
import { Owned } from "./Owned";
import { canPasskeys } from "./askPasskey";
import { RecoveryCodes } from "./RecoveryCodes";
import { refresh, useAccount } from "./useAccount";
import { Welcome } from "./Welcome";

const again = (): void => void refresh();

const Content: FC = () => {
  const status = useAccount((state) => state.status);
  const overview = useAccount((state) => state.overview);
  const codes = useAccount((state) => state.codes);

  if (codes) return <RecoveryCodes codes={codes} />;
  if (status === null) return <p>One moment</p>;
  if (status === "none") return <p>There are no accounts here yet.</p>;
  if (status === "unreachable") {
    return (
      <>
        <p>The server does not answer.</p>
        <button onClick={again}>Try again</button>
      </>
    );
  }
  if (overview) return <Owned overview={overview} />;
  if (canPasskeys()) return <Welcome />;

  return (
    <>
      <p>This browser knows no passkeys. Update it, or use another one.</p>
      <CodeShown />
    </>
  );
};

const Word: FC = () => {
  const word = useAccount((state) => state.word);

  return (
    <p
      className={word?.isTrouble === true ? "word trouble" : "word"}
      role="status"
    >
      {word?.text}
    </p>
  );
};

/** Everything that has to do with the account of a pilot. */
export const AccountPage: FC = () => {
  const username = useAccount((state) => state.overview?.username);

  useEffect(again, []);

  return (
    <>
      <nav>
        <a
          className="glass glass-key"
          data-icon="only"
          href="/dogfight/"
          aria-label="Back to the dogfight"
          title="Back to the dogfight"
        >
          <Icon name="back" />
        </a>
      </nav>
      <h1>{username ?? "Account"}</h1>
      <Word />
      <Content />
      <a className="row" href="/privacy/">
        What is kept of you, and for how long
      </a>
    </>
  );
};
