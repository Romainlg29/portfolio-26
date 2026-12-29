import { canPasskeys } from "@/account/askPasskey";
import type { Overview } from "@/account/accountServer";
import {
  addPasskey,
  keepCodes,
  renewCodes,
  signIn,
  signOut,
  signOutEverywhere,
} from "@/account/deeds";
import { hideCode, letIn, showCode, turnAway } from "@/account/link";
import { copyCodes, saveCodes } from "@/account/recoveryFile";
import { refresh, useAccount } from "@/account/useAccount";
import type { Dogfight } from "../../combat/Dogfight";
import {
  type BoardContext,
  type LiveGroup,
  type LiveKey,
  type LivePage,
  partOf,
  type ReadPage,
} from "../liveBoard";
import { openPage } from "../useBoard";
import {
  openField,
  readField,
  readTyping,
  readWord,
  spaced,
} from "./accountFields";

const PAGE = "/account/";

/** The only time that anybody sees them. They stay until they are kept. */
const readCodes = (
  codes: readonly string[],
  { isCompact }: BoardContext,
): LivePage => {
  const { shown, pager } = partOf(codes, isCompact ? 5 : codes.length);
  const { word } = useAccount.getState();

  return {
    title: "Keep these codes",
    alert: word?.isTrouble === true ? word.text : null,
    lines: [
      "One of them lets you back in if you lose your passkeys. Nothing else does, and you see them only now.",
      ...(word?.isTrouble === false ? [word.text] : []),
    ],
    entries: shown.map((code) => ({
      name: `Code ${codes.indexOf(code) + 1}`,
      value: code,
    })),
    tabs: pager,
    groups: [
      {
        columns: 3,
        keys: [
          {
            id: "save-codes",
            name: "Save",
            spoken: "Save the codes as a file",
            press: () => saveCodes(codes),
          },
          {
            id: "copy-codes",
            name: "Copy",
            spoken: "Copy the codes",
            press: () => void copyCodes(codes),
          },
          {
            id: "kept-codes",
            name: "I kept them",
            isMain: true,
            press: keepCodes,
          },
        ],
      },
    ],
  };
};

/** A code for the owner to type somewhere else, as in a headset. */
const readShownCode = (code: string): LivePage => ({
  title: "Sign in with a code",
  hero: { picture: "headset", text: spaced(code, 4) },
  lines: [
    "Where you are signed in, on the same Wi-Fi: Account, Sign in a headset. It is good for five minutes.",
  ],
  back: { id: "back", name: "Back", press: hideCode },
  groups: [],
});

const readGuest = (name: string): LivePage => {
  const close = (answer: () => void) => (): void => {
    openField(null);
    answer();
  };

  return {
    title: "Let it in?",
    lines: [
      `${name} wants to sign in as you. Is its code on a screen in front of you?`,
      "If somebody has sent it to you, say no: they would be in your account.",
    ],
    groups: [
      {
        columns: 2,
        keys: [
          { id: "let-in", name: "Yes, let it in", press: close(letIn) },
          { id: "turn-away", name: "No", press: close(turnAway) },
        ],
      },
    ],
  };
};

const cards = (
  keys: readonly LiveKey[],
  { isCompact, isSideways }: BoardContext,
): LiveGroup => ({
  columns: isCompact && !isSideways ? 2 : Math.min(keys.length, 3),
  isSmall: true,
  keys,
});

const CODE_KEY: LiveKey = {
  id: "show-code",
  name: "Show a code",
  picture: "headset",
  note: "For a headset",
  press: showCode,
};

const readWelcome = (context: BoardContext): LivePage => {
  const { isWorn, isCompact } = context;
  // A headset shows nobody the browser's own windows
  const keys: readonly LiveKey[] =
    isWorn || !canPasskeys()
      ? [CODE_KEY]
      : [
          {
            id: "sign-in",
            name: "Sign in",
            picture: "shield",
            note: "With a passkey",
            press: signIn,
          },
          {
            id: "create",
            name: "New account",
            picture: "callsign",
            note: "No password, no email",
            press: () => openField("create"),
          },
          CODE_KEY,
        ];

  return {
    title: "Account",
    lines: isCompact
      ? []
      : ["Keeps your rating, stars, paints and settings in every browser."],
    ...readWord(),
    tabs: keys.includes(CODE_KEY) && keys.length > 1 ? [LOST_KEY] : [],
    groups: [cards(keys, context)],
  };
};

const LOST_KEY: LiveKey = {
  id: "recover",
  name: "Lost passkeys?",
  press: () => openField("recover"),
};

const LEAVE_KEY: LiveKey = {
  id: "sign-out",
  name: "Sign out",
  picture: "leave",
  note: "In this browser",
  press: signOut,
};

const everywhereKeys = (sessions: number): readonly LiveKey[] =>
  sessions > 1
    ? [
        {
          id: "sign-out-everywhere",
          name: "Sign out all",
          picture: "people",
          note: `All ${sessions} browsers`,
          press: signOutEverywhere,
        },
      ]
    : [];

const ownerKeys = ({
  passkeys,
  recoveryCodes,
  sessions,
}: Overview): readonly LiveKey[] => [
  {
    id: "let-in-headset",
    name: "Sign in a headset",
    picture: "headset",
    note: "By its code",
    press: () => openField("letIn"),
  },
  {
    id: "add-passkey",
    name: "Add a passkey",
    picture: "shield",
    note: `${passkeys.length} so far`,
    press: addPasskey,
  },
  {
    id: "new-codes",
    name: "New codes",
    picture: "reset",
    note: `${recoveryCodes} left`,
    spoken: `Get new recovery codes in place of the ${recoveryCodes} that are left`,
    press: renewCodes,
  },
  {
    id: "new-name",
    name: "Username",
    picture: "callsign",
    note: "Change it",
    press: () => openField("rename"),
  },
  LEAVE_KEY,
  ...everywhereKeys(sessions),
];

const readOwned = (overview: Overview, context: BoardContext): LivePage => ({
  title: overview.username,
  ...readWord(),
  // What needs a passkey is not for a headset
  groups: [cards(context.isWorn ? [LEAVE_KEY] : ownerKeys(overview), context)],
});

/** The same and more as a page of its own, for whom this one does not work. */
const pageKey = (dogfight: Dogfight): LiveKey => ({
  id: "account-page",
  name: "Web page",
  spoken: "Open the account as a web page, with all there is to it",
  press: () => dogfight.boot.leave(() => window.top?.location.assign(PAGE)),
});

const readContent = (context: BoardContext): LivePage => {
  const { status, overview, codes, link, guest } = useAccount.getState();
  const field = readField();

  if (codes) return readCodes(codes, context);
  if (link !== null) return readShownCode(link);
  if (guest) return readGuest(guest.name);
  if (field) return readTyping(field, context.isCompact);
  if (overview) return readOwned(overview, context);
  if (status === "signedOut") return readWelcome(context);
  if (status === "none") {
    return { lines: ["There are no accounts here yet."], groups: [] };
  }
  if (status === "unreachable") {
    return {
      lines: ["The server does not answer."],
      groups: [
        {
          columns: 1,
          keys: [
            { id: "again", name: "Try again", press: () => void refresh() },
          ],
        },
      ],
    };
  }

  return { hero: { picture: "search", text: "One moment" }, groups: [] };
};

/** Who one is in every browser, on the screen of the cockpit. */
export const readAccount: ReadPage = (context) => {
  const page = readContent(context);
  // Letters need all the room there is, and codes would be lost on the way
  const canLeave =
    !context.isWorn &&
    (page.listens ?? null) === null &&
    useAccount.getState().codes === null;

  return {
    title: "Account",
    back: { id: "back", name: "Back", press: () => openPage("setup") },
    ...page,
    tabs: canLeave
      ? [...(page.tabs ?? []), pageKey(context.dogfight)]
      : (page.tabs ?? []),
  };
};
