import { describe, expect, it } from "vitest";
import corpus from "../corpus.json";
import {
  filterBySearch,
  matchScore,
  normalizeSearchText,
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

describe("punctuation keys, separators, pinyin input", () => {
  it("does not retype a query without letters", () => {
    for (const query of ["'[", "`;", '{"', ".,"]) {
      expect(queryVariants(query)).toEqual([{ text: query, converted: false }]);
    }
  });

  it("normalizes the pinyin keys of the caller", () => {
    for (const key of ["Yin", "yín", " yin "]) {
      expect(matchScore("yinhang", "银行", { pinyin: { [key]: "银" } })).toBe(
        2,
      );
    }
  });

  it("reads pinyin across the spaces of a value", () => {
    expect(matchScore("guge sousuo", "谷歌 搜索")).toBe(2);
  });
});

describe("tiers of a retyped query", () => {
  const items = ["legit", "my git", "gitlab", "git"];

  it("keeps the order of the tiers, four lower than as typed", () => {
    expect(items.map((item) => matchScore("пше", item))).toEqual([7, 6, 5, 4]);
    expect(filterBySearch(items, "пше", (s) => s)).toEqual([
      "git",
      "gitlab",
      "my git",
      "legit",
    ]);
  });

  it("puts a direct match inside a word before an exact retyped one", () => {
    expect(filterBySearch(["git", "опшен"], "пше", (s) => s)).toEqual([
      "опшен",
      "git",
    ]);
  });

  it("keeps the input order for equal retyped scores", () => {
    const equal = ["gitlab", "gitea", "gitbook"];
    expect(filterBySearch(equal, "пше", (s) => s)).toEqual(equal);
    expect(equal.map((item) => matchScore("пше", item))).toEqual([5, 5, 5]);
  });
});

/** The reading of every character of the table, written apart from the table. */
const READINGS =
  "安ān 报bào 布bù 步bù 策cè 场chǎng 程chéng 持chí 出chū 档dàng 登dēng 电diàn 订dìng " +
  "动dòng 队duì 发fā 翻fān 费fèi 份fèn 服fú 歌gē 跟gēn 工gōng 共gòng 谷gǔ 管guǎn " +
  "规guī 果guǒ 行háng 行xíng 合hé 户hù 换huàn 计jì 记jì 件jiàn 监jiān 间jiān 交jiāo " +
  "接jiē 界jiè 究jiū 具jù 决jué 开kāi 靠kào 客kè 可kě 控kòng 空kōng 库kù 劳láo 理lǐ " +
  "力lì 脸liǎn 令lìng 领lǐng 流liú 录lù 密mì 面miàn 命mìng 模mó 目mù 内nèi 能néng " +
  "苹píng 区qū 全quán 任rèn 容róng 入rù 软ruǎn 社shè 身shēn 实shí 室shì 识shí " +
  "市shì 手shǒu 输shū 数shù 书shū 搜sōu 索suǒ 台tái 特tè 体tǐ 同tóng 通tōng " +
  "团tuán 推tuī 维wéi 微wēi 文wén 务wù 习xí 戏xì 享xiǎng 项xiàng 箱xiāng 协xié " +
  "信xìn 性xìng 型xíng 学xué 验yàn 研yán 钥yào 钥yuè 易yì 忆yì 译yì 音yīn 英yīng " +
  "用yòng 邮yóu 游yóu 与yǔ 语yǔ 阅yuè 运yùn 政zhèng 智zhì 支zhī 制zhì 知zhī " +
  "助zhù 转zhuǎn 字zì 子zǐ 踪zōng 组zǔ 作zuò";

/** Character and syllable pairs that are in only one of the two. */
function wrongReadings(table: Readonly<Record<string, string>>): string[] {
  const actual = Object.entries(table).flatMap(([syllable, characters]) =>
    Array.from(characters, (c) => `${c} ${syllable}`),
  );
  const expected = READINGS.split(" ").map(
    (entry) => `${entry.slice(0, 1)} ${normalizeSearchText(entry.slice(1))}`,
  );
  return [
    ...actual.filter((pair) => !expected.includes(pair)),
    ...expected.filter((pair) => !actual.includes(pair)),
  ];
}

describe("readings of the built-in table", () => {
  it("has the expected syllable for every character", () => {
    expect(wrongReadings(PINYIN_TABLE)).toEqual([]);
  });

  it.each([
    ["an", "aa"],
    ["zuo", "zzz"],
    ["zuo", "zu"],
  ])("reports %s written as %s", (right, wrong) => {
    const table: Record<string, string> = { ...PINYIN_TABLE };
    const characters = table[right] ?? "";
    delete table[right];
    table[wrong] = (table[wrong] ?? "") + characters;
    expect(wrongReadings(table)).not.toEqual([]);
  });
});
