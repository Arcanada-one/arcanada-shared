import { PINYIN_TABLE } from "./pinyin";

export { PINYIN_TABLE };

/** Queries longer than this many code points are cut to this length. */
export const MAX_QUERY_LENGTH = 200;

/** Raw query input is cut to this many UTF-16 code units before normalization. */
const MAX_RAW_QUERY_LENGTH = 1000;

/** Names longer than this many code points are cut to this length. */
export const MAX_NAME_LENGTH = 500;

/** Raw name input is cut to this many UTF-16 code units before normalization. */
const MAX_RAW_NAME_LENGTH = 2000;

/** US QWERTY key -> the character of the same key on the RU ЙЦУКЕН layout. */
export const EN_TO_RU: Readonly<Record<string, string>> = pairKeys(
  "`qwertyuiop[]asdfghjkl;'zxcvbnm,./",
  "ёйцукенгшщзхъфывапролджэячсмитьбю.",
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

function limitCodeUnits(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = max;
  const last = text.charCodeAt(end - 1);
  const next = text.charCodeAt(end);
  if (last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
    end--;
  }
  return text.slice(0, end);
}

function limitCodePoints(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = 0;
  let count = 0;
  while (end < text.length && count < max) {
    const cp = text.codePointAt(end)!;
    end += cp > 0xffff ? 2 : 1;
    count++;
  }
  return text.slice(0, end);
}

/**
 * NFKC, lower case, ё -> е, typographic apostrophes and hyphens, no soft
 * hyphen/ZWSP, no Cyrillic acute or Latin diacritics, single spaces.
 */
export function normalizeSearchText(value: unknown): string {
  return clean(value)
    .replace(/ё/g, "е")
    .replace(/[\u00ad\u200b]/g, "")
    .replace(/[\u2019\u02bc]/g, "'")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/(\p{Script=Cyrillic})\u0301+/gu, "$1")
    .normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The normalized query, then its other-layout form when there is one. Raw input
 * is bounded before normalization, then cut to MAX_QUERY_LENGTH code points,
 * and retyped only when all its letters are Latin, or all are Cyrillic, and the
 * result has at least two letters or digits.
 */
export function queryVariants(query: unknown): QueryVariant[] {
  const bounded = limitCodeUnits(String(query ?? ""), MAX_RAW_QUERY_LENGTH);
  const raw = limitCodePoints(
    clean(bounded).replace(/\s+/g, " ").trim(),
    MAX_QUERY_LENGTH,
  );
  const text = normalizeSearchText(raw);
  if (!text) return [];
  const variants: QueryVariant[] = [{ text, converted: false }];
  const letters = raw.match(/\p{L}/gu)?.join("") ?? "";
  const keys = /^\p{Script=Latin}+$/u.test(letters)
    ? { ...SHIFTED, ...EN_TO_RU }
    : /^\p{Script=Cyrillic}+$/u.test(letters)
      ? RU_TO_EN
      : null;
  if (keys) {
    const other = normalizeSearchText(
      Array.from(raw, (c) => keys[c] ?? c).join(""),
    );
    if (other !== text && (other.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 2) {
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

const DIGIT_RE = /^\p{N}$/u;
const WORD_CHAR_RE = /^[\p{L}\p{M}\p{N}]$/u;
const WORD_START_RE = /^[\p{L}\p{N}]$/u;

function isSeparator(ch: string): boolean {
  return ch === " " || ch === "-" || ch === "_" || ch === ".";
}

function isNameSeparator(ch: string): boolean {
  return (
    isSeparator(ch) ||
    ch === "," ||
    ch === ":" ||
    ch === "/" ||
    ch === "«" ||
    ch === "»" ||
    ch === "&" ||
    ch === "'"
  );
}

function isDigit(ch: string): boolean {
  const code = ch.charCodeAt(0);
  if (code < 128) return code >= 48 && code <= 57;
  return DIGIT_RE.test(ch);
}

function isWordChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  if (code < 128) {
    return (
      (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90)
    );
  }
  return WORD_CHAR_RE.test(ch);
}

function isWordStartChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  if (code < 128) {
    return (
      (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90)
    );
  }
  return WORD_START_RE.test(ch);
}

type GapMode = "none" | "optional" | "required" | "optional-if-continued";
type TrailingMode = "none" | "optional" | "optional-no-digit" | "required";

interface SeparatorMatcher {
  readonly chars: readonly string[];
  readonly gaps: readonly GapMode[];
  readonly leadingRequired: boolean;
  readonly trailing: TrailingMode;
}

function trailingWordRun(chars: readonly string[]): readonly string[] {
  let start = chars.length;
  while (start > 0 && isWordChar(chars[start - 1]!)) start--;
  return chars.slice(start);
}

function leadingWordRun(chars: readonly string[]): readonly string[] {
  let end = 0;
  while (end < chars.length && isWordChar(chars[end]!)) end++;
  return chars.slice(0, end);
}

/**
 * Deterministic linear-time matcher for separator-tolerant word-start matches.
 * No RegExp is compiled from query text.
 *
 * Rules:
 * - Digits never join over a separator in either direction.
 * - A trailing separator after word text is ignored (except before another digit);
 *   a leading separator stays required.
 * - A name may have extra separators inside a >=3-char query (not between digits).
 * - An internal separator between two non-digit-joining word runs may be omitted
 *   when both runs have >=2 chars (for a space) or at least one does (for - _ .),
 *   or when the last run of the query is a single character still being typed as
 *   the beginning of a longer word run (with left >=2 for a space, >=1 for - _ .).
 */
function compileSeparatorMatcher(query: string): SeparatorMatcher | null {
  const codePoints = Array.from(query);
  const parts: string[][] = [[]];
  let inSep = false;
  for (const ch of codePoints) {
    const sep = isSeparator(ch);
    if (sep !== inSep) {
      parts.push([]);
      inSep = sep;
    }
    parts[parts.length - 1]!.push(ch);
  }
  if (parts.length % 2 === 0) parts.push([]);

  let nonSepCount = 0;
  let hasWordChar = false;
  for (let i = 0; i < parts.length; i += 2) {
    const text = parts[i]!;
    nonSepCount += text.length;
    if (!hasWordChar && text.some(isWordChar)) hasWordChar = true;
  }
  if (nonSepCount === 0 || !hasWordChar) return null;
  if (parts.length === 1 && nonSepCount < 3) return null;

  const leadingRequired = (parts[0]?.length ?? 0) === 0;
  const hasTrailingSep =
    parts.length > 1 && (parts[parts.length - 1]?.length ?? 0) === 0;
  const lastTextIndex = hasTrailingSep ? parts.length - 3 : parts.length - 1;

  const chars: string[] = [];
  const gaps: GapMode[] = [];
  const allowExtraInRun = nonSepCount >= 3;

  for (let i = 0; i <= lastTextIndex; i += 2) {
    const text = parts[i]!;
    if (text.length === 0) continue;

    if (chars.length > 0) {
      const sep = parts[i - 1]!;
      const left = parts[i - 2]!;
      const leftRun = trailingWordRun(left);
      const rightRun = leadingWordRun(text);
      const leftLen = leftRun.length;
      const rightLen = rightRun.length;
      const digitJoin =
        leftLen > 0 &&
        rightLen > 0 &&
        isDigit(leftRun[leftLen - 1]!) &&
        isDigit(rightRun[0]!);
      const hasSpace = sep.includes(" ");
      const isTypingLastRun =
        !hasTrailingSep &&
        i === lastTextIndex &&
        rightLen === 1 &&
        rightLen === text.length;

      let mode: GapMode;
      if (leftLen === 0 || rightLen === 0 || digitJoin) {
        mode = "required";
      } else if (
        hasSpace ? leftLen >= 2 && rightLen >= 2 : leftLen >= 2 || rightLen >= 2
      ) {
        mode = "optional";
      } else if (isTypingLastRun && (hasSpace ? leftLen >= 2 : leftLen >= 1)) {
        mode = "optional-if-continued";
      } else {
        mode = "required";
      }
      gaps.push(mode);
    }

    for (let k = 0; k < text.length; k++) {
      const ch = text[k]!;
      if (k > 0) {
        const prev = text[k - 1]!;
        gaps.push(
          allowExtraInRun && !(isDigit(prev) && isDigit(ch))
            ? "optional"
            : "none",
        );
      }
      chars.push(ch);
    }
  }

  let trailing: TrailingMode = "none";
  if (hasTrailingSep) {
    const lastText = parts[lastTextIndex]!;
    const lastRun = trailingWordRun(lastText);
    if (lastRun.length === 0) {
      trailing = "required";
    } else if (isDigit(lastRun[lastRun.length - 1]!)) {
      trailing = "optional-no-digit";
    } else {
      trailing = "optional";
    }
  }

  return { chars, gaps, leadingRequired, trailing };
}

function matchesSeparator(
  matcher: SeparatorMatcher,
  valueChars: readonly string[],
  start: number,
): boolean {
  let pos = start;
  const len = valueChars.length;

  if (matcher.leadingRequired) {
    if (pos === 0 || !isNameSeparator(valueChars[pos - 1]!)) return false;
  }

  if (pos >= len || valueChars[pos] !== matcher.chars[0]) return false;
  pos++;

  let requireWordCharAtEnd = false;
  for (let i = 1; i < matcher.chars.length; i++) {
    let sepCount = 0;
    while (pos < len && isNameSeparator(valueChars[pos]!)) {
      sepCount++;
      pos++;
    }
    const mode = matcher.gaps[i - 1]!;
    if (mode === "none") {
      if (sepCount > 0) return false;
    } else if (mode === "required") {
      if (sepCount === 0) return false;
    } else if (mode === "optional-if-continued") {
      if (sepCount === 0) requireWordCharAtEnd = true;
    }
    if (pos >= len || valueChars[pos] !== matcher.chars[i]) return false;
    pos++;
  }

  if (requireWordCharAtEnd) {
    if (pos >= len || !isWordChar(valueChars[pos]!)) return false;
  }

  if (matcher.trailing === "required") {
    if (pos >= len || !isNameSeparator(valueChars[pos]!)) return false;
  } else if (matcher.trailing === "optional-no-digit") {
    if (pos < len && isDigit(valueChars[pos]!)) return false;
  }

  return true;
}

interface PreparedValue {
  readonly text: string;
  readonly chars: readonly string[];
  readonly wordStartChars: readonly number[];
  readonly wordStartUtf16: readonly number[];
}

function prepareValue(raw: string): PreparedValue {
  const bounded = limitCodeUnits(String(raw ?? ""), MAX_RAW_NAME_LENGTH);
  const text = limitCodePoints(normalizeSearchText(bounded), MAX_NAME_LENGTH);
  const chars: string[] = [];
  const wordStartChars: number[] = [];
  const wordStartUtf16: number[] = [];
  let prevWordChar = false;
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i)!;
    const ch = cp > 0xffff ? text.slice(i, i + 2) : text[i]!;
    const wordChar = isWordChar(ch);
    if (!prevWordChar && isWordStartChar(ch)) {
      wordStartChars.push(chars.length);
      wordStartUtf16.push(i);
    }
    chars.push(ch);
    prevWordChar = wordChar;
    i += ch.length;
  }
  return { text, chars, wordStartChars, wordStartUtf16 };
}

function textScore(
  query: QueryVariant,
  matcher: SeparatorMatcher | null,
  prepared: PreparedValue,
): number | null {
  const q = query.text;
  const value = prepared.text;
  if (value === q) return EXACT;
  if (value.startsWith(q)) return PREFIX;
  if (prepared.wordStartUtf16.some((i) => value.startsWith(q, i))) return WORD;
  if (
    matcher &&
    prepared.wordStartChars.some((i) =>
      matchesSeparator(matcher, prepared.chars, i),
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

function addTableReadings(
  readings: Map<string, string[]>,
  table: Readonly<Record<string, string>>,
): void {
  for (const [key, characters] of Object.entries(table)) {
    const syllable = toLatin(normalizeSearchText(key));
    if (!syllable) continue;
    for (const c of characters) {
      const list = readings.get(c);
      if (list) {
        if (!list.includes(syllable)) list.push(syllable);
      } else {
        readings.set(c, [syllable]);
      }
    }
  }
}

const DEFAULT_READINGS: ReadonlyMap<string, readonly string[]> = (() => {
  const readings = new Map<string, string[]>();
  addTableReadings(readings, PINYIN_TABLE);
  return readings;
})();

function readingsByCharacter(
  extra: SearchOptions["pinyin"],
): ReadonlyMap<string, readonly string[]> {
  if (!extra) return DEFAULT_READINGS;
  const readings = new Map<string, string[]>();
  for (const [c, list] of DEFAULT_READINGS) {
    readings.set(c, [...list]);
  }
  addTableReadings(readings, extra);
  return readings;
}

/** Whether latin[offset..] is a beginning of the pinyin from characters[i..limit). */
function spells(
  latin: string,
  offset: number,
  characters: readonly string[],
  i: number,
  limit: number,
  readings: ReadonlyMap<string, readonly string[]>,
  failed: Set<number>,
): boolean {
  if (i >= limit) return false;
  const key = i * (latin.length + 1) + offset;
  if (failed.has(key)) return false;
  const syllables = readings.get(characters[i]!);
  if (syllables) {
    const remLen = latin.length - offset;
    for (const syllable of syllables) {
      if (syllable.length >= remLen) {
        let match = true;
        for (let k = 0; k < remLen; k++) {
          if (syllable.charCodeAt(k) !== latin.charCodeAt(offset + k)) {
            match = false;
            break;
          }
        }
        if (match) return true;
      } else if (latin.startsWith(syllable, offset)) {
        if (
          spells(
            latin,
            offset + syllable.length,
            characters,
            i + 1,
            limit,
            readings,
            failed,
          )
        ) {
          return true;
        }
      }
    }
  }
  failed.add(key);
  return false;
}

/** Pinyin runs into the next word only from the start of a word. */
function spellsInWords(
  latin: string,
  valueChars: readonly string[],
  readings: ReadonlyMap<string, readonly string[]>,
): boolean {
  let hasAnyReading = false;
  for (const ch of valueChars) {
    if (readings.has(ch)) {
      hasAnyReading = true;
      break;
    }
  }
  if (!hasAnyReading) return false;

  const chars: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let inWord = false;
  for (const ch of valueChars) {
    if (ch === " ") {
      if (inWord) {
        ends.push(chars.length);
        inWord = false;
      }
    } else {
      if (!inWord) {
        starts.push(chars.length);
        inWord = true;
      }
      chars.push(ch);
    }
  }
  if (inWord) ends.push(chars.length);

  const failedCrossWord = new Set<number>();
  for (let w = 0; w < starts.length; w++) {
    const start = starts[w]!;
    const end = ends[w]!;
    if (
      readings.has(chars[start]!) &&
      spells(latin, 0, chars, start, chars.length, readings, failedCrossWord)
    ) {
      return true;
    }
    if (end - start > 1) {
      let failedInWord: Set<number> | null = null;
      for (let pos = start + 1; pos < end; pos++) {
        if (!readings.has(chars[pos]!)) continue;
        failedInWord ??= new Set<number>();
        if (spells(latin, 0, chars, pos, end, readings, failedInWord)) {
          return true;
        }
      }
    }
  }
  return false;
}

function compile(
  query: unknown,
  options: SearchOptions,
): (values: string | readonly string[]) => number | null {
  const variants = queryVariants(query);
  if (variants.length === 0) return () => EXACT;
  const readings = readingsByCharacter(options.pinyin);
  const typedHasSeparator = /[ ._-]/.test(variants[0]!.text);
  const matchers = variants.map((variant) =>
    variant.converted && !typedHasSeparator
      ? null
      : compileSeparatorMatcher(variant.text),
  );
  const latins = variants.map((variant) => {
    if (variant.converted) return null;
    const latin = toLatin(variant.text);
    return /^[a-z]{2,}$/.test(latin) ? latin : null;
  });
  return (values) => {
    let best: number | null = null;
    for (const raw of typeof values === "string" ? [values] : values) {
      const prepared = prepareValue(raw);
      for (const [v, variant] of variants.entries()) {
        let score = textScore(variant, matchers[v] ?? null, prepared);
        const latin = latins[v];
        // Pinyin only as typed: two retyped letters would spell a syllable.
        if (
          latin !== null &&
          (score === null || score > WORD) &&
          spellsInWords(latin, prepared.chars, readings)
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
