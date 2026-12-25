import { type ChangeEvent, type FC, useCallback } from "react";
import { useDogfight } from "../combat/useDogfight";
import { useFightRules } from "../combat/useFightRules";

/** Whether both have to pass each other before either can fire. */
export const FireRule: FC = () => {
  const isFireHeld = useFightRules((state) => state.isFireHeld);
  // The friend who joins gets the rule that the code was made with
  const isInviting = useDogfight(({ inviteCode }) => inviteCode !== null);
  const change = useCallback(
    ({ target }: ChangeEvent<HTMLInputElement>) =>
      useFightRules.setState({ isFireHeld: target.checked }),
    [],
  );

  return (
    <section className="fire-rule">
      <h2>Rules</h2>
      <label>
        <input
          type="checkbox"
          checked={isFireHeld}
          disabled={isInviting}
          onChange={change}
          aria-describedby="fire-rule-note"
        />
        Hold fire until the merge
      </label>
      <p id="fire-rule-note">
        Nobody can fire until the jets have passed each other, or 45 s have gone
        by. For training and invitations: ranked fights are always weapons free.
      </p>
    </section>
  );
};
