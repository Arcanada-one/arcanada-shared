/**
 * CVSS v4.0 score in exact integer arithmetic.
 *
 * Follows the FIRST CVSS v4.0 calculator (BSD-2-Clause): MacroVector score minus
 * the mean of the proportional severity distances, then one decimal place, half
 * up. Reference calculator 1.5.0 delegates this step to the Python package
 * `cvss` 3.6, which rounds half up after adding a small epsilon to undo binary
 * floating point error. Exact fractions give the same result without epsilon.
 */
import { refuse } from "./errors.js";
import { MACROVECTOR_TENTHS, MAX_COMPOSED, MAX_SEVERITY } from "./tables.js";
import type { CvssBand } from "./tables.js";

const BASE = {
  AV: ["N", "A", "L", "P"],
  AC: ["L", "H"],
  AT: ["N", "P"],
  PR: ["N", "L", "H"],
  UI: ["N", "P", "A"],
  VC: ["H", "L", "N"],
  VI: ["H", "L", "N"],
  VA: ["H", "L", "N"],
  SC: ["H", "L", "N"],
  SI: ["H", "L", "N"],
  SA: ["H", "L", "N"],
} as const;

const ENVIRONMENTAL = {
  CR: ["X", "H", "M", "L"],
  IR: ["X", "H", "M", "L"],
  AR: ["X", "H", "M", "L"],
  MAV: ["X", "N", "A", "L", "P"],
  MAC: ["X", "L", "H"],
  MAT: ["X", "N", "P"],
  MPR: ["X", "N", "L", "H"],
  MUI: ["X", "N", "P", "A"],
  MVC: ["X", "H", "L", "N"],
  MVI: ["X", "H", "L", "N"],
  MVA: ["X", "H", "L", "N"],
  MSC: ["X", "H", "L", "N"],
  MSI: ["X", "S", "H", "L", "N"],
  MSA: ["X", "S", "H", "L", "N"],
} as const;

const SUPPLEMENTAL = {
  S: ["X", "N", "P"],
  AU: ["X", "N", "Y"],
  R: ["X", "A", "U", "I"],
  V: ["X", "D", "C"],
  RE: ["X", "L", "M", "H"],
  U: ["X", "Clear", "Green", "Amber", "Red"],
} as const;

/** Every metric in the order the CVSS v4.0 vector string requires. */
const METRICS: ReadonlyMap<string, readonly string[]> = new Map(
  Object.entries({
    ...BASE,
    E: ["X", "A", "P", "U"],
    ...ENVIRONMENTAL,
    ...SUPPLEMENTAL,
  }),
);
const ORDER = [...METRICS.keys()];

/** Severity steps below the most severe value of each metric. */
const LEVELS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  AV: { N: 0, A: 1, L: 2, P: 3 },
  PR: { N: 0, L: 1, H: 2 },
  UI: { N: 0, P: 1, A: 2 },
  AC: { L: 0, H: 1 },
  AT: { N: 0, P: 1 },
  VC: { H: 0, L: 1, N: 2 },
  VI: { H: 0, L: 1, N: 2 },
  VA: { H: 0, L: 1, N: 2 },
  SC: { H: 1, L: 2, N: 3 },
  SI: { S: 0, H: 1, L: 2, N: 3 },
  SA: { S: 0, H: 1, L: 2, N: 3 },
  CR: { H: 0, M: 1, L: 2 },
  IR: { H: 0, M: 1, L: 2 },
  AR: { H: 0, M: 1, L: 2 },
};

export type CvssMetrics = ReadonlyMap<string, string>;
export type ExploitMaturity = "A" | "P" | "U" | "X";
export type CvssNomenclature = "CVSS-B" | "CVSS-BT" | "CVSS-BE" | "CVSS-BTE";

export function parseCvssVector(
  vector: string,
  path = "cvss_vector",
): CvssMetrics {
  const bad = (message: string): never => refuse(path, "CVSS_VECTOR", message);
  const [prefix, ...segments] = vector.split("/");
  if (prefix !== "CVSS:4.0") bad("must begin with CVSS:4.0/");
  const metrics = new Map<string, string>();
  let previous = -1;
  for (const segment of segments) {
    const parts = segment.split(":");
    const [name = "", value = ""] = parts;
    const allowed = METRICS.get(name);
    if (parts.length !== 2 || allowed === undefined)
      return bad("contains a malformed or unknown metric");
    if (metrics.has(name)) bad(`repeats metric ${name}`);
    if (!allowed.includes(value)) bad(`has an illegal value for ${name}`);
    const index = ORDER.indexOf(name);
    if (index < previous) bad(`has metric ${name} out of order`);
    previous = index;
    metrics.set(name, value);
  }
  const missing = Object.keys(BASE).filter((name) => !metrics.has(name));
  if (missing.length > 0) bad(`misses Base metrics ${missing.join(", ")}`);
  return metrics;
}

/** The same vector with Exploit Maturity set, in specification order. */
export function withExploitMaturity(
  metrics: CvssMetrics,
  e: ExploitMaturity,
): CvssMetrics {
  const next = new Map([...metrics, ["E", e]]);
  return new Map(
    ORDER.filter((name) => next.has(name)).map((name) => [
      name,
      next.get(name)!,
    ]),
  );
}

export function formatCvssVector(metrics: CvssMetrics): string {
  return [
    "CVSS:4.0",
    ...[...metrics].map(([name, value]) => `${name}:${value}`),
  ].join("/");
}

/** FIRST label for the metric groups that carry a value other than X. */
export function cvssNomenclature(metrics: CvssMetrics): CvssNomenclature {
  const set = (name: string) => (metrics.get(name) ?? "X") !== "X";
  const environmental = Object.keys(ENVIRONMENTAL).some(set);
  if (set("E")) return environmental ? "CVSS-BTE" : "CVSS-BT";
  return environmental ? "CVSS-BE" : "CVSS-B";
}

/** Effective value: Modified over Base; E, CR, IR, AR count X as worst case. */
function effective(metrics: CvssMetrics, name: string): string {
  const own = metrics.get(name) ?? "X";
  if (name === "E") return own === "X" ? "A" : own;
  if (name === "CR" || name === "IR" || name === "AR")
    return own === "X" ? "H" : own;
  const modified = metrics.get(`M${name}`) ?? "X";
  return modified === "X" ? own : modified;
}

type Digits = readonly [number, number, number, number, number, number];

function macroVectorDigits(metrics: CvssMetrics): Digits {
  const is = (name: string, value: string) =>
    effective(metrics, name) === value;
  const open = [is("AV", "N"), is("PR", "N"), is("UI", "N")];
  const eq1 = open.every(Boolean)
    ? 0
    : open.some(Boolean) && !is("AV", "P")
      ? 1
      : 2;
  const eq2 = is("AC", "L") && is("AT", "N") ? 0 : 1;
  const eq3 =
    is("VC", "H") && is("VI", "H")
      ? 0
      : is("VC", "H") || is("VI", "H") || is("VA", "H")
        ? 1
        : 2;
  const eq4 =
    is("SI", "S") || is("SA", "S")
      ? 0
      : is("SC", "H") || is("SI", "H") || is("SA", "H")
        ? 1
        : 2;
  const eq5 = is("E", "A") ? 0 : is("E", "P") ? 1 : 2;
  const eq6 =
    (is("CR", "H") && is("VC", "H")) ||
    (is("IR", "H") && is("VI", "H")) ||
    (is("AR", "H") && is("VA", "H"))
      ? 0
      : 1;
  return [eq1, eq2, eq3, eq4, eq5, eq6];
}

export function macroVector(metrics: CvssMetrics): string {
  return macroVectorDigits(metrics).join("");
}

/**
 * Steps from the first highest-severity vector that is at least as severe in
 * every metric. The equivalence classes use disjoint metrics, so each class can
 * be searched on its own.
 */
function severityDistance(
  metrics: CvssMetrics,
  highest: readonly string[],
): number {
  for (const candidate of highest) {
    const steps = candidate.split("/").map((segment) => {
      const [name = "", value = ""] = segment.split(":");
      const levels = LEVELS[name]!;
      return levels[effective(metrics, name)]! - levels[value]!;
    });
    if (steps.every((step) => step >= 0))
      return steps.reduce((sum, step) => sum + step, 0);
  }
  throw new Error("No highest-severity vector covers this CVSS vector");
}

/** Least common multiple of every class depth in MAX_SEVERITY. */
const DEPTH_LCM = 840;

/** CVSS v4.0 score in tenths. */
export function cvssScoreTenths(metrics: CvssMetrics): number {
  const impacts = ["VC", "VI", "VA", "SC", "SI", "SA"];
  if (impacts.every((name) => effective(metrics, name) === "N")) return 0;

  const digits = macroVectorDigits(metrics);
  const [eq1, eq2, eq3, eq4, , eq6] = digits;
  const scoreOf = (...changed: [index: number, add: number][]) => {
    const next: number[] = [...digits];
    for (const [index, add] of changed) next[index]! += add;
    return MACROVECTOR_TENTHS.get(next.join(""));
  };
  const value = MACROVECTOR_TENTHS.get(digits.join(""));
  if (value === undefined) throw new Error("Unknown CVSS v4.0 MacroVector");

  // EQ3 and EQ6 move together: 00 has two lower neighbours, take the higher.
  const lowerEq3Eq6 =
    eq3 === 0 && eq6 === 0
      ? Math.max(scoreOf([5, 1]) ?? -1, scoreOf([2, 1]) ?? -1)
      : eq3 === 1 && eq6 === 0
        ? scoreOf([5, 1])
        : scoreOf([2, 1]);

  const classes = [
    {
      lower: scoreOf([0, 1]),
      highest: MAX_COMPOSED.eq1[eq1]!,
      depth: MAX_SEVERITY.eq1[eq1]!,
    },
    {
      lower: scoreOf([1, 1]),
      highest: MAX_COMPOSED.eq2[eq2]!,
      depth: MAX_SEVERITY.eq2[eq2]!,
    },
    {
      lower: lowerEq3Eq6,
      highest: MAX_COMPOSED.eq3eq6[eq3]![eq6]!,
      depth: MAX_SEVERITY.eq3eq6[eq3]![eq6]!,
    },
    {
      lower: scoreOf([3, 1]),
      highest: MAX_COMPOSED.eq4[eq4]!,
      depth: MAX_SEVERITY.eq4[eq4]!,
    },
  ].filter((entry) => entry.lower !== undefined);
  // EQ5 has distance zero by definition; it only counts in the mean.
  const count = classes.length + (scoreOf([4, 1]) === undefined ? 0 : 1);
  if (count === 0) return value;

  const reduction = classes.reduce(
    (sum, { lower, highest, depth }) =>
      sum +
      (value - lower!) *
        severityDistance(metrics, highest) *
        (DEPTH_LCM / depth),
    0,
  );
  const denominator = DEPTH_LCM * count;
  const numerator = value * denominator - reduction;
  const rounded = Math.floor((2 * numerator + denominator) / (2 * denominator));
  return Math.min(100, Math.max(0, rounded));
}

/** FIRST qualitative band (AIVSS 1.0 Section 3.3). */
export function cvssBand(tenths: number): CvssBand {
  if (!Number.isInteger(tenths) || tenths < 0 || tenths > 100)
    throw new RangeError("A score must be 0 to 100 tenths");
  if (tenths === 0) return "None";
  if (tenths < 40) return "Low";
  if (tenths < 70) return "Medium";
  if (tenths < 90) return "High";
  return "Critical";
}
