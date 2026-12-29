import type { Heard } from "@/deck/board";
import { changeUsername, createAccount, recover } from "@/account/deeds";
import { lookAtCode } from "@/account/link";
import { useAccount } from "@/account/useAccount";
import type { LivePage } from "../liveBoard";
import { type AccountField, useBoard } from "../useBoard";

/** As the server draws codes: no letter that looks like another. */
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const NAME_LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789-_";
/** Every code of the server is one of these. */
const isOfCode = (letter: string): boolean => CODE_LETTERS.includes(letter);
const isOfName = (letter: string): boolean =>
  NAME_LETTERS.includes(letter.toLowerCase());

/** What can be typed on the page, letter by letter. */
export type Field = {
  /** Shown until something is typed */
  title: string;
  help: string;
  least: number;
  most: number;
  letters: string;
  /** How many go together, for the eye */
  together: number | null;
  /** On the key that sends it */
  verb: string;
  /** Who has a use for it */
  isForOwner: boolean;
  send: (typed: string) => void;
};

const NAME = {
  least: 3,
  most: 20,
  letters: NAME_LETTERS,
  together: null,
} as const;

const FIELDS: Readonly<Record<AccountField, Field>> = {
  create: {
    ...NAME,
    title: "Choose a username",
    help: "Everybody sees it, so do not take your real name. 3 to 20 letters, digits, - or _.",
    verb: "Create the account",
    isForOwner: false,
    send: createAccount,
  },
  rename: {
    ...NAME,
    title: "New username",
    help: "Everybody sees it, also in the fights you have flown. 3 to 20 letters, digits, - or _.",
    verb: "Change it",
    isForOwner: true,
    send: changeUsername,
  },
  recover: {
    title: "Recovery code",
    help: "One of those you kept when you made the account.",
    least: 20,
    most: 20,
    letters: CODE_LETTERS,
    together: 5,
    verb: "Get back in",
    isForOwner: false,
    send: recover,
  },
  letIn: {
    title: "Code on the headset",
    help: "The headset has it under Setup, Account, Show a code.",
    least: 8,
    most: 8,
    letters: CODE_LETTERS,
    together: 4,
    verb: "Go on",
    isForOwner: true,
    send: lookAtCode,
  },
};

export const spaced = (code: string, together: number): string =>
  code.match(new RegExp(`.{1,${together}}`, "g"))?.join("-") ?? "";

export const openField = (field: AccountField | null): void => {
  useAccount.setState({ word: null });
  useBoard.setState({ field, code: "" });
};

/** The one that is open, if whoever is there now has a use for it. */
export const readField = (): Field | null => {
  const { field } = useBoard.getState();
  const isOwner = useAccount.getState().status === "signedIn";

  if (field === null || FIELDS[field].isForOwner !== isOwner) return null;

  return FIELDS[field];
};

const read = ({ letters }: Field, text: string): string =>
  letters === CODE_LETTERS
    ? [...text.toUpperCase()].filter((letter) => isOfCode(letter)).join("")
    : [...text].filter((letter) => isOfName(letter)).join("");

const write = ({ most }: Field, code: string): void =>
  useBoard.setState({ code: code.slice(0, most) });

const add = (field: Field, text: string): void =>
  write(field, useBoard.getState().code + read(field, text));

const remove = (field: Field): void =>
  write(field, useBoard.getState().code.slice(0, -1));

const send = ({ least, send: sendIt }: Field): void => {
  const { code } = useBoard.getState();

  if (code.length >= least) sendIt(code);
};

/** Takes in what is typed on a keyboard, or pasted. */
export const hearAccount = ({ code, text }: Heard): void => {
  const field = readField();

  if (!field) return;
  if (code === "Backspace") remove(field);
  else if (code === "Enter") send(field);
  // All of it is meant, whatever was there
  else if (code === "Paste") write(field, read(field, text));
  else add(field, text);
};

/** How the last deed went, and whether one goes on. */
export const readWord = (): Pick<LivePage, "lines" | "alert"> => {
  const { word, isBusy } = useAccount.getState();

  if (isBusy) return { lines: ["One moment. Your device may ask for you."] };
  if (!word) return {};

  return word.isTrouble ? { alert: word.text } : { lines: [word.text] };
};

/** Where something is typed, by hand on the screen too. */
export const readTyping = (field: Field, isCompact: boolean): LivePage => {
  const { code } = useBoard.getState();
  const { title, help, letters, least, most, together, verb } = field;
  const { alert = null, lines = [help] } = readWord();
  const shown = together === null ? code : spaced(code, together);
  const isWhole = code.length >= least;

  return {
    title: code === "" ? title : `${shown}${code.length < most ? "_" : ""}`,
    back: { id: "back", name: "Back", press: () => openField(null) },
    listens: "letters",
    alert,
    lines: alert === null ? lines : [],
    groups: [
      {
        columns: isCompact ? 10 : 13,
        keys: [...letters].map((letter) => ({
          id: `letter-${letter}`,
          name: letter,
          press: () => add(field, letter),
        })),
      },
      {
        columns: 2,
        keys: [
          { id: "delete", name: "Delete", press: () => remove(field) },
          {
            id: "send",
            name: verb,
            spoken: isWhole ? verb : `${verb}, once all of it is typed`,
            isMain: isWhole,
            press: () => send(field),
          },
        ],
      },
    ],
  };
};
