import { Sheet } from "glisse";
import { type FC, type ReactNode, useCallback } from "react";
import "./picker.css";

type PickerProps = {
  isOpen: boolean;
  /** What is chosen in it: its name, for the eye and for a screen reader */
  title: string;
  className: string;
  onClose: () => void;
  children: ReactNode;
};

/** The page's own Escape is the way back, which is not to be taken with the sheet's. */
const keepEscape = (event: { key: string; stopPropagation: () => void }) => {
  if (event.key === "Escape") event.stopPropagation();
};

/** Has a choice take the focus as its sheet opens: `<dialog>` looks for this. */
export const focusFirst = (element: HTMLElement | null): void =>
  element?.setAttribute("autofocus", "");

/**
 * Something to choose from, on a sheet from the bottom of the screen. It goes away by a
 * drag down, a press beside it, Escape or its button. It is a modal `<dialog>`: the focus
 * stays in it, and goes back to where it was.
 */
export const Picker: FC<PickerProps> = ({
  isOpen,
  title,
  className,
  onClose,
  children,
}) => {
  const change = useCallback(
    (isAsked: boolean) => {
      if (!isAsked) onClose();
    },
    [onClose],
  );

  return (
    <Sheet
      className={`picker ${className}`}
      open={isOpen}
      onOpenChange={change}
      title={title}
      handle
      closeButton
      onKeyDown={keepEscape}
    >
      {children}
    </Sheet>
  );
};
