/** What React reads on a promise it is given, to `use` it without a pause. */
type Settled<Loaded> = Promise<Loaded> & {
  status?: "fulfilled";
  value?: Loaded;
};

/**
 * Loads something the first time it is asked for, and gives everyone after
 * the same promise, as React's `use` needs. Once it is here `use` returns it
 * at once: each pause would be held for 300 ms, by React's own rule.
 */
export const once = <Loaded>(
  load: () => Promise<Loaded>,
): (() => Promise<Loaded>) => {
  let loading: Settled<Loaded> | null = null;

  return () => {
    if (loading) return loading;

    const promise: Settled<Loaded> = load();

    loading = promise;
    void promise.then(
      (value) => {
        promise.status = "fulfilled";
        promise.value = value;
      },
      () => {
        // Whoever asked is told, and asks again or not
      },
    );

    return promise;
  };
};
