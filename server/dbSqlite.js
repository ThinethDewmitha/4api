/**
 * BuildX AI – In-Memory Database Layer (AI Studio migration)
 * Replaces native better-sqlite3 so the app boots without native addons.
 * Note: Data is ephemeral in-memory and resets when the container restarts.
 */
console.warn('[AI Studio] SQLite (better-sqlite3) replaced with in-memory store — data is ephemeral.');

const users = new Map();
const projects = new Map();

function nowIso() {
    return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function publicUserRow(user) {
    if (!user) return undefined;
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        address: user.address,
        is_admin: user.is_admin,
        status: user.status,
        created_at: user.created_at,
        updated_at: user.updated_at,
    };
}

function cloneProject(row) {
    if (!row) return null;
    return {
        ...row,
        specs: structuredClone(row.specs ?? {}),
        ai_analysis: structuredClone(row.ai_analysis ?? {}),
        estimate: structuredClone(row.estimate ?? {}),
        photos_meta: structuredClone(row.photos_meta ?? []),
    };
}

// ─── User Operations ──────────────────────────────────────────────────────────
export function createUser({ id, name, email, phone, address, passwordHash, googleId = null, firebaseUid = null }) {
    const normalizedEmail = email.toLowerCase().trim();
    const ts = nowIso();
    const user = {
        id,
        name,
        email: normalizedEmail,
        phone: phone || '',
        address: address || '',
        password_hash: passwordHash,
        is_admin: 0,
        status: 'active',
        google_id: googleId,
        firebase_uid: firebaseUid,
        created_at: ts,
        updated_at: ts,
    };
    users.set(id, user);
    return getUserById(id);
}

export function getUserByEmail(email) {
    const normalized = email.toLowerCase().trim();
    for (const user of users.values()) {
        if (user.email === normalized) return { ...user };
    }
    return undefined;
}

export function getUserByGoogleId(googleId) {
    for (const user of users.values()) {
        if (user.google_id === googleId) return { ...user };
    }
    return undefined;
}

export function linkGoogleAccount(userId, googleId) {
    const user = users.get(userId);
    if (!user) return undefined;
    user.google_id = googleId;
    user.updated_at = nowIso();
    return getUserById(userId);
}

export function getUserByFirebaseUid(firebaseUid) {
    for (const user of users.values()) {
        if (user.firebase_uid === firebaseUid) return { ...user };
    }
    return undefined;
}

export function linkFirebaseAccount(userId, firebaseUid) {
    const user = users.get(userId);
    if (!user) return undefined;
    user.firebase_uid = firebaseUid;
    user.updated_at = nowIso();
    return getUserById(userId);
}

export function hasAdminUser() {
    for (const user of users.values()) {
        if (user.is_admin === 1) return true;
    }
    return false;
}

export function getUserById(id) {
    return publicUserRow(users.get(id));
}

export function getAllUsers() {
    const counts = new Map();
    for (const project of projects.values()) {
        counts.set(project.user_id, (counts.get(project.user_id) || 0) + 1);
    }
    return Array.from(users.values())
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((u) => ({
            ...publicUserRow(u),
            project_count: counts.get(u.id) || 0,
        }));
}

export function updateUser(id, updates) {
    const user = users.get(id);
    if (!user) return undefined;
    let changed = false;
    for (const [key, val] of Object.entries(updates)) {
        if (['name', 'phone', 'address', 'status', 'is_admin', 'google_id', 'firebase_uid'].includes(key)) {
            user[key] = val;
            changed = true;
        }
    }
    if (changed) user.updated_at = nowIso();
    return getUserById(id);
}

export function deleteUser(id) {
    for (const [pid, project] of projects.entries()) {
        if (project.user_id === id) projects.delete(pid);
    }
    users.delete(id);
}

// ─── Project Operations ───────────────────────────────────────────────────────
export function createProject({ id, userId, projectName, specs, aiAnalysis, estimate, photosMeta }) {
    const ts = nowIso();
    const project = {
        id,
        user_id: userId,
        project_name: projectName || 'Untitled Project',
        specs: structuredClone(specs || {}),
        ai_analysis: structuredClone(aiAnalysis || {}),
        estimate: structuredClone(estimate || {}),
        photos_meta: structuredClone(photosMeta || []),
        status: 'completed',
        created_at: ts,
        updated_at: ts,
    };
    projects.set(id, project);
    return getProjectById(id);
}

export function getProjectById(id) {
    return cloneProject(projects.get(id));
}

export function getProjectsByUser(userId) {
    return Array.from(projects.values())
        .filter((p) => p.user_id === userId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(cloneProject);
}

export function getAllProjects() {
    return Array.from(projects.values())
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((p) => {
            const owner = users.get(p.user_id);
            return {
                ...cloneProject(p),
                user_name: owner?.name || null,
                user_email: owner?.email || null,
            };
        });
}

export function updateProject(id, updates) {
    const project = projects.get(id);
    if (!project) return null;
    let changed = false;
    for (const [key, val] of Object.entries(updates)) {
        if (['project_name', 'status'].includes(key)) {
            project[key] = val;
            changed = true;
        }
        if (['specs', 'ai_analysis', 'estimate', 'photos_meta'].includes(key)) {
            project[key] = structuredClone(val);
            changed = true;
        }
    }
    if (changed) project.updated_at = nowIso();
    return getProjectById(id);
}

export function deleteProject(id) {
    projects.delete(id);
}

// ─── Stats ────────────────────────────────────────────────────────────────────
export function getDashboardStats() {
    const allUsers = Array.from(users.values());
    const allProjects = Array.from(projects.values());
    return {
        totalUsers: allUsers.length,
        activeUsers: allUsers.filter((u) => u.status === 'active').length,
        totalProjects: allProjects.length,
        completedProjects: allProjects.filter((p) => p.status === 'completed').length,
    };
}

export function getDatabaseMode() {
    return 'memory';
}

export default {
    prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 0 }) }),
};
