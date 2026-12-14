import { describe, it, expect } from 'vitest';
import {
  buildConversationId,
  getUnreadCountForUser,
  getCounterpartyName,
} from '../services/messaging/messagingService';
import { groupApplicationsByStage } from '../components/company/CompanyApplicationsAts';
import {
  inquirySchema,
  directMessageSchema,
  recruiterNotesSchema,
} from '../schemas/validation';
import type { Conversation, JobApplication } from '../types/domain';

describe('Messaging Service Helpers & Validation', () => {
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
