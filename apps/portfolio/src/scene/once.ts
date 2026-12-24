/**
 * Loads something the first time it is asked for, and gives everyone after
 * the same promise, as React's `use` needs.
 */
export const once = <Loaded>(
  load: () => Promise<Loaded>,
): (() => Promise<Loaded>) => {
  let loading: Promise<Loaded> | null = null;

  return () => (loading ??= load());
};
