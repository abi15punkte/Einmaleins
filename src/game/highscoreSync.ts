import {
  loadPendingSyncRecords,
  removePendingSyncRecord,
  queuePendingSyncRecord,
  type PendingSyncRecord
} from "./highscore";
import type { LeaderboardClient } from "./leaderboard";
import type { Operation } from "./tasks";

export interface SyncResult {
  attempted: number;
  synced: number;
  failed: number;
}

const syncInFlightByOperation = new Map<Operation, Promise<SyncResult>>();

export function syncPendingHighscores(
  client: LeaderboardClient,
  operation: Operation = "multiply"
): Promise<SyncResult> {
  const active = syncInFlightByOperation.get(operation);
  if (active !== undefined) {
    return active;
  }

  const pendingPromise = runSyncPendingHighscores(client, operation).finally(() => {
    syncInFlightByOperation.delete(operation);
  });
  syncInFlightByOperation.set(operation, pendingPromise);

  return pendingPromise;
}

async function runSyncPendingHighscores(
  client: LeaderboardClient,
  operation: Operation
): Promise<SyncResult> {
  const pending: PendingSyncRecord[] = loadPendingSyncRecords(operation);
  let synced = 0;
  let failed = 0;

  for (const entry of pending) {
    try {
      await client.submit(entry.record);
      removePendingSyncRecord(entry.record.studentId, entry.record.score, operation);
      synced += 1;
    } catch {
      failed += 1;
    }
  }

  return {
    attempted: pending.length,
    synced,
    failed
  };
}

export function queueHighscoreForSync(
  record: PendingSyncRecord["record"],
  operation: Operation = "multiply"
): void {
  queuePendingSyncRecord(record, new Date().toISOString(), operation);
}
