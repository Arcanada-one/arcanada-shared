/**
 * Refuse evidence that looks like it carries a secret. Known patterns only: a
 * clean result does not prove that a file has no secrets. Issues name the place
 * and never repeat the value.
 */
import type { Issue } from "./errors.js";

const SECRET_VALUES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bglpat-[A-Za-z0-9_-]{16,}/,
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bAIza[A-Za-z0-9_-]{30,}/,
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bxox[abeprs]-[A-Za-z0-9-]{10,}/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  /\bBearer\s+[A-Za-z0-9._~+/-]{12,}/i,
  /\b(password|passwd|secret|token|api[_-]?key)\s*[=:]\s*\S{4,}/i,
];

const SECRET_KEYS =
  /(^|[_-])(password|passwd|secret|token|api[_-]?key|apikey|private[_-]?key|credentials?|cookie|authorization)$/i;

const URL_PATTERN = /\b[a-z][a-z0-9+.-]*:\/\/([^\s/?#"'<>]*)[^\s"'<>]*/gi;

function badUrl(value: string): boolean {
  for (const [url, authority = ""] of value.matchAll(URL_PATTERN))
    if (authority.includes("@") || /[?#]/.test(url)) return true;
  return false;
}

export function findSecrets(root: unknown): Issue[] {
  const issues: Issue[] = [];
  const visit = (value: unknown, path: string): void => {
    if (typeof value === "string") {
      if (SECRET_VALUES.some((pattern) => pattern.test(value)))
        issues.push({ path, code: "SECRET", message: "looks like a secret" });
      else if (badUrl(value))
        issues.push({
          path,
          code: "URL",
          message: "a URL must have no user information, query or fragment",
        });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, join(path, String(index))));
      return;
    }
    if (typeof value !== "object" || value === null) return;
    for (const [key, item] of Object.entries(value)) {
      if (SECRET_VALUES.some((pattern) => pattern.test(key))) {
        issues.push({
          path: join(path, "(key)"),
          code: "SECRET",
          message: "a key looks like a secret",
        });
        continue;
      }
      if (typeof item === "string" && SECRET_KEYS.test(key)) {
        issues.push({
          path: join(path, key),
          code: "SECRET",
          message: "a field with this name must not hold text",
        });
        continue;
      }
      visit(item, join(path, key));
    }
  };
  visit(root, "");
  return issues;
}

function join(path: string, key: string): string {
  return path === "" ? key : `${path}.${key}`;
}
