import {
  POOLS,
  THIRD_ROUND_TASKS,
  swapFactors,
  taskForOperation,
  type Operation,
  type Task
} from "./tasks";
import { shuffle, type RandomSource } from "./shuffle";

export function createPool(
  round: 1 | 2,
  poolIndex: number,
  random: RandomSource = Math.random,
  operation: Operation = "multiply"
): Task[] {
  const pool = POOLS[poolIndex];

  if (!pool) {
    throw new Error(`Unknown pool index: ${poolIndex}`);
  }

  const baseTasks =
    round === 1
      ? [...pool]
      : pool.map((task) => swapFactors(task));

  const tasks = baseTasks.map((task) => taskForOperation(task, operation));

  return shuffle(tasks, random);
}

export function createRoundOne(
  random: RandomSource = Math.random,
  operation: Operation = "multiply"
): Task[] {
  return POOLS.flatMap((_, poolIndex) =>
    createPool(1, poolIndex, random, operation)
  );
}

export function createRoundTwo(
  random: RandomSource = Math.random,
  operation: Operation = "multiply"
): Task[] {
  return POOLS.flatMap((_, poolIndex) =>
    createPool(2, poolIndex, random, operation)
  );
}

export function createRoundThree(
  random: RandomSource = Math.random,
  operation: Operation = "multiply"
): Task[] {
  const tasks = THIRD_ROUND_TASKS.map((task) => taskForOperation(task, operation));
  return shuffle(tasks, random);
}
