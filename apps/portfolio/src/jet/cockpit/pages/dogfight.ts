import type { Painter } from "@/consoles";
import type { FrameStatus } from "@/deck/protocol";
import {
  askDogfight,
  cancelSearch,
  openDogfight,
  useDeck,
  waitsForServer,
} from "@/deck/useDeck";
import { DRILLS, REFUSALS, SKILLS } from "@/dogfight/menu/lobbyWords";
import type { Page, Tile } from "../tile";
import { BODY_TOP, LABEL } from "./lines";

const WIDE = { width: 222, height: 32, gap: 7 } as const;
/** Three rows of keys, each under its name, above the master arm's line */
const PEOPLE_TOP = BODY_TOP + 16;
const TRAINING_TOP = PEOPLE_TOP + 50;
const PLAYGROUND_TOP = TRAINING_TOP + 50;

const column = (index: number): number => 20 + index * (WIDE.width + WIDE.gap);

const key = (
  id: string,
  text: string,
  { spoken, x, y }: { spoken: string; x: number; y: number },
  activate: () => void,
): Tile => ({
  id,
  spoken,
  box: { x, y, width: WIDE.width, height: WIDE.height },
  text,
  value: null,
  isOn: false,
  textSize: 14,
  activate,
});

const isWaiting = (status: FrameStatus | null): boolean =>
  waitsForServer(useDeck.getState()) ||
  (status !== null &&
    (status.queueSeconds !== null || status.inviteCode !== null));

/** Against people, once the server has answered: or what is waited for. */
const peopleTiles = (status: FrameStatus | null): readonly Tile[] => {
  const at = (index: number, spoken: string) => ({
    spoken,
    x: column(index),
    y: PEOPLE_TOP,
  });

  if (isWaiting(status)) {
    return [
      key("cancel-search", "CANCEL", at(0, "Stop looking"), cancelSearch),
    ];
  }
  // A phone only learns of the server on the dogfight's own page
  if (status !== null && status.isOnline !== true) return [];

  return [
    key("ranked", "RANKED FIGHT", at(0, "Ranked fight"), () =>
      askDogfight({ type: "queue" }),
    ),
    key("invite", "INVITE A FRIEND", at(1, "Invite a friend"), () =>
      askDogfight({ type: "host" }),
    ),
  ];
};

/** What is said over the keys against people. */
const statusLine = (status: FrameStatus | null): string => {
  if (waitsForServer(useDeck.getState())) return "WAITING FOR THE SERVER";
  if (!status) return "AGAINST PEOPLE";
  if (status.inviteCode !== null) {
    return `YOUR FRIEND JOINS WITH ${status.inviteCode}`;
  }
  if (status.queueSeconds !== null) {
    return `LOOKING FOR AN OPPONENT  ${status.queueSeconds} S`;
  }
  if (status.refusal) return REFUSALS[status.refusal].toUpperCase();
  if (status.isOnline === false) return "CALLING THE SERVER";

  return status.callsign === null
    ? "AGAINST PEOPLE"
    : `YOU FLY AS ${status.callsign.toUpperCase()}`;
};

const paint = (painter: Painter): void => {
  const { status } = useDeck.getState();

  painter.text(statusLine(status), 20, PEOPLE_TOP - 9, LABEL);
  painter.text("TRAINING", 20, TRAINING_TOP - 9, LABEL);
  painter.text("PLAYGROUND", 20, PLAYGROUND_TOP - 9, LABEL);
};

/** The dogfight, asked for from the seat. */
export const dogfightPage: Page = {
  tiles: () => [
    ...peopleTiles(useDeck.getState().status),
    // Codes, standings and controls have no room on a screen of the jet
    key(
      "dogfight-menu",
      "FULL MENU",
      {
        spoken: "Dogfight menu: join by a code, standings, controls",
        x: column(2),
        y: PEOPLE_TOP,
      },
      openDogfight,
    ),
    ...SKILLS.map(({ skill, name }, index) =>
      key(
        `train-${skill}`,
        name.toUpperCase(),
        {
          spoken: `Training against a ${name.toLowerCase()} bot`,
          x: column(index),
          y: TRAINING_TOP,
        },
        () => askDogfight({ type: "train", skill }),
      ),
    ),
    ...DRILLS.map(({ drill, name }, index) =>
      key(
        `fly-${drill}`,
        name.toUpperCase(),
        {
          spoken: `Playground: ${name.toLowerCase()}`,
          x: column(index),
          y: PLAYGROUND_TOP,
        },
        () => askDogfight({ type: "playground", drill }),
      ),
    ),
  ],
  paint,
};
