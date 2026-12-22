import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from '../lib/firebase.ts';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  ensureCloudUserAccount,
  seedDemoDataToFirestore,
} from '../lib/firestoreStore.ts';

interface FirebaseContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  isCloudAdmin: boolean;
  signInWithGoogle: () => Promise<User | null>;
  signOutCloud: () => Promise<void>;
  seedDemoData: () => Promise<{ seeded: boolean; count: number }>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user && user.emailVerified) {
        void ensureCloudUserAccount(user).catch(() => {
          // Non-blocking account sync
        });
      }
    });
    return unsub;
  }, []);

  const isCloudAdmin = Boolean(
    firebaseUser?.emailVerified &&
      firebaseUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase(),
  );

  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    const res = await signInWithPopup(auth, provider);
    if (res.user.emailVerified) {
      await ensureCloudUserAccount(res.user);
    }
    return res.user;
  }, []);

  const signOutCloud = useCallback(async () => {
    await signOut(auth);
  }, []);

  const seedDemoData = useCallback(async () => {
    if (!firebaseUser) throw new Error('Sign in with Google as admin first.');
    return seedDemoDataToFirestore(firebaseUser.uid);
  }, [firebaseUser]);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      authReady,
      firebaseUser,
      isCloudAdmin,
      signInWithGoogle,
      signOutCloud,
      seedDemoData,
    }),
    [authReady, firebaseUser, isCloudAdmin, signInWithGoogle, signOutCloud, seedDemoData],
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider.');
  }
  return ctx;
}
