import { openDB, type IDBPDatabase } from "idb";
import { MIGRATIONS, type EvidenceSchema, type Migration } from "./migrations";

export type EvidenceDatabase = IDBPDatabase<EvidenceSchema>;

export type DatabaseConnection = () => Promise<EvidenceDatabase>;

export const DATABASE_NAME = "qa-evidence-recorder";

export function createDatabaseConnection(
  name = DATABASE_NAME,
  migrations: readonly Migration[] = MIGRATIONS,
): DatabaseConnection {
  let current: Promise<EvidenceDatabase> | null = null;

  const forget = () => {
    current = null;
  };

  const open = async () => {
    let migrationError: unknown;
    try {
      const database = await openDB<EvidenceSchema>(name, migrations.length, {
        upgrade(upgrading, oldVersion, _newVersion, transaction) {
          transaction.done.catch(() => undefined);
          applyMigrations(
            migrations.slice(oldVersion),
            upgrading,
            transaction,
          ).catch((error: unknown) => {
            migrationError = error;
            transaction.abort();
          });
        },
        blocking() {
          forget();
          database.close();
        },
        terminated: forget,
      });
      return database;
    } catch (error) {
      throw migrationError ?? error;
    }
  };

  return () => {
    current ??= open().catch((error: unknown) => {
      forget();
      throw error;
    });
    return current;
  };
}

async function applyMigrations(
  pending: readonly Migration[],
  ...context: Parameters<Migration>
): Promise<void> {
  for (const migrate of pending) await migrate(...context);
}
