import "./style.css";
import "./orientation-lock.js";
import { GameEngine, GAME_DURATION_MS } from "./game/engine";
import { GameController } from "./game/gameController";
import { OPERATIONS, OPERATION_META, isOperation, type Operation } from "./game/tasks";
import { multiplierForStreak } from "./game/scoring";
import { applyManagedStudentIdentity, loadManagedStudentIdentity } from "./game/jamfIdentity";
import { recordFrameUnlocks } from "./game/frameUnlocks";
import { evaluateResult, loadPersonalHighscore, loadStudentIdentity, saveStudentIdentity, type HighscoreEvaluation, type StudentIdentity } from "./game/highscore";
import { queueHighscoreForSync, syncPendingHighscores } from "./game/highscoreSync";
import { createLeaderboardClient } from "./game/leaderboard";
import { initHighscoreFlow } from "./game/highscoreFlow";
import { prepareStartupImages } from "./startupImages";
import "./start-class-mascot.css";

const TOTAL_TASKS = 136;
const ANSWER_FEEDBACK_RED_MS = 750;
const ANSWER_FEEDBACK_RESULT_MS = 750;
const WRONG_ANSWER_TOTAL_MS = ANSWER_FEEDBACK_RED_MS + ANSWER_FEEDBACK_RESULT_MS;
const BUILD_RELOAD_SESSION_KEY = "einmaleins:version-reload";
const DEVELOPMENT_SERVICE_WORKER_KEY = "einmaleins:development-service-worker-disabled";

const IDENTITY_URL_PARAMS = [
  "studentId", "jamfStudentId", "userId", "UserId", "jamfUserId",
  "firstName", "FirstName", "vorname", "jamfFirstName",
  "lastName", "LastName", "nachname", "jamfLastName",
  "fullName", "FullName", "studentFullName", "jamfFullName",
  "studentName", "name", "jamfStudentName",
  "deviceGroups", "DeviceGroups", "deviceGroup", "DeviceGroup", "devicegroups", "jamfDeviceGroups",
  "userGroups", "UserGroups", "usergroups", "groups", "jamfGroups",
  "className", "class", "jamfClass"
] as const;

document.documentElement.style.setProperty(
  "--alien-image-url",
  `url("${import.meta.env.BASE_URL}Alien.webp")`
);

function isDevelopmentDeployment(): boolean {
  return window.location.pathname.includes("/Einmaleins/test/");
}

async function disableDevelopmentServiceWorker(): Promise<void> {
  if (!isDevelopmentDeployment() || !("serviceWorker" in navigator)) return;

  const currentPath = window.location.pathname;
  const registrations = (await navigator.serviceWorker.getRegistrations())
    .filter((registration) => {
      const scopePath = new URL(registration.scope).pathname;
      return currentPath.startsWith(scopePath);
    });
  if (registrations.length === 0) {
    sessionStorage.removeItem(DEVELOPMENT_SERVICE_WORKER_KEY);
    return;
  }

  const alreadyReloaded = sessionStorage.getItem(DEVELOPMENT_SERVICE_WORKER_KEY) === "1";
  await Promise.all(registrations.map((registration) => registration.unregister()));

  if (navigator.serviceWorker.controller && !alreadyReloaded) {
    sessionStorage.setItem(DEVELOPMENT_SERVICE_WORKER_KEY, "1");
    window.location.reload();
    await new Promise<void>(() => undefined);
  }

  if (!navigator.serviceWorker.controller) {
    sessionStorage.removeItem(DEVELOPMENT_SERVICE_WORKER_KEY);
  }
}

type Screen = "operation" | "start" | "game" | "result";
type PracticeMode = "highscore" | "free";
type AnswerPresentation = {
  factorA: string;
  factorB: string;
  entered: string;
  expected: string;
  status: "wrong-red" | "wrong-black" | "correct-green";
} | null;
type TaskCardAnimation = "shake" | "pop";

function getRequiredElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Required UI element not found: ${selector}`);
  return element;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatTime(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatDurationLabel(durationMs: number): string {
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  if (totalSeconds % 60 === 0) {
    const minutes = totalSeconds / 60;
    return minutes === 1 ? "1 Minute" : `${minutes} Minuten`;
  }
  return `${totalSeconds} Sekunden`;
}

function getCurrentBuildId(): string {
  const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!manifestLink) return "dev";
  const buildId = new URL(manifestLink.href, document.baseURI).searchParams.get("build");
  if (!buildId || buildId === "__BUILD_ID__") return "dev";
  return buildId;
}

function getGreetingName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

function scrubManagedIdentityFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    let changed = false;

    for (const key of IDENTITY_URL_PARAMS) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }

    if (url.hash) {
      const hashParams = new URLSearchParams(url.hash.replace(/^#\??/, ""));
      let hashChanged = false;
      for (const key of IDENTITY_URL_PARAMS) {
        if (hashParams.has(key)) {
          hashParams.delete(key);
          hashChanged = true;
        }
      }
      if (hashChanged) {
        const nextHash = hashParams.toString();
        url.hash = nextHash ? `#${nextHash}` : "";
        changed = true;
      }
    }

    if (changed) {
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  } catch {
    // URL-Bereinigung darf den App-Start niemals blockieren.
  }
}

const CURRENT_BUILD_ID = getCurrentBuildId();
let buildCheckPromise: Promise<boolean> | null = null;

async function checkForLatestBuild(): Promise<boolean> {
  if (CURRENT_BUILD_ID === "dev") return true;
  if (buildCheckPromise !== null) return buildCheckPromise;

  buildCheckPromise = (async () => {
    try {
      const response = await fetch(`./version.json?from=${encodeURIComponent(CURRENT_BUILD_ID)}&t=${Date.now()}`, {
        cache: "no-store",
        headers: { "cache-control": "no-cache" }
      });
      if (!response.ok) return true;

      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object" || !("buildId" in payload) || typeof payload.buildId !== "string") {
        return true;
      }

      const latestBuildId = payload.buildId;
      if (!latestBuildId || latestBuildId === CURRENT_BUILD_ID) {
        sessionStorage.removeItem(BUILD_RELOAD_SESSION_KEY);
        return true;
      }

      const attemptedReload = sessionStorage.getItem(BUILD_RELOAD_SESSION_KEY);
      if (attemptedReload === `${CURRENT_BUILD_ID}->${latestBuildId}`) return true;

      sessionStorage.setItem(BUILD_RELOAD_SESSION_KEY, `${CURRENT_BUILD_ID}->${latestBuildId}`);
      const url = new URL(window.location.href);
      url.searchParams.set("build", latestBuildId);
      url.searchParams.set("refresh", String(Date.now()));
      window.location.replace(url.href);
      return false;
    } catch {
      return true;
    }
  })();

  return buildCheckPromise;
}

const app = getRequiredElement<HTMLDivElement>("#app");
let engine = new GameEngine();
let controller = new GameController(engine);
let screen: Screen = "operation";
let selectedOperation: Operation = "multiply";
let practiceMode: PracticeMode = "highscore";
let wrongAnswerTimer: number | null = null;
let answerFeedbackTimer: number | null = null;
let gameTimer: number | null = null;
let answerPresentation: AnswerPresentation = null;
let resultEvaluation: HighscoreEvaluation | null = null;
let student: StudentIdentity = loadResolvedStudentIdentity();

function loadResolvedStudentIdentity(): StudentIdentity {
  const managedIdentity = loadManagedStudentIdentity();
  if (managedIdentity) {
    const resolvedIdentity: StudentIdentity = { ...managedIdentity, source: "jamf" };
    applyManagedStudentIdentity(managedIdentity, (identity) => saveStudentIdentity(identity));
    scrubManagedIdentityFromUrl();
    return resolvedIdentity;
  }
  return loadStudentIdentity();
}

function refreshManagedStudentIdentity(): boolean {
  const previousIdentity = student;
  const nextIdentity = loadResolvedStudentIdentity();
  const changed =
    previousIdentity.studentId !== nextIdentity.studentId
    || previousIdentity.name !== nextIdentity.name
    || previousIdentity.className !== nextIdentity.className
    || previousIdentity.source !== nextIdentity.source;

  student = nextIdentity;
  return changed;
}

function flushPendingHighscores(): void {
  for (const operation of OPERATIONS) {
    const client = createLeaderboardClient(undefined, undefined, operation);
    void syncPendingHighscores(client, operation).catch(() => {
      // Ausstehende Eintraege bleiben fuer den naechsten Online-Versuch erhalten.
    });
  }
}

function handleManagedIdentityRefresh(): void {
  const changed = refreshManagedStudentIdentity();
  if (changed && screen === "operation") {
    renderOperationScreen();
  } else if (changed && screen === "start") {
    renderStartScreen();
  }
  flushPendingHighscores();
}

function animateTaskCard(kind: TaskCardAnimation): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const taskCard = document.querySelector<HTMLElement>(".game-screen #task-card");
  if (!taskCard) return;
  const keyframes = kind === "shake"
    ? [
        { transform: "translateX(0)" },
        { transform: "translateX(-1.8vw)" },
        { transform: "translateX(1.6vw)" },
        { transform: "translateX(-1.35vw)" },
        { transform: "translateX(1.15vw)" },
        { transform: "translateX(-0.95vw)" },
        { transform: "translateX(0)" }
      ]
    : [
        { rotate: "0deg", scale: "1" },
        { rotate: "-0.8deg", scale: "1.035" },
        { rotate: "0.35deg", scale: "0.992" },
        { rotate: "-0.15deg", scale: "1.008" },
        { rotate: "0deg", scale: "1" }
      ];
  taskCard.animate(keyframes, {
    duration: kind === "shake" ? 760 : 420,
    easing: "cubic-bezier(.36,.07,.19,.97)",
    fill: "none"
  });
}

function renderOperationScreen(): void {
  screen = "operation";
  student = loadResolvedStudentIdentity();
  const greetingName = getGreetingName(student.name);
  document.title = "Einmaleins";

  const tilesHtml = OPERATIONS.map((operation) => {
    const meta = OPERATION_META[operation];
    const best = loadPersonalHighscore(student.studentId, operation);
    return `<button type="button" class="mode-card operation-card operation-card-${operation}" data-operation="${operation}" aria-label="${escapeHtml(meta.ariaLabel)}"><span class="operation-symbol" aria-hidden="true">${escapeHtml(meta.symbol)}</span><span class="operation-label">${escapeHtml(meta.label)}</span>${best ? `<span class="operation-best">Rekord: ${best.score}</span>` : ""}</button>`;
  }).join("");

  app.innerHTML = `<main class="app-shell start-screen operation-screen"><section class="welcome-card operation-welcome-card" aria-labelledby="operation-title"><p class="eyebrow">Rechenspiel</p><p class="student-greeting">Hallo, ${escapeHtml(greetingName)}!</p><h1 id="operation-title">Was möchtest du üben?</h1><p class="welcome-copy">Wähle eine Rechenart aus und starte deine Runde.</p><div class="operation-actions" aria-label="Rechenart wählen">${tilesHtml}</div></section></main>`;

  document.querySelectorAll<HTMLButtonElement>("[data-operation]").forEach((button) =>
    button.addEventListener("click", () => {
      const rawOperation = button.dataset.operation;
      if (!isOperation(rawOperation)) return;
      selectedOperation = rawOperation;
      renderStartScreen();
    })
  );
}

function renderStartScreen(profileMessage = ""): void {
  screen = "start";
  student = loadResolvedStudentIdentity();
  const opMeta = OPERATION_META[selectedOperation];
  document.title = opMeta.label;
  const personalHighscore = loadPersonalHighscore(student.studentId, selectedOperation);
  const showManualProfile = student.source !== "jamf";
  const greetingName = getGreetingName(student.name);
  const durationLabel = formatDurationLabel(GAME_DURATION_MS);

  app.innerHTML = `<main class="app-shell start-screen" data-operation="${selectedOperation}"><section class="welcome-card" aria-labelledby="welcome-title"><button type="button" class="back-operation-button" id="back-to-operations">← Rechenart wechseln</button><div class="brand-mark brand-mark-large" aria-hidden="true">${escapeHtml(opMeta.symbol)}</div><p class="eyebrow">${escapeHtml(opMeta.label)}</p><p class="student-greeting">Hallo, ${escapeHtml(greetingName)}!</p><h1 id="welcome-title">Bereit für eine Runde?</h1><p class="welcome-copy">Löse so viele Aufgaben wie du kannst. Du hast dafür ${escapeHtml(durationLabel)} Zeit.</p>${personalHighscore ? `<div class="personal-best" aria-label="Persönlicher Highscore"><span>Dein persönlicher Highscore</span><strong>${personalHighscore.score} Punkte</strong></div>` : ""}${showManualProfile ? `<details class="profile-panel"><summary>Spielerprofil bearbeiten</summary><form id="profile-form" class="profile-form"><label><span>Name</span><input id="student-name" name="name" type="text" maxlength="30" autocomplete="name" value="${escapeHtml(student.name)}" required /></label><label><span>Klasse <small>(optional)</small></span><input id="student-class" name="className" type="text" maxlength="20" autocomplete="off" value="${escapeHtml(student.className ?? "")}" /></label><button type="submit" class="profile-save">Profil speichern</button><p id="profile-status" class="profile-status" aria-live="polite">${escapeHtml(profileMessage)}</p></form></details>` : `<p class="managed-profile-note">Name und Klassenangabe wurden von der Schulverwaltung übernommen.</p>`}<div class="mode-actions" aria-label="Übungsmodus wählen"><button type="button" class="mode-card mode-card-primary" data-mode="highscore"><span class="mode-title">Üben mit Highscore</span><span class="mode-copy">Spiele mit persönlicher Rekordauswertung und Highscore-Hinweis.</span></button><button type="button" class="mode-card" data-mode="free"><span class="mode-title">Üben ohne Highscore</span><span class="mode-copy">Spiele ohne Highscore-Fokus; dein persönlicher Rekord wird am Ende trotzdem geprüft.</span></button></div></section></main>`;

  getRequiredElement<HTMLButtonElement>("#back-to-operations").addEventListener("click", () => {
    renderOperationScreen();
  });

  if (showManualProfile) {
    getRequiredElement<HTMLFormElement>("#profile-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const nameInput = getRequiredElement<HTMLInputElement>("#student-name");
      const classInput = getRequiredElement<HTMLInputElement>("#student-class");
      const trimmedName = nameInput.value.trim();
      if (!trimmedName) {
        getRequiredElement<HTMLElement>("#profile-status").textContent = "Bitte gib einen Namen ein.";
        nameInput.focus();
        return;
      }
      saveStudentIdentity({
        ...student,
        name: trimmedName,
        className: classInput.value.trim() || null,
        source: "manual"
      });
      renderStartScreen("Profil gespeichert.");
      document.querySelector<HTMLDetailsElement>(".profile-panel")?.setAttribute("open", "");
    });
  }

  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((button) =>
    button.addEventListener("click", () => {
      practiceMode = button.dataset.mode === "free" ? "free" : "highscore";
      startGame();
    })
  );
}

function renderGameScreen(): void {
  const opMeta = OPERATION_META[selectedOperation];
  document.title = opMeta.label;
  const initialTimeText = formatTime(GAME_DURATION_MS);
  app.innerHTML = `<main class="app-shell game-screen" data-operation="${selectedOperation}"><header class="game-header" aria-label="Spielstatus"><div class="brand-block"><div class="brand-mark" aria-hidden="true">${escapeHtml(opMeta.symbol)}</div><div><p class="eyebrow">${escapeHtml(opMeta.label)}</p><p class="round" id="round">Level 1</p></div></div><div class="header-stats"><div class="stat-card stat-score"><span class="stat-label">Punkte</span><strong id="score">0</strong></div><div class="stat-card stat-time"><span class="stat-label">Zeit</span><strong id="time">${initialTimeText}</strong></div></div></header><div class="progress-track" aria-label="Fortschritt"><div class="progress-bar" id="progress"></div></div><section class="game-content" aria-label="Aktuelle Aufgabe"><div class="task-card" id="task-card"><p class="task-caption" id="task-caption"><span id="round-caption"><span class="status-caption-label">Level</span><strong class="status-caption-value">1</strong></span><span id="task-number-caption"><span class="status-caption-label">Aufgabe</span><strong class="status-caption-value">1</strong></span></p><div class="task-equation" aria-live="polite" aria-label="Rechenaufgabe"><span id="factor-a">?</span><span class="operator" aria-hidden="true">${escapeHtml(opMeta.symbol)}</span><span id="factor-b">?</span><span class="operator" aria-hidden="true">=</span><span class="answer-box" id="answer">?</span></div><div class="feedback-area" aria-live="polite" aria-atomic="true"><p id="feedback" class="feedback feedback-neutral">Gib deine Antwort ein.</p><p id="streak" class="streak" hidden>Serie ×1</p></div></div></section><p class="keyboard-hint">Tipp: Du kannst am PC auch die Zifferntasten 0–9 verwenden.</p><section class="keypad" aria-label="Zahlenfeld">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => `<button type="button" class="keypad-key" data-digit="${digit}">${digit}</button>`).join("")}<button type="button" class="keypad-key keypad-zero" data-digit="0">0</button></section></main>`;

  document.querySelectorAll<HTMLButtonElement>("[data-digit]").forEach((button) => {
    button.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      handleDigit(Number(button.dataset.digit));
    });
    button.addEventListener("click", (event) => {
      if (event.detail !== 0) return;
      handleDigit(Number(button.dataset.digit));
    });
  });

  renderGameState();
}

function handleDigit(digit: number): void {
  if (screen !== "game") return;
  const stateBefore = controller.getState();
  if (stateBefore.input.status !== "waiting") return;
  const stateAfter = controller.pressDigit(digit);
  const outcome = stateAfter.lastDigitOutcome;
  if (!outcome) {
    renderGameState();
    return;
  }

  clearAnswerFeedbackTimer();
  answerPresentation = {
    factorA: String(outcome.task[0]),
    factorB: String(outcome.task[1]),
    entered: outcome.entered,
    expected: String(outcome.expectedAnswer),
    status: outcome.kind === "wrong" ? "wrong-red" : "correct-green"
  };
  renderGameState();

  if (outcome.kind === "partial-correct") return;
  if (outcome.kind === "wrong") animateTaskCard("shake");
  if (outcome.kind === "correct") animateTaskCard("pop");

  const feedbackDelay = ANSWER_FEEDBACK_RESULT_MS;
  answerFeedbackTimer = window.setTimeout(() => {
    answerFeedbackTimer = null;
    if (answerPresentation === null) return;
    if (outcome.kind === "correct") {
      answerPresentation = null;
      renderGameState();
      return;
    }
    answerPresentation = { ...answerPresentation, status: "wrong-black" };
    renderGameState();
    answerFeedbackTimer = window.setTimeout(() => {
      answerFeedbackTimer = null;
      if (answerPresentation === null) return;
      answerPresentation = null;
      renderGameState();
    }, ANSWER_FEEDBACK_RESULT_MS);
  }, feedbackDelay);

  if (outcome.kind === "wrong") scheduleNextTaskAfterWrongAnswer();
}

function handleKeyboardInput(event: KeyboardEvent): void {
  if (screen !== "game" || event.repeat) return;
  if (/^[0-9]$/.test(event.key)) {
    event.preventDefault();
    handleDigit(Number(event.key));
  }
}

function renderGameState(): void {
  if (screen !== "game") return;
  const state = controller.getState();
  const game = state.game;
  const task = game.currentTask;
  const multiplier = multiplierForStreak(game.streak);
  const round = getRequiredElement<HTMLElement>("#round");
  const roundCaption = getRequiredElement<HTMLElement>("#round-caption");
  const taskNumberCaption = getRequiredElement<HTMLElement>("#task-number-caption");
  const score = getRequiredElement<HTMLElement>("#score");
  const time = getRequiredElement<HTMLElement>("#time");
  const progress = getRequiredElement<HTMLElement>("#progress");
  const factorA = getRequiredElement<HTMLElement>("#factor-a");
  const factorB = getRequiredElement<HTMLElement>("#factor-b");
  const answer = getRequiredElement<HTMLElement>("#answer");
  const feedback = getRequiredElement<HTMLElement>("#feedback");
  const streak = getRequiredElement<HTMLElement>("#streak");
  const taskCard = getRequiredElement<HTMLElement>("#task-card");

  round.textContent = `Level ${game.round}`;
  roundCaption.innerHTML = `<span class="status-caption-label">Level</span><strong class="status-caption-value">${game.round}</strong>`;
  taskNumberCaption.innerHTML = `<span class="status-caption-label">Aufgabe</span><strong class="status-caption-value">${Math.min(game.completedTasks + 1, TOTAL_TASKS)}</strong>`;
  if (score.dataset.displayManaged !== "true") score.textContent = String(game.score);
  time.textContent = formatTime(game.elapsedMs);
  progress.style.width = `${Math.min((game.completedTasks / TOTAL_TASKS) * 100, 100)}%`;

  if (answerPresentation !== null) {
    factorA.textContent = answerPresentation.factorA;
    factorB.textContent = answerPresentation.factorB;
    answer.textContent = answerPresentation.status === "wrong-black"
      ? answerPresentation.expected
      : answerPresentation.entered;
    answer.classList.remove("answer-feedback-wrong", "answer-feedback-correct");
    if (answerPresentation.status === "wrong-red") answer.classList.add("answer-feedback-wrong");
    if (answerPresentation.status === "correct-green" || answerPresentation.status === "wrong-black") {
      answer.classList.add("answer-feedback-correct");
    }
  } else {
    if (task === null) {
      factorA.textContent = "?";
      factorB.textContent = "?";
    } else {
      factorA.textContent = String(task[0]);
      factorB.textContent = String(task[1]);
    }
    answer.textContent = state.input.entered || "?";
    answer.classList.remove("answer-feedback-wrong", "answer-feedback-correct");
  }

  feedback.className = "feedback";
  taskCard.classList.remove("is-correct", "is-wrong");
  if (state.lastAnswer === null || state.input.entered) {
    feedback.textContent = "Gib deine Antwort ein.";
    feedback.classList.add("feedback-neutral");
  } else if (state.lastAnswer.correct) {
    feedback.textContent = `Richtig! +${state.lastAnswer.points} Punkte`;
    feedback.classList.add("feedback-correct");
    taskCard.classList.add("is-correct");
  } else {
    feedback.textContent = `Falsch. Die Antwort ist ${state.lastAnswer.expectedAnswer}.`;
    feedback.classList.add("feedback-wrong");
    taskCard.classList.add("is-wrong");
  }

  if (game.streak >= 3) {
    streak.hidden = false;
    streak.textContent = `Serie ×${multiplier}`;
  } else {
    streak.hidden = true;
  }
}

function clearAnswerFeedbackTimer(): void {
  if (answerFeedbackTimer !== null) {
    window.clearTimeout(answerFeedbackTimer);
    answerFeedbackTimer = null;
  }
  answerPresentation = null;
}

function renderResultScreen(): void {
  clearGameTimer();
  clearAnswerFeedbackTimer();
  screen = "result";
  const game = controller.getState().game;
  const opMeta = OPERATION_META[selectedOperation];
  const won = game.phase === "won";
  const durationLabel = formatDurationLabel(GAME_DURATION_MS);
  const headline = won ? "Geschafft!" : "Dein Ergebnis steht fest:";
  const message = won ? `Du hast alle Aufgaben vor Ablauf der ${durationLabel} gelöst.` : "";
  const highscoreMessage = resultEvaluation?.isNewPersonalBest
    ? "🏆 Neuer persönlicher Highscore!"
    : `Persönlicher Rekord: ${resultEvaluation?.personalBest.score ?? loadPersonalHighscore(student.studentId, selectedOperation)?.score ?? 0}`;
  const greetingName = getGreetingName(student.name);
  const earnedStars = [
    resultEvaluation?.personalBest.stern1 === true,
    resultEvaluation?.personalBest.stern2 === true,
    resultEvaluation?.personalBest.stern3 === true
  ];

  app.innerHTML = `<main class="app-shell result-screen" data-operation="${selectedOperation}"><section class="result-card" aria-labelledby="result-title"><div class="result-icon" aria-hidden="true">${won ? "✓" : "★"}</div><p class="eyebrow">${escapeHtml(opMeta.label)}</p><p class="result-greeting">Gut gespielt, ${escapeHtml(greetingName)}!</p><h1 id="result-title">${headline}</h1><p class="result-copy">${escapeHtml(message)}</p><div class="result-stars" aria-label="Freigeschaltete Sterne">${earnedStars.map((earned, index) => `<img src="./Stern${index + 1}.webp" alt="Stern ${index + 1} ${earned ? "freigeschaltet" : "noch nicht freigeschaltet"}" class="${earned ? "" : "is-muted"}" />`).join("")}</div><div class="result-stats" aria-label="Spielergebnis"><div class="result-stat"><span class="stat-label">Punkte</span><strong>${game.score}</strong></div><div class="result-stat"><span class="stat-label">Aufgaben</span><strong>${game.completedTasks} / ${TOTAL_TASKS}</strong></div><div class="result-stat"><span class="stat-label">Modus</span><strong>${practiceMode === "highscore" ? "Mit Highscore" : "Ohne Highscore"}</strong></div></div><div class="result-highscore" aria-live="polite">${highscoreMessage}</div><div class="result-footer-actions"><button type="button" class="result-button" id="again">Nochmal spielen</button><button type="button" class="result-button result-button-secondary" id="change-operation">Rechenart wechseln</button></div></section></main>`;

  getRequiredElement<HTMLButtonElement>("#again").addEventListener("click", () => {
    clearWrongAnswerTimer();
    startGame();
  });

  getRequiredElement<HTMLButtonElement>("#change-operation").addEventListener("click", () => {
    clearWrongAnswerTimer();
    clearGameTimer();
    clearAnswerFeedbackTimer();
    renderOperationScreen();
  });
}

function startGame(): void {
  clearGameTimer();
  clearAnswerFeedbackTimer();
  clearWrongAnswerTimer();
  engine = new GameEngine(Math.random, undefined, undefined, selectedOperation);
  controller = new GameController(engine);
  controller.start(selectedOperation);
  screen = "game";
  answerPresentation = null;
  resultEvaluation = null;
  renderGameScreen();

  gameTimer = window.setInterval(() => {
    controller.tick();
    renderGameState();
    if (controller.getState().game.phase !== "playing") {
      clearGameTimer();
      const game = controller.getState().game;
      recordFrameUnlocks(student.studentId, game.errorRate, game.round, selectedOperation);
      resultEvaluation = evaluateResult(student, game.score, {
        stern1: game.stern1,
        stern3: game.stern3
      }, selectedOperation);

      const recordToSync = resultEvaluation.personalBest;
      const client = createLeaderboardClient(undefined, undefined, selectedOperation);
      void client.submit(recordToSync, false).catch(() => {
        queueHighscoreForSync(recordToSync, selectedOperation);
      });

      renderResultScreen();
    }
  }, 80);
}

function scheduleNextTaskAfterWrongAnswer(): void {
  clearWrongAnswerTimer();
  wrongAnswerTimer = window.setTimeout(() => {
    wrongAnswerTimer = null;
    if (screen !== "game") return;
    controller.advanceAfterWrongAnswer();
    renderGameState();
  }, WRONG_ANSWER_TOTAL_MS);
}

function clearWrongAnswerTimer(): void {
  if (wrongAnswerTimer !== null) {
    window.clearTimeout(wrongAnswerTimer);
    wrongAnswerTimer = null;
  }
}

function clearGameTimer(): void {
  if (gameTimer !== null) {
    window.clearInterval(gameTimer);
    gameTimer = null;
  }
}

window.addEventListener("keydown", handleKeyboardInput);
window.addEventListener("pageshow", handleManagedIdentityRefresh);
window.addEventListener("online", flushPendingHighscores);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") handleManagedIdentityRefresh();
});

async function activateSpaceTheme(): Promise<void> {
  const stylesheet = document.getElementById("space-theme-stylesheet");
  if (!(stylesheet instanceof HTMLLinkElement)) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    }, 6_000);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      stylesheet.removeEventListener("load", onLoad);
      stylesheet.removeEventListener("error", onError);
    };

    const onLoad = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Das Space-Theme konnte nicht geladen werden."));
    };

    stylesheet.addEventListener("load", onLoad, { once: true });
    stylesheet.addEventListener("error", onError, { once: true });
    stylesheet.media = "all";

    if (stylesheet.sheet) onLoad();
  });
}

async function bootstrapApp(): Promise<void> {
  await disableDevelopmentServiceWorker();

  if (!(await checkForLatestBuild())) {
    return;
  }

  await prepareStartupImages();
  try {
    await activateSpaceTheme();
  } catch (error) {
    console.warn("Space-Theme konnte nicht geladen werden; Start erfolgt mit Basis-Styling.", error);
  }

  initHighscoreFlow();
  refreshManagedStudentIdentity();
  renderOperationScreen();
  document.getElementById("startup-loading-screen")?.remove();
  // Auth & offene Syncs nicht-blockierend im Hintergrund vorwaermen (lazy chunk),
  // damit der Startscreen klein bleibt und der Highscore-Button am Spielende sofort reagiert.
  void import("./firebase")
    .then(({ ensureFirebaseAuth }) => ensureFirebaseAuth())
    .then(() => flushPendingHighscores())
    .catch(() => {
      flushPendingHighscores();
    });
}

void bootstrapApp();
