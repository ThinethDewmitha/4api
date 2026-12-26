/**
 * BuildX AI – Frontend Data & Auth API Client (Firebase Auth + Firestore)
 */
import {
    doc,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    collection,
    query,
    where,
    orderBy,
    limit,
    serverTimestamp,
    getCountFromServer,
} from 'firebase/firestore';
import {
    firebaseSignOut,
    getFirebaseAuth,
    getFirebaseDb,
    OperationType,
    handleFirestoreError,
} from './firebase';

const ADMIN_EMAIL = 'thinethdewmitha0@gmail.com';

function tsToIso(value) {
    if (!value) return new Date().toISOString();
    if (typeof value === 'string') return value;
    if (typeof value?.toDate === 'function') return value.toDate().toISOString();
    return new Date().toISOString();
}

function isAdminUser(firebaseUser) {
    return Boolean(
        firebaseUser?.emailVerified
        && firebaseUser?.email?.toLowerCase() === ADMIN_EMAIL,
    );
}

function toPublicUser(data, fallbackUser = null) {
    const email = (data?.email || fallbackUser?.email || '').toLowerCase();
    return {
        id: data?.uid || fallbackUser?.uid || '',
        uid: data?.uid || fallbackUser?.uid || '',
        name: data?.name || fallbackUser?.displayName || email.split('@')[0] || 'User',
        email,
        phone: data?.phone || '',
        address: data?.address || '',
        isAdmin: Boolean(fallbackUser ? isAdminUser(fallbackUser) : email === ADMIN_EMAIL),
        status: data?.status || 'active',
        created_at: tsToIso(data?.createdAt),
        updated_at: tsToIso(data?.updatedAt),
    };
}

function toProjectRecord(id, data) {
    return {
        id,
        user_id: data.ownerId,
        ownerId: data.ownerId,
        user_name: data.userName || '',
        user_email: data.userEmail || '',
        project_name: data.projectName || 'Untitled Project',
        specs: data.specs || {},
        ai_analysis: data.aiAnalysis || {},
        estimate: data.estimate || {},
        photos_meta: data.photosMeta || [],
        status: data.status || 'completed',
        created_at: tsToIso(data.createdAt),
        updated_at: tsToIso(data.updatedAt),
    };
}

function sanitizeMap(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return JSON.parse(JSON.stringify(value));
}

function sanitizePhotosMeta(photosMeta) {
    if (!Array.isArray(photosMeta)) return [];
    return photosMeta.slice(0, 10).map((item) => ({
        side: String(item?.side || '').slice(0, 40),
        name: String(item?.name || item?.originalName || '').slice(0, 120),
        size: Number(item?.size || 0),
    }));
}

function makeProjectId() {
    const raw = (globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`)
        .replace(/[^a-zA-Z0-9_-]/g, '');
    return `proj_${raw.slice(0, 24)}`;
}

// ─── Auth (Firebase) ──────────────────────────────────────────────────────────
export async function syncFirebaseSession(idToken, profile = {}) {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    const firebaseUser = auth?.currentUser;
    if (!firebaseUser || !db) {
        throw new Error('Firebase is not initialized. Please sign in again.');
    }

    const uid = firebaseUser.uid;
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);

    let publicUser;
    try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
            const payload = {
                uid,
                name: String(profile.name || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User').slice(0, 120),
                email: String(firebaseUser.email || '').toLowerCase().slice(0, 200),
                phone: String(profile.phone || '').slice(0, 40),
                address: String(profile.address || '').slice(0, 300),
                status: 'active',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            };
            if (firebaseUser.emailVerified) {
                await setDoc(userRef, payload);
            }
            publicUser = toPublicUser(payload, firebaseUser);
        } else {
            const existing = snap.data();
            if (existing.status === 'suspended') {
                throw new Error('Your account has been suspended. Please contact support.');
            }
            if (firebaseUser.emailVerified && (profile.name || profile.phone || profile.address)) {
                const updates = { updatedAt: serverTimestamp() };
                if (profile.name) updates.name = String(profile.name).slice(0, 120);
                if (profile.phone) updates.phone = String(profile.phone).slice(0, 40);
                if (profile.address) updates.address = String(profile.address).slice(0, 300);
                await updateDoc(userRef, updates);
                publicUser = toPublicUser({ ...existing, ...updates }, firebaseUser);
            } else {
                publicUser = toPublicUser(existing, firebaseUser);
            }
        }
    } catch (error) {
        if (error instanceof Error && error.message.includes('suspended')) throw error;
        handleFirestoreError(error, OperationType.WRITE, userPath);
    }

    if (idToken) localStorage.setItem('buildx_token', idToken);
    localStorage.setItem('buildx_user', JSON.stringify(publicUser));
    return { user: publicUser };
}

export async function getMe() {
    const auth = getFirebaseAuth();
    const firebaseUser = auth?.currentUser;
    if (!firebaseUser) throw new Error('Authentication required');
    const idToken = await firebaseUser.getIdToken();
    return syncFirebaseSession(idToken);
}

export async function logout() {
    try {
        await firebaseSignOut();
    } catch {
        // ignore sign-out errors
    }
    localStorage.removeItem('buildx_token');
    localStorage.removeItem('buildx_user');
}

export function getStoredUser() {
    const raw = localStorage.getItem('buildx_user');
    return raw ? JSON.parse(raw) : null;
}

export function getStoredToken() {
    return localStorage.getItem('buildx_token');
}

// ─── User Profile ─────────────────────────────────────────────────────────────
export async function updateProfile({ name, phone, address }) {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    const firebaseUser = auth?.currentUser;
    if (!firebaseUser || !db) throw new Error('Authentication required');

    const uid = firebaseUser.uid;
    const path = `users/${uid}`;
    const updates = {
        name: String(name || firebaseUser.displayName || 'User').slice(0, 120),
        phone: String(phone || '').slice(0, 40),
        address: String(address || '').slice(0, 300),
        updatedAt: serverTimestamp(),
    };

    try {
        await updateDoc(doc(db, 'users', uid), updates);
    } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
    }

    const current = getStoredUser();
    const updatedUser = {
        ...current,
        name: updates.name,
        phone: updates.phone,
        address: updates.address,
    };
    localStorage.setItem('buildx_user', JSON.stringify(updatedUser));
    return { user: updatedUser };
}

// ─── Projects ─────────────────────────────────────────────────────────────────
export async function saveProject({ projectName, specs, aiAnalysis, estimate, photosMeta }) {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    const firebaseUser = auth?.currentUser;
    if (!firebaseUser || !db) throw new Error('Please sign in to save projects.');

    const id = makeProjectId();
    const path = `projects/${id}`;
    const payload = {
        ownerId: firebaseUser.uid,
        userName: String(firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User').slice(0, 120),
        userEmail: String(firebaseUser.email || '').toLowerCase().slice(0, 200),
        projectName: String(projectName || 'Untitled Project').slice(0, 180),
        status: 'completed',
        specs: sanitizeMap(specs),
        aiAnalysis: sanitizeMap(aiAnalysis),
        estimate: sanitizeMap(estimate),
        photosMeta: sanitizePhotosMeta(photosMeta),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    };

    try {
        await setDoc(doc(db, 'projects', id), payload);
    } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
    }

    return { project: toProjectRecord(id, payload) };
}

export async function getMyProjects() {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    const uid = auth?.currentUser?.uid;
    if (!uid || !db) return { projects: [] };

    const path = 'projects';
    try {
        const q = query(
            collection(db, path),
            where('ownerId', '==', uid),
            limit(50),
        );
        const snap = await getDocs(q);
        const projects = snap.docs
            .map((d) => toProjectRecord(d.id, d.data()))
            .sort((a, b) => b.created_at.localeCompare(a.created_at));
        return { projects };
    } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
    }
}

export async function getProject(id) {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    const path = `projects/${id}`;
    try {
        const snap = await getDoc(doc(db, 'projects', id));
        if (!snap.exists()) throw new Error('Project not found.');
        return { project: toProjectRecord(snap.id, snap.data()) };
    } catch (error) {
        handleFirestoreError(error, OperationType.GET, path);
    }
}

export async function updateProject(id, updates) {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    const path = `projects/${id}`;
    const payload = { updatedAt: serverTimestamp() };
    if (updates.project_name || updates.projectName) {
        payload.projectName = String(updates.project_name || updates.projectName).slice(0, 180);
    }
    if (updates.status) payload.status = updates.status;
    if (updates.specs) payload.specs = sanitizeMap(updates.specs);
    if (updates.ai_analysis || updates.aiAnalysis) {
        payload.aiAnalysis = sanitizeMap(updates.ai_analysis || updates.aiAnalysis);
    }
    if (updates.estimate) payload.estimate = sanitizeMap(updates.estimate);
    if (updates.photos_meta || updates.photosMeta) {
        payload.photosMeta = sanitizePhotosMeta(updates.photos_meta || updates.photosMeta);
    }

    try {
        await updateDoc(doc(db, 'projects', id), payload);
        const snap = await getDoc(doc(db, 'projects', id));
        return { project: toProjectRecord(snap.id, snap.data()) };
    } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
    }
}

export async function deleteProject(id) {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    const path = `projects/${id}`;
    try {
        await deleteDoc(doc(db, 'projects', id));
        return { success: true };
    } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
    }
}

// ─── Admin ────────────────────────────────────────────────────────────────────
export async function getAdminStats() {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    try {
        const usersRef = collection(db, 'users');
        const projectsRef = collection(db, 'projects');
        const [totalUsersSnap, activeUsersSnap, totalProjectsSnap, completedProjectsSnap] = await Promise.all([
            getCountFromServer(usersRef),
            getCountFromServer(query(usersRef, where('status', '==', 'active'))),
            getCountFromServer(projectsRef),
            getCountFromServer(query(projectsRef, where('status', '==', 'completed'))),
        ]);
        return {
            stats: {
                totalUsers: totalUsersSnap.data().count,
                activeUsers: activeUsersSnap.data().count,
                totalProjects: totalProjectsSnap.data().count,
                completedProjects: completedProjectsSnap.data().count,
            },
        };
    } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'admin/stats');
    }
}

export async function getAdminUsers() {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    try {
        const [usersSnap, projectsSnap] = await Promise.all([
            getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100))),
            getDocs(query(collection(db, 'projects'), limit(200))),
        ]);
        const counts = new Map();
        projectsSnap.docs.forEach((d) => {
            const ownerId = d.data().ownerId;
            if (ownerId) counts.set(ownerId, (counts.get(ownerId) || 0) + 1);
        });
        const users = usersSnap.docs.map((d) => ({
            ...toPublicUser(d.data()),
            project_count: counts.get(d.id) || 0,
        }));
        return { users };
    } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'users');
    }
}

export async function getAdminUser(id) {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    try {
        const [userSnap, projSnap] = await Promise.all([
            getDoc(doc(db, 'users', id)),
            getDocs(query(collection(db, 'projects'), where('ownerId', '==', id), limit(50))),
        ]);
        if (!userSnap.exists()) throw new Error('User not found.');
        return {
            user: toPublicUser(userSnap.data()),
            projects: projSnap.docs.map((d) => toProjectRecord(d.id, d.data())),
        };
    } catch (error) {
        handleFirestoreError(error, OperationType.GET, `users/${id}`);
    }
}

export async function updateAdminUser(id, updates) {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    const path = `users/${id}`;
    const payload = { updatedAt: serverTimestamp() };
    if (updates.name) payload.name = String(updates.name).slice(0, 120);
    if (updates.phone !== undefined) payload.phone = String(updates.phone || '').slice(0, 40);
    if (updates.address !== undefined) payload.address = String(updates.address || '').slice(0, 300);
    if (updates.status) payload.status = updates.status;
    try {
        await updateDoc(doc(db, 'users', id), payload);
        const snap = await getDoc(doc(db, 'users', id));
        return { user: toPublicUser(snap.data()) };
    } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
    }
}

export async function deleteAdminUser(id) {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    const path = `users/${id}`;
    try {
        const projSnap = await getDocs(query(collection(db, 'projects'), where('ownerId', '==', id), limit(50)));
        await Promise.all(projSnap.docs.map((d) => deleteDoc(doc(db, 'projects', d.id))));
        await deleteDoc(doc(db, 'users', id));
        return { success: true };
    } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
    }
}

export async function getAdminProjects() {
    const db = getFirebaseDb();
    if (!db) throw new Error('Database not configured.');
    try {
        const snap = await getDocs(query(collection(db, 'projects'), orderBy('createdAt', 'desc'), limit(100)));
        return { projects: snap.docs.map((d) => toProjectRecord(d.id, d.data())) };
    } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'projects');
    }
}

export async function updateAdminProject(id, updates) {
    return updateProject(id, updates);
}

export async function deleteAdminProject(id) {
    return deleteProject(id);
}
