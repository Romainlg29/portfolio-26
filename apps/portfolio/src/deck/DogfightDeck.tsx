import { type FC, useEffect, useRef } from "react";
import { followLoadout } from "@/jet/hardpoints/useLoadout";
import { followSetup } from "@/jet/cockpit/screenSetup";
import { handover } from "@/headset/handover";
import { followSound } from "@/sound/useSound";
import "./deck.css";
import { noteBothKept } from "./memoryGuard";
import { followLook } from "./useLook";
import { type FrameMessage, post, readPost } from "./protocol";
import { dropDeck, hearHello, hearStatus, resetDeck, useDeck } from "./useDeck";

const SOURCE = "/dogfight/?embed";

/** Passes what the frame says on to the deck, and lets the deck answer. */
const hear = (event: MessageEvent, frame: Window | null | undefined): void => {
  const message = readPost<FrameMessage>(event, frame);

  if (!message || !frame) return;

  if (message.type === "broke") dropDeck();
  else if (message.type === "status") hearStatus(message.status);
  else hearHello((told) => post(frame, told));
};

const Frame: FC = () => {
  const view = useDeck((state) => state.view);
  const frame = useRef<HTMLIFrameElement>(null);
  const isShown = view === "flight";

  useEffect(noteBothKept, []);
  useEffect(() => {
    handover.findFramed = () => frame.current?.contentWindow?.handover;

    return () => {
      handover.findFramed = null;
    };
  }, []);
  useEffect(() => {
    const listening = new AbortController();

    addEventListener(
      "message",
      (event) => hear(event, frame.current?.contentWindow),
      { signal: listening.signal },
    );
    addEventListener("storage", followSound, { signal: listening.signal });
    addEventListener("storage", followLook, { signal: listening.signal });
    // An account brings along what was set in another browser
    addEventListener("storage", followLoadout, { signal: listening.signal });
    listening.signal.addEventListener("abort", followSetup());

    return () => {
      listening.abort();
      resetDeck();
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.deck = view;
    // Its keys are its own once it is what one looks at
    if (!isShown) return;

    // The frame's window, for the frame itself may have the focus without it
    const giveKeys = (): void => frame.current?.contentWindow?.focus();

    giveKeys();
    // Back from another app, the browser may give them to the hangar
    addEventListener("focus", giveKeys);

    return () => removeEventListener("focus", giveKeys);
  }, [view, isShown]);

  useEffect(() => () => void delete document.documentElement.dataset.deck, []);

  return (
    // Our own page, on our own origin: it needs both its scripts and its storage,
    // and a sandbox that allows the two holds nothing back
    // oxlint-disable-next-line react/iframe-missing-sandbox
    <iframe
      ref={frame}
      className="deck"
      title="Dogfight"
      src={SOURCE}
      allow="fullscreen; gamepad; web-share; xr-spatial-tracking"
      data-view={view}
      inert={!isShown}
    />
  );
};

/** Says on the page that its lights are out, for the styles. */
const useDarkMark = (): void => {
  const isLeaving = useDeck((state) => state.isLeaving);

  useEffect(() => {
    if (!isLeaving) return;

    document.documentElement.dataset.dark = "";

    return () => void delete document.documentElement.dataset.dark;
  }, [isLeaving]);
};

/** The dogfight in a frame over the hangar, once it has been asked for. */
export const DogfightDeck: FC = () => {
  useDarkMark();

  return useDeck((state) => state.isLoaded) ? <Frame /> : null;
};
