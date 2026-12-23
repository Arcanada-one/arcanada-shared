export interface Issue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

/** The evidence was refused. No score exists for refused evidence. */
export class EvidenceRefused extends Error {
  readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[]) {
    super(
      `AIVSS evidence refused: ${issues
        .map(({ path, code, message }) => `${path || "$"} ${code}: ${message}`)
        .join("; ")}`,
    );
    this.name = "EvidenceRefused";
    this.issues = issues;
  }
}

export function refuse(path: string, code: string, message: string): never {
  throw new EvidenceRefused([{ path, code, message }]);
}
