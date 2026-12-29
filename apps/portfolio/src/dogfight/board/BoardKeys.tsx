import { type FC, useCallback, useEffect } from "react";
import type { Board, BoardKey } from "@/deck/board";
import { speakKey } from "@/jet/cockpit/pages/board";
import { useCockpit } from "@/jet/cockpit/useCockpit";

type Press = (id: string) => void;

const Key: FC<{ boardKey: BoardKey; onPress: Press }> = ({
  boardKey,
  onPress,
}) => {
  const { id } = boardKey;
  const focus = useCallback(
    () => useCockpit.setState({ focusedTile: id }),
    [id],
  );
  const blur = useCallback(
    () => useCockpit.setState({ focusedTile: null }),
    [],
  );
  const press = useCallback(() => onPress(id), [onPress, id]);

  return (
    <button type="button" onFocus={focus} onBlur={blur} onClick={press}>
      {speakKey(boardKey)}
    </button>
  );
};

/**
 * The menu on the jet's screen for the keyboard and for screen readers: a real
 * button for each key, out of sight, where the one with the focus is lit.
 */
export const BoardKeys: FC<{ board: Board; onPress: Press }> = ({
  board,
  onPress,
}) => {
  const { title, back, tabs, hero, lines, alert, entries, pilots, groups } =
    board;

  // Whatever had the focus may be gone with the page before
  useEffect(() => () => useCockpit.setState({ focusedTile: null }), []);

  return (
    <main className="spoken">
      <h1>{title}</h1>
      <nav aria-label="Pages">
        {tabs.map((key) => (
          <Key key={key.id} boardKey={key} onPress={onPress} />
        ))}
      </nav>
      {back && <Key boardKey={back} onPress={onPress} />}
      {hero && <p>{hero.text}</p>}
      {alert !== null && <p role="alert">{alert}</p>}
      <p role="status">{lines.join(" ")}</p>
      <ul>
        {[...(hero?.figures ?? []), ...entries].map(({ name, value }) => (
          <li key={name}>
            {name}: {value}
          </li>
        ))}
        {pilots.map(({ place, name, wins, losses, rating }) => (
          <li key={name}>
            {place === null ? "You" : place}, {name}: {wins} won, {losses} lost,
            rated {Math.round(rating)}
          </li>
        ))}
      </ul>
      {groups.map(({ label, keys }) => (
        <div
          key={`${label} ${keys[0]?.id}`}
          role="group"
          aria-label={label ?? title}
        >
          {keys.map((key) => (
            <Key key={key.id} boardKey={key} onPress={onPress} />
          ))}
        </div>
      ))}
    </main>
  );
};
