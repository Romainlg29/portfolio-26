import type { Heard } from "@/deck/board";
import {
  canBeLong,
  type Command,
  commandsOn,
  isLongPress,
  longOf,
  MENU_KEY,
  MOST_CODES,
  shortOf,
} from "../../input/bindings";
import { PressReader } from "../../input/PressReader";
import { useControls } from "../../input/useControls";
import { hasWay, type WayCommand, wayNames } from "../../input/ways";
import { commandRows, nameOfCommand } from "../commandRows";
import { type LayoutMap, nameOfCode, nameOfHeld } from "../keyNames";
import {
  type BoardContext,
  type LiveGroup,
  type LiveKey,
  type LivePage,
  type ReadPage,
} from "../liveBoard";
import { sectionKeys } from "../sectionKeys";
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

const bindTo = (made: string, layout: LayoutMap | null): void => {
  const { rebinding } = useBoard.getState();

  if (typeof rebinding?.place !== "number") return;

  const { command, place, isLong } = rebinding;
  const press = isLong === true ? longOf(made) : made;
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

/** Has the key that is changed do it by a long press, or by a short one. */
const changeLength = (layout: LayoutMap | null): void => {
  const { rebinding } = useBoard.getState();

  if (typeof rebinding?.place !== "number") return;

  const { command, place } = rebinding;
  const code = useControls.getState().bindings[command][place];

  choose({ command, place, isLong: rebinding.isLong !== true });
  // One that is there already is changed at once
  if (code !== undefined) bindTo(shortOf(code), layout);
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
  { command, place, isLong = false }: Rebinding & { place: number },
  layout: LayoutMap | null,
): LivePage => {
  const code = useControls.getState().bindings[command][place];
  const { note } = useBoard.getState();

  return {
    title: nameOfCommand(command),
    back: { id: "give-up", name: "Cancel", press: giveUp },
    lines: [
      "Press a key, a mouse button or the wheel. Escape cancels.",
      "A long press leaves the tap free for something else.",
      ...(note === "" ? [] : [note]),
    ],
    listens: "anything",
    groups: [
      {
        columns: 2,
        keys: [
          // A click presses what it is on, so it is asked for by its name
          {
            id: "left-click",
            name: "Left click",
            press: () => goOnWith(reader.whole("Mouse0"), layout),
          },
          ...(code === undefined || canBeLong(code)
            ? [
                {
                  id: "long-press",
                  name: "Long press",
                  value: isLong ? "On" : "Off",
                  isOn: isLong,
                  press: () => changeLength(layout),
                },
              ]
            : []),
          ...(code === undefined
            ? []
            : [
                {
                  id: "take-off",
                  name: `Take ${nameOfCode(code, layout)} off`,
                  press: takeOff,
                },
              ]),
        ],
      },
    ],
  };
};

/** What there is until a key takes it away, and so not "on" by it. */
const LABELS: Readonly<Partial<Record<WayCommand, string>>> = {
  toggleLimiter: "Limiter off",
  helmetMarks: "Hidden",
};

/** Whether a command lasts while its key is held, or until the next press. */
const wayGroup = (command: WayCommand): LiveGroup => ({
  label: LABELS[command] ?? "On",
  columns: 2,
  keys: (["hold", "toggle"] as const).map((way) => ({
    id: `way-${way}`,
    name: wayNames[way],
    isOn: useControls.getState().ways[command] === way,
    press: () => useControls.getState().chooseWay(command, way),
  })),
});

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
    title: nameOfCommand(command),
    back: { id: "all-keys", name: "Back", press: () => choose(null) },
    lines: [
      ...(controller === "" ? [] : [`Controller: ${controller}.`]),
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
            press: () => choose({ command, place, isLong: isLongPress(code) }),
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
      ...(hasWay(command) ? [wayGroup(command)] : []),
    ],
  };
};

const resetKey = (): LiveKey => ({
  id: "reset-keys",
  name: "Reset all",
  spoken: "Reset all controls",
  press: () => {
    useControls.getState().reset();
    choose(null, "All controls are as at first.");
  },
});

/** The commands of one kind, each with the keys that it is on. */
const readSection = ({ isCompact, layout }: BoardContext): LivePage => {
  const { bindings } = useControls.getState();
  const { note, section } = useBoard.getState();

  return {
    title: "Change a control",
    lines: note === "" ? [] : [note],
    tabs: [...sectionKeys(), resetKey()],
    groups: [
      {
        columns: isCompact ? 2 : 4,
        keys: commandRows
          .filter((row) => row.section === section)
          .map(({ command, name }) => {
            const caps = [
              ...(command === "openMenu" ? [MENU_KEY] : []),
              ...bindings[command],
            ].map((code) => nameOfCode(code, layout));

            return {
              id: `command-${command}`,
              name,
              value: caps.join(" / ") || "None",
              caps,
              press: () => choose({ command, place: null }),
            };
          }),
      },
    ],
  };
};

/** What does what, each key of it to be changed. */
export const readKeys: ReadPage = (context) => {
  if (context.isWorn) return readControllers(context);

  const { rebinding } = useBoard.getState();

  if (rebinding === null) return readSection(context);

  const { place } = rebinding;

  return place === null
    ? readCommand(rebinding, context.layout)
    : readWaiting({ ...rebinding, place }, context.layout);
};
