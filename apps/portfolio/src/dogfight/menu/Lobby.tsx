import { type FC, type SubmitEvent, useCallback } from "react";
import { FullscreenKey, HomeScreenHint } from "@/shell/FullscreenKey";
import type { Dogfight } from "../combat/Dogfight";
import { giveUpHeld } from "../embed/askWhenAble";
import { closeHangarMenu } from "../embed/connectHangar";
import { isEmbedded, useEmbed } from "../embed/useEmbed";
import { battleOf, useDogfight } from "../combat/useDogfight";
import { BattleChoice } from "./BattleChoice";
import { GroundCredits } from "./GroundCredits";
import { ControlsMenu } from "./controls/ControlsMenu";
import { Playground } from "./Playground";
import { NoticeKey } from "./NoticeKey";
import { FlightList } from "./FlightList";
import { Leaderboard } from "./Leaderboard";
import { SoundKey } from "./SoundKey";
import { LONG_WAIT_SECONDS, REFUSALS } from "./lobbyWords";
import { Training } from "./Training";
import { useBattle } from "./useBattle";
import { VrKey } from "./VrKey";

type LobbyProps = { dogfight: Dogfight };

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

/**
 * A fight with a bot, until somebody comes: that one goes first then. It is the
 * battle that is waited for.
 */
const FillIn: FC<LobbyProps> = ({ dogfight }) => {
  const isLong = useDogfight(
    ({ queue }) => (queue?.seconds ?? 0) >= LONG_WAIT_SECONDS,
  );
  const battle = useDogfight(battleOf);
  const fight = useCallback(
    () => dogfight.ask({ type: "train", skill: "veteran", battle }),
    [dogfight, battle],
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

/** Until the server answers: what was asked for can still be taken back. */
const Calling: FC = () => {
  const isHeld = useEmbed((state) => state.held !== null);

  return (
    <section>
      <h2>Against people</h2>
      <p role="status">
        Calling the server
        {isHeld && ": your fight is asked for once it answers"}
      </p>
      {isHeld && (
        <button type="button" className="key" onClick={giveUpHeld}>
          Cancel
        </button>
      )}
    </section>
  );
};

/** Fights against people, for a site that has a server for them. */
const Opponents: FC<LobbyProps> = ({ dogfight }) => {
  const isOnline = useDogfight((state) => state.isOnline);
  const isWaiting = useDogfight(
    ({ queue, inviteCode }) => queue !== null || inviteCode !== null,
  );
  const battle = useBattle((state) => state.battle);
  const queue = useCallback(
    () => dogfight.ask({ type: "queue", battle }),
    [dogfight, battle],
  );
  const host = useCallback(
    () => dogfight.ask({ type: "host", battle }),
    [dogfight, battle],
  );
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
  if (!isOnline) return <Calling />;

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
      <FullscreenKey className="key fullscreen" />
      {isEmbedded && (
        <button type="button" className="key close" onClick={closeHangarMenu}>
          Back to the hangar
        </button>
      )}
      <h1>Dogfight</h1>
      <p>
        One jet against another, five minutes at most, or ten in BVR. Yours
        carries what you hung on it in <a href="/jet">the hangar</a>.
      </p>
      {refusal && (
        <p className="refusal" role="alert">
          {REFUSALS[refusal]}
        </p>
      )}
      <VrKey />
      <BattleChoice />
      <Opponents dogfight={dogfight} />
      <Playground dogfight={dogfight} />
      <Training dogfight={dogfight} />
      <FlightList dogfight={dogfight} />
      <Leaderboard />
      <ControlsMenu />
      <SoundKey />
      <HomeScreenHint className="notices" />
      <GroundCredits />
    </main>
  );
};
