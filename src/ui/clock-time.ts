export const clockTime = (epochMs: number) =>
  new Date(epochMs).toLocaleTimeString("en", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });

export const shortTime = (epochMs: number) =>
  new Date(epochMs).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });

const twoDigits = (value: number) => String(value).padStart(2, "0");

export function elapsedTime(milliseconds: number): string {
  const seconds = Math.max(Math.floor(milliseconds / 1_000), 0);
  const hours = Math.floor(seconds / 3_600);
  const rest = `${twoDigits(Math.floor(seconds / 60) % 60)}:${twoDigits(seconds % 60)}`;
  return hours === 0 ? rest : `${String(hours)}:${rest}`;
}
