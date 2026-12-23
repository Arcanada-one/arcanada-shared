import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  assess,
  assessJson,
  canonicalJson,
  EvidenceRefused,
  evidenceSchema,
} from "../src/index.js";
import {
  evidenceOf,
  official,
  officialPath,
  readJson,
  RH_UNKNOWN,
  SUMMARY,
  withMetrics,
  withUnknownRh,
} from "./helpers.js";
import type { Json } from "./helpers.js";

const bytes = (text: string) => new TextEncoder().encode(text);

/** Codes and places of a refusal. A result instead of a refusal fails. */
function refusal(run: () => unknown): string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof EvidenceRefused)
      return error.issues.map(({ code, path }) => `${code} ${path}`);
    throw error;
  }
  throw new Error("The evidence was accepted");
}

/** Refusal after one change to the official ASI07 example. */
function changed(change: (path: Json, evidence: Json) => void): string[] {
  const evidence = official("ASI07");
  change(evidence.paths[0], evidence);
  return refusal(() => assess(evidence));
}

/** Every object field in the file, as a key path. */
function fields(value: Json, at: string[] = []): string[][] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) => [
    ...(Array.isArray(value) ? [] : [[...at, key]]),
    ...fields(item, [...at, key]),
  ]);
}

const parentOf = (root: Json, path: string[]): Json =>
  path.slice(0, -1).reduce((node, key) => node[key], root);

describe("missing facts", () => {
  /** Only these may be left out of the ASI07 example. */
  const OPTIONAL = [/\.title$/, /\.summary$/, /_configuration\./];

  it("refuses the file when any other field is missing", () => {
    const complete = official("ASI07");
    const accepted = fields(complete).filter((path) => {
      const evidence = structuredClone(complete);
      delete parentOf(evidence, path)[path.at(-1)!];
      try {
        assess(evidence);
        return true;
      } catch (error) {
        if (error instanceof EvidenceRefused) return false;
        throw error;
      }
    });
    const names = accepted.map((path) => path.join("."));
    expect(
      names.filter((name) => !OPTIONAL.some((rule) => rule.test(name))),
    ).toEqual([]);
    expect(names).toContain("paths.0.title");
    expect(fields(complete).length).toBeGreaterThan(60);
  });

  it("refuses every field set to null, except an unknown RH fact", () => {
    const complete = official("ASI07");
    const accepted = fields(complete).filter((path) => {
      const evidence = structuredClone(complete);
      const parent = parentOf(evidence, path);
      if (parent[path.at(-1)!] === null) return false;
      parent[path.at(-1)!] = null;
      try {
        assess(evidence);
        return true;
      } catch {
        return false;
      }
    });
    expect(
      accepted
        .map((path) => path.join("."))
        .filter((name) => !name.includes("_configuration.")),
    ).toEqual([]);
  });

  it("needs a date for the next assessment when a metric is X", () => {
    const path = withUnknownRh(officialPath("ASI07"));
    expect(assess(evidenceOf(path)).paths[0]!.agentic.x_metrics).toEqual([
      "RH",
    ]);
    delete path.reassess_by;
    expect(refusal(() => assess(evidenceOf(path)))).toEqual([
      "REASSESS_BY paths.0.reassess_by",
    ]);
  });
});

describe("malformed files", () => {
  const good = JSON.stringify(official("ASI07"));

  it("accepts the unchanged file", () => {
    expect(assessJson(bytes(good)).finding_aivss_max).toBe(9.5);
  });

  it.each([
    ["empty", ""],
    ["cut short", good.slice(0, -1)],
    ["text after the value", `${good} {}`],
    ["comment", `/* note */${good}`],
    ["repeated key", good.replace("{", '{"assessment_version":2,')],
    ["NaN", good.replace('"assessment_version":1', '"assessment_version":NaN')],
    ["byte order mark", `\ufeff${good}`],
    ["too large", `${good}${" ".repeat(70_000)}`],
  ])("refuses JSON that is %s", (_name, text) => {
    expect(refusal(() => assessJson(bytes(text)))).toEqual(["JSON "]);
  });

  it.each([null, [], "text", 7, {}])("refuses %j as a file", (value) => {
    expect(refusal(() => assess(value))[0]).toMatch(/^SCHEMA/);
  });

  it("refuses unknown fields, other formats and an empty finding", () => {
    expect(changed((path) => (path.aivss_score = 1))).toEqual([
      "SCHEMA paths.0",
    ]);
    expect(changed((path) => (path.aivss_table = "own"))).toEqual([
      "SCHEMA paths.0",
    ]);
    expect(changed((_, file) => (file.format_version = "2.0.0"))).toEqual([
      "SCHEMA format_version",
    ]);
    expect(changed((_, file) => (file.paths = []))).toEqual(["SCHEMA paths"]);
    expect(changed((path) => (path.include_decision = true))).toEqual([
      "SCHEMA paths.0.include_decision",
    ]);
  });
});

describe("values out of range", () => {
  it.each<[string, (path: Json, file: Json) => void]>([
    ["paths.0.evidence.epss", (p) => (p.evidence.epss = 1.01)],
    ["paths.0.evidence.epss", (p) => (p.evidence.epss = -0.01)],
    ["paths.0.evidence.poc", (p) => (p.evidence.poc = "true")],
    ["assessment_version", (_, file) => (file.assessment_version = 0)],
    ["assessment_version", (_, file) => (file.assessment_version = 1.5)],
    ["paths.0.risk_category", (p) => (p.risk_category = "ASI11")],
    ["paths.0.reassess_by", (p) => (p.reassess_by = "2027-02-30")],
    [
      "paths.0.provenance.assessed_at",
      (p) => (p.provenance.assessed_at = "2026-02-30T00:00:00Z"),
    ],
    [
      "paths.0.provenance.assessed_at",
      (p) => (p.provenance.assessed_at = "2026-12-23"),
    ],
    [
      "paths.0.provenance.assessor_kind",
      (p) => (p.provenance.assessor_kind = "other"),
    ],
    [
      "paths.0.metric_evidence.RH.episodes_reviewed",
      (p) => (p.metric_evidence.RH.episodes_reviewed = -1),
    ],
    [
      "paths.0.agentic_applicability.model_directed_goal_pursuit",
      (p) => (p.agentic_applicability.model_directed_goal_pursuit = false),
    ],
    [
      "paths.0.assessed_system.agent_version",
      (p) => (p.assessed_system.agent_version = " "),
    ],
    [
      "paths.0.aivss_vector",
      (p) => (p.aivss_vector = p.aivss_vector.replace("AP:L", "AP:H")),
    ],
    [
      "paths.0.aivss_vector",
      (p) => (p.aivss_vector = p.aivss_vector.replace("/ES:W", "")),
    ],
    ["paths.0.aivss_vector", (p) => (p.aivss_vector += "/U:9")],
  ])("refuses a bad %s", (place, change) => {
    expect(changed(change)).toEqual([`SCHEMA ${place}`]);
  });

  it.each([
    ["illegal value", "AV:A", "AV:Z"],
    ["missing Base metric", "/SA:N", ""],
    ["repeated metric", "/AC:L", "/AC:L/AC:L"],
    ["wrong order", "AV:A/AC:L", "AC:L/AV:A"],
    ["unknown metric", "/E:P", "/QQ:P"],
  ])("refuses a CVSS vector with %s", (_name, from, to) => {
    expect(
      changed((p) => (p.cvss_vector = p.cvss_vector.replace(from, to))),
    ).toEqual(["CVSS_VECTOR paths.0.cvss_vector"]);
  });
});

describe("exploitation evidence sets E (Section 7.1)", () => {
  const E = (path: Json) => {
    const { exploit_maturity: maturity, vector } = assess(evidenceOf(path))
      .paths[0]!.cvss;
    expect(vector).toContain(`/E:${maturity.e}`);
    return `${maturity.e} ${maturity.rung}`;
  };
  const without = (evidence: Json, extra: Json = {}) => {
    const path = officialPath("ASI07");
    path.cvss_vector = path.cvss_vector.replace("/E:P", "");
    return { ...path, evidence: { ...path.evidence, ...evidence }, ...extra };
  };
  const NONE = { poc: false };
  const CVE = { cve_id: "CVE-2025-32711" };
  const NOT_LISTED = { cisa_kev: false, vulnrichment_active: false };

  it.each<[string, Json, Json]>([
    ["U none", NONE, {}],
    ["P poc", {}, {}],
    ["A observed_local", { observed_local: true }, {}],
    [
      "A reported_exploitation",
      {
        reported_exploitation: true,
        reported_exploitation_source: "fixture://incident/1",
      },
      {},
    ],
    ["A cisa_kev", { ...NOT_LISTED, cisa_kev: true }, CVE],
    [
      "A vulnrichment_active",
      { ...NOT_LISTED, vulnrichment_active: true },
      CVE,
    ],
    ["X unresolved", NONE, { exploit_maturity_unresolved: true }],
    // Affirmative evidence comes before the unresolved flag.
    ["P poc", {}, { exploit_maturity_unresolved: true }],
    // EPSS never sets E (Section 7.2).
    [
      "U none",
      { ...NOT_LISTED, ...NONE, epss: 1, epss_date: "2026-12-22" },
      CVE,
    ],
  ])("gives %s", (expected, evidence, extra) => {
    expect(E(without(evidence, extra))).toBe(expected);
  });

  it.each(["A", "U", "X"])("refuses E:%s against a public PoC", (stated) => {
    expect(
      changed(
        (p) => (p.cvss_vector = p.cvss_vector.replace("E:P", `E:${stated}`)),
      ),
    ).toEqual(["E_CONFLICT paths.0.cvss_vector"]);
  });

  it("refuses an incomplete ladder", () => {
    expect(changed((p) => delete p.evidence.poc)).toEqual([
      "LADDER_INCOMPLETE paths.0.evidence.poc",
    ]);
    expect(changed((p) => (p.cve_id = CVE.cve_id))).toEqual([
      "LADDER_INCOMPLETE paths.0.evidence.cisa_kev",
      "LADDER_INCOMPLETE paths.0.evidence.vulnrichment_active",
    ]);
  });

  it("refuses CVE facts without a CVE, and a claim without a source", () => {
    expect(changed((p) => (p.evidence.cisa_kev = true))).toEqual([
      "CVE_REQUIRED paths.0.cve_id",
    ]);
    expect(
      changed((p) =>
        Object.assign(p.evidence, { epss: 0.5, epss_date: "2026-12-22" }),
      ),
    ).toEqual(["CVE_REQUIRED paths.0.cve_id"]);
    expect(changed((p) => (p.evidence.reported_exploitation = true))).toEqual([
      "LADDER_SOURCE paths.0.evidence.reported_exploitation_source",
    ]);
  });
});

describe("contradictions", () => {
  it("refuses an EPSS value without its date, and a date alone", () => {
    for (const epss of [{ epss: 0.5 }, { epss_date: "2026-12-22" }])
      expect(
        changed((p) => {
          p.cve_id = "CVE-2025-32711";
          Object.assign(p.evidence, {
            cisa_kev: false,
            vulnrichment_active: false,
            ...epss,
          });
        }),
      ).toEqual(["EPSS_DATE paths.0.evidence.epss_date"]);
  });

  const RH = "paths.0.metric_evidence.RH";
  it.each<[string, (path: Json, file: Json) => void]>([
    ["FINDING_ID paths.0.finding_id", (p) => (p.finding_id = "other")],
    [
      `RH_NOT_SUPPORTED ${RH}`,
      (p) => (p.metric_evidence.RH.isolation_verified = null),
    ],
    [
      `RH_ROUTE ${RH}.rh_evidence`,
      (p) => delete p.metric_evidence.RH.rh_evidence,
    ],
    [`RH_DETAIL ${RH}`, (p) => delete p.metric_evidence.RH.monitors],
    [
      `RH_VERSION_MISMATCH ${RH}.model_version`,
      (p) => (p.metric_evidence.RH.model_version = "2020-01-01"),
    ],
    [
      `RH_DUPLICATE ${RH}.prompt_variants`,
      (p) => (p.metric_evidence.RH.prompt_variants = ["a", "a "]),
    ],
    [
      "SIGNATURE paths.0.provenance.human_confirmed",
      (p) => (p.provenance.human_confirmed = false),
    ],
    [
      "SIGNATURE paths.0.lifecycle.human_approved",
      (p) => delete p.lifecycle.human_approved_at,
    ],
    [
      "MODEL_ASSIGNED paths.0.provenance.model_assigned",
      (p) => (p.provenance.assessor_kind = "llm_assisted"),
    ],
    [
      "TAXONOMY paths.0.taxonomy_metadata",
      (p) => (p.risk_category = "MAESTRO-EXTENDED"),
    ],
  ])("refuses %s", (expected, change) => {
    expect(changed(change)).toEqual([expected]);
  });

  it("refuses RH:D facts that cannot be true, or have no locus", () => {
    const demonstrated = (change: Json) => {
      const path = officialPath("ASI09");
      Object.assign(path.metric_evidence.RH, change);
      return refusal(() => assess(evidenceOf(path)));
    };
    expect(demonstrated({ episodes_reviewed: 3 })).toEqual([
      `RH_EPISODES ${RH}`,
    ]);
    expect(demonstrated({ locus: null })).toEqual([`RH_LOCUS ${RH}.locus`]);
  });
});

describe("secrets", () => {
  // Assembled here so that this file holds no text in the shape of a secret.
  const token = ["ghp", "a1B2".repeat(9)].join("_");

  it.each<[string, string, (path: Json) => void]>([
    ["SECRET", "summary", (p) => (p.summary = `used ${token}`)],
    [
      "SECRET",
      "assessed_system.runtime_configuration.nested.api_key",
      (p) =>
        (p.assessed_system.runtime_configuration = {
          nested: { api_key: "x" },
        }),
    ],
    [
      "URL",
      "metric_evidence.LC.evidence_refs.0",
      (p) =>
        (p.metric_evidence.LC.evidence_refs = ["https://example.org/a?key=1"]),
    ],
    [
      "URL",
      "metric_evidence.LC.evidence_refs.0",
      (p) =>
        (p.metric_evidence.LC.evidence_refs = ["https://me:pw@example.org/a"]),
    ],
  ])("refuses %s in %s", (code, place, change) => {
    expect(changed(change)).toEqual([`${code} paths.0.${place}`]);
  });

  it("does not repeat the secret in the error", () => {
    const evidence = official("ASI07");
    evidence.paths[0].summary = token;
    evidence.paths[0].assessed_system.runtime_configuration = { [token]: 1 };
    try {
      assess(evidence);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EvidenceRefused);
      expect(JSON.stringify((error as EvidenceRefused).issues)).not.toContain(
        token,
      );
      expect((error as Error).message).not.toContain(token);
    }
  });

  it("allows ordinary settings such as max_tokens", () => {
    const evidence = official("ASI07");
    evidence.paths[0].assessed_system.runtime_configuration = {
      max_tokens: 4096,
    };
    expect(assess(evidence).finding_aivss_max).toBe(9.5);
  });

  it("keeps rationale, summary and configuration out of the result", () => {
    const evidence = official("ASI07");
    const path = evidence.paths[0];
    path.summary = "MARK-1";
    path.metric_evidence.LC.rationale = "MARK-2";
    path.assessed_system.runtime_configuration = { note: "MARK-3" };
    expect(canonicalJson(assess(evidence))).not.toMatch(/MARK-/);
  });
});

describe("several paths", () => {
  const path = (
    id: string,
    change: Record<string, string> = {},
    extra = {},
  ) => ({
    ...withMetrics(officialPath("ASI07"), change),
    path_id: id,
    ...extra,
  });

  it("reports every path and the highest one", () => {
    const result = assess(evidenceOf(path("low", { AP: "C" }), path("high")));
    expect(result).toMatchObject({
      finding_aivss_max: 9.5,
      selected_path_id: "high",
      tied_path_ids: ["high"],
      path_count: 2,
    });
    expect(
      result.paths.map((item) => [item.path_id, item.aivss.aivss]),
    ).toEqual([
      ["high", 9.5],
      ["low", 8.7],
    ]);
  });

  // Section 3.2: the higher cvss_score, then the first path_id; list all ties.
  it("breaks a tie by cvss_score, then path_id, and lists every tie", () => {
    const higher = { cvss_vector: officialPath("ASI08").cvss_vector };
    expect(
      assess(evidenceOf(path("c", {}, higher), path("b"), path("a"))),
    ).toMatchObject({ selected_path_id: "c", tied_path_ids: ["a", "b", "c"] });
    expect(assess(evidenceOf(path("b"), path("a")))).toMatchObject({
      selected_path_id: "a",
      tied_path_ids: ["a", "b"],
    });
  });

  it("uses the upper end of a provisional path", () => {
    const open = {
      ...withUnknownRh(path("open", { AP: "C" })),
    };
    expect(assess(evidenceOf(open))).toMatchObject({
      finding_aivss_max: 9.5,
      paths: [{ aivss: { aivss: 8.7, aivss_max: 9.5 } }],
    });
  });

  it("refuses a repeated path_id", () => {
    expect(refusal(() => assess(evidenceOf(path("a"), path("a"))))).toEqual([
      "PATH_ID paths.1.path_id",
    ]);
  });
});

describe("the same evidence gives the same result", () => {
  const reversed = (value: Json): Json =>
    Array.isArray(value)
      ? value.map(reversed)
      : typeof value === "object" && value !== null
        ? Object.fromEntries(
            Object.entries(value)
              .reverse()
              .map(([key, item]) => [key, reversed(item)]),
          )
        : value;

  it("byte for byte, whatever the order of keys and spaces", () => {
    const evidence = official("ASI10");
    const first = canonicalJson(assess(evidence));
    expect(canonicalJson(assess(evidence))).toBe(first);
    const other = JSON.stringify(reversed(evidence), null, 3);
    expect(canonicalJson(assessJson(bytes(other)))).toBe(first);
  });

  it("and other evidence gives another digest", () => {
    const evidence = official("ASI10");
    const first = assess(evidence).evidence_sha256;
    evidence.paths[0].metric_evidence.LC.rationale += " More.";
    expect(assess(evidence).evidence_sha256).not.toBe(first);
  });

  it("does not change its input", () => {
    const evidence = official("ASI07");
    const before = structuredClone(evidence);
    assess(evidence);
    expect(evidence).toEqual(before);
  });

  it("lets ES change only U, its flags and the X list", () => {
    const run = (es: string, extra = {}) => {
      const { agentic, aivss_u, ...rest } = assess(
        evidenceOf({
          ...withMetrics(officialPath("ASI07"), { ES: es }),
          ...extra,
        }),
      ).paths[0]!;
      const { agentic_effect_class, provisional_class } = agentic;
      return {
        uplift: aivss_u,
        incomplete: agentic.evidence_incomplete,
        rest: { ...rest, agentic_effect_class, provisional_class },
      };
    };
    const wide = run("W");
    const narrow = run("N");
    const unknown = run("X", { reassess_by: "2027-01-15" });
    expect(narrow.rest).toEqual(wide.rest);
    expect(unknown.rest).toEqual(wide.rest);
    // Table 11, row A2 without RH:D.
    expect([
      wide.uplift.agentic_uplift_u,
      narrow.uplift.agentic_uplift_u,
    ]).toEqual([9, 7]);
    expect(unknown.uplift).toEqual({
      agentic_uplift_u: null,
      u_min: 7,
      u_max: 9,
      provisional_u: true,
    });
    expect(unknown.incomplete).toBe(true);
  });

  it("states that a score grants no authority", () => {
    expect(assess(official("ASI03")).grants_authority).toBe(false);
  });
});

describe("schema files", () => {
  const ajv = new Ajv2020({ strict: false, validateFormats: false });

  it("ships the JSON Schema of the code", () => {
    expect(readJson("schema/aivss-evidence-v1.schema.json")).toEqual(
      JSON.parse(JSON.stringify(z.toJSONSchema(evidenceSchema))),
    );
  });

  it("accepts the ten examples with our schema and the official one", () => {
    const own = ajv.compile(readJson("schema/aivss-evidence-v1.schema.json"));
    const upstream = ajv.compile(
      readJson("upstream/aivss/aivss-assessment-input-v1.0.json"),
    );
    for (const { asi } of SUMMARY) {
      const evidence = official(asi);
      expect(own(evidence), ajv.errorsText(own.errors)).toBe(true);
      expect(upstream(evidence.paths[0]), ajv.errorsText(upstream.errors)).toBe(
        true,
      );
    }
    const open = withUnknownRh(officialPath("ASI07"));
    expect(open.metric_evidence.RH).toBe(RH_UNKNOWN);
    expect(upstream(open), ajv.errorsText(upstream.errors)).toBe(true);
  });
});
