import { Button } from "glisse";
import { type FC, type MouseEvent, useCallback } from "react";
import { Icon } from "@/shell/Icon";
import { focusOutline } from "./outlined";

const ICON = <Icon name="cockpit" />;

const outlineIt = (): void => focusOutline("canopy");
const leave = (): void => focusOutline(null);

type ClimbInProps = { onPress: (event: MouseEvent<HTMLElement>) => void };

/** The way into the seat, always seen beside the jet: nothing else says that there is one. */
export const ClimbIn: FC<ClimbInProps> = ({ onPress }) => {
  const press = useCallback(
    (event: MouseEvent<HTMLElement>) => onPress(event),
    [onPress],
  );

  return (
    <Button
      className="climb-in"
      icon={ICON}
      onClick={press}
      onFocus={outlineIt}
      onBlur={leave}
    >
      Cockpit
    </Button>
  );
};
