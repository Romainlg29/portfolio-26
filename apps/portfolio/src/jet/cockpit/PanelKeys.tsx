import {
  type FC,
  type FocusEvent,
  type KeyboardEvent,
  useCallback,
  useState,
} from "react";
import { ControlKeys } from "./ControlKeys";
import type { ControlPanel } from "./controls";
import { stepInPanel } from "./panelSteps";

const KEYS = "button, input";

/**
 * A panel's controls for the keyboard: Tab stops once, at the last one used,
 * and the arrows go through the rest.
 */
export const PanelKeys: FC<{ panel: ControlPanel }> = ({ panel }) => {
  const { name, controls, columnCount } = panel;
  const [stop, setStop] = useState<string | undefined>(controls[0]?.id);

  const remember = useCallback(({ target }: FocusEvent<HTMLElement>) => {
    const { control } = target.dataset;

    if (control !== undefined) setStop(control);
  }, []);
  const move = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const keys = [...event.currentTarget.querySelectorAll<HTMLElement>(KEYS)];
      const target = event.target as HTMLElement;
      const next = stepInPanel(
        event.key,
        keys.indexOf(target),
        { count: keys.length, columnCount },
        target instanceof HTMLInputElement,
      );

      if (next === null) return;

      event.preventDefault();
      keys[next]?.focus();
    },
    [columnCount],
  );

  return (
    <div
      role="toolbar"
      aria-label={name}
      tabIndex={-1}
      onFocus={remember}
      onKeyDown={move}
    >
      {controls.map((control) => (
        <ControlKeys
          key={control.id}
          control={control}
          tabIndex={control.id === stop ? 0 : -1}
        />
      ))}
    </div>
  );
};
