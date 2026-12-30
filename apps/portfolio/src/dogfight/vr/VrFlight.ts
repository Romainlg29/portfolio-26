import type { WebGPURenderer } from "three/webgpu";
import { blurEdges } from "@/headset/edgeBlur";
import type { Saving } from "@/headset/Savings";
import { createEyes, keepEyesApart } from "@/headset/session";
import type { Stage, WornPlace } from "@/headset/WornSession";
import { compilePasses } from "@/scene/rehearse";
import type { Dogfight } from "../combat/Dogfight";
import { isFlying, useDogfight } from "../combat/useDogfight";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { isAtRest } from "../embed/useEmbed";
import { compileHelmet } from "../scene/compileHelmet";
import { VrCockpit } from "./VrCockpit";
import { takeTurns } from "./turns";
import { useVr } from "./useVr";
import {
  COARSER_CLOUDS,
  COARSER_LAND,
  COARSEST_CLOUDS,
  NO_BUILDINGS,
  NO_SMOKE,
  restoreDetail,
} from "./wornDetail";

/** What a fight is drawn without once frames come late, the least missed first. */
const saveBy = (renderer: WebGPURenderer): readonly Saving[] => {
  const [more, most] = blurEdges(renderer);

  restoreDetail();

  return [
    more,
    COARSER_CLOUDS,
    COARSEST_CLOUDS,
    NO_BUILDINGS,
    COARSER_LAND,
    // Late, for a flare or a missile to look as it does on the page
    NO_SMOKE,
    most,
  ];
};

/** While the headset's own menu is open, nobody flies. */
const pauseUnseen = ({ target }: Event): void => {
  const { visibilityState } = target as XRSession;

  if (visibilityState !== "visible" && isFlying()) {
    useDogfight.setState({ isPaused: true });
  }
};

/** How often the page is drawn while the headset's shaders are made. */
const SELDOM_MILLISECONDS = 100;

/**
 * Has the page be drawn only now and then, until somebody flies.
 * @returns How to have it drawn as always again
 */
const drawSeldom = ({ setFrameloop, invalidate }: Stage): (() => void) => {
  if (useDogfight.getState().stage !== "lobby") return () => {};

  const timer = setInterval(() => invalidate(), SELDOM_MILLISECONDS);
  let isSeldom = true;
  const goOn = (): void => {
    if (!isSeldom) return;

    isSeldom = false;
    clearInterval(timer);
    stops.forEach((stop) => stop());
    // Once the headset is on, its own frames draw
    if (!useVr.getState().isOpen) {
      setFrameloop(isAtRest() ? "never" : "always");
    }
  };
  const stops = [
    useDogfight.subscribe(({ stage }) => {
      if (stage !== "lobby") goOn();
    }),
    useVr.subscribe(({ isOpen }) => {
      if (isOpen) goOn();
    }),
  ];

  setFrameloop("demand");

  return goOn;
};

/** A fight, from the seat of whoever wears a headset. */
export class VrFlight implements WornPlace {
  readonly name = "dogfight-vr";
  readonly features = ["layers"];
  readonly onChange = useVr.setState;
  readonly saveBy = saveBy;
  protected readonly _dogfight: Dogfight;
  protected readonly _display: HeadUpDisplay;
  protected _cockpit: VrCockpit | null = null;
  /** Until this place is shown no more: the headset may go on without it */
  protected _shown: AbortController | null = null;

  constructor(dogfight: Dogfight, display: HeadUpDisplay) {
    this._dogfight = dogfight;
    this._display = display;
  }

  /** While nobody flies: shaders are made between two frames, and wait for each. */
  async rehearse(stage: Stage): Promise<void> {
    const goOn = drawSeldom(stage);

    try {
      await this._compile(stage);
    } finally {
      goOn();
    }
  }

  protected async _compile({ scene, renderer, camera }: Stage): Promise<void> {
    const eyes = createEyes(camera);

    keepEyesApart(renderer, camera);
    await compilePasses(renderer, [{ scene, camera: eyes, target: null }], {
      isAll: true,
    });
    await compileHelmet(renderer, scene, { camera: eyes, solid: null });
  }

  async prepare(session: XRSession, stage: Stage): Promise<void> {
    const { scene, renderer, camera } = stage;
    const cockpit = new VrCockpit({
      session,
      renderer,
      camera,
      scene,
      dogfight: this._dogfight,
      display: this._display,
    });

    this._cockpit = cockpit;
    scene.add(cockpit);
    // What was made before is only found again
    await this._compile(stage);
    // It is drawn without the seat, by an eye of its own
    await compilePasses(renderer, [cockpit.picturePass(scene)], {
      isAll: true,
      isLeftOut: (object) => object === cockpit,
    });
  }

  begin(session: XRSession): void {
    this._dogfight.boot.wake();
    this._shown = new AbortController();
    session.addEventListener("visibilitychange", pauseUnseen, {
      signal: this._shown.signal,
    });
    useVr.setState({ isShown: true });
  }

  /** @hot */
  track(frame: XRFrame, time: number, { scene }: Stage): void {
    takeTurns();
    this._cockpit!.track(frame, time);
    this._cockpit!.drawPicture(scene, time);
  }

  end({ scene, setFrameloop }: Stage): void {
    if (this._cockpit) {
      scene.remove(this._cockpit);
      this._cockpit.dispose();
    }
    this._cockpit = null;
    this._shown?.abort();
    this._shown = null;
    if (isFlying()) useDogfight.setState({ isPaused: true });
    useVr.setState({ isOpen: false, isShown: false });
    setFrameloop(isAtRest() ? "never" : "always");
  }
}
