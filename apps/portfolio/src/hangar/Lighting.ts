import { lighting as manifest } from "virtual:assets";
import { CubeTexture, type Texture } from "three";
import {
  Fn,
  If,
  mix,
  pmremTexture,
  positionWorld,
  texture,
  uniform,
  uv,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { loadEnvironment, loadNumbers, loadTexture } from "@/loading";
import { once } from "@/scene/once";
import { Mood } from "./Mood";
import { lampsLeft } from "./tunnelFire";
import { workLightOnFloor } from "./workLamps";

const FOLDER = "/textures/hangar";
const FLOOR_OCCLUSION = `${FOLDER}/floor_ao.avif`;
const TUNNEL_PLATE = `${FOLDER}/tunnel_plate.avif`;
const LIGHTMAP_UV = 1;
const FLOOR = "floor";
/** Of the baked day, what the room takes: the gap is bright, not the walls. */
const DAY_SHARES = new Map([
  ["hangar", 0.14],
  [FLOOR, 0.3],
]);

/** Half of a light as bright as this is left on the doors, and less of less. */
const DAY_CONTRAST = 6;

/** The hangar's two lights: under its strips, and by day, its doors open. */
export type LightState = "lit" | "daylight";

type Upload = (texture: Texture) => Promise<void>;

type BakedLight = {
  environment: Texture;
  /** By the lightmap's name: its texture and how bright its white is */
  maps: ReadonlyMap<string, { texture: Texture; scale: number }>;
};

/** A node that reads a texture, which can be given another. */
type Reader = { value: Texture };

const readManifest = () => {
  if (manifest === null) {
    throw new Error("public/textures/hangar is empty: build tools/hangar");
  }

  return manifest;
};

/**
 * A dark sky, for the day's until it is fetched. Two readers of one texture
 * are built as one, so the night's own would leave the jet in it by day. It is
 * one already blurred, and black for being never drawn.
 */
export const createDarkSky = (): Texture => {
  // Without faces three makes it one layer deep, and no cube can be read from
  // that: WebGPU then refuses the whole picture
  const face = { width: 1, height: 1 };
  const sky = new CubeTexture(Array.from({ length: 6 }, () => face) as never);

  sky.mipmaps = [{ width: 1, height: 1 }] as never;
  sky.isRenderTargetTexture = true;

  return Object.assign(sky, { isPMREMTexture: true });
};

/** Darkens what is dim, and hardly what is bright, if it is asked to. */
const fallOff = (light: Node<"vec3">, isAsked: boolean): Node<"vec3"> =>
  light.mul(
    mix(1, light.div(light.add(DAY_CONTRAST)), uniform(isAsked ? 1 : 0)),
  );

/** Loads all the light of a state. */
const loadLight = async (state: LightState): Promise<BakedLight> => {
  const { environment_gain: gain, states } = readManifest();
  const { environment, environment_max: max, maps } = states[state];
  const [sky, ...lightmaps] = await Promise.all([
    loadEnvironment(`${FOLDER}/${environment}`, { gain, max }),
    ...Object.values(maps).map(({ file }) => loadTexture(`${FOLDER}/${file}`)),
  ]);

  return {
    environment: sky,
    maps: new Map(
      Object.entries(maps).map(([name, { scale }], index) => [
        name,
        { texture: lightmaps[index]!, scale },
      ]),
    ),
  };
};

/**
 * The hangar's light, all of it baked, and how far it has turned from one
 * state to the other. The day's light is fetched when the doors first open.
 */
export class Lighting {
  /** 0 by the strips' light, 1 by day */
  readonly daylight = uniform(0);
  readonly mood = new Mood();

  /** What is painted and welded on the exhaust tunnel's front */
  readonly tunnelPlate: Texture;

  protected readonly _lit: BakedLight;
  protected readonly _darkSky = createDarkSky();
  protected readonly _dayEnvironments: Reader[] = [];
  protected readonly _dayMaps = new Map<Reader, string>();
  /** The first to ask decides how it comes */
  protected _day: Promise<void> | null = null;

  protected readonly _floorOcclusion: Texture;

  constructor(lit: BakedLight, floorOcclusion: Texture, tunnelPlate: Texture) {
    this._lit = lit;
    this._floorOcclusion = floorOcclusion;
    this.tunnelPlate = tunnelPlate;
  }

  static async load(): Promise<Lighting> {
    return new Lighting(
      ...(await Promise.all([
        loadLight("lit"),
        loadNumbers(FLOOR_OCCLUSION),
        loadNumbers(TUNNEL_PLATE),
      ])),
    );
  }

  /** How much of the open the floor sees: nothing right under a tyre. */
  floorOpenness(): Node<"float"> {
    return texture(this._floorOcclusion, uv(LIGHTMAP_UV)).x;
  }

  /**
   * The baked light on a material, by its name; null when it has none.
   * @param isByTheGap Whether the day must fade fast on it, away from the gap
   */
  lightOn(material: string, isByTheGap = false): Node<"vec3"> | null {
    const { materials, states } = readManifest();
    const name = materials[material];
    const lit = name === undefined ? undefined : this._lit.maps.get(name);

    if (name === undefined || lit === undefined) return null;

    const nightLight = texture(lit.texture, uv(LIGHTMAP_UV));
    const dayLight = texture(lit.texture, uv(LIGHTMAP_UV));

    const dayScale =
      (states.daylight.maps[name]?.scale ?? 0) * (DAY_SHARES.get(name) ?? 1);

    const day = dayLight.rgb.mul(uniform(dayScale));

    this._dayMaps.set(dayLight, name);

    const light = this._between(
      nightLight.rgb.mul(this._nightScale(name, lit.scale)),
      fallOff(day, isByTheGap),
    );

    return name === FLOOR
      ? light.add(workLightOnFloor(positionWorld).mul(this.mood.lamps))
      : light;
  }

  /**
   * How much of the hangar's shine reaches a material, or the jet: it was
   * taken over the jet, and less of the lamps is in sight elsewhere.
   */
  shareOfShine(material: string): Node<"float"> {
    const { materials, environment_intensity: shares } = readManifest();
    // A key's cap has no light of its own baked: it is on the desk
    const place = material === "jet" ? "jet" : (materials[material] ?? "desk");

    return uniform(shares[place] ?? 1);
  }

  /**
   * What the hangar sends back from a direction, blurred by a roughness. Both
   * are the material's own when left out, as for a scene's environment.
   * @param nightLeft Of the strips' light, what is kept by day
   */
  shineFrom(
    direction?: Node<"vec3">,
    roughness?: Node<"float">,
    nightLeft = 0,
  ): Node<"vec3"> {
    const { environment } = this._lit;
    const night = pmremTexture(environment, direction, roughness);
    const day = pmremTexture(this._darkSky, direction, roughness);

    this._dayEnvironments.push(day);

    return this._between(night, day, nightLeft);
  }

  /**
   * Fetches the day's light, once.
   * @param upload What to do with each texture before any is drawn with
   */
  loadDaylight(upload?: Upload): Promise<void> {
    this._day ??= loadLight("daylight").then(async ({ environment, maps }) => {
      if (upload) {
        await upload(environment);
        for (const { texture } of maps.values()) await upload(texture);
      }

      for (const reader of this._dayEnvironments) reader.value = environment;
      for (const [reader, name] of this._dayMaps) {
        const map = maps.get(name);

        if (map) reader.value = map.texture;
      }
    });

    return this._day;
  }

  /** The room's own light follows the mood; what stands in it does not. */
  protected _nightScale(name: string, scale: number): Node<"float"> {
    const share = uniform(scale);

    return DAY_SHARES.has(name)
      ? this.mood.room.mul(share).mul(lampsLeft)
      : share;
  }

  /** Reads the day's light only once some of it is in. */
  protected _between(
    night: Node<"vec3">,
    day: Node<"vec3">,
    nightLeft = 0,
  ): Node<"vec3"> {
    // The night is read before the branch: a read inside is lost to the outside
    return Fn(() => {
      const light = night.toVar();

      If(this.daylight.greaterThan(0), () => {
        light.assign(mix(light, day, this.daylight.mul(1 - nightLeft)));
      });

      return light;
    })();
  }
}

/** The hangar's light, loaded once. */
export const loadLighting = once(() => Lighting.load());
