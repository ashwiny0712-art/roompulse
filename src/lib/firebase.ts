import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

export const BOOTSTRAP_ADMIN_EMAIL = 'ashwiny07.12@gmail.com';

const requiredEnv = (name: keyof ImportMetaEnv): string => {
  const value = import.meta.env[name];
  if (!value || !value.trim()) {
    throw new Error(
      `Missing required environment variable: ${name}. Add it to your local .env.local file or Vercel Environment Variables.`,
    );
  }
  return value.trim();
};

const firebaseConfig: FirebaseOptions = {
  apiKey: requiredEnv('VITE_FIREBASE_API_KEY'),
  authDomain: requiredEnv('VITE_FIREBASE_AUTH_DOMAIN'),
  projectId: requiredEnv('VITE_FIREBASE_PROJECT_ID'),
  storageBucket: requiredEnv('VITE_FIREBASE_STORAGE_BUCKET'),
  messagingSenderId: requiredEnv('VITE_FIREBASE_MESSAGING_SENDER_ID'),
  appId: requiredEnv('VITE_FIREBASE_APP_ID'),
};

const measurementId = import.meta.env.VITE_FIREBASE_MEASUREMENT_ID?.trim();
if (measurementId) {
  firebaseConfig.measurementId = measurementId;
}

const firestoreDatabaseId = requiredEnv('VITE_FIREBASE_DATABASE_ID');

export const app = initializeApp(firebaseConfig);

// Pass the explicit provisioned Firestore database ID from environment variables
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatUserFacingError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission') || parsed.error.toLowerCase().includes('insufficient')) {
        return 'You do not have permission to perform this action.';
      }
      if (parsed.error.toLowerCase().includes('offline')) {
        return 'Unable to reach the campus database. Check your internet connection.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  const msg = error.message;
  const code = (error as { code?: string }).code ?? '';
  const combined = `${code} ${msg}`;
  if (combined.includes('auth/invalid-email')) {
    return 'Incorrect email. Please enter a valid email address.';
  }
  if (combined.includes('auth/user-not-found')) {
    return 'Incorrect email. No account was found for this email address.';
  }
  if (combined.includes('auth/wrong-password')) {
    return 'Incorrect password. Please try again.';
  }
  if (combined.includes('auth/invalid-credential')) {
    return 'Incorrect email or incorrect password. Please check your details and try again.';
  }
  if (combined.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Switch to Sign in instead.';
  }
  if (combined.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters long.';
  }
  if (combined.includes('auth/too-many-requests')) {
    return 'Too many failed attempts. Please wait a moment and try again.';
  }
  if (combined.includes('auth/user-disabled')) {
    return 'This account has been disabled. Contact the campus administrator.';
  }
  if (combined.includes('auth/operation-not-allowed')) {
    return 'Email & Password sign-in is not enabled yet in Firebase Console. Enable it under Authentication → Sign-in method → Email/Password.';
  }
  if (combined.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in was cancelled before finishing.';
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
  }
  if (combined.includes('auth/unauthorized-domain')) {
    return 'This app domain is not authorized for sign-in in Firebase Console yet.';
  }
  if (combined.includes('auth/network-request-failed')) {
    return 'Network error while connecting to authentication. Please try again.';
  }
  return msg || fallback;
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
