import type { Operation } from "./tasks";

export type FrameId = "B" | "S" | "G";

export interface FrameUnlocks {
  rahmenB: boolean;
  rahmenS: boolean;
  rahmenG: boolean;
}

interface StoredFrameUnlocks extends FrameUnlocks {
  studentId: string;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const FRAME_UNLOCKS_KEY = "einmaleins.student.frame-unlocks.v1";
const memoryStorage = new Map<string, string>();

const memoryStorageAdapter: StorageLike = {
  getItem: (key) => memoryStorage.get(key) ?? null,
  setItem: (key, value) => { memoryStorage.set(key, value); }
};

function getStorage(): StorageLike {
  if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  return memoryStorageAdapter;
}

function frameUnlocksKey(operation: Operation = "multiply"): string {
  return operation === "multiply" ? FRAME_UNLOCKS_KEY : `${FRAME_UNLOCKS_KEY}.${operation}`;
}

function loadStoredFrameUnlocks(operation: Operation = "multiply"): StoredFrameUnlocks[] {
  try {
    const raw = getStorage().getItem(frameUnlocksKey(operation));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is StoredFrameUnlocks => {
      if (!entry || typeof entry !== "object") return false;
      const value = entry as Record<string, unknown>;
      return typeof value.studentId === "string"
        && typeof value.rahmenB === "boolean"
        && typeof value.rahmenS === "boolean"
        && typeof value.rahmenG === "boolean";
    });
  } catch {
    return [];
  }
}

function saveStoredFrameUnlocks(records: StoredFrameUnlocks[], operation: Operation = "multiply"): void {
  getStorage().setItem(frameUnlocksKey(operation), JSON.stringify(records));
}

export function evaluateFrameUnlocks(errorRate: number | null, reachedLevel: number): FrameUnlocks {
  if (errorRate === null || reachedLevel < 2) {
    return { rahmenB: false, rahmenS: false, rahmenG: false };
  }

  return {
    rahmenB: errorRate < 0.10,
    rahmenS: errorRate < 0.05,
    rahmenG: errorRate === 0
  };
}

export function loadFrameUnlocks(studentId: string, operation: Operation = "multiply"): FrameUnlocks {
  const record = loadStoredFrameUnlocks(operation).find((entry) => entry.studentId === studentId);
  return {
    rahmenB: record?.rahmenB === true,
    rahmenS: record?.rahmenS === true,
    rahmenG: record?.rahmenG === true
  };
}

export function mergeFrameUnlocks(
  studentId: string,
  remoteUnlocks: Partial<FrameUnlocks>,
  operation: Operation = "multiply"
): FrameUnlocks {
  const records = loadStoredFrameUnlocks(operation);
  const existing = records.find((entry) => entry.studentId === studentId);
  const merged: StoredFrameUnlocks = {
    studentId,
    rahmenB: existing?.rahmenB === true || remoteUnlocks.rahmenB === true,
    rahmenS: existing?.rahmenS === true || remoteUnlocks.rahmenS === true,
    rahmenG: existing?.rahmenG === true || remoteUnlocks.rahmenG === true
  };

  if (existing) {
    Object.assign(existing, merged);
  } else {
    records.push(merged);
  }

  saveStoredFrameUnlocks(records, operation);
  return {
    rahmenB: merged.rahmenB,
    rahmenS: merged.rahmenS,
    rahmenG: merged.rahmenG
  };
}

export function recordFrameUnlocks(
  studentId: string,
  errorRate: number | null,
  reachedLevel: number,
  operation: Operation = "multiply"
): FrameUnlocks {
  const records = loadStoredFrameUnlocks(operation);
  const existing = records.find((entry) => entry.studentId === studentId);
  const earned = evaluateFrameUnlocks(errorRate, reachedLevel);
  const merged: StoredFrameUnlocks = {
    studentId,
    rahmenB: existing?.rahmenB === true || earned.rahmenB,
    rahmenS: existing?.rahmenS === true || earned.rahmenS,
    rahmenG: existing?.rahmenG === true || earned.rahmenG
  };

  if (existing) {
    Object.assign(existing, merged);
  } else {
    records.push(merged);
  }

  saveStoredFrameUnlocks(records, operation);
  return {
    rahmenB: merged.rahmenB,
    rahmenS: merged.rahmenS,
    rahmenG: merged.rahmenG
  };
}

export function highestUnlockedFrame(unlocks: FrameUnlocks): FrameId | null {
  if (unlocks.rahmenG) return "G";
  if (unlocks.rahmenS) return "S";
  if (unlocks.rahmenB) return "B";
  return null;
}

export function resetFrameUnlocksStorageForTests(): void {
  memoryStorage.clear();
}

export type LeaderboardEntry = import("./leaderboard").LeaderboardEntry;
