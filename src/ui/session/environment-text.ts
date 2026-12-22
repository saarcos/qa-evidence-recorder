import type { Environment } from "@/core/model/environment";

export function environmentText(environment: Environment | null): string {
  if (!environment) return "Environment not available.";
  const { browser, operatingSystem, viewport, zoom, devicePixelRatio, language, timeZone } =
    environment;
  return [
    browser,
    operatingSystem,
    `${String(viewport.width)} × ${String(viewport.height)} px`,
    `zoom ${String(Math.round(zoom * 100))}%`,
    `pixel ratio ${String(Number(devicePixelRatio.toFixed(2)))}`,
    language,
    timeZone,
  ].join(" · ");
}
