import type { Object3D } from "three";

type Look = { node: Object3D; isVisible: boolean; isCulled: boolean };

/**
 * Runs some work with everything under a node in sight, hidden or not, and
 * leaves it as it was. What the work goes on with later sees it hidden again.
 */
export const showingAll = <Result>(
  root: Object3D,
  work: () => Result,
): Result => {
  const looks: Look[] = [];

  root.traverse((node) => {
    looks.push({
      node,
      isVisible: node.visible,
      isCulled: node.frustumCulled,
    });
    node.visible = true;
    node.frustumCulled = false;
  });

  try {
    return work();
  } finally {
    for (const { node, isVisible, isCulled } of looks) {
      node.visible = isVisible;
      node.frustumCulled = isCulled;
    }
  }
};
