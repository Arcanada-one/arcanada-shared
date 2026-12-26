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

- Text is compared after NFKC, lower case, ё -> е, removal of diacritics on
  Latin letters and collapsing of spaces.
- The query as typed matches anywhere in a value, from one character on.
  Punctuation counts: `c++` does not match `C`.
- From three characters on, a name may differ from the query in separators at the
  start of a word: spaces, hyphens, underscores and dots of a value are ignored,
  and in the query only a space, hyphen or underscore between two letters or
  digits is ignored, never a dot or a sign at either end (`email` finds `E-mail`,
  `e-mail` finds `Email`, `.git` does not find `GitHub`). The same rule lets
  `a-b-c` and `a b c` find `abc de`.
- The query is retyped on the other layout only when all its letters are Latin,
  or all Cyrillic. A query without letters is retyped when all its signs are
  letter keys of the EN layout (`'[` finds `эх`), unless it is one sign repeated
  or one of `[]`, `{}`, `<>`, `,.`. The retyped form needs two characters to
  match the start of a word and three to match inside one, and ranks after every
  direct match.
- Pinyin is read from the query as typed, never from the retyped form.
- Pinyin needs two Latin letters and starts at a syllable: `ge` finds 谷歌,
  `uge` does not. Tone marks and spaces are optional, in the query and in the
  value.

## Pinyin coverage

The built-in table holds 132 characters, those of the category labels of the
laboratory site and of the provider names of the Auth picker:

安报布步策场程持出档登电订动队发翻费份服歌跟工共谷管规果行合户换计记件监间交接界究具决开靠客可控空库劳理力脸令领流录密面命模目内能苹区全任容入软社身实室识市手输数书搜索台特体同通团推维微文务习戏享项箱协信性型学验研钥易忆译音英用邮游与语阅运政智支制知助转字子踪组作

行 has two readings (hang, xing); every other character has the one reading
that occurs in the source files. A character outside this list is matched only
as written: it gets no pinyin, and a pinyin query does not run across it. For
such text, pass the pinyin as an alias among the values, or extend the table:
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
