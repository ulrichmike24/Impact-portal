"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serviceWriteSchema = exports.projectWriteSchema = exports.applicationStatusSchema = exports.applicationCreateSchema = exports.jobWriteSchema = exports.companyWriteSchema = exports.profileWriteSchema = exports.onboardingUpdateSchema = exports.safeHttpUrlSchema = exports.idSchema = void 0;
const zod_1 = require("zod");
exports.idSchema = zod_1.z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
exports.safeHttpUrlSchema = zod_1.z
    .string()
    .max(400)
    .refine((v) => !v || v.startsWith('https://') || v.startsWith('http://'), {
    message: 'Invalid external URL protocol.',
});
exports.onboardingUpdateSchema = zod_1.z.object({
    firstName: zod_1.z.string().trim().min(1).max(80).optional(),
    lastName: zod_1.z.string().trim().min(1).max(80).optional(),
    phone: zod_1.z.string().trim().max(40).optional(),
    preferredLanguage: zod_1.z.enum(['fr', 'en']).optional(),
    profileTypes: zod_1.z.array(zod_1.z.enum(['professional', 'entrepreneur', 'company', 'church_member'])).max(6).optional(),
    onboardingStep: zod_1.z.number().int().min(1).max(10).optional(),
    onboardingCompleted: zod_1.z.boolean().optional(),
});
exports.profileWriteSchema = zod_1.z.object({
    profileId: exports.idSchema.optional(),
    displayName: zod_1.z.string().trim().min(2).max(120),
    headline: zod_1.z.string().trim().min(2).max(180),
    biography: zod_1.z.string().trim().max(4000).optional(),
    profileTypes: zod_1.z.array(zod_1.z.enum(['professional', 'entrepreneur', 'company', 'church_member'])).min(1).max(6),
    country: zod_1.z.string().trim().min(2).max(80),
    city: zod_1.z.string().trim().min(2).max(80),
    profession: zod_1.z.string().trim().max(120).optional(),
    industry: zod_1.z.string().trim().max(120).optional(),
    specialization: zod_1.z.string().trim().max(160).optional(),
    experienceYears: zod_1.z.number().min(0).max(70).optional(),
    availability: zod_1.z.enum(['immediate', 'within_1_month', 'within_3_months', 'open_to_offers', 'not_available']).optional(),
    preferredEmploymentType: zod_1.z.enum(['full_time', 'part_time', 'freelance', 'contract', 'internship', 'partnership']).optional(),
    skillsList: zod_1.z.array(zod_1.z.string().trim().min(1).max(60)).max(40).optional(),
    isChurchMember: zod_1.z.boolean().optional(),
    churchCommunity: zod_1.z.string().trim().max(160).optional(),
    visibility: zod_1.z.enum(['public', 'private']).default('public'),
    contactVisibility: zod_1.z.enum(['public', 'private']).default('private'),
    portfolioVisibility: zod_1.z.enum(['public', 'private']).default('public'),
    availabilityVisibility: zod_1.z.enum(['public', 'private']).default('public'),
    status: zod_1.z.enum(['draft', 'published']).default('published'),
});
exports.companyWriteSchema = zod_1.z.object({
    companyId: exports.idSchema.optional(),
    name: zod_1.z.string().trim().min(2).max(140),
    industry: zod_1.z.string().trim().min(2).max(120),
    size: zod_1.z.string().trim().max(60).optional(),
    country: zod_1.z.string().trim().min(2).max(80),
    city: zod_1.z.string().trim().min(2).max(80),
    description: zod_1.z.string().trim().max(4000).optional(),
    website: exports.safeHttpUrlSchema.optional(),
    publicEmail: zod_1.z.string().trim().max(160).optional(),
    visibility: zod_1.z.enum(['public', 'private']).default('public'),
    status: zod_1.z.enum(['draft', 'published']).default('published'),
});
exports.jobWriteSchema = zod_1.z.object({
    jobId: exports.idSchema.optional(),
    companyId: exports.idSchema,
    title: zod_1.z.string().trim().min(2).max(160),
    description: zod_1.z.string().trim().min(20).max(6000),
    responsibilities: zod_1.z.string().trim().max(3000).optional(),
    requirements: zod_1.z.string().trim().max(3000).optional(),
    requiredSkills: zod_1.z.array(zod_1.z.string().trim().min(1).max(60)).max(25),
    country: zod_1.z.string().trim().min(2).max(80),
    city: zod_1.z.string().trim().min(2).max(80),
    workMode: zod_1.z.enum(['remote', 'hybrid', 'onsite']),
    employmentType: zod_1.z.enum(['full_time', 'part_time', 'freelance', 'contract', 'internship']),
    salaryRange: zod_1.z.string().trim().max(100).optional(),
    deadline: zod_1.z.string().trim().max(30).optional(),
    positionsCount: zod_1.z.number().int().min(1).max(500),
    status: zod_1.z.enum(['draft', 'published', 'closed']).default('published'),
});
exports.applicationCreateSchema = zod_1.z.object({
    jobId: exports.idSchema,
    profileId: exports.idSchema,
    coverLetter: zod_1.z.string().trim().min(10).max(4000),
    cvUrl: exports.safeHttpUrlSchema.optional(),
});
exports.applicationStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(['under_review', 'shortlisted', 'interview', 'accepted', 'rejected', 'withdrawn']),
});
exports.projectWriteSchema = zod_1.z.object({
    projectId: exports.idSchema.optional(),
    profileId: exports.idSchema.optional(),
    companyId: exports.idSchema.optional(),
    title: zod_1.z.string().trim().min(2).max(140),
    description: zod_1.z.string().trim().min(10).max(4000),
    externalUrl: exports.safeHttpUrlSchema.optional(),
    technologies: zod_1.z.array(zod_1.z.string().trim().min(1).max(60)).max(20),
    skillsUsed: zod_1.z.array(zod_1.z.string().trim().min(1).max(60)).max(20),
    visibility: zod_1.z.enum(['public', 'private']).default('public'),
    status: zod_1.z.enum(['draft', 'published']).default('published'),
});
exports.serviceWriteSchema = zod_1.z.object({
    serviceId: exports.idSchema.optional(),
    profileId: exports.idSchema.optional(),
    companyId: exports.idSchema.optional(),
    providerName: zod_1.z.string().trim().min(2).max(140),
    title: zod_1.z.string().trim().min(2).max(140),
    category: zod_1.z.string().trim().min(2).max(100),
    description: zod_1.z.string().trim().min(10).max(3000),
    pricingModel: zod_1.z.string().trim().max(100).optional(),
    country: zod_1.z.string().trim().max(80).optional(),
    city: zod_1.z.string().trim().max(80).optional(),
    visibility: zod_1.z.enum(['public', 'private']).default('public'),
    status: zod_1.z.enum(['draft', 'published']).default('published'),
});
//# sourceMappingURL=schemas.js.map