import { getApps, initializeApp } from "firebase/app";
import { getFirestore, initializeFirestore } from "firebase/firestore";
import {
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  type User
} from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyD_XSqPxCXXNFNnvOG_07NVCP532seo8DI",
  authDomain: "einmaleins-c04f9.firebaseapp.com",
  projectId: "einmaleins-c04f9",
  storageBucket: "einmaleins-c04f9.firebasestorage.app",
  messagingSenderId: "710906928213",
  appId: "1:710906928213:web:c65d9b9b4a2832c98008dc"
};

const firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

// Auto-detect long-polling prevents 10-30s WebChannel stalls on iPadOS Safari and school proxies.
export const db = (() => {
  try {
    return initializeFirestore(firebaseApp, {
      experimentalAutoDetectLongPolling: true
    });
  } catch {
    return getFirestore(firebaseApp);
  }
})();
export const auth = getAuth(firebaseApp);

let signInPromise: Promise<User> | null = null;

export async function ensureFirebaseAuth(): Promise<User> {
  await auth.authStateReady();

  if (auth.currentUser) {
    return auth.currentUser;
  }

  if (!signInPromise) {
    signInPromise = signInAnonymously(auth)
      .then((credential) => credential.user)
      .finally(() => {
        signInPromise = null;
      });
  }

  return signInPromise;
}

export async function signInTeacher(email: string, password: string): Promise<User> {
  const normalizedEmail = email.trim();
  if (!normalizedEmail || !password) {
    throw new Error("Bitte E-Mail-Adresse und Passwort eingeben.");
  }

  const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
  return credential.user;
}

export async function signOutTeacher(): Promise<void> {
  await signOut(auth);
}

export { firebaseApp };
