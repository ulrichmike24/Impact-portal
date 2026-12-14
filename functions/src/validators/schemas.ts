import { z } from 'zod';

export const idSchema = z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);

export const safeHttpUrlSchema = z
  .string()
  .max(400)
  .refine((v) => !v || v.startsWith('https://') || v.startsWith('http://'), {
    message: 'Invalid external URL protocol.',
  });

export const onboardingUpdateSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(40).optional(),
  preferredLanguage: z.enum(['fr', 'en']).optional(),
  profileTypes: z.array(z.enum(['professional', 'entrepreneur', 'company', 'church_member'])).max(6).optional(),
  onboardingStep: z.number().int().min(1).max(10).optional(),
  onboardingCompleted: z.boolean().optional(),
});

export const profileWriteSchema = z.object({
  profileId: idSchema.optional(),
  displayName: z.string().trim().min(2).max(120),
  headline: z.string().trim().min(2).max(180),
  biography: z.string().trim().max(4000).optional(),
  profileTypes: z.array(z.enum(['professional', 'entrepreneur', 'company', 'church_member'])).min(1).max(6),
  country: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  profession: z.string().trim().max(120).optional(),
  industry: z.string().trim().max(120).optional(),
  specialization: z.string().trim().max(160).optional(),
  experienceYears: z.number().min(0).max(70).optional(),
  availability: z.enum(['immediate', 'within_1_month', 'within_3_months', 'open_to_offers', 'not_available']).optional(),
  preferredEmploymentType: z.enum(['full_time', 'part_time', 'freelance', 'contract', 'internship', 'partnership']).optional(),
  skillsList: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
  isChurchMember: z.boolean().optional(),
  churchCommunity: z.string().trim().max(160).optional(),
  visibility: z.enum(['public', 'private']).default('public'),
  contactVisibility: z.enum(['public', 'private']).default('private'),
  portfolioVisibility: z.enum(['public', 'private']).default('public'),
  availabilityVisibility: z.enum(['public', 'private']).default('public'),
  status: z.enum(['draft', 'published']).default('published'),
});

export const companyWriteSchema = z.object({
  companyId: idSchema.optional(),
  name: z.string().trim().min(2).max(140),
  industry: z.string().trim().min(2).max(120),
  size: z.string().trim().max(60).optional(),
  country: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  description: z.string().trim().max(4000).optional(),
  website: safeHttpUrlSchema.optional(),
  publicEmail: z.string().trim().max(160).optional(),
  visibility: z.enum(['public', 'private']).default('public'),
  status: z.enum(['draft', 'published']).default('published'),
});

export const jobWriteSchema = z.object({
  jobId: idSchema.optional(),
  companyId: idSchema,
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(20).max(6000),
  responsibilities: z.string().trim().max(3000).optional(),
  requirements: z.string().trim().max(3000).optional(),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).max(25),
  country: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  workMode: z.enum(['remote', 'hybrid', 'onsite']),
  employmentType: z.enum(['full_time', 'part_time', 'freelance', 'contract', 'internship']),
  salaryRange: z.string().trim().max(100).optional(),
  deadline: z.string().trim().max(30).optional(),
  positionsCount: z.number().int().min(1).max(500),
  status: z.enum(['draft', 'published', 'closed']).default('published'),
});

export const applicationCreateSchema = z.object({
  jobId: idSchema,
  profileId: idSchema,
  coverLetter: z.string().trim().min(10).max(4000),
  cvUrl: safeHttpUrlSchema.optional(),
});

export const applicationStatusSchema = z.object({
  status: z.enum(['under_review', 'shortlisted', 'interview', 'accepted', 'rejected', 'withdrawn']),
});

export const projectWriteSchema = z.object({
  projectId: idSchema.optional(),
  profileId: idSchema.optional(),
  companyId: idSchema.optional(),
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().min(10).max(4000),
  externalUrl: safeHttpUrlSchema.optional(),
  technologies: z.array(z.string().trim().min(1).max(60)).max(20),
  skillsUsed: z.array(z.string().trim().min(1).max(60)).max(20),
  visibility: z.enum(['public', 'private']).default('public'),
  status: z.enum(['draft', 'published']).default('published'),
});

export const serviceWriteSchema = z.object({
  serviceId: idSchema.optional(),
  profileId: idSchema.optional(),
  companyId: idSchema.optional(),
  providerName: z.string().trim().min(2).max(140),
  title: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10).max(3000),
  pricingModel: z.string().trim().max(100).optional(),
  country: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  visibility: z.enum(['public', 'private']).default('public'),
  status: z.enum(['draft', 'published']).default('published'),
});
