import type { SessionStore } from "./ports";

export async function countUntitledBugs(
  store: Pick<SessionStore, "sessions" | "bugs">,
): Promise<number> {
  const [latest] = await store.sessions();
  if (!latest) return 0;
  return (await store.bugs(latest.id)).filter(({ status }) => status === "draft").length;
}
