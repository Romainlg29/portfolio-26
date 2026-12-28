import { type FC, useCallback } from "react";
import type { Battle } from "../net/messages";
import { ABOUT_BVR, BATTLES } from "./lobbyWords";
import { useBattle } from "./useBattle";

const ABOUT_ID = "about-bvr";

const BattleKey: FC<{ battle: Battle; name: string }> = ({ battle, name }) => {
  const isChosen = useBattle((state) => state.battle === battle);
  const choose = useCallback(
    () => useBattle.getState().choose(battle),
    [battle],
  );

  return (
    <label className="key">
      <input
        type="radio"
        name="battle"
        value={battle}
        checked={isChosen}
        onChange={choose}
      />
      {name}
    </label>
  );
};

/** From how far off a fight begins, against people and in training. */
export const BattleChoice: FC = () => (
  <fieldset className="battles" aria-describedby={ABOUT_ID}>
    <legend>Battle</legend>
    <div className="keys">
      {BATTLES.map(({ battle, name }) => (
        <BattleKey key={battle} battle={battle} name={name} />
      ))}
    </div>
    <p id={ABOUT_ID}>{ABOUT_BVR}</p>
  </fieldset>
);
