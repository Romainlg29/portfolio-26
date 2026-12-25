import type { Metric } from "web-vitals";
import { describe, expect, it, vi } from "vitest";
import { watchVitals } from "@/stats/watchVitals";

const record = vi.hoisted(() =>
  vi.fn<(name: string, properties: Record<string, string | number>) => void>(),
);
const listenAs = vi.hoisted(
  () => (name: string, value: number) => (tell: (metric: Metric) => void) =>
    tell({ name, value, rating: "good" } as Metric),
);

vi.mock("@/stats/record", () => ({ record }));
vi.mock("web-vitals", () => ({
  onTTFB: listenAs("TTFB", 81.24),
  onFCP: listenAs("FCP", 310.6),
  onLCP: listenAs("LCP", 912.4),
  onCLS: listenAs("CLS", 0.01234),
  onINP: listenAs("INP", 48),
}));

describe("the measures of the page", () => {
  it("are whole milliseconds, but for the shift, which would round to none", () => {
    watchVitals();

    const told = record.mock.calls.map(([, { metric, value }]) => [
      metric,
      value,
    ]);

    expect(Object.fromEntries(told)).toEqual({
      TTFB: 81,
      FCP: 311,
      LCP: 912,
      CLS: 0.012,
      INP: 48,
    });
  });
});
