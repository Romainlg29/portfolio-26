/** A time that is raced for: minutes, seconds and tenths, as `1:04.2`. */
export const formatSeconds = (seconds: number): string => {
  const tenths = Math.round(seconds * 10);
  const rest = ((tenths % 600) / 10).toFixed(1).padStart(4, "0");

  return `${Math.floor(tenths / 600)}:${rest}`;
};
