import { getScheduler, type RootState } from "@react-three/fiber";

const LONGEST_FRAME_SECONDS = 0.05;

/** The part of the scheduler that React Three Fiber has no setting for. */
type Roots = { roots: Map<string, { maxDelta: number | undefined }> };

/**
 * Has no frame told that it is long. One that waited for the page's other work
 * would otherwise have everything that moves jump by as much.
 */
export const steadyFrames = ({ internal }: RootState): void => {
  const { roots } = getScheduler() as unknown as Roots;
  const root = roots.get(internal.rootId!);

  if (root) root.maxDelta = LONGEST_FRAME_SECONDS;
};
