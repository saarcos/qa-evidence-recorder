import type { EvidenceBatch, SessionStore } from "./ports";

export function announceWrites(
  store: SessionStore,
  announce: (batch?: EvidenceBatch) => void,
): SessionStore {
  return {
    ...store,
    async save(batch) {
      await store.save(batch);
      announce(batch);
    },
    async deleteSession(sessionId) {
      await store.deleteSession(sessionId);
      announce();
    },
  };
}
