import { type FC, type SubmitEvent, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { Refusal, Skill } from "../net/messages";
import { FireRule } from "./FireRule";
import { GroundCredits } from "./GroundCredits";
import { ControlsMenu } from "./controls/ControlsMenu";
import { NoticeKey } from "./NoticeKey";
import { Leaderboard } from "./Leaderboard";
import { SoundKey } from "./SoundKey";

type LobbyProps = { dogfight: Dogfight };

const SKILLS: readonly { skill: Skill; name: string }[] = [
  { skill: "rookie", name: "Rookie" },
  { skill: "veteran", name: "Veteran" },
  { skill: "ace", name: "Ace" },
];

const REFUSALS: Readonly<Record<Refusal, string>> = {
  unclear: "This page is out of date. Reload it.",
  badLoadout: "What hangs on the jet does not fit. Change it in the hangar.",
  alreadyFighting: "You are in a fight already.",
  noSuchCode: "No one is waiting under that code.",
  tooMany: "Too many tries. Wait a minute.",
  takenOver: "You have come in from another page. Reload this one to fly here.",
  unavailable: "The server has trouble. Try again in a while.",
};

const TrainingKey: FC<LobbyProps & { skill: Skill; name: string }> = ({
  dogfight,
  skill,
  name,
}) => {
  const train = useCallback(
    () => dogfight.ask({ type: "train", skill }),
    [dogfight, skill],
  );

  return (
    <button type="button" className="key" onClick={train}>
      {name}
    </button>
  );
};

const PilotCard: FC<LobbyProps> = ({ dogfight }) => {
  const pilot = useDogfight((state) => state.pilot);
  const rename = useCallback(() => dogfight.rename(), [dogfight]);

  if (!pilot) return null;

  const { callsign, rating, wins, draws, losses } = pilot;

  return (
    <p className="pilot">
      You fly as <strong>{callsign}</strong>, rated {Math.round(rating)}, with{" "}
      {wins} won, {draws} drawn and {losses} lost.{" "}
      <button type="button" className="word" onClick={rename}>
        Draw another callsign
      </button>
    </p>
  );
};

/** Nobody has come by then, and a bot is offered. */
const LONG_WAIT_SECONDS = 20;

/** A fight with a bot, until somebody comes: that one goes first then. */
const FillIn: FC<LobbyProps> = ({ dogfight }) => {
  const isLong = useDogfight(
    ({ queue }) => (queue?.seconds ?? 0) >= LONG_WAIT_SECONDS,
  );
  const fight = useCallback(
    () => dogfight.ask({ type: "train", skill: "veteran" }),
    [dogfight],
  );

  if (!isLong) return null;

  return (
    <button type="button" className="key main" onClick={fight}>
      Fight a bot meanwhile
    </button>
  );
};

/** While somebody is looked for. */
const Waiting: FC<LobbyProps> = ({ dogfight }) => {
  const queue = useDogfight((state) => state.queue);
  const code = useDogfight((state) => state.inviteCode);
  const cancel = useCallback(() => dogfight.cancel(), [dogfight]);

  return (
    <div className="waiting" role="status">
      {code === null ? (
        <p>
          Looking for an opponent for {queue?.seconds ?? 0} s. You can train
          while you wait: the fight comes to you.
        </p>
      ) : (
        <p>
          Your friend joins with the code <strong>{code}</strong>
        </p>
      )}
      <div className="keys">
        <FillIn dogfight={dogfight} />
        <button type="button" className="key" onClick={cancel}>
          Cancel
        </button>
      </div>
    </div>
  );
};

/** Fights against people, for a site that has a server for them. */
const Opponents: FC<LobbyProps> = ({ dogfight }) => {
  const isOnline = useDogfight((state) => state.isOnline);
  const isWaiting = useDogfight(
    ({ queue, inviteCode }) => queue !== null || inviteCode !== null,
  );
  const queue = useCallback(() => dogfight.ask({ type: "queue" }), [dogfight]);
  const host = useCallback(() => dogfight.ask({ type: "host" }), [dogfight]);
  const join = useCallback(
    (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();

      const code = new FormData(event.currentTarget).get("code");

      if (typeof code === "string" && code.trim() !== "") {
        dogfight.ask({ type: "join", code: code.trim().toUpperCase() });
      }
    },
    [dogfight],
  );

  if (isOnline === null) return null;
  if (!isOnline) {
    return (
      <section>
        <h2>Against people</h2>
        <p role="status">Calling the server</p>
      </section>
    );
  }

  return (
    <section>
      <h2>Against people</h2>
      <PilotCard dogfight={dogfight} />
      {isWaiting ? (
        <Waiting dogfight={dogfight} />
      ) : (
        <div className="keys">
          <button type="button" className="key main" onClick={queue}>
            Ranked fight
          </button>
          <button type="button" className="key" onClick={host}>
            Invite a friend
          </button>
          <form className="join" onSubmit={join}>
            <input
              name="code"
              aria-label="Code of an invitation"
              placeholder="Code"
              autoComplete="off"
              maxLength={12}
            />
            <button type="submit" className="key">
              Join
            </button>
          </form>
        </div>
      )}
      <NoticeKey dogfight={dogfight} />
    </section>
  );
};

/** Where a fight is chosen, over the gulf. */
export const Lobby: FC<LobbyProps> = ({ dogfight }) => {
  const refusal = useDogfight((state) => state.refusal);

  return (
    <main className="panel">
      <h1>Dogfight</h1>
      <p>
        One jet against another, five minutes at most. Yours carries what you
        hung on it in <a href="/jet">the hangar</a>.
      </p>
      {refusal && (
        <p className="refusal" role="alert">
          {REFUSALS[refusal]}
        </p>
      )}
      <Opponents dogfight={dogfight} />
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
      <FireRule />
      <Leaderboard />
      <ControlsMenu />
      <SoundKey />
      <GroundCredits />
    </main>
  );
};
