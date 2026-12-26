/**
 * BuildX AI – Firebase Authentication & Firestore (client)
 */
import { initializeApp, getApps } from 'firebase/app';
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    updateProfile,
    sendEmailVerification,
    sendPasswordResetEmail,
} from 'firebase/auth';
import {
    getFirestore,
    doc,
    getDocFromServer,
} from 'firebase/firestore';
import appletConfig from '../../firebase-applet-config.json';

const hasAppletConfig = Boolean(
    appletConfig?.apiKey
    && appletConfig?.projectId
    && appletConfig?.projectId !== 'remixed-project-id'
    && appletConfig?.authDomain,
);

const firebaseConfig = hasAppletConfig
    ? appletConfig
    : {
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
        messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
        firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID,
    };

export const OperationType = Object.freeze({
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
});

export function isFirebaseConfigured() {
    return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.authDomain);
}

let cachedApp = null;
let cachedAuth = null;
let cachedDb = null;
let connectionTested = false;

function getApp() {
    if (!isFirebaseConfigured()) return null;
    if (!cachedApp) {
        cachedApp = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    }
    return cachedApp;
}

export function getFirebaseAuth() {
    const app = getApp();
    if (!app) return null;
    if (!cachedAuth) {
        cachedAuth = getAuth(app);
    }
    return cachedAuth;
}

export function getFirebaseDb() {
    const app = getApp();
    if (!app) return null;
    if (!cachedDb) {
        cachedDb = firebaseConfig.firestoreDatabaseId
            ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
            : getFirestore(app);
    }
    return cachedDb;
}

export function handleFirestoreError(error, operationType, path) {
    const auth = getFirebaseAuth();
    const errInfo = {
        error: error instanceof Error ? error.message : String(error),
        authInfo: {
            userId: auth?.currentUser?.uid ?? null,
            email: auth?.currentUser?.email ?? null,
            emailVerified: auth?.currentUser?.emailVerified ?? null,
            isAnonymous: auth?.currentUser?.isAnonymous ?? null,
            tenantId: auth?.currentUser?.tenantId ?? null,
            providerInfo: auth?.currentUser?.providerData?.map((provider) => ({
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
    if (connectionTested) return;
    connectionTested = true;
    const db = getFirebaseDb();
    if (!db) return;
    try {
        await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
            console.error('Please check your Firebase configuration.');
        }
    }
}

export const app = getApp();
export const auth = getFirebaseAuth();
export const db = getFirebaseDb();

if (isFirebaseConfigured()) {
    testConnection();
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
    const firebaseAuth = getFirebaseAuth();
    if (!firebaseAuth) throw new Error('Firebase is not configured.');
    const result = await signInWithPopup(firebaseAuth, googleProvider);
    return result.user;
}

export async function signUpWithEmail(email, password, displayName) {
    const firebaseAuth = getFirebaseAuth();
    if (!firebaseAuth) throw new Error('Firebase is not configured.');
    const result = await createUserWithEmailAndPassword(firebaseAuth, email, password);
    if (displayName) {
        await updateProfile(result.user, { displayName });
    }
    try {
        await sendEmailVerification(result.user);
    } catch {
        // Non-blocking — account still works if verification email fails to send
    }
    return result.user;
}

export async function signInWithEmail(email, password) {
    const firebaseAuth = getFirebaseAuth();
    if (!firebaseAuth) throw new Error('Firebase is not configured.');
    const result = await signInWithEmailAndPassword(firebaseAuth, email, password);
    return result.user;
}

export async function firebaseSignOut() {
    const firebaseAuth = getFirebaseAuth();
    if (firebaseAuth) await signOut(firebaseAuth);
}

export async function resetPassword(email) {
    const firebaseAuth = getFirebaseAuth();
    if (!firebaseAuth) throw new Error('Firebase is not configured.');
    await sendPasswordResetEmail(firebaseAuth, email.trim());
}

export function mapFirebaseAuthError(error) {
    const code = error?.code || '';
    const messages = {
        'auth/email-already-in-use': 'This email is already registered. Log in with your password, or use Google if you signed up that way.',
        'auth/invalid-email': 'Please enter a valid email address.',
        'auth/weak-password': 'Password must be at least 6 characters.',
        'auth/user-not-found': 'No account found with this email. Check the address or create an account.',
        'auth/wrong-password': 'Incorrect password. Try again or use Forgot Password.',
        'auth/invalid-credential': 'Invalid email or password. Check both, or use the email you signed up with.',
        'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
        'auth/popup-blocked': 'Popup was blocked. Allow popups for this site and try again.',
        'auth/unauthorized-domain': 'This site is not authorized for sign-in. Add it in Firebase Console → Authentication → Settings → Authorized domains.',
        'auth/operation-not-allowed': 'Email/password sign-in is not enabled yet. Please use Google sign-in, or enable Email/Password in Firebase Console → Authentication → Sign-in method.',
        'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
        'auth/network-request-failed': 'Network error. Check your connection and try again.',
    };
    return messages[code] || error?.message || 'Authentication failed. Please try again.';
}
