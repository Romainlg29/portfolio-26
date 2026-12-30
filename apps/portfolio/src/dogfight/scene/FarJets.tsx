import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use, useCallback, useRef } from "react";
import { Group, type Object3D, Vector3 } from "three";
import { type JetModel, loadJetGear } from "@/jet/jetModels";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { Paint } from "@/deck/useLook";
import { coatOf } from "@/jet/Coat";
import { SHUT, showParts } from "@/jet/visibleParts";
import { useQuality } from "@/quality";
import { ENGINES, wholenessOf } from "../combat/parts";
import { OTHERS, type Other } from "../combat/seats";
import { jetOf, type ShownJet } from "../combat/ShownFight";
import type { Theatre } from "../replay/Theatre";
import { loadOutsideJet, WingParts } from "./breakableJet";
import { AT_ONCE } from "./frames";
import { LandingGear } from "./LandingGear";
import { LooseParts } from "./LooseParts";
import { MotorGlints } from "./MotorGlints";
import { useHeat } from "./useHeat";

/** Some 6,000 triangles, and some 600: from the second on, a jet is few pixels. */
const NEAR_LEVEL = 3;
const FAR_LEVEL = 4;
const FAR_FROM_METERS = 1500;

/** The model's `FX_Exhaust_…`, the left one first as in `ENGINES`. */
const EXHAUSTS = [new Vector3(-0.75, 0, 7), new Vector3(0.75, 0, 7)];
/** Over this the engines burn with a flame that is seen from far off. */
const REHEAT_FROM = 1;

const place = new Vector3();

/** A jet as it is drawn from some way off, by how far that is. */
class FarJet extends Group {
  protected readonly _near: Object3D;
  protected readonly _far: Object3D;
  protected readonly _wings: readonly WingParts[];
  protected readonly _gearModel: JetModel;
  /** Made the first time that it is seen: few of them ever land */
  protected _gear: LandingGear | null = null;

  constructor(near: Object3D, far: Object3D, gear: JetModel) {
    super();
    this._gearModel = gear;
    this._near = clone(near);
    this._far = clone(far);
    for (const model of [this._near, this._far]) showParts(model, SHUT);
    this._wings = [new WingParts(this._near), new WingParts(this._far)];
    this.add(this._near, this._far);
    this.visible = false;
  }

  /**
   * @param origin The middle of the world
   * @param middle What the picture is about
   * @hot
   */
  follow(jet: ShownJet, origin: Vector3, middle: Vector3): void {
    this.position.subVectors(jet.position, origin);
    this.quaternion.copy(jet.attitude);

    const isFar = jet.position.distanceTo(middle) > FAR_FROM_METERS;

    this._near.visible = !isFar;
    this._far.visible = isFar;
    for (const wings of this._wings) wings.show(jet);
  }

  /**
   * Has its landing gear out for as long as it is near enough to be seen.
   * @hot
   */
  showGear(
    jet: ShownJet,
    { groundHeight, passedSeconds }: Theatre,
    paint: Paint,
  ): void {
    const isShown =
      this._near.visible && (jet.gear > 0 || this._gear?.visible === true);

    if (!isShown) {
      if (this._gear) this._gear.visible = false;
      this._gear?.settle();

      return;
    }

    this._gear ??= this._makeGear();
    this._gear.follow(jet, groundHeight, passedSeconds);
    this._gear.paint(paint);
  }

  free(): void {
    this._gear?.free();
  }

  protected _makeGear(): LandingGear {
    const gear = new LandingGear(this._gearModel, this._near);

    this.add(gear);

    return gear;
  }
}

const OneFarJet: FC<{ theatre: Theatre; who: Other }> = ({ theatre, who }) => {
  const near = use(loadOutsideJet(NEAR_LEVEL));
  const far = use(loadOutsideJet(FAR_LEVEL));
  const gear = use(loadJetGear(useQuality().finestJetLevel));
  const jet = useInstance(
    () => new FarJet(near.scene, far.scene, gear),
    [near, far, gear],
    (made) => made.free(),
  );
  const group = useRef<Group>(jet);

  useFrame(() => {
    const { shown } = theatre;
    const seen = jetOf(shown, who);

    jet.visible = seen.isSeen && theatre.seatOf("nearest") !== who;
    if (jet.visible) {
      const paint = theatre.paintOf(who);

      jet.follow(seen, shown.own.position, theatre.middle);
      coatOf(jet).paint(paint);
      coatOf(jet).scar(theatre.scars.of(who));
      jet.showGear(seen, theatre, paint);
    }
  }, AT_ONCE);
  useHeat(
    group,
    useCallback(() => jetOf(theatre.shown, who).throttle, [theatre, who]),
  );

  return <primitive ref={group} object={jet} />;
};

/** The reheat of the jets that are drawn simply: a point of light for each engine. */
const FarFlames: FC<{ theatre: Theatre }> = ({ theatre }) => {
  const glints = useInstance(
    () => new MotorGlints(OTHERS.length * EXHAUSTS.length),
    [],
    (made) => made.free(),
  );

  useFrame(() => {
    const { shown } = theatre;
    let count = 0;

    for (const who of OTHERS) {
      const jet = jetOf(shown, who);
      const isBurning = jet.isSeen && jet.throttle > REHEAT_FROM;

      if (!isBurning || theatre.seatOf("nearest") === who) continue;

      for (let index = 0; index < EXHAUSTS.length; index += 1) {
        if (wholenessOf(jet.airframe, ENGINES[index]!) <= 0) continue;

        place
          .copy(EXHAUSTS[index]!)
          .applyQuaternion(jet.attitude)
          .add(jet.position)
          .sub(shown.own.position);
        glints.light(count, place);
        count += 1;
      }
    }
    glints.putOut(count);
  }, AT_ONCE);

  return <primitive object={glints} />;
};

/**
 * All other jets of a fight among many but the nearest, which `OutsideJet` draws.
 * They are simple models, so that a phone has the strength for seven.
 */
export const FarJets: FC<{ theatre: Theatre }> = ({ theatre }) => (
  <>
    {OTHERS.map((who) => (
      <OneFarJet key={who} theatre={theatre} who={who} />
    ))}
    <FarFlames theatre={theatre} />
    <LooseParts theatre={theatre} whose={FAR} level={NEAR_LEVEL} />
  </>
);

/** Those whose pieces are simple too: the first of the others has fine ones. */
const FAR = OTHERS.slice(1);
