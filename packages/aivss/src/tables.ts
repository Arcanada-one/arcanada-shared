/**
 * Published tables. Scores are integers in tenths (71 means 7.1), so no
 * calculation in this package depends on binary floating point.
 *
 * AIVSS tables: OWASP AIVSS 1.0 specification, Sections 6.7 and 6.8.
 * CVSS tables: FIRST CVSS v4.0 calculator (BSD-2-Clause, see
 * THIRD_PARTY_NOTICES.md). The tests compare every value with the pinned files.
 */
import lookup from "../upstream/aivss/cvss_v4_lookup.json" with { type: "json" };

export type EffectClass = "A0" | "A1" | "A2" | "AX";
export type CvssBand = "None" | "Low" | "Medium" | "High" | "Critical";

/** Table 11: Effect Class key x ES. AX uses the A0 row. */
export const TABLE_11 = {
  A0: { N: 0, M: 1, W: 2 },
  A1: { N: 3, M: 5, W: 6 },
  A2_NOT_RH_D: { N: 7, M: 8, W: 9 },
  A2_RH_D: { N: 8, M: 9, W: 10 },
} as const;

/** Table 12 cells for A1 and A2, in tenths. A0 and AX keep cvss_score. */
export const TABLE_12: Readonly<
  Record<CvssBand, { readonly A1: number; readonly A2: number }>
> = {
  None: { A1: 0, A2: 0 },
  Low: { A1: 55, A2: 71 },
  Medium: { A1: 75, A2: 89 },
  High: { A1: 87, A2: 95 },
  Critical: { A1: 97, A2: 100 },
};

/** CVSS v4.0 MacroVector scores, in tenths. */
export const MACROVECTOR_TENTHS: ReadonlyMap<string, number> = new Map(
  Object.entries(lookup).map(([key, score]) => [
    key,
    Math.round(Number(score) * 10),
  ]),
);

/** Highest-severity vectors of each equivalence class (max_composed.js). */
export const MAX_COMPOSED = {
  eq1: [
    ["AV:N/PR:N/UI:N"],
    ["AV:A/PR:N/UI:N", "AV:N/PR:L/UI:N", "AV:N/PR:N/UI:P"],
    ["AV:P/PR:N/UI:N", "AV:A/PR:L/UI:P"],
  ],
  eq2: [["AC:L/AT:N"], ["AC:H/AT:N", "AC:L/AT:P"]],
  eq3eq6: [
    [
      ["VC:H/VI:H/VA:H/CR:H/IR:H/AR:H"],
      ["VC:H/VI:H/VA:L/CR:M/IR:M/AR:H", "VC:H/VI:H/VA:H/CR:M/IR:M/AR:M"],
    ],
    [
      ["VC:L/VI:H/VA:H/CR:H/IR:H/AR:H", "VC:H/VI:L/VA:H/CR:H/IR:H/AR:H"],
      [
        "VC:L/VI:H/VA:L/CR:H/IR:M/AR:H",
        "VC:L/VI:H/VA:H/CR:H/IR:M/AR:M",
        "VC:H/VI:L/VA:H/CR:M/IR:H/AR:M",
        "VC:H/VI:L/VA:L/CR:M/IR:H/AR:H",
        "VC:L/VI:L/VA:H/CR:H/IR:H/AR:M",
      ],
    ],
    [[], ["VC:L/VI:L/VA:L/CR:H/IR:H/AR:H"]],
  ],
  eq4: [["SC:H/SI:S/SA:S"], ["SC:H/SI:H/SA:H"], ["SC:L/SI:L/SA:L"]],
} as const;

/** Depth of each equivalence class in severity steps (max_severity.js). */
export const MAX_SEVERITY = {
  eq1: [1, 4, 5],
  eq2: [1, 2],
  eq3eq6: [
    [7, 6],
    [8, 8],
    [null, 10],
  ],
  eq4: [6, 5, 4],
} as const;
