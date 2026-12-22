export type Sensitivity = "permanent" | "recoverable";

interface KeyTerms {
  anywhere: readonly string[];
  wholeWord: readonly string[];
}

const PERMANENT: KeyTerms = {
  anywhere: [
    "password",
    "passwd",
    "passcode",
    "passphrase",
    "contrasena",
    "secret",
    "cardnumber",
    "onetimecode",
  ],
  wholeWord: ["pass", "pwd", "clave", "otp", "pin", "cvv", "cvc"],
};

const RECOVERABLE: KeyTerms = {
  anywhere: ["token", "apikey", "session", "authorization", "cookie", "csrf", "xsrf"],
  wholeWord: ["jwt", "sid"],
};

const DESCRIPTIVE_ENDINGS = new Set([
  "type",
  "name",
  "count",
  "limit",
  "length",
  "duration",
  "expires",
  "expiry",
  "expiration",
  "ttl",
  "in",
  "at",
]);

const SUBSTRING_MATCH_MIN_LENGTH = 6;

function wordsOf(key: string): string[] {
  return key
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function matches(words: string[], compact: string, terms: KeyTerms): boolean {
  return (
    terms.anywhere.some((term) => compact.includes(term)) ||
    terms.wholeWord.some((term) => compact === term || words.includes(term))
  );
}

export const isUsableKey = (key: string) => wordsOf(key).length > 0;

export type KeyClassifier = (key: string) => Sensitivity | null;

export function createKeyClassifier(extraKeys: readonly string[] = []): KeyClassifier {
  const extraTerms = extraKeys.map((key) => wordsOf(key).join("")).filter(Boolean);
  const extra: KeyTerms = {
    anywhere: extraTerms.filter((term) => term.length >= SUBSTRING_MATCH_MIN_LENGTH),
    wholeWord: extraTerms,
  };
  return (key) => {
    const words = wordsOf(key);
    const compact = words.join("");
    if (matches(words, compact, PERMANENT) || matches(words, compact, extra)) return "permanent";
    if (DESCRIPTIVE_ENDINGS.has(words.at(-1) ?? "")) return null;
    return matches(words, compact, RECOVERABLE) ? "recoverable" : null;
  };
}
