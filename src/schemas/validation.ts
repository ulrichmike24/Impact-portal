import { z } from 'zod';

const safeHttpUrl = z
  .string()
  .max(400)
  .refine(
    (val) => !val || val.startsWith('https://') || val.startsWith('http://'),
    { message: 'URL must start with https:// or http://' },
  );

export const registerStep1Schema = z
  .object({
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    email: z.string().trim().email().max(160),
    phone: z.string().trim().max(40).optional().or(z.literal('')),
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
    termsAccepted: z.boolean().refine((v) => v === true, {
      message: 'Terms must be accepted',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
});

export const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  headline: z.string().trim().min(2).max(180),
  biography: z.string().trim().max(4000).optional().or(z.literal('')),
  country: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  profession: z.string().trim().max(120).optional().or(z.literal('')),
  industry: z.string().trim().max(120).optional().or(z.literal('')),
  categoryId: z.string().trim().max(128).optional().or(z.literal('')),
  specialization: z.string().trim().max(160).optional().or(z.literal('')),
  experienceYears: z.coerce.number().min(0).max(70).optional(),
  educationLevel: z.string().trim().max(80).optional().or(z.literal('')),
  employmentStatus: z.string().trim().max(80).optional().or(z.literal('')),
  availability: z
    .enum(['immediate', 'within_1_month', 'within_3_months', 'open_to_offers', 'not_available'])
    .optional(),
  preferredEmploymentType: z
    .enum(['full_time', 'part_time', 'freelance', 'contract', 'internship', 'partnership'])
    .optional(),
  isChurchMember: z.boolean().optional(),
  churchCommunity: z.string().trim().max(160).optional().or(z.literal('')),
  visibility: z.enum(['public', 'private']),
  contactVisibility: z.enum(['public', 'private']),
  portfolioVisibility: z.enum(['public', 'private']),
  availabilityVisibility: z.enum(['public', 'private']),
  publicEmail: z.string().trim().max(160).optional().or(z.literal('')),
  publicPhone: z.string().trim().max(40).optional().or(z.literal('')),
});

export const skillSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(80),
  level: z.enum(['beginner', 'intermediate', 'advanced', 'expert']),
  years: z.coerce.number().min(0).max(70),
  visibility: z.enum(['public', 'private']).default('public'),
});

export const experienceSchema = z.object({
  companyName: z.string().trim().min(1).max(120),
  jobTitle: z.string().trim().min(1).max(120),
  employmentType: z.string().trim().min(1).max(60),
  startDate: z.string().trim().min(1).max(20),
  endDate: z.string().trim().max(20).optional().or(z.literal('')),
  currentPosition: z.boolean().default(false),
  responsibilities: z.string().trim().max(2500).optional().or(z.literal('')),
  achievements: z.string().trim().max(2500).optional().or(z.literal('')),
  visibility: z.enum(['public', 'private']).default('public'),
});

export const educationSchema = z.object({
  institution: z.string().trim().min(1).max(140),
  degree: z.string().trim().min(1).max(140),
  fieldOfStudy: z.string().trim().max(140).optional().or(z.literal('')),
  startDate: z.string().trim().min(1).max(20),
  endDate: z.string().trim().max(20).optional().or(z.literal('')),
  visibility: z.enum(['public', 'private']).default('public'),
});

export const certificationSchema = z.object({
  name: z.string().trim().min(1).max(140),
  issuer: z.string().trim().min(1).max(140),
  issueDate: z.string().trim().max(20).optional().or(z.literal('')),
  credentialUrl: safeHttpUrl.optional().or(z.literal('')),
  visibility: z.enum(['public', 'private']).default('public'),
});

export const projectSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().min(10).max(4000),
  externalUrl: safeHttpUrl.optional().or(z.literal('')),
  technologies: z.array(z.string().trim().min(1).max(60)).max(20),
  skillsUsed: z.array(z.string().trim().min(1).max(60)).max(20),
  clientName: z.string().trim().max(140).optional().or(z.literal('')),
  contribution: z.string().trim().max(1200).optional().or(z.literal('')),
  startDate: z.string().trim().max(20).optional().or(z.literal('')),
  endDate: z.string().trim().max(20).optional().or(z.literal('')),
  visibility: z.enum(['public', 'private']).default('public'),
  status: z.enum(['draft', 'published']).default('published'),
});

export const serviceSchema = z.object({
  providerName: z.string().trim().min(2).max(140),
  title: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10).max(3000),
  pricingModel: z.string().trim().max(100).optional().or(z.literal('')),
  country: z.string().trim().max(80).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  visibility: z.enum(['public', 'private']).default('public'),
  status: z.enum(['draft', 'published']).default('published'),
});

export const companySchema = z.object({
  name: z.string().trim().min(2).max(140),
  entityType: z.enum(['company', 'organization']).optional(),
  organizationType: z.string().trim().max(80).optional().or(z.literal('')),
  industry: z.string().trim().min(2).max(120),
  size: z.string().trim().max(60).optional().or(z.literal('')),
  country: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  description: z.string().trim().max(4000).optional().or(z.literal('')),
  website: safeHttpUrl.refine((val) => val.length <= 300, { message: 'URL max 300 characters' }).optional().or(z.literal('')),
  publicEmail: z.string().trim().max(160).optional().or(z.literal('')),
  visibility: z.enum(['public', 'private']).default('public'),
  status: z.enum(['draft', 'published']).default('published'),
});

export const jobSchema = z.object({
  companyId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(20).max(6000),
  responsibilities: z.string().trim().max(3000).optional().or(z.literal('')),
  requirements: z.string().trim().max(3000).optional().or(z.literal('')),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).max(25),
  country: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  workMode: z.enum(['remote', 'hybrid', 'onsite']),
  employmentType: z.enum(['full_time', 'part_time', 'freelance', 'contract', 'internship']),
  salaryRange: z.string().trim().max(100).optional().or(z.literal('')),
  deadline: z.string().trim().max(30).optional().or(z.literal('')),
  positionsCount: z.coerce.number().int().min(1).max(500),
  status: z.enum(['draft', 'published', 'closed']).default('published'),
});

export const applicationSchema = z.object({
  coverLetter: z.string().trim().min(10).max(4000),
  cvUrl: safeHttpUrl.optional().or(z.literal('')),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  subject: z.string().trim().min(2).max(160),
  message: z.string().trim().min(10).max(3000),
});

export const inquirySchema = z.object({
  subject: z.string().trim().min(2).max(180),
  inquiryType: z.enum(['recruitment', 'mission', 'advisory', 'partnership', 'general']),
  message: z.string().trim().min(5).max(4000),
});

export const directMessageSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

export const recruiterNotesSchema = z.object({
  recruiterNotes: z.string().trim().max(2000),
});

