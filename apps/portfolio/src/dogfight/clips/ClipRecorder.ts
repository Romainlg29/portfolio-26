import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  Quality,
  type VideoCodec,
} from "mediabunny";
import { profile } from "@/content/profile";
import { type ClipSound } from "./ClipSound";
import { cropOf, type Size } from "./clipPicture";
import { CHANNELS, renderSound, SAMPLE_RATE } from "./renderSound";

export const FRAMES_A_SECOND = 30;
export const FRAME_SECONDS = 1 / FRAMES_A_SECOND;

/** The first one plays everywhere, and phones send no other. */
const VIDEO_CODECS: VideoCodec[] = ["avc", "vp9", "av1"];
const PICTURE_QUALITY = new Quality("high");
const SOUND_QUALITY = new Quality("high");

/** Of the clip's shorter side. */
const LETTER_SHARE = 0.034;
const LINE_SHARE = 0.05;
const MARGIN_SHARE = 0.045;
const SHADE_SHARE = 0.2;

const addressOf = (site: string): string => `${new URL(site).host}/dogfight`;

/** Writes the frames of a clip into a video, with words under each. */
export class ClipRecorder {
  protected readonly _canvas: OffscreenCanvas;
  protected readonly _context: OffscreenCanvasRenderingContext2D;
  protected readonly _shade: CanvasGradient;
  protected readonly _target = new BufferTarget();
  protected readonly _output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: this._target,
  });
  protected readonly _pictures: CanvasSource;
  protected readonly _sounds: AudioBufferSource | null;
  protected _frames = 0;

  protected constructor(
    { width, height }: Size,
    codec: VideoCodec,
    soundCodec: "aac" | "opus" | null,
  ) {
    this._canvas = new OffscreenCanvas(width, height);
    this._context = this._canvas.getContext("2d", { alpha: false })!;
    this._shade = this._context.createLinearGradient(
      0,
      height - Math.min(width, height) * SHADE_SHARE,
      0,
      height,
    );
    this._shade.addColorStop(0, "rgb(0 0 0 / 0)");
    this._shade.addColorStop(1, "rgb(0 0 0 / 0.6)");
    this._pictures = new CanvasSource(this._canvas, {
      codec,
      quality: PICTURE_QUALITY,
    });
    this._sounds =
      soundCodec &&
      new AudioBufferSource({ codec: soundCodec, quality: SOUND_QUALITY });
    this._output.addVideoTrack(this._pictures, { frameRate: FRAMES_A_SECOND });
    if (this._sounds) this._output.addAudioTrack(this._sounds);
  }

  /** Begins a video. It throws where the browser can write none. */
  static async create(size: Size): Promise<ClipRecorder> {
    const codec = await getFirstEncodableVideoCodec(VIDEO_CODECS, {
      ...size,
      quality: PICTURE_QUALITY,
    });

    if (!codec) throw new Error("No video can be written here");

    // Beside H.264, few players take any other sound than this
    const soundCodec = await getFirstEncodableAudioCodec(
      codec === "avc" ? ["aac"] : ["aac", "opus"],
      {
        numberOfChannels: CHANNELS,
        sampleRate: SAMPLE_RATE,
        quality: SOUND_QUALITY,
      },
    );
    const recorder = new ClipRecorder(
      size,
      codec,
      soundCodec as "aac" | "opus" | null,
    );

    await recorder._output.start();

    return recorder;
  }

  /** How long it is so far. */
  get seconds(): number {
    return this._frames * FRAME_SECONDS;
  }

  /**
   * Takes in a picture, to be called before the browser shows it.
   * @returns Once there is room for the next one
   */
  add(picture: HTMLCanvasElement, title: string): Promise<void> {
    const { seconds } = this;

    this._paint(picture, title);
    this._frames += 1;

    return this._pictures.add(seconds, FRAME_SECONDS);
  }

  /** Ends the video, and adds what is heard in it. */
  async finish(sound: ClipSound): Promise<ArrayBuffer> {
    this._pictures.close();
    if (this._sounds) {
      await this._sounds.add(await renderSound(sound, FRAME_SECONDS));
      this._sounds.close();
    }
    await this._output.finalize();

    return this._target.buffer!;
  }

  async cancel(): Promise<void> {
    await this._output.cancel();
  }

  protected _paint(picture: HTMLCanvasElement, title: string): void {
    const { _context: context } = this;
    const { width, height } = this._canvas;
    const { left, top, ...crop } = cropOf(picture, this._canvas);
    const short = Math.min(width, height);
    const margin = short * MARGIN_SHARE;

    context.drawImage(
      picture,
      left,
      top,
      crop.width,
      crop.height,
      0,
      0,
      width,
      height,
    );
    context.fillStyle = this._shade;
    context.fillRect(0, height - short * SHADE_SHARE, width, height);
    context.font = `${short * LETTER_SHARE}px B612, sans-serif`;
    context.fillStyle = "#f1f3f5";
    // A missile that is followed is at the left
    context.textAlign = "right";
    context.fillText(
      addressOf(profile.siteUrl),
      width - margin,
      height - margin,
      width / 2,
    );
    context.fillText(
      title,
      width - margin,
      height - margin - short * LINE_SHARE,
      width / 2,
    );
  }
}
