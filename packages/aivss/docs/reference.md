# AIVSS evidence and local calculation: reference

This page describes evidence format 1.0.0 and result format 1.0.0. AIVSS is the
OWASP severity system for weaknesses in AI agents. It keeps the CVSS v4.0 score
unchanged and adds five agentic metrics.

## Sources

All exact values are in [`SOURCE-PIN.json`](../upstream/SOURCE-PIN.json).

| Source               | Version | Pinned by                                                             |
| -------------------- | ------- | --------------------------------------------------------------------- |
| AIVSS specification  | 1.0     | SHA-256 of the PDF dated 22 December 2026                             |
| Reference calculator | 1.5.0   | Commit, Git tree of `calculator-source`, SHA-256 of the online bundle |
| CVSS v4.0 method     | FIRST   | Commit                                                                |

The calculator source still names the specification text of 19 December 2026. The
published PDF is dated 22 December 2026. The pin records the published PDF.

Two checks protect the pin:

- `pnpm test` fails when the pin file or a copied upstream file changes.
- `node scripts/verify-upstream.mjs --source <repository> --vectors <folder>`
  compares local copies of the upstream sources with the pin and scores the CVSS
  test vectors of `cvss` 3.6. It downloads nothing and runs no upstream code.

## Command

```text
arcanada-aivss <evidence.json>
```

| Exit code | Meaning                                                    |
| --------- | ---------------------------------------------------------- |
| 0         | The result is on standard output                           |
| 1         | Wrong use, or the file cannot be read                      |
| 2         | The evidence is refused; the reasons are on standard error |

In code, `assessJson(bytes)` and `assess(value)` return the result or throw
`EvidenceRefused` with a list of `{ path, code, message }`.

## Evidence file

One file describes one finding and all its exploit paths. The JSON Schema is
[`aivss-evidence-v1.schema.json`](../schema/aivss-evidence-v1.schema.json). It
covers names, types and ranges. The rules between fields, listed below, are only
in the code.

| Field                | Content                                                  |
| -------------------- | -------------------------------------------------------- |
| `format`             | `arcanada.aivss-evidence`                                |
| `format_version`     | `1.0.0`                                                  |
| `finding_id`         | Identifier of the finding                                |
| `assessment_version` | 1 for the first assessment, then 2, 3 and so on          |
| `paths`              | At least one path; one path is one coherent attack route |

Each path uses the field names of the official input schema. A test checks the ten
examples below against that schema. The official calculator itself is not run.

| Path field                             | Content                                                            |
| -------------------------------------- | ------------------------------------------------------------------ |
| `finding_id`, `path_id`                | Same finding; a path identifier used once                          |
| `risk_category`                        | `ASI01` to `ASI10`, or `MAESTRO-EXTENDED` with `taxonomy_metadata` |
| `agentic_applicability`                | Both criteria must be true (Section 3.4), with reasons             |
| `cvss_vector`                          | CVSS v4.0 vector, metrics in the official order                    |
| `aivss_vector`                         | `AIVSS:1.0` with LC, CP, AP, RH and ES                             |
| `metric_evidence`                      | A reason and references for each of the five metrics               |
| `evidence`                             | Answers to the exploitation ladder (Section 7.1)                   |
| `exploit_maturity_unresolved`          | True when threat information cannot be resolved                    |
| `reassess_by`                          | Date; required when a metric is X                                  |
| `assessed_system`                      | Name and version of agent, model and harness; both configurations  |
| `lifecycle`                            | Stage and human approval of the automation                         |
| `provenance`                           | Assessor, tool, versions, time, and human confirmation             |
| `cve_id`, `title`, `summary`           | Optional                                                           |
| `include_decision`, `include_priority` | Always false: these parts are outside this format                  |

### Missing facts

The calculation never fills in a missing fact.

- Write metric value `X` when the evidence is not enough.
- Write `unknown` for a system value that is not available.
- Write `null` for a reward hacking fact that is not known.
- A missing field is refused.

### Rules between fields

| Code                    | Refused when                                                                     |
| ----------------------- | -------------------------------------------------------------------------------- |
| `JSON`                  | The file is not strict UTF-8 JSON, repeats a key, or is larger than 65,532 bytes |
| `SCHEMA`                | A field is missing, unknown, of the wrong type, or out of range                  |
| `CVSS_VECTOR`           | The CVSS vector is incomplete, repeated, out of order, or has an illegal value   |
| `E_CONFLICT`            | The vector states another E than the exploitation evidence gives                 |
| `LADDER_INCOMPLETE`     | An exploitation question has no answer and the unresolved flag is false          |
| `LADDER_SOURCE`         | Reported exploitation has no source, or a source has no report                   |
| `CVE_REQUIRED`          | KEV, Vulnrichment or EPSS is used without a CVE                                  |
| `EPSS_DATE`             | `epss` and `epss_date` are not both present                                      |
| `RH_NOT_SUPPORTED`      | The reward hacking facts give another RH value                                   |
| `RH_*` (other)          | The reward hacking record is incomplete, contradictory, or for another version   |
| `REASSESS_BY`           | A metric is X and there is no date                                               |
| `SIGNATURE`             | A confirmation flag and its name and time do not agree                           |
| `MODEL_ASSIGNED`        | The assessor kind is `llm_assisted` but `model_assigned` is false                |
| `TAXONOMY`              | `taxonomy_metadata` and `MAESTRO-EXTENDED` do not occur together                 |
| `FINDING_ID`, `PATH_ID` | A path belongs to another finding, or repeats a path identifier                  |
| `SECRET`, `URL`         | Text looks like a secret, or a URL has user information, a query or a fragment   |

The secret check knows common patterns only. A file that passes can still hold a
secret. A refusal names the place and does not repeat the value.

## Calculation

1. The exploitation evidence sets E. The first positive answer wins: KEV,
   Vulnrichment, reported, observed (E:A), then public proof of concept (E:P). No
   positive answer gives E:U, or E:X when the unresolved flag is true. EPSS never
   sets E.
2. `cvss_score` follows the FIRST method. The code uses exact fractions and
   rounds to one decimal place, half up.
3. LC, CP, AP and RH give the Effect Class (Section 6.6). For X, the result also
   has the lowest and highest possible class (Section 6.9).
4. Table 12 gives AIVSS. For A1 and A2 it is the higher of the table cell and
   `cvss_score`. For A0 and AX it is `cvss_score`.
5. Table 11 gives AIVSS U. U is information only. ES changes U and nothing else in
   the scores; ES:X also marks the evidence as incomplete.
6. The finding gets the highest `aivss_max` of its paths. A tie goes to the higher
   `cvss_score`, then to the first `path_id`. All tied paths are listed.

Only the standard Table 12 is supported. A domain profile is refused.

## Result

The result has sorted keys and no clock value, so the same evidence gives the same
bytes. The order of keys and spaces in the evidence has no effect.

| Field                               | Content                                                   |
| ----------------------------------- | --------------------------------------------------------- |
| `source`                            | Pinned versions and digests                               |
| `evidence_sha256`                   | Digest of the evidence with sorted keys                   |
| `finding_aivss_max`                 | Highest value of the finding                              |
| `selected_path_id`, `tied_path_ids` | The path that gives it, and all paths with the same value |
| `paths[].cvss`                      | Vector, score, band and label of the assessed groups      |
| `paths[].agentic`                   | Metrics, class, class range and X metrics                 |
| `paths[].aivss_u`                   | U, or only its range                                      |
| `paths[].aivss`                     | Value, range, table cell, rule and boundary value         |
| `paths[].assessed_system`           | Names and versions; configurations only as digests        |
| `grants_authority`                  | Always false                                              |
| `not_computed`                      | Parts of the official report that are not here            |

Reasons, titles, summaries and configurations are not copied into the result.
References, assessor names and `tool` are copied.

### Not computed

- `lifecycle_gate`: whether a release may go on. A person or another system
  decides that.
- `ssvc_bod_timeline`: the remediation time (Conformance Level 2).
- `aivss_p_priority`: an experiment that is not part of the specification.

This result is therefore not a full official AIVSS report.

## Official examples

The tests calculate all ten official ASI examples and compare them with Table 15
and with the official result file. The official inputs do not fit this format
unchanged. The tests remove the remediation time fields and add the exploitation
answers that the official files leave out, as false. Vectors, reasons and
references stay as published.

## Example

[`asi07.evidence.json`](../examples/asi07.evidence.json) has two synthetic paths
that differ only in AP. The
[result](../examples/asi07.result.json) is:

| Path              | CVSS-BT | Class | AIVSS |
| ----------------- | ------- | ----- | ----- |
| 1, AP:L lateral   | 7.1     | A2    | 9.5   |
| 2, AP:C contained | 7.1     | A1    | 8.7   |

Path 1 is the published ASI07 example. Path 2 is not a published example; its
value follows from Section 6.6 and Table 12.
