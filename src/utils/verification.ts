import type { PublicProfile } from '../types/domain';
import { calculateProfileCompletion } from './helpers';

export interface VerificationCriterion {
  id: 'email' | 'visibility' | 'identity' | 'skills' | 'proof' | 'score';
  passed: boolean;
  labelFr: string;
  labelEn: string;
  actionPath?: string;
}

export interface VerificationEvaluation {
  eligible: boolean;
  computedScore: number;
  passedCount: number;
  totalCount: number;
  criteria: VerificationCriterion[];
}

export function evaluateProfileVerificationEligibility(params: {
  profile: Partial<PublicProfile>;
  isEmailVerified: boolean;
  skillsCount?: number;
  experiencesCount?: number;
  educationsCount?: number;
  projectsCount?: number;
}): VerificationEvaluation {
  const {
    profile,
    isEmailVerified,
    skillsCount = profile.skillsList?.length ?? 0,
    experiencesCount = 0,
    educationsCount = 0,
    projectsCount = 0,
  } = params;

  const effectiveSkillsCount = Math.max(skillsCount, profile.skillsList?.length ?? 0);
  const computedScore = calculateProfileCompletion(profile, {
    skills: effectiveSkillsCount,
    experiences: experiencesCount,
    educations: educationsCount,
    projects: projectsCount,
  });

  const hasIdentity =
    Boolean(profile.displayName && profile.displayName.trim().length >= 2) &&
    Boolean(profile.headline && profile.headline.trim().length >= 5) &&
    Boolean(profile.profession && profile.profession.trim().length >= 2) &&
    Boolean(profile.industry && profile.industry.trim().length >= 2) &&
    Boolean(profile.country && profile.country.trim().length >= 2) &&
    Boolean(profile.city && profile.city.trim().length >= 2) &&
    Boolean(profile.biography && profile.biography.trim().length >= 40);

  const isPublicPublished = profile.visibility === 'public' && profile.status === 'published';
  const hasMinSkills = effectiveSkillsCount >= 3;
  const hasCareerProof = experiencesCount + educationsCount + projectsCount >= 1;
  const hasMinScore = computedScore >= 70;

  const criteria: VerificationCriterion[] = [
    {
      id: 'email',
      passed: isEmailVerified,
      labelFr: 'Adresse e-mail confirmée',
      labelEn: 'Verified email address',
    },
    {
      id: 'visibility',
      passed: isPublicPublished,
      labelFr: 'Profil publié avec visibilité publique',
      labelEn: 'Profile published with public visibility',
      actionPath: '/dashboard/profile',
    },
    {
      id: 'identity',
      passed: hasIdentity,
      labelFr: 'Identité complète, profession, secteur et biographie (min. 40 car.)',
      labelEn: 'Complete identity, profession, industry & bio (min. 40 chars)',
      actionPath: '/dashboard/profile',
    },
    {
      id: 'skills',
      passed: hasMinSkills,
      labelFr: `Au moins 3 compétences renseignées (${effectiveSkillsCount}/3)`,
      labelEn: `At least 3 skills added (${effectiveSkillsCount}/3)`,
      actionPath: '/dashboard/skills',
    },
    {
      id: 'proof',
      passed: hasCareerProof,
      labelFr: 'Au moins 1 expérience, formation ou projet portfolio',
      labelEn: 'At least 1 experience, education, or portfolio project',
      actionPath: '/dashboard/experience',
    },
    {
      id: 'score',
      passed: hasMinScore,
      labelFr: `Score de complétion d’au moins 70 % (${computedScore} %)`,
      labelEn: `Profile completion score of at least 70% (${computedScore}%)`,
      actionPath: '/dashboard/profile',
    },
  ];

  const passedCount = criteria.filter((c) => c.passed).length;

  return {
    eligible: passedCount === criteria.length,
    computedScore,
    passedCount,
    totalCount: criteria.length,
    criteria,
  };
}
