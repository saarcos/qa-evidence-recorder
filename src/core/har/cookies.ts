import type { Header } from "../model/network";

export interface HarCookie {
  name: string;
  value: string;
  path?: string;
  domain?: string;
  expires?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
}

const linesOf = (headers: Header[], wanted: string) =>
  headers
    .filter(({ name }) => name.toLowerCase() === wanted)
    .flatMap(({ value }) => value.split("\n"));

function pair(part: string): { name: string; value: string } {
  const separator = part.indexOf("=");
  return separator === -1
    ? { name: "", value: part.trim() }
    : { name: part.slice(0, separator).trim(), value: part.slice(separator + 1).trim() };
}

function attribute(part: string): Partial<HarCookie> {
  const { name, value } = part.includes("=") ? pair(part) : { name: part.trim(), value: "" };
  switch (name.toLowerCase()) {
    case "path":
      return { path: value };
    case "domain":
      return { domain: value };
    case "samesite":
      return { sameSite: value };
    case "httponly":
      return { httpOnly: true };
    case "secure":
      return { secure: true };
    case "expires": {
      const expires = new Date(value);
      return Number.isNaN(expires.getTime()) ? {} : { expires: expires.toISOString() };
    }
    default:
      return {};
  }
}

export const requestCookies = (headers: Header[]): HarCookie[] =>
  linesOf(headers, "cookie")
    .flatMap((line) => line.split(";"))
    .filter((part) => part.trim() !== "")
    .map(pair);

export const responseCookies = (headers: Header[]): HarCookie[] =>
  linesOf(headers, "set-cookie").map((line) => {
    const [first = "", ...attributes] = line.split(";");
    return attributes.reduce<HarCookie>(
      (cookie, part) => ({ ...cookie, ...attribute(part) }),
      pair(first),
    );
  });
