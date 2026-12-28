/**
 * Has the keys come to the picture: from the hangar round its frame, from the
 * browser, or from a button that was pressed last.
 */
export const takeKeys = (): void => {
  const { activeElement } = document;

  if (activeElement instanceof HTMLElement) activeElement.blur();
  if (!document.hasFocus()) window.focus();
};
