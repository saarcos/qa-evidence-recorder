import type { CapturedBody, Header } from "../model/network";
import { rewriteJson, type JsonLeaf } from "./json";
import {
  isMarker,
  jsonNumberMarker,
  MARKER_SOURCE,
  PERMANENT_MARKER,
  textMarker,
  type RecoverableToken,
} from "./markers";
import { createKeyClassifier, type Sensitivity } from "./rules";

export interface RedactionOptions {
  extraKeys?: readonly string[];
  knownTokens?: ReadonlyMap<string, string>;
  createId: () => string;
}

export interface Scrubber {
  text: (value: string) => string;
  url: (value: string) => string;
  headers: (headers: Header[]) => Header[];
  body: (body: CapturedBody) => CapturedBody;
  labelled: (label: string, value: string) => string;
  newTokens: () => RecoverableToken[];
}

const KEY = "[\\p{L}\\p{N}_$.\\-[\\]]";
const KEY_AND_SEPARATOR = new RegExp(
  `(?<!${KEY})(?:(${KEY}{2,64})\\\\*["'\`]?\\s*(?:=>|[:=])\\s*|(?<=\\(\\s*["'\`])(${KEY}{2,64})["'\`]\\s*,\\s*)`,
  "gu",
);
const MARKER_VALUE = new RegExp(MARKER_SOURCE, "y");
const OPENING_QUOTE = /\\*["'`]/y;
const PERMANENT_WORD = /[^\s&"'`<>]+/y;
const RECOVERABLE_WORD = /[^\s&"'`<>,;(){}[\]\\]+/y;
const EMPTY_LITERAL = /^(?:undefined|null|true|false)$/;
const EMBEDDED_URL = /\b(?:https?|wss?):\/\/[^\s"'`<>\\]+/g;
const XML_ELEMENT = /<([\w:.-]{2,64})((?:\s[^<>]*)?)>([^<]+)(?=<\/\1>)/g;
const SCHEME_CREDENTIAL = /\b(Bearer|Token|Basic)\s+([\w\-.~+/]{8,}=*)/gi;
const JWT = /\beyJ[\w-]{5,}\.[\w-]+\.[\w-]*/g;
const MAX_ENCODING_LAYERS = 3;
const MAX_NESTED_VALUES = 5;
const HTML_FIELD = /<(?:input|meta)\s[^<>]*>/gi;
const HTML_FIELD_NAME = /\s(?:name|id)\s*=\s*["']?([^\s"'>]+)/i;
const HTML_FIELD_VALUE = /(\s(?:value|content)\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/i;
const AUTH_SCHEME = /^([A-Za-z][\w-]*)(\s+)(\S.*)$/s;
const HEADERS_END = /\r?\n\r?\n/;
const MAY_HIDE_A_SECRET = /[=:.{<\s]/;
const LOOKS_LIKE_URL = /^(?:(?:https?|wss?):\/\/|\/\S*[?#])\S*$/;

function stickyMatch(pattern: RegExp, text: string, index: number): string | null {
  pattern.lastIndex = index;
  return pattern.exec(text)?.[0] ?? null;
}

function looksLikeToken(value: string): boolean {
  return value.length >= 20 || (value.length >= 6 && /\d/.test(value));
}

function decode(value: string): string {
  let decoded = value.replaceAll("+", " ");
  for (let layer = 0; layer < MAX_ENCODING_LAYERS && decoded.includes("%"); layer += 1) {
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      break;
    }
  }
  return decoded;
}

function isBasicCredential(value: string): boolean {
  try {
    return atob(value).includes(":");
  } catch {
    return false;
  }
}

function closingQuoteIndex(text: string, quote: string, from: number): number {
  let index = text.indexOf(quote, from);
  while (index > 0 && text[index - 1] === "\\") index = text.indexOf(quote, index + 1);
  return index;
}

function closingBracketIndex(text: string, from: number): number {
  let depth = 0;
  for (let index = from; index < text.length; index += 1) {
    const character = text[index];
    if (character === "{" || character === "[") depth += 1;
    if (character === "}" || character === "]") depth -= 1;
    if (depth === 0) return index + 1;
  }
  return text.length;
}

export function createScrubber(options: RedactionOptions, nesting = 0): Scrubber {
  const classify = createKeyClassifier(options.extraKeys);
  const added = new Map<string, string>();

  function idFor(value: string): string {
    const existing = options.knownTokens?.get(value) ?? added.get(value);
    if (existing) return existing;
    const id = options.createId();
    added.set(value, id);
    return id;
  }

  function secret(value: string, sensitivity: Sensitivity): string {
    if (value === "" || value === PERMANENT_MARKER) return value;
    if (sensitivity === "permanent") return PERMANENT_MARKER;
    if (isMarker(value)) return value;
    const [, scheme, gap, credential] = AUTH_SCHEME.exec(value) ?? [];
    if (scheme?.toLowerCase() === "basic") return `${scheme}${gap ?? ""}${PERMANENT_MARKER}`;
    if (hiddenSensitivity(decode(credential ?? value)) === "permanent") return PERMANENT_MARKER;
    if (scheme === undefined || gap === undefined || credential === undefined) {
      return textMarker(idFor(value));
    }
    if (isMarker(credential)) return value;
    return `${scheme}${gap}${textMarker(idFor(credential))}`;
  }

  function valueSpan(text: string, index: number, sensitivity: Sensitivity) {
    const marker = stickyMatch(MARKER_VALUE, text, index);
    if (marker) return { start: index, end: index + marker.length };
    const quote = stickyMatch(OPENING_QUOTE, text, index);
    if (quote) {
      const start = index + quote.length;
      const end = closingQuoteIndex(text, quote, start);
      return { start, end: end === -1 ? text.length : end };
    }
    if (sensitivity === "permanent" && /[{[]/.test(text[index] ?? "")) {
      return { start: index, end: closingBracketIndex(text, index) };
    }
    const word = stickyMatch(
      sensitivity === "permanent" ? PERMANENT_WORD : RECOVERABLE_WORD,
      text,
      index,
    );
    return word ? { start: index, end: index + word.length } : null;
  }

  function keyedValues(text: string, everyValue: boolean): string {
    let output = "";
    let position = 0;
    KEY_AND_SEPARATOR.lastIndex = 0;
    for (;;) {
      const match = KEY_AND_SEPARATOR.exec(text);
      if (!match) break;
      const sensitivity = classify(match[1] ?? match[2] ?? "");
      if (!sensitivity) continue;
      const span = valueSpan(text, KEY_AND_SEPARATOR.lastIndex, sensitivity);
      if (!span) continue;
      const value = text.slice(span.start, span.end);
      const isSecret =
        !EMPTY_LITERAL.test(value) &&
        (sensitivity === "permanent" || everyValue || looksLikeToken(value));
      if (!isSecret) continue;
      output += text.slice(position, span.start) + secret(value, sensitivity);
      position = span.end;
      KEY_AND_SEPARATOR.lastIndex = span.end;
    }
    return output + text.slice(position);
  }

  function htmlField(tag: string): string {
    const sensitivity = classify(HTML_FIELD_NAME.exec(tag)?.[1] ?? "");
    if (!sensitivity) return tag;
    return tag.replace(HTML_FIELD_VALUE, (_found, attribute: string, quoted: string) => {
      const quote = /^["']/.exec(quoted)?.[0] ?? "";
      const value = quoted.slice(quote.length, quoted.length - quote.length);
      return attribute + quote + secret(value, sensitivity) + quote;
    });
  }

  function freeText(value: string, everyValue: boolean): string {
    const withoutUrls = value.replace(EMBEDDED_URL, (url) => scrubUrl(url));
    return keyedValues(withoutUrls, everyValue)
      .replace(HTML_FIELD, htmlField)
      .replace(XML_ELEMENT, (element, name: string, attributes: string, content: string) => {
        const sensitivity = classify(name);
        return sensitivity ? `<${name}${attributes}>${secret(content, sensitivity)}` : element;
      })
      .replace(SCHEME_CREDENTIAL, (found, scheme: string, credential: string) => {
        const isSecret =
          scheme.toLowerCase() === "basic"
            ? isBasicCredential(credential)
            : looksLikeToken(credential);
        return isSecret ? secret(found, "recoverable") : found;
      })
      .replace(JWT, (token) => textMarker(idFor(token)));
  }

  function hiddenSensitivity(decoded: string): Sensitivity | null {
    if (!MAY_HIDE_A_SECRET.test(decoded)) return null;
    if (nesting === MAX_NESTED_VALUES) return "permanent";
    const probe = createScrubber({ ...options, createId: () => "probe" }, nesting + 1);
    const scrubbed = LOOKS_LIKE_URL.test(decoded) ? probe.url(decoded) : probe.text(decoded);
    if (scrubbed === decoded) return null;
    return scrubbed.includes(PERMANENT_MARKER) ? "permanent" : "recoverable";
  }

  function pairs(value: string): string {
    return value
      .split("&")
      .map((pair) => {
        const separator = pair.indexOf("=");
        if (separator === -1) return freeText(pair, false);
        const content = pair.slice(separator + 1);
        const sensitivity =
          classify(decode(pair.slice(0, separator))) ??
          (isMarker(content) ? null : hiddenSensitivity(decode(content)));
        return sensitivity
          ? `${pair.slice(0, separator)}=${secret(content, sensitivity)}`
          : pair;
      })
      .join("&");
  }

  function scrubUrl(value: string): string {
    const [, beforeHash = "", hash = ""] = /^([^#]*)(#.*)?$/s.exec(value) ?? [];
    const queryStart = beforeHash.indexOf("?");
    const path = queryStart === -1 ? beforeHash : beforeHash.slice(0, queryStart);
    const query = queryStart === -1 ? "" : `?${pairs(beforeHash.slice(queryStart + 1))}`;
    const hashQueryStart = hash.indexOf("?") + 1 || 1;
    const fragment = hash.slice(0, hashQueryStart) + pairs(hash.slice(hashQueryStart));
    const withoutCredentials = path.replace(
      /^([a-z][\w+.-]*:\/\/[^/@:]*:)([^/@]+)(?=@)/i,
      (_found, prefix: string) => `${prefix}${PERMANENT_MARKER}`,
    );
    const cleanPath = keyedValues(withoutCredentials, true).replace(JWT, (token) => textMarker(idFor(token)));
    return cleanPath + query + fragment;
  }

  function jsonLeaf({ raw, kind, sensitivity }: JsonLeaf): string {
    if (kind === "number") {
      if (!sensitivity) return raw;
      return sensitivity === "permanent"
        ? `"${PERMANENT_MARKER}"`
        : jsonNumberMarker(idFor(raw));
    }
    if (sensitivity) return `"${secret(raw, sensitivity)}"`;
    return `"${LOOKS_LIKE_URL.test(raw) ? scrubUrl(raw) : freeText(raw, false)}"`;
  }

  function scrubJson(value: string): string | null {
    if (!/^\s*[{["]/.test(value)) return null;
    return rewriteJson(value, classify, jsonLeaf, `"${PERMANENT_MARKER}"`);
  }

  function cookies(value: string, isResponse: boolean): string {
    return value
      .split("\n")
      .map((line) =>
        line
          .split(";")
          .map((part, index) => {
            const separator = part.indexOf("=");
            if (isResponse && index > 0) return part;
            if (separator === -1) return secret(part, "recoverable");
            const sensitivity = classify(part.slice(0, separator)) ?? "recoverable";
            return `${part.slice(0, separator)}=${secret(part.slice(separator + 1), sensitivity)}`;
          })
          .join(";"),
      )
      .join("\n");
  }

  function headerValue({ name, value }: Header): string {
    const lowerName = name.toLowerCase();
    if (lowerName === "cookie" || lowerName === "set-cookie") {
      return cookies(value, lowerName === "set-cookie");
    }
    const sensitivity = classify(name);
    if (sensitivity) {
      return value
        .split("\n")
        .map((line) => secret(line, sensitivity))
        .join("\n");
    }
    return LOOKS_LIKE_URL.test(value) ? scrubUrl(value) : freeText(value, false);
  }

  function multipart(value: string): string {
    return value
      .split(/(?=\r?\n--)/)
      .map((part) => {
        const headersEnd = HEADERS_END.exec(part);
        if (!headersEnd) return part;
        const contentStart = headersEnd.index + headersEnd[0].length;
        const head = part.slice(0, contentStart);
        const content = part.slice(contentStart);
        const sensitivity = classify(/\bname="([^"\r\n]*)"/.exec(head)?.[1] ?? "");
        return head + (sensitivity ? secret(content, sensitivity) : freeText(content, true));
      })
      .join("");
  }

  function bodyText(value: string, mimeType: string): string {
    if (/multipart\/form-data/i.test(mimeType)) return multipart(value);
    if (/x-www-form-urlencoded/i.test(mimeType)) return pairs(value);
    return scrubJson(value) ?? freeText(value, true);
  }

  return {
    text: (value) => scrubJson(value) ?? freeText(value, false),
    url: scrubUrl,
    headers: (headers) =>
      headers.map((header) => ({ name: header.name, value: headerValue(header) })),
    body: (body) =>
      body.kind === "text" ? { ...body, text: bodyText(body.text, body.mimeType) } : body,
    labelled: (label, value) => {
      const sensitivity = classify(label);
      return sensitivity ? secret(value, sensitivity) : freeText(value, false);
    },
    newTokens: () => [...added].map(([value, id]) => ({ id, value })),
  };
}
