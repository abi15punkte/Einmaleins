import { createLeaderboardClient, type LeaderboardEntry } from "./game/leaderboard";
import { highestUnlockedFrame } from "./game/frameUnlocks";
import { getPersonalBackgroundAsset } from "./game/highscore";
import { OPERATIONS, OPERATION_META, isOperation, type Operation } from "./game/tasks";
import { auth, signInTeacher, signOutTeacher } from "./firebase";
import "./style.css";
import "./responsive.css";
import "./laptop.css";

const STAR_ASSETS = ["./Stern1.webp", "./Stern2.webp", "./Stern3.webp"];
const REFRESH_INTERVAL_MS = 60_000;

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function classPortrait(className: string | null): string {
  const normalized = String(className ?? "").trim().toUpperCase();
  const match = normalized.match(/^M([1-9]|1[0-6])$/);
  return match ? `./P${match[1]}.webp` : "./P1.webp";
}

function portraitBackground(completedGames: number): string | null {
  const asset = getPersonalBackgroundAsset(completedGames);
  return asset ? `./${asset}` : null;
}

function firstNameOnly(value: string): string {
  return value.trim().split(/\s+/)[0] || "Schüler";
}

function frameAsset(entry: LeaderboardEntry): string | null {
  const frame = highestUnlockedFrame({
    rahmenB: entry.rahmenB,
    rahmenS: entry.rahmenS,
    rahmenG: entry.rahmenG
  });
  return frame ? `./Rahmen${frame}.webp` : null;
}

function starHtml(entry: LeaderboardEntry): string {
  const stars = [entry.stern1, entry.stern2, entry.stern3];
  const count = stars.filter(Boolean).length;

  return `<span class="achievement-stars" aria-label="${count} von 3 Errungenschaften">${STAR_ASSETS.map((asset, index) => `<img src="${asset}" class="${stars[index] ? "" : "is-muted"}" alt="">`).join("")}</span>`;
}

function isTeacherSignedIn(): boolean {
  const user = auth.currentUser;
  return Boolean(user && !user.isAnonymous);
}

function installStyles(root: HTMLElement): void {
  const style = document.createElement("style");
  style.textContent = `
    html, body { margin: 0; min-height: 100%; }
    body { background: #e9f7ff; overflow: hidden; }
    #public-highscore { min-height: 100vh; }
    .public-highscore-overlay {
      position: fixed;
      inset: 0;
      z-index: 20000;
      display: flex;
      flex-direction: column;
      overflow-y: auto;
      overscroll-behavior: none;
      background: #e9f7ff url("./Background.webp") center/cover no-repeat;
      color: #172033;
      padding: 20px 24px 30px;
      box-sizing: border-box;
    }
    .public-highscore-overlay::after { display: none; }
    .teacher-toolbar {
      width: min(100%, 860px);
      margin: 0 auto 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      border-radius: 14px;
      background: rgba(255,255,255,.94);
      box-shadow: 0 8px 24px rgba(23,32,51,.08);
      font-weight: 700;
    }
    .teacher-toolbar button {
      border: 1px solid rgba(23,32,51,.14);
      border-radius: 10px;
      background: #172033;
      color: #fff;
      padding: 8px 14px;
      font-weight: 700;
      cursor: pointer;
    }
    .operation-tabs {
      width: min(100%, 860px);
      margin: 0 auto 12px;
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      position: relative;
      z-index: 20002;
    }
    .operation-tab {
      min-height: 46px;
      padding: 8px 10px;
      border: 1px solid rgba(23,32,51,.12);
      border-radius: 14px;
      background: rgba(255,255,255,.92);
      color: #172033;
      font-weight: 800;
      font-size: .98rem;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      box-shadow: 0 6px 18px rgba(23,32,51,.06);
      transition: transform 100ms ease, background 120ms ease, color 120ms ease, border-color 120ms ease;
    }
    .operation-tab:hover {
      border-color: rgba(82,175,231,.55);
      transform: translateY(-1px);
    }
    .operation-tab.is-active {
      background: linear-gradient(145deg, #68c9f4, #52afe7);
      border-color: rgba(82,175,231,.55);
      color: #ffffff;
      box-shadow: 0 8px 20px rgba(51,93,145,.18);
    }
    .operation-tab-symbol {
      font-size: 1.2rem;
      font-weight: 900;
      line-height: 1;
    }
    @media (max-width: 640px) {
      .operation-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
      .operation-tab { min-height: 42px; font-size: .9rem; }
    }
    .teacher-login-card {
      width: min(100%, 440px);
      margin: auto;
      padding: 28px;
      border-radius: 22px;
      background: rgba(255,255,255,.96);
      box-shadow: 0 18px 50px rgba(23,32,51,.12);
    }
    .teacher-login-card h1 {
      margin: 0 0 8px;
      font-size: 1.6rem;
    }
    .teacher-login-card p {
      margin: 0 0 18px;
      color: #5b667a;
      font-size: .95rem;
    }
    .teacher-login-form {
      display: grid;
      gap: 12px;
    }
    .teacher-login-form label {
      display: grid;
      gap: 6px;
      font-size: .85rem;
      font-weight: 700;
      color: #3e485c;
    }
    .teacher-login-form input {
      min-height: 44px;
      padding: 10px 12px;
      border: 1px solid rgba(23,32,51,.18);
      border-radius: 10px;
      font: inherit;
    }
    .teacher-login-form button {
      min-height: 46px;
      border: 0;
      border-radius: 12px;
      background: #172033;
      color: #fff;
      font: inherit;
      font-weight: 800;
      cursor: pointer;
    }
    .teacher-login-error {
      min-height: 1.2em;
      margin: 4px 0 0;
      color: #b13b3b;
      font-size: .9rem;
      font-weight: 700;
    }
    .highscore-list-scroll {
      width: min(100%, 860px) !important;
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
      box-sizing: border-box !important;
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
      overflow: visible !important;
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
      left: -8% !important;
      top: -8% !important;
      width: 116% !important;
      height: 116% !important;
      max-width: none !important;
      max-height: none !important;
      z-index: 2 !important;
      object-fit: contain !important;
      object-position: center !important;
      transform: none !important;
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
    .school-highscore-score {
      text-align: right !important;
      color: #000 !important;
      font-size: 2.15rem !important;
      font-weight: 900 !important;
      font-variant-numeric: tabular-nums !important;
    }
    @keyframes highscore-star-hop {
      0%, 100% { transform: translateY(0) scale(1); }
      25% { transform: translateY(-8px) scale(1.08); }
      45% { transform: translateY(0) scale(.98); }
      65% { transform: translateY(-3px) scale(1.02); }
    }
    .public-highscore-overlay .school-highscore-row:first-child .achievement-stars img:not(.is-muted) {
      animation: highscore-star-hop 3s ease-in-out infinite;
      will-change: transform;
    }
    .public-highscore-overlay .school-highscore-row:first-child .achievement-stars img:nth-child(1):not(.is-muted) { animation-delay: 0s; }
    .public-highscore-overlay .school-highscore-row:first-child .achievement-stars img:nth-child(2):not(.is-muted) { animation-delay: 1s; }
    .public-highscore-overlay .school-highscore-row:first-child .achievement-stars img:nth-child(3):not(.is-muted) { animation-delay: 2s; }
    .school-highscore-status {
      margin: 16px auto 0 !important;
      width: min(100%,860px) !important;
      text-align: center !important;
      color: #7a8495 !important;
      position: relative !important;
      z-index: 20001 !important;
      min-height: 1.2em;
    }
    .school-highscore-status.error { color: #b13b3b !important; }
    @media (max-width: 700px) {
      .public-highscore-overlay { padding: 12px !important; }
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
    @media (orientation: portrait) and (max-width: 900px) {
      .public-highscore-overlay { padding: 10px !important; }
      .school-highscore-row {
        grid-template-columns: 42px minmax(0,1fr) auto !important;
        grid-template-rows: auto auto !important;
        column-gap: 8px !important;
        row-gap: 2px !important;
        min-height: 102px !important;
        padding: 12px 10px !important;
      }
      .school-highscore-rank {
        grid-column: 1 !important;
        grid-row: 1 / span 2 !important;
        align-self: center !important;
        font-size: 1.35rem !important;
      }
      .school-highscore-entry-meta {
        grid-column: 2 !important;
        grid-row: 1 !important;
        grid-template-columns: 54px minmax(0,1fr) !important;
        gap: 10px !important;
        transform: none !important;
        align-items: start !important;
        height: 54px !important;
      }
      .school-highscore-mascot {
        width: 54px !important;
        height: 54px !important;
        border-radius: 13px !important;
      }
      .school-highscore-name-wrap {
        align-self: start !important;
        padding-top: 0 !important;
      }
      .school-highscore-name { font-size: 1.08rem !important; }
      .school-highscore-class { display: none !important; }
      .achievement-stars {
        grid-column: 2 !important;
        grid-row: 1 !important;
        align-self: end !important;
        display: flex !important;
        align-items: flex-end !important;
        gap: 2px !important;
        width: auto !important;
        margin-left: 64px !important;
        margin-bottom: 0 !important;
        transform: none !important;
      }
      .achievement-stars img {
        width: 28px !important;
        height: 28px !important;
      }
      .school-highscore-score {
        grid-column: 3 !important;
        grid-row: 1 / span 2 !important;
        align-self: center !important;
        font-size: 1.4rem !important;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .public-highscore-overlay .school-highscore-row:first-child .achievement-stars img:not(.is-muted) { animation: none !important; }
    }
  `;
  root.appendChild(style);
}

function rowHtml(entry: LeaderboardEntry, teacherMode: boolean): string {
  const className = entry.className ?? "–";
  const rankClass = entry.rank === 1 ? "rank-gold" : entry.rank === 2 ? "rank-silver" : entry.rank === 3 ? "rank-bronze" : "";
  const displayName = teacherMode ? entry.name : firstNameOnly(entry.name);
  const visibilityBadge = teacherMode && !entry.öffentlich ? " · privat" : "";
  const backgroundAsset = portraitBackground(entry.completedGames);
  const frameAssetPath = frameAsset(entry);
  const backgroundStyle = backgroundAsset
    ? ` style="--school-highscore-mascot-background:url('${backgroundAsset}')"`
    : "";

  return `<div class="school-highscore-row ${rankClass}" role="listitem">
    <div class="school-highscore-rank">${entry.rank}</div>
    <div class="school-highscore-entry-meta">
      <span class="school-highscore-mascot"${backgroundStyle}><img src="${classPortrait(entry.className)}" class="school-highscore-portrait" alt="Klasse ${escapeHtml(className)}">${frameAssetPath ? `<img src="${frameAssetPath}" class="school-highscore-frame" aria-hidden="true" alt="">` : ""}</span>
      <div class="school-highscore-name-wrap">
        <div class="school-highscore-name">${escapeHtml(displayName)}</div>
        <div class="school-highscore-class">Klasse ${escapeHtml(className)}${visibilityBadge}</div>
      </div>
    </div>
    ${starHtml(entry)}
    <div class="school-highscore-score">${entry.score}</div>
  </div>`;
}

function renderList(list: HTMLElement, entries: LeaderboardEntry[], teacherMode: boolean): void {
  list.innerHTML = entries.length
    ? entries.map((entry) => rowHtml(entry, teacherMode)).join("")
    : `<p style="padding:24px;text-align:center">Noch keine Einträge vorhanden.</p>`;
}

function renderTeacherLogin(overlay: HTMLElement, onAuthenticated: () => void): void {
  overlay.innerHTML = `
    <section class="teacher-login-card" aria-labelledby="teacher-login-title">
      <h1 id="teacher-login-title">Lehrer-Ansicht</h1>
      <p>Bitte mit dem Lehrer-Account anmelden, um alle Einträge (inkl. privater Stände) einzusehen.</p>
      <form class="teacher-login-form" id="teacher-login-form">
        <label>
          <span>E-Mail</span>
          <input id="teacher-email" type="email" autocomplete="username" required />
        </label>
        <label>
          <span>Passwort</span>
          <input id="teacher-password" type="password" autocomplete="current-password" required />
        </label>
        <button type="submit">Anmelden</button>
        <p class="teacher-login-error" id="teacher-login-error" aria-live="polite"></p>
      </form>
    </section>
  `;

  const form = overlay.querySelector<HTMLFormElement>("#teacher-login-form");
  const emailInput = overlay.querySelector<HTMLInputElement>("#teacher-email");
  const passwordInput = overlay.querySelector<HTMLInputElement>("#teacher-password");
  const errorBox = overlay.querySelector<HTMLElement>("#teacher-login-error");
  const submitButton = overlay.querySelector<HTMLButtonElement>("button[type='submit']");

  emailInput?.focus();

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!emailInput || !passwordInput || !errorBox || !submitButton) return;

    errorBox.textContent = "";
    submitButton.disabled = true;
    try {
      await signInTeacher(emailInput.value.trim(), passwordInput.value);
      onAuthenticated();
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
      if (
        code === "auth/invalid-credential"
        || code === "auth/wrong-password"
        || code === "auth/user-not-found"
        || code === "auth/invalid-email"
      ) {
        errorBox.textContent = "Anmeldung fehlgeschlagen. Bitte Zugangsdaten prüfen.";
      } else if (code === "auth/too-many-requests") {
        errorBox.textContent = "Zu viele Fehlversuche. Bitte kurz warten und erneut versuchen.";
      } else if (code) {
        errorBox.textContent = `Anmeldung fehlgeschlagen (${code}).`;
      } else {
        errorBox.textContent = "Anmeldung fehlgeschlagen. Bitte Verbindung und Zugangsdaten prüfen.";
      }
      submitButton.disabled = false;
    }
  });
}

function resolveInitialOperation(): Operation {
  const raw = new URLSearchParams(window.location.search).get("op");
  return isOperation(raw) ? raw : "multiply";
}

function syncOperationUrlParam(operation: Operation): void {
  try {
    const url = new URL(window.location.href);
    if (operation === "multiply") {
      url.searchParams.delete("op");
    } else {
      url.searchParams.set("op", operation);
    }
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch {
    // URL-Aktualisierung ist rein kosmetisch.
  }
}

async function mountLeaderboard(overlay: HTMLElement, teacherMode: boolean): Promise<void> {
  let currentOperation: Operation = resolveInitialOperation();
  let loadSeq = 0;

  const toolbarHtml = teacherMode
    ? `<div class="teacher-toolbar"><span>Lehrer-Ansicht (alle Einträge inkl. privat)</span><button type="button" id="teacher-logout">Abmelden</button></div>`
    : "";
  const tabsHtml = `<nav class="operation-tabs" aria-label="Rechenart wählen">${OPERATIONS.map((op) => {
    const meta = OPERATION_META[op];
    return `<button type="button" class="operation-tab${op === currentOperation ? " is-active" : ""}" data-op="${op}" aria-pressed="${op === currentOperation ? "true" : "false"}"><span class="operation-tab-symbol" aria-hidden="true">${escapeHtml(meta.symbol)}</span><span>${escapeHtml(meta.label)}</span></button>`;
  }).join("")}</nav>`;

  overlay.innerHTML = `
    ${toolbarHtml}
    ${tabsHtml}
    <div class="highscore-list-scroll" role="list" aria-label="Rangliste" aria-busy="true"></div>
    <p class="school-highscore-status" aria-live="polite">Highscoreliste wird geladen …</p>
  `;

  const list = overlay.querySelector<HTMLElement>(".highscore-list-scroll");
  const status = overlay.querySelector<HTMLElement>(".school-highscore-status");
  if (!list || !status) throw new Error("Public highscore UI could not be initialized.");

  const refresh = async (initial: boolean): Promise<void> => {
    const seq = ++loadSeq;
    const operation = currentOperation;
    const opLabel = OPERATION_META[operation].label;
    document.title = `${opLabel} – Highscoreliste`;
    if (initial) {
      list.setAttribute("aria-busy", "true");
      status.classList.remove("error");
      status.textContent = `${opLabel}-Highscoreliste wird geladen …`;
    }

    try {
      const client = createLeaderboardClient(undefined, undefined, operation);
      const entries = await client.top(false, !teacherMode);
      if (seq !== loadSeq) return;
      renderList(list, entries, teacherMode);
      list.setAttribute("aria-busy", "false");
      status.classList.remove("error");
      status.textContent = `${opLabel} · Automatische Aktualisierung · ${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`;
    } catch (error) {
      if (seq !== loadSeq) return;
      list.setAttribute("aria-busy", "false");
      status.classList.add("error");
      const errorCode = error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
      if (teacherMode && errorCode === "permission-denied") {
        status.textContent = "Kein Lehrer-Zugriff: Bitte prüfe, ob die UID dieses Accounts in firestore.rules freigeschaltet ist.";
      } else {
        status.textContent = error instanceof Error
          ? `Highscoreliste nicht erreichbar: ${error.message}`
          : "Die Highscoreliste ist momentan nicht erreichbar.";
      }
      if (initial) renderList(list, [], teacherMode);
    }
  };

  overlay.querySelectorAll<HTMLButtonElement>(".operation-tab").forEach((button) => {
    button.addEventListener("click", () => {
      const raw = button.dataset.op;
      if (!isOperation(raw) || raw === currentOperation) return;
      currentOperation = raw;
      syncOperationUrlParam(currentOperation);
      overlay.querySelectorAll<HTMLButtonElement>(".operation-tab").forEach((tab) => {
        const active = tab.dataset.op === currentOperation;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-pressed", active ? "true" : "false");
      });
      void refresh(true);
    });
  });

  await refresh(true);

  const intervalId = window.setInterval(() => {
    if (document.visibilityState === "visible") {
      void refresh(false);
    }
  }, REFRESH_INTERVAL_MS);

  overlay.querySelector<HTMLButtonElement>("#teacher-logout")?.addEventListener("click", async () => {
    window.clearInterval(intervalId);
    await signOutTeacher();
    renderTeacherLogin(overlay, () => {
      void mountLeaderboard(overlay, true);
    });
  });
}

async function main(): Promise<void> {
  const root = document.getElementById("public-highscore");
  if (!root) throw new Error("Public highscore root not found.");
  installStyles(root);

  const overlay = document.createElement("section");
  overlay.className = "public-highscore-overlay";
  overlay.setAttribute("aria-label", "Schulweite Highscoreliste");
  root.appendChild(overlay);

  const teacherModeRequested = new URLSearchParams(window.location.search).get("teacher") === "1";

  if (teacherModeRequested) {
    await auth.authStateReady();
    if (!isTeacherSignedIn()) {
      renderTeacherLogin(overlay, () => {
        void mountLeaderboard(overlay, true);
      });
      return;
    }
  }

  await mountLeaderboard(overlay, teacherModeRequested);
}

void main();
