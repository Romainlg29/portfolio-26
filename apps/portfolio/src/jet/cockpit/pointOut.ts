import type { ControlId } from "./controls";
import { useCockpit } from "./useCockpit";

const SHOWN_MILLISECONDS = 4000;

let timer: ReturnType<typeof setTimeout> | undefined;

/** Turns the head to a control and lights it a while, to show where it is. */
export const pointOut = (id: ControlId): void => {
  clearTimeout(timer);
  // From none, for the head to turn to it a second time too
  useCockpit.setState({ sought: null });
  useCockpit.setState({ active: id, sought: id, pointedOut: id });
  timer = setTimeout(() => {
    useCockpit.setState(({ active }) => ({
      pointedOut: null,
      active: active === id ? null : active,
    }));
  }, SHOWN_MILLISECONDS);
};
