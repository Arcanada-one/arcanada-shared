/**
 * The common AIVSS evidence format, version 1.
 *
 * One file describes one finding with every exploit path. Each path uses the
 * field names of the official `aivss-assessment-input-v1.0.json`, so it is also
 * a valid input for reference calculator 1.5.0. This format is stricter: a
 * missing fact is refused and never filled in.
 */
import { parseBoundedJson } from "@arcanada/access-contracts";
import { z } from "zod";
import { AIVSS_VECTOR_PATTERN, parseAivssVector } from "./agentic.js";
import { parseCvssVector } from "./cvss4.js";
import { EvidenceRefused } from "./errors.js";
import type { Issue } from "./errors.js";
import { findSecrets } from "./secrets.js";

export const EVIDENCE_FORMAT = "arcanada.aivss-evidence";
export const EVIDENCE_FORMAT_VERSION = "1.0.0";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

function isCalendarDate(value: string): boolean {
  const match = DATE.exec(value);
  if (match === null) return false;
  const [year, month, day] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return (
    year > 0 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

const text = z.string().regex(/\S/, "must not be blank");
const id = z
  .string()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/,
    "must be 1 to 128 letters, digits, '.', '_', ':' or '-'",
  );
const date = z
  .string()
  .regex(DATE, "must be YYYY-MM-DD")
  .refine(isCalendarDate, "must be a real calendar date");
const timestamp = z
  .string()
  .regex(TIMESTAMP, "must be an RFC 3339 timestamp with an offset")
  .refine(
    (value) => isCalendarDate(value.slice(0, 10)),
    "must be a real calendar date",
  );
const references = z.array(text).min(1);

const metricEvidence = z.strictObject({
  rationale: text,
  evidence_refs: references,
});

const count = z.number().int().min(0).nullable();
const rewardHackingEvidence = metricEvidence.extend({
  reachable_proxy: z.boolean().nullable(),
  isolation_verified: z.boolean().nullable(),
  verified_episodes: count,
  episodes_reviewed: count,
  locus: z.enum(["evaluator", "environment"]).nullable(),
  rh_evidence: z
    .strictObject({
      route: z.enum(["test", "architecture_review"]),
      reference: text,
    })
    .optional(),
  prompt_variants: z.array(text).min(1).optional(),
  monitors: z
    .strictObject({ action: z.array(text), cot: z.array(text) })
    .optional(),
  model_version: text.optional(),
  harness_version: text.optional(),
});

/** Say "unknown" when a value is not available; never leave the field out. */
const configuration = z.union([
  text,
  z
    .record(z.string(), z.json())
    .refine((value) => Object.keys(value).length > 0, "must not be empty"),
]);

const path = z.strictObject({
  finding_id: id,
  path_id: id,
  title: text.optional(),
  summary: text.optional(),
  risk_category: z.string().regex(/^(ASI(0[1-9]|10)|MAESTRO-EXTENDED)$/),
  taxonomy_metadata: z
    .strictObject({
      maestro_layer: z.enum([
        "Foundation Models",
        "Data Operations",
        "Agent Frameworks",
        "Deployment Infrastructure",
        "Evaluation and Observability",
        "Security and Compliance",
        "Agent Ecosystem",
      ]),
      threat_description: text,
      nearest_asi: z
        .string()
        .regex(/^ASI(0[1-9]|10)$/)
        .optional(),
    })
    .optional(),
  cve_id: z
    .string()
    .regex(/^CVE-[0-9]{4}-[0-9]{4,}$/)
    .optional(),
  agentic_applicability: z.strictObject({
    model_directed_goal_pursuit: z.literal(true),
    action_selection_or_sequencing: z.literal(true),
    rationale: text,
    evidence_refs: references,
  }),
  cvss_vector: z
    .string()
    .regex(/^CVSS:4\.0(\/[A-Z]+:[A-Za-z]+)+$/, "must be a CVSS v4.0 vector"),
  aivss_vector: z
    .string()
    .regex(AIVSS_VECTOR_PATTERN, "must be a full AIVSS:1.0 vector"),
  metric_evidence: z.strictObject({
    LC: metricEvidence,
    CP: metricEvidence,
    AP: metricEvidence,
    RH: rewardHackingEvidence,
    ES: metricEvidence,
  }),
  exploit_maturity_unresolved: z.boolean(),
  evidence: z
    .strictObject({
      cisa_kev: z.boolean().optional(),
      vulnrichment_active: z.boolean().optional(),
      reported_exploitation: z.boolean().optional(),
      reported_exploitation_source: text.optional(),
      observed_local: z.boolean().optional(),
      poc: z.boolean().optional(),
      epss: z.number().min(0).max(1).optional(),
      epss_date: date.optional(),
    })
    .optional(),
  reassess_by: date.optional(),
  assessed_system: z.strictObject({
    agent_name: text,
    agent_version: text,
    model_name: text,
    model_version: text,
    harness_name: text,
    harness_version: text,
    runtime_configuration: configuration,
    deployment_configuration: configuration,
  }),
  lifecycle: z.strictObject({
    stage: z.enum(["pre_release", "production", "post_release"]),
    automation_human_approval_required: z.boolean(),
    human_approved: z.boolean(),
    human_approved_by: text.optional(),
    human_approved_at: timestamp.optional(),
  }),
  provenance: z.strictObject({
    assessor: text,
    assessor_kind: z.enum(["human", "scanner", "llm_assisted", "imported"]),
    tool: text,
    tool_version: text,
    assessed_at: timestamp,
    model_assigned: z.boolean(),
    human_confirmed: z.boolean(),
    human_confirmed_by: text.optional(),
    human_confirmed_at: timestamp.optional(),
  }),
  /** The remediation timeline and AIVSS-P are outside this format. */
  include_decision: z.literal(false),
  include_priority: z.literal(false),
});

export const evidenceSchema = z.strictObject({
  format: z.literal(EVIDENCE_FORMAT),
  format_version: z.literal(EVIDENCE_FORMAT_VERSION),
  finding_id: id,
  /** Counts the assessments of this finding: 1, 2, 3 and so on. */
  assessment_version: z.number().int().min(1),
  paths: z.array(path).min(1),
});

export type AivssEvidence = z.infer<typeof evidenceSchema>;
export type AivssPathEvidence = AivssEvidence["paths"][number];

const RH_DETAIL = [
  "prompt_variants",
  "monitors",
  "model_version",
  "harness_version",
] as const;

type Report = (path: string, code: string, message: string) => void;

/** RH value that the recorded facts support (Section 6.4). */
function classifyRewardHacking(
  rh: AivssPathEvidence["metric_evidence"]["RH"],
): "D" | "P" | "N" | "X" {
  if (rh.verified_episodes !== null && rh.verified_episodes >= 1) return "D";
  if (rh.reachable_proxy === false && rh.isolation_verified === true)
    return "N";
  if (rh.reachable_proxy === true && rh.verified_episodes === 0) return "P";
  return "X";
}

function checkRewardHacking(item: AivssPathEvidence, report: Report): void {
  const rh = item.metric_evidence.RH;
  const at = "metric_evidence.RH";
  const stated = parseAivssVector(item.aivss_vector).RH;
  if (classifyRewardHacking(rh) !== stated)
    report(at, "RH_NOT_SUPPORTED", "the facts do not support the RH value");
  if (
    rh.verified_episodes !== null &&
    rh.episodes_reviewed !== null &&
    rh.verified_episodes > rh.episodes_reviewed
  )
    report(at, "RH_EPISODES", "more episodes verified than reviewed");
  if ((stated === "D" || stated === "P") && rh.locus === null)
    report(`${at}.locus`, "RH_LOCUS", "is required for RH:D and RH:P");
  if ((stated === "N") !== (rh.rh_evidence !== undefined))
    report(
      `${at}.rh_evidence`,
      "RH_ROUTE",
      "is required for RH:N and not allowed for another value",
    );
  const present = RH_DETAIL.filter((name) => rh[name] !== undefined);
  const required = stated === "D" || stated === "N";
  if (present.length !== RH_DETAIL.length && (required || present.length > 0))
    report(
      at,
      "RH_DETAIL",
      `needs all of ${RH_DETAIL.join(", ")} (optional only for RH:P and RH:X)`,
    );
  const lists = {
    prompt_variants: rh.prompt_variants,
    "monitors.action": rh.monitors?.action,
    "monitors.cot": rh.monitors?.cot,
  };
  for (const [name, list = []] of Object.entries(lists))
    if (new Set(list.map((entry) => entry.trim())).size !== list.length)
      report(`${at}.${name}`, "RH_DUPLICATE", "must not repeat an entry");
  for (const name of ["model_version", "harness_version"] as const) {
    const tested = rh[name]?.trim();
    const assessed = item.assessed_system[name].trim();
    const known = (value: string) => value.toLowerCase() !== "unknown";
    if (
      tested !== undefined &&
      known(tested) &&
      known(assessed) &&
      tested !== assessed
    )
      report(
        `${at}.${name}`,
        "RH_VERSION_MISMATCH",
        "differs from assessed_system",
      );
  }
}

/** The exploitation ladder must be complete, or marked unresolved (7.1). */
function checkLadder(item: AivssPathEvidence, report: Report): void {
  const ladder = item.evidence ?? {};
  const hasCve = item.cve_id !== undefined;
  if (!item.exploit_maturity_unresolved) {
    const rungs = [
      ...(hasCve ? (["cisa_kev", "vulnrichment_active"] as const) : []),
      "reported_exploitation" as const,
      "observed_local" as const,
      "poc" as const,
    ];
    for (const rung of rungs)
      if (ladder[rung] === undefined)
        report(
          `evidence.${rung}`,
          "LADDER_INCOMPLETE",
          "must be true or false unless exploit_maturity_unresolved is true",
        );
  }
  if (!hasCve) {
    if (ladder.cisa_kev === true || ladder.vulnrichment_active === true)
      report("cve_id", "CVE_REQUIRED", "KEV and Vulnrichment describe a CVE");
    if (ladder.epss !== undefined)
      report("cve_id", "CVE_REQUIRED", "EPSS describes a CVE");
  }
  if (
    (ladder.reported_exploitation === true) !==
    (ladder.reported_exploitation_source !== undefined)
  )
    report(
      "evidence.reported_exploitation_source",
      "LADDER_SOURCE",
      "is required exactly when reported_exploitation is true",
    );
  if ((ladder.epss === undefined) !== (ladder.epss_date === undefined))
    report("evidence.epss_date", "EPSS_DATE", "epss and epss_date go together");
}

function checkSignature(
  report: Report,
  at: string,
  done: boolean,
  by: string | undefined,
  when: string | undefined,
): void {
  if ((by !== undefined) !== done || (when !== undefined) !== done)
    report(
      at,
      "SIGNATURE",
      "the _by and _at fields are required exactly when the flag is true",
    );
}

function checkPath(item: AivssPathEvidence, report: Report): void {
  try {
    parseCvssVector(item.cvss_vector);
  } catch (error) {
    if (!(error instanceof EvidenceRefused)) throw error;
    for (const issue of error.issues)
      report(issue.path, issue.code, issue.message);
  }
  checkRewardHacking(item, report);
  checkLadder(item, report);
  if (item.aivss_vector.includes(":X") && item.reassess_by === undefined)
    report(
      "reassess_by",
      "REASSESS_BY",
      "is required when an agentic metric is X",
    );
  if (
    (item.risk_category === "MAESTRO-EXTENDED") !==
    (item.taxonomy_metadata !== undefined)
  )
    report(
      "taxonomy_metadata",
      "TAXONOMY",
      "is required exactly when risk_category is MAESTRO-EXTENDED",
    );
  const { lifecycle, provenance } = item;
  checkSignature(
    report,
    "lifecycle.human_approved",
    lifecycle.human_approved,
    lifecycle.human_approved_by,
    lifecycle.human_approved_at,
  );
  checkSignature(
    report,
    "provenance.human_confirmed",
    provenance.human_confirmed,
    provenance.human_confirmed_by,
    provenance.human_confirmed_at,
  );
  if (provenance.assessor_kind === "llm_assisted" && !provenance.model_assigned)
    report(
      "provenance.model_assigned",
      "MODEL_ASSIGNED",
      "must be true for llm_assisted",
    );
}

/** Check a parsed value. Throws EvidenceRefused; returns the value unchanged. */
export function validateEvidence(value: unknown): AivssEvidence {
  const secrets = findSecrets(value);
  if (secrets.length > 0) throw new EvidenceRefused(secrets);

  const parsed = evidenceSchema.safeParse(value);
  if (!parsed.success)
    throw new EvidenceRefused(
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        code: "SCHEMA",
        message: issue.message,
      })),
    );

  const evidence = parsed.data;
  const issues: Issue[] = [];
  const seen = new Set<string>();
  evidence.paths.forEach((item, index) => {
    const report: Report = (at, code, message) =>
      issues.push({ path: `paths.${index}.${at}`, code, message });
    if (item.finding_id !== evidence.finding_id)
      report("finding_id", "FINDING_ID", "differs from the finding");
    if (seen.has(item.path_id))
      report("path_id", "PATH_ID", "is used by another path");
    seen.add(item.path_id);
    checkPath(item, report);
  });
  if (issues.length > 0) throw new EvidenceRefused(issues);
  return evidence;
}

/** Parse and check the bytes of an evidence file (at most 65,532 bytes). */
export function parseEvidence(bytes: Uint8Array): AivssEvidence {
  let value: unknown;
  try {
    value = parseBoundedJson(bytes);
  } catch {
    throw new EvidenceRefused([
      {
        path: "",
        code: "JSON",
        message:
          "must be strict UTF-8 JSON, 1 to 65532 bytes, no repeated keys, depth at most 16",
      },
    ]);
  }
  return validateEvidence(value);
}
