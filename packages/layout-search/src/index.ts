import { PINYIN_TABLE } from "./pinyin";

export { PINYIN_TABLE };

/** US QWERTY key -> the character of the same key on the RU ЙЦУКЕН layout. */
export const EN_TO_RU: Readonly<Record<string, string>> = pairKeys(
  "`qwertyuiop[]asdfghjkl;'zxcvbnm,.",
  "ёйцукенгшщзхъфывапролджэячсмитьбю",
);
/** The reverse direction. */
export const RU_TO_EN: Readonly<Record<string, string>> = pairKeys(
  "ёйцукенгшщзхъфывапролджэячсмитьбю",
  "`qwertyuiop[]asdfghjkl;'zxcvbnm,.",
);
// The same keys with Shift held, where they are punctuation on the EN layout.
const SHIFTED: Readonly<Record<string, string>> = pairKeys(
  '~{}:"<>',
  "ёхъжэбю",
);

function pairKeys(from: string, to: string): Record<string, string> {
  const target = Array.from(to);
  return Object.fromEntries(
    Array.from(from, (key, i) => [key, target[i] as string]),
  );
}

export interface QueryVariant {
  readonly text: string;
  /** True when the text is the query retyped on the other keyboard layout. */
  readonly converted: boolean;
}

export interface SearchOptions {
  /** Extra readings, in the form of PINYIN_TABLE: syllable -> characters. */
  readonly pinyin?: Readonly<Record<string, string>>;
}

const clean = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFKC")
    .toLowerCase();

/** NFKC, lower case, ё -> е, no diacritics on Latin letters, single spaces. */
export function normalizeSearchText(value: unknown): string {
  return clean(value)
    .replace(/ё/g, "е")
    .normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

/** Punctuation that stands in pairs in ordinary text. */
const PAIRS = new Set(["[]", "{}", "<>", ",."]);

/**
 * Whether a query without letters is made of letter keys only, and is neither
 * one sign repeated nor a usual pair of signs.
 */
function onLetterKeys(raw: string): boolean {
  const signs = Array.from(raw.replace(/\s+/g, ""));
  return (
    signs.every((c) => c in EN_TO_RU || c in SHIFTED) &&
    new Set(signs).size > 1 &&
    !PAIRS.has(signs.join(""))
  );
}

/**
 * The normalized query, then its other-layout form when there is one. A query is
 * retyped only when all its letters are Latin, or all are Cyrillic, or it has no
 * letters and could be a word typed on the punctuation keys of the EN layout.
 * The result has two characters or more.
 */
export function queryVariants(query: unknown): QueryVariant[] {
  const raw = clean(query).trim();
  const text = normalizeSearchText(raw);
  if (!text) return [];
  const variants: QueryVariant[] = [{ text, converted: false }];
  const letters = raw.match(/\p{L}/gu)?.join("") ?? "";
  const keys =
    /^\p{Script=Latin}+$/u.test(letters) || (!letters && onLetterKeys(raw))
      ? { ...SHIFTED, ...EN_TO_RU }
      : /^\p{Script=Cyrillic}+$/u.test(letters)
        ? RU_TO_EN
        : null;
  if (keys) {
    const other = normalizeSearchText(
      Array.from(raw, (c) => keys[c] ?? c).join(""),
    );
    if (other !== text && Array.from(other).length >= 2) {
      variants.push({ text: other, converted: true });
    }
  }
  return variants;
}

const EXACT = 0;
const PREFIX = 1;
const WORD = 2;
const INSIDE = 3;
/** Added to every match of a retyped query, so that direct matches rank first. */
const CONVERTED = 4;

const SEPARATORS = /[\s\-_.]+/g;
/** Separators of a query that a value may be written without. */
const INNER_SEPARATORS = /(?<=[\p{L}\p{M}\p{N}])[\s\-_]+(?=[\p{L}\p{N}])/gu;

function wordStarts(value: string): number[] {
  const starts: number[] = [];
  for (const match of value.matchAll(/(?<![\p{L}\p{M}\p{N}])[\p{L}\p{N}]/gu)) {
    starts.push(match.index);
  }
  return starts;
}

function textScore(query: QueryVariant, value: string): number | null {
  const q = query.text;
  if (value === q) return EXACT;
  if (value.startsWith(q)) return PREFIX;
  const starts = wordStarts(value);
  if (starts.some((i) => value.startsWith(q, i))) return WORD;
  const compact = q.replace(INNER_SEPARATORS, "");
  if (
    Array.from(compact).length >= 3 &&
    starts.some((i) =>
      value.slice(i).replace(SEPARATORS, "").startsWith(compact),
    )
  ) {
    return WORD;
  }
  // A retyped query of two characters is too weak to match inside a word.
  if (query.converted && Array.from(q).length < 3) return null;
  return value.includes(q) ? INSIDE : null;
}

/** Spaces and apostrophes only separate syllables. */
const toLatin = (text: string): string => text.replace(/[\s'’]+/g, "");

function readingsByCharacter(
  extra: SearchOptions["pinyin"],
): Map<string, string[]> {
  const readings = new Map<string, string[]>();
  for (const table of [PINYIN_TABLE, extra ?? {}]) {
    for (const [key, characters] of Object.entries(table)) {
      const syllable = toLatin(normalizeSearchText(key));
      if (!syllable) continue;
      for (const c of characters) {
        readings.set(c, [...(readings.get(c) ?? []), syllable]);
      }
    }
  }
  return readings;
}

/** Whether the latin string is a beginning of the pinyin from character i on. */
function spells(
  latin: string,
  characters: readonly string[],
  i: number,
  readings: ReadonlyMap<string, string[]>,
): boolean {
  return (readings.get(characters[i] ?? "") ?? []).some(
    (syllable) =>
      syllable.startsWith(latin) ||
      (latin.startsWith(syllable) &&
        spells(latin.slice(syllable.length), characters, i + 1, readings)),
  );
}

function compile(
  query: unknown,
  options: SearchOptions,
): (values: string | readonly string[]) => number | null {
  const variants = queryVariants(query);
  if (variants.length === 0) return () => EXACT;
  const readings = readingsByCharacter(options.pinyin);
  return (values) => {
    let best: number | null = null;
    for (const raw of typeof values === "string" ? [values] : values) {
      const value = normalizeSearchText(raw);
      const characters = Array.from(value.replace(/ /g, ""));
      for (const variant of variants) {
        let score = textScore(variant, value);
        const latin = toLatin(variant.text);
        // Pinyin only as typed: two retyped letters would spell a syllable.
        if (
          !variant.converted &&
          (score === null || score > WORD) &&
          /^[a-z]{2,}$/.test(latin) &&
          characters.some((_, i) => spells(latin, characters, i, readings))
        ) {
          score = WORD;
        }
        if (score === null) continue;
        if (variant.converted) score += CONVERTED;
        if (best === null || score < best) best = score;
      }
    }
    return best;
  };
}

/**
 * Lower is better: 0 exact, 1 prefix, 2 start of a word or pinyin, 3 inside a
 * word, plus 4 for a retyped query. Null for no match, 0 for an empty query.
 * Pass the label together with its aliases as the values.
 */
export function matchScore(
  query: unknown,
  values: string | readonly string[],
  options: SearchOptions = {},
): number | null {
  return compile(query, options)(values);
}

/** The matching items, best first; equal scores keep the input order. */
export function filterBySearch<T>(
  items: readonly T[],
  query: unknown,
  getValues: (item: T) => string | readonly string[],
  options: SearchOptions = {},
): T[] {
  const score = compile(query, options);
  return items
    .flatMap((item) => {
      const value = score(getValues(item));
      return value === null ? [] : [{ item, value }];
    })
    .sort((a, b) => a.value - b.value)
    .map(({ item }) => item);
}
