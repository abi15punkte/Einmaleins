import {
  createPool,
  createRoundThree
} from "./rounds";
import { pointsForCorrectAnswer } from "./scoring";
import { evaluateTask, type Operation, type Task } from "./tasks";
import type { RandomSource } from "./shuffle";

const DEFAULT_GAME_DURATION_MS = 10 * 60 * 1000;
const MIN_GAME_DURATION_MS = 5_000;
const MAX_GAME_DURATION_MS = 60 * 60 * 1000;

function resolveGameDurationMs(): number {
  const raw = typeof import.meta !== "undefined" ? import.meta.env?.VITE_GAME_DURATION_MS : undefined;
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= MIN_GAME_DURATION_MS && parsed <= MAX_GAME_DURATION_MS) {
      return Math.floor(parsed);
    }
  }
  return DEFAULT_GAME_DURATION_MS;
}

export const GAME_DURATION_MS = resolveGameDurationMs();

export type GamePhase =
  | "ready"
  | "playing"
  | "won"
  | "timeUp";

export type RoundNumber = 1 | 2 | 3;

export interface Clock { now(): number; }

export interface GameState {
  phase: GamePhase;
  operation: Operation;
  round: RoundNumber;
  poolIndex: number;
  remainingTasks: Task[];
  currentTask: Task | null;
  score: number;
  streak: number;
  elapsedMs: number;
  taskElapsedMs: number;
  completedTasks: number;
  errorCount: number;
  answeredQuestions: number;
  errorRate: number | null;
  stern1: boolean;
  stern3: boolean;
}

export interface AnswerResult {
  correct: boolean;
  points: number;
  expectedAnswer: number;
  state: GameState;
}

export type RoundCompletionHandler = (round: RoundNumber, state: GameState) => void;
const systemClock: Clock = { now: () => Date.now() };

function calculateErrorRate(errorCount: number, answeredQuestions: number): number | null {
  return answeredQuestions > 0 ? errorCount / answeredQuestions : null;
}

function initialState(operation: Operation = "multiply"): GameState {
  return {
    phase: "ready",
    operation,
    round: 1,
    poolIndex: 0,
    remainingTasks: [],
    currentTask: null,
    score: 0,
    streak: 0,
    elapsedMs: 0,
    taskElapsedMs: 0,
    completedTasks: 0,
    errorCount: 0,
    answeredQuestions: 0,
    errorRate: null,
    stern1: false,
    stern3: false
  };
}

export class GameEngine {
  private state: GameState;
  private operation: Operation;
  private readonly random: RandomSource;
  private readonly clock: Clock;
  private readonly onRoundComplete: RoundCompletionHandler | undefined;
  private startedAt: number | null = null;
  private taskStartedAt: number | null = null;

  constructor(
    random: RandomSource = Math.random,
    clock: Clock = systemClock,
    onRoundComplete?: RoundCompletionHandler,
    operation: Operation = "multiply"
  ) {
    this.random = random;
    this.clock = clock;
    this.onRoundComplete = onRoundComplete;
    this.operation = operation;
    this.state = initialState(operation);
  }

  getState(): GameState {
    return {
      ...this.state,
      elapsedMs: this.state.phase === "playing"
        ? Math.max(0, GAME_DURATION_MS - this.state.elapsedMs)
        : this.state.phase === "ready" ? GAME_DURATION_MS : 0,
      remainingTasks: [...this.state.remainingTasks]
    };
  }

  start(operation?: Operation): GameState {
    if (this.state.phase !== "ready") throw new Error("The game has already started.");
    if (operation !== undefined) {
      this.operation = operation;
    }
    this.startedAt = this.clock.now();
    this.state = { ...initialState(this.operation), phase: "playing" };
    this.loadPool(1, 0);
    return this.getState();
  }

  answer(answer: number): AnswerResult {
    this.updateTime();
    if (this.state.phase !== "playing") throw new Error("The game is not currently playing.");
    if (this.state.currentTask === null) throw new Error("There is no active task.");
    if (!Number.isInteger(answer) || answer < 0 || answer > 99) throw new Error("Answer must be an integer between 0 and 99.");

    const task = this.state.currentTask;
    const expectedAnswer = evaluateTask(task, this.operation);
    if (answer !== expectedAnswer) {
      this.state = {
        ...this.state,
        streak: 0,
        errorCount: this.state.errorCount + 1,
        answeredQuestions: this.state.answeredQuestions + 1
      };
      return { correct: false, points: 0, expectedAnswer, state: this.getState() };
    }

    const nextStreak = this.state.streak + 1;
    const points = pointsForCorrectAnswer(this.state.taskElapsedMs / 1000, nextStreak);
    this.state = {
      ...this.state,
      score: this.state.score + points,
      streak: nextStreak,
      completedTasks: this.state.completedTasks + 1,
      answeredQuestions: this.state.answeredQuestions + 1,
      stern1: this.state.stern1 || nextStreak >= 20,
      remainingTasks: this.state.remainingTasks.filter((remainingTask) => remainingTask[0] !== task[0] || remainingTask[1] !== task[1]),
      currentTask: null
    };
    this.advanceAfterCorrectAnswer();
    return { correct: true, points, expectedAnswer, state: this.getState() };
  }

  skipCurrentTask(): GameState {
    this.updateTime();
    if (this.state.phase !== "playing" || this.state.currentTask === null) return this.getState();
    const currentTask = this.state.currentTask;
    const currentIndex = this.state.remainingTasks.findIndex((task) => task[0] === currentTask[0] && task[1] === currentTask[1]);
    if (currentIndex === -1) return this.getState();
    const remainingTasks = [...this.state.remainingTasks];
    const [skippedTask] = remainingTasks.splice(currentIndex, 1);
    if (skippedTask !== undefined) remainingTasks.push(skippedTask);
    this.state = { ...this.state, remainingTasks };
    this.setNextTask();
    return this.getState();
  }

  tick(): GameState { this.updateTime(); return this.getState(); }

  private finalize(phase: "won" | "timeUp", stern3 = false): void {
    this.state = {
      ...this.state,
      phase,
      currentTask: null,
      stern3: this.state.stern3 || stern3,
      errorRate: calculateErrorRate(this.state.errorCount, this.state.answeredQuestions)
    };
    this.taskStartedAt = null;
  }

  private updateTime(): void {
    if (this.state.phase !== "playing" || this.startedAt === null) return;
    const now = this.clock.now();
    const elapsedMs = Math.max(0, Math.min(now - this.startedAt, GAME_DURATION_MS));
    const taskElapsedMs = this.taskStartedAt === null ? 0 : Math.max(0, now - this.taskStartedAt);
    this.state = { ...this.state, elapsedMs, taskElapsedMs };
    if (elapsedMs >= GAME_DURATION_MS) this.finalize("timeUp");
  }

  private loadPool(round: RoundNumber, poolIndex: number): void {
    const tasks: Task[] = round === 1 || round === 2
      ? createPool(round, poolIndex, this.random, this.operation)
      : createRoundThree(this.random, this.operation);
    this.state = { ...this.state, round, poolIndex, remainingTasks: [...tasks], currentTask: tasks[0] ?? null, taskElapsedMs: 0 };
    this.taskStartedAt = this.state.currentTask === null ? null : this.clock.now();
  }

  private advanceAfterCorrectAnswer(): void {
    if (this.state.elapsedMs >= GAME_DURATION_MS) {
      this.finalize("timeUp");
      return;
    }
    if (this.state.remainingTasks.length > 0) { this.setNextTask(); return; }
    const completedRound = this.state.round;
    if (completedRound === 1) {
      if (this.state.poolIndex < 5) { this.loadPool(1, this.state.poolIndex + 1); return; }
      this.onRoundComplete?.(completedRound, this.getState());
      this.loadPool(2, 0);
      return;
    }
    if (completedRound === 2) {
      if (this.state.poolIndex < 5) { this.loadPool(2, this.state.poolIndex + 1); return; }
      this.onRoundComplete?.(completedRound, this.getState());
      this.loadPool(3, 0);
      return;
    }
    this.onRoundComplete?.(completedRound, this.getState());
    this.finalize("won", true);
  }

  private setNextTask(): void {
    const nextTask = this.state.remainingTasks[0] ?? null;
    this.state = { ...this.state, currentTask: nextTask, taskElapsedMs: 0 };
    this.taskStartedAt = nextTask === null ? null : this.clock.now();
  }
}
