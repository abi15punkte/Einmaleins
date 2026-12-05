export type Task = readonly [number, number];

export type Operation = "multiply" | "add" | "subtract" | "divide";

export interface OperationMeta {
  id: Operation;
  label: string;
  symbol: string;
  ariaLabel: string;
}

export const OPERATIONS: readonly Operation[] = [
  "multiply",
  "add",
  "subtract",
  "divide"
] as const;

export const OPERATION_META: Readonly<Record<Operation, OperationMeta>> = {
  multiply: {
    id: "multiply",
    label: "Einmaleins",
    symbol: "·",
    ariaLabel: "Einmaleins (Multiplikation)"
  },
  add: {
    id: "add",
    label: "Addition",
    symbol: "+",
    ariaLabel: "Addition (Plus)"
  },
  subtract: {
    id: "subtract",
    label: "Subtraktion",
    symbol: "\u2212",
    ariaLabel: "Subtraktion (Minus)"
  },
  divide: {
    id: "divide",
    label: "Division",
    symbol: ":",
    ariaLabel: "Division (Geteilt)"
  }
};

export function isOperation(value: unknown): value is Operation {
  return value === "multiply" || value === "add" || value === "subtract" || value === "divide";
}

export const POOLS: readonly (readonly Task[])[] = [
  [
    [2, 2],
    [3, 2],
    [4, 2],
    [5, 2],
    [3, 3],
    [4, 4]
  ],
  [
    [6, 2],
    [4, 3],
    [5, 5],
    [6, 5],
    [7, 2],
    [5, 3]
  ],
  [
    [8, 2],
    [9, 2],
    [6, 3],
    [5, 4],
    [6, 4],
    [7, 3]
  ],
  [
    [8, 3],
    [9, 3],
    [7, 4],
    [8, 4],
    [9, 4],
    [6, 6]
  ],
  [
    [7, 5],
    [8, 5],
    [9, 5],
    [7, 7],
    [8, 8],
    [9, 9]
  ],
  [
    [7, 6],
    [8, 6],
    [9, 6],
    [8, 7],
    [9, 8],
    [9, 7]
  ]
] as const;

export const THIRD_ROUND_TASKS: readonly Task[] = [
  [2, 2],
  [3, 2],
  [2, 3],
  [4, 2],
  [2, 4],
  [5, 2],
  [2, 5],
  [6, 2],
  [2, 6],
  [7, 2],
  [2, 7],
  [8, 2],
  [2, 8],
  [9, 2],
  [2, 9],
  [3, 3],
  [4, 3],
  [3, 4],
  [5, 3],
  [3, 5],
  [6, 3],
  [3, 6],
  [7, 3],
  [3, 7],
  [8, 3],
  [3, 8],
  [9, 3],
  [3, 9],
  [4, 4],
  [5, 4],
  [4, 5],
  [6, 4],
  [4, 6],
  [7, 4],
  [4, 7],
  [8, 4],
  [4, 8],
  [9, 4],
  [4, 9],
  [5, 5],
  [6, 5],
  [5, 6],
  [7, 5],
  [5, 7],
  [8, 5],
  [5, 8],
  [9, 5],
  [5, 9],
  [6, 6],
  [7, 6],
  [6, 7],
  [8, 6],
  [6, 8],
  [9, 6],
  [6, 9],
  [7, 7],
  [8, 7],
  [7, 8],
  [9, 7],
  [7, 9],
  [8, 8],
  [9, 8],
  [8, 9],
  [9, 9]
] as const;

export function taskKey(task: Task): string {
  return `${task[0]}x${task[1]}`;
}

export function multiply(task: Task): number {
  return task[0] * task[1];
}

export function swapFactors(task: Task): Task {
  return [task[1], task[0]];
}

/**
 * Leitet aus einem Basis-Zahlenpaar [u, v] die angezeigten Operanden [left, right]
 * fuer die gewaehlte Rechenart ab:
 * - multiply / add: [u, v] -> u · v bzw. u + v
 * - subtract:       [u + v, v] -> (u + v) − v = u (bei u >= v groesseres Ergebnis, bei u <= v kleineres)
 * - divide:         [u * v, v] -> (u * v) : v = u (bei u >= v groesseres Ergebnis, bei u <= v kleineres)
 */
export function taskForOperation(pair: Task, operation: Operation = "multiply"): Task {
  const [a, b] = pair;
  switch (operation) {
    case "multiply":
    case "add":
      return [a, b];
    case "subtract":
      return [a + b, b];
    case "divide":
      return [a * b, b];
  }
}

export function evaluateTask(task: Task, operation: Operation = "multiply"): number {
  const [left, right] = task;
  switch (operation) {
    case "multiply":
      return left * right;
    case "add":
      return left + right;
    case "subtract":
      return left - right;
    case "divide":
      if (right === 0) {
        throw new Error("Division by zero is not allowed.");
      }
      return left / right;
  }
}
