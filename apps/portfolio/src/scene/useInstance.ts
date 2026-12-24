import { type DependencyList, useLayoutEffect, useRef } from "react";

type Slot<Instance> = { instance: Instance; dependencies: DependencyList };

type Disposable = { dispose?: () => void };

const isSame = (left: DependencyList, right: DependencyList): boolean =>
  left.every((value, index) => Object.is(value, right[index]));

/**
 * Makes an instance once for its dependencies, there from the first render,
 * and disposes of it when they change or the component goes. As the hook of
 * `@aeronautic/core` 1.0, which the published controls do not go with yet.
 */
export const useInstance = <Instance>(
  create: () => Instance,
  dependencies: DependencyList,
): Instance => {
  const slot = useRef<Slot<Instance> | null>(null);

  if (
    slot.current === null ||
    !isSame(slot.current.dependencies, dependencies)
  ) {
    slot.current = { instance: create(), dependencies };
  }

  const { instance } = slot.current;

  const mounted = useRef<Instance | null>(null);

  useLayoutEffect(() => {
    mounted.current = instance;

    return () => {
      mounted.current = null;
      // StrictMode sets the effect up again at once: only a real unmount disposes
      queueMicrotask(() => {
        if (mounted.current !== instance) (instance as Disposable).dispose?.();
      });
    };
  }, [instance]);

  return instance;
};
