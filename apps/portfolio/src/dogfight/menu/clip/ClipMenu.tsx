import { type FC, type ReactNode, useCallback, useId, useRef } from "react";
import { keepFocus } from "../keepFocus";
import { ClipIcon } from "./ClipKey";

export type MenuItem = {
  key: string | number;
  words: string;
  isChosen: boolean;
  onChoose: () => void;
};

export type MenuGroup = { name: string; items: readonly MenuItem[] };

const EDGE_PIXELS = 12;
const APART_PIXELS = 8;

/** Over its button, or as near to that as the window lets it be. */
const place = (panel: HTMLElement, button: HTMLElement): void => {
  const { left, top, width } = button.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = panel;
  const most = innerWidth - offsetWidth - EDGE_PIXELS;
  const wanted = left + (width - offsetWidth) / 2;

  Object.assign(panel.style, {
    left: `${Math.max(Math.min(wanted, most), EDGE_PIXELS)}px`,
    top: `${Math.max(top - offsetHeight - APART_PIXELS, EDGE_PIXELS)}px`,
  });
};

const Item: FC<MenuItem & { onDone: () => void }> = ({
  words,
  isChosen,
  onChoose,
  onDone,
}) => {
  const choose = useCallback(() => {
    onChoose();
    onDone();
  }, [onChoose, onDone]);

  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={isChosen}
      onMouseDown={keepFocus}
      onClick={choose}
    >
      {isChosen && <ClipIcon name="chosen" />}
      {words}
    </button>
  );
};

type MenuProps = {
  name: string;
  groups: readonly MenuGroup[];
  children: ReactNode;
};

/** A button with what is chosen on it. Pressed, it has all there is to choose from. */
export const ClipMenu: FC<MenuProps> = ({ name, groups, children }) => {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => panel.current?.hidePopover(), []);
  const open = useCallback(() => {
    if (panel.current && button.current) place(panel.current, button.current);
  }, []);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="cut-key"
        data-kind="plain"
        aria-label={name}
        aria-haspopup="menu"
        popoverTarget={id}
        onMouseDown={keepFocus}
      >
        <span>{children}</span>
        <ClipIcon name="unfold" />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        className="cut-menu"
        role="menu"
        aria-label={name}
        onToggle={open}
      >
        {groups
          .filter(({ items }) => items.length > 0)
          .map(({ name: title, items }) => (
            <div key={title} role="group" aria-label={title}>
              <b aria-hidden>{title}</b>
              {items.map(({ key, ...item }) => (
                <Item key={key} {...item} onDone={close} />
              ))}
            </div>
          ))}
      </div>
    </>
  );
};
