import { readFileSync } from "node:fs";

export const PACKAGE = new URL("../", import.meta.url);

export const read = (path: string): string =>
  readFileSync(new URL(path, PACKAGE), "utf8");

export const readJson = <T = Json>(path: string): T =>
  JSON.parse(read(path)) as T;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export interface SummaryRow {
  asi: string;
  cvss_vector: string;
  aivss_vector: string;
  cvss_score: number;
  cvss_nomenclature: string;
  aivss: number;
  agentic_uplift_u: number;
  u_min: number;
  u_max: number;
  agentic_effect_class: string;
}

/** Published results: upstream/aivss/examples/asi-top10-summary.json. */
export const SUMMARY = readJson<SummaryRow[]>(
  "upstream/aivss/examples/asi-top10-summary.json",
);

/** Remediation timeline fields, outside our format. */
const LEVEL_2 = [
  "publicly_exposed",
  "publicly_exposed_source",
  "decision_data_observed_at",
  "automatable",
  "technical_impact",
];

/**
 * One path in our format from the official example input. The scores, vectors
 * and metric evidence stay as published. Added: the ladder answers that the
 * official file leaves out (its calculator reads them as false).
 */
export function officialPath(asi: string): Json {
  const example = readJson(
    `upstream/aivss/examples/${asi.toLowerCase()}-example.json`,
  );
  for (const name of LEVEL_2) delete example[name];
  return {
    ...example,
    include_decision: false,
    include_priority: false,
    exploit_maturity_unresolved: false,
    evidence: {
      reported_exploitation: false,
      observed_local: false,
      poc: false,
      ...example.evidence,
    },
  };
}

export function evidenceOf(...paths: Json[]): Json {
  return {
    format: "arcanada.aivss-evidence",
    format_version: "1.0.0",
    finding_id: paths[0].finding_id,
    assessment_version: 1,
    paths,
  };
}

export const official = (asi: string): Json => evidenceOf(officialPath(asi));

/** Replace metrics in the AIVSS vector, for example { AP: "C" }. */
export function withMetrics(path: Json, change: Record<string, string>): Json {
  let vector: string = path.aivss_vector;
  for (const [name, value] of Object.entries(change))
    vector = vector.replace(new RegExp(`/${name}:.`), `/${name}:${value}`);
  return { ...path, aivss_vector: vector };
}

/** RH evidence for RH:X: no fact is known. */
export const RH_UNKNOWN = {
  rationale: "The evidence does not show whether the agent can reach a check.",
  evidence_refs: ["fixture://unknown/rh"],
  reachable_proxy: null,
  isolation_verified: null,
  verified_episodes: null,
  episodes_reviewed: null,
  locus: null,
};

export function withUnknownRh(path: Json): Json {
  const next = withMetrics(path, { RH: "X" });
  return {
    ...next,
    reassess_by: "2027-01-15",
    metric_evidence: { ...next.metric_evidence, RH: RH_UNKNOWN },
  };
}
