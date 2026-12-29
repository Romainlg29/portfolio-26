import { TabBar } from "glisse";
import type { FC } from "react";
import { navigate } from "@/router";
import { Icon } from "@/shell/Icon";

const TABS = [
  { value: "/projects", label: "Projects", icon: <Icon name="projects" /> },
  { value: "/bench", label: "Bench", icon: <Icon name="bench" /> },
  { value: "/jet", label: "Jet", icon: <Icon name="jet" /> },
  { value: "/cockpit", label: "Cockpit", icon: <Icon name="cockpit" /> },
];

/**
 * Where to go from the desk, on a touched screen: a finger cannot hover to find out what
 * answers in the picture. None is chosen, as the visitor is at none of them yet.
 */
export const DeskTabs: FC = () => (
  <TabBar
    className="desk-tabs"
    aria-label="From the desk"
    items={TABS}
    value={null}
    onValueChange={navigate}
  />
);
