import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockGetDoc,
  mockBatchSet,
  mockBatchUpdate,
  mockBatchCommit,
  mockCreateNotification,
  mockAuthState,
} = vi.hoisted(() => ({
  mockGetDoc: vi.fn(),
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
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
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
import { groupApplicationsByStage } from '../components/company/CompanyApplicationsAts';
import {
  inquirySchema,
  directMessageSchema,
  recruiterNotesSchema,
} from '../schemas/validation';
import { ConflictException, PermissionDeniedException, ValidationException } from '../utils/exceptions';
import type { Conversation, JobApplication } from '../types/domain';

describe('Messaging Service Helpers, Validation & Atomic Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBatchCommit.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue(undefined);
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

  it('creates a new conversation + message atomically even if notification fails', async () => {
    mockGetDoc.mockResolvedValue({ exists: () => false });
    mockCreateNotification.mockRejectedValue(new Error('notification failed'));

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
      message: 'Bonjour Claire, nous aimerions collaborer sur un projet.',
    });

    expect(cid).toBe('user_recipient_user_sender_profile_prof_recipient');
    expect(mockBatchSet).toHaveBeenCalledTimes(2);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
  });

  it('sends a reply atomically and updates unread count without failing on notification error', async () => {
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
      lastMessagePreview: 'Bonjour',
      lastMessageSenderUid: 'user_sender',
      unreadBySender: 0,
      unreadByRecipient: 1,
      status: 'open',
    };

    const reply = await sendMessageReply({
      conversation: conv,
      authorUid: 'user_recipient',
      authorName: 'Claire Owona',
      body: 'Bonjour Jean, je suis disponible cette semaine.',
    });

    expect(reply.authorUid).toBe('user_recipient');
    expect(reply.conversationSenderUid).toBe('user_sender');
    expect(reply.conversationRecipientUid).toBe('user_recipient');
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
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
