import type { SecretVault, SessionStore } from "./ports";

export async function deleteSession(
  sessionId: string,
  { store, vault }: { store: SessionStore; vault: SecretVault },
): Promise<void> {
  await vault.clear(sessionId);
  await store.deleteSession(sessionId);
}
