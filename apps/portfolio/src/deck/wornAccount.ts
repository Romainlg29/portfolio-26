import { create } from "zustand";
import { signOut } from "@/account/deeds";
import { hideCode, showCode } from "@/account/link";
import { refresh, useAccount } from "@/account/useAccount";
import type { Board, BoardKey } from "./board";

const KEY = "account-";
const SHUT = `${KEY}shut`;
const SHOW_CODE = `${KEY}show-code`;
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
    // The first press leaves the code, and the next one the page
    if (useAccount.getState().link === null) setShown(false);
    else hideCode();
  },
  [SHOW_CODE]: showCode,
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

const readPage = (): WornPage => {
  const { status, overview, link, isBusy } = useAccount.getState();

  if (link !== null) {
    return {
      title: "Sign in with a code",
      hero: {
        picture: "headset",
        text: `${link.slice(0, 4)}-${link.slice(4)}`,
      },
      lines: [
        "On your phone or computer, on the same Wi-Fi: Account, Sign in a headset. It is good for five minutes.",
      ],
      groups: [],
    };
  }
  if (overview) {
    return {
      title: overview.username,
      lines: ["You are signed in."],
      groups: withKey({
        id: SIGN_OUT,
        name: "Sign out",
        picture: "leave",
        note: "In this browser",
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
    groups: withKey({
      id: SHOW_CODE,
      name: "Show a code",
      picture: "headset",
      note: "To type where you are signed in",
    }),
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
