import type { PerspectiveCamera } from "three";
import { useJetSide } from "@/camera/jetSide";
import { viewOf } from "@/camera/stations";
import type { RootStore } from "@react-three/fiber";
import type { PlanarReflection } from "@/hangar/PlanarReflection";
import { warmUp } from "@/loading/warmUp";
import { currentRoute, type Route } from "@/router";
import { compilePasses } from "@/scene/rehearse";
import { eyelids, openEyes } from "./eyelids";
import { Hands } from "./Hands";
import { pictureEye } from "./PictureEye";
import { blurEdges } from "./edgeBlur";
import { createEyes, keepEyesApart } from "./session";
import type { Stance } from "./stances";
import { useHeadset } from "./useHeadset";
import { Wearer } from "./Wearer";
import type { Stage, WornPlace } from "./WornSession";

/** What a session changes of the page's camera, and three does not give back. */
type Lens = { fov: number; aspect: number };

/** The hangar, round whoever wears a headset. */
export class HangarVisit implements WornPlace {
  readonly name = "hangar-vr";
  readonly features = ["layers", "hand-tracking"];
  readonly onChange = useHeadset.setState;
  readonly saveBy = blurEdges;
  protected readonly _store: RootStore;
  protected readonly _reflection: PlanarReflection;
  protected _wearer: Wearer | null = null;
  protected _hands: Hands | null = null;
  protected _lens: Lens | null = null;
  /** Where the ways out were last hung */
  protected _stance: Stance | null = null;
  protected _route: Route | null = null;

  constructor(store: RootStore, reflection: PlanarReflection) {
    this._store = store;
    this._reflection = reflection;
  }

  /** After all that the page itself gets ready, for that to be in it. */
  rehearse(stage: Stage): Promise<void> {
    return warmUp(() => this._compile(stage));
  }

  protected async _compile({ scene, renderer, camera }: Stage): Promise<void> {
    keepEyesApart(renderer, camera);
    await compilePasses(
      renderer,
      [{ scene, camera: createEyes(camera), target: null }],
      { isAll: true },
    );
  }

  async prepare(session: XRSession, stage: Stage): Promise<void> {
    const { scene, renderer, camera } = stage;
    const view = viewOf(currentRoute(), useJetSide.getState().side);

    this._wearer = new Wearer(renderer, view);
    this._lens = { fov: camera.fov, aspect: camera.aspect };
    this._hands = new Hands({
      session,
      store: this._store,
      wearer: this._wearer,
    });
    scene.add(this._hands);
    // What was made before is only found again
    await this._compile(stage);
  }

  /** Opens the wearer's eyes in the hangar. */
  begin(): void {
    pictureEye.wear();
    this._reflection.touch();
    eyelids.cutTo(0);
    useHeadset.setState({ wearer: this._wearer });
    openEyes();
  }

  /** @hot */
  track(frame: XRFrame, time: number, { camera }: Stage): void {
    this._wearer!.track(frame);
    this._arrive();
    this._hands!.track(frame, time);
    this._hands!.faceTo(camera);
  }

  end({ scene, camera, setFrameloop, invalidate }: Stage): void {
    if (this._hands) {
      scene.remove(this._hands);
      this._hands.dispose();
    }
    this._hands = null;
    this._wearer?.dispose();
    this._wearer = null;
    this._stance = null;
    pictureEye.takeOff();
    eyelids.cutTo(1);
    this._giveBackCamera(camera);
    useHeadset.setState({ isOpen: false, wearer: null });
    this._reflection.touch();
    setFrameloop("demand");
    invalidate();
  }

  /** Hangs the ways out anew once the wearer is somewhere else. @hot */
  protected _arrive(): void {
    const { stance } = this._wearer!;
    const route = currentRoute();

    if (stance === this._stance && route === this._route) return;

    this._stance = stance;
    this._route = route;
    this._hands!.arrive();
  }

  protected _giveBackCamera(camera: PerspectiveCamera): void {
    if (!this._lens) return;

    Object.assign(camera, this._lens);
    camera.scale.setScalar(1);
    camera.updateProjectionMatrix();
    this._lens = null;
  }
}
