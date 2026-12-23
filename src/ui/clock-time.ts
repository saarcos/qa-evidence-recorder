export const clockTime = (epochMs: number) =>
  new Date(epochMs).toLocaleTimeString("en", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });

export const shortTime = (epochMs: number) =>
  new Date(epochMs).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });
