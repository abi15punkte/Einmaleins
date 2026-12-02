import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut
} = vi.hoisted(() => ({
  mockAuth: {
    currentUser: null as { uid: string } | null,
    authStateReady: vi.fn(async () => undefined)
  },
  signInAnonymously: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(async () => undefined)
}));

vi.mock("firebase/app", () => ({
  getApps: () => [],
  initializeApp: () => ({ name: "test-app" })
}));

vi.mock("firebase/firestore", () => ({
  getFirestore: () => ({}),
  initializeFirestore: () => ({})
}));

vi.mock("firebase/auth", () => ({
  getAuth: () => mockAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut
}));

import { ensureFirebaseAuth, signInTeacher, signOutTeacher } from "../src/firebase";

describe("firebase auth helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.currentUser = null;
    mockAuth.authStateReady.mockResolvedValue(undefined);
  });

  it("waits for authStateReady and reuses a restored session without calling signInAnonymously", async () => {
    mockAuth.authStateReady.mockImplementation(async () => {
      mockAuth.currentUser = { uid: "restored-uid" };
    });

    const user = await ensureFirebaseAuth();

    expect(mockAuth.authStateReady).toHaveBeenCalledTimes(1);
    expect(signInAnonymously).not.toHaveBeenCalled();
    expect(user).toEqual({ uid: "restored-uid" });
  });

  it("deduplicates concurrent anonymous sign-in requests", async () => {
    let resolveSignIn!: (value: { user: { uid: string } }) => void;
    signInAnonymously.mockReturnValue(
      new Promise((resolve) => {
        resolveSignIn = resolve;
      })
    );

    const first = ensureFirebaseAuth();
    const second = ensureFirebaseAuth();

    await Promise.resolve();
    resolveSignIn({ user: { uid: "anon-uid-1" } });

    const [user1, user2] = await Promise.all([first, second]);

    expect(signInAnonymously).toHaveBeenCalledTimes(1);
    expect(user1).toEqual({ uid: "anon-uid-1" });
    expect(user2).toEqual({ uid: "anon-uid-1" });
  });

  it("resets the pending sign-in promise after a transient failure so retries work", async () => {
    signInAnonymously
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ user: { uid: "anon-uid-2" } });

    await expect(ensureFirebaseAuth()).rejects.toThrow("offline");
    await expect(ensureFirebaseAuth()).resolves.toEqual({ uid: "anon-uid-2" });
    expect(signInAnonymously).toHaveBeenCalledTimes(2);
  });

  it("trims email on teacher login and signs out cleanly", async () => {
    signInWithEmailAndPassword.mockResolvedValue({ user: { uid: "teacher-uid" } });

    const teacher = await signInTeacher("  lehrer@schule.de  ", "geheim");
    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(mockAuth, "lehrer@schule.de", "geheim");
    expect(teacher).toEqual({ uid: "teacher-uid" });

    await signOutTeacher();
    expect(signOut).toHaveBeenCalledWith(mockAuth);
  });

  it("rejects empty teacher credentials before calling Firebase Auth", async () => {
    await expect(signInTeacher("   ", "geheim")).rejects.toThrow("Bitte E-Mail-Adresse und Passwort eingeben.");
    expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
  });
});
