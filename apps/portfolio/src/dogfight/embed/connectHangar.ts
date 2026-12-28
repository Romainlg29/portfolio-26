import {
  type HangarMessage,
  post,
  readPost,
  type FrameStatus,
} from "@/deck/protocol";
import { parseSaved, useLoadout } from "@/jet/hardpoints/useLoadout";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { useFlightReplay } from "../replay/useFlightReplay";
import { askWhenAble, giveUpHeld } from "./askWhenAble";
import { useEmbed } from "./useEmbed";

/** The links of this page that lead back into the hangar. */
const HANGAR_PATHS: ReadonlySet<string> = new Set(["/", "/jet"]);

const readStatus = (): FrameStatus => {
  const state = useDogfight.getState();
  const { stage, isOnline, queue, inviteCode, refusal, pilot } = state;
  const { isReady, held } = useEmbed.getState();
  // A fight flown in the page is lost with it until it has been seen
  const isUnmet =
    queue !== null ||
    inviteCode !== null ||
    (stage === "fight" && !isReady && state.mode === "training");

  return {
    isReady,
    // A flight that is shown again is to be seen as a fight is
    stage: useFlightReplay.getState().flight === null ? stage : "fight",
    isOnline,
    queueSeconds: queue?.seconds ?? null,
    inviteCode,
    refusal,
    callsign: pilot?.callsign ?? null,
    wish: held ?? (isUnmet ? state.lastWish : null),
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
  ];

  signal.addEventListener("abort", () => {
    for (const stop of stops) stop();
  });
  report();
};

const leave = (path: string | null): void =>
  post(window.parent, { type: "leave", path });

/** Puts the menu away, and leaves the visitor where they were. */
export const closeHangarMenu = (): void => leave(null);

/** A link to the hangar leads back to it, and does not load it in the frame. */
const followBack = (event: MouseEvent): void => {
  const anchor = (event.target as Element | null)?.closest?.("a");

  if (!anchor || !HANGAR_PATHS.has(anchor.pathname)) return;

  event.preventDefault();
  leave(anchor.pathname);
};

/**
 * Escape puts the menu away, as it does the hangar's own. The jet's keys take it
 * first and hold it back from the browser, and a key that is being bound is
 * not heard here at all.
 */
const closeMenu = (event: KeyboardEvent): void => {
  if (event.key !== "Escape") return;
  if (useEmbed.getState().view === "menu") leave(null);
};

/** What is hung on the jet in the hangar, as it is hung. */
const followLoadout = ({ key, newValue }: StorageEvent): void => {
  if (key === "jet-loadout") useLoadout.setState(parseSaved(newValue));
};

/** Has the dogfight and the hangar round its frame know of one another. */
export const connectHangar = (dogfight: Dogfight): (() => void) => {
  const listening = new AbortController();
  const { signal } = listening;
  const hear = (event: MessageEvent): void => {
    const message = readPost<HangarMessage>(event, window.parent);

    if (message?.type === "view") useEmbed.setState({ view: message.view });
    if (message?.type === "ask") askWhenAble(dogfight, message.wish);
    if (message?.type === "cancel") {
      giveUpHeld();
      dogfight.cancel();
    }
  };

  addEventListener("message", hear, { signal });
  addEventListener("click", followBack, { signal });
  addEventListener("keydown", closeMenu, { signal });
  addEventListener("storage", followLoadout, { signal });
  post(window.parent, { type: "hello" });
  reportStatus(signal);

  return () => {
    giveUpHeld();
    listening.abort();
  };
};
