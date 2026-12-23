import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PACKAGE, read } from "./helpers.js";

/** Everything the calculation may import. None of these opens a connection. */
const ALLOWED = [
  "@arcanada/access-contracts",
  "node:crypto",
  "node:fs/promises",
  "zod",
];

describe("no network", () => {
  const files = readdirSync(new URL("src/", PACKAGE));

  it("imports only known modules", () => {
    const found = files.flatMap((file) =>
      [...read(`src/${file}`).matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)]
        .map((match) => match[1]!)
        .filter((name) => !name.startsWith(".")),
    );
    expect([...new Set(found)].sort()).toEqual(ALLOWED);
  });

  it("reads files only in the command line tool", () => {
    const readers = files.filter((file) =>
      read(`src/${file}`).includes("node:fs"),
    );
    expect(readers).toEqual(["cli.ts"]);
  });

  it("uses no network, clock or random call", () => {
    for (const file of files)
      expect(read(`src/${file}`), file).not.toMatch(
        /\b(fetch|WebSocket|XMLHttpRequest)\b|Date\.now|new Date\(\)|Math\.random/,
      );
  });
});
