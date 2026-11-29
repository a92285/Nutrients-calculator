import { FirebaseApp, initializeApp } from 'firebase/app';
import { Auth, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, Firestore, getDocFromServer, getFirestore } from 'firebase/firestore';

interface FirebaseAppletConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

function isUsableValue(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^(YOUR_|MY_|REPLACE_|remixed-project-id)/i.test(trimmed)) return false;
  return true;
}

function resolveEnvFirebaseConfig(): FirebaseAppletConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;
  if (!isUsableValue(apiKey) || !isUsableValue(projectId) || !isUsableValue(appId)) {
    return null;
  }

  return {
    apiKey: apiKey.trim(),
    authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId.trim()}.firebaseapp.com`).trim(),
    projectId: projectId.trim(),
    storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
    messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
    appId: appId.trim(),
    firestoreDatabaseId: (import.meta.env.VITE_FIREBASE_DATABASE_ID || '').trim() || undefined,
    measurementId: (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '').trim() || undefined,
  };
}

function resolveLocalFileFirebaseConfig(): FirebaseAppletConfig | null {
  // Optional eager glob so builds succeed even when firebase-applet-config.json is gitignored/absent
  const localModules = import.meta.glob<{ default?: FirebaseAppletConfig }>(
    '../firebase-applet-config.json',
    { eager: true }
  );
  const loaded = Object.values(localModules)[0]?.default;
  if (
    !loaded ||
    !isUsableValue(loaded.apiKey) ||
    !isUsableValue(loaded.projectId) ||
    !isUsableValue(loaded.appId)
  ) {
    return null;
  }
  return loaded;
}

const resolvedConfig = resolveEnvFirebaseConfig() ?? resolveLocalFileFirebaseConfig();

export const isFirebaseConfigured = Boolean(resolvedConfig);

let app: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

if (resolvedConfig) {
  app = initializeApp({
    apiKey: resolvedConfig.apiKey,
    authDomain: resolvedConfig.authDomain,
    projectId: resolvedConfig.projectId,
    storageBucket: resolvedConfig.storageBucket,
    messagingSenderId: resolvedConfig.messagingSenderId,
    appId: resolvedConfig.appId,
    ...(resolvedConfig.measurementId ? { measurementId: resolvedConfig.measurementId } : {}),
  });

  firestoreInstance =
    resolvedConfig.firestoreDatabaseId && resolvedConfig.firestoreDatabaseId !== '(default)'
      ? getFirestore(app, resolvedConfig.firestoreDatabaseId)
      : getFirestore(app);
  authInstance = getAuth(app);
  googleProviderInstance = new GoogleAuthProvider();
  googleProviderInstance.setCustomParameters({ prompt: 'select_account' });
}

export const db = firestoreInstance;
export const auth = authInstance;
export const googleProvider = googleProviderInstance;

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
  path: string | null
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

