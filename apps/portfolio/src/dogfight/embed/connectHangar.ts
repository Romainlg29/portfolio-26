import {
  type HangarMessage,
  post,
  readPost,
  type FrameStatus,
} from "@/deck/protocol";
import { followLoadout } from "@/jet/hardpoints/useLoadout";
import { followSound } from "@/sound/useSound";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { useFlightReplay } from "../replay/useFlightReplay";
import { hearOnBoard } from "../board/hearOnBoard";
import { pressKey } from "../board/pressKey";
import { useVr } from "../vr/useVr";
import { askWhenAble, giveUpHeld, giveUpSearch } from "./askWhenAble";
import { useEmbed } from "./useEmbed";

/**
 * Whether the picture is made. If the hangar is seen in a headset, it is once it can be
 * seen in that: the shaders for two eyes come after those for the page.
 */
const canBeSeen = (): boolean => {
  const { enter, hasFailed } = useVr.getState();
  const canBeWorn = enter !== null || hasFailed;

  return (
    useEmbed.getState().isReady &&
    (canBeWorn || window.parent.handover?.isWorn !== true)
  );
};

const readStatus = (): FrameStatus => {
  const state = useDogfight.getState();
  const { stage, isOnline, queue, refusal, pilot, room } = state;
  // A room is waited in by its code, as for a friend
  const inviteCode = state.inviteCode ?? room?.code ?? null;
  const { isReady, held, board } = useEmbed.getState();
  // A fight flown in the page is lost with it until it has been seen
  const isUnmet =
    queue !== null ||
    inviteCode !== null ||
    (stage === "fight" && !isReady && state.mode === "training");

  return {
    isReady: canBeSeen(),
    // A flight that is shown again is to be seen as a fight is
    stage: useFlightReplay.getState().flight === null ? stage : "fight",
    isOnline,
    queueSeconds: queue?.seconds ?? null,
    inviteCode,
    refusal,
    callsign: pilot?.callsign ?? null,
    wish: held ?? (isUnmet ? state.lastWish : null),
    board,
  };
};

/** Tells the hangar how things stand, once for what changes at one go. */
const reportStatus = (signal: AbortSignal): void => {
  let last = "";
  let isAsked = false;
  const report = (): void => {
    isAsked = false;

    const status = readStatus();
    const words = JSON.stringify(status);

    if (words === last || signal.aborted) return;

    last = words;
    post(window.parent, { type: "status", status });
  };
  const ask = (): void => {
    if (!isAsked) queueMicrotask(report);
    isAsked = true;
  };
  const stops = [
    useDogfight.subscribe(ask),
    useEmbed.subscribe(ask),
    useFlightReplay.subscribe(ask),
    useVr.subscribe(ask),
  ];

  signal.addEventListener("abort", () => {
    for (const stop of stops) stop();
  });
  report();
};

/** Has the dogfight and the hangar round its frame know of one another. */
export const connectHangar = (dogfight: Dogfight): (() => void) => {
  const listening = new AbortController();
  const { signal } = listening;
  const hear = (event: MessageEvent): void => {
    const message = readPost<HangarMessage>(event, window.parent);

    if (message?.type === "view") useEmbed.setState({ view: message.view });
    if (message?.type === "ask") askWhenAble(dogfight, message.wish);
    if (message?.type === "cancel") giveUpSearch(dogfight);
    if (message?.type === "press") pressKey(dogfight, message.id);
    if (message?.type === "heard") hearOnBoard(dogfight, message);
  };

  addEventListener("message", hear, { signal });
  addEventListener("storage", followLoadout, { signal });
  addEventListener("storage", followSound, { signal });
  post(window.parent, { type: "hello" });
  reportStatus(signal);

  return () => {
    giveUpHeld();
    listening.abort();
  };
};
