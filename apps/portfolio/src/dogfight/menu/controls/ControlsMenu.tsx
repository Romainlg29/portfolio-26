import { type FC, useCallback, useState } from "react";
import { useControls } from "../../input/useControls";
import { BindingKeys } from "./BindingKeys";
import { commandRows } from "./commandRows";
import { useLayout } from "./keyNames";
import { LookSettings } from "./LookSettings";

/** What does what, each key of it to be changed, and how the mouse flies. */
export const ControlsMenu: FC = () => {
  const layout = useLayout();
  const [note, setNote] = useState("");
  const reset = useCallback(() => {
    useControls.getState().reset();
    setNote("All controls are as at first.");
  }, []);

  return (
    <details className="help">
      <summary>Controls and keys</summary>
      <LookSettings />
      <p>
        Press a key below, then the one you want: a key, a mouse button or the
        wheel, alone or with Ctrl, Alt or Shift held. Give one key to several
        actions, and it does them all. Delete takes it off.
      </p>
      <p className="note" role="status">
        {note}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">To</th>
            <th scope="col">Keys and mouse</th>
            <th scope="col">Controller</th>
          </tr>
        </thead>
        <tbody>
          {commandRows.map(({ command, name, controller }) => (
            <tr key={command}>
              <th scope="row">{name}</th>
              <td>
                <BindingKeys
                  command={command}
                  layout={layout}
                  onNote={setNote}
                />
              </td>
              <td>{controller}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="key" onClick={reset}>
        Reset all controls
      </button>
      <p className="on-a-phone">
        On a phone, hold it sideways: the stick is on the left, the throttle on
        the edge at the right. Tap a screen to lean in to it, and hold a finger
        on a switch to read its name.
      </p>
    </details>
  );
};
