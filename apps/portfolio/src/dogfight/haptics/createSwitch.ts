/** Safari's own switch: the phone ticks each time that one flips. */
export const createSwitch = (): HTMLInputElement => {
  const input = document.createElement("input");

  input.type = "checkbox";
  input.setAttribute("switch", "");
  input.setAttribute("aria-hidden", "true");
  input.tabIndex = -1;

  return input;
};
