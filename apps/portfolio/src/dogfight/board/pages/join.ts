import type { Heard } from "@/deck/board";
import { goToStep } from "@/deck/useStep";
import type { Dogfight } from "../../combat/Dogfight";
import { askWhenAble } from "../../embed/askWhenAble";
import type { ReadPage } from "../liveBoard";
import { openPage, useBoard } from "../useBoard";

/** As the server draws them: none that looks like another. */
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;

const read = (text: string): string =>
  [...text.toUpperCase()].filter((letter) => LETTERS.includes(letter)).join("");

const write = (code: string): void =>
  useBoard.setState({ code: code.slice(0, CODE_LENGTH) });

const add = (text: string): void =>
  write(useBoard.getState().code + read(text));

const remove = (): void => write(useBoard.getState().code.slice(0, -1));

const goBack = (): void => {
  openPage("fight");
  goToStep("people");
};

const join = (dogfight: Dogfight): void => {
  const { code } = useBoard.getState();

  if (code.length < CODE_LENGTH) return;

  openPage("fight");
  askWhenAble(dogfight, { type: "join", code });
};

/** Takes in what is typed on a keyboard, or pasted. */
export const hearCode = (dogfight: Dogfight, { code, text }: Heard): void => {
  if (code === "Backspace") remove();
  else if (code === "Enter") join(dogfight);
  // All of it is meant, whatever was there
  else if (code === "Paste") write(read(text));
  else add(text);
};

/** Where the code of an invitation is typed, by hand on the screen too. */
export const readJoin: ReadPage = ({ dogfight, isCompact }) => {
  const { code } = useBoard.getState();
  const isWhole = code.length === CODE_LENGTH;

  return {
    title: `Their code:  ${[...code.padEnd(CODE_LENGTH, "_")].join(" ")}`,
    back: { id: "back", name: "Back", press: goBack },
    listens: "letters",
    groups: [
      {
        columns: isCompact ? 8 : 11,
        keys: [...LETTERS].map((letter) => ({
          id: `letter-${letter}`,
          name: letter,
          press: () => add(letter),
        })),
      },
      {
        columns: 2,
        keys: [
          { id: "delete", name: "Delete", press: remove },
          {
            id: "join-code",
            name: "Join",
            spoken: isWhole ? "Join" : "Join, once the code is whole",
            isMain: isWhole,
            press: () => join(dogfight),
          },
        ],
      },
    ],
  };
};
