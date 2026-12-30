import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGFormat,
  type Texture,
} from "three";
import { SCARRED_METERS } from "@/jet/scarredMeters";
import { createRandom } from "@/sound/synthesis/random";

/** Some 3 cm each: a shell's hole is a few of them wide. */
const TEXELS = 512;
const CHANNELS = 2;
const BYTE = 255;
/** How deep a hole is at its edge, from 1 in its middle: `JetMaterial` reads it so. */
const EDGE = 0.5;
/** A hole's edge is torn: how many points it has, and how far they reach. */
const TEETH = 11;
const RAGGED = { least: 0.62, most: 1.3 };
/** It is longer one way than the other, as what made it came in aslant. */
const LONGEST = 1.7;
/** How wide the bare metal round it is, as a share of the hole: here more, there less. */
const BARE = { least: 0.25, most: 1.1 };
/** Soot is blown back over the skin: how much longer it is behind than ahead. */
const BLOWN = 2.6;

const within = (
  { least, most }: Readonly<{ least: number; most: number }>,
  share: number,
): number => least + (most - least) * share;

/** @param turn All the way round, from 0 to 1 */
const roundAt = (values: readonly number[], turn: number): number => {
  const at = turn * values.length;
  const index = Math.floor(at);
  const from = values[index % values.length]!;

  return from + (values[(index + 1) % values.length]! - from) * (at - index);
};

const toByte = (share: number): number =>
  Math.round(Math.min(Math.max(share, 0), 1) * BYTE);

/** A jet's skin from above: its holes with the bare metal round them, and its soot. */
export class ScarMap {
  readonly texture: Texture;

  protected readonly _texels = new Uint8Array(TEXELS * TEXELS * CHANNELS);
  protected _isMarked = false;

  constructor() {
    const texture = new DataTexture(this._texels, TEXELS, TEXELS, RGFormat);

    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    texture.magFilter = LinearFilter;
    // From far off the holes are too small to be seen, and must not flicker
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    this.texture = texture;
  }

  get isMarked(): boolean {
    return this._isMarked;
  }

  /** How deep a hole is and how sooty the skin, at a place in the jet's frame. */
  read(x: number, z: number): { hole: number; soot: number } {
    const column = Math.floor((x / SCARRED_METERS.wide + 0.5) * TEXELS);
    const row = Math.floor((z / SCARRED_METERS.long + 0.5) * TEXELS);
    const at = (row * TEXELS + column) * CHANNELS;

    return {
      hole: this._texels[at]! / BYTE,
      soot: this._texels[at + 1]! / BYTE,
    };
  }

  /** Makes a torn hole. */
  pierce(x: number, z: number, meters: number, seed: number): void {
    const random = createRandom(seed);
    const turn = random() * Math.PI;
    const [cosine, sine] = [Math.cos(turn), Math.sin(turn)];
    const long = 1 + random() * (LONGEST - 1);
    const edge = Array.from({ length: TEETH }, () => within(RAGGED, random()));
    const bare = Array.from({ length: TEETH }, () => within(BARE, random()));
    const reach = meters * LONGEST * RAGGED.most * (1 + BARE.most);

    this._mark([x, z], { ahead: reach, behind: reach }, (across, along) => {
      const there = (across * cosine + along * sine) / long;
      const aside = along * cosine - across * sine;
      const angle = Math.atan2(aside, there) / (Math.PI * 2) + 0.5;
      const away = Math.hypot(there, aside) / (meters * roundAt(edge, angle));

      return [
        away < 1
          ? 1 - (1 - EDGE) * away
          : EDGE * (1 - (away - 1) / roundAt(bare, angle)),
        0,
      ];
    });
  }

  /** @param strength How black it is in its middle, up to 1 */
  scorch(x: number, z: number, meters: number, strength: number): void {
    this._mark(
      [x, z],
      { ahead: meters, behind: meters * BLOWN },
      (across, along) => {
        const back = along > 0 ? along / BLOWN : along;
        const away = Math.hypot(across, back) / meters;

        return [0, away < 1 ? strength * (1 - away ** 2) ** 2 : 0];
      },
    );
  }

  clear(): void {
    if (!this._isMarked) return;

    this._texels.fill(0);
    this._isMarked = false;
    this.texture.needsUpdate = true;
  }

  free(): void {
    this.texture.dispose();
  }

  /**
   * @param reach How far it goes to the front and the sides, and to the back, metres
   * @param look How deep a hole and how much soot there is, by the way from its middle
   */
  protected _mark(
    [x, z]: readonly [number, number],
    { ahead, behind }: Readonly<{ ahead: number; behind: number }>,
    look: (across: number, along: number) => readonly [number, number],
  ): void {
    const { wide, long } = SCARRED_METERS;
    const columnAt = (meters: number) => (meters / wide + 0.5) * TEXELS - 0.5;
    const rowAt = (meters: number) => (meters / long + 0.5) * TEXELS - 0.5;
    const right = Math.min(Math.ceil(columnAt(x + ahead)), TEXELS - 1);
    const last = Math.min(Math.ceil(rowAt(z + behind)), TEXELS - 1);

    for (
      let row = Math.max(Math.floor(rowAt(z - ahead)), 0);
      row <= last;
      row += 1
    ) {
      const along = ((row + 0.5) / TEXELS - 0.5) * long - z;

      for (
        let column = Math.max(Math.floor(columnAt(x - ahead)), 0);
        column <= right;
        column += 1
      ) {
        const across = ((column + 0.5) / TEXELS - 0.5) * wide - x;
        const [hole, soot] = look(across, along);
        const at = (row * TEXELS + column) * CHANNELS;

        this._texels[at] = Math.max(this._texels[at]!, toByte(hole));
        this._texels[at + 1] = toByte(this._texels[at + 1]! / BYTE + soot);
      }
    }
    this._isMarked = true;
    this.texture.needsUpdate = true;
  }
}
