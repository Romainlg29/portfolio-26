import { type FC, useCallback, useEffect, useRef, useState } from "react";
import { type Command, commandsOn, MOST_CODES } from "../../input/bindings";
import { useControls } from "../../input/useControls";
import { nameOfCommand } from "./commandRows";
import { type LayoutMap, nameOfCode, nameOfHeld } from "./keyNames";
import { listenForCode } from "./listenForCode";

type SharedProps = {
  command: Command;
  layout: LayoutMap | null;
  /** Says what else a change did */
  onNote: (note: string) => void;
};

type BindingKeyProps = SharedProps & {
  /** Null for a place that is still free */
  code: string | null;
  place: number;
};

/** One key of a command: a press on it, and it waits for another. */
const BindingKey: FC<BindingKeyProps> = (props) => {
  const { command, code, place, layout, onNote } = props;
  const button = useRef<HTMLButtonElement>(null);
  const [isWaiting, setIsWaiting] = useState(false);
  const [held, setHeld] = useState("");
  const listen = useCallback(() => {
    setHeld("");
    setIsWaiting(true);
  }, []);
  const name = nameOfCommand(command);
  const written = code === null ? "+" : nameOfCode(code, layout);

  useEffect(() => {
    if (!isWaiting || !button.current) return;

    const { bindings, bind, unbind } = useControls.getState();
    const stop = (): void => setIsWaiting(false);

    return listenForCode(button.current, {
      onCode: (next) => {
        const others = commandsOn(bindings, next)
          .filter((other) => other !== command)
          .map((other) => `“${nameOfCommand(other)}”`);

        stop();
        bind(command, next, place);
        onNote(
          others.length === 0
            ? ""
            : `${nameOfCode(next, layout)} does ${others.join(" and ")} too.`,
        );
      },
      onHeld: (modifiers) => setHeld(`${nameOfHeld(modifiers)} + …`),
      onRemove: () => {
        stop();
        if (code !== null) unbind(command, code);
      },
      onCancel: stop,
    });
  }, [isWaiting, command, code, place, layout, onNote]);

  return (
    <button
      ref={button}
      type="button"
      className="binding"
      data-waiting={isWaiting || undefined}
      aria-label={
        code === null ? `${name}: add a key` : `${name}: ${written}, change`
      }
      onClick={listen}
    >
      {isWaiting ? held || "Press a key" : written}
    </button>
  );
};

/** What the browser or the system still does with Ctrl, whatever a page says. */
const CTRL_WARNING = navigator.userAgent.includes("Mac")
  ? "With Ctrl held, macOS takes the arrow keys to change desktops."
  : "With Ctrl held, W closes the tab, T and N open others.";

/** What else a press does that is on several commands. */
const SharedWith: FC<{ command: Command }> = ({ command }) => {
  const bindings = useControls((state) => state.bindings);
  const others = new Set(
    bindings[command].flatMap((press) => commandsOn(bindings, press)),
  );

  others.delete(command);

  return others.size === 0 ? null : (
    <p className="warning">
      Shared with {[...others].map((other) => nameOfCommand(other)).join(", ")}
    </p>
  );
};

/** All that a command is on, and room for one more. */
export const BindingKeys: FC<SharedProps> = (props) => {
  const { command } = props;
  const codes = useControls(({ bindings }) => bindings[command]);
  const places: readonly (string | null)[] =
    codes.length < MOST_CODES ? [...codes, null] : codes;

  return (
    <div className="bindings">
      {places.map((code, place) => (
        // A place keeps the focus when its key changes
        // oxlint-disable-next-line react/no-array-index-key
        <BindingKey key={place} {...props} code={code} place={place} />
      ))}
      <SharedWith command={command} />
      {codes.some((code) => code.startsWith("Control")) && (
        <p className="warning">{CTRL_WARNING}</p>
      )}
    </div>
  );
};
