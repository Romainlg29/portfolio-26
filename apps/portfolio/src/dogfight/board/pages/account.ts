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
import { showOffer } from "@/account/offer";
import { copyCodes, saveCodes } from "@/account/recoveryFile";
import {
  canScan,
  SCAN_KEY,
  scan,
  scanPage,
  stopScan,
} from "@/account/scan/scan";
import { refresh, useAccount } from "@/account/useAccount";
import type { Dogfight } from "../../combat/Dogfight";
import {
  type BoardContext,
  type LiveKey,
  type LivePage,
  partOf,
  type ReadPage,
} from "../liveBoard";
import { settingCards } from "../settingCards";
import { openPage, useBoard } from "../useBoard";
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
    "Where you are signed in, on the same Wi-Fi: Account, Headset. It is good for five minutes.",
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

const CODE_KEY: LiveKey = {
  id: "show-code",
  name: "Show a code",
  picture: "visor",
  note: "For a headset",
  press: showCode,
};

/** Without a passkey: as a headset, or an old browser. */
const strangerKeys = (): readonly LiveKey[] => [
  ...(canScan() ? [{ id: "scan", ...SCAN_KEY, press: scan }] : []),
  CODE_KEY,
];

const setPairing = (isPairing: boolean) => (): void =>
  useBoard.setState({ isPairing });

/** How a headset is signed in: by its camera, or by hand. */
const readPairing = (context: BoardContext): LivePage => ({
  title: "Sign in a headset",
  ...readWord(),
  back: { id: "back", name: "Back", press: setPairing(false) },
  groups: [
    settingCards(
      [
        {
          id: "show-offer",
          name: "Show a QR code",
          picture: "scan",
          note: "A Quest 3 or 3S scans it",
          press: showOffer,
        },
        {
          id: "type-code",
          name: "Type its code",
          picture: "visor",
          note: "Any headset",
          press: () => openField("letIn"),
        },
      ],
      context,
    ),
  ],
});

const readWelcome = (context: BoardContext): LivePage => {
  const { isWorn, isCompact } = context;
  // A headset shows nobody the browser's own windows
  const keys: readonly LiveKey[] =
    isWorn || !canPasskeys()
      ? strangerKeys()
      : [
          {
            id: "sign-in",
            name: "Sign in",
            picture: "passkey",
            note: "With a passkey",
            press: signIn,
          },
          {
            id: "create",
            name: "New account",
            picture: "newPilot",
            note: "No password, no email",
            press: () => openField("create"),
          },
          ...strangerKeys(),
        ];

  return {
    title: "Account",
    lines: isCompact
      ? []
      : ["Keeps your rating, stars, paints and settings in every browser."],
    ...readWord(),
    tabs: keys.length > 2 ? [LOST_KEY] : [],
    groups: [settingCards(keys, context)],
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
  picture: "signOut",
  note: "This browser",
  press: signOut,
};

const everywhereKeys = (sessions: number): readonly LiveKey[] =>
  sessions > 1
    ? [
        {
          id: "sign-out-everywhere",
          name: "Sign out all",
          picture: "signOutAll",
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
    name: "Headset",
    spoken: "Sign in a headset by its code",
    picture: "visor",
    note: "Sign it in",
    press: setPairing(true),
  },
  {
    id: "add-passkey",
    name: "Passkeys",
    spoken: `Add a passkey to the ${passkeys.length} there are`,
    picture: "morePasskeys",
    note: `Add to ${passkeys.length}`,
    press: addPasskey,
  },
  {
    id: "new-codes",
    name: "New codes",
    picture: "codes",
    note: `${recoveryCodes} left`,
    spoken: `Get new recovery codes in place of the ${recoveryCodes} that are left`,
    press: renewCodes,
  },
  {
    id: "new-name",
    name: "Username",
    picture: "nameTag",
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
  groups: [
    settingCards(context.isWorn ? [LEAVE_KEY] : ownerKeys(overview), context),
  ],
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
  const scanning = scanPage();

  if (codes) return readCodes(codes, context);
  if (scanning) {
    return {
      ...scanning,
      back: { id: "back", name: "Back", press: stopScan },
    };
  }
  if (link !== null) return readShownCode(link);
  if (guest) return readGuest(guest.name);
  if (field) return readTyping(field, context.isCompact);
  if (overview && useBoard.getState().isPairing && !context.isWorn) {
    return readPairing(context);
  }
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
    back: { id: "back", name: "Back", press: () => openPage("fight") },
    ...page,
    tabs: canLeave
      ? [...(page.tabs ?? []), pageKey(context.dogfight)]
      : (page.tabs ?? []),
  };
};
