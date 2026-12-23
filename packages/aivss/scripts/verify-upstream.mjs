/**
 * Compare local copies of the upstream sources with SOURCE-PIN.json, then score
 * the pinned CVSS test vectors. Reads files only: it downloads nothing and runs
 * no upstream code. Needs a build (`pnpm build`).
 *
 * node scripts/verify-upstream.mjs --source <repository> [--vectors <folder>]
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { cvssScoreTenths, parseCvssVector, SOURCE_PIN } from "../dist/index.js";

const { values } = parseArgs({
  options: { source: { type: "string" }, vectors: { type: "string" } },
});
if (!values.source) throw new Error("--source is required");

let failed = false;
const report = (name, actual, expected) => {
  const ok = actual === expected;
  if (!ok) failed = true;
  console.log(`${ok ? "ok  " : "FAIL"} ${name} ${actual}`);
};

const sha256 = async (path) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");

const gitObject = (type, body) =>
  createHash("sha1").update(`${type} ${body.length}\0`).update(body).digest();

/** Git tree id of a folder that holds only regular files and folders. */
async function gitTree(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const sortKey = (entry) => entry.name + (entry.isDirectory() ? "/" : "");
  entries.sort((a, b) =>
    Buffer.compare(Buffer.from(sortKey(a)), Buffer.from(sortKey(b))),
  );
  const parts = [];
  for (const entry of entries) {
    const path = join(folder, entry.name);
    const [mode, id] = entry.isDirectory()
      ? ["40000", await gitTree(path)]
      : ["100644", gitObject("blob", await readFile(path))];
    parts.push(Buffer.from(`${mode} ${entry.name}\0`), id);
  }
  return gitObject("tree", Buffer.concat(parts));
}

const { calculator, specification, cvss_test_vectors: vectors } = SOURCE_PIN;
report(
  calculator.source_path,
  (await gitTree(join(values.source, calculator.source_path))).toString("hex"),
  calculator.source_git_tree,
);
report(
  "published bundle",
  await sha256(join(values.source, "calculator/py/aivss_calc.zip")),
  calculator.published_bundle_sha256,
);
report(
  "specification",
  await sha256(join(values.source, specification.repository_path)),
  specification.sha256,
);

/** The vector files do not keep the metric order that a CVSS vector needs. */
const ORDER =
  "AV AC AT PR UI VC VI VA SC SI SA E CR IR AR MAV MAC MAT MPR MUI MVC MVI MVA MSC MSI MSA S AU R V RE U".split(
    " ",
  );
const inOrder = (vector) => {
  const [prefix, ...metrics] = vector.split("/");
  const index = (metric) => ORDER.indexOf(metric.split(":")[0]);
  return [prefix, ...metrics.sort((a, b) => index(a) - index(b))].join("/");
};

if (values.vectors) {
  for (const [name, digest] of Object.entries(vectors.sha256)) {
    const path = join(values.vectors, name);
    report(name, await sha256(path), digest);
    let count = 0;
    const different = [];
    for await (const line of createInterface({
      input: createReadStream(path),
    })) {
      if (line.trim() === "") continue;
      const match = /^(CVSS:4\.0\S+) - \(?(\d+\.\d)/.exec(line);
      if (!match) throw new Error(`${name}: cannot read a line`);
      count += 1;
      const score = cvssScoreTenths(parseCvssVector(inOrder(match[1]))) / 10;
      if (score !== Number(match[2])) different.push([line, score]);
    }
    report(`${name} differences in ${count}`, different.length, 0);
    for (const item of different.slice(0, 5)) console.log("     ", ...item);
  }
}
process.exitCode = failed ? 1 : 0;
