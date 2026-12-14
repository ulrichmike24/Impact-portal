import { describe, it, expect } from 'vitest';
import {
  profileSchema,
  companySchema,
  jobSchema,
  applicationSchema,
  projectSchema,
  serviceSchema,
} from '../schemas/validation';
import {
  calculateProfileCompletion,
  sanitizeExternalUrl,
  isSafeImageUrl,
  sanitizeImageUrl,
  slugify,
  getInitials,
} from '../utils/helpers';
import { getDictionary, BOOTSTRAP_ADMIN_EMAIL } from '../utils/i18n';
import { evaluateProfileVerificationEligibility } from '../utils/verification';
import {
  CATALOG_SYSTEM_UID,
  filterPersonalProfiles,
  filterPersonalCompanies,
  filterPersonalProjects,
  filterPersonalServices,
  filterPersonalJobs,
  filterPublicProfiles,
  filterPublicCompanies,
  filterPublicProjects,
  filterPublicServices,
  filterPublicJobs,
} from '../utils/starterCatalogIds';
import * as adminService from '../services/admin/adminService';
import {
  getPrimaryAccountSpace,
  getPrimaryDashboardPath,
  isPathInSpace,
} from '../utils/accountRouting';
import { hashAdminPassphrase, verifyAdminPassphrase } from '../utils/adminCrypto';
import { evaluatePasswordStrength } from '../services/auth/jwtAuthService';
import { validateStrongPassword } from '../../server/authCrypto';
import { normalizeSearchText, rankGlobalSearch } from '../services/search/globalSearchService';

describe('AlliancePro Validation & Domain Helpers', () => {
  it('validates profile schema and rejects invalid fields', () => {
    const valid = profileSchema.safeParse({
      displayName: 'Marie-Claire Kengne',
      headline: 'Architecte Cloud & Java',
      country: 'Cameroun',
      city: 'Yaoundé',
      visibility: 'public',
      contactVisibility: 'private',
      portfolioVisibility: 'public',
      availabilityVisibility: 'public',
    });
    expect(valid.success).toBe(true);

    const invalid = profileSchema.safeParse({
      displayName: 'M',
      headline: '',
      country: 'C',
      city: 'Y',
      visibility: 'public',
      contactVisibility: 'private',
      portfolioVisibility: 'public',
      availabilityVisibility: 'public',
    });
    expect(invalid.success).toBe(false);
  });

  it('rejects unsafe javascript: or data: URLs in projects and applications', () => {
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeExternalUrl('data:text/html,<script>')).toBeUndefined();
    expect(sanitizeExternalUrl('https://alliancepro.example.com')).toBe('https://alliancepro.example.com');

    const badProject = projectSchema.safeParse({
      title: 'Plateforme Test',
      description: 'Description détaillée du projet.',
      externalUrl: 'javascript:alert(1)',
      technologies: ['TypeScript'],
      skillsUsed: ['Cloud'],
    });
    expect(badProject.success).toBe(false);

    const badApp = applicationSchema.safeParse({
      coverLetter: 'Je souhaite postuler à cette offre stratégique.',
      cvUrl: 'javascript:void(0)',
    });
    expect(badApp.success).toBe(false);
  });

  it('sanitizes safe image URLs and compressed raster data URLs while rejecting XSS/oversized payloads', () => {
    expect(isSafeImageUrl('https://cdn.example.com/avatar.jpg')).toBe(true);
    expect(isSafeImageUrl('/assets/avatar-default.png')).toBe(true);
    expect(isSafeImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=')).toBe(true);
    expect(sanitizeImageUrl('  data:image/png;base64,iVBORw0KGgo=  ')).toBe('data:image/png;base64,iVBORw0KGgo=');

    expect(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBe(false);
    expect(isSafeImageUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeImageUrl('https://cdn.example.com/x.png" onclick="alert(1)')).toBe(false);
    expect(sanitizeImageUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBeUndefined();

    const oversized = `data:image/jpeg;base64,${'A'.repeat(200_005)}`;
    expect(isSafeImageUrl(oversized)).toBe(false);
  });

  it('validates company, job, and service schemas', () => {
    expect(
      companySchema.safeParse({
        name: 'HorizonTech Afrique',
        entityType: 'company',
        industry: 'Ingénierie Logicielle',
        country: 'Cameroun',
        city: 'Yaoundé',
        website: 'https://horizontech.example.com',
        visibility: 'public',
        status: 'published',
      }).success,
    ).toBe(true);

    expect(
      companySchema.safeParse({
        name: 'Fondation Espoir',
        entityType: 'organization',
        organizationType: 'Fondation',
        industry: 'Éducation & Solidarité',
        country: 'Cameroun',
        city: 'Douala',
        visibility: 'public',
        status: 'published',
      }).success,
    ).toBe(true);

    expect(
      jobSchema.safeParse({
        companyId: 'comp_horizontech',
        title: 'Ingénieur Java Senior',
        description: 'Conception et sécurisation de services distribués haute disponibilité.',
        requiredSkills: ['Java', 'Cloud'],
        country: 'Cameroun',
        city: 'Yaoundé',
        workMode: 'hybrid',
        employmentType: 'full_time',
        positionsCount: 2,
        status: 'published',
      }).success,
    ).toBe(true);

    expect(
      serviceSchema.safeParse({
        providerName: 'Nadia Lefebvre',
        title: 'Audit Financier IFRS',
        category: 'Finance',
        description: 'Accompagnement stratégique et modélisation financière pour PME.',
      }).success,
    ).toBe(true);
  });

  it('calculates profile completion score deterministically up to 100', () => {
    const emptyScore = calculateProfileCompletion({});
    expect(emptyScore).toBe(0);

    const fullScore = calculateProfileCompletion(
      {
        displayName: 'Jean-Luc Mbarga',
        headline: 'Directeur Technique',
        biography: 'Ingénieur génie civil avec 14 ans d’expérience internationale.',
        country: 'Cameroun',
        city: 'Douala',
        profession: 'Ingénieur',
        industry: 'BTP',
        availability: 'immediate',
        preferredEmploymentType: 'partnership',
        skillsList: ['BIM'],
      },
      { skills: 2, experiences: 1, educations: 1, projects: 1 },
    );
    expect(fullScore).toBe(100);
  });

  it('normalizes slugs and initials properly', () => {
    expect(slugify('Énergie & Réseau — Yaoundé!')).toBe('energie-reseau-yaounde');
    expect(getInitials('Marie-Claire Kengne')).toBe('MK');
  });

  it('loads bilingual dictionaries with French default and preserves admin email', () => {
    const fr = getDictionary('fr');
    const en = getDictionary('en');
    expect(fr.nav.professionals).toBe('Professionnels');
    expect(en.nav.professionals).toBe('Professionals');
    expect(BOOTSTRAP_ADMIN_EMAIL).toBe('ngassaulrich17@gmail.com');
  });

  it('evaluates automated profile verification eligibility accurately', () => {
    const incomplete = evaluateProfileVerificationEligibility({
      profile: {
        displayName: 'Test User',
        headline: 'Dev',
        country: 'Cameroun',
        city: 'Yaoundé',
        visibility: 'private',
        status: 'draft',
        skillsList: ['TypeScript'],
      },
      isEmailVerified: true,
      skillsCount: 1,
      experiencesCount: 0,
      educationsCount: 0,
      projectsCount: 0,
    });
    expect(incomplete.eligible).toBe(false);
    expect(incomplete.passedCount).toBeLessThan(incomplete.totalCount);

    const complete = evaluateProfileVerificationEligibility({
      profile: {
        displayName: 'Marie-Claire Kengne',
        headline: 'Architecte Logiciel Senior & Cloud',
        biography:
          'Architecte systèmes distribués avec plus de 8 ans d’expérience dans les plateformes cloud et financières.',
        profession: 'Architecte Logiciel',
        industry: 'Ingénierie Logicielle & Cloud',
        country: 'Cameroun',
        city: 'Yaoundé',
        availability: 'immediate',
        preferredEmploymentType: 'full_time',
        visibility: 'public',
        status: 'published',
        skillsList: ['Java', 'TypeScript', 'Cloud Architecture'],
      },
      isEmailVerified: true,
      skillsCount: 3,
      experiencesCount: 1,
      educationsCount: 1,
      projectsCount: 0,
    });
    expect(complete.eligible).toBe(true);
    expect(complete.computedScore).toBeGreaterThanOrEqual(70);
    expect(complete.passedCount).toBe(complete.totalCount);
  });

  it('isolates personal dashboard entities from seeded starter catalog and other users', () => {
    const myUid = 'user_ulrich_123';
    const otherUid = 'user_other_456';

    const personalProfiles = filterPersonalProfiles(
      [
        {
          profileId: 'prof_marie_kengne',
          ownerUid: myUid,
          slug: 'marie-kengne',
          displayName: 'Marie-Claire Kengne',
          headline: 'Architecte',
          profileTypes: ['professional'],
          country: 'Cameroun',
          city: 'Yaoundé',
          visibility: 'public',
          contactVisibility: 'private',
          portfolioVisibility: 'public',
          availabilityVisibility: 'public',
          status: 'published',
          verified: true,
          completionScore: 96,
          viewsCount: 10,
        },
        {
          profileId: 'prof_other_user',
          ownerUid: otherUid,
          slug: 'other-user',
          displayName: 'Other User',
          headline: 'Designer',
          profileTypes: ['professional'],
          country: 'France',
          city: 'Paris',
          visibility: 'public',
          contactVisibility: 'private',
          portfolioVisibility: 'public',
          availabilityVisibility: 'public',
          status: 'published',
          verified: false,
          completionScore: 50,
          viewsCount: 0,
        },
        {
          profileId: 'prof_my_real_profile',
          ownerUid: myUid,
          slug: 'ulrich-ngassa',
          displayName: 'Ulrich Ngassa',
          headline: 'Ingénieur Full-Stack',
          profileTypes: ['professional'],
          country: 'Cameroun',
          city: 'Yaoundé',
          visibility: 'public',
          contactVisibility: 'private',
          portfolioVisibility: 'public',
          availabilityVisibility: 'public',
          status: 'published',
          verified: false,
          completionScore: 80,
          viewsCount: 2,
        },
      ],
      myUid,
    );
    expect(personalProfiles.map((p) => p.profileId)).toEqual(['prof_my_real_profile']);

    const personalCompanies = filterPersonalCompanies(
      [
        {
          companyId: 'comp_horizontech',
          ownerUid: myUid,
          name: 'HorizonTech Afrique',
          slug: 'horizontech',
          industry: 'Tech',
          country: 'Cameroun',
          city: 'Yaoundé',
          visibility: 'public',
          status: 'published',
          verified: true,
          viewsCount: 100,
        },
        {
          companyId: 'comp_my_startup',
          ownerUid: myUid,
          name: 'My Real Startup',
          slug: 'my-real-startup',
          industry: 'Tech',
          country: 'Cameroun',
          city: 'Douala',
          visibility: 'public',
          status: 'published',
          verified: false,
          viewsCount: 0,
        },
      ],
      myUid,
    );
    expect(personalCompanies.map((c) => c.companyId)).toEqual(['comp_my_startup']);

    const personalProjects = filterPersonalProjects(
      [
        {
          projectId: 'proj_corebank_analytics',
          ownerUid: myUid,
          title: 'Seed Project',
          description: 'Seeded project description',
          technologies: ['Java'],
          skillsUsed: ['Java'],
          visibility: 'public',
          status: 'published',
          viewsCount: 10,
        },
        {
          projectId: 'proj_mine',
          ownerUid: myUid,
          title: 'Personal Project',
          description: 'My own project description',
          technologies: ['React'],
          skillsUsed: ['TypeScript'],
          visibility: 'public',
          status: 'published',
          viewsCount: 0,
        },
      ],
      myUid,
    );
    expect(personalProjects.map((p) => p.projectId)).toEqual(['proj_mine']);

    const personalServices = filterPersonalServices(
      [
        {
          serviceId: 'srv_cloud_audit',
          ownerUid: myUid,
          providerName: 'Marie',
          title: 'Seed Service',
          category: 'Tech',
          description: 'Seeded service description',
          visibility: 'public',
          status: 'published',
        },
        {
          serviceId: 'srv_mine',
          ownerUid: myUid,
          providerName: 'Ulrich',
          title: 'My Service',
          category: 'Tech',
          description: 'Personal service description',
          visibility: 'public',
          status: 'published',
        },
      ],
      myUid,
    );
    expect(personalServices.map((s) => s.serviceId)).toEqual(['srv_mine']);

    const personalJobs = filterPersonalJobs(
      [
        {
          jobId: 'job_java_yaounde',
          companyId: 'comp_horizontech',
          ownerUid: myUid,
          companyName: 'HorizonTech Afrique',
          title: 'Seed Job',
          description: 'Seeded job listing description for testing.',
          requiredSkills: ['Java'],
          country: 'Cameroun',
          city: 'Yaoundé',
          workMode: 'hybrid',
          employmentType: 'full_time',
          positionsCount: 1,
          status: 'published',
          viewsCount: 0,
          applicationsCount: 0,
        },
        {
          jobId: 'job_mine',
          companyId: 'comp_my_startup',
          ownerUid: myUid,
          companyName: 'My Real Startup',
          title: 'My Real Job',
          description: 'Personal job listing description for testing.',
          requiredSkills: ['React'],
          country: 'Cameroun',
          city: 'Douala',
          workMode: 'remote',
          employmentType: 'full_time',
          positionsCount: 1,
          status: 'published',
          viewsCount: 0,
          applicationsCount: 0,
        },
      ],
      myUid,
    );
    expect(personalJobs.map((j) => j.jobId)).toEqual(['job_mine']);
  });

  it('maps each user account strictly to its isolated primary dashboard space', () => {
    expect(getPrimaryAccountSpace(undefined)).toBe('professional');
    expect(getPrimaryAccountSpace(['professional', 'church_member'])).toBe('professional');
    expect(getPrimaryAccountSpace(['entrepreneur'])).toBe('entrepreneur');
    expect(getPrimaryAccountSpace(['company'])).toBe('company');
    expect(getPrimaryAccountSpace(['organization'])).toBe('company');
    expect(getPrimaryAccountSpace(['organization', 'church_member'])).toBe('company');

    expect(getPrimaryDashboardPath(['professional'])).toBe('/dashboard');
    expect(getPrimaryDashboardPath(['entrepreneur', 'church_member'])).toBe('/dashboard/entrepreneur');
    expect(getPrimaryDashboardPath(['company'])).toBe('/dashboard/company');
    expect(getPrimaryDashboardPath(['organization'])).toBe('/dashboard/company');

    expect(isPathInSpace('/dashboard/profile', 'professional')).toBe(true);
    expect(isPathInSpace('/dashboard/company', 'professional')).toBe(false);
    expect(isPathInSpace('/dashboard/entrepreneur/services', 'entrepreneur')).toBe(true);
    expect(isPathInSpace('/dashboard/services', 'entrepreneur')).toBe(false);
    expect(isPathInSpace('/dashboard/company/jobs', 'company')).toBe(true);
  });

  it('encrypts, verifies, and rotates Super Admin credentials via PBKDF2-SHA256 with unique salts', async () => {
    const sealedA = await hashAdminPassphrase('SuperSecret#2026!');
    const sealedB = await hashAdminPassphrase('SuperSecret#2026!');
    const rotated = await hashAdminPassphrase('RotatedAdmin#2027!');

    expect(sealedA.accessAlgorithm).toBe('PBKDF2-SHA256');
    expect(sealedA.accessIterations).toBeGreaterThanOrEqual(100_000);
    expect(sealedA.accessSalt).not.toBe(sealedB.accessSalt);
    expect(sealedA.accessHash).not.toBe(sealedB.accessHash);
    expect(rotated.accessHash).not.toBe(sealedA.accessHash);

    await expect(
      verifyAdminPassphrase(
        'SuperSecret#2026!',
        sealedA.accessSalt,
        sealedA.accessHash,
        sealedA.accessIterations,
      ),
    ).resolves.toBe(true);

    await expect(
      verifyAdminPassphrase(
        'SuperSecret#2026!',
        rotated.accessSalt,
        rotated.accessHash,
        rotated.accessIterations,
      ),
    ).resolves.toBe(false);

    await expect(
      verifyAdminPassphrase(
        'RotatedAdmin#2027!',
        rotated.accessSalt,
        rotated.accessHash,
        rotated.accessIterations,
      ),
    ).resolves.toBe(true);

    await expect(
      verifyAdminPassphrase(
        'WrongPassword123',
        sealedA.accessSalt,
        sealedA.accessHash,
        sealedA.accessIterations,
      ),
    ).resolves.toBe(false);
  });

  it('enforces consistent strong password rules between frontend and backend', () => {
    expect(validateStrongPassword('weak').valid).toBe(false);
    expect(validateStrongPassword('OnlyLettersHere').valid).toBe(false);
    expect(validateStrongPassword('NoSpecialChar123').valid).toBe(false);
    expect(validateStrongPassword('StrongPass#2026').valid).toBe(true);
    expect(evaluatePasswordStrength('StrongPass#2026').valid).toBe(true);
    expect(evaluatePasswordStrength('Short#1').valid).toBe(false);
  });

  it('normalizes diacritics and ranks global search matches across professionals, companies, and jobs', () => {
    expect(normalizeSearchText('  Énergie & Réseau — Yaoundé  ')).toBe('energie & reseau — yaounde');

    const dataset = {
      profiles: [
        {
          profileId: 'prof_1',
          ownerUid: 'u1',
          slug: 'marie-claire-kengne',
          displayName: 'Marie-Claire Kengne',
          headline: 'Architecte Cloud & Java',
          profileTypes: ['professional' as const],
          country: 'Cameroun',
          city: 'Yaoundé',
          profession: 'Architecte Logiciel',
          industry: 'Cloud',
          skillsList: ['Java', 'Kubernetes'],
          visibility: 'public' as const,
          contactVisibility: 'private' as const,
          portfolioVisibility: 'public' as const,
          availabilityVisibility: 'public' as const,
          status: 'published' as const,
          verified: true,
          completionScore: 95,
          viewsCount: 120,
        },
        {
          profileId: 'prof_2',
          ownerUid: 'u2',
          slug: 'paul-biya-dev',
          displayName: 'Paul Mbarga',
          headline: 'Designer UI/UX',
          profileTypes: ['entrepreneur' as const],
          country: 'France',
          city: 'Lyon',
          skillsList: ['Figma'],
          visibility: 'public' as const,
          contactVisibility: 'private' as const,
          portfolioVisibility: 'public' as const,
          availabilityVisibility: 'public' as const,
          status: 'published' as const,
          verified: false,
          completionScore: 80,
          viewsCount: 20,
        },
      ],
      companies: [
        {
          companyId: 'comp_1',
          ownerUid: 'u1',
          name: 'HorizonTech Yaoundé',
          slug: 'horizontech-yaounde',
          industry: 'Ingénierie Java & Cloud',
          country: 'Cameroun',
          city: 'Yaoundé',
          description: 'Cabinet de développement Java.',
          visibility: 'public' as const,
          status: 'published' as const,
          verified: true,
          viewsCount: 80,
        },
      ],
      jobs: [
        {
          jobId: 'job_1',
          companyId: 'comp_1',
          ownerUid: 'u1',
          companyName: 'HorizonTech Yaoundé',
          title: 'Ingénieur Java Senior',
          description: 'Poste basé à Yaoundé pour architecture microservices.',
          requiredSkills: ['Java', 'Spring Boot'],
          country: 'Cameroun',
          city: 'Yaoundé',
          workMode: 'hybrid' as const,
          employmentType: 'full_time' as const,
          positionsCount: 2,
          status: 'published' as const,
          viewsCount: 40,
          applicationsCount: 3,
        },
      ],
    };

    // Short queries return empty results
    expect(rankGlobalSearch(dataset, 'J').totals).toEqual({
      professionals: 0,
      companies: 0,
      jobs: 0,
    });

    // Diacritic-free multi-token query matches across all 3 entity types
    const multi = rankGlobalSearch(dataset, 'Java Yaounde');
    expect(multi.professionals.map((p) => p.profileId)).toEqual(['prof_1']);
    expect(multi.companies.map((c) => c.companyId)).toEqual(['comp_1']);
    expect(multi.jobs.map((j) => j.jobId)).toEqual(['job_1']);
    expect(multi.totals).toEqual({ professionals: 1, companies: 1, jobs: 1 });

    // Single group match
    const figma = rankGlobalSearch(dataset, 'figma');
    expect(figma.professionals.map((p) => p.profileId)).toEqual(['prof_2']);
    expect(figma.companies).toHaveLength(0);
    expect(figma.jobs).toHaveLength(0);
  });

  it('strictly excludes all fictitious starter catalog items from public directories, search, and admin generation', () => {
    expect('adminSeedStarterCatalog' in adminService).toBe(false);
    expect(typeof adminService.adminPurgeFictionalCatalogData).toBe('function');

    const publicProfiles = filterPublicProfiles([
      {
        profileId: 'prof_marie_kengne',
        ownerUid: CATALOG_SYSTEM_UID,
        slug: 'marie-kengne',
        displayName: 'Marie-Claire Kengne',
        headline: 'Architecte',
        profileTypes: ['professional'],
        country: 'Cameroun',
        city: 'Yaoundé',
        visibility: 'public',
        contactVisibility: 'private',
        portfolioVisibility: 'public',
        availabilityVisibility: 'public',
        status: 'published',
        verified: true,
        completionScore: 95,
        viewsCount: 100,
      },
      {
        profileId: 'prof_custom_seeded',
        ownerUid: CATALOG_SYSTEM_UID,
        slug: 'custom-seeded',
        displayName: 'Fake User',
        headline: 'Demo',
        profileTypes: ['professional'],
        country: 'Cameroun',
        city: 'Douala',
        visibility: 'public',
        contactVisibility: 'private',
        portfolioVisibility: 'public',
        availabilityVisibility: 'public',
        status: 'published',
        verified: true,
        completionScore: 90,
        viewsCount: 50,
      },
      {
        profileId: 'prof_real_member',
        ownerUid: 'uid_real_1',
        slug: 'real-member',
        displayName: 'Real Member',
        headline: 'Ingénieur',
        profileTypes: ['professional'],
        country: 'Cameroun',
        city: 'Yaoundé',
        visibility: 'public',
        contactVisibility: 'private',
        portfolioVisibility: 'public',
        availabilityVisibility: 'public',
        status: 'published',
        verified: false,
        completionScore: 80,
        viewsCount: 1,
      },
    ]);
    expect(publicProfiles.map((p) => p.profileId)).toEqual(['prof_real_member']);

    const publicProjects = filterPublicProjects([
      {
        projectId: 'proj_corebank_analytics',
        ownerUid: CATALOG_SYSTEM_UID,
        title: 'Fake Portfolio',
        description: 'Fictional project description.',
        technologies: ['Java'],
        skillsUsed: ['Java'],
        visibility: 'public',
        status: 'published',
        viewsCount: 10,
      },
      {
        projectId: 'proj_real_1',
        ownerUid: 'uid_real_1',
        title: 'Real Portfolio',
        description: 'User saved real project description.',
        technologies: ['React'],
        skillsUsed: ['TypeScript'],
        visibility: 'public',
        status: 'published',
        viewsCount: 0,
      },
    ]);
    expect(publicProjects.map((p) => p.projectId)).toEqual(['proj_real_1']);

    const publicCompanies = filterPublicCompanies([
      {
        companyId: 'comp_horizontech',
        ownerUid: CATALOG_SYSTEM_UID,
        name: 'HorizonTech Afrique',
        slug: 'horizontech',
        industry: 'Tech',
        country: 'Cameroun',
        city: 'Yaoundé',
        visibility: 'public',
        status: 'published',
        verified: true,
        viewsCount: 50,
      },
      {
        companyId: 'comp_real_1',
        ownerUid: 'uid_real_1',
        name: 'Real Company',
        slug: 'real-company',
        industry: 'Tech',
        country: 'Cameroun',
        city: 'Douala',
        visibility: 'public',
        status: 'published',
        verified: false,
        viewsCount: 0,
      },
    ]);
    expect(publicCompanies.map((c) => c.companyId)).toEqual(['comp_real_1']);

    const publicServices = filterPublicServices([
      {
        serviceId: 'srv_cloud_audit',
        ownerUid: CATALOG_SYSTEM_UID,
        providerName: 'Fake',
        title: 'Fake Service',
        category: 'Tech',
        description: 'Fake description here.',
        visibility: 'public',
        status: 'published',
      },
      {
        serviceId: 'srv_real_1',
        ownerUid: 'uid_real_1',
        providerName: 'Real Provider',
        title: 'Real Service',
        category: 'Tech',
        description: 'Real description here.',
        visibility: 'public',
        status: 'published',
      },
    ]);
    expect(publicServices.map((s) => s.serviceId)).toEqual(['srv_real_1']);

    const publicJobs = filterPublicJobs([
      {
        jobId: 'job_java_yaounde',
        companyId: 'comp_horizontech',
        ownerUid: CATALOG_SYSTEM_UID,
        companyName: 'HorizonTech Afrique',
        title: 'Fake Job',
        description: 'Fake job listing description here.',
        requiredSkills: ['Java'],
        country: 'Cameroun',
        city: 'Yaoundé',
        workMode: 'hybrid',
        employmentType: 'full_time',
        positionsCount: 1,
        status: 'published',
        viewsCount: 0,
        applicationsCount: 0,
      },
      {
        jobId: 'job_real_1',
        companyId: 'comp_real_1',
        ownerUid: 'uid_real_1',
        companyName: 'Real Company',
        title: 'Real Job',
        description: 'Real job listing description here.',
        requiredSkills: ['React'],
        country: 'Cameroun',
        city: 'Douala',
        workMode: 'remote',
        employmentType: 'full_time',
        positionsCount: 1,
        status: 'published',
        viewsCount: 0,
        applicationsCount: 0,
      },
    ]);
    expect(publicJobs.map((j) => j.jobId)).toEqual(['job_real_1']);

    const searchRes = rankGlobalSearch(
      {
        profiles: [
          {
            profileId: 'prof_marie_kengne',
            ownerUid: CATALOG_SYSTEM_UID,
            slug: 'marie-kengne',
            displayName: 'Marie-Claire Kengne',
            headline: 'Java Architect',
            profileTypes: ['professional'],
            country: 'Cameroun',
            city: 'Yaoundé',
            visibility: 'public',
            contactVisibility: 'private',
            portfolioVisibility: 'public',
            availabilityVisibility: 'public',
            status: 'published',
            verified: true,
            completionScore: 95,
            viewsCount: 100,
          },
        ],
        companies: [
          {
            companyId: 'comp_horizontech',
            ownerUid: CATALOG_SYSTEM_UID,
            name: 'HorizonTech Afrique',
            slug: 'horizontech',
            industry: 'Java Tech',
            country: 'Cameroun',
            city: 'Yaoundé',
            visibility: 'public',
            status: 'published',
            verified: true,
            viewsCount: 100,
          },
        ],
        jobs: [
          {
            jobId: 'job_java_yaounde',
            companyId: 'comp_horizontech',
            ownerUid: CATALOG_SYSTEM_UID,
            companyName: 'HorizonTech Afrique',
            title: 'Java Developer',
            description: 'Fake job description for search test.',
            requiredSkills: ['Java'],
            country: 'Cameroun',
            city: 'Yaoundé',
            workMode: 'hybrid',
            employmentType: 'full_time',
            positionsCount: 1,
            status: 'published',
            viewsCount: 0,
            applicationsCount: 0,
          },
        ],
      },
      'Java',
    );
    expect(searchRes.totals).toEqual({ professionals: 0, companies: 0, jobs: 0 });
  });
});
