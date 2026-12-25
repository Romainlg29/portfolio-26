import type { EngineReadings } from "@/jet/TwinSpool";
import { createEngineMix, isHeard, mixEngine } from "../engineMix";
import {
  hallShare,
  type Listener,
  metersTo,
  roarBrightness,
  rumbleShare,
} from "../hearing";
import { INTAKES, NOZZLES } from "../places";
import { createRoar } from "./createRoar";
import { createWhine } from "./createWhine";
import { Glide } from "./Glide";
import type { Library } from "./library";
import { createGain } from "./nodes";
import type { Output } from "./Output";
import { createPanner } from "./placing";

/** As near as this, an engine is as loud as it was made. */
const NEAR_METERS = 5;
/** Of an engine's noise, what goes to the hall. */
const WHINE_TO_HALL = 0.12;
const ROAR_TO_HALL = 0.21;
/** Of the whine, what comes out behind through the turbine. */
const WHINE_BEHIND = 0.3;
const RELEASE_SECONDS = 0.5;

/** Two engines are never quite at the same speed: this makes them beat. */
const TRIM = { left: 1, right: 1.0013 } as const;
/** Where in the noises each starts, for the two not to be one. */
const OFFSET_SECONDS = { left: 0, right: 2.3 } as const;

const INTAKE_CONE = {
  facing: [0, 0, -1],
  innerDegrees: 100,
  outerDegrees: 250,
  outerLevel: 0.22,
} as const;
const NOZZLE_CONE = {
  facing: [0, 0, 1],
  innerDegrees: 100,
  outerDegrees: 260,
  outerLevel: 0.34,
} as const;

/** All there is of an engine while it turns. */
const createVoice = (
  context: BaseAudioContext,
  library: Library,
  output: Output,
  side: "left" | "right",
) => {
  const whine = createWhine(context, library, OFFSET_SECONDS[side]);
  const roar = createRoar(context, library, OFFSET_SECONDS[side]);
  const intake = createPanner(context, INTAKES[side], NEAR_METERS, INTAKE_CONE);
  const nozzle = createPanner(context, NOZZLES[side], NEAR_METERS, NOZZLE_CONE);
  const whineToHall = createGain(context, 0);
  const roarToHall = createGain(context, 0);

  whine.out.connect(intake).connect(output.outside);
  whine.out.connect(createGain(context, WHINE_BEHIND)).connect(nozzle);
  roar.out.connect(nozzle).connect(output.outside);
  roar.rumble.connect(output.outside);
  whine.out.connect(whineToHall).connect(output.hall);
  roar.out.connect(roarToHall).connect(output.hall);

  return {
    whine,
    roar,
    ends: [intake, nozzle, roar.rumble, whineToHall, roarToHall],
    sources: [...whine.sources, ...roar.sources],
    whineToHall: new Glide(whineToHall.gain),
    roarToHall: new Glide(roarToHall.gain),
  };
};

type Voice = ReturnType<typeof createVoice>;

/** One engine, from its intake to its nozzle, for as long as it turns. */
export class EngineVoice {
  protected readonly _create: () => Voice;
  protected readonly _side: "left" | "right";
  protected readonly _mix = createEngineMix();
  protected _voice: Voice | null = null;

  constructor(
    context: BaseAudioContext,
    library: Library,
    output: Output,
    side: "left" | "right",
  ) {
    this._side = side;
    this._create = () => createVoice(context, library, output, side);
  }

  /** Follows what the engine does. At rest there is nothing of it left. */
  update(readings: EngineReadings, listener: Listener, now: number): void {
    if (!isHeard(readings)) {
      this.release(now);

      return;
    }

    this._voice ??= this._create();
    mixEngine(readings, this._mix);
    this._follow(this._voice, listener, now);
  }

  /** @hot */
  protected _follow(voice: Voice, listener: Listener, now: number): void {
    const { _mix: mix, _side: side } = this;
    const nozzle = NOZZLES[side];
    const meters = metersTo(listener, nozzle);

    voice.whine.follow(mix, TRIM[side], now);
    voice.roar.follow(
      mix,
      roarBrightness(listener, nozzle),
      rumbleShare(meters),
      now,
    );
    voice.whineToHall.to(
      WHINE_TO_HALL * hallShare(metersTo(listener, INTAKES[side])),
      now,
    );
    voice.roarToHall.to(ROAR_TO_HALL * hallShare(meters), now);
  }

  /** Fades it out, and takes it apart. */
  release(now: number): void {
    if (!this._voice) return;

    const { whine, roar, ends, sources } = this._voice;

    this._voice = null;
    for (const { gain } of [whine.out, roar.out, roar.rumble]) {
      gain.setTargetAtTime(0, now, RELEASE_SECONDS / 6);
    }
    sources[0]!.onended = () => {
      for (const end of ends) end.disconnect();
    };
    for (const source of sources) source.stop(now + RELEASE_SECONDS);
  }
}
