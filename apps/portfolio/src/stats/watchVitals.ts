import { type Metric, onCLS, onFCP, onINP, onLCP, onTTFB } from "web-vitals";
import { record } from "./record";

const tell = ({ name, value, rating }: Metric): void =>
  record("web-vital", {
    metric: name,
    // The layout shift is a score below one, the others are milliseconds
    value: name === "CLS" ? Math.round(value * 1000) / 1000 : Math.round(value),
    rating,
  });

/**
 * Google's measures of how the page felt, as events: Rybbit has its own only
 * in its cloud. The browser keeps what came before, so this can start late.
 */
export const watchVitals = (): void => {
  for (const listen of [onTTFB, onFCP, onLCP, onCLS, onINP]) listen(tell);
};
