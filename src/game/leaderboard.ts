import { getPersonalBackgroundAsset, loadCompletedGames, loadPersonalHighscore, loadStudentIdentity, unlockSecondStar, type HighscoreRecord } from "./highscore";
import { highestUnlockedFrame, loadFrameUnlocks, mergeFrameUnlocks, type FrameUnlocks } from "./frameUnlocks";
import { isOperation, type Operation } from "./tasks";

type HighscoreRecordWithStars = HighscoreRecord & {
  stern1?: boolean;
  stern2?: boolean;
  stern3?: boolean;
};

type FirestoreSdk = typeof import("firebase/firestore") & {
  db: typeof import("../firebase").db;
  ensureFirebaseAuth: typeof import("../firebase").ensureFirebaseAuth;
};

let firestoreSdkPromise: Promise<FirestoreSdk> | null = null;
const latestLeaderboardEntries = new Map<Operation, LeaderboardEntry[]>();
const latestAllLeaderboardEntries = new Map<Operation, LeaderboardEntry[]>();
let leaderboardPortraitObserver: MutationObserver | null = null;
let secondStarChallengeLoadedForGame = false;
let secondStarChallengeLoading = false;
let secondStarTargetScore: number | null = null;
let secondStarChallengeOperation: Operation | null = null;
const lastSuccessfulLeaderboardSubmitKey = new Map<Operation, string>();

async function loadFirestoreSdk(): Promise<FirestoreSdk> {
  if (!firestoreSdkPromise) {
    firestoreSdkPromise = Promise.all([
      import("firebase/firestore"),
      import("../firebase")
    ]).then(([firestore, firebase]) => ({
      ...firestore,
      db: firebase.db,
      ensureFirebaseAuth: firebase.ensureFirebaseAuth
    }));
  }
  return firestoreSdkPromise;
}

export interface LeaderboardEntry {
  rank: number;
  studentId: string;
  name: string;
  className: string | null;
  score: number;
  stern1: boolean;
  stern2: boolean;
  stern3: boolean;
  completedGames: number;
  rahmenB: boolean;
  rahmenS: boolean;
  rahmenG: boolean;
  öffentlich: boolean;
}

interface InternalLeaderboardEntry extends LeaderboardEntry {
  timestampMs: number;
}

export interface LeaderboardClient {
  submit(record: HighscoreRecord, publicly?: boolean): Promise<void>;
  top(useCache?: boolean, publishedOnly?: boolean): Promise<LeaderboardEntry[]>;
}

export interface LeaderboardConfig {
  endpoint: string | null;
}

export function resolveHighscoreCollection(operation: Operation = "multiply"): string {
  const configured =
    typeof import.meta !== "undefined" && typeof import.meta.env?.VITE_HIGHSCORE_COLLECTION === "string"
      ? import.meta.env.VITE_HIGHSCORE_COLLECTION.trim()
      : "";
  const isDev = configured === "highscores_dev";
  const base = operation === "multiply" ? "highscores" : `highscores_${operation}`;
  return isDev ? `${base}_dev` : base;
}
const PRIVATE_DOCUMENT_SUFFIX = "__private";
const PUBLIC_DOCUMENT_SUFFIX = "__public";
const PUBLIC_LEADERBOARD_LIMIT = 100;
const TEACHER_LEADERBOARD_LIMIT = 500;
const MAX_STUDENT_ID_LENGTH = 128;
const MAX_NAME_LENGTH = 80;
const MAX_CLASS_LENGTH = 20;
const MAX_SCORE = 65_000;
const MAX_COMPLETED_GAMES = 100_000;

function firstNameOnly(value: string): string {
  return value.trim().split(/\s+/)[0] || "Schüler";
}

function leaderboardDocumentId(studentId: string, publicly: boolean): string {
  return `${studentId}${publicly ? PUBLIC_DOCUMENT_SUFFIX : PRIVATE_DOCUMENT_SUFFIX}`;
}

function timestampToMillis(value: unknown): number {
  if (value instanceof Date) {
    return value.getTime();
  }

  if (typeof value === "string") {
    const millis = Date.parse(value);
    return Number.isFinite(millis) ? millis : 0;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (value && typeof value === "object" && "toMillis" in value) {
    const toMillis = (value as { toMillis?: unknown }).toMillis;
    if (typeof toMillis === "function") {
      const millis = Number(toMillis.call(value));
      return Number.isFinite(millis) ? millis : 0;
    }
  }

  return 0;
}

function deduplicateLeaderboardEntries(entries: InternalLeaderboardEntry[]): InternalLeaderboardEntry[] {
  const entriesByStudent = new Map<string, InternalLeaderboardEntry[]>();

  for (const entry of entries) {
    const group = entriesByStudent.get(entry.studentId);
    if (group) {
      group.push(entry);
    } else {
      entriesByStudent.set(entry.studentId, [entry]);
    }
  }

  return Array.from(entriesByStudent.values()).map((group) => {
    const latest = group.reduce<InternalLeaderboardEntry | null>((current, entry) => {
      if (
        !current
        || entry.timestampMs > current.timestampMs
        || (entry.timestampMs === current.timestampMs && entry.score > current.score)
      ) {
        return entry;
      }
      return current;
    }, null)!;

    // A manually completed class value may exist in another document for the
    // same student (for example in the public/private pair). Do not let the
    // latest score record hide that information when the selected record has
    // no class yet. Never overwrite an already populated class.
    let resolved = latest;
    if (!resolved.className?.trim()) {
      const classCandidates = group
        .filter((entry) => Boolean(entry.className?.trim()))
        .sort((a, b) => {
          if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
          return b.score - a.score;
        });

      if (classCandidates[0]) {
        resolved = {
          ...resolved,
          className: classCandidates[0].className
        };
      }
    }

    // In teacher view both __public (first name only) and __private (full name)
    // documents may exist for the same student. Preserve the private full name
    // when the newest document happens to be the public one.
    if (resolved.öffentlich) {
      const privateFullName = group
        .filter((entry) => !entry.öffentlich && entry.name.trim().length > resolved.name.trim().length)
        .sort((a, b) => {
          if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
          return b.score - a.score;
        })[0];

      if (privateFullName) {
        resolved = {
          ...resolved,
          name: privateFullName.name
        };
      }
    }

    return resolved;
  });
}

function stripLeaderboardMetadata(entry: InternalLeaderboardEntry): LeaderboardEntry {
  const { timestampMs: _timestampMs, ...publicEntry } = entry;
  return publicEntry;
}


function portraitForClassName(className: string | null): string {
  const normalized = String(className ?? "").trim().toUpperCase();
  const match = normalized.match(/^M([1-9]|1[0-6])$/);
  return match ? `P${match[1]}.webp` : "P1.webp";
}

function backgroundForCompletedGames(completedGames: number): string | null {
  const asset = getPersonalBackgroundAsset(completedGames);
  return asset ? `url("${import.meta.env.BASE_URL}${asset}")` : null;
}

function frameForEntry(entry: Pick<LeaderboardEntry, "rahmenB" | "rahmenS" | "rahmenG">): string | null {
  const frame = highestUnlockedFrame({
    rahmenB: entry.rahmenB,
    rahmenS: entry.rahmenS,
    rahmenG: entry.rahmenG
  });
  if (frame === "G") return `url("${import.meta.env.BASE_URL}RahmenG.webp")`;
  if (frame === "S") return `url("${import.meta.env.BASE_URL}RahmenS.webp")`;
  if (frame === "B") return `url("${import.meta.env.BASE_URL}RahmenB.webp")`;
  return null;
}

function readElementOperation(element: Element | null): Operation {
  const raw = element?.getAttribute("data-operation");
  return isOperation(raw) ? raw : "multiply";
}

function leaderboardSubmitKey(
  record: HighscoreRecord,
  completedGames: number,
  publicly: boolean,
  frameUnlocks: FrameUnlocks = loadFrameUnlocks(record.studentId)
): string {
  const recordWithStars = record as HighscoreRecordWithStars;
  return JSON.stringify([
    record.studentId.trim(),
    publicly ? firstNameOnly(record.name) : record.name.trim(),
    record.className?.trim() || null,
    record.score,
    completedGames,
    publicly,
    recordWithStars.stern1 === true,
    recordWithStars.stern2 === true,
    recordWithStars.stern3 === true,
    frameUnlocks.rahmenB === true,
    frameUnlocks.rahmenS === true,
    frameUnlocks.rahmenG === true
  ]);
}

function hasAlreadySubmitted(
  record: HighscoreRecord,
  completedGames: number,
  publicly: boolean,
  frameUnlocks: FrameUnlocks = loadFrameUnlocks(record.studentId),
  operation: Operation = "multiply"
): boolean {
  return lastSuccessfulLeaderboardSubmitKey.get(operation) === leaderboardSubmitKey(record, completedGames, publicly, frameUnlocks);
}

function markLeaderboardSubmitted(
  record: HighscoreRecord,
  completedGames: number,
  publicly: boolean,
  frameUnlocks: FrameUnlocks = loadFrameUnlocks(record.studentId),
  operation: Operation = "multiply"
): void {
  lastSuccessfulLeaderboardSubmitKey.set(operation, leaderboardSubmitKey(record, completedGames, publicly, frameUnlocks));
}

function invalidateLeaderboardCaches(operation: Operation): void {
  latestLeaderboardEntries.delete(operation);
  latestAllLeaderboardEntries.delete(operation);
}

export function getCachedLeaderboardEntries(operation: Operation = "multiply"): LeaderboardEntry[] | null {
  return latestLeaderboardEntries.get(operation) ?? null;
}

function applyLeaderboardPortraits(): void {
  if (typeof document === "undefined") return;

  const overlay = document.querySelector<HTMLElement>(".school-highscore-overlay");
  if (!overlay) return;
  const cached = latestLeaderboardEntries.get(readElementOperation(overlay));
  if (!cached) return;

  const rows = Array.from(overlay.querySelectorAll<HTMLElement>(".school-highscore-row"));
  rows.forEach((row, index) => {
    const entry = cached[index];
    if (!entry) return;

    const mascot = row.querySelector<HTMLElement>(".school-highscore-mascot");
    const image = row.querySelector<HTMLImageElement>(".school-highscore-mascot img");
    if (!mascot) return;

    const backgroundValue = backgroundForCompletedGames(entry.completedGames) ?? "#ffffff";
    if (mascot.style.getPropertyValue("--school-highscore-mascot-background") !== backgroundValue) {
      mascot.style.setProperty("--school-highscore-mascot-background", backgroundValue);
    }

    const frameValue = frameForEntry(entry) ?? "none";
    if (mascot.style.getPropertyValue("--school-highscore-frame-image") !== frameValue) {
      mascot.style.setProperty("--school-highscore-frame-image", frameValue);
    }

    const portraitSrc = `./${portraitForClassName(entry.className)}`;
    if (image && image.getAttribute("src") !== portraitSrc) {
      image.src = portraitSrc;
    }
  });
}

function installLeaderboardPortraitObserver(): void {
  if (typeof document === "undefined" || leaderboardPortraitObserver !== null) return;

  leaderboardPortraitObserver = new MutationObserver(() => {
    applyLeaderboardPortraits();
  });
  leaderboardPortraitObserver.observe(document.body, { childList: true, subtree: true });
}

async function checkSecondStarChallenge(): Promise<void> {
  if (typeof document === "undefined") return;

  const gameScreen = document.querySelector<HTMLElement>(".game-screen");
  const timeElement = gameScreen?.querySelector<HTMLElement>("#time");
  if (!gameScreen || !timeElement) return;

  const operation = readElementOperation(gameScreen);
  if (secondStarChallengeOperation !== operation) {
    secondStarChallengeOperation = operation;
    secondStarChallengeLoadedForGame = false;
    secondStarChallengeLoading = false;
    secondStarTargetScore = null;
  }

  const match = timeElement.textContent?.trim().match(/^(\d+):(\d{2})$/);
  if (!match) return;

  const remainingSeconds = Number(match[1]) * 60 + Number(match[2]);
  if (remainingSeconds > 60) {
    secondStarChallengeLoadedForGame = false;
    secondStarChallengeLoading = false;
    secondStarTargetScore = null;
    latestLeaderboardEntries.delete(operation);
    return;
  }

  const student = loadStudentIdentity();
  const personalBest = loadPersonalHighscore(student.studentId, operation);

  if (!secondStarChallengeLoadedForGame && !secondStarChallengeLoading) {
    secondStarChallengeLoading = true;
    try {
      const entries = await createLeaderboardClient(loadLeaderboardConfig(), fetch, operation).top(false);
      secondStarTargetScore = personalBest?.stern2 === true ? null : entries[2]?.score ?? null;
      secondStarChallengeLoadedForGame = true;
    } catch (error) {
      console.error("Highscoreliste konnte für die Hintergrundvorladung nicht geladen werden.", error);
    } finally {
      secondStarChallengeLoading = false;
    }
  }

  if (personalBest?.stern2 === true) return;

  const scoreElement = gameScreen.querySelector<HTMLElement>("#score");
  if (!scoreElement) return;

  const currentScore = Number.parseInt(scoreElement.textContent?.trim() ?? "0", 10);
  if (!Number.isFinite(currentScore)) return;

  if (
    secondStarChallengeLoadedForGame
    && secondStarTargetScore !== null
    && currentScore > secondStarTargetScore
  ) {
    unlockSecondStar(student.studentId, operation);
    secondStarTargetScore = null;
  }
}

function installGameLeaderboardReadObserver(): void {
  if (typeof document === "undefined") return;

  const startObserving = (): void => {
    if (!document.body) return;

    const observer = new MutationObserver(() => {
      void checkSecondStarChallenge();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    void checkSecondStarChallenge();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startObserving, { once: true });
  } else {
    startObserving();
  }
}

export function loadLeaderboardConfig(): LeaderboardConfig {
  const endpoint = typeof import.meta !== "undefined" && typeof import.meta.env?.VITE_LEADERBOARD_URL === "string"
    ? import.meta.env.VITE_LEADERBOARD_URL.trim()
    : "";
  return { endpoint: endpoint || null };
}

export function createLeaderboardClient(
  config: LeaderboardConfig = loadLeaderboardConfig(),
  fetcher: typeof fetch = fetch,
  operation: Operation = "multiply"
): LeaderboardClient {
  const endpoint = config.endpoint?.trim().replace(/\/$/, "") ?? "";
  return endpoint ? createLegacyHttpClient(endpoint, fetcher, operation) : createFirestoreClient(operation);
}

function createFirestoreClient(operation: Operation): LeaderboardClient {
  const collectionName = resolveHighscoreCollection(operation);
  return {
    async submit(record, publicly = false) {
      if (!Number.isInteger(record.score) || record.score < 0) {
        throw new Error("Leaderboard score must be a non-negative integer.");
      }

      const studentId = record.studentId.trim();
      if (!studentId || studentId.length > MAX_STUDENT_ID_LENGTH) {
        throw new Error("Leaderboard student id is invalid.");
      }

      const fullName = record.name.trim();
      if (!fullName) throw new Error("Leaderboard name is required.");

      // DSGVO: Oeffentliche Eintraege speichern ausschliesslich den Vornamen.
      const storedName = (publicly ? firstNameOnly(fullName) : fullName).slice(0, MAX_NAME_LENGTH);
      const normalizedClass = record.className?.trim().slice(0, MAX_CLASS_LENGTH) || null;

      const recordWithStars = record as HighscoreRecordWithStars;
      const achievedTimestamp = new Date(record.achievedAt);
      if (Number.isNaN(achievedTimestamp.getTime())) throw new Error("Leaderboard timestamp is invalid.");

      const timestamp = publicly ? new Date() : achievedTimestamp;
      const completedGames = Math.min(MAX_COMPLETED_GAMES, Math.max(0, Math.floor(loadCompletedGames(studentId, operation))));
      const localFrameUnlocks = loadFrameUnlocks(studentId, operation);
      if (!publicly && hasAlreadySubmitted(record, completedGames, publicly, localFrameUnlocks, operation)) return;

      const { doc, getDoc, setDoc, Timestamp, db, ensureFirebaseAuth } = await loadFirestoreSdk();
      const user = await ensureFirebaseAuth();
      const studentDoc = doc(db, collectionName, leaderboardDocumentId(studentId, publicly));

      const existingSnapshot = await getDoc(studentDoc);
      const existingData = existingSnapshot.exists()
        ? existingSnapshot.data() as Record<string, unknown>
        : null;

      const remoteScore = typeof existingData?.punkte === "number" && Number.isInteger(existingData.punkte) && existingData.punkte >= 0
        ? existingData.punkte
        : 0;
      const remoteCompletedGames =
        typeof existingData?.completedGames === "number"
        && Number.isInteger(existingData.completedGames)
        && existingData.completedGames >= 0
          ? existingData.completedGames
          : 0;

      const mergedFrameUnlocks = mergeFrameUnlocks(studentId, {
        rahmenB: existingData?.RahmenB === true || localFrameUnlocks.rahmenB,
        rahmenS: existingData?.RahmenS === true || localFrameUnlocks.rahmenS,
        rahmenG: existingData?.RahmenG === true || localFrameUnlocks.rahmenG
      }, operation);

      const mergedScore = Math.min(MAX_SCORE, Math.max(remoteScore, record.score));
      const mergedCompletedGames = Math.min(MAX_COMPLETED_GAMES, Math.max(remoteCompletedGames, completedGames));
      const mergedStern1 = existingData?.stern1 === true || recordWithStars.stern1 === true;
      const mergedStern2 = existingData?.stern2 === true || recordWithStars.stern2 === true;
      const mergedStern3 = existingData?.stern3 === true || recordWithStars.stern3 === true;

      await setDoc(studentDoc, {
        ownerUid: user.uid,
        studentId,
        name: storedName,
        klasse: normalizedClass,
        punkte: mergedScore,
        completedGames: mergedCompletedGames,
        stern1: mergedStern1,
        stern2: mergedStern2,
        stern3: mergedStern3,
        RahmenB: mergedFrameUnlocks.rahmenB,
        RahmenS: mergedFrameUnlocks.rahmenS,
        RahmenG: mergedFrameUnlocks.rahmenG,
        öffentlich: publicly,
        timestamp: Timestamp.fromDate(timestamp)
      });

      markLeaderboardSubmitted(record, completedGames, publicly, mergedFrameUnlocks, operation);
      invalidateLeaderboardCaches(operation);
    },

    async top(useCache = true, publishedOnly = true) {
      const cachedEntries = publishedOnly
        ? latestLeaderboardEntries.get(operation)
        : latestAllLeaderboardEntries.get(operation);
      if (useCache && cachedEntries) {
        return cachedEntries;
      }

      const { getDocs, collection, orderBy, query, where, limit, db, ensureFirebaseAuth } = await loadFirestoreSdk();
      await ensureFirebaseAuth();

      const leaderboardQuery = publishedOnly
        ? query(
            collection(db, collectionName),
            where("öffentlich", "==", true),
            orderBy("punkte", "desc"),
            limit(PUBLIC_LEADERBOARD_LIMIT)
          )
        : query(
            collection(db, collectionName),
            orderBy("punkte", "desc"),
            limit(TEACHER_LEADERBOARD_LIMIT)
          );

      const snapshot = await getDocs(leaderboardQuery);

      const studentId = loadStudentIdentity().studentId;
      const allEntries = snapshot.docs
        .map((document, index) => validateFirestoreEntry(document.data() as Record<string, unknown>, index + 1))
        .sort((a, b) => b.score - a.score);

      const filteredEntries = publishedOnly
        ? allEntries.filter((entry) => entry.öffentlich)
        : allEntries;

      const entries = deduplicateLeaderboardEntries(filteredEntries)
        .sort((a, b) => b.score - a.score)
        .map((entry, index) => ({
          ...stripLeaderboardMetadata(entry),
          rank: index + 1
        }));

      const ownEntry = entries.find((entry) => entry.studentId === studentId);
      if (ownEntry) {
        const mergedLocal = mergeFrameUnlocks(studentId, {
          rahmenB: ownEntry.rahmenB,
          rahmenS: ownEntry.rahmenS,
          rahmenG: ownEntry.rahmenG
        }, operation);
        ownEntry.rahmenB = mergedLocal.rahmenB;
        ownEntry.rahmenS = mergedLocal.rahmenS;
        ownEntry.rahmenG = mergedLocal.rahmenG;
      }

      if (publishedOnly) {
        latestLeaderboardEntries.set(operation, entries);
      } else {
        latestAllLeaderboardEntries.set(operation, entries);
      }
      installLeaderboardPortraitObserver();
      applyLeaderboardPortraits();
      return entries;
    }
  };
}

function createLegacyHttpClient(endpoint: string, fetcher: typeof fetch, operation: Operation): LeaderboardClient {
  const querySuffix = operation === "multiply" ? "" : `?operation=${encodeURIComponent(operation)}`;
  return {
    async submit(record, publicly = false) {
      const completedGames = loadCompletedGames(record.studentId, operation);
      const frameUnlocks = loadFrameUnlocks(record.studentId, operation);
      if (!publicly && hasAlreadySubmitted(record, completedGames, publicly, frameUnlocks, operation)) return;

      const response = await fetcher(`${endpoint}/scores${querySuffix}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...record,
          name: (publicly ? firstNameOnly(record.name) : record.name.trim()).slice(0, MAX_NAME_LENGTH),
          completedGames,
          RahmenB: frameUnlocks.rahmenB,
          RahmenS: frameUnlocks.rahmenS,
          RahmenG: frameUnlocks.rahmenG,
          öffentlich: publicly
        })
      });
      if (!response.ok) throw new Error(`Leaderboard submit failed: ${response.status}`);
      markLeaderboardSubmitted(record, completedGames, publicly, frameUnlocks, operation);
      invalidateLeaderboardCaches(operation);
    },

    async top(useCache = true, publishedOnly = true) {
      const cachedEntries = publishedOnly
        ? latestLeaderboardEntries.get(operation)
        : latestAllLeaderboardEntries.get(operation);
      if (useCache && cachedEntries) {
        return cachedEntries;
      }

      const response = await fetcher(`${endpoint}/scores${querySuffix}`, {
        method: "GET",
        headers: { accept: "application/json" }
      });
      if (!response.ok) throw new Error(`Leaderboard fetch failed: ${response.status}`);
      const payload: unknown = await response.json();
      if (!Array.isArray(payload)) throw new Error("Leaderboard response must be an array.");

      const allEntries = payload
        .map(validateLegacyEntry)
        .sort((a, b) => b.score - a.score);
      const filteredEntries = publishedOnly ? allEntries.filter((entry) => entry.öffentlich) : allEntries;
      const entries = deduplicateLeaderboardEntries(filteredEntries)
        .sort((a, b) => b.score - a.score)
        .map((entry, index) => ({
          ...stripLeaderboardMetadata(entry),
          rank: index + 1
        }));
      if (publishedOnly) {
        latestLeaderboardEntries.set(operation, entries);
      } else {
        latestAllLeaderboardEntries.set(operation, entries);
      }
      installLeaderboardPortraitObserver();
      applyLeaderboardPortraits();
      return entries;
    }
  };
}

function validateFirestoreEntry(
  value: Record<string, unknown>,
  rank: number
): InternalLeaderboardEntry {
  const studentIdValue = value.studentId;
  const nameValue = value.name;
  const classNameValue = value.klasse;
  const scoreValue = value.punkte;
  const completedGamesValue = value.completedGames;
  const stern1Value = value.stern1;
  const stern2Value = value.stern2;
  const stern3Value = value.stern3;
  const rahmenBValue = value.RahmenB;
  const rahmenSValue = value.RahmenS;
  const rahmenGValue = value.RahmenG;
  const öffentlichValue = value.öffentlich;
  const timestampValue = value.timestamp;

  if (
    typeof studentIdValue !== "string" ||
    !studentIdValue.trim() ||
    typeof nameValue !== "string" ||
    !nameValue.trim() ||
    typeof scoreValue !== "number" ||
    !Number.isInteger(scoreValue) ||
    scoreValue < 0 ||
    (classNameValue !== null && classNameValue !== undefined && typeof classNameValue !== "string") ||
    (completedGamesValue !== undefined && (typeof completedGamesValue !== "number" || !Number.isFinite(completedGamesValue))) ||
    (stern1Value !== undefined && typeof stern1Value !== "boolean") ||
    (stern2Value !== undefined && typeof stern2Value !== "boolean") ||
    (stern3Value !== undefined && typeof stern3Value !== "boolean") ||
    (rahmenBValue !== undefined && typeof rahmenBValue !== "boolean") ||
    (rahmenSValue !== undefined && typeof rahmenSValue !== "boolean") ||
    (rahmenGValue !== undefined && typeof rahmenGValue !== "boolean")
  ) throw new Error("Invalid leaderboard entry.");

  return {
    rank,
    studentId: studentIdValue.trim(),
    name: nameValue,
    className: typeof classNameValue === "string" ? classNameValue : null,
    score: scoreValue,
    stern1: stern1Value === true,
    stern2: stern2Value === true,
    stern3: stern3Value === true,
    completedGames: typeof completedGamesValue === "number" && Number.isFinite(completedGamesValue)
      ? Math.max(0, Math.floor(completedGamesValue))
      : 0,
    rahmenB: rahmenBValue === true,
    rahmenS: rahmenSValue === true,
    rahmenG: rahmenGValue === true,
    öffentlich: öffentlichValue !== false,
    timestampMs: timestampToMillis(timestampValue)
  };
}

function validateLegacyEntry(value: unknown): InternalLeaderboardEntry {
  if (!value || typeof value !== "object") throw new Error("Invalid leaderboard entry.");
  const entry = value as Record<string, unknown>;
  const rankValue = entry.rank;
  const studentIdValue = entry.studentId;
  const nameValue = entry.name;
  const scoreValue = entry.score;
  const classNameValue = entry.className;
  const completedGamesValue = entry.completedGames;
  const stern1Value = entry.stern1;
  const stern2Value = entry.stern2;
  const stern3Value = entry.stern3;
  const rahmenBValue = entry.RahmenB;
  const rahmenSValue = entry.RahmenS;
  const rahmenGValue = entry.RahmenG;
  const öffentlichValue = entry.öffentlich;
  const timestampValue = entry.timestamp ?? entry.achievedAt;

  if (
    typeof rankValue !== "number" ||
    !Number.isInteger(rankValue) ||
    rankValue < 1 ||
    typeof studentIdValue !== "string" ||
    !studentIdValue.trim() ||
    typeof nameValue !== "string" ||
    typeof scoreValue !== "number" ||
    !Number.isInteger(scoreValue) ||
    scoreValue < 0 ||
    (completedGamesValue !== undefined && (typeof completedGamesValue !== "number" || !Number.isFinite(completedGamesValue))) ||
    (stern1Value !== undefined && typeof stern1Value !== "boolean") ||
    (stern2Value !== undefined && typeof stern2Value !== "boolean") ||
    (stern3Value !== undefined && typeof stern3Value !== "boolean") ||
    (rahmenBValue !== undefined && typeof rahmenBValue !== "boolean") ||
    (rahmenSValue !== undefined && typeof rahmenSValue !== "boolean") ||
    (rahmenGValue !== undefined && typeof rahmenGValue !== "boolean")
  ) throw new Error("Invalid leaderboard entry.");

  return {
    rank: rankValue,
    studentId: studentIdValue.trim(),
    name: nameValue,
    className: typeof classNameValue === "string" ? classNameValue : null,
    score: scoreValue,
    stern1: stern1Value === true,
    stern2: stern2Value === true,
    stern3: stern3Value === true,
    completedGames: typeof completedGamesValue === "number" && Number.isFinite(completedGamesValue)
      ? Math.max(0, Math.floor(completedGamesValue))
      : 0,
    rahmenB: rahmenBValue === true,
    rahmenS: rahmenSValue === true,
    rahmenG: rahmenGValue === true,
    öffentlich: öffentlichValue !== false,
    timestampMs: timestampToMillis(timestampValue)
  };
}

installGameLeaderboardReadObserver();
