import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SOURCE_PIN } from "../src/index.js";
import {
  MACROVECTOR_TENTHS,
  MAX_COMPOSED,
  MAX_SEVERITY,
} from "../src/tables.js";
import { PACKAGE, read, readJson } from "./helpers.js";
import type { Json } from "./helpers.js";

/**
 * Change this value only together with a reviewed move to a new upstream
 * version. It covers every version, commit and digest in the pin.
 */
const PIN_SHA256 =
  "466f9f8363c782c1cc63ab1191cbeb9256973ea7f3841461225a366f1f7cc584";

const UPSTREAM = new URL("upstream/", PACKAGE);
const digest = (url: URL) =>
  createHash("sha256").update(readFileSync(url)).digest("hex");

/** The FIRST tables are JavaScript object literals; read them as data. */
function firstTable(file: string): Json {
  const body = read(`upstream/first/${file}`)
    .replace(/\/\/.*$/gm, "")
    .replace(/^\s*\w+\s*=/m, "")
    .replace(/([{,]\s*)(\d+)\s*:/g, '$1"$2":')
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(body) as Json;
}

describe("pinned source", () => {
  it("keeps the pin file unchanged", () => {
    expect(digest(new URL("SOURCE-PIN.json", UPSTREAM))).toBe(PIN_SHA256);
  });

  it("names calculator 1.5.0 and specification 1.0", () => {
    expect(SOURCE_PIN.calculator.version).toBe("1.5.0");
    expect(SOURCE_PIN.specification.version).toBe("1.0");
  });

  it("matches every copied upstream file, and no other file is there", () => {
    const files = readdirSync(UPSTREAM, {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile() && entry.name !== "SOURCE-PIN.json")
      .map((entry) =>
        `${entry.parentPath}/${entry.name}`
          .slice(decodeURIComponent(UPSTREAM.pathname).length)
          .replace(/^\//, ""),
      );
    const actual = Object.fromEntries(
      files.map((file) => [file, digest(new URL(file, UPSTREAM))]),
    );
    expect(actual).toEqual(SOURCE_PIN.vendored_sha256);
  });

  it("uses the pinned MacroVector table", () => {
    const table = readJson<Record<string, number>>(
      "upstream/aivss/cvss_v4_lookup.json",
    );
    expect(MACROVECTOR_TENTHS.size).toBe(Object.keys(table).length);
    for (const [key, value] of Object.entries(table))
      expect(MACROVECTOR_TENTHS.get(key)! / 10).toBe(Number(value));
  });

  it("uses the FIRST highest-severity vectors", () => {
    const table = firstTable("max_composed.js");
    const plain = (list: readonly string[]) =>
      list.map((vector) => `${vector}/`);
    for (const eq of ["eq1", "eq2", "eq4"] as const)
      expect(MAX_COMPOSED[eq].map(plain)).toEqual(Object.values(table[eq]));
    MAX_COMPOSED.eq3eq6.forEach((byEq6, eq3) =>
      byEq6.forEach((list, eq6) =>
        expect(plain(list)).toEqual(table.eq3[eq3][eq6] ?? []),
      ),
    );
  });

  it("uses the FIRST class depths", () => {
    const table = firstTable("max_severity.js");
    for (const eq of ["eq1", "eq2", "eq4"] as const)
      expect(MAX_SEVERITY[eq]).toEqual(Object.values(table[eq]));
    MAX_SEVERITY.eq3eq6.forEach((byEq6, eq3) =>
      byEq6.forEach((depth, eq6) =>
        expect(depth).toBe(table.eq3eq6[eq3][eq6] ?? null),
      ),
    );
  });
});
