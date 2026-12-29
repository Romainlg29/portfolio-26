import type { WebGPURenderer } from "three/webgpu";
import { leaveLight } from "@/scene/leaveLight";
import { useArranging } from "../hud/arrange/useArranging";
import { useEmbed } from "../embed/useEmbed";
import type { HelmetBoot, Moment } from "./HelmetBoot";

/** Of the picture, in full light. */
const EXPOSURE = 0.9;

/** Shows the picture through the visor, as dark as that is now. */
export class VisorLight {
  protected readonly _boot: HelmetBoot;
  protected readonly _moment: Moment = { isSeen: false, isLoading: true };

  constructor(boot: HelmetBoot) {
    this._boot = boot;
  }

  /** @hot */
  follow(
    renderer: Pick<WebGPURenderer, "toneMappingExposure">,
    { isLoading }: Pick<Moment, "isLoading">,
    seconds: number,
    eyeSeconds: number,
  ): void {
    const { _boot: boot, _moment: moment } = this;
    const { view, isReady } = useEmbed.getState();

    moment.isSeen = isReady && view === "flight";
    moment.isLoading = isLoading;
    moment.isArranging = useArranging.getState().isOn;
    boot.advance(seconds, eyeSeconds, moment);
    leaveLight(renderer, EXPOSURE * boot.dazzle, boot.light.share);
  }
}
