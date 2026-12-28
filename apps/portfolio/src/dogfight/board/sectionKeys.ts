import { SECTION_NAMES, sections } from "./commandRows";
import type { LiveKey } from "./liveBoard";
import { useBoard } from "./useBoard";

/** One for each kind of control, the one that is shown lit. */
export const sectionKeys = (): readonly LiveKey[] =>
  sections.map((section) => ({
    id: `section-${section}`,
    name: SECTION_NAMES[section],
    isOn: section === useBoard.getState().section,
    press: () => useBoard.setState({ section, note: "" }),
  }));
