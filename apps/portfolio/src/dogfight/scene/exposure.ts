import { SUN_STRENGTH } from "./AirLight";

/** What a full sun gives, in lux, is `SUN_STRENGTH` here. */
const SUN_LUX = 100_000;

/** What aeronautic's lights are drawn by: the scene's value for 1 cd/m². */
export const EXPOSURE = SUN_STRENGTH / SUN_LUX;
