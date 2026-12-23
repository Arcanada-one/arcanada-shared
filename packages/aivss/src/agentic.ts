/** AIVSS 1.0 agentic metrics, Effect Class, AIVSS U and Lookup Table AIVSS. */
import { cvssBand } from "./cvss4.js";
import { refuse } from "./errors.js";
import { TABLE_11, TABLE_12 } from "./tables.js";
import type { EffectClass } from "./tables.js";

export const METRIC_ORDER = ["LC", "CP", "AP", "RH", "ES"] as const;
export type AgenticMetric = (typeof METRIC_ORDER)[number];

/** Known values, least severe first (Section 6.9 for the four class metrics). */
const KNOWN = {
  LC: ["N", "M", "I", "D"],
  CP: ["N", "S", "C"],
  AP: ["N", "C", "L"],
  RH: ["N", "P", "D"],
  ES: ["N", "M", "W"],
} as const;

export const METRIC_VALUES = {
  LC: [...KNOWN.LC, "X"],
  CP: [...KNOWN.CP, "X"],
  AP: [...KNOWN.AP, "X"],
  RH: [...KNOWN.RH, "X"],
  ES: [...KNOWN.ES, "X"],
} as const;

export type AgenticProfile = {
  readonly [M in AgenticMetric]: (typeof METRIC_VALUES)[M][number];
};

export const AIVSS_VECTOR_PATTERN =
  /^AIVSS:1\.0\/LC:(D|I|M|N|X)\/CP:(C|S|N|X)\/AP:(L|C|N|X)\/RH:(D|P|N|X)\/ES:(W|M|N|X)$/;

export function parseAivssVector(
  vector: string,
  path = "aivss_vector",
): AgenticProfile {
  const match = AIVSS_VECTOR_PATTERN.exec(vector);
  if (match === null)
    return refuse(
      path,
      "AIVSS_VECTOR",
      "must be AIVSS:1.0 with LC, CP, AP, RH and ES, each once and in order",
    );
  const [, LC, CP, AP, RH, ES] = match;
  return { LC, CP, AP, RH, ES } as AgenticProfile;
}

/** Ordered rule ladder; the first matching rule wins (Section 6.6). */
export function effectClass({ LC, CP, AP, RH }: AgenticProfile): EffectClass {
  const language = LC === "D" || LC === "I";
  if (AP === "L" || (language && (CP === "C" || RH === "D"))) return "A2";
  if (language || CP === "S" || CP === "C" || AP === "C" || RH === "D")
    return "A1";
  if ([LC, CP, AP, RH].includes("X")) return "AX";
  return "A0";
}

/** Replace every X with the least or the most severe value (Section 6.9). */
function completed(
  profile: AgenticProfile,
  end: "least" | "most",
): AgenticProfile {
  return Object.fromEntries(
    METRIC_ORDER.map((name) => {
      const value = profile[name];
      return [
        name,
        value === "X" ? KNOWN[name].at(end === "least" ? 0 : -1) : value,
      ];
    }),
  ) as unknown as AgenticProfile;
}

/** Every profile that agrees with the known metrics and has no X. */
export function completions(profile: AgenticProfile): AgenticProfile[] {
  return METRIC_ORDER.reduce<Partial<AgenticProfile>[]>(
    (partial, name) =>
      partial.flatMap((entry) =>
        (profile[name] === "X" ? KNOWN[name] : [profile[name]]).map(
          (value) => ({ ...entry, [name]: value }),
        ),
      ),
    [{}],
  ) as AgenticProfile[];
}

function upliftOf(profile: AgenticProfile): number {
  const cls = effectClass(profile);
  const row =
    cls === "A2"
      ? profile.RH === "D"
        ? TABLE_11.A2_RH_D
        : TABLE_11.A2_NOT_RH_D
      : cls === "A1"
        ? TABLE_11.A1
        : TABLE_11.A0;
  return row[profile.ES as "N" | "M" | "W"];
}

export interface AgenticResult {
  readonly effectClass: EffectClass;
  readonly effectClassMin: EffectClass;
  readonly effectClassMax: EffectClass;
  /** Informative AIVSS U. `u` is null when the evidence only gives a range. */
  readonly u: number | null;
  readonly uMin: number;
  readonly uMax: number;
  readonly xMetrics: readonly AgenticMetric[];
}

export function evaluateProfile(profile: AgenticProfile): AgenticResult {
  const uplifts = completions(profile).map(upliftOf);
  const uMin = Math.min(...uplifts);
  const uMax = Math.max(...uplifts);
  return {
    effectClass: effectClass(profile),
    effectClassMin: effectClass(completed(profile, "least")),
    effectClassMax: effectClass(completed(profile, "most")),
    u: uMin === uMax ? uMin : null,
    uMin,
    uMax,
    xMetrics: METRIC_ORDER.filter((name) => profile[name] === "X"),
  };
}

export interface AivssLookup {
  readonly aivssTenths: number;
  readonly cellTenths: number | null;
  readonly rule: "cvss_score_unchanged" | "cell" | "cvss_score_floor";
}

/** Lookup Table AIVSS: the higher of the Table 12 cell and cvss_score. */
export function lookupAivss(cvssTenths: number, cls: EffectClass): AivssLookup {
  const band = cvssBand(cvssTenths);
  if (cls === "A0" || cls === "AX")
    return {
      aivssTenths: cvssTenths,
      cellTenths: null,
      rule: "cvss_score_unchanged",
    };
  const cell = TABLE_12[band][cls];
  return {
    aivssTenths: Math.max(cell, cvssTenths),
    cellTenths: cell,
    rule: cell >= cvssTenths ? "cell" : "cvss_score_floor",
  };
}

/** Last tenth below and first tenth above each band edge. */
const BAND_EDGES = [
  [0, 1],
  [39, 40],
  [69, 70],
  [89, 90],
] as const;

/**
 * AIVSS on the other side of a band edge, or null when cvss_score is not within
 * 0.2 of one (Section 6.8). Same reading of the window as calculator 1.5.0.
 */
export function boundaryAdjacentTenths(
  cvssTenths: number,
  cls: EffectClass,
): number | null {
  for (const [below, above] of BAND_EDGES) {
    if (cvssTenths >= below - 1 && cvssTenths <= above + 1)
      return lookupAivss(cvssTenths <= below ? above : below, cls).aivssTenths;
  }
  return null;
}
