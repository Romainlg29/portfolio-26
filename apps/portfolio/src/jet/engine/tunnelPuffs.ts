import { Group } from "three";
import { cos, sin, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";
import { TUNNEL } from "@/hangar";
import { flameColors } from "@/hangar/flameColors";
import { clearOfTunnel } from "@/stage/clearOfTunnel";
import { Puffs } from "@/stage/Puffs";

/** Where the nozzles end. */
const EXIT_METERS = 7.21;
/** The ring of water round the tunnel's mouth. */
const SPRAY_RADIUS_METERS = 2.3;

/** A third of a whole fire shows the steam as it is; less, less of it. */
const STEAM_LIT_BY = 3;

/** The steam of the spray ring, which the jet draws into the tunnel. */
const createSteam = (): Puffs =>
  new Puffs({
    name: "Steam_Tunnel",
    count: 44,
    lifeSeconds: 0.95,
    color: flameColors.steam,
    cover: 0.15,
    isLit: true,
    clearanceAt: clearOfTunnel,
    placeOf: ({ life, seeds: [around, inward, ahead] }) => {
      const drawn = life.mul(life);
      const radius = drawn
        .mul(inward.mul(0.8).add(0.7))
        .oneMinus()
        .max(0.32)
        .mul(SPRAY_RADIUS_METERS);
      const angle = around.mul(Math.PI * 2);

      return vec3(
        cos(angle).mul(radius),
        sin(angle).mul(radius).add(TUNNEL.heightMeters),
        drawn
          .mul(3.4)
          .sub(life.mul(ahead).mul(1.1))
          .add(TUNNEL.mouthMeters - 0.15),
      ) as Node<"vec3">;
    },
    metersOf: ({ life, seeds: [, , , size] }) =>
      life.mul(1.5).add(0.3).mul(size.add(0.5)) as Node<"float">,
  });

/** What a flame that catches spits out of the nozzles. */
const createSparks = (): Puffs =>
  new Puffs({
    name: "Sparks_Nozzles",
    count: 36,
    lifeSeconds: 0.62,
    color: vec3(14, 6.4, 2),
    cover: 1,
    isLit: true,
    placeOf: ({ life, seeds: [across, up, speed, side] }) => {
      const aside = side.greaterThan(0.5).select(0.75, -0.75);
      const seconds = life.mul(0.62);

      return vec3(
        across.sub(0.5).mul(seconds.mul(5.5).add(0.3)).add(aside),
        up
          .sub(0.35)
          .mul(seconds.mul(6))
          .sub(seconds.mul(seconds).mul(4.9))
          .add(TUNNEL.heightMeters),
        speed.mul(9).add(4).mul(seconds).add(EXIT_METERS),
      ) as Node<"vec3">;
    },
    metersOf: ({ seeds: [, , , size] }) =>
      size.mul(0.025).add(0.02) as Node<"float">,
  });

/** All that flies about the exhaust tunnel while the reheat burns. */
export class TunnelPuffs {
  readonly group = new Group();
  protected readonly _steam = createSteam();
  protected readonly _sparks = createSparks();

  constructor() {
    this.group.name = "Tunnel_Puffs";
    this.group.add(this._steam.sprite, this._sparks.sprite);
  }

  /**
   * @param warmth What the mouth gets of the flames, which light the steam
   * @param burst What the reheat's lighting adds, 0 to 1
   * @hot
   */
  blow(warmth: number, burst: number, seconds: number): void {
    this._steam.blow(
      Math.min(1, warmth * STEAM_LIT_BY) * (0.35 + 0.65 * warmth + burst * 0.7),
      seconds,
    );
    this._sparks.blow(burst, seconds);
  }

  dispose(): void {
    this._steam.dispose();
    this._sparks.dispose();
  }
}
