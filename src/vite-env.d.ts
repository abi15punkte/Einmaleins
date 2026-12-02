/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LEADERBOARD_URL?: string;
  readonly VITE_HIGHSCORE_COLLECTION?: string;
  readonly VITE_GAME_DURATION_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "./orientation-lock.js";
