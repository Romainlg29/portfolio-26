import { type ChangeEvent, type FC, useCallback, useState } from "react";
import { keepFile } from "./keepFile";
import { useAccount } from "./useAccount";

const done = (): void => useAccount.setState({ codes: null });

const write = (codes: readonly string[]): string =>
  `Recovery codes for ${location.host}, each good for once:\n\n${codes.join("\n")}\n`;

/** The only time that anybody sees them. */
export const RecoveryCodes: FC<{ codes: readonly string[] }> = ({ codes }) => {
  const [isKept, setIsKept] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const save = useCallback(
    () => keepFile("recovery-codes.txt", write(codes)),
    [codes],
  );
  const copy = useCallback(() => {
    navigator.clipboard.writeText(write(codes)).then(
      () => setIsCopied(true),
      () => {
        // They can still be marked, or saved as a file
      },
    );
  }, [codes]);
  const agree = useCallback(
    ({ target }: ChangeEvent<HTMLInputElement>) => setIsKept(target.checked),
    [],
  );

  return (
    <section>
      <h2>Keep these recovery codes</h2>
      <p>
        If you lose your passkeys, one of these codes lets you back in. Nothing
        else does, and nobody can send you new ones. You see them only now.
      </p>
      <ul className="codes">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="keys">
        <button onClick={save}>Save as a file</button>
        <button onClick={copy}>{isCopied ? "Copied" : "Copy"}</button>
      </div>
      <label className="agree">
        <input type="checkbox" checked={isKept} onChange={agree} />
        I have kept them in a safe place
      </label>
      <button className="main" disabled={!isKept} onClick={done}>
        Go on
      </button>
    </section>
  );
};
