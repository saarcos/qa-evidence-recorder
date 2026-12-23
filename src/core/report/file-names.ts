import type { Bug, Screenshot } from "../model/bug";

const MAX_SLUG_LENGTH = 40;

const twoDigits = (value: number) => String(value).padStart(2, "0");

export const bugNumber = (index: number) => twoDigits(index + 1);

export function localDate(at: number): string {
  const date = new Date(at);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(twoDigits).join("-");
}

export function localTime(at: number): string {
  const date = new Date(at);
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map(twoDigits).join(":");
}

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-$/, "");

export const numberedSlug = (text: string, index: number, fallback: string) =>
  `${twoDigits(index + 1)}-${slug(text) || fallback}`;

export const bugFolder = ({ title }: Pick<Bug, "title">, index: number) =>
  numberedSlug(title, index, "untitled");

export function screenshotFile({ takenAt }: Pick<Screenshot, "takenAt">, index: number): string {
  return `${twoDigits(index + 1)}-${localTime(takenAt).replaceAll(":", "")}.png`;
}
