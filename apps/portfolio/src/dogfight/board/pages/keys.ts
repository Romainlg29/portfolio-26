import type { Heard } from "@/deck/board";
import { type Command, commandsOn, MOST_CODES } from "../../input/bindings";
import { PressReader } from "../../input/PressReader";
import { useControls } from "../../input/useControls";
import { commandRows, nameOfCommand } from "../commandRows";
import { type LayoutMap, nameOfCode, nameOfHeld } from "../keyNames";
import {
  type BoardContext,
  type LivePage,
  partOf,
  type ReadPage,
} from "../liveBoard";
import { readControllers } from "./controllers";
import { type Rebinding, useBoard } from "../useBoard";

/** What the browser or the system still does with Ctrl, whatever a page says. */
const readWarning = (codes: readonly string[]): string | null => {
  if (!codes.some((code) => code.startsWith("Control"))) return null;

  return navigator.userAgent.includes("Mac")
    ? "With Ctrl held, macOS takes the arrow keys to change desktops."
    : "With Ctrl held, W closes the tab, T and N open others.";
};

/** What is held while a press is waited for. */
let reader = new PressReader();

const choose = (rebinding: Rebinding | null, note = ""): void => {
  reader = new PressReader();
  useBoard.setState({ rebinding, note });
};

/** What else a press does, beside the command that is changed. */
const othersOn = (
  presses: readonly string[],
  command: Command,
): readonly string[] => {
  const { bindings } = useControls.getState();
  const others = new Set(
    presses.flatMap((press) => commandsOn(bindings, press)),
  );

  others.delete(command);

  return [...others].map((other) => nameOfCommand(other));
};

const bindTo = (press: string, layout: LayoutMap | null): void => {
  const { rebinding } = useBoard.getState();

  if (typeof rebinding?.place !== "number") return;

  const { command, place } = rebinding;
  const others = othersOn([press], command);

  useControls.getState().bind(command, press, place);
  choose(
    { command, place: null },
    others.length === 0
      ? ""
      : `${nameOfCode(press, layout)} does ${others.join(" and ")} too.`,
  );
};

const takeOff = (): void => {
  const { rebinding } = useBoard.getState();

  if (typeof rebinding?.place !== "number") return;

  const { command, place } = rebinding;
  const { bindings, unbind } = useControls.getState();
  const code = bindings[command][place];

  if (code !== undefined) unbind(command, code);
  choose({ command, place: null });
};

const giveUp = (): void => {
  const { rebinding } = useBoard.getState();

  if (rebinding) choose({ ...rebinding, place: null });
};

/** The press is whole, or there is more of it to come. */
const goOnWith = (press: string | null, layout: LayoutMap | null): void => {
  if (press !== null) bindTo(press, layout);
  else if (reader.held.size > 0) {
    useBoard.setState({ note: `${nameOfHeld(reader.held)} + …` });
  }
};

/** Takes in the keys that a command is to be on, one by one. */
export const hearKey = (
  { code, isLift }: Heard,
  layout: LayoutMap | null,
): void => {
  const isAlone = reader.held.size === 0;

  if (isLift === true) goOnWith(reader.up(code), layout);
  else if (code === "Escape") giveUp();
  else if (isAlone && (code === "Delete" || code === "Backspace")) takeOff();
  else goOnWith(reader.down(code), layout);
};

/** One key waits for another. */
const readWaiting = (
  { command, place }: Rebinding & { place: number },
  layout: LayoutMap | null,
): LivePage => {
  const code = useControls.getState().bindings[command][place];
  const { note } = useBoard.getState();

  return {
    lines: [
      `${nameOfCommand(command)}: press a key, a mouse button or the wheel, alone or with Ctrl, Alt or Shift held. Escape changes nothing.`,
      ...(note === "" ? [] : [note]),
    ],
    listens: "anything",
    groups: [
      {
        columns: 3,
        keys: [
          // A click presses what it is on, so it is asked for by its name
          {
            id: "left-click",
            name: "Left click",
            press: () => goOnWith(reader.whole("Mouse0"), layout),
          },
          ...(code === undefined
            ? []
            : [
                {
                  id: "take-off",
                  name: `Take ${nameOfCode(code, layout)} off`,
                  press: takeOff,
                },
              ]),
          { id: "give-up", name: "Cancel", press: giveUp },
        ],
      },
    ],
  };
};

/** One command, and the keys that it is on. */
const readCommand = (
  { command }: Rebinding,
  layout: LayoutMap | null,
): LivePage => {
  const codes = useControls.getState().bindings[command];
  const { controller } = commandRows.find((row) => row.command === command)!;
  const warning = readWarning(codes);
  const others = othersOn(codes, command);
  const { note } = useBoard.getState();

  return {
    lines: [
      `${nameOfCommand(command)}: press a key below to change it.`,
      ...(controller === "" ? [] : [`On a controller: ${controller}.`]),
      // The note says it of the key that was just chosen
      ...(note === "" ? [] : [note]),
      ...(note !== "" || others.length === 0
        ? []
        : [`Shared with ${others.join(", ")}.`]),
      ...(warning === null ? [] : [warning]),
    ],
    groups: [
      {
        columns: MOST_CODES,
        keys: [
          ...codes.map((code, place) => ({
            id: `binding-${place}`,
            name: nameOfCode(code, layout),
            spoken: `${nameOfCode(code, layout)}, change`,
            press: () => choose({ command, place }),
          })),
          ...(codes.length < MOST_CODES
            ? [
                {
                  id: "add-binding",
                  name: "Add a key",
                  press: () => choose({ command, place: codes.length }),
                },
              ]
            : []),
        ],
      },
      {
        columns: MOST_CODES,
        keys: [
          { id: "all-keys", name: "All controls", press: () => choose(null) },
        ],
      },
    ],
  };
};

/** Every command, by the order it is read in. */
const readAll = ({ isCompact, layout }: BoardContext): LivePage => {
  const { bindings } = useControls.getState();
  const { note } = useBoard.getState();
  const { shown, pager } = partOf(commandRows, isCompact ? 6 : 10);

  return {
    lines: [note === "" ? "Press a control to change its keys." : note],
    groups: [
      {
        columns: isCompact ? 2 : 5,
        keys: shown.map(({ command, name }) => ({
          id: `command-${command}`,
          name,
          value:
            bindings[command]
              .map((code) => nameOfCode(code, layout))
              .join(" / ") || "None",
          press: () => choose({ command, place: null }),
        })),
      },
      {
        columns: isCompact ? 3 : 5,
        keys: [
          ...pager,
          {
            id: "reset-keys",
            name: "Reset all",
            spoken: "Reset all controls",
            press: () => {
              useControls.getState().reset();
              choose(null, "All controls are as at first.");
            },
          },
        ],
      },
    ],
  };
};

/** What does what, each key of it to be changed. */
export const readKeys: ReadPage = (context) => {
  if (context.isWorn) return readControllers(context);

  const { rebinding } = useBoard.getState();

  if (rebinding === null) return readAll(context);

  const { command, place } = rebinding;

  return place === null
    ? readCommand(rebinding, context.layout)
    : readWaiting({ command, place }, context.layout);
};
