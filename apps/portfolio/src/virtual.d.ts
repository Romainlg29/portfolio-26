declare module "virtual:assets" {
  type Lighting = typeof import("../vite/hangarFiles").readLighting;
  type Stations = typeof import("../vite/hangarFiles").readStations;

  /** What is in `public/`, by path. */
  export const files: ReadonlyMap<
    string,
    { url: string; bytes: number; sentBytes: number }
  >;
  /** What `tools/hangar` wrote beside its models, null until it has. */
  export const stations: ReturnType<Stations>;
  export const lighting: ReturnType<Lighting>;
}

declare module "virtual:articles" {
  import type { Article } from "@/content/types";

  export const articles: readonly Article[];
}

interface Window {
  /** The analytics, undefined when blocked. */
  rybbit?: {
    event: (
      name: string,
      properties?: Readonly<Record<string, string | number>>,
    ) => void;
  };
}
