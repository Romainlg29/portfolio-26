import type { Painter } from "@/consoles";
import type { PictureName } from "@/deck/board";
import type { Box } from "../../tile";
import * as account from "./account";
import * as fights from "./fights";
import * as jets from "./jet";
import * as manoeuvres from "./manoeuvres";
import * as lights from "./lights";
import * as things from "./locker";
import * as others from "./people";
import * as lessons from "./school";
import * as scans from "./scan";
import * as screens from "./screens";
import * as settings from "./settings";
import * as setup from "./setup";
import * as skies from "./skies";

/** What the pictures are drawn in, their middle at 0, 0. */
const WIDTH = 160;
const HEIGHT = 90;
/** A sign is about as wide as it is high. */
const SIGN_WIDTH = 104;

const SIGNS = {
  scan: scans.scan,
  ...account,
  ...setup,
  ...settings,
  ...lights,
  ...screens,
};

export const PICTURES: Readonly<
  Record<PictureName, (painter: Painter) => void>
> = {
  ...fights,
  camera: scans.camera,
  ...jets,
  ...others,
  ...lessons,
  ...things,
  ...manoeuvres,
  ...SIGNS,
  ...skies,
};

/** Draws one as large as a box has room for it, in its middle. */
export const paintPicture = (
  painter: Painter,
  picture: PictureName,
  { x, y, width, height }: Box,
): void => {
  const { context } = painter;
  const scale = Math.min(
    width / (picture in SIGNS ? SIGN_WIDTH : WIDTH),
    height / HEIGHT,
  );

  context.save();
  context.translate(x + width / 2, y + height / 2);
  context.scale(scale, scale);
  PICTURES[picture](painter);
  context.restore();
};
