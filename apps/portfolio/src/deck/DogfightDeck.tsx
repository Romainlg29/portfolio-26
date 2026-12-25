import { type FC, useEffect, useRef } from "react";
import "./deck.css";
import { type FrameMessage, post, readPost } from "./protocol";
import { dropDeck, hearStatus, leaveDeck, resetDeck, useDeck } from "./useDeck";

const SOURCE = "/dogfight/?embed";

/** Passes what the frame says on to the deck, and lets the deck answer. */
const hear = (event: MessageEvent, frame: Window | null | undefined): void => {
  const message = readPost<FrameMessage>(event, frame);

  if (!message || !frame) return;

  if (message.type === "leave") leaveDeck(message.path);
  else if (message.type === "broke") dropDeck();
  else {
    const { send, waiting } = useDeck.getState();

    // Its first word says that it listens
    if (!send) {
      const tellFrame = (told: Parameters<typeof post>[1]) => post(frame, told);

      for (const told of waiting) tellFrame(told);
      useDeck.setState({ send: tellFrame, waiting: [] });
    }
    hearStatus(message.status);
  }
};

const Frame: FC = () => {
  const view = useDeck((state) => state.view);
  const frame = useRef<HTMLIFrameElement>(null);
  const isShown = view === "menu" || view === "flight";

  useEffect(() => {
    const listening = new AbortController();

    addEventListener(
      "message",
      (event) => hear(event, frame.current?.contentWindow),
      { signal: listening.signal },
    );

    return () => {
      listening.abort();
      resetDeck();
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.deck = view;
    // Its keys are its own once it is what one looks at
    if (isShown) frame.current?.focus();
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
      allow="fullscreen; gamepad"
      data-view={view}
      inert={!isShown}
    />
  );
};

/** The dogfight in a frame over the hangar, once it has been asked for. */
export const DogfightDeck: FC = () =>
  useDeck((state) => state.isLoaded) ? <Frame /> : null;
