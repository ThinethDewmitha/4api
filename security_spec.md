# Security Specification — BuildX AI

## 1. Data Invariants
1. Every `/users/{userId}` document can only be read or created/updated by the matching verified owner (`request.auth.uid == userId`) or an admin.
2. Users cannot self-assign `status: 'suspended'` on creation or modify `status`, `uid`, `email`, or `createdAt` during profile updates.
3. Every `/projects/{projectId}` document must have an `ownerId` strictly equal to `request.auth.uid` on create, and `ownerId` / `createdAt` are immutable on update.
4. Reading/listing `/projects` is strictly scoped to `resource.data.ownerId == request.auth.uid` or admin.
5. All document IDs (`userId`, `projectId`) must match `^[a-zA-Z0-9_\-]+$` with length <= 128.
6. All string fields enforce explicit max length checks; `photosMeta` is strictly bounded to `<= 10` items.
7. All `createdAt` and `updatedAt` fields must equal `request.time` on create/update.
8. `/admins/{userId}` documents cannot be written from clients.
9. Default deny catch-all rejects every unmatched path.
10. Once a project is modified, `status` transitions and `affectedKeys()` are strictly allowlisted; terminal state `completed` prevents non-admin updates.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read of `/users/u1`**: No `request.auth`.
2. **Cross-user PII read of `/users/u2` as `u1`**: Fails `isOwner(userId) || isAdmin()`.
3. **Shadow field on user create**: `{ uid, name, email, phone, address, status: 'active', isAdmin: true, createdAt, updatedAt }` fails `hasOnly`.
4. **Email spoofing admin**: Token with `email: 'thinethdewmitha0@gmail.com'` and `email_verified: false` fails `isAdmin()`.
5. **User self-reactivation**: Suspended user updates `status: 'active'` fails `affectedKeys().hasOnly(['name', 'phone', 'address', 'updatedAt'])`.
6. **Project owner spoofing**: `u1` creates `/projects/p1` with `ownerId: 'u2'`.
7. **ID poisoning**: Create `/projects/` with a 200-char or invalid-char document ID.
8. **Shadow field on project create**: Extra key `approvedBy: 'admin'` fails `hasOnly`.
9. **Client-forged timestamp**: `createdAt` set to past client timestamp instead of `request.time`.
10. **Cross-user project list**: `u1` queries `/projects` without `where('ownerId', '==', 'u1')`.
11. **Value poisoning on project update**: Owner sets `projectName` to a 500-char string.
12. **Client admin escalation**: `u1` attempts `setDoc('/admins/u1', { uid: 'u1', createdAt: ... })`.
