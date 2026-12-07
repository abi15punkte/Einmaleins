import { loadPersonalHighscore, loadStudentIdentity } from "./highscore";
import { highestUnlockedFrame, type LeaderboardEntry } from "./frameUnlocks";
import { createLeaderboardClient, getCachedLeaderboardEntries } from "./leaderboard";
import { isOperation, OPERATION_META, type Operation } from "./tasks";

const CLASS_MASCOT = (className: string | null): string =>
  /^(M(?:[1-9]|1[0-6]))$/i.test(className ?? "")
    ? `./${String(className).toUpperCase()}.webp`
    : "./M1.webp";

const CLASS_PORTRAIT = (className: string | null): string =>
  /^(M(?:[1-9]|1[0-6]))$/i.test(className ?? "")
    ? `./P${String(className).toUpperCase().slice(1)}.webp`
    : "./P1.webp";

const STAR_ASSETS = ["./Stern1.webp", "./Stern2.webp", "./Stern3.webp"];

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function firstNameOnly(value: string): string {
  return value.trim().split(/\s+/)[0] || "Schüler";
}

function starHtml(entry: LeaderboardEntry): string {
  const stars = [entry.stern1, entry.stern2, entry.stern3];
  const count = stars.filter(Boolean).length;

  return `<span class="achievement-stars" aria-label="${count} von 3 Errungenschaften">${STAR_ASSETS.map((asset, index) => `<img src="${asset}" class="${stars[index] ? "" : "is-muted"}" alt="">`).join("")}</span>`;
}

function frameAssetForEntry(entry: LeaderboardEntry): string | null {
  const frame = highestUnlockedFrame({
    rahmenB: entry.rahmenB,
    rahmenS: entry.rahmenS,
    rahmenG: entry.rahmenG
  });
  if (frame === "G") return `${import.meta.env.BASE_URL}RahmenG.webp`;
  if (frame === "S") return `${import.meta.env.BASE_URL}RahmenS.webp`;
  if (frame === "B") return `${import.meta.env.BASE_URL}RahmenB.webp`;
  return null;
}

function ensurePermanentClassMascot(): void {
  const student = loadStudentIdentity();
  let mascot = document.querySelector<HTMLImageElement>(".start-class-overlay");

  if (!mascot) {
    mascot = document.createElement("img");
    mascot.className = "start-class-overlay";
    mascot.setAttribute("aria-hidden", "true");
    document.body.appendChild(mascot);
  }

  mascot.src = CLASS_MASCOT(student.className);
  mascot.alt = `Klassentier ${student.className ?? "M1"}`;
}

function setHighscoreMascotLayer(active: boolean): void {
  const mascot = document.querySelector<HTMLImageElement>(".start-class-overlay");
  if (!mascot) return;

  if (active) {
    mascot.classList.add("highscore-visible");
  } else {
    mascot.classList.remove("highscore-visible");
  }
}

function renderOverlay(entries: LeaderboardEntry[], currentStudentId: string, operation: Operation): void {
  document.querySelector<HTMLElement>(".school-highscore-overlay")?.remove();

  const overlay = document.createElement("section");
  overlay.className = "school-highscore-overlay";
  overlay.dataset.operation = operation;
  overlay.setAttribute("aria-label", `Schulweite Highscoreliste – ${OPERATION_META[operation].label}`);

  const rows = entries.map((entry) => {
    // Exakte Identifikation ueber studentId statt Vorname (verhindert falsche "Du"-Markierung bei Namensgleichheit).
    const isMe = entry.studentId === currentStudentId;
    const firstName = firstNameOnly(entry.name);
    const className = entry.className ?? "–";
    const frameAsset = frameAssetForEntry(entry);
    const rankClass = entry.rank === 1
      ? "rank-gold"
      : entry.rank === 2
        ? "rank-silver"
        : entry.rank === 3
          ? "rank-bronze"
          : "";

    return `<div class="school-highscore-row ${isMe ? "school-highscore-me" : ""} ${rankClass}"><div class="school-highscore-rank">${entry.rank}</div><div class="school-highscore-entry-meta"><span class="school-highscore-mascot"><img src="${CLASS_PORTRAIT(entry.className)}" class="school-highscore-portrait" alt="Klasse ${escapeHtml(className)}">${frameAsset ? `<img src="${frameAsset}" class="school-highscore-frame" aria-hidden="true" alt="">` : ""}</span><div class="school-highscore-name-wrap"><div class="school-highscore-name">${escapeHtml(firstName)}${isMe ? " · Du" : ""}</div><div class="school-highscore-class">Klasse ${escapeHtml(className)}</div></div></div>${starHtml(entry)}<div class="school-highscore-score">${entry.score}</div></div>`;
  }).join("");

  overlay.innerHTML = `
    <style>
      .school-highscore-top { display: none !important; }
      .school-highscore-overlay {
        position: fixed !important;
        inset: 0 !important;
        display: flex !important;
        flex-direction: column !important;
        overscroll-behavior: none !important;
        background: #e9f7ff url("./Background.webp") center/cover no-repeat !important;
        color: #172033 !important;
        padding: 20px 24px 30px !important;
      }
      .school-highscore-overlay::after { display: none !important; }
      .start-class-overlay.highscore-visible {
        z-index: 20003 !important;
      }
      .school-highscore-close {
        position: fixed !important;
        top: calc(14px + env(safe-area-inset-top)) !important;
        right: calc(14px + env(safe-area-inset-right)) !important;
        z-index: 20004 !important;
        width: 48px !important;
        height: 48px !important;
        border: 1px solid rgba(23,32,51,.1) !important;
        border-radius: 50% !important;
        background: rgba(255,255,255,.94) !important;
        color: #172033 !important;
        font-size: 1.35rem !important;
        line-height: 1 !important;
      }
      .highscore-list-scroll {
        width: min(100%,860px) !important;
        margin: 0 auto !important;
        overflow-y: auto !important;
        overflow-x: hidden !important;
        flex: 1 !important;
        min-height: 0 !important;
        border-radius: 22px !important;
        background: rgba(255,255,255,.94) !important;
        box-shadow: 0 18px 50px rgba(23,32,51,.08) !important;
        position: relative !important;
        z-index: 20001 !important;
        touch-action: pan-y !important;
        -webkit-overflow-scrolling: touch !important;
      }
      .school-highscore-row {
        display: grid !important;
        grid-template-columns: 78px minmax(0,1fr) 150px 180px !important;
        gap: 8px !important;
        align-items: center !important;
        min-height: 136px !important;
        padding: 24px !important;
        border-top: 1px solid rgba(23,32,51,.08) !important;
      }
      .school-highscore-row:first-child { border-top: 0 !important; }
      .school-highscore-row.rank-gold { background: #fff6d8 !important; }
      .school-highscore-row.rank-silver { background: #f0f2f5 !important; }
      .school-highscore-row.rank-bronze { background: #f7eee7 !important; }
      .school-highscore-rank { font-size: 2.15rem !important; font-weight: 900 !important; color: #6f798a !important; }
      .rank-gold .school-highscore-rank { color: #9a7819 !important; }
      .rank-silver .school-highscore-rank { color: #66707d !important; }
      .rank-bronze .school-highscore-rank { color: #96613f !important; }
      .school-highscore-entry-meta {
        display: grid !important;
        grid-template-columns: 88px minmax(0,1fr) !important;
        align-items: center !important;
        gap: 24px !important;
        min-width: 0 !important;
        transform: translateX(-1vw) !important;
      }
      .school-highscore-mascot {
        width: 88px !important;
        height: 88px !important;
        border-radius: 18px !important;
        display: grid !important;
        place-items: center !important;
        position: relative !important;
        border: 1px solid rgba(23,32,51,.08) !important;
        background: var(--school-highscore-mascot-background, #ffffff) center / cover no-repeat !important;
        overflow: hidden !important;
        isolation: isolate !important;
      }
      .school-highscore-mascot > img.school-highscore-portrait {
        position: absolute !important;
        left: 10% !important;
        bottom: 0 !important;
        width: 80% !important;
        height: 80% !important;
        z-index: 1 !important;
        object-fit: contain !important;
      }
      .school-highscore-mascot > img.school-highscore-frame {
        position: absolute !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100% !important;
        z-index: 2 !important;
        object-fit: fill !important;
        pointer-events: none !important;
      }
      .school-highscore-name-wrap { min-width: 0 !important; }
      .school-highscore-name {
        font-size: 1.55rem !important;
        font-weight: 850 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        color: #000 !important;
      }
      .school-highscore-class {
        display: block !important;
        margin-top: 6px !important;
        color: #52afe7 !important;
        font-size: 1.1rem !important;
        font-weight: 850 !important;
      }
      .school-highscore-me { background: #edf8f1 !important; }
      .achievement-stars {
        display: grid !important;
        grid-template-columns: repeat(3,48px) !important;
        gap: 6px !important;
        width: 150px !important;
        transform: translateX(calc(3vw - 24px)) !important;
      }
      .achievement-stars img { width: 48px !important; height: 48px !important; object-fit: contain !important; }
      .achievement-stars img.is-muted { opacity: .22 !important; filter: grayscale(1) !important; }
      .achievement-stars img:nth-child(3) { position: relative !important; top: -3px !important; }

      @keyframes highscore-star-hop {
        0%, 100% { transform: translateY(0) scale(1); }
        25% { transform: translateY(-8px) scale(1.08); }
        45% { transform: translateY(0) scale(.98); }
        65% { transform: translateY(-3px) scale(1.02); }
      }
      .school-highscore-overlay .school-highscore-me .achievement-stars img:not(.is-muted) {
        animation: highscore-star-hop 3s ease-in-out infinite;
        will-change: transform;
      }
      .school-highscore-overlay .school-highscore-me .achievement-stars img:nth-child(1):not(.is-muted) { animation-delay: 0s; }
      .school-highscore-overlay .school-highscore-me .achievement-stars img:nth-child(2):not(.is-muted) { animation-delay: 1s; }
      .school-highscore-overlay .school-highscore-me .achievement-stars img:nth-child(3):not(.is-muted) { animation-delay: 2s; }

      .school-highscore-score {
        text-align: right !important;
        color: #000 !important;
        font-size: 2.15rem !important;
        font-weight: 900 !important;
        font-variant-numeric: tabular-nums !important;
      }
      .school-highscore-me .school-highscore-score { color: #248f5b !important; }
      .school-highscore-status {
        margin: 16px auto 0 !important;
        width: min(100%,860px) !important;
        text-align: center !important;
        color: #7a8495 !important;
        position: relative !important;
        z-index: 20001 !important;
      }
      @media (max-width: 700px) {
        .school-highscore-overlay { padding: 12px !important; }
        .school-highscore-row {
          grid-template-columns: 58px minmax(0,1fr) 96px 108px !important;
          gap: 6px !important;
          min-height: 106px !important;
          padding: 18px 14px !important;
        }
        .school-highscore-rank { font-size: 1.45rem !important; }
        .school-highscore-entry-meta { grid-template-columns: 62px minmax(0,1fr) !important; gap: 16px !important; transform: translateX(-1vw) !important; }
        .school-highscore-mascot { width: 62px !important; height: 62px !important; border-radius: 14px !important; }
        .school-highscore-name { font-size: 1.12rem !important; }
        .school-highscore-class { font-size: .9rem !important; }
        .achievement-stars { grid-template-columns: repeat(3,30px) !important; width: 96px !important; gap: 2px !important; transform: translateX(calc(3vw - 16px)) !important; }
        .achievement-stars img { width: 30px !important; height: 30px !important; }
        .school-highscore-score { font-size: 1.5rem !important; }
      }
      @media (prefers-reduced-motion: reduce) {
        .school-highscore-overlay .school-highscore-me .achievement-stars img:not(.is-muted) {
          animation: none !important;
        }
      }
    </style>
    <button type="button" class="school-highscore-close" aria-label="Highscoreliste verlassen">×</button>
    <div class="highscore-list-scroll" role="list" aria-label="Rangliste">${rows || "<p style=\"padding:24px;text-align:center\">Noch keine Einträge vorhanden.</p>"}</div>
    <p class="school-highscore-status">${escapeHtml(OPERATION_META[operation].label)} · Zum Ergebnis zurück mit „×“.</p>
  `;

  document.body.appendChild(overlay);
  setHighscoreMascotLayer(true);

  const closeOverlay = (): void => {
    window.removeEventListener("keydown", onKeyDown);
    setHighscoreMascotLayer(false);
    overlay.remove();
    const triggerButton = document.querySelector<HTMLButtonElement>(".result-highscore-action button");
    triggerButton?.removeAttribute("disabled");
    triggerButton?.focus();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeOverlay();
    }
  };

  overlay.querySelector<HTMLButtonElement>(".school-highscore-close")?.addEventListener("click", closeOverlay);
  window.addEventListener("keydown", onKeyDown);
  overlay.querySelector<HTMLElement>(".school-highscore-me")?.scrollIntoView({ block: "nearest" });
  ensurePermanentClassMascot();
  setHighscoreMascotLayer(true);
}

function triggerHighscoreSubmitErrorShake(action: HTMLDivElement): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  action.classList.remove("highscore-submit-error");
  action.style.animation = "none";
  void action.offsetWidth;
  action.classList.add("highscore-submit-error");

  const animation = action.animate(
    [
      { transform: "translateX(0)" },
      { transform: "translateX(-1vw)" },
      { transform: "translateX(0.9vw)" },
      { transform: "translateX(-0.75vw)" },
      { transform: "translateX(0.6vw)" },
      { transform: "translateX(-0.45vw)" },
      { transform: "translateX(0.3vw)" },
      { transform: "translateX(0)" }
    ],
    { duration: 620, easing: "cubic-bezier(.36,.07,.19,.97)", fill: "none" }
  );

  animation.finished.finally(() => {
    action.classList.remove("highscore-submit-error");
    action.style.animation = "";
  });
}

async function submitPersonalHighscore(
  button: HTMLButtonElement,
  status: HTMLElement,
  action: HTMLDivElement,
  operation: Operation
): Promise<void> {
  button.disabled = true;
  status.textContent = "Dein persönlicher Rekord wird eingetragen …";

  const student = loadStudentIdentity();
  const personalBest = loadPersonalHighscore(student.studentId, operation);
  const client = createLeaderboardClient(undefined, undefined, operation);
  if (!client) {
    status.textContent = "Die schulweite Highscoreliste ist momentan nicht erreichbar.";
    triggerHighscoreSubmitErrorShake(action);
    button.disabled = false;
    return;
  }

  let openedFromCache = false;
  const cachedEntries = getCachedLeaderboardEntries(operation);
  if (cachedEntries && cachedEntries.length > 0) {
    renderOverlay(cachedEntries, student.studentId, operation);
    const overlayStatus = document.querySelector<HTMLElement>(".school-highscore-overlay .school-highscore-status");
    if (overlayStatus && personalBest) {
      overlayStatus.textContent = "Dein persönlicher Rekord wird eingetragen …";
    }
    openedFromCache = true;
  }

  try {
    if (personalBest) {
      await client.submit(personalBest, true);
    }
    const entries = await client.top(false);
    if (!openedFromCache || document.querySelector<HTMLElement>(".school-highscore-overlay")) {
      renderOverlay(entries, student.studentId, operation);
    }
    status.textContent = "Highscoreliste geladen. Zum Ergebnis zurück mit „×“.";
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : "Der Highscore konnte nicht übertragen werden.";
    const overlayStatus = document.querySelector<HTMLElement>(".school-highscore-overlay .school-highscore-status");
    if (openedFromCache && overlayStatus) {
      overlayStatus.textContent = `Fehler beim Eintragen: ${message}`;
    } else {
      status.textContent = message;
      triggerHighscoreSubmitErrorShake(action);
    }
  } finally {
    button.disabled = false;
  }
}

function installOnResult(result: HTMLElement): void {
  const card = result.querySelector<HTMLElement>(".result-card");
  if (!card || card.querySelector(".result-highscore-action")) return;

  const rawOperation = result.dataset.operation;
  const operation: Operation = isOperation(rawOperation) ? rawOperation : "multiply";

  result.querySelector<HTMLElement>(".school-entry")?.remove();

  const action = document.createElement("div");
  action.className = "result-highscore-action";
  action.innerHTML = `
    <button type="button" aria-label="Highscore eintragen">
      <span class="result-highscore-title">Highscore</span>
      <span class="result-highscore-subtitle">eintragen</span>
    </button>
    <p class="result-highscore-status" aria-live="polite"></p>
  `;

  const button = action.querySelector<HTMLButtonElement>("button");
  if (!button) return;
  button.addEventListener("click", () => {
    const status = action.querySelector<HTMLElement>(".result-highscore-status");
    if (status) void submitPersonalHighscore(button, status, action, operation);
  });

  const personalBest = card.querySelector<HTMLElement>(".result-highscore");
  const row = document.createElement("div");
  row.className = "result-action-row";
  if (personalBest) personalBest.replaceWith(row);
  else card.appendChild(row);
  if (personalBest) row.appendChild(personalBest);
  row.appendChild(action);
}

export function initHighscoreFlow(): void {
  const app = document.getElementById("app");
  if (!app) return;

  ensurePermanentClassMascot();

  const observer = new MutationObserver(() => {
    const result = app.querySelector<HTMLElement>(".result-screen");
    if (result) installOnResult(result);
    ensurePermanentClassMascot();
  });
  observer.observe(app, { childList: true, subtree: true });
  installOnResult(app.querySelector<HTMLElement>(".result-screen") ?? document.createElement("div"));
}
