import { type ChangeEvent, type FC, useCallback, useState } from "react";
import { keepCodes } from "./deeds";
import { copyCodes, saveCodes } from "./recoveryFile";

/** The only time that anybody sees them. */
export const RecoveryCodes: FC<{ codes: readonly string[] }> = ({ codes }) => {
  const [isKept, setIsKept] = useState(false);
  const save = useCallback(() => saveCodes(codes), [codes]);
  const copy = useCallback(() => void copyCodes(codes), [codes]);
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
        <button onClick={copy}>Copy</button>
      </div>
      <label className="agree">
        <input type="checkbox" checked={isKept} onChange={agree} />
        I have kept them in a safe place
      </label>
      <button className="main" disabled={!isKept} onClick={keepCodes}>
        Go on
      </button>
    </section>
  );
};
