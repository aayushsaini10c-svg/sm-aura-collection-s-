import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { CustomerProfile } from '../types';

// Customer store Firebase configuration provided by the store owner (sm-aura-collection)
const storeFirebaseConfig = {
  apiKey: 'AIzaSyCLuK4mr2A7VXZwe0FQE1Vtb29a5vg2A1k',
  authDomain: 'sm-aura-collection.firebaseapp.com',
  projectId: 'sm-aura-collection',
  storageBucket: 'sm-aura-collection.firebasestorage.app',
  messagingSenderId: '97938436210',
  appId: '1:97938436210:web:b04a3459f0fe44cbc612eb',
};

const STORE_APP_NAME = 'sm-aura-store';

export const storeApp: FirebaseApp =
  getApps().find((a) => a.name === STORE_APP_NAME) ??
  initializeApp(storeFirebaseConfig, STORE_APP_NAME);

export const storeAuth = getAuth(storeApp);
export const storeDb = getFirestore(storeApp);

const googleStoreProvider = new GoogleAuthProvider();
googleStoreProvider.setCustomParameters({ prompt: 'select_account' });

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
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: storeAuth.currentUser?.uid,
      email: storeAuth.currentUser?.email,
      emailVerified: storeAuth.currentUser?.emailVerified,
      isAnonymous: storeAuth.currentUser?.isAnonymous,
      tenantId: storeAuth.currentUser?.tenantId,
      providerInfo:
        storeAuth.currentUser?.providerData?.map((provider) => ({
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

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Please allow pop-ups and try again.';
    case 'auth/operation-not-allowed':
      return 'Enable Email/Password (or Google) under Authentication → Sign-in method in your sm-aura-collection Firebase Console.';
    case 'auth/unauthorized-domain':
      return 'Add this app domain under Authentication → Settings → Authorized domains in your sm-aura-collection Firebase Console.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Firebase. Please check your connection and try again.';
    default:
      return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  }
}

export function formatFirestoreUiError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
    return 'Firestore blocked this request. Please publish the security rules from firestore.rules in your sm-aura-collection Firebase Console.';
  }
  if (raw.includes('offline') || raw.includes('unavailable')) {
    return 'Could not reach Cloud Firestore. Confirm Firestore Database is created in your sm-aura-collection Firebase project.';
  }
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed?.error) return parsed.error;
  } catch {
    // not JSON
  }
  return raw || 'Could not save to Firebase right now. Please try again.';
}

let connectionTested = false;
export async function testStoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(storeDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration for sm-aura-collection.');
    }
  }
}

function sanitizePhone(phone: string): string {
  return phone.replace(/[^0-9+\-\s]/g, '').trim().slice(0, 20);
}

function sanitizeName(name: string): string {
  return name.trim().slice(0, 80);
}

export function subscribeCustomerAuth(
  callback: (user: User | null) => void,
): () => void {
  return onAuthStateChanged(storeAuth, callback);
}

export async function getUserProfile(uid: string): Promise<CustomerProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(storeDb, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as CustomerProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureUserProfile(
  user: User,
  options?: { fullName?: string; phone?: string; authProvider?: 'password' | 'google' },
): Promise<CustomerProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(storeDb, 'users', user.uid);
  const now = new Date().toISOString();

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const current = existing.data() as CustomerProfile;
      const nextPhone =
        options?.phone !== undefined ? sanitizePhone(options.phone) : current.phone ?? '';
      const nextName =
        options?.fullName ? sanitizeName(options.fullName) : current.fullName;

      if (nextPhone !== (current.phone ?? '') || nextName !== current.fullName) {
        const updated = {
          fullName: nextName || current.fullName,
          phone: nextPhone,
          updatedAt: now,
        };
        await updateDoc(ref, updated);
        return { ...current, ...updated };
      }
      return current;
    }

    const email = (user.email ?? '').trim().slice(0, 120);
    const derivedName =
      sanitizeName(options?.fullName || user.displayName || email.split('@')[0] || 'Valued Customer');

    const profile: CustomerProfile = {
      uid: user.uid,
      fullName: derivedName,
      email,
      phone: sanitizePhone(options?.phone ?? ''),
      authProvider: options?.authProvider ?? 'password',
      createdAt: now,
      updatedAt: now,
    };

    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCustomerProfileDetails(
  uid: string,
  updates: { fullName: string; phone: string },
): Promise<void> {
  const cleanName = sanitizeName(updates.fullName);
  const cleanPhone = sanitizePhone(updates.phone);
  if (!cleanName) {
    throw new Error('Please enter your full name.');
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(storeDb, 'users', uid), {
      fullName: cleanName,
      phone: cleanPhone,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function signUpCustomerWithEmail(params: {
  fullName: string;
  phone: string;
  email: string;
  password: string;
}): Promise<{ user: User; profile: CustomerProfile; warning?: string }> {
  const cleanName = sanitizeName(params.fullName);
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 120);
  const cleanPhone = sanitizePhone(params.phone);

  if (!cleanName) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (params.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const cred = await createUserWithEmailAndPassword(storeAuth, cleanEmail, params.password);
  await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);

  const now = new Date().toISOString();
  const fallbackProfile: CustomerProfile = {
    uid: cred.user.uid,
    fullName: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    authProvider: 'password',
    createdAt: now,
    updatedAt: now,
  };

  try {
    const profile = await ensureUserProfile(cred.user, {
      fullName: cleanName,
      phone: cleanPhone,
      authProvider: 'password',
    });
    return { user: cred.user, profile };
  } catch (err) {
    return {
      user: cred.user,
      profile: fallbackProfile,
      warning: formatFirestoreUiError(err),
    };
  }
}

export async function signInCustomerWithEmail(params: {
  email: string;
  password: string;
}): Promise<{ user: User; profile: CustomerProfile | null; warning?: string }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cred = await signInWithEmailAndPassword(storeAuth, cleanEmail, params.password);

  try {
    const profile = await ensureUserProfile(cred.user, {
      authProvider: 'password',
    });
    return { user: cred.user, profile };
  } catch (err) {
    return {
      user: cred.user,
      profile: null,
      warning: formatFirestoreUiError(err),
    };
  }
}

export async function signInCustomerWithGoogle(): Promise<{
  user: User;
  profile: CustomerProfile | null;
  warning?: string;
}> {
  const cred = await signInWithPopup(storeAuth, googleStoreProvider);
  try {
    const profile = await ensureUserProfile(cred.user, {
      fullName: cred.user.displayName ?? undefined,
      authProvider: 'google',
    });
    return { user: cred.user, profile };
  } catch (err) {
    return {
      user: cred.user,
      profile: null,
      warning: formatFirestoreUiError(err),
    };
  }
}

export async function sendCustomerPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address first.');
  }
  await sendPasswordResetEmail(storeAuth, cleanEmail);
}

export async function signOutCustomer(): Promise<void> {
  await signOut(storeAuth);
}
