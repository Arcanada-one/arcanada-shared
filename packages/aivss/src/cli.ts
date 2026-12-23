#!/usr/bin/env node
/** arcanada-aivss <evidence.json>: print the result, or refuse with exit 2. */
import { readFile } from "node:fs/promises";
import { assessJson } from "./assess.js";
import { canonicalJson } from "./canonical.js";
import { EvidenceRefused } from "./errors.js";

const [file, ...rest] = process.argv.slice(2);
if (file === undefined || rest.length > 0) {
  process.stderr.write("Usage: arcanada-aivss <evidence.json>\n");
  process.exitCode = 1;
} else {
  try {
    const result = assessJson(await readFile(file));
    process.stdout.write(`${canonicalJson(result, 2)}\n`);
  } catch (error) {
    if (error instanceof EvidenceRefused) {
      const refused = { refused: true, issues: error.issues };
      process.stderr.write(`${canonicalJson(refused, 2)}\n`);
      process.exitCode = 2;
    } else {
      process.stderr.write(
        `Cannot assess the file: ${error instanceof Error ? error.message : "unknown error"}\n`,
      );
      process.exitCode = 1;
    }
  }
}
