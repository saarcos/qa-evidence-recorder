import type { TokenAvailability } from "@/application/export-session";

export function tokenNotice(tokens: TokenAvailability | null): string {
  if (!tokens) return "Checking which tokens are available…";
  const { used, missing } = tokens;
  if (used === 0) return "This session has no hidden tokens.";
  if (missing === used) {
    return "Not available: real tokens are kept only in memory and are lost when Chrome closes or the extension reloads.";
  }
  if (missing > 0) {
    return `${String(missing)} of ${String(used)} tokens are no longer in memory and will stay hidden.`;
  }
  return "Lets a developer repeat the requests. Off by default.";
}
