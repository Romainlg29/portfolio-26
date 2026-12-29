import { Button } from "glisse";
import { type FC, type MouseEvent, useCallback, useEffect } from "react";
import { pressJetButton } from "@/desk/buttonPresses";
import { navigate, type Route, useRoute } from "@/router";
import { Icon } from "@/shell/Icon";
import { useButtonName } from "./buttonName";
import { ClimbIn } from "./ClimbIn";
import { DeskTabs } from "./DeskTabs";
import { JetSides } from "./JetSides";
import { type AccessKey, isUnder, keysAt, wayBack } from "./keys";
import { clearOutlines, focusOutline } from "./outlined";

/**
 * Keeps the focus where the next place's buttons are, on none of them: the
 * console has Enter then, and nothing of what was left stays outlined.
 */
const leaveKey = ({ currentTarget }: MouseEvent<HTMLElement>): void =>
  currentTarget.closest("nav")?.focus({ preventScroll: true });

type KeyProps = { item: AccessKey; onReadText: () => void };

/** What a key's press does, as the same press in the picture. */
const usePress = ({ item, onReadText }: KeyProps) =>
  useCallback(
    (event: MouseEvent<HTMLElement>) => {
      leaveKey(event);
      if (item.does === "go") navigate(item.path);
      else if (item.does === "press-button") pressJetButton();
      else onReadText();
    },
    [item, onReadText],
  );

/** Whether a key stands for where the visitor is already. */
const useIsCurrent = (item: AccessKey): boolean => {
  const route = useRoute();

  return item.does === "go" && isUnder(route, item.path);
};

const ButtonName: FC = () => useButtonName();

/**
 * One hidden button. While it has the focus its thing is outlined in the
 * picture; one that stands for no thing shows itself instead.
 */
const Key: FC<KeyProps> = ({ item, onReadText }) => {
  const { label, outline, does } = item;
  const isCurrent = useIsCurrent(item);
  const press = usePress({ item, onReadText });
  const outlineIt = useCallback(() => focusOutline(outline ?? null), [outline]);
  const leave = useCallback(() => focusOutline(null), []);

  if (outline === "canopy") return <ClimbIn onPress={press} />;

  return (
    <button
      type="button"
      className={outline ? "spoken" : "spoken shown-on-focus"}
      aria-current={isCurrent ? "page" : undefined}
      onClick={press}
      onFocus={outlineIt}
      onBlur={leave}
    >
      {does === "press-button" ? <ButtonName /> : label}
    </button>
  );
};

const BACK_ICON = <Icon name="back" />;

/** Always seen: up a level, from anywhere but the desk. */
const Back: FC<{ route: Route }> = ({ route }) => {
  const way = wayBack(route);
  const goBack = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      leaveKey(event);
      if (way) navigate(way.path);
    },
    [way],
  );

  return (
    way && (
      <Button
        className="back"
        icon={BACK_ICON}
        aria-label={`Back to ${way.name}`}
        onClick={goBack}
      />
    )
  );
};

/**
 * The hangar for the keyboard and for screen readers: a real button for all
 * that a press in the picture does. They are buttons and not links for Safari,
 * whose Tab goes past links.
 */
export const AccessKeys: FC<{ onReadText: () => void }> = ({ onReadText }) => {
  const route = useRoute();

  useEffect(() => clearOutlines, [route.path]);

  return (
    <nav className="access-keys" aria-label="Hangar" tabIndex={-1}>
      <Back route={route} />
      {route.station === "jet" && <JetSides />}
      {route.station === "desk" && <DeskTabs />}
      {keysAt(route).map((item) => (
        <Key key={item.label} item={item} onReadText={onReadText} />
      ))}
    </nav>
  );
};
