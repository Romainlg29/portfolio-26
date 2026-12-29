import type { SubmitEvent } from "react";

/** What was typed in a form's field. The page stays, as scripts do the sending. */
export const readField = (
  event: SubmitEvent<HTMLFormElement>,
  name: string,
): string => {
  event.preventDefault();

  const typed = new FormData(event.currentTarget).get(name);

  return typeof typed === "string" ? typed.trim() : "";
};
