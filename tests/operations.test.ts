import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  OPERATIONS,
  OPERATION_META,
  POOLS,
  THIRD_ROUND_TASKS,
  evaluateTask,
  swapFactors,
  taskKey,
  type Operation,
  type Task
} from "../src/game/tasks";
import {
  createPool,
  createRoundOne,
  createRoundThree,
  createRoundTwo
} from "../src/game/rounds";
import { GameEngine, type Clock } from "../src/game/engine";
import { GameController } from "../src/game/gameController";
import { createAnswerInput, expectedAnswer, pressDigit } from "../src/game/answerInput";
import {
  evaluateResult,
  loadCompletedGames,
  loadPendingSyncRecords,
  loadPersonalHighscore,
  queuePendingSyncRecord,
  resetHighscoreStorageForTests,
  saveStudentIdentity,
  unlockSecondStar,
  type StudentIdentity
} from "../src/game/highscore";
import {
  loadFrameUnlocks,
  recordFrameUnlocks,
  resetFrameUnlocksStorageForTests
} from "../src/game/frameUnlocks";
import { syncPendingHighscores } from "../src/game/highscoreSync";
import { resolveHighscoreCollection, type LeaderboardClient } from "../src/game/leaderboard";

const deterministicRandom = () => 0.5;

function createClock(initial = 0): Clock {
  return { now: () => initial };
}

function pairKey(task: Task): string {
  return `${task[0]},${task[1]}`;
}

describe("Rechenarten-Metadaten", () => {
  it("definiert alle vier Rechenarten mit korrekten Zeichen", () => {
    expect(OPERATIONS).toEqual(["multiply", "add", "subtract", "divide"]);
    expect(OPERATION_META.multiply.symbol).toBe("·");
    expect(OPERATION_META.add.symbol).toBe("+");
    expect(OPERATION_META.subtract.symbol).toBe("\u2212");
    expect(OPERATION_META.divide.symbol).toBe(":");
  });
});

describe("Addition", () => {
  it("verwendet in allen drei Leveln exakt dieselben Zahlenpaare wie Einmaleins", () => {
    expect(createRoundOne(deterministicRandom, "add").map(taskKey)).toEqual(
      createRoundOne(deterministicRandom, "multiply").map(taskKey)
    );
    expect(createRoundTwo(deterministicRandom, "add").map(taskKey)).toEqual(
      createRoundTwo(deterministicRandom, "multiply").map(taskKey)
    );
    expect(createRoundThree(deterministicRandom, "add").map(taskKey)).toEqual(
      createRoundThree(deterministicRandom, "multiply").map(taskKey)
    );
  });

  it("berechnet fuer jedes Paar die korrekte Summe", () => {
    expect(evaluateTask([2, 2], "add")).toBe(4);
    expect(evaluateTask([9, 7], "add")).toBe(16);
    expect(evaluateTask([9, 9], "add")).toBe(18);
    expect(expectedAnswer([6, 5], "add")).toBe(11);
  });
});

describe("Subtraktion (Umkehraufgaben der Addition)", () => {
  it("enthaelt in Level 1 exakt 36 Aufgaben je Pool mit dem groesseren Ergebnis (s - b = a)", () => {
    for (let poolIndex = 0; poolIndex < POOLS.length; poolIndex += 1) {
      const pool = createPool(1, poolIndex, deterministicRandom, "subtract");
      const expected = POOLS[poolIndex].map(([a, b]): Task => [a + b, b]);

      expect(pool).toHaveLength(6);
      expect(pool.map(pairKey).sort()).toEqual(expected.map(pairKey).sort());

      for (const task of pool) {
        const result = evaluateTask(task, "subtract");
        expect(result).toBeGreaterThanOrEqual(task[1]);
        expect(result).toBeGreaterThanOrEqual(2);
        expect(result).toBeLessThanOrEqual(9);
      }
    }

    const roundOne = createRoundOne(deterministicRandom, "subtract");
    expect(roundOne).toHaveLength(36);
    expect(new Set(roundOne.map(pairKey)).size).toBe(36);
  });

  it("enthaelt in Level 2 exakt 36 Aufgaben mit dem kleineren Ergebnis (s - a = b) inkl. gleicher Summanden", () => {
    for (let poolIndex = 0; poolIndex < POOLS.length; poolIndex += 1) {
      const pool = createPool(2, poolIndex, deterministicRandom, "subtract");
      const expected = POOLS[poolIndex].map(([a, b]): Task => [a + b, a]);

      expect(pool).toHaveLength(6);
      expect(pool.map(pairKey).sort()).toEqual(expected.map(pairKey).sort());

      for (const task of pool) {
        const result = evaluateTask(task, "subtract");
        expect(result).toBeLessThanOrEqual(task[1]);
        expect(result).toBeGreaterThanOrEqual(2);
        expect(result).toBeLessThanOrEqual(9);
      }
    }

    const roundTwo = createRoundTwo(deterministicRandom, "subtract");
    expect(roundTwo).toHaveLength(36);
    expect(new Set(roundTwo.map(pairKey)).size).toBe(36);

    for (let n = 2; n <= 9; n += 1) {
      expect(roundTwo).toContainEqual([n + n, n]);
    }
  });

  it("enthaelt in Level 3 alle 64 Umkehraufgaben gemischt ohne Duplikate", () => {
    const roundThree = createRoundThree(deterministicRandom, "subtract");
    const expected = THIRD_ROUND_TASKS.map(([u, v]): Task => [u + v, v]);

    expect(roundThree).toHaveLength(64);
    expect(new Set(roundThree.map(pairKey)).size).toBe(64);
    expect(roundThree.map(pairKey).sort()).toEqual(expected.map(pairKey).sort());

    // Beispiel [3, 2]: beide Umkehraufgaben 5-2=3 und 5-3=2 vorhanden
    expect(roundThree).toContainEqual([5, 2]);
    expect(roundThree).toContainEqual([5, 3]);

    // Gleiche Zahlen (z. B. 3+3 -> 6-3=3) genau einmal vorhanden
    for (let n = 2; n <= 9; n += 1) {
      expect(roundThree.filter((task) => task[0] === n + n && task[1] === n)).toHaveLength(1);
    }
  });
});

describe("Division (Umkehraufgaben des Einmaleins)", () => {
  it("enthaelt in Level 1 exakt 36 Aufgaben je Pool mit dem groesseren Ergebnis (p : b = a)", () => {
    for (let poolIndex = 0; poolIndex < POOLS.length; poolIndex += 1) {
      const pool = createPool(1, poolIndex, deterministicRandom, "divide");
      const expected = POOLS[poolIndex].map(([a, b]): Task => [a * b, b]);

      expect(pool).toHaveLength(6);
      expect(pool.map(pairKey).sort()).toEqual(expected.map(pairKey).sort());

      for (const task of pool) {
        const result = evaluateTask(task, "divide");
        expect(Number.isInteger(result)).toBe(true);
        expect(result).toBeGreaterThanOrEqual(task[1]);
        expect(result).toBeGreaterThanOrEqual(2);
        expect(result).toBeLessThanOrEqual(9);
      }
    }

    const roundOne = createRoundOne(deterministicRandom, "divide");
    expect(roundOne).toHaveLength(36);
    expect(new Set(roundOne.map(pairKey)).size).toBe(36);
  });

  it("enthaelt in Level 2 exakt 36 Aufgaben mit dem kleineren Ergebnis (p : a = b) inkl. Quadratzahlen", () => {
    for (let poolIndex = 0; poolIndex < POOLS.length; poolIndex += 1) {
      const pool = createPool(2, poolIndex, deterministicRandom, "divide");
      const expected = POOLS[poolIndex].map((pair) => {
        const [b, a] = swapFactors(pair);
        return [b * a, a] as Task;
      });

      expect(pool).toHaveLength(6);
      expect(pool.map(pairKey).sort()).toEqual(expected.map(pairKey).sort());

      for (const task of pool) {
        const result = evaluateTask(task, "divide");
        expect(Number.isInteger(result)).toBe(true);
        expect(result).toBeLessThanOrEqual(task[1]);
        expect(result).toBeGreaterThanOrEqual(2);
        expect(result).toBeLessThanOrEqual(9);
      }
    }

    const roundTwo = createRoundTwo(deterministicRandom, "divide");
    expect(roundTwo).toHaveLength(36);
    expect(new Set(roundTwo.map(pairKey)).size).toBe(36);

    for (let n = 2; n <= 9; n += 1) {
      expect(roundTwo).toContainEqual([n * n, n]);
    }
  });

  it("enthaelt in Level 3 alle 64 Umkehraufgaben gemischt ohne Duplikate", () => {
    const roundThree = createRoundThree(deterministicRandom, "divide");
    const expected = THIRD_ROUND_TASKS.map(([u, v]): Task => [u * v, v]);

    expect(roundThree).toHaveLength(64);
    expect(new Set(roundThree.map(pairKey)).size).toBe(64);
    expect(roundThree.map(pairKey).sort()).toEqual(expected.map(pairKey).sort());

    // Beispiel [3, 2]: beide Umkehraufgaben 6:2=3 und 6:3=2 vorhanden
    expect(roundThree).toContainEqual([6, 2]);
    expect(roundThree).toContainEqual([6, 3]);

    // Quadratzahlen (z. B. 9:3=3) genau einmal vorhanden
    for (let n = 2; n <= 9; n += 1) {
      expect(roundThree.filter((task) => task[0] === n * n && task[1] === n)).toHaveLength(1);
    }
  });
});

describe("GameEngine und GameController fuer alle vier Rechenarten", () => {
  it.each<Operation>(["multiply", "add", "subtract", "divide"])(
    "akzeptiert richtige Antworten, lehnt falsche ab und gewinnt nach 136 Aufgaben (%s)",
    (operation) => {
      const completedRounds: Array<{ round: number; completedTasks: number }> = [];
      const engine = new GameEngine(
        deterministicRandom,
        createClock(),
        (round, state) => {
          completedRounds.push({ round, completedTasks: state.completedTasks });
        },
        operation
      );

      const started = engine.start();
      expect(started.operation).toBe(operation);
      expect(started.currentTask).not.toBeNull();

      // Falsche Antwort wird abgelehnt und behaelt die Aufgabe im Pool
      const firstTask = started.currentTask!;
      const firstExpected = evaluateTask(firstTask, operation);
      const wrongAnswer = firstExpected === 1 ? 2 : 1;
      const wrongResult = engine.answer(wrongAnswer);

      expect(wrongResult.correct).toBe(false);
      expect(wrongResult.expectedAnswer).toBe(firstExpected);
      expect(wrongResult.state.remainingTasks).toHaveLength(6);
      expect(wrongResult.state.errorCount).toBe(1);

      // Ueberspringen verschiebt Aufgabe nach hinten, ohne Aufgaben zu verlieren
      const skipped = engine.skipCurrentTask();
      expect(skipped.remainingTasks).toHaveLength(6);
      expect(skipped.currentTask).not.toEqual(firstTask);

      // Alle 136 Aufgaben loesen
      let guard = 0;
      while (engine.getState().phase === "playing") {
        const task = engine.getState().currentTask!;
        const expected = evaluateTask(task, operation);
        const result = engine.answer(expected);
        expect(result.correct).toBe(true);
        expect(result.expectedAnswer).toBe(expected);
        guard += 1;
        expect(guard).toBeLessThanOrEqual(136);
      }

      const finished = engine.getState();
      expect(finished.phase).toBe("won");
      expect(finished.completedTasks).toBe(136);
      expect(finished.stern3).toBe(true);
      expect(completedRounds).toEqual([
        { round: 1, completedTasks: 36 },
        { round: 2, completedTasks: 72 },
        { round: 3, completedTasks: 136 }
      ]);
    }
  );

  it("verarbeitet Zifferneingaben im GameController fuer Addition, Subtraktion und Division korrekt", () => {
    // Addition mit zweistelligem Ergebnis (9 + 9 = 18)
    const addStep1 = pressDigit([9, 9], createAnswerInput(), 1, "add");
    expect(addStep1.state.status).toBe("waiting");
    const addStep2 = pressDigit([9, 9], addStep1.state, 8, "add");
    expect(addStep2.state.status).toBe("correct");
    expect(addStep2.answer).toBe(18);

    // Subtraktion und Division ueber GameController
    for (const operation of ["add", "subtract", "divide"] as const) {
      const controller = new GameController(new GameEngine(deterministicRandom, createClock()));
      const state = controller.start(operation);
      const task = state.game.currentTask!;
      const expectedText = String(evaluateTask(task, operation));

      let latest = state;
      for (const ch of expectedText) {
        latest = controller.pressDigit(Number(ch));
      }

      expect(latest.lastAnswer?.correct).toBe(true);
      expect(latest.lastAnswer?.expectedAnswer).toBe(Number(expectedText));
      expect(latest.game.completedTasks).toBe(1);
    }
  });
});

describe("Getrennte Highscores, Rahmen, Sync-Queues und Firestore-Collections je Rechenart", () => {
  const student: StudentIdentity = {
    studentId: "student-op-1",
    name: "Lina",
    className: "M4",
    source: "manual"
  };

  beforeEach(() => {
    resetHighscoreStorageForTests();
    resetFrameUnlocksStorageForTests();
    saveStudentIdentity(student);
  });

  it("trennt persoenliche Highscores, Spielezaehler, Sterne und Rahmen sauber nach Rechenart", () => {
    evaluateResult(student, 420, { stern1: true }, "multiply");
    evaluateResult(student, 780, { stern3: true }, "add");
    evaluateResult(student, 310, {}, "subtract");
    unlockSecondStar(student.studentId, "subtract");
    recordFrameUnlocks(student.studentId, 0, 2, "divide");

    expect(loadPersonalHighscore(student.studentId, "multiply")?.score).toBe(420);
    expect(loadPersonalHighscore(student.studentId, "multiply")?.stern1).toBe(true);
    expect(loadPersonalHighscore(student.studentId, "multiply")?.stern2).toBe(false);
    expect(loadPersonalHighscore(student.studentId, "multiply")?.stern3).toBe(false);

    expect(loadPersonalHighscore(student.studentId, "add")?.score).toBe(780);
    expect(loadPersonalHighscore(student.studentId, "add")?.stern1).toBe(false);
    expect(loadPersonalHighscore(student.studentId, "add")?.stern3).toBe(true);

    expect(loadPersonalHighscore(student.studentId, "subtract")?.score).toBe(310);
    expect(loadPersonalHighscore(student.studentId, "subtract")?.stern2).toBe(true);

    expect(loadPersonalHighscore(student.studentId, "divide")).toBeNull();
    expect(loadCompletedGames(student.studentId, "multiply")).toBe(1);
    expect(loadCompletedGames(student.studentId, "add")).toBe(1);
    expect(loadCompletedGames(student.studentId, "divide")).toBe(0);

    expect(loadFrameUnlocks(student.studentId, "divide")).toEqual({
      rahmenB: true,
      rahmenS: true,
      rahmenG: true
    });
    expect(loadFrameUnlocks(student.studentId, "multiply")).toEqual({
      rahmenB: false,
      rahmenS: false,
      rahmenG: false
    });
  });

  it("synchronisiert ausstehende Highscores getrennt je Rechenart", async () => {
    const addRecord = {
      studentId: student.studentId,
      name: student.name,
      className: student.className,
      score: 600,
      achievedAt: "2026-10-01T10:00:00.000Z",
      stern1: false,
      stern2: false,
      stern3: false
    };
    const subRecord = { ...addRecord, score: 450 };

    queuePendingSyncRecord(addRecord, addRecord.achievedAt, "add");
    queuePendingSyncRecord(subRecord, subRecord.achievedAt, "subtract");

    expect(loadPendingSyncRecords("multiply")).toHaveLength(0);
    expect(loadPendingSyncRecords("add")).toHaveLength(1);
    expect(loadPendingSyncRecords("subtract")).toHaveLength(1);

    const client: LeaderboardClient = {
      submit: vi.fn().mockResolvedValue(undefined),
      top: vi.fn().mockResolvedValue([])
    };

    const result = await syncPendingHighscores(client, "add");
    expect(result).toEqual({ attempted: 1, synced: 1, failed: 0 });
    expect(loadPendingSyncRecords("add")).toHaveLength(0);
    expect(loadPendingSyncRecords("subtract")).toHaveLength(1);
  });

  it("loest Firestore-Collection-Namen pro Rechenart korrekt auf (ohne Einmaleins zu veraendern)", () => {
    expect(resolveHighscoreCollection("multiply")).toBe("highscores");
    expect(resolveHighscoreCollection("add")).toBe("highscores_add");
    expect(resolveHighscoreCollection("subtract")).toBe("highscores_subtract");
    expect(resolveHighscoreCollection("divide")).toBe("highscores_divide");
  });
});
