import { describe, expect, it } from "vitest";
import corpus from "../corpus.json";
import {
  filterBySearch,
  matchScore,
  PINYIN_TABLE,
  queryVariants,
} from "../src/index";

describe("shared corpus", () => {
  it.each(corpus.cases)(
    "$group: $query / $values -> $match",
    ({ query, values, match }) => {
      expect(matchScore(query, values) !== null).toBe(match);
    },
  );
});

describe("matchScore and filterBySearch", () => {
  it("matches everything for an empty query", () => {
    expect(filterBySearch(["b", "a"], "  ", (s) => s)).toEqual(["b", "a"]);
    expect(queryVariants("")).toEqual([]);
  });

  it("ranks exact, prefix, word start, inside, then retyped queries", () => {
    const items = ["пше-сервис", "legit", "my git", "gitlab", "git"];
    expect(filterBySearch(items, "git", (s) => s)).toEqual([
      "git",
      "gitlab",
      "my git",
      "legit",
      "пше-сервис",
    ]);
  });

  it("takes extra pinyin readings from the caller", () => {
    expect(matchScore("yinhang", "银行")).toBeNull();
    expect(matchScore("yinhang", "银行", { pinyin: { yin: "银" } })).toBe(2);
  });

  it("orders the built-in table as the ICU pinyin collation does", () => {
    const { compare } = new Intl.Collator("zh-Hans-u-co-pinyin");
    // A character with two readings has one place in the collation.
    const all = Object.values(PINYIN_TABLE).join("");
    const rows = Object.entries(PINYIN_TABLE).flatMap(([syllable, chars]) =>
      Array.from(chars)
        .filter((c) => all.indexOf(c) === all.lastIndexOf(c))
        .map((c) => ({ syllable, c })),
    );
    const sorted = [...rows].sort((a, b) => compare(a.c, b.c));
    const misplaced = sorted.filter(
      (row, i) => i > 0 && row.syllable < (sorted[i - 1]?.syllable ?? ""),
    );
    expect(rows.length).toBeGreaterThan(100);
    expect(misplaced).toEqual([]);
  });
});
