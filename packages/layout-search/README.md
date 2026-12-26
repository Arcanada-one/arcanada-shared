# `@arcanada/layout-search`

The matcher behind a live filter input: substring search that still finds the
item when the query was typed with the wrong keyboard layout (US QWERTY and
RU ЙЦУКЕН, both directions) or in pinyin. No runtime dependencies.

## Usage

```ts
// reuse: @arcanada/layout-search
import { filterBySearch } from "@arcanada/layout-search";

filterBySearch(providers, "пщщпду", (p) => [p.name, ...p.aliases]);
```

`matchScore(query, values, options?)` returns a number (lower is better) or
`null`. `queryVariants`, `normalizeSearchText`, `EN_TO_RU`, `RU_TO_EN` and
`PINYIN_TABLE` are exported too. Localized names and aliases are data of the
caller: pass them among the values.

## Rules

- Text is compared after NFKC, lower case, ё -> е, removal of soft hyphens
  (`U+00AD`) and zero-width spaces (`U+200B`), unifying typographic apostrophes
  (`'`, `’`, `ʼ`) to `'` and hyphens (`U+2010`–`U+2015`) to `-`, removal of
  combining acute accents (`U+0301`) on Cyrillic letters and diacritics on
  Latin letters, and collapsing of spaces (`o'neill` finds `O’Neill`, `wifi`
  finds `Wi‑Fi` and `Wi–Fi` under the hyphen rules, `москва` finds `Мо́сква`).
- The query as typed matches anywhere in a value, from one character on.
  Punctuation counts: `c++` does not match `C`.
- Separator-tolerant matching applies at the start of a word for spaces,
  hyphens, underscores and dots; in a value, `,`, `:`, `/`, `«`, `»`, `&`, and
  `'` also separate words (`hello world` finds `Hello, World`, `1c enterprise`
  finds `1C:Enterprise`, `tcp ip` finds `TCP/IP`, `mcdonalds` finds `McDonald’s`,
  while `o'neill` does not find `ONeill`):
  - Digits never join over a separator in either direction (`1.25`, `1-25`,
    `2026-12-26`, and `v1.25` do not match `125`, `20261226`, or `v125`; `125`
    does not match `1.25`; `my v1.2` still matches `my-v1.2`).
  - A trailing separator after word text is ignored (`node.` finds `NodeJS`,
    `e-` finds `Email`, `git.` finds `GitHub`), except when ignoring it would
    join two digits (`1.` does not find `125`). A leading separator stays
    required (`.git` does not find `GitHub`, `.` does not find `ю`), and when
    present, separator-tolerant matching applies after it (`.netcore` finds
    `.NET Core`, `.env.local` finds `.env-local`).
  - From three non-separator characters on, the name may have extra separators
    between non-digit characters (`email` finds `E-mail`, `vkid` finds `VK ID`).
  - An internal separator between two word runs may be omitted when both runs
    have two characters or more for a space (`git hub` finds `GitHub`), or at
    least one does for `-`, `_`, or `.` (`node.js` finds `NodeJS`, `x.com`
    finds `Xcom`, `e-mail` finds `Email`). When the last run of the query is a
    single character still being typed, it may also match as the beginning of a
    longer word run (`git h` finds `GitHub`, `e-m` finds `Email`, `node.j`
    finds `NodeJS`), while `new s` does not find `News`, `a.b` does not find
    `ab cd`, and `a b c`, `a-b-c`, `a.b.c` do not find `abc de` or words that
    only share letters. Several separators in a row that include a space count
    as a space.
- The query is retyped on the other layout only when all its letters are Latin,
  or all Cyrillic, and the translated form holds at least two letters or digits
  (so `лю` does not find `Kafka`, `сю` does not find `Chrome`, `e-` does not
  find `Услуги`, and `t-` does not find `Ёлка`). On EN -> RU, `/` maps to `.`
  (`zyltrc/lbcr` finds `Яндекс.Диск`). The retyped form needs two
  characters to match the start of a word and three to match inside one, and
  ranks after every direct match.
- Separator-tolerant matching is built for a retyped query only when the typed
  text itself holds a space, dot, underscore or hyphen (so `люк` does not find
  `Kraken` and `дюна` does not find `Lyft`). Trade-off: `тщвуюоы` still finds
  `Node.js`, but no longer `NodeJS`.
- Pinyin is read from the query as typed, never from the retyped form.
- Pinyin needs two Latin letters and starts at a syllable: `ge` finds 谷歌,
  `uge` does not. Tone marks and spaces are optional. Pinyin runs over a space
  of the value only from the start of a word: `gugesousuo` finds `谷歌 搜索`,
  `gesou` does not.

## Limits

- Raw query input is cut to 1,000 UTF-16 code units (without splitting a
  surrogate pair) before normalization, and then cut to 200 signs (Unicode code
  points, `MAX_QUERY_LENGTH`). Raw value input is cut to 2,000 UTF-16 code
  units before normalization, and then cut to 500 signs (`MAX_NAME_LENGTH`).
  Separator matching runs without compiling a `RegExp` from query text.
- A query without letters is never retyped, so a word typed on the punctuation
  keys alone is not found: `'[` does not find `эх`.
- Not supported: special letters that do not fold under NFKC/NFD (`ß`, `ø`,
  `ł`), typing errors, transliteration (`yandex` does not find `Яндекс`), and
  telephone numbers.
- `package.json` keeps `"private": true` for now; npm publishing is handled in
  a separate release task.

## Pinyin coverage

The built-in table holds 132 characters, those of the category labels of the
laboratory site and of the provider names of the Auth picker:

安报布步策场程持出档登电订动队发翻费份服歌跟工共谷管规果行合户换计记件监间交接界究具决开靠客可控空库劳理力脸令领流录密面命模目内能苹区全任容入软社身实室识市手输数书搜索台特体同通团推维微文务习戏享项箱协信性型学验研钥易忆译音英用邮游与语阅运政智支制知助转字子踪组作

行 has two readings (hang, xing) and so has 钥 (yao, yue); every other character
has the one reading that occurs in the source files. A character outside this
list is matched only as written: it gets no pinyin, and a pinyin query does not
run across it. For such text, pass the pinyin as an alias among the values, or extend the table:
`matchScore("yinhang", "银行", { pinyin: { yin: "银" } })`.

This is not pinyin search over arbitrary Chinese text. Pinyin initials are not
matched.

The table was collected from Chinese labels and provider names of the
laboratory's own products. No third-party table is included.

## Test corpus

`corpus.json` (also `@arcanada/layout-search/corpus.json`) is plain data for any
implementation, such as an inline script:
`{ "cases": [{ "group", "query", "values": [], "match": true }] }`. A case
passes when "some value matches the query" equals `match`. The groups `pinyin`
and `no-false-hit-pinyin` assume the built-in table; an implementation that
works from aliases only will not pass them.

## License

MIT.
