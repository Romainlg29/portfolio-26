import { create } from "zustand";
import { signOut } from "@/account/deeds";
import { hideCode, showCode } from "@/account/link";
import {
  canScan,
  SCAN_KEY,
  scan,
  scanPage,
  stopScan,
} from "@/account/scan/scan";
import { refresh, useAccount } from "@/account/useAccount";
import type { Board, BoardKey } from "./board";

const KEY = "account-";
const SHUT = `${KEY}shut`;
const SHOW_CODE = `${KEY}show-code`;
const SCAN = `${KEY}scan`;
const SIGN_OUT = `${KEY}sign-out`;
const AGAIN = `${KEY}again`;

/**
 * Whether the jet's screen shows the account. In a headset the hangar has that
 * page itself, as it has the controllers': the dogfight's own would end VR.
 */
export const useWornAccount = create<{ isShown: boolean }>()(() => ({
  isShown: false,
}));

const setShown = (isShown: boolean): void =>
  useWornAccount.setState({ isShown });

export const openWornAccount = (): void => {
  setShown(true);
  void refresh();
};

const DEEDS: Readonly<Record<string, () => void>> = {
  [SHUT]: () => {
    const { link, scan: scanning } = useAccount.getState();

    // The first press leaves the code, and the next one the page
    if (scanning !== null) stopScan();
    else if (link === null) setShown(false);
    else hideCode();
  },
  [SHOW_CODE]: showCode,
  [SCAN]: scan,
  [SIGN_OUT]: signOut,
  [AGAIN]: () => void refresh(),
};

/** @returns Whether the key was one of this page's */
export const pressWornAccount = (id: string): boolean => {
  const deed = DEEDS[id];

  deed?.();

  return deed !== undefined;
};

type WornPage = Pick<Board, "title" | "lines" | "groups"> &
  Partial<Pick<Board, "hero">>;

const withKey = (key: BoardKey): Board["groups"] => [
  { columns: 1, keys: [key] },
];

const readShownCode = (link: string): WornPage => ({
  title: "Sign in with a code",
  hero: {
    picture: "headset",
    text: `${link.slice(0, 4)}-${link.slice(4)}`,
  },
  lines: [
    "On your phone or computer, on the same Wi-Fi: Account, Headset. It is good for five minutes.",
  ],
  groups: [],
});

const signInKeys = (): Board["groups"] => [
  {
    columns: canScan() ? 2 : 1,
    keys: [
      ...(canScan() ? [{ id: SCAN, ...SCAN_KEY }] : []),
      {
        id: SHOW_CODE,
        name: "Show a code",
        picture: "visor",
        note: "To type where you are signed in",
      },
    ],
  },
];

const readPage = (): WornPage => {
  const { status, overview, link, isBusy } = useAccount.getState();

  const scanning = scanPage();

  if (scanning) return scanning;
  if (link !== null) return readShownCode(link);
  if (overview) {
    return {
      title: overview.username,
      lines: ["You are signed in."],
      groups: withKey({
        id: SIGN_OUT,
        name: "Sign out",
        picture: "signOut",
        note: "This browser",
      }),
    };
  }
  if (status === "none") {
    return {
      title: "Account",
      lines: ["There are no accounts here yet."],
      groups: [],
    };
  }
  if (status === "unreachable") {
    return {
      title: "Account",
      lines: ["The server does not answer."],
      groups: withKey({ id: AGAIN, name: "Try again" }),
    };
  }
  if (status === null || isBusy) {
    return { title: "Account", lines: ["One moment."], groups: [] };
  }

  return {
    title: "Account",
    lines: ["Make your account on a phone or computer, then sign in here."],
    groups: signInKeys(),
  };
};

/** Who one is, for who wears a headset: no browser shows a passkey there. */
export const readWornAccount = (): WornPage & Pick<Board, "back" | "alert"> => {
  const { word } = useAccount.getState();

  return {
    ...readPage(),
    back: { id: SHUT, name: "Back" },
    alert: word?.isTrouble === true ? word.text : null,
  };
};
