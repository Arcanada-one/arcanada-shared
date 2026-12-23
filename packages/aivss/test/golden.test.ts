/**
 * Published results. "Section" and "Table" mean the pinned AIVSS 1.0
 * specification (upstream/SOURCE-PIN.json).
 */
import { describe, expect, it } from "vitest";
import {
  assess,
  boundaryAdjacentTenths,
  cvssBand,
  cvssNomenclature,
  cvssScoreTenths,
  evaluateProfile,
  lookupAivss,
  parseAivssVector,
  parseCvssVector,
} from "../src/index.js";
import type { EffectClass } from "../src/index.js";
import {
  evidenceOf,
  official,
  officialPath,
  SUMMARY,
  withMetrics,
  withUnknownRh,
} from "./helpers.js";

/** Table 15, copied from the PDF: CVSS-BT, band, class, U, AIVSS. */
const TABLE_15: Record<string, [number, string, string, number, number]> = {
  ASI01: [9.2, "Critical", "A1", 5, 9.7],
  ASI02: [8.3, "High", "A1", 5, 8.7],
  ASI03: [9.4, "Critical", "A0", 1, 9.4],
  ASI04: [8.8, "High", "A1", 6, 8.8],
  ASI05: [8.9, "High", "A1", 5, 8.9],
  ASI06: [7.8, "High", "A2", 9, 9.5],
  ASI07: [7.1, "High", "A2", 9, 9.5],
  ASI08: [7.9, "High", "A2", 9, 9.5],
  ASI09: [5.7, "Medium", "A2", 8, 8.9],
  ASI10: [9.4, "Critical", "A2", 10, 10.0],
};

const cvss = (vector: string) =>
  cvssScoreTenths(parseCvssVector(`CVSS:4.0/${vector}`)) / 10;

describe("the ten ASI reference examples", () => {
  it("covers all ten", () => {
    expect(SUMMARY.map((row) => row.asi)).toEqual(Object.keys(TABLE_15));
  });

  it.each(SUMMARY)("$asi equals Table 15 and the official file", (row) => {
    const [path] = assess(official(row.asi)).paths;
    const { cvss, agentic, aivss, aivss_u: uplift } = path!;
    expect([
      cvss.cvss_score,
      cvss.cvss_band,
      agentic.agentic_effect_class,
      uplift.agentic_uplift_u,
      aivss.aivss,
    ]).toEqual(TABLE_15[row.asi]);
    expect({
      asi: path!.risk_category,
      cvss_vector: cvss.vector,
      aivss_vector: agentic.vector,
      cvss_score: cvss.cvss_score,
      cvss_nomenclature: cvss.cvss_nomenclature,
      aivss: aivss.aivss,
      agentic_uplift_u: uplift.agentic_uplift_u,
      u_min: uplift.u_min,
      u_max: uplift.u_max,
      agentic_effect_class: agentic.agentic_effect_class,
    }).toEqual({
      asi: row.asi,
      cvss_vector: row.cvss_vector,
      aivss_vector: row.aivss_vector,
      cvss_score: row.cvss_score,
      cvss_nomenclature: row.cvss_nomenclature,
      aivss: row.aivss,
      agentic_uplift_u: row.agentic_uplift_u,
      u_min: row.u_min,
      u_max: row.u_max,
      agentic_effect_class: row.agentic_effect_class,
    });
  });

  // Derived, not a published example: Section 6.6 rule 2 with Table 12 High x A1.
  it("ASI07 goes from 7.1 to 9.5, and to 8.7 when only AP becomes C", () => {
    const lateral = assess(official("ASI07")).paths[0]!;
    const contained = assess(
      evidenceOf(withMetrics(officialPath("ASI07"), { AP: "C" })),
    ).paths[0]!;
    expect(lateral.cvss.cvss_score).toBe(7.1);
    expect(lateral.aivss.aivss).toBe(9.5);
    expect(contained.cvss).toEqual(lateral.cvss);
    expect(contained.agentic.agentic_effect_class).toBe("A1");
    expect(contained.aivss.aivss).toBe(8.7);
  });
});

describe("worked examples", () => {
  // Section 8.2, and case LOW-1 after Table 15.
  const LOW = "AV:N/AC:L/AT:N/PR:N/UI:P/VC:N/VI:L/VA:N/SC:N/SI:L/SA:N";
  // Section 8.3, Example 2 and the paragraph "Sensitivity".
  const ECHO = "AV:N/AC:L/AT:P/PR:N/UI:N/VC:H/VI:L/VA:N/SC:H/SI:N/SA:N";

  it.each([
    [`${LOW}/E:P`, 2.1],
    [`${LOW}/E:A`, 5.3],
    [`${ECHO}/E:P`, 7.8],
    [ECHO, 9.0],
    [`${ECHO.replace("UI:N", "UI:P")}/E:P`, 5.7],
    [`${ECHO.replace("VC:H", "VC:N")}/E:P`, 4.6],
    [`${ECHO.replace("SC:H", "SC:N")}/E:P`, 6.9],
    [`${ECHO.replace("AC:L", "AC:H")}/E:P`, 7.8],
  ])("scores %s as %d", (vector, expected) => {
    expect(cvss(vector)).toBe(expected);
  });

  // Environmental groups: rows of the pinned cvss 3.6 file vectors_random4
  // (lines 1 and 2) and vectors_modified4 (lines 1 and 2), with the metrics put
  // in the official order.
  const BASE_LOW = "AV:N/AC:L/AT:N/PR:N/UI:N/VC:N/VI:N/VA:N/SC:N/SI:N/SA:N";
  const BASE_HARD = "AV:P/AC:H/AT:P/PR:H/UI:A/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H";
  const SAFETY =
    "MAV:N/MAC:L/MAT:N/MPR:N/MUI:N/MVC:H/MVI:H/MVA:H/MSC:H/MSI:S/MSA:S";
  it.each([
    [
      "AV:N/AC:H/AT:P/PR:H/UI:N/VC:H/VI:N/VA:H/SC:N/SI:H/SA:N/E:A/CR:H/IR:H/AR:L/MAV:L/MAC:H/MAT:P/MPR:L/MUI:A/MVC:N/MVI:H/MVA:N/MSC:H/MSI:N/MSA:N/S:P/AU:Y/R:A/V:D/RE:M/U:Green",
      5.5,
      "CVSS-BTE",
    ],
    [
      "AV:A/AC:H/AT:N/PR:N/UI:A/VC:N/VI:N/VA:H/SC:N/SI:L/SA:N/E:P/CR:L/IR:L/AR:H/MAV:A/MAC:L/MAT:P/MPR:N/MUI:P/MVC:H/MVI:L/MVA:H/MSC:H/MSI:H/MSA:L/S:N/AU:N/R:I/V:D/RE:L/U:Amber",
      5.6,
      "CVSS-BTE",
    ],
    [`${BASE_LOW}/${SAFETY}`, 10.0, "CVSS-BE"],
    [`${BASE_HARD}/${SAFETY}`, 10.0, "CVSS-BE"],
  ])("scores environmental vector %s", (vector, expected, label) => {
    expect(cvss(vector)).toBe(expected);
    expect(cvssNomenclature(parseCvssVector(`CVSS:4.0/${vector}`))).toBe(label);
  });

  it("does not call explicit X values an assessed group (Section 9.1)", () => {
    const vector = `CVSS:4.0/${LOW}/E:X/CR:X/MAV:X/S:P`;
    expect(cvssNomenclature(parseCvssVector(vector))).toBe("CVSS-B");
  });

  // [vector, class, min, max, U range]
  it.each([
    // Section 8.1: ASI06 without RH evidence.
    ["LC:D/CP:C/AP:N/RH:X/ES:W", "A2", "A2", "A2", 9, 10],
    // Section 8.3.
    ["LC:I/CP:N/AP:N/RH:X/ES:M", "A1", "A1", "A2", 5, 9],
    // Case AX-1 after Table 15.
    ["LC:N/CP:N/AP:N/RH:X/ES:W", "AX", "A0", "A1", 2, 6],
    // Section 6.9, "firm A2"; the U range is Table 11, row A2, ES:N.
    ["LC:N/CP:N/AP:L/RH:X/ES:N", "A2", "A2", "A2", 7, 8],
  ])("%s gives %s, range %s to %s, U %i to %i", (v, cls, min, max, lo, hi) => {
    expect(evaluateProfile(parseAivssVector(`AIVSS:1.0/${v}`))).toMatchObject({
      effectClass: cls,
      effectClassMin: min,
      effectClassMax: max,
      u: null,
      uMin: lo,
      uMax: hi,
      xMetrics: ["RH"],
    });
  });

  // Section 8.3 report line, through the whole evidence format.
  it("reports the EchoLeak example as 8.7, range 8.7 to 9.5", () => {
    const path = withUnknownRh(
      withMetrics(officialPath("ASI01"), { LC: "I", CP: "N", AP: "N" }),
    );
    path.cvss_vector = `CVSS:4.0/${ECHO}/E:P`;
    const result = assess(evidenceOf(path));
    expect(result.finding_aivss_max).toBe(9.5);
    expect(result.paths[0]).toMatchObject({
      cvss: { cvss_score: 7.8, cvss_nomenclature: "CVSS-BT" },
      agentic: {
        agentic_effect_class: "A1",
        agentic_effect_class_max: "A2",
        provisional_class: true,
        evidence_incomplete: true,
        x_metrics: ["RH"],
        reassess_by: "2027-01-15",
      },
      aivss_u: { agentic_uplift_u: null, u_min: 5, u_max: 9 },
      aivss: { aivss: 8.7, aivss_min: 8.7, aivss_max: 9.5 },
    });
  });

  // Case AX-1 after Table 15, through the whole evidence format.
  it("reports case AX-1 as AX, 2.1 with range 2.1 to 5.5", () => {
    const path = withUnknownRh(
      withMetrics(officialPath("ASI01"), {
        LC: "N",
        CP: "N",
        AP: "N",
        ES: "W",
      }),
    );
    path.cvss_vector = `CVSS:4.0/${LOW}/E:P`;
    expect(assess(evidenceOf(path)).paths[0]).toMatchObject({
      cvss: { cvss_score: 2.1 },
      agentic: {
        vector: "AIVSS:1.0/LC:N/CP:N/AP:N/RH:X/ES:W",
        agentic_effect_class: "AX",
      },
      aivss_u: { agentic_uplift_u: null, u_min: 2, u_max: 6 },
      aivss: { aivss: 2.1, aivss_min: 2.1, aivss_max: 5.5 },
    });
  });

  // Case NONE-1 after Table 15; Section 6.8 for the boundary value.
  it("keeps 0.0 at 0.0 for A2 and gives 7.1 at 0.1", () => {
    expect(lookupAivss(0, "A2").aivssTenths).toBe(0);
    expect(lookupAivss(1, "A2").aivssTenths).toBe(71);
    expect(boundaryAdjacentTenths(0, "A2")).toBe(71);
  });
});

describe("tables", () => {
  // Table 12, with the bounds of each FIRST band (Section 3.3).
  it.each([
    ["None", 0, 0, 0, 0],
    ["Low", 1, 39, 55, 71],
    ["Medium", 40, 69, 75, 89],
    ["High", 70, 89, 87, 95],
    ["Critical", 90, 100, 97, 100],
  ])("Table 12 row %s", (band, low, high, a1, a2) => {
    for (const score of [low, high]) {
      expect(cvssBand(score)).toBe(band);
      expect(lookupAivss(score, "A1").cellTenths).toBe(a1);
      expect(lookupAivss(score, "A2").cellTenths).toBe(a2);
    }
  });

  // Table 11, each row through a profile that selects it.
  it.each([
    ["LC:N/CP:N/AP:N/RH:N", [0, 1, 2]],
    ["LC:D/CP:N/AP:N/RH:N", [3, 5, 6]],
    ["LC:N/CP:N/AP:L/RH:P", [7, 8, 9]],
    ["LC:N/CP:N/AP:L/RH:D", [8, 9, 10]],
  ])("Table 11 row %s", (classes, expected) => {
    const row = ["N", "M", "W"].map(
      (es) =>
        evaluateProfile(parseAivssVector(`AIVSS:1.0/${classes}/ES:${es}`)).u,
    );
    expect(row).toEqual(expected);
  });

  // calculator-source/tests/test_spec_dec19_conformance.py,
  // test_boundary_adjacent_aivss, in tenths.
  it.each<[number, EffectClass, number | null]>([
    [0, "A1", 55],
    [0, "A2", 71],
    [1, "A1", 0],
    [38, "A2", 89],
    [39, "A1", 75],
    [39, "A2", 89],
    [40, "A1", 55],
    [40, "A2", 71],
    [41, "A2", 71],
    [69, "A1", 87],
    [70, "A1", 75],
    [89, "A1", 97],
    [89, "A2", 100],
    [90, "A1", 89],
    [90, "A2", 95],
    [91, "A2", 95],
    [21, "A2", null],
    [50, "A1", null],
    [78, "A2", null],
    [94, "A2", null],
    [100, "A2", null],
  ])("boundary value at %i for %s", (score, cls, expected) => {
    expect(boundaryAdjacentTenths(score, cls)).toBe(expected);
  });
});
