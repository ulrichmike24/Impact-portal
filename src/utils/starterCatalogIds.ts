import type {
  Company,
  JobApplication,
  JobListing,
  NotificationItem,
  PortfolioProject,
  PublicProfile,
  ServiceOffering,
  VerificationRequest,
} from '../types/domain';

export const CATALOG_SYSTEM_UID = 'alliancepro_catalog_seed';

export const STARTER_PROFILE_IDS = new Set([
  'prof_marie_kengne',
  'prof_jean_mbarga',
  'prof_nadia_lefebvre',
]);

export const STARTER_COMPANY_IDS = new Set([
  'comp_horizontech',
  'comp_veritas_btp',
]);

export const STARTER_PROJECT_IDS = new Set([
  'proj_corebank_analytics',
  'proj_campus_solaire',
]);

export const STARTER_SERVICE_IDS = new Set([
  'srv_cloud_audit',
  'srv_ifrs_advisory',
]);

export const STARTER_JOB_IDS = new Set([
  'job_java_yaounde',
  'job_ingenieur_bim_douala',
]);

export function isFictionalProfile(profile: Pick<PublicProfile, 'profileId' | 'ownerUid'>): boolean {
  return profile.ownerUid === CATALOG_SYSTEM_UID || STARTER_PROFILE_IDS.has(profile.profileId);
}

export function isFictionalCompany(company: Pick<Company, 'companyId' | 'ownerUid'>): boolean {
  return company.ownerUid === CATALOG_SYSTEM_UID || STARTER_COMPANY_IDS.has(company.companyId);
}

export function isFictionalProject(project: Pick<PortfolioProject, 'projectId' | 'ownerUid'>): boolean {
  return project.ownerUid === CATALOG_SYSTEM_UID || STARTER_PROJECT_IDS.has(project.projectId);
}

export function isFictionalService(service: Pick<ServiceOffering, 'serviceId' | 'ownerUid'>): boolean {
  return service.ownerUid === CATALOG_SYSTEM_UID || STARTER_SERVICE_IDS.has(service.serviceId);
}

export function isFictionalJob(job: Pick<JobListing, 'jobId' | 'ownerUid' | 'companyId'>): boolean {
  return (
    job.ownerUid === CATALOG_SYSTEM_UID ||
    STARTER_JOB_IDS.has(job.jobId) ||
    STARTER_COMPANY_IDS.has(job.companyId)
  );
}

export function filterPublicProfiles(profiles: PublicProfile[]): PublicProfile[] {
  return profiles.filter((p) => !isFictionalProfile(p));
}

export function filterPublicCompanies(companies: Company[]): Company[] {
  return companies.filter((c) => !isFictionalCompany(c));
}

export function filterPublicProjects(projects: PortfolioProject[]): PortfolioProject[] {
  return projects.filter((p) => !isFictionalProject(p));
}

export function filterPublicServices(services: ServiceOffering[]): ServiceOffering[] {
  return services.filter((s) => !isFictionalService(s));
}

export function filterPublicJobs(jobs: JobListing[]): JobListing[] {
  return jobs.filter((j) => !isFictionalJob(j));
}

function toTimestampMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'object' && value !== null && 'toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (value instanceof Date) return value.getTime();
  return 0;
}

export function filterPersonalProfiles(profiles: PublicProfile[], uid: string): PublicProfile[] {
  return profiles
    .filter((p) => p.ownerUid === uid && !isFictionalProfile(p))
    .sort((a, b) => toTimestampMillis(b.updatedAt || b.createdAt) - toTimestampMillis(a.updatedAt || a.createdAt));
}

export function filterPersonalCompanies(companies: Company[], uid: string): Company[] {
  return companies
    .filter((c) => c.ownerUid === uid && !isFictionalCompany(c))
    .sort((a, b) => toTimestampMillis(b.updatedAt || b.createdAt) - toTimestampMillis(a.updatedAt || a.createdAt));
}

export function filterPersonalProjects(projects: PortfolioProject[], uid: string): PortfolioProject[] {
  return projects.filter((p) => p.ownerUid === uid && !isFictionalProject(p));
}

export function filterPersonalServices(services: ServiceOffering[], uid: string): ServiceOffering[] {
  return services.filter((s) => s.ownerUid === uid && !isFictionalService(s));
}

export function filterPersonalJobs(jobs: JobListing[], uid: string): JobListing[] {
  return jobs.filter((j) => j.ownerUid === uid && !isFictionalJob(j));
}

export function filterPersonalVerificationRequests(
  requests: VerificationRequest[],
  uid: string,
): VerificationRequest[] {
  return requests.filter(
    (req) =>
      req.ownerUid === uid &&
      !STARTER_PROFILE_IDS.has(req.targetId) &&
      !STARTER_COMPANY_IDS.has(req.targetId),
  );
}

export function filterCompanyApplicationsForOwner(
  applications: JobApplication[],
  ownerUid: string,
): JobApplication[] {
  return applications.filter(
    (app) =>
      app.companyOwnerUid === ownerUid &&
      !STARTER_JOB_IDS.has(app.jobId) &&
      !STARTER_COMPANY_IDS.has(app.companyId),
  );
}

export function filterOwnerNotifications(notifications: NotificationItem[], uid: string): NotificationItem[] {
  return notifications.filter((n) => n.recipientUid === uid);
}
