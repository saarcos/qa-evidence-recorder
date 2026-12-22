import type { Browser } from "wxt/browser";
import type { SecretVault } from "@/application/ports";
import type { RecoverableToken } from "@/core/redaction/markers";

export type VaultArea = Pick<
  Browser.storage.StorageArea,
  "get" | "set" | "remove"
>;

const prefixFor = (sessionId: string) => `token:${sessionId}:`;

const isQuotaError = (error: unknown) =>
  error instanceof Error && /quota/i.test(error.message);

export function createSecretVault(area: VaultArea): SecretVault {
  async function store(
    prefix: string,
    tokens: RecoverableToken[],
  ): Promise<boolean> {
    try {
      await area.set(
        Object.fromEntries(tokens.map(({ id, value }) => [prefix + id, value])),
      );
      return true;
    } catch (error) {
      if (isQuotaError(error)) return false;
      throw error;
    }
  }

  async function tokens(sessionId: string): Promise<RecoverableToken[]> {
    const prefix = prefixFor(sessionId);
    return Object.entries(await area.get(null)).flatMap(([key, value]) =>
      key.startsWith(prefix) && typeof value === "string"
        ? [{ id: key.slice(prefix.length), value }]
        : [],
    );
  }

  return {
    tokens,

    async add(sessionId, added) {
      const prefix = prefixFor(sessionId);
      if (added.length === 0 || (await store(prefix, added)))
        return { unstoredIds: [] };
      const unstoredIds: string[] = [];
      for (const token of added) {
        if (!(await store(prefix, [token]))) unstoredIds.push(token.id);
      }
      return { unstoredIds };
    },

    async clear(sessionId) {
      const prefix = prefixFor(sessionId);
      await area.remove((await tokens(sessionId)).map(({ id }) => prefix + id));
    },
  };
}
