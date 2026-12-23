/** Turn checked evidence into a result. Pure: no clock, network or files. */
import {
  boundaryAdjacentTenths,
  evaluateProfile,
  lookupAivss,
  parseAivssVector,
} from "./agentic.js";
import { canonicalJson, sha256 } from "./canonical.js";
import {
  cvssBand,
  cvssNomenclature,
  cvssScoreTenths,
  formatCvssVector,
  macroVector,
  parseCvssVector,
  withExploitMaturity,
} from "./cvss4.js";
import type { ExploitMaturity } from "./cvss4.js";
import { refuse } from "./errors.js";
import { parseEvidence, validateEvidence } from "./evidence.js";
import type { AivssPathEvidence } from "./evidence.js";
import { SOURCE_PIN } from "./source-pin.js";

export const RESULT_FORMAT = "arcanada.aivss-result";
export const RESULT_FORMAT_VERSION = "1.0.0";

const score = (tenths: number) => tenths / 10;

/** First rung with a positive answer sets E (Section 7.1). */
function resolveExploitMaturity(item: AivssPathEvidence): {
  e: ExploitMaturity;
  rung: string;
} {
  const ladder = item.evidence ?? {};
  for (const rung of [
    "cisa_kev",
    "vulnrichment_active",
    "reported_exploitation",
    "observed_local",
  ] as const)
    if (ladder[rung] === true) return { e: "A", rung };
  if (ladder.poc === true) return { e: "P", rung: "poc" };
  return item.exploit_maturity_unresolved
    ? { e: "X", rung: "unresolved" }
    : { e: "U", rung: "none" };
}

/** Keep the word "unknown"; replace any other configuration by its digest. */
function configurationDigest(value: unknown): string {
  return typeof value === "string" && value.trim().toLowerCase() === "unknown"
    ? "unknown"
    : `sha256:${sha256(canonicalJson(value))}`;
}

function assessPath(item: AivssPathEvidence, index: number) {
  const stated = parseCvssVector(item.cvss_vector);
  const maturity = resolveExploitMaturity(item);
  const statedE = stated.get("E");
  if (statedE !== undefined && statedE !== maturity.e)
    refuse(
      `paths.${index}.cvss_vector`,
      "E_CONFLICT",
      `states E:${statedE} but the exploitation evidence gives E:${maturity.e}`,
    );
  const metrics = withExploitMaturity(stated, maturity.e);
  const cvss = cvssScoreTenths(metrics);
  const profile = parseAivssVector(item.aivss_vector);
  const agentic = evaluateProfile(profile);
  const point = lookupAivss(cvss, agentic.effectClass);
  const min = lookupAivss(cvss, agentic.effectClassMin).aivssTenths;
  const max = lookupAivss(cvss, agentic.effectClassMax).aivssTenths;
  const adjacent = boundaryAdjacentTenths(cvss, agentic.effectClass);
  const {
    runtime_configuration: runtime,
    deployment_configuration: deployment,
    ...identity
  } = item.assessed_system;

  return {
    path_id: item.path_id,
    risk_category: item.risk_category,
    cve_id: item.cve_id ?? null,
    assessed_system: {
      ...identity,
      runtime_configuration_digest: configurationDigest(runtime),
      deployment_configuration_digest: configurationDigest(deployment),
    },
    cvss: {
      vector: formatCvssVector(metrics),
      macrovector: macroVector(metrics),
      cvss_score: score(cvss),
      cvss_nomenclature: cvssNomenclature(metrics),
      cvss_band: cvssBand(cvss),
      exploit_maturity: maturity,
    },
    agentic: {
      vector: item.aivss_vector,
      metrics: profile,
      agentic_effect_class: agentic.effectClass,
      agentic_effect_class_min: agentic.effectClassMin,
      agentic_effect_class_max: agentic.effectClassMax,
      provisional_class: agentic.effectClassMin !== agentic.effectClassMax,
      evidence_incomplete: agentic.xMetrics.length > 0,
      x_metrics: agentic.xMetrics,
      reassess_by: item.reassess_by ?? null,
    },
    /** Informative only: U never changes a score, a class or an order. */
    aivss_u: {
      agentic_uplift_u: agentic.u,
      u_min: agentic.uMin,
      u_max: agentic.uMax,
      provisional_u: agentic.u === null,
    },
    aivss: {
      aivss: score(point.aivssTenths),
      aivss_min: score(min),
      aivss_max: score(max),
      table_cell: point.cellTenths === null ? null : score(point.cellTenths),
      rule: point.rule,
      boundary_adjacent_aivss: adjacent === null ? null : score(adjacent),
    },
    evidence_refs: {
      applicability: item.agentic_applicability.evidence_refs,
      LC: item.metric_evidence.LC.evidence_refs,
      CP: item.metric_evidence.CP.evidence_refs,
      AP: item.metric_evidence.AP.evidence_refs,
      RH: item.metric_evidence.RH.evidence_refs,
      ES: item.metric_evidence.ES.evidence_refs,
    },
    lifecycle_stage: item.lifecycle.stage,
    provenance: item.provenance,
  };
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Assess every path of one finding. The finding value is the highest path
 * `aivss_max`; ties go to the higher cvss_score, then the first path_id
 * (Sections 3.2 and 9.1).
 */
export function assess(value: unknown) {
  const evidence = validateEvidence(value);
  const paths = evidence.paths
    .map(assessPath)
    .sort((a, b) => byText(a.path_id, b.path_id));
  const [selected] = [...paths].sort(
    (a, b) =>
      b.aivss.aivss_max - a.aivss.aivss_max ||
      b.cvss.cvss_score - a.cvss.cvss_score ||
      byText(a.path_id, b.path_id),
  );
  const highest = selected!.aivss.aivss_max;

  return {
    format: RESULT_FORMAT,
    format_version: RESULT_FORMAT_VERSION,
    source: {
      specification_version: SOURCE_PIN.specification.version,
      specification_sha256: SOURCE_PIN.specification.sha256,
      calculator_version: SOURCE_PIN.calculator.version,
      calculator_commit: SOURCE_PIN.calculator.commit,
      calculator_bundle_sha256: SOURCE_PIN.calculator.published_bundle_sha256,
    },
    evidence_sha256: sha256(canonicalJson(evidence)),
    finding_id: evidence.finding_id,
    assessment_version: evidence.assessment_version,
    finding_aivss_max: highest,
    selected_path_id: selected!.path_id,
    tied_path_ids: paths
      .filter((item) => item.aivss.aivss_max === highest)
      .map((item) => item.path_id),
    path_count: paths.length,
    paths,
    /** A severity score grants no permission and approves no action. */
    grants_authority: false as const,
    not_computed: ["lifecycle_gate", "ssvc_bod_timeline", "aivss_p_priority"],
  };
}

export type AivssResult = ReturnType<typeof assess>;

/** Parse, check and assess the bytes of an evidence file. */
export function assessJson(bytes: Uint8Array): AivssResult {
  return assess(parseEvidence(bytes));
}
