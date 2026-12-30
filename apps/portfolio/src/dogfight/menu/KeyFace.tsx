import type { FC } from "react";
import { Icon, type IconName } from "@/shell/Icon";

/** What is seen of a key: a round of glass, lit while it is on, and its name under it. */
export const KeyFace: FC<{ icon: IconName; name: string }> = ({
  icon,
  name,
}) => (
  <>
    <span className="touch-face">
      <Icon name={icon} />
    </span>
    <span className="touch-drawer-name">{name}</span>
  </>
);
