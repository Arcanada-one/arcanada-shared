import { describe, expect, it } from "vitest";
import { assessJson, canonicalJson } from "../src/index.js";
import { read } from "./helpers.js";

describe("the documented example", () => {
  it("gives the documented result, byte for byte", () => {
    const evidence = new TextEncoder().encode(
      read("examples/asi07.evidence.json"),
    );
    expect(`${canonicalJson(assessJson(evidence), 2)}\n`).toBe(
      read("examples/asi07.result.json"),
    );
  });
});
