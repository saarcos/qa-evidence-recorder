import type { Bug, Screenshot } from "../model/bug";

const MAX_SLUG_LENGTH = 40;

const twoDigits = (value: number) => String(value).padStart(2, "0");

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-$/, "");

export const bugFolder = ({ title }: Pick<Bug, "title">, index: number) =>
  `${twoDigits(index + 1)}-${slug(title) || "untitled"}`;

export function screenshotFile({ takenAt }: Pick<Screenshot, "takenAt">, index: number): string {
  const date = new Date(takenAt);
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(twoDigits).join("");
  return `${twoDigits(index + 1)}-${time}.png`;
}
