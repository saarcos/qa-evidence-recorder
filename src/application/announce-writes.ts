import type { SessionStore } from "./ports";

export function announceWrites(store: SessionStore, announce: () => void): SessionStore {
  return {
    ...store,
    async save(batch) {
      await store.save(batch);
      announce();
    },
    async deleteSession(sessionId) {
      await store.deleteSession(sessionId);
      announce();
    },
  };
}
