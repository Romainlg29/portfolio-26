/**
 * Where a key leads from one of a panel's controls, or null for a key that
 * does not. Left and right go one by one, up and down from row to row.
 * @param isSlider Whether up and down are the control's own, to move it
 */
export const stepInPanel = (
  key: string,
  index: number,
  { count, columnCount = 1 }: { count: number; columnCount?: number },
  isSlider = false,
): number | null => {
  const isUpright = key === "ArrowUp" || key === "ArrowDown";

  if (isUpright && isSlider) return null;

  const steps: Readonly<Record<string, number>> = {
    ArrowLeft: index - 1,
    ArrowRight: index + 1,
    ArrowUp: index - columnCount,
    ArrowDown: index + columnCount,
    Home: 0,
    End: count - 1,
  };
  const step = steps[key];

  if (step === undefined) return null;

  return step < 0 || step >= count ? index : step;
};
