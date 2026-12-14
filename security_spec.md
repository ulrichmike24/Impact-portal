# Security Specification — AlliancePro Network Portal

## 1. Data Invariants

1. **Identity Integrity**: Every user-owned document (`users`, `profiles`, `profileSkills`, `experiences`, `educations`, `certifications`, `projects`, `services`, `savedProfiles`, `savedJobs`, `verificationRequests`) MUST bind `ownerUid == request.auth.uid` on creation and preserve `ownerUid` immutably on update.
2. **PII Isolation**: Private user account data (`users/{uid}`) including private email, private phone, and account status is readable ONLY by the authenticated owner or verified Admin. Public directories (`profiles/{profileId}`, `companies/{companyId}`, `projects/{projectId}`, `services/{serviceId}`) are readable only when `visibility == 'public' && status == 'published'` (and `jobs/{jobId}` only when `status == 'published'`); direct contact details in public UI remain masked until verified sign-in.
3. **Privilege Separation**: Administrative privileges (`admins/{uid}`) are never self-assigned by client registration. `ADMIN` and `SUPER_ADMIN` checks require a verified email (`email_verified == true`) matching a trusted `admins/{uid}` document or the bootstrapped Super Admin email.
4. **Company Membership Master Gate**: Modifying company-owned jobs or reading company applications requires active membership in `companyMembers/{companyId}_{uid}` with an authorized role (`OWNER`, `ADMIN`, `RECRUITER`), or `isAdmin()`.
5. **Application Confidentiality & Terminal Locking**: `applications/{applicationId}` is readable ONLY by `applicantUid`, an active authorized member of `companyId`, or an Admin. Once an application reaches a terminal status (`accepted`, `rejected`, `withdrawn`), non-admins cannot alter its status.
6. **Temporal Integrity & Path Hardening**: All document IDs are validated against `^[a-zA-Z0-9_\-]+$` (`<= 128` chars, or `<= 260` for composite IDs), and `createdAt` / `updatedAt` are bound strictly to `request.time`.
7. **Zero Shadow Fields**: Every collection enforces strict `keys().hasAll(...) && keys().hasOnly(...)` on `create` and `affectedKeys().hasOnly(...)` per action on `update`.
8. **Direct Messaging Confidentiality & Master Gate**: `conversations/{conversationId}` and `conversations/{conversationId}/messages/{messageId}` are readable and writable ONLY by `senderUid` and `recipientUid` (verified users, non-suspended), preventing self-messaging, spoofing of author UIDs, or tampering with existing messages (`update, delete: if false` for non-admins).
9. **Bounded Raster Image Payloads**: `profiles.photoUrl`, `companies.logoUrl`, and `projects.imageUrls[0]` are capped at `200000` characters in Firestore rules to allow client-compressed JPEG data URLs without enabling Denial-of-Wallet document bloat, while client rendering strictly rejects non-raster/executable schemes (`svg+xml`, `text/html`, `javascript:`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **User A reads User B's private account (`users/userB`)** -> Denied by `isOwner(uid)` PII isolation.
2. **User A writes/edits User B's profile (`profiles/profB`)** -> Denied by `existing().ownerUid == request.auth.uid`.
3. **User A deletes User B's portfolio project (`projects/projB`)** -> Denied by `existing().ownerUid == request.auth.uid`.
4. **Applicant reads another applicant's job application (`applications/appOther`)** -> Denied by applicant/company-member gate.
5. **Company B member reads Company A's applications** -> Denied by `exists(/companyMembers/${companyA}_${uidB})`.
6. **Normal user attempts to create `admins/{myUid}` with `role: 'SUPER_ADMIN'`** -> Denied (`allow create: if isAdmin()`).
7. **User sends a "Shadow Update" adding `verified: true` on `profiles/{myProfile}`** -> Denied by `affectedKeys().hasOnly(...)`.
8. **Suspended user attempts to publish a job or submit an application** -> Denied by `isNotSuspended()` gate checking `users/{uid}.accountStatus != 'suspended'`.
9. **Unauthenticated visitor attempts to read private/draft profile (`status: 'draft'` or `visibility: 'private'`), draft job, or private company** -> Denied (`visibility == 'public' && status == 'published'` / `status == 'published'` required).
10. **Spoofed email claim with `email_verified: false` tries admin action** -> Denied by `request.auth.token.email_verified == true`.
11. **Oversized ID poisoning (`1.5KB` string in `profileId`)** -> Denied by `isValidId(profileId)`.
12. **User tries to mutate `auditLogs/{logId}`** -> Denied (`allow update, delete: if false`).
