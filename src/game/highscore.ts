import type { Operation } from "./tasks";

export type IdentitySource = "jamf" | "manual" | "local";

export interface StudentIdentity {
  studentId: string;
  name: string;
  className: string | null;
  source: IdentitySource;
}

export interface EarnedStars {
  stern1?: boolean;
  stern2?: boolean;
  stern3?: boolean;
}

export interface HighscoreRecord extends EarnedStars {
  studentId: string;
  name: string;
  className: string | null;
  score: number;
  achievedAt: string;
}

export interface PendingSyncRecord {
  record: HighscoreRecord;
  queuedAt: string;
}

export interface HighscoreEvaluation {
  previousBest: HighscoreRecord | null;
  isNewPersonalBest: boolean;
  personalBest: HighscoreRecord;
}

export interface CompletedGamesRecord {
  studentId: string;
  completedGames: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PROFILE_KEY = "einmaleins.student.profile.v1";
const HIGHSCORE_KEY = "einmaleins.student.highscore.v1";
const COMPLETED_GAMES_KEY = "einmaleins.student.completed-games.v1";
const SYNC_QUEUE_KEY = "einmaleins.highscore.sync-queue.v1";
const STAR_UNLOCKS_KEY = "einmaleins.student.star-unlocks.v1";

const PERSONAL_BACKGROUND_THRESHOLDS = [
  { games: 10000, asset: "10000.webp" },
  { games: 200, asset: "200.webp" },
  { games: 100, asset: "100.webp" },
  { games: 50, asset: "50.webp" },
  { games: 10, asset: "10.webp" }
] as const;

const memoryStorage = new Map<string, string>();

const memoryStorageAdapter: StorageLike = {
  getItem: (key) => memoryStorage.get(key) ?? null,
  setItem: (key, value) => memoryStorage.set(key, value),
  removeItem: (key) => memoryStorage.delete(key)
};

function getStorage(): StorageLike {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }

  return memoryStorageAdapter;
}

function operationStorageKey(baseKey: string, operation: Operation = "multiply"): string {
  return operation === "multiply" ? baseKey : `${baseKey}.${operation}`;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = getStorage().getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

function writeJson<T>(key: string, value: T): void {
  getStorage().setItem(key, JSON.stringify(value));
}

function createStudentId(): string {
  const cryptoApi = typeof globalThis.crypto !== "undefined" ? globalThis.crypto : undefined;

  if (cryptoApi?.randomUUID) {
    return cryptoApi.randomUUID();
  }

  return `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function getPersonalBackgroundAsset(completedGames: number): string | null {
  const threshold = PERSONAL_BACKGROUND_THRESHOLDS.find((entry) => completedGames >= entry.games);
  return threshold?.asset ?? null;
}

export function loadCompletedGames(
  studentId = loadStudentIdentity().studentId,
  operation: Operation = "multiply"
): number {
  const key = operationStorageKey(COMPLETED_GAMES_KEY, operation);
  const record = readJson<CompletedGamesRecord>(key);

  if (!record || record.studentId !== studentId) {
    return 0;
  }

  const completedGames = Number.isFinite(record.completedGames)
    ? Math.max(0, Math.floor(record.completedGames))
    : 0;

  if (completedGames !== record.completedGames) {
    writeJson(key, { studentId, completedGames });
  }

  return completedGames;
}

export function recordCompletedGame(
  studentId: string,
  score: number,
  operation: Operation = "multiply"
): number {
  const previousCompletedGames = loadCompletedGames(studentId, operation);
  const completedGames = score >= 10000
    ? Math.max(previousCompletedGames + 1, 10000)
    : previousCompletedGames + 1;

  writeJson<CompletedGamesRecord>(operationStorageKey(COMPLETED_GAMES_KEY, operation), {
    studentId,
    completedGames
  });

  return completedGames;
}

export function loadStudentIdentity(): StudentIdentity {
  const stored = readJson<StudentIdentity>(PROFILE_KEY);

  if (stored?.studentId && stored.name) {
    return {
      ...stored,
      source: stored.source ?? "local"
    };
  }

  const identity: StudentIdentity = {
    studentId: createStudentId(),
    name: "Schüler",
    className: null,
    source: "local"
  };

  writeJson(PROFILE_KEY, identity);
  return identity;
}

export function saveStudentIdentity(identity: StudentIdentity): void {
  if (!identity.studentId || !identity.name.trim()) {
    throw new Error("A student id and name are required.");
  }

  writeJson(PROFILE_KEY, {
    ...identity,
    name: identity.name.trim(),
    className: identity.className?.trim() || null
  });
}

interface StarUnlockRecord {
  studentId: string;
  stern2: boolean;
}

function loadStarUnlocks(operation: Operation = "multiply"): StarUnlockRecord[] {
  return readJson<StarUnlockRecord[]>(operationStorageKey(STAR_UNLOCKS_KEY, operation)) ?? [];
}

function hasSecondStarUnlock(studentId: string, operation: Operation = "multiply"): boolean {
  return loadStarUnlocks(operation).some((entry) => entry.studentId === studentId && entry.stern2 === true);
}

export function unlockSecondStar(
  studentId: string,
  operation: Operation = "multiply"
): HighscoreRecord | null {
  const unlocks = loadStarUnlocks(operation);
  const existingUnlock = unlocks.find((entry) => entry.studentId === studentId);
  if (existingUnlock) {
    existingUnlock.stern2 = true;
  } else {
    unlocks.push({ studentId, stern2: true });
  }
  writeJson(operationStorageKey(STAR_UNLOCKS_KEY, operation), unlocks);

  const personalBest = loadPersonalHighscore(studentId, operation);
  if (!personalBest || personalBest.stern2 === true) {
    return personalBest;
  }

  const updatedRecord = { ...personalBest, stern2: true };
  writeJson(operationStorageKey(HIGHSCORE_KEY, operation), updatedRecord);
  return updatedRecord;
}

export function loadPersonalHighscore(
  studentId = loadStudentIdentity().studentId,
  operation: Operation = "multiply"
): HighscoreRecord | null {
  const key = operationStorageKey(HIGHSCORE_KEY, operation);
  const record = readJson<HighscoreRecord>(key);

  if (!record || record.studentId !== studentId) {
    return null;
  }

  const sanitizedRecord: HighscoreRecord = {
    ...record,
    stern1: record.stern1 === true,
    stern2: record.stern2 === true || hasSecondStarUnlock(studentId, operation),
    stern3: record.stern3 === true
  };

  if (
    sanitizedRecord.stern1 !== record.stern1
    || sanitizedRecord.stern2 !== record.stern2
    || sanitizedRecord.stern3 !== record.stern3
  ) {
    writeJson(key, sanitizedRecord);
  }

  return sanitizedRecord;
}

export function evaluateResult(
  student: StudentIdentity,
  score: number,
  achievedAtOrStars: string | EarnedStars = new Date().toISOString(),
  additionalStarsOrOperation: EarnedStars | Operation = {},
  operationOverride?: Operation
): HighscoreEvaluation {
  if (!Number.isInteger(score) || score < 0) {
    throw new Error("Score must be a non-negative integer.");
  }

  const operation: Operation = operationOverride
    ?? (typeof additionalStarsOrOperation === "string" ? additionalStarsOrOperation : "multiply");
  const additionalStars: EarnedStars = typeof additionalStarsOrOperation === "string"
    ? {}
    : additionalStarsOrOperation;

  const achievedAt = typeof achievedAtOrStars === "string"
    ? achievedAtOrStars
    : new Date().toISOString();
  const earnedStars: EarnedStars = typeof achievedAtOrStars === "string"
    ? additionalStars
    : achievedAtOrStars;

  const previousBest = loadPersonalHighscore(student.studentId, operation);
  const isNewPersonalBest = previousBest === null || score > previousBest.score;

  const mergedStars: EarnedStars = {
    stern1: previousBest?.stern1 === true || earnedStars.stern1 === true,
    stern2: previousBest?.stern2 === true || earnedStars.stern2 === true || hasSecondStarUnlock(student.studentId, operation),
    stern3: previousBest?.stern3 === true || earnedStars.stern3 === true
  };

  const starsChanged = previousBest === null
    || mergedStars.stern1 !== (previousBest.stern1 === true)
    || mergedStars.stern2 !== (previousBest.stern2 === true)
    || mergedStars.stern3 !== (previousBest.stern3 === true);

  const personalBest: HighscoreRecord = isNewPersonalBest
    ? {
        studentId: student.studentId,
        name: student.name.trim(),
        className: student.className?.trim() || null,
        score,
        achievedAt,
        ...mergedStars
      }
    : starsChanged
      ? {
          ...previousBest!,
          ...mergedStars
        }
      : previousBest!;

  if (isNewPersonalBest || starsChanged) {
    writeJson(operationStorageKey(HIGHSCORE_KEY, operation), personalBest);
  }

  recordCompletedGame(student.studentId, score, operation);

  return {
    previousBest,
    isNewPersonalBest,
    personalBest
  };
}

export function loadPendingSyncRecords(operation: Operation = "multiply"): PendingSyncRecord[] {
  return readJson<PendingSyncRecord[]>(operationStorageKey(SYNC_QUEUE_KEY, operation)) ?? [];
}

export function queuePendingSyncRecord(
  record: HighscoreRecord,
  queuedAt = new Date().toISOString(),
  operation: Operation = "multiply"
): void {
  const queue = loadPendingSyncRecords(operation);
  const existing = queue.find((entry) => entry.record.studentId === record.studentId);

  if (existing) {
    if (existing.record.score > record.score) {
      existing.record = {
        ...existing.record,
        stern1: existing.record.stern1 === true || record.stern1 === true,
        stern2: existing.record.stern2 === true || record.stern2 === true,
        stern3: existing.record.stern3 === true || record.stern3 === true
      };
      existing.queuedAt = queuedAt;
    } else {
      existing.record = {
        ...record,
        stern1: existing.record.stern1 === true || record.stern1 === true,
        stern2: existing.record.stern2 === true || record.stern2 === true,
        stern3: existing.record.stern3 === true || record.stern3 === true
      };
      existing.queuedAt = queuedAt;
    }
  } else {
    queue.push({ record: { ...record }, queuedAt });
  }

  writeJson(operationStorageKey(SYNC_QUEUE_KEY, operation), queue);
}

export function removePendingSyncRecord(
  studentId: string,
  score: number,
  operation: Operation = "multiply"
): void {
  const queue = loadPendingSyncRecords(operation);
  const remaining = queue.filter(
    (entry) => !(entry.record.studentId === studentId && entry.record.score === score)
  );

  if (remaining.length === 0) {
    clearPendingSyncRecords(operation);
    return;
  }

  writeJson(operationStorageKey(SYNC_QUEUE_KEY, operation), remaining);
}

export function clearPendingSyncRecords(operation: Operation = "multiply"): void {
  getStorage().removeItem(operationStorageKey(SYNC_QUEUE_KEY, operation));
}

export function resetHighscoreStorageForTests(): void {
  memoryStorage.clear();
}
