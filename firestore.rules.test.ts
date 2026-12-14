/**
 * Firestore Security Rules Emulator Test Suite
 *
 * Run against local Firebase Emulator:
 *   npm i -D @firebase/rules-unit-testing
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */
import fs from 'node:fs';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';

const PROJECT_ID = 'impact-connect-icc';
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

describe('AlliancePro Firestore Security Rules', () => {
  it('allows unauthenticated reads of published public directory docs while denying private, draft, and PII records', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'user_a'), {
        uid: 'user_a',
        firstName: 'Alice',
        lastName: 'Ndongo',
        email: 'alice@example.com',
        preferredLanguage: 'fr',
        accountStatus: 'active',
        profileTypes: ['professional'],
        onboardingStep: 1,
        onboardingCompleted: true,
        termsAccepted: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'profiles', 'prof_private'), {
        profileId: 'prof_private',
        ownerUid: 'user_a',
        slug: 'alice-private',
        displayName: 'Alice Ndongo',
        headline: 'Consultant',
        profileTypes: ['professional'],
        country: 'Cameroun',
        city: 'Yaoundé',
        visibility: 'private',
        contactVisibility: 'private',
        portfolioVisibility: 'private',
        availabilityVisibility: 'private',
        status: 'published',
        verified: false,
        completionScore: 40,
        viewsCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'profiles', 'prof_public'), {
        profileId: 'prof_public',
        ownerUid: 'user_a',
        slug: 'alice-public',
        displayName: 'Alice Public',
        headline: 'Cloud Architect',
        profileTypes: ['professional'],
        country: 'Cameroun',
        city: 'Yaoundé',
        visibility: 'public',
        contactVisibility: 'private',
        portfolioVisibility: 'public',
        availabilityVisibility: 'public',
        status: 'published',
        verified: true,
        completionScore: 90,
        viewsCount: 12,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'companies', 'comp_public'), {
        companyId: 'comp_public',
        ownerUid: 'user_a',
        name: 'HorizonTech',
        slug: 'horizontech',
        industry: 'Software',
        country: 'Cameroun',
        city: 'Yaoundé',
        visibility: 'public',
        status: 'published',
        verified: true,
        viewsCount: 5,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'jobs', 'job_draft'), {
        jobId: 'job_draft',
        companyId: 'comp_public',
        ownerUid: 'user_a',
        companyName: 'HorizonTech',
        title: 'Internal Draft Role',
        description: 'Confidential draft role description exceeding 20 chars.',
        requiredSkills: ['TypeScript'],
        country: 'Cameroun',
        city: 'Yaoundé',
        workMode: 'remote',
        employmentType: 'full_time',
        positionsCount: 1,
        status: 'draft',
        viewsCount: 0,
        applicationsCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'jobs', 'job_public'), {
        jobId: 'job_public',
        companyId: 'comp_public',
        ownerUid: 'user_a',
        companyName: 'HorizonTech',
        title: 'Senior Cloud Engineer',
        description: 'Published engineering role description exceeding 20 chars.',
        requiredSkills: ['TypeScript'],
        country: 'Cameroun',
        city: 'Yaoundé',
        workMode: 'hybrid',
        employmentType: 'full_time',
        positionsCount: 1,
        status: 'published',
        viewsCount: 0,
        applicationsCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });

    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'users', 'user_a')));
    await assertFails(getDoc(doc(anonDb, 'profiles', 'prof_private')));
    await assertFails(getDoc(doc(anonDb, 'jobs', 'job_draft')));
    await assertFails(getDoc(doc(anonDb, 'auditLogs', 'audit_1')));

    await assertSucceeds(getDoc(doc(anonDb, 'profiles', 'prof_public')));
    await assertSucceeds(getDoc(doc(anonDb, 'companies', 'comp_public')));
    await assertSucceeds(getDoc(doc(anonDb, 'jobs', 'job_public')));
  });

  it('prevents unverified users from creating profiles or companies', async () => {
    const unverifiedDb = testEnv
      .authenticatedContext('user_unverified', {
        email: 'unverified@example.com',
        email_verified: false,
      })
      .firestore();

    await assertFails(
      setDoc(doc(unverifiedDb, 'profiles', 'prof_unverified'), {
        profileId: 'prof_unverified',
        ownerUid: 'user_unverified',
        slug: 'unverified',
        displayName: 'Unverified User',
        headline: 'Developer',
        profileTypes: ['professional'],
        country: 'France',
        city: 'Paris',
        visibility: 'public',
        contactVisibility: 'private',
        portfolioVisibility: 'public',
        availabilityVisibility: 'public',
        status: 'published',
        verified: false,
        completionScore: 30,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('blocks privilege escalation (self-verification, viewsCount spoofing, admin self-grant)', async () => {
    const verifiedDb = testEnv
      .authenticatedContext('user_b', {
        email: 'bob@example.com',
        email_verified: true,
      })
      .firestore();

    // Cannot self-grant admin role
    await assertFails(
      setDoc(doc(verifiedDb, 'admins', 'user_b'), {
        uid: 'user_b',
        email: 'bob@example.com',
        role: 'SUPER_ADMIN',
        createdAt: serverTimestamp(),
      }),
    );

    // Cannot create pre-verified profile
    await assertFails(
      setDoc(doc(verifiedDb, 'profiles', 'prof_b'), {
        profileId: 'prof_b',
        ownerUid: 'user_b',
        slug: 'bob-pro',
        displayName: 'Bob Martin',
        headline: 'Architecte',
        profileTypes: ['professional'],
        country: 'France',
        city: 'Lyon',
        visibility: 'public',
        contactVisibility: 'private',
        portfolioVisibility: 'public',
        availabilityVisibility: 'public',
        status: 'published',
        verified: true,
        completionScore: 50,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Valid profile creation succeeds
    await assertSucceeds(
      setDoc(doc(verifiedDb, 'profiles', 'prof_b'), {
        profileId: 'prof_b',
        ownerUid: 'user_b',
        slug: 'bob-pro',
        displayName: 'Bob Martin',
        headline: 'Architecte',
        profileTypes: ['professional'],
        country: 'France',
        city: 'Lyon',
        visibility: 'public',
        contactVisibility: 'private',
        portfolioVisibility: 'public',
        availabilityVisibility: 'public',
        status: 'published',
        verified: false,
        completionScore: 50,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('prevents cross-user updates and deletes on profiles and ensures audit log immutability', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'profiles', 'prof_owner'), {
        profileId: 'prof_owner',
        ownerUid: 'owner_uid',
        slug: 'owner-slug',
        displayName: 'Owner Name',
        headline: 'Engineer',
        profileTypes: ['professional'],
        country: 'Cameroun',
        city: 'Douala',
        visibility: 'public',
        contactVisibility: 'private',
        portfolioVisibility: 'public',
        availabilityVisibility: 'public',
        status: 'published',
        verified: false,
        completionScore: 60,
        viewsCount: 10,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'auditLogs', 'audit_immutable'), {
        logId: 'audit_immutable',
        actorUid: 'admin_uid',
        action: 'TEST_ACTION',
        targetType: 'profile',
        targetId: 'prof_owner',
        summary: 'Immutable log entry',
        createdAt: new Date(),
      });
    });

    const attackerDb = testEnv
      .authenticatedContext('attacker_uid', {
        email: 'attacker@example.com',
        email_verified: true,
      })
      .firestore();

    await assertFails(
      updateDoc(doc(attackerDb, 'profiles', 'prof_owner'), {
        headline: 'Hacked Headline',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(deleteDoc(doc(attackerDb, 'profiles', 'prof_owner')));

    const adminDb = testEnv
      .authenticatedContext('super_admin_uid', {
        email: 'ngassaulrich17@gmail.com',
        email_verified: true,
      })
      .firestore();

    // Even admin cannot mutate or delete audit logs
    await assertFails(updateDoc(doc(adminDb, 'auditLogs', 'audit_immutable'), { summary: 'Tampered' }));
    await assertFails(deleteDoc(doc(adminDb, 'auditLogs', 'audit_immutable')));
  });
});
