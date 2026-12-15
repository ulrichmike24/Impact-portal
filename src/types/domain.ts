export type LanguageCode = 'fr' | 'en';

export type ProfileType = 'professional' | 'entrepreneur' | 'company' | 'organization' | 'church_member';

export type AccountStatus = 'active' | 'suspended' | 'deletion_requested';

export type VisibilityLevel = 'public' | 'private';

export type PublishStatus = 'draft' | 'published' | 'flagged' | 'suspended';

export type AvailabilityType =
  | 'immediate'
  | 'within_1_month'
  | 'within_3_months'
  | 'open_to_offers'
  | 'not_available';

export type EmploymentType =
  | 'full_time'
  | 'part_time'
  | 'freelance'
  | 'contract'
  | 'internship'
  | 'partnership';

export type WorkMode = 'remote' | 'hybrid' | 'onsite';

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

export type CompanyRole = 'OWNER' | 'ADMIN' | 'RECRUITER' | 'MEMBER';

export type ApplicationStatus =
  | 'received'
  | 'under_review'
  | 'shortlisted'
  | 'interview'
  | 'accepted'
  | 'rejected'
  | 'withdrawn';

export type SystemRole = 'APPLICANT' | 'ENTREPRENEUR' | 'COMPANY' | 'ADMIN' | 'SUPER_ADMIN';

export interface UserAccount {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  preferredLanguage: LanguageCode;
  accountStatus: AccountStatus;
  profileTypes: ProfileType[];
  onboardingStep: number;
  onboardingCompleted: boolean;
  termsAccepted: boolean;
  adminVerified?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProfileLinks {
  website?: string;
  linkedin?: string;
  github?: string;
  facebook?: string;
  instagram?: string;
  other?: string;
}

export interface PublicProfile {
  profileId: string;
  ownerUid: string;
  slug: string;
  displayName: string;
  photoUrl?: string;
  headline: string;
  biography?: string;
  profileTypes: ProfileType[];
  country: string;
  city: string;
  profession?: string;
  industry?: string;
  categoryId?: string;
  specialization?: string;
  experienceYears?: number;
  educationLevel?: string;
  employmentStatus?: string;
  availability?: AvailabilityType;
  preferredEmploymentType?: EmploymentType;
  languages?: string[];
  skillsList?: string[];
  servicesTags?: string[];
  isChurchMember?: boolean;
  churchCommunity?: string;
  links?: ProfileLinks;
  visibility: VisibilityLevel;
  contactVisibility: VisibilityLevel;
  portfolioVisibility: VisibilityLevel;
  availabilityVisibility: VisibilityLevel;
  publicEmail?: string;
  publicPhone?: string;
  status: PublishStatus;
  verified: boolean;
  completionScore: number;
  viewsCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Company {
  companyId: string;
  ownerUid: string;
  name: string;
  slug: string;
  entityType?: 'company' | 'organization';
  organizationType?: string;
  logoUrl?: string;
  industry: string;
  size?: string;
  country: string;
  city: string;
  description?: string;
  website?: string;
  publicEmail?: string;
  visibility: VisibilityLevel;
  status: PublishStatus;
  verified: boolean;
  viewsCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CompanyMember {
  membershipId: string;
  companyId: string;
  companyOwnerUid: string;
  uid: string;
  role: CompanyRole;
  status: 'active' | 'invited' | 'revoked';
  displayName?: string;
  email?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CategoryItem {
  categoryId: string;
  nameFr: string;
  nameEn: string;
  slug: string;
  active: boolean;
  createdAt?: unknown;
}

export interface SkillTaxonomyItem {
  skillId: string;
  name: string;
  category: string;
  active: boolean;
  createdAt?: unknown;
}

export interface ProfileSkill {
  recordId: string;
  profileId: string;
  ownerUid: string;
  name: string;
  category: string;
  level: SkillLevel;
  years: number;
  visibility: VisibilityLevel;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExperienceItem {
  experienceId: string;
  profileId: string;
  ownerUid: string;
  companyName: string;
  jobTitle: string;
  employmentType: string;
  startDate: string;
  endDate?: string;
  currentPosition: boolean;
  responsibilities?: string;
  achievements?: string;
  visibility: VisibilityLevel;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EducationItem {
  educationId: string;
  profileId: string;
  ownerUid: string;
  institution: string;
  degree: string;
  fieldOfStudy?: string;
  startDate: string;
  endDate?: string;
  visibility: VisibilityLevel;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CertificationItem {
  certificationId: string;
  profileId: string;
  ownerUid: string;
  name: string;
  issuer: string;
  issueDate?: string;
  credentialUrl?: string;
  visibility: VisibilityLevel;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PortfolioProject {
  projectId: string;
  ownerUid: string;
  profileId?: string;
  companyId?: string;
  title: string;
  description: string;
  imageUrls?: string[];
  externalUrl?: string;
  technologies: string[];
  skillsUsed: string[];
  clientName?: string;
  contribution?: string;
  startDate?: string;
  endDate?: string;
  visibility: VisibilityLevel;
  status: 'draft' | 'published' | 'flagged';
  viewsCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServiceOffering {
  serviceId: string;
  ownerUid: string;
  profileId?: string;
  companyId?: string;
  providerName: string;
  title: string;
  category: string;
  description: string;
  pricingModel?: string;
  country?: string;
  city?: string;
  visibility: VisibilityLevel;
  status: 'draft' | 'published' | 'flagged';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobListing {
  jobId: string;
  companyId: string;
  ownerUid: string;
  companyName: string;
  title: string;
  description: string;
  responsibilities?: string;
  requirements?: string;
  requiredSkills: string[];
  country: string;
  city: string;
  workMode: WorkMode;
  employmentType: 'full_time' | 'part_time' | 'freelance' | 'contract' | 'internship';
  salaryRange?: string;
  deadline?: string;
  positionsCount: number;
  status: 'draft' | 'published' | 'closed' | 'flagged';
  viewsCount: number;
  applicationsCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobApplication {
  applicationId: string;
  jobId: string;
  companyId: string;
  companyOwnerUid: string;
  applicantUid: string;
  profileId: string;
  applicantName: string;
  jobTitle: string;
  companyName: string;
  coverLetter: string;
  cvUrl?: string;
  status: ApplicationStatus;
  recruiterNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationType =
  | 'application_received'
  | 'application_status'
  | 'verification_approved'
  | 'verification_rejected'
  | 'company_invitation'
  | 'collaboration'
  | 'announcement'
  | 'direct_message';

export interface NotificationItem {
  notificationId: string;
  recipientUid: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  link?: string;
  createdAt?: unknown;
}

export type InquiryType = 'recruitment' | 'mission' | 'advisory' | 'partnership' | 'general';

export type ConversationContextType = 'profile' | 'service' | 'company' | 'application';

export interface PublicKeyJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}

export interface MessagingPublicKey {
  uid: string;
  publicKeyJwk: PublicKeyJwk;
  fingerprint: string;
  keyVersion: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserKeyVault {
  uid: string;
  wrappedPrivateKey: string;
  wrapIv: string;
  wrapSalt: string;
  publicKeyJwk: PublicKeyJwk;
  fingerprint: string;
  keyVersion: number;
  soundEnabled?: boolean;
  floatingAlertsEnabled?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Conversation {
  conversationId: string;
  senderUid: string;
  recipientUid: string;
  senderName: string;
  recipientName: string;
  subject: string;
  inquiryType: InquiryType;
  contextType: ConversationContextType;
  contextId?: string;
  contextTitle?: string;
  lastMessagePreview: string;
  lastMessageCiphertext?: string;
  lastMessageIv?: string;
  isEncrypted?: boolean;
  encryptionVersion?: string;
  senderPublicKeyFingerprint?: string;
  recipientPublicKeyFingerprint?: string;
  senderPublicKeyJwk?: PublicKeyJwk;
  recipientPublicKeyJwk?: PublicKeyJwk;
  decryptedPreview?: string;
  lastMessageSenderUid: string;
  unreadBySender: number;
  unreadByRecipient: number;
  status: 'open' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DirectMessage {
  messageId: string;
  conversationId: string;
  authorUid: string;
  authorName: string;
  conversationSenderUid: string;
  conversationRecipientUid: string;
  body: string;
  isEncrypted?: boolean;
  encryptionVersion?: string;
  ciphertext?: string;
  iv?: string;
  senderPublicKeyJwk?: PublicKeyJwk;
  recipientPublicKeyJwk?: PublicKeyJwk;
  decryptedBody?: string;
  createdAt?: unknown;
}

export interface ModerationReport {
  reportId: string;
  reporterUid: string;
  targetType: 'profile' | 'company' | 'project' | 'job' | 'service';
  targetId: string;
  reason: string;
  details?: string;
  status: 'pending' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VerificationRequest {
  requestId: string;
  ownerUid: string;
  targetType: 'profile' | 'company';
  targetId: string;
  targetName: string;
  notes?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  logId: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}
