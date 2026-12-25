import { type FC, useEffect, useState } from "react";

type Row = { what: string; keys: string; controller: string };

/** Where the letters are, for a keyboard laid out as an American one. */
const PLACES = {
  KeyW: "W",
  KeyA: "A",
  KeyS: "S",
  KeyD: "D",
  KeyQ: "Q",
  KeyE: "E",
  KeyF: "F",
  KeyR: "R",
  KeyC: "C",
  KeyX: "X",
  KeyZ: "Z",
  KeyV: "V",
} as const;

type Letters = Readonly<Record<keyof typeof PLACES, string>>;

type LayoutMap = { get: (code: string) => string | undefined };

/** What is written on the visitor's own keys, where the browser says it. */
const useLetters = (): Letters => {
  const [letters, setLetters] = useState<Letters>(PLACES);

  useEffect(() => {
    const { keyboard } = navigator as {
      keyboard?: { getLayoutMap?: () => Promise<LayoutMap> };
    };

    void keyboard?.getLayoutMap?.().then((layout) => {
      setLetters(
        Object.fromEntries(
          Object.entries(PLACES).map(([code, letter]) => [
            code,
            layout.get(code)?.toUpperCase() ?? letter,
          ]),
        ) as Letters,
      );
    });
  }, []);

  return letters;
};

const rowsFor = (letters: Letters): readonly Row[] => [
  {
    what: "Pull and push",
    keys: `${letters.KeyS} ${letters.KeyW}, or down and up`,
    controller: "Left stick",
  },
  {
    what: "Roll",
    keys: `${letters.KeyA} ${letters.KeyD}, or left and right`,
    controller: "Left stick",
  },
  {
    what: "Rudder",
    keys: `${letters.KeyQ} ${letters.KeyE}`,
    controller: "Shoulders",
  },
  {
    what: "Throttle, reheat and brake",
    keys: `Shift or ${letters.KeyR}, and ${letters.KeyF}`,
    controller: "Triggers",
  },
  { what: "Gun", keys: "Space", controller: "A or cross" },
  {
    what: "Missile, once locked",
    keys: `Enter or ${letters.KeyC}`,
    controller: "B or circle",
  },
  { what: "Flares", keys: letters.KeyX, controller: "X or square" },
  { what: "Other missile", keys: letters.KeyZ, controller: "Up" },
  { what: "Look at the foe", keys: letters.KeyV, controller: "Y or triangle" },
  { what: "Look round", keys: "Drag", controller: "Right stick" },
];

/** What does what, with keys and with a controller. */
export const ControlsHelp: FC = () => {
  const rows = rowsFor(useLetters());

  return (
    <details className="help">
      <summary>Controls</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">To</th>
            <th scope="col">Keys</th>
            <th scope="col">Controller</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ what, keys, controller }) => (
            <tr key={what}>
              <th scope="row">{what}</th>
              <td>{keys}</td>
              <td>{controller}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        On a phone, hold it sideways: the stick is on the left, the throttle on
        the edge at the right.
      </p>
    </details>
  );
};
