import { describe, expect, it } from "vitest";
import corpus from "../corpus.json";
import {
  filterBySearch,
  matchScore,
  MAX_NAME_LENGTH,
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

describe("digit separators, trailing separators, live typing", () => {
  it("never joins digits over a separator", () => {
    for (const [query, value] of [
      ["1.25", "125"],
      ["1-25", "125"],
      ["1_25", "125"],
      ["12 50", "1250"],
      ["2026-12-26", "20261226"],
      ["v1.25", "v125"],
      ["125", "1.25"],
      ["1.", "125"],
      ["v1.", "v125"],
    ] as const) {
      expect(matchScore(query, value)).toBeNull();
    }
    expect(matchScore("my v1.2", "my-v1.2")).toBe(2);
    expect(matchScore("1.25", "1-25")).toBe(2);
  });

  it("ignores a trailing separator after text while keeping a leading one", () => {
    expect(matchScore("node.", "node.js")).toBe(1);
    expect(matchScore("node.", "NodeJS")).toBe(2);
    expect(matchScore("e-", "e-mail")).toBe(1);
    expect(matchScore("e-", "Email")).toBe(2);
    expect(matchScore("git.", "GitHub")).toBe(2);
    expect(matchScore(".git", "GitHub")).toBeNull();
    expect(matchScore(".", "ю")).toBeNull();
    expect(matchScore("...", "ююю")).toBeNull();
  });

  it("keeps live typing active for a last run while blocking letter-sharing misses", () => {
    expect(matchScore("git h", "GitHub")).toBe(2);
    expect(matchScore("e-m", "Email")).toBe(2);
    expect(matchScore("node.j", "NodeJS")).toBe(2);
    expect(matchScore("x.c", "Xcom")).toBe(2);
    for (const value of [
      "alphabet",
      "abstract",
      "cab",
      "abacus",
      "abc",
      "abc de",
      "abcde",
    ]) {
      expect(matchScore("a b c", value)).toBeNull();
    }
    expect(matchScore("new s", "News")).toBeNull();
    expect(matchScore("a.b", "ab cd")).toBeNull();
    expect(matchScore("a b", "about")).toBeNull();
    expect(matchScore("a-b-c", "abc de")).toBeNull();
    expect(matchScore("a.b.c", "abc de")).toBeNull();
  });
});

function bestGrowthRatio(runN: () => void, run4N: () => void): number {
  runN();
  run4N();
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    runN();
    const dtN = performance.now() - t0;
    const t1 = performance.now();
    run4N();
    const dt4N = performance.now() - t1;
    const ratio = dt4N / Math.max(dtN, 0.5);
    if (ratio < best) best = ratio;
  }
  return best;
}

describe("translated separators and typographic normalization", () => {
  it("blocks translated separators unless the typed query holds one", () => {
    for (const [query, value] of [
      ["лю", "Kafka"],
      ["сю", "Chrome"],
      ["люк", "Kraken"],
      ["дюна", "Lyft"],
      ["ию", "Bitbucket"],
      ["сюр", "Chrome"],
      ["e-", "Услуги"],
      ["t-", "Ёлка"],
      ["тщвуюоы", "NodeJS"],
    ] as const) {
      expect(matchScore(query, value)).toBeNull();
    }
    expect(matchScore("тщвуюоы", "Node.js")).toBe(4);
    expect(matchScore("пше рги", "GitHub")).toBe(6);
    expect(matchScore("1с", "1C:Enterprise")).toBe(5);
  });

  it("normalizes typographic apostrophes, hyphens, invisibles, and Cyrillic acute", () => {
    expect(matchScore("o'neill", "O’Neill")).toBe(0);
    expect(matchScore("O’Neill", "o'neill")).toBe(0);
    expect(matchScore("oʼneill", "O’Neill")).toBe(0);
    expect(matchScore("l'oreal", "L’Oréal")).toBe(0);
    expect(matchScore("o'neill", "ONeill")).toBeNull();
    expect(matchScore("wifi", "Wi\u2011Fi")).toBe(2);
    expect(matchScore("wi-fi", "Wi\u2011Fi")).toBe(0);
    expect(matchScore("wifi", "Wi–Fi")).toBe(2);
    expect(matchScore("wifi", "Wi—Fi")).toBe(2);
    expect(matchScore("wifi", "Wi\u2015Fi")).toBe(2);
    expect(matchScore("1\u201325", "125")).toBeNull();
    expect(matchScore("gitlab", "Git\u00adLab")).toBe(0);
    expect(matchScore("zoominfo", "Zoom\u200bInfo")).toBe(0);
    expect(matchScore("москва", "Мо\u0301сква")).toBe(0);
    expect(matchScore("Мо\u0301сква", "москва")).toBe(0);
    expect(matchScore("и\u0306од", "йод")).toBe(0);
  });
});

describe("query length limit and bounded work", () => {
  it("cuts queries longer than 200 signs to 200", () => {
    const q200 = "a".repeat(200);
    const variants = queryVariants(`${q200}bcde`);
    expect(variants[0]).toEqual({ text: q200, converted: false });
    expect(variants[1]).toEqual({ text: "ф".repeat(200), converted: true });
    expect(matchScore(`${q200}bcde`, q200)).toBe(0);
    expect(matchScore("a".repeat(199) + "!", q200)).toBeNull();
    const emoji = "\u{1F600}";
    const emojiVariants = queryVariants(emoji.repeat(205));
    expect(Array.from(emojiVariants[0]?.text ?? "").length).toBe(200);
  });

  it("cuts raw input before normalization without splitting a surrogate pair", () => {
    expect(queryVariants(`${" ".repeat(999)}\u{1F600}`)).toEqual([]);
    const astral = queryVariants(`a${"\u{1F600}".repeat(600)}`);
    expect(Array.from(astral[0]?.text ?? "").length).toBe(200);
    expect(astral[0]?.text).not.toMatch(
      /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/,
    );

    const comb8k = `a${"\u0315\u0300".repeat(4000)}`;
    const comb32k = `a${"\u0315\u0300".repeat(16000)}`;
    expect(matchScore(comb32k, "a")).toBe(0);
    expect(matchScore(comb32k, "x")).toBeNull();
    expect(
      bestGrowthRatio(
        () => matchScore(comb8k, "x"),
        () => matchScore(comb32k, "x"),
      ),
    ).toBeLessThan(8);
  });

  it("handles 7,000-sign queries without overflowing the stack", () => {
    const long = "a".repeat(7000);
    expect(matchScore(long, "b")).toBeNull();
    expect(matchScore(long, long)).toBe(1);
    expect(matchScore(`${long}!`, "b")).toBeNull();
  });

  it("scales cleanly for overlapping caller pinyin and many-word values", () => {
    const opts = { pinyin: { a: "安", aa: "安" } };
    expect(matchScore(`${"a".repeat(24)}b`, "安".repeat(24), opts)).toBeNull();
    expect(matchScore("guge", "aa ".repeat(1600))).toBeNull();

    const q7 = `${"a".repeat(7)}b`;
    const v7 = "安".repeat(7);
    const q28 = `${"a".repeat(28)}b`;
    const v28 = "安".repeat(28);
    expect(
      bestGrowthRatio(
        () => {
          for (let i = 0; i < 10; i++) matchScore(q7, v7, opts);
        },
        () => {
          for (let i = 0; i < 10; i++) matchScore(q28, v28, opts);
        },
      ),
    ).toBeLessThan(20);

    const words1600 = "aa ".repeat(1600);
    const words6400 = "aa ".repeat(6400);
    expect(
      bestGrowthRatio(
        () => {
          for (let i = 0; i < 4; i++) matchScore("guge", words1600);
        },
        () => {
          for (let i = 0; i < 4; i++) matchScore("guge", words6400);
        },
      ),
    ).toBeLessThan(12);
  });
});

describe("name punctuation, leading separators, slash-dot, apostrophe, and name limit", () => {
  it("treats , : / « » & between words in a name as separators", () => {
    expect(matchScore("hello world", "Hello, World")).toBe(2);
    expect(matchScore("привет мир", "Привет, мир")).toBe(2);
    expect(matchScore("ооо рога", "ООО «Рога»")).toBe(2);
    expect(matchScore("1c enterprise", "1C:Enterprise")).toBe(2);
    expect(matchScore("tcp ip", "TCP/IP")).toBe(2);
    expect(matchScore("drag drop", "Drag & Drop")).toBe(2);
    expect(matchScore("cicd", "CI/CD")).toBe(2);
    expect(matchScore("125", "1,25")).toBeNull();
    expect(matchScore("125", "1/25")).toBeNull();
    expect(matchScore("125", "1:25")).toBeNull();
    expect(matchScore("ab", "a,b")).toBeNull();
    expect(matchScore("a b", "a+b")).toBeNull();
    expect(matchScore("hello, world", "Hello World")).toBeNull();
  });

  it("applies separator matching to queries starting with . - _ and maps / to . on RU layout", () => {
    expect(matchScore(".netcore", ".NET Core")).toBe(2);
    expect(matchScore(".net-core", ".NET Core")).toBe(2);
    expect(matchScore(".env.local", ".env-local")).toBe(2);
    expect(matchScore(".gitignore", ".git-ignore")).toBe(2);
    expect(matchScore(".git-hub", ".git hub")).toBe(2);
    expect(matchScore("-testone", "-test-one")).toBe(2);
    expect(matchScore("_initdb", "_init_db")).toBe(2);
    expect(matchScore(".netcore", "NET Core")).toBeNull();
    expect(matchScore("-testone", "test-one")).toBeNull();
    expect(matchScore("_initdb", "init_db")).toBeNull();
    expect(matchScore(".a b", ".ab")).toBeNull();
    expect(matchScore(".1.25", ".125")).toBeNull();

    expect(matchScore("zyltrc/lbcr", "Яндекс.Диск")).toBe(4);
    expect(matchScore("ljv/he", "Дом.ру")).toBe(4);
    expect(matchScore("/", ".")).toBeNull();
    expect(matchScore("a/", "ф.")).toBeNull();
    expect(matchScore("1/2", "1.2")).toBeNull();
  });

  it("matches names with an apostrophe when omitted from the query", () => {
    expect(matchScore("mcdonalds", "McDonald’s")).toBe(2);
    expect(matchScore("mcdonalds", "McDonald's")).toBe(2);
    expect(matchScore("loreal", "L’Oréal")).toBe(2);
    expect(matchScore("loreal", "L'Oreal")).toBe(2);
    expect(matchScore("o'neill", "ONeill")).toBeNull();
    expect(matchScore("ab", "a'b")).toBeNull();
    expect(matchScore("125", "1'25")).toBeNull();
    expect(matchScore("mc'd", "McDonald's")).toBeNull();
  });

  it("bounds raw name input before normalization and keeps pathological long-name runtime bounded", () => {
    expect(MAX_NAME_LENGTH).toBeGreaterThan(200);
    expect(matchScore("a", `${" ".repeat(2500)}a`)).toBeNull();

    const comb16k = `a${"\u0315\u0300".repeat(8000)}`;
    const comb64k = `a${"\u0315\u0300".repeat(32000)}`;
    const t0 = performance.now();
    expect(matchScore("x", comb64k)).toBeNull();
    const combMs = performance.now() - t0;
    expect(combMs).toBeLessThan(50);
    expect(
      bestGrowthRatio(
        () => matchScore("x", comb16k),
        () => matchScore("x", comb64k),
      ),
    ).toBeLessThan(8);

    const han16k = "歌".repeat(16000);
    const han64k = "歌".repeat(64000);
    const longPinyinQuery = `${"ge".repeat(99)}gx`;
    const t1 = performance.now();
    expect(matchScore(longPinyinQuery, han64k)).toBeNull();
    const hanMs = performance.now() - t1;
    expect(hanMs).toBeLessThan(100);
    expect(
      bestGrowthRatio(
        () => matchScore(longPinyinQuery, han16k),
        () => matchScore(longPinyinQuery, han64k),
      ),
    ).toBeLessThan(8);
  });
});
