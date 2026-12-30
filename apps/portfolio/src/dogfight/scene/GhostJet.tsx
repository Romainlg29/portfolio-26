import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use } from "react";
import { Group, MathUtils, type Object3D } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { normalView, positionViewDirection, uniform, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { SHUT, showParts } from "@/jet/visibleParts";
import { meshesOf } from "@/scene/meshesOf";
import type { Dogfight } from "../combat/Dogfight";
import { NO_DAMAGE, WHOLE } from "../combat/parts";
import { hasGoals, useDogfight } from "../combat/useDogfight";
import type { Theatre } from "../replay/Theatre";
import { loadOutsideJet, WingParts } from "./breakableJet";
import { AT_ONCE } from "./frames";

/** Some 6,000 triangles: it has no paint that a finer one would show. */
const LEVEL = 3;
/** Dark enough for a white cloud behind it, and light enough for the ground */
const LIGHT = vec3(0.02, 0.7, 0.36);
/** How much is seen of a face that looks at the eye, and of one that turns away. */
const FACE = 0.45;
const RIM = 0.5;
const RIM_POWER = 2.5;
/** It begins right where the pilot is, who sees nothing of it up to the first. */
const HIDDEN_METERS = 25;
const SEEN_METERS = 70;

/** A jet of light, for one that is not there. */
class GhostModel extends Group {
  protected readonly _strength = uniform(0);
  protected readonly _material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  constructor(scene: Object3D) {
    super();

    const model = clone(scene);
    const rim = normalView.dot(positionViewDirection).abs().oneMinus();

    this._material.name = "RacingGhost";
    this._material.colorNode = LIGHT;
    this._material.opacityNode = rim
      .pow(RIM_POWER)
      .mul(RIM)
      .add(FACE)
      .mul(this._strength);
    showParts(model, SHUT);
    new WingParts(model).show({ airframe: WHOLE, damage: NO_DAMAGE });
    for (const mesh of meshesOf(model)) mesh.material = this._material;
    this.add(model);
    this.visible = false;
  }

  /** @hot */
  follow({ combat, school: { ghost } }: Dogfight): void {
    this._strength.value = MathUtils.smoothstep(
      ghost.meters,
      HIDDEN_METERS,
      SEEN_METERS,
    );
    this.visible = ghost.rival !== null && this._strength.value > 0;
    this.position.subVectors(ghost.position, combat.shown.own.position);
    this.quaternion.copy(ghost.attitude);
  }

  free(): void {
    this._material.dispose();
  }
}

const RacingGhost: FC<{ dogfight: Dogfight; theatre: Theatre }> = ({
  dogfight,
  theatre,
}) => {
  const { scene } = use(loadOutsideJet(LEVEL));
  const model = useInstance(
    () => new GhostModel(scene),
    [scene],
    (made) => made.free(),
  );

  useFrame(() => {
    if (theatre.isReplaying) model.visible = false;
    else model.follow(dogfight);
  }, AT_ONCE);

  return <primitive object={model} />;
};

/** Who flies along in a lesson: the pilot at their best, or the instructor. */
export const GhostJet: FC<{ dogfight: Dogfight; theatre: Theatre }> = (
  props,
) => {
  const isRaced = useDogfight(
    (state) => state.stage === "fight" && hasGoals(state),
  );

  return isRaced && <RacingGhost {...props} />;
};
