import { globSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { filesIn } from "../vite/filesIn";

vi.mock("node:fs", () => ({ globSync: vi.fn() }));

it("lists files as they are asked for, also on Windows", () => {
  vi.mocked(globSync).mockReturnValue([
    "textures\\jet\\skin.avif",
    "models\\jet.glb",
  ]);

  expect(filesIn("public", ["**/*"])).toEqual([
    "models/jet.glb",
    "textures/jet/skin.avif",
  ]);
});
