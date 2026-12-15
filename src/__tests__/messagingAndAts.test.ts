import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockGetDoc,
  mockSetDoc,
  mockUpdateDoc,
  mockBatchSet,
  mockBatchUpdate,
  mockBatchCommit,
  mockCreateNotification,
  mockAuthState,
} = vi.hoisted(() => ({
  mockGetDoc: vi.fn(),
  mockSetDoc: vi.fn(),
  mockUpdateDoc: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchUpdate: vi.fn(),
  mockBatchCommit: vi.fn(),
  mockCreateNotification: vi.fn(),
  mockAuthState: {
    currentUser: {
      uid: 'user_sender',
      email: 'sender@example.com',
      emailVerified: false,
    },
  },
}));

vi.mock('firebase/app', () => ({
  getApps: () => [{ name: '[DEFAULT]' }],
  getApp: () => ({ name: '[DEFAULT]' }),
  initializeApp: () => ({ name: '[DEFAULT]' }),
}));

vi.mock('firebase/auth', () => ({
  getAuth: () => mockAuthState,
  connectAuthEmulator: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({ _type: 'firestore' }),
  initializeFirestore: () => ({ _type: 'firestore' }),
  connectFirestoreEmulator: vi.fn(),
  collection: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  getDocFromServer: vi.fn().mockResolvedValue({ exists: () => false }),
  getDocs: vi.fn(),
  onSnapshot: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  setDoc: (...args: unknown[]) => mockSetDoc(...args),
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  deleteDoc: vi.fn(),
  serverTimestamp: vi.fn(() => ({ _type: 'serverTimestamp' })),
  writeBatch: vi.fn(() => ({
    set: mockBatchSet,
    update: mockBatchUpdate,
    commit: mockBatchCommit,
  })),
}));

vi.mock('firebase/storage', () => ({
  getStorage: () => ({ maxUploadRetryTime: 0, maxOperationRetryTime: 0 }),
  connectStorageEmulator: vi.fn(),
}));

vi.mock('../services/jobs/jobService', () => ({
  createNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));

import {
  buildConversationId,
  getUnreadCountForUser,
  getCounterpartyName,
  startOrSendInquiry,
  sendMessageReply,
} from '../services/messaging/messagingService';
import {
  clearMemoryE2eeCache,
  computeConversationSafetyCode,
  decryptConversationPreview,
  decryptMessageText,
  E2EE_ECDH_VERSION,
  ENCRYPTED_PLACEHOLDER_BODY,
  ENCRYPTED_PLACEHOLDER_PREVIEW,
  encryptConversationPayload,
  ensureUserMessagingKeys,
  getCachedNotificationPrefs,
  saveMessagingNotificationPrefs,
} from '../services/messaging/e2eeService';
import { playMessageNotificationSound } from '../utils/notificationSound';
import { groupApplicationsByStage } from '../components/company/CompanyApplicationsAts';
import {
  inquirySchema,
  directMessageSchema,
  recruiterNotesSchema,
} from '../schemas/validation';
import { ConflictException, PermissionDeniedException, ValidationException } from '../utils/exceptions';
import type { Conversation, DirectMessage, JobApplication } from '../types/domain';

describe('Messaging Service Helpers, Validation & Atomic Encrypted Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearMemoryE2eeCache();
    mockBatchCommit.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue(undefined);
    mockSetDoc.mockResolvedValue(undefined);
    mockUpdateDoc.mockResolvedValue(undefined);
  });

  it('builds deterministic symmetric conversation IDs adhering to Firestore ID pattern', () => {
    const id1 = buildConversationId('user_b', 'user_a', 'profile', 'prof_123');
    const id2 = buildConversationId('user_a', 'user_b', 'profile', 'prof_123');
    expect(id1).toBe(id2);
    expect(id1).toBe('user_a_user_b_profile_prof_123');
    expect(id1).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(id1.length).toBeLessThanOrEqual(240);
  });

  it('computes unread counts and counterparty names for sender and recipient', () => {
    const conv: Conversation = {
      conversationId: 'u1_u2_company_c1',
      senderUid: 'u1',
      recipientUid: 'u2',
      senderName: 'Alice Ndongo',
      recipientName: 'Horizon Tech',
      subject: 'Partenariat Cloud',
      inquiryType: 'partnership',
      contextType: 'company',
      lastMessagePreview: 'Bonjour',
      lastMessageSenderUid: 'u1',
      unreadBySender: 0,
      unreadByRecipient: 3,
      status: 'open',
    };

    expect(getUnreadCountForUser(conv, 'u1')).toBe(0);
    expect(getUnreadCountForUser(conv, 'u2')).toBe(3);
    expect(getUnreadCountForUser(conv, 'u3')).toBe(0);

    expect(getCounterpartyName(conv, 'u1')).toBe('Horizon Tech');
    expect(getCounterpartyName(conv, 'u2')).toBe('Alice Ndongo');
  });

  it('validates inquiry, direct message, and recruiter notes payloads', () => {
    expect(
      inquirySchema.safeParse({
        subject: 'Mission architecture cloud',
        inquiryType: 'mission',
        message: 'Nous souhaitons discuter d’une mission de 3 semaines.',
      }).success,
    ).toBe(true);

    expect(
      inquirySchema.safeParse({
        subject: 'A',
        inquiryType: 'mission',
        message: 'Hi',
      }).success,
    ).toBe(false);

    expect(directMessageSchema.safeParse({ body: 'Merci pour votre retour !' }).success).toBe(true);
    expect(directMessageSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(recruiterNotesSchema.safeParse({ recruiterNotes: 'Bon profil technique.' }).success).toBe(true);
  });

  it('creates a new encrypted conversation + message atomically without storing plaintext in Firestore', async () => {
    mockGetDoc.mockResolvedValue({ exists: () => false });
    mockCreateNotification.mockRejectedValue(new Error('notification failed'));

    const secretMessage = 'Bonjour Claire, voici notre budget confidentiel: 42 500 EUR.';
    const cid = await startOrSendInquiry({
      senderUid: 'user_sender',
      senderName: 'Jean Mbarga',
      recipientUid: 'user_recipient',
      recipientName: 'Claire Owona',
      subject: 'Collaboration mission audit',
      inquiryType: 'mission',
      contextType: 'profile',
      contextId: 'prof_recipient',
      contextTitle: 'Claire Owona',
      message: secretMessage,
    });

    expect(cid).toBe('user_recipient_user_sender_profile_prof_recipient');
    expect(mockBatchSet).toHaveBeenCalledTimes(2);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);

    const convWrite = mockBatchSet.mock.calls[0][1] as Record<string, unknown>;
    const msgWrite = mockBatchSet.mock.calls[1][1] as Record<string, unknown>;
    expect(convWrite.isEncrypted).toBe(true);
    expect(convWrite.lastMessagePreview).toBe(ENCRYPTED_PLACEHOLDER_PREVIEW);
    expect(typeof convWrite.lastMessageCiphertext).toBe('string');
    expect(typeof convWrite.lastMessageIv).toBe('string');
    expect(JSON.stringify(convWrite)).not.toContain('42 500 EUR');

    expect(msgWrite.isEncrypted).toBe(true);
    expect(msgWrite.body).toBe(ENCRYPTED_PLACEHOLDER_BODY);
    expect(typeof msgWrite.ciphertext).toBe('string');
    expect(typeof msgWrite.iv).toBe('string');
    expect(JSON.stringify(msgWrite)).not.toContain('42 500 EUR');
  });

  it('sends an encrypted reply atomically and updates unread count without failing on notification error', async () => {
    mockGetDoc.mockResolvedValue({ exists: () => false });
    mockCreateNotification.mockRejectedValue(new Error('notification timeout'));
    const conv: Conversation = {
      conversationId: 'user_recipient_user_sender_profile_prof_recipient',
      senderUid: 'user_sender',
      recipientUid: 'user_recipient',
      senderName: 'Jean Mbarga',
      recipientName: 'Claire Owona',
      subject: 'Collaboration mission audit',
      inquiryType: 'mission',
      contextType: 'profile',
      lastMessagePreview: ENCRYPTED_PLACEHOLDER_PREVIEW,
      lastMessageSenderUid: 'user_sender',
      unreadBySender: 0,
      unreadByRecipient: 1,
      status: 'open',
    };

    const replyText = 'Bonjour Jean, je suis disponible mardi à 14h.';
    const reply = await sendMessageReply({
      conversation: conv,
      authorUid: 'user_recipient',
      authorName: 'Claire Owona',
      body: replyText,
    });

    expect(reply.authorUid).toBe('user_recipient');
    expect(reply.conversationSenderUid).toBe('user_sender');
    expect(reply.conversationRecipientUid).toBe('user_recipient');
    expect(reply.isEncrypted).toBe(true);
    expect(reply.body).toBe(ENCRYPTED_PLACEHOLDER_BODY);
    expect(reply.decryptedBody).toBe(replyText);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);

    const writtenMsg = mockBatchSet.mock.calls[0][1] as Record<string, unknown>;
    expect(JSON.stringify(writtenMsg)).not.toContain('mardi à 14h');
  });

  it('rejects self-messaging and invalid participant UIDs before hitting Firestore', async () => {
    await expect(
      startOrSendInquiry({
        senderUid: 'user_sender',
        senderName: 'Jean',
        recipientUid: 'user_sender',
        recipientName: 'Jean',
        subject: 'Test',
        inquiryType: 'general',
        contextType: 'profile',
        message: 'Bonjour test',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      startOrSendInquiry({
        senderUid: 'user_sender',
        senderName: 'Jean',
        recipientUid: 'invalid uid with spaces',
        recipientName: 'Autre',
        subject: 'Test',
        inquiryType: 'general',
        contextType: 'profile',
        message: 'Bonjour test',
      }),
    ).rejects.toBeInstanceOf(ValidationException);
  });

  it('provides clear permission-denied copy without blocking on email verification', () => {
    const ex = new PermissionDeniedException();
    expect(ex.getUserMessage('fr').toLowerCase()).not.toContain('email vérifié');
    expect(ex.getUserMessage('en').toLowerCase()).not.toContain('verified email');
  });
});

describe('End-to-End Encryption (ECDH P-256 + AES-256-GCM) & Sound Helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearMemoryE2eeCache();
  });

  it('encrypts with ECDH+AES-256-GCM so only sender & recipient can decrypt and third parties fail', async () => {
    const store = new Map<string, Record<string, unknown>>();

    mockGetDoc.mockImplementation(async (ref: { path: string }) => {
      const data = store.get(ref.path);
      return {
        exists: () => Boolean(data),
        data: () => data,
      };
    });
    mockSetDoc.mockImplementation(async (ref: { path: string }, data: Record<string, unknown>) => {
      store.set(ref.path, data);
    });
    mockUpdateDoc.mockImplementation(async (ref: { path: string }, patch: Record<string, unknown>) => {
      const existing = store.get(ref.path) || {};
      store.set(ref.path, { ...existing, ...patch });
    });

    const aliceKeys = await ensureUserMessagingKeys('alice_uid');
    const bobKeys = await ensureUserMessagingKeys('bob_uid');
    const adminOrEveKeys = await ensureUserMessagingKeys('eve_admin_uid');

    expect(aliceKeys.fingerprint).toHaveLength(32);
    expect(bobKeys.fingerprint).toHaveLength(32);
    expect(adminOrEveKeys.fingerprint).not.toBe(aliceKeys.fingerprint);

    // Vault stores wrapped private key, never plaintext private JWK fields
    const aliceVault = store.get('userKeyVault/alice_uid');
    expect(aliceVault).toBeDefined();
    expect(typeof aliceVault?.wrappedPrivateKey).toBe('string');
    expect(JSON.stringify(aliceVault)).not.toContain('"d":');

    const conversationId = 'alice_uid_bob_uid_profile_p1';
    const plaintext = 'Rendez-vous confirmé demain à 10h30 🚀 — code confidentiel #8841';

    const bundle = await encryptConversationPayload({
      myUid: 'alice_uid',
      peerUid: 'bob_uid',
      conversationId,
      plaintextBody: plaintext,
      conversationSenderUid: 'alice_uid',
      conversationRecipientUid: 'bob_uid',
    });

    expect(bundle.encryptionVersion).toBe(E2EE_ECDH_VERSION);
    expect(bundle.bodyCiphertext).not.toContain('confidentiel');
    expect(bundle.previewCiphertext).not.toContain('confidentiel');

    const conv: Conversation = {
      conversationId,
      senderUid: 'alice_uid',
      recipientUid: 'bob_uid',
      senderName: 'Alice',
      recipientName: 'Bob',
      subject: 'Contrat',
      inquiryType: 'mission',
      contextType: 'profile',
      lastMessagePreview: ENCRYPTED_PLACEHOLDER_PREVIEW,
      lastMessageCiphertext: bundle.previewCiphertext,
      lastMessageIv: bundle.previewIv,
      isEncrypted: true,
      encryptionVersion: bundle.encryptionVersion,
      senderPublicKeyJwk: bundle.senderPublicKeyJwk,
      recipientPublicKeyJwk: bundle.recipientPublicKeyJwk,
      lastMessageSenderUid: 'alice_uid',
      unreadBySender: 0,
      unreadByRecipient: 1,
      status: 'open',
    };

    const msg: DirectMessage = {
      messageId: 'msg_1',
      conversationId,
      authorUid: 'alice_uid',
      authorName: 'Alice',
      conversationSenderUid: 'alice_uid',
      conversationRecipientUid: 'bob_uid',
      body: ENCRYPTED_PLACEHOLDER_BODY,
      isEncrypted: true,
      encryptionVersion: bundle.encryptionVersion,
      ciphertext: bundle.bodyCiphertext,
      iv: bundle.bodyIv,
      senderPublicKeyJwk: bundle.senderPublicKeyJwk,
      recipientPublicKeyJwk: bundle.recipientPublicKeyJwk,
    };

    // Bob (recipient) decrypts exact message & preview
    expect(await decryptMessageText({ myUid: 'bob_uid', message: msg, conversation: conv })).toBe(
      plaintext,
    );
    expect(await decryptConversationPreview(conv, 'bob_uid')).toBe(plaintext);

    // Alice (sender) decrypts her own message & preview
    expect(await decryptMessageText({ myUid: 'alice_uid', message: msg, conversation: conv })).toBe(
      plaintext,
    );

    // Unauthorized 3rd party / super admin cannot decrypt ciphertext
    const eveResult = await decryptMessageText({
      myUid: 'eve_admin_uid',
      message: msg,
      conversation: conv,
    });
    expect(eveResult).not.toBe(plaintext);
    expect(eveResult).toContain('Message chiffré');

    // Symmetric safety verification code matches for both parties
    const codeAB = await computeConversationSafetyCode(
      aliceKeys.publicKeyJwk,
      bobKeys.publicKeyJwk,
    );
    const codeBA = await computeConversationSafetyCode(
      bobKeys.publicKeyJwk,
      aliceKeys.publicKeyJwk,
    );
    expect(codeAB).toBe(codeBA);
    expect(codeAB).toMatch(/^\d{4}( \d{4}){5}$/);

    // Notification sound & floating preferences persist cleanly
    await saveMessagingNotificationPrefs('bob_uid', {
      soundEnabled: false,
      floatingAlertsEnabled: true,
    });
    expect(getCachedNotificationPrefs('bob_uid')).toEqual({
      soundEnabled: false,
      floatingAlertsEnabled: true,
    });

    // Sound helper never throws even in headless Node test environment
    await expect(playMessageNotificationSound()).resolves.toBe(false);
  });
});

describe('Company Kanban ATS Grouping', () => {
  it('groups applications cleanly into pipeline columns', () => {
    const sampleApps: JobApplication[] = [
      {
        applicationId: 'app_1',
        jobId: 'job_1',
        companyId: 'comp_1',
        companyOwnerUid: 'owner_1',
        applicantUid: 'cand_1',
        profileId: 'prof_1',
        applicantName: 'Candidat A',
        jobTitle: 'Cloud Architect',
        companyName: 'Horizon',
        coverLetter: 'Motivation lettre A',
        status: 'received',
      },
      {
        applicationId: 'app_2',
        jobId: 'job_1',
        companyId: 'comp_1',
        companyOwnerUid: 'owner_1',
        applicantUid: 'cand_2',
        profileId: 'prof_2',
        applicantName: 'Candidat B',
        jobTitle: 'Cloud Architect',
        companyName: 'Horizon',
        coverLetter: 'Motivation lettre B',
        status: 'interview',
      },
    ];

    const grouped = groupApplicationsByStage(sampleApps);
    expect(grouped.received).toHaveLength(1);
    expect(grouped.interview).toHaveLength(1);
    expect(grouped.shortlisted).toHaveLength(0);
    expect(grouped.accepted).toHaveLength(0);
  });
});
