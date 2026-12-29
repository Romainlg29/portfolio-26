import path from "node:path";
import { fileURLToPath } from "node:url";

/** tools/jet */
export const TOOLS = fileURLToPath(new URL("..", import.meta.url));

/** What Blender writes */
export const RAW = "/tmp/jet/raw";

/** What the page loads */
export const MODELS = path.join(TOOLS, "../../apps/portfolio/public/models");

/** What the page loads beside the models */
export const TEXTURES = path.join(TOOLS, "../../apps/portfolio/public/textures/jet");
