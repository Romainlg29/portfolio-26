import { Mesh, MeshStandardMaterial, Texture } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { letGoOnceSent, texturesOf } from "@/loading/letGo";

class Picture {
  width = 64;
  height = 32;
  close = vi.fn(() => {
    this.width = 0;
    this.height = 0;
  });
}

const paint = (): { picture: Picture; texture: Texture } => {
  const picture = new Picture();

  return { picture, texture: new Texture(picture as unknown as ImageBitmap) };
};

/** As three does once it has sent one. */
const send = (texture: Texture): void => texture.onUpdate?.(texture);

describe("a picture", () => {
  beforeEach(() => void vi.stubGlobal("ImageBitmap", Picture));
  afterEach(() => void vi.unstubAllGlobals());

  it("goes once the card has it, and leaves its size", () => {
    const { picture, texture } = paint();

    letGoOnceSent([texture]);
    expect(picture.close).not.toHaveBeenCalled();
    send(texture);
    expect(picture.close).toHaveBeenCalledOnce();
    expect(texture.image).toEqual({ width: 64, height: 32 });
  });

  it("stays until all that share it are sent", () => {
    const { picture, texture } = paint();
    const other = texture.clone();

    letGoOnceSent([texture, other]);
    send(texture);
    expect(picture.close).not.toHaveBeenCalled();
    send(other);
    expect(picture.close).toHaveBeenCalledOnce();
  });

  it("stays when it was given in place of the first: others may read it", () => {
    const { texture } = paint();
    const { picture: legends } = paint();

    letGoOnceSent([texture]);
    texture.image = legends as unknown as ImageBitmap;
    send(texture);
    expect(legends.close).not.toHaveBeenCalled();
  });

  it("is found on all of a model", () => {
    const { texture: map } = paint();
    const { texture: glow } = paint();
    const model = new Mesh(undefined, new MeshStandardMaterial({ map }));

    model.add(
      new Mesh(undefined, [
        new MeshStandardMaterial({ map, emissiveMap: glow }),
      ]),
    );
    expect(texturesOf(model)).toEqual(new Set([map, glow]));
  });
});
