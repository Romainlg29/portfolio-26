import {
  type HangarMessage,
  post,
  readPost,
  type FrameStatus,
} from "@/deck/protocol";
import { parseSaved, useLoadout } from "@/jet/hardpoints/useLoadout";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { askWhenAble } from "./askWhenAble";
import { useEmbed } from "./useEmbed";

/** The links of this page that lead back into the hangar. */
const HANGAR_PATHS: ReadonlySet<string> = new Set(["/", "/jet"]);

const readStatus = (): FrameStatus => {
  const { stage, isOnline, queue, inviteCode, refusal, pilot } =
    useDogfight.getState();

  return {
    isReady: useEmbed.getState().isReady,
    stage,
    isOnline,
    queueSeconds: queue?.seconds ?? null,
    inviteCode,
    refusal,
    callsign: pilot?.callsign ?? null,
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
  const stops = [useDogfight.subscribe(ask), useEmbed.subscribe(ask)];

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

/** Escape puts the menu away, as it does the hangar's own. */
const closeMenu = (event: KeyboardEvent): void => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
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
  let stopAsking = (): void => {};
  const hear = (event: MessageEvent): void => {
    const message = readPost<HangarMessage>(event, window.parent);

    if (message?.type === "view") useEmbed.setState({ view: message.view });
    if (message?.type === "ask") {
      // One that was waited for gives way to the last one asked
      stopAsking();
      stopAsking = askWhenAble(dogfight, message.wish);
    }
    if (message?.type === "cancel") {
      stopAsking();
      dogfight.cancel();
    }
  };

  addEventListener("message", hear, { signal });
  addEventListener("click", followBack, { signal });
  addEventListener("keydown", closeMenu, { signal });
  addEventListener("storage", followLoadout, { signal });
  reportStatus(signal);

  return () => {
    stopAsking();
    listening.abort();
  };
};
