import { type FC, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import type { Skill } from "../net/messages";
import { SKILLS } from "./lobbyWords";
import { useBattle } from "./useBattle";

type TrainingProps = { dogfight: Dogfight };

const TrainingKey: FC<TrainingProps & { skill: Skill; name: string }> = ({
  dogfight,
  skill,
  name,
}) => {
  const battle = useBattle((state) => state.battle);
  const train = useCallback(
    () => dogfight.ask({ type: "train", skill, battle }),
    [dogfight, skill, battle],
  );

  return (
    <button type="button" className="key" onClick={train}>
      {name}
    </button>
  );
};

/** Fights against a bot, which need no server. */
export const Training: FC<TrainingProps> = ({ dogfight }) => (
  <section>
    <h2>Training</h2>
    <div className="keys">
      {SKILLS.map(({ skill, name }) => (
        <TrainingKey
          key={skill}
          dogfight={dogfight}
          skill={skill}
          name={name}
        />
      ))}
    </div>
  </section>
);
