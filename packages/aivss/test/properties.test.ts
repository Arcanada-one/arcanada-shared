/**
 * Properties the specification states, over every one of the 1,280 metric
 * combinations and every one of the 101 possible scores. No property is
 * asserted that the specification does not state.
 */
import { describe, expect, it } from "vitest";
import { completions, effectClass, METRIC_VALUES } from "../src/agentic.js";
import { cvssBand, evaluateProfile, lookupAivss } from "../src/index.js";
import type { AgenticProfile, EffectClass } from "../src/index.js";

const SCORES = Array.from({ length: 101 }, (_, tenths) => tenths);
const CLASSES: EffectClass[] = ["A0", "A1", "A2"];
const rank = (cls: EffectClass) => CLASSES.indexOf(cls);

const PROFILES: AgenticProfile[] = METRIC_VALUES.LC.flatMap((LC) =>
  METRIC_VALUES.CP.flatMap((CP) =>
    METRIC_VALUES.AP.flatMap((AP) =>
      METRIC_VALUES.RH.flatMap((RH) =>
        METRIC_VALUES.ES.map((ES) => ({ LC, CP, AP, RH, ES })),
      ),
    ),
  ),
);

/** Collect counterexamples: one assertion, and the failing cases are named. */
function none<T>(cases: Iterable<T>, broken: (item: T) => boolean): void {
  expect([...cases].filter(broken).slice(0, 5)).toEqual([]);
}

describe("Lookup Table AIVSS (Section 6.8)", () => {
  const all = SCORES.flatMap((score) =>
    [...CLASSES, "AX" as const].map((cls) => ({
      score,
      cls,
      aivss: lookupAivss(score, cls).aivssTenths,
    })),
  );

  it("stays within 0.0 and 10.0", () => {
    none(all, ({ aivss }) => aivss < 0 || aivss > 100);
  });

  it("is never lower than cvss_score", () => {
    none(all, ({ aivss, score }) => aivss < score);
  });

  it("keeps cvss_score for A0 and AX", () => {
    none(
      all.filter(({ cls }) => cls === "A0" || cls === "AX"),
      ({ aivss, score }) => aivss !== score,
    );
  });

  it("orders A0, A1, A2 at every score", () => {
    none(SCORES, (score) => {
      const [a0, a1, a2] = CLASSES.map(
        (cls) => lookupAivss(score, cls).aivssTenths,
      );
      return !(a0! <= a1! && a1! <= a2!);
    });
  });

  it("orders the bands None to Critical for a fixed class", () => {
    const bands = new Map(SCORES.map((score) => [cvssBand(score), score]));
    expect([...bands.keys()]).toEqual([
      "None",
      "Low",
      "Medium",
      "High",
      "Critical",
    ]);
    for (const cls of ["A1", "A2"] as const) {
      const cells = [...bands.values()].map(
        (score) => lookupAivss(score, cls).cellTenths!,
      );
      expect(cells).toEqual([...cells].sort((a, b) => a - b));
    }
  });
});

describe("agentic metrics (Sections 6.6, 6.7 and 6.9)", () => {
  it("has 5 x 4 x 4 x 4 x 4 profiles (Tables 6 to 10)", () =>
    expect(PROFILES).toHaveLength(1280));

  it("puts every completion between the minimum and maximum class", () => {
    none(PROFILES, (profile) => {
      const { effectClassMin: min, effectClassMax: max } =
        evaluateProfile(profile);
      const ranks = completions(profile).map((item) => rank(effectClass(item)));
      return (
        Math.min(...ranks) !== rank(min) || Math.max(...ranks) !== rank(max)
      );
    });
  });

  it("never lets missing evidence lower the class", () => {
    none(PROFILES, (profile) => {
      const { effectClass: cls, effectClassMin: min } =
        evaluateProfile(profile);
      return cls === "AX" ? min !== "A0" : cls !== min;
    });
  });

  it("reports a point U only when the range is one value", () => {
    none(PROFILES, (profile) => {
      const { u, uMin, uMax } = evaluateProfile(profile);
      return uMin > uMax || u !== (uMin === uMax ? uMin : null);
    });
  });

  it("reports an exact class and U when no metric is X", () => {
    none(PROFILES, (profile) => {
      const result = evaluateProfile(profile);
      const complete = !Object.values(profile).includes("X");
      return (
        complete !== (result.xMetrics.length === 0) ||
        (complete &&
          (result.u === null ||
            result.effectClassMin !== result.effectClassMax))
      );
    });
  });

  it("lets ES change U only, never the class or its range", () => {
    none(PROFILES, (profile) => {
      const own = evaluateProfile(profile);
      return METRIC_VALUES.ES.some((ES) => {
        const other = evaluateProfile({ ...profile, ES });
        return (
          other.effectClass !== own.effectClass ||
          other.effectClassMin !== own.effectClassMin ||
          other.effectClassMax !== own.effectClassMax
        );
      });
    });
  });
});
