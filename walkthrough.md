# Security Summary

Impact Connect enforces Firebase Authentication (Google Auth with verified email claims), strict Cloud Firestore security rules, and PBKDF2-SHA-256 Super Admin credential verification to protect user records, directories, and administrative workflows against unauthorized reads, privilege escalation, and data leakage.

## Authentication & Access Protection
- **Platform-Wide Google Auth Gate**: All member directories (`/professionals`, `/entrepreneurs`, `/companies`, `/services`, `/portfolios`, `/jobs`), detail pages (`/profile/:profileId`, `/company/:companyId`), member dashboards, and the contact submission form require an active, verified Google Authentication session (`firebaseUser && isEmailVerified`). Unauthenticated visitors on `/` see only public marketing hero content and a Google sign-in prompt—no database catalog queries run before authentication.
- **Database-Level Read Lock**: `firestore.rules` requires `isVerifiedUser()` (authenticated with `request.auth.token.email_verified == true`) on every `get` and `list` rule across `profiles`, `companies`, `categories`, `skills`, `profileSkills`, `experiences`, `educations`, `certifications`, `projects`, `services`, `jobs`, `users`, `admins`, `applications`, and related collections, preventing unauthenticated scraping or direct Firestore REST queries.
- **Strict Role & Workspace Isolation**: Standard users are isolated strictly to their own primary workspace (`/dashboard`, `/dashboard/entrepreneur`, or `/dashboard/company`), with no multi-account workspace switcher. Client writes cannot self-assign `SUPER_ADMIN` privileges, modify moderation status (`published`/`flagged`/`suspended`), or forge `verification_approved` / `verification_rejected` / `announcement` notifications (`firestore.rules` enforces `isAdmin()` for those notification types).
- **Spam & Abuse Prevention**: `contactMessages` creation requires `isVerifiedUser() && isNotSuspended()` alongside strict schema validation, preventing anonymous spam writes.

## Super Admin Credential & Session Hardening
- **Per-Exit Automatic Session Locking**: Navigating away from `/admin` (including clicking the logo, returning to `/`, opening `/admin/login`, or unmounting the admin `DashboardLayout`) immediately clears `adminUnlockedUid` via `lockAdminSession()`. Re-entering `/admin` always requires fresh Super Admin credential verification.
- **Zero Email Leakage in UI & Placeholders**: No administrator email address is ever prefilled on sign-in, shown in input `placeholder` attributes, exposed in browser autofill (`autoComplete="off"`), or displayed inside the Super Admin dashboard badge.
- **Immutable Sealed Credentials**: `admins/{uid}` stores a PBKDF2-SHA-256 salted hash (`120,000` iterations, 16-byte random salt). Once sealed (`accessHash` exists), `firestore.rules` forbids overwriting `accessHash` from any client (`!('accessHash' in existing())`), blocking credential tampering.

## Privacy & Dependency Audit
- **Private Contact Stripping**: Whenever `contactVisibility === 'private'` in onboarding (`RegisterOnboardingPage.tsx`) or profile editing (`ProProfileEditPage.tsx`), `publicEmail` and `publicPhone` are stripped to empty strings (`''`) before saving to Firestore, ensuring private contact details are never stored on public profile documents.
- **Dependency Audit (`bun audit`)**: Audited project dependencies; all direct packages are current (`firebase@^13.4.0`). One transitive advisory exists in `firebase > @firebase/firestore > @grpc/grpc-js@1.9.16` (Node.js server-only transport dependency unused in the browser Vite bundle; no newer range is published under `firebase@13.4.0`).

---

## PoC Verification

### 1. Unauthenticated Data Access Blocked
- **Scenario**: An unauthenticated client attempts to access `/professionals`, `/jobs`, `/contact`, or query Firestore `profiles`/`companies`/`jobs` directly.
- **Verification**:
  - Frontend routes wrap directories and detail pages in `<ProtectedRoute>`, redirecting unauthenticated requests to `/login` (Google Auth).
  - `HomePage.tsx` suppresses `loadData()` when `!isAuthenticated` and renders the Google Auth gate card instead of catalog queries.
  - Deployed `firestore.rules` rejects any unauthenticated `get` or `list` call with `permission-denied` because `isVerifiedUser()` evaluates to `false`.

### 2. Super Admin Auto-Lock & Zero Email Exposure
- **Scenario**: Authenticated Super Admin unlocks `/admin`, then navigates to `/` or `/admin/login` and tries to revisit `/admin`.
- **Verification**:
  - `DashboardLayout` unmount cleanup and `<AdminSessionAutoLock />` in `App.tsx` invoke `lockAdminSession()`, resetting `isAdminSessionUnlocked` to `false`.
  - Returning to `/admin` immediately redirects through `<ProtectedRoute requireAdmin>` to `/admin/login`.
  - `AdminLoginPage.tsx` calls `lockAdminSession()` on mount, does not prefill email from Google Auth, has `autoComplete="off"` with no `placeholder` hints, and `AdminDashboardPage.tsx` renders only `Super Admin` without exposing the admin email.
  - Automated unit test in `src/__tests__/domain.test.ts` verifies PBKDF2-SHA-256 salting, correct passphrase acceptance, and wrong passphrase rejection.
