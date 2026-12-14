import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Check,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  Plus,
  Rocket,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { evaluatePasswordStrength } from '../../services/auth/jwtAuthService';
import {
  fetchMyProfiles,
  saveProfile,
  upsertProfileSkill,
  upsertExperience,
  upsertEducation,
  upsertCertification,
  savePortfolioProject,
  saveServiceOffering,
  uploadProfileAvatar,
  uploadCompanyLogo,
  uploadProjectImage,
} from '../../services/profiles/profileService';
import { fetchMyCompanies, saveCompany } from '../../services/companies/companyService';
import type {
  AvailabilityType,
  EmploymentType,
  LanguageCode,
  ProfileLinks,
  ProfileType,
  SkillLevel,
  VisibilityLevel,
} from '../../types/domain';
import { calculateProfileCompletion, generateId, isSafeImageUrl, slugify } from '../../utils/helpers';
import { getPrimaryDashboardPath } from '../../utils/accountRouting';
import { SafeImage } from '../../components/common/SafeImage';
import { getUserErrorMessage } from '../../utils/exceptions';
import { companySchema, serviceSchema } from '../../schemas/validation';

interface DraftSkill {
  name: string;
  category: string;
  level: SkillLevel;
  years: number;
}

interface DraftExp {
  companyName: string;
  jobTitle: string;
  employmentType: string;
  startDate: string;
  endDate: string;
  currentPosition: boolean;
  responsibilities: string;
  achievements: string;
}

interface DraftEdu {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: string;
  endDate: string;
}

interface DraftCert {
  name: string;
  issuer: string;
  issueDate: string;
  credentialUrl: string;
}

interface DraftProject {
  title: string;
  description: string;
  imageUrl: string;
  externalUrl: string;
  technologies: string;
  skillsUsed: string;
  clientName: string;
  contribution: string;
  startDate: string;
  endDate: string;
}

type PrimaryAccountType = 'professional' | 'entrepreneur' | 'company' | 'organization';

type FlowStepKind =
  | 'account'
  | 'type'
  | 'pro_identity'
  | 'pro_career'
  | 'ent_identity'
  | 'ent_venture'
  | 'skills'
  | 'experience'
  | 'education'
  | 'portfolio'
  | 'links'
  | 'comp_identity'
  | 'comp_details'
  | 'org_identity'
  | 'org_details'
  | 'visibility';

interface FlowStepDef {
  id: FlowStepKind;
  labelFr: string;
  labelEn: string;
}

const ORG_TYPE_OPTIONS_FR = [
  'ONG / Association',
  'Fondation',
  'Communauté / Église',
  'Institution / École',
  'Coopérative / Réseau',
  'Autre organisation',
];

const ORG_TYPE_OPTIONS_EN = [
  'NGO / Association',
  'Foundation',
  'Community / Church',
  'Institution / School',
  'Cooperative / Network',
  'Other organization',
];

const SIZE_OPTIONS = ['1-10', '11-50', '51-200', '200+'];

export const RegisterOnboardingPage: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    signInWithGoogle,
    registerWithEmailPassword,
    signOut,
    updateOnboardingProgress,
  } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();

  const [step, setStep] = useState<number>(1);
  const [busy, setBusy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingProjImg, setUploadingProjImg] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState('');
  const [logoUploadError, setLogoUploadError] = useState('');
  const [projUploadError, setProjUploadError] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [verificationStatusMsg, setVerificationStatusMsg] = useState('');
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [activeCompanyId, setActiveCompanyId] = useState<string>('');
  const hydratedProfileUidRef = useRef<string | null>(null);
  const hydratedAccountUidRef = useRef<string | null>(null);
  const pageTopRef = useRef<HTMLDivElement | null>(null);
  const prevStepRef = useRef<number>(1);

  // Step 1: Account creation (Google or Email + Password)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Step 2: Account Type selection
  const [profileTypes, setProfileTypes] = useState<ProfileType[]>(['professional']);
  const [isChurchMember, setIsChurchMember] = useState(false);
  const [churchCommunity, setChurchCommunity] = useState('');

  // Company & Organization form state
  const [companyNameDraft, setCompanyNameDraft] = useState('');
  const [organizationTypeDraft, setOrganizationTypeDraft] = useState('ONG / Association');
  const [companyLogoDraft, setCompanyLogoDraft] = useState('');
  const [companyIndustryDraft, setCompanyIndustryDraft] = useState('Services & Conseil');
  const [companySizeDraft, setCompanySizeDraft] = useState('1-10');
  const [companyCountryDraft, setCompanyCountryDraft] = useState('Cameroun');
  const [companyCityDraft, setCompanyCityDraft] = useState('Yaoundé');
  const [companyDescriptionDraft, setCompanyDescriptionDraft] = useState('');
  const [companyWebsiteDraft, setCompanyWebsiteDraft] = useState('');
  const [companyEmailDraft, setCompanyEmailDraft] = useState('');

  // Personal / Entrepreneur identity
  const [displayName, setDisplayName] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [country, setCountry] = useState('Cameroun');
  const [city, setCity] = useState('Yaoundé');
  const [headline, setHeadline] = useState('');
  const [biography, setBiography] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>('fr');

  // Career & Entrepreneur venture info
  const [profession, setProfession] = useState('');
  const [industry, setIndustry] = useState('Ingénierie Logicielle & Cloud');
  const [specialization, setSpecialization] = useState('');
  const [experienceYears, setExperienceYears] = useState<number>(2);
  const [educationLevel, setEducationLevel] = useState('Master');
  const [employmentStatus, setEmploymentStatus] = useState('En recherche active');
  const [availability, setAvailability] = useState<AvailabilityType>('immediate');
  const [preferredEmploymentType, setPreferredEmploymentType] = useState<EmploymentType>('full_time');
  const [languagesText, setLanguagesText] = useState('Français, Anglais');

  // Entrepreneur starter service offering
  const [serviceTitle, setServiceTitle] = useState('');
  const [serviceCategory, setServiceCategory] = useState('Conseil & Stratégie');
  const [servicePricing, setServicePricing] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');

  // Skills
  const [skills, setSkills] = useState<DraftSkill[]>([]);
  const [skillInput, setSkillInput] = useState<DraftSkill>({
    name: '',
    category: 'Ingénierie',
    level: 'intermediate',
    years: 2,
  });

  // Experiences
  const [experiences, setExperiences] = useState<DraftExp[]>([]);
  const [expInput, setExpInput] = useState<DraftExp>({
    companyName: '',
    jobTitle: '',
    employmentType: 'full_time',
    startDate: '2023-01',
    endDate: '',
    currentPosition: true,
    responsibilities: '',
    achievements: '',
  });

  // Education & Certifications
  const [educations, setEducations] = useState<DraftEdu[]>([]);
  const [eduInput, setEduInput] = useState<DraftEdu>({
    institution: '',
    degree: '',
    fieldOfStudy: '',
    startDate: '2018-09',
    endDate: '2022-06',
  });
  const [certifications, setCertifications] = useState<DraftCert[]>([]);
  const [certInput, setCertInput] = useState<DraftCert>({
    name: '',
    issuer: '',
    issueDate: '2025-05',
    credentialUrl: '',
  });

  // Portfolio
  const [projects, setProjects] = useState<DraftProject[]>([]);
  const [projInput, setProjInput] = useState<DraftProject>({
    title: '',
    description: '',
    imageUrl: '',
    externalUrl: '',
    technologies: '',
    skillsUsed: '',
    clientName: '',
    contribution: '',
    startDate: '',
    endDate: '',
  });

  // Links
  const [links, setLinks] = useState<ProfileLinks>({});

  // Visibility & Publishing
  const [visibility, setVisibility] = useState<VisibilityLevel>('public');
  const [contactVisibility, setContactVisibility] = useState<VisibilityLevel>('private');
  const [portfolioVisibility, setPortfolioVisibility] = useState<VisibilityLevel>('public');
  const [availabilityVisibility, setAvailabilityVisibility] = useState<VisibilityLevel>('public');
  const [publicEmail, setPublicEmail] = useState('');
  const [publicPhone, setPublicPhone] = useState('');
  const [publishNow, setPublishNow] = useState(true);

  const primaryType: PrimaryAccountType = useMemo(() => {
    if (profileTypes.includes('organization')) return 'organization';
    if (profileTypes.includes('company')) return 'company';
    if (profileTypes.includes('entrepreneur')) return 'entrepreneur';
    return 'professional';
  }, [profileTypes]);

  const flowSteps: FlowStepDef[] = useMemo(() => {
    const base: FlowStepDef[] = [
      { id: 'account', labelFr: 'Compte', labelEn: 'Account' },
      { id: 'type', labelFr: 'Type de profil', labelEn: 'Account Type' },
    ];
    if (primaryType === 'company') {
      return [
        ...base,
        { id: 'comp_identity', labelFr: 'Identité entreprise', labelEn: 'Company Identity' },
        { id: 'comp_details', labelFr: 'Activité & Contact', labelEn: 'About & Contact' },
        { id: 'visibility', labelFr: 'Visibilité', labelEn: 'Visibility' },
      ];
    }
    if (primaryType === 'organization') {
      return [
        ...base,
        { id: 'org_identity', labelFr: 'Organisation', labelEn: 'Organization' },
        { id: 'org_details', labelFr: 'Mission & Contact', labelEn: 'Mission & Contact' },
        { id: 'visibility', labelFr: 'Visibilité', labelEn: 'Visibility' },
      ];
    }
    if (primaryType === 'entrepreneur') {
      return [
        ...base,
        { id: 'ent_identity', labelFr: 'Fondateur', labelEn: 'Founder' },
        { id: 'ent_venture', labelFr: 'Activité & Service', labelEn: 'Venture & Service' },
        { id: 'skills', labelFr: 'Savoir-faire', labelEn: 'Capabilities' },
        { id: 'portfolio', labelFr: 'Réalisations', labelEn: 'Case Studies' },
        { id: 'links', labelFr: 'Réseaux', labelEn: 'Links' },
        { id: 'visibility', labelFr: 'Visibilité', labelEn: 'Visibility' },
      ];
    }
    return [
      ...base,
      { id: 'pro_identity', labelFr: 'Identité', labelEn: 'Identity' },
      { id: 'pro_career', labelFr: 'Parcours pro', labelEn: 'Career' },
      { id: 'skills', labelFr: 'Compétences', labelEn: 'Skills' },
      { id: 'experience', labelFr: 'Expériences', labelEn: 'Experience' },
      { id: 'education', labelFr: 'Formations', labelEn: 'Education' },
      { id: 'portfolio', labelFr: 'Portfolio', labelEn: 'Portfolio' },
      { id: 'links', labelFr: 'Liens', labelEn: 'Links' },
      { id: 'visibility', labelFr: 'Visibilité', labelEn: 'Visibility' },
    ];
  }, [primaryType]);

  const totalSteps = flowSteps.length;
  const clampedStep = Math.min(Math.max(1, step), totalSteps);
  const currentStepDef = flowSteps[clampedStep - 1] || flowSteps[0];
  const currentStepKind = currentStepDef.id;

  // Hydrate account metadata once when userAccount arrives
  useEffect(() => {
    if (!firebaseUser) {
      hydratedAccountUidRef.current = null;
      return;
    }
    if (!userAccount) return;
    if (hydratedAccountUidRef.current === firebaseUser.uid) return;
    hydratedAccountUidRef.current = firebaseUser.uid;

    setDisplayName((prev) => prev || `${userAccount.firstName} ${userAccount.lastName}`.trim());
    if (userAccount.profileTypes?.length) {
      setProfileTypes(userAccount.profileTypes);
    }
    setStep((prev) => (prev <= 2 && userAccount.onboardingStep > 1 ? Math.min(10, userAccount.onboardingStep) : prev));
  }, [firebaseUser, userAccount]);

  // Clamp step when switching between 5-step / 8-step / 10-step flows
  useEffect(() => {
    if (step > totalSteps) {
      setStep(totalSteps);
    }
  }, [step, totalSteps]);

  // Smoothly scroll back to the top of the onboarding card on step transitions (essential on mobile)
  useEffect(() => {
    if (prevStepRef.current !== clampedStep) {
      prevStepRef.current = clampedStep;
      if (typeof window !== 'undefined' && window.scrollY > 40) {
        pageTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [clampedStep]);

  // Resume saved profile or company/organization draft once per signed-in user
  useEffect(() => {
    if (!firebaseUser) {
      hydratedProfileUidRef.current = null;
      return;
    }
    if (hydratedProfileUidRef.current === firebaseUser.uid) {
      return;
    }
    hydratedProfileUidRef.current = firebaseUser.uid;

    const resume = async () => {
      try {
        if (firebaseUser.displayName) {
          setDisplayName((prev) => prev || firebaseUser.displayName || '');
        }
        const [existingProfiles, existingCompanies] = await Promise.all([
          fetchMyProfiles(firebaseUser.uid),
          fetchMyCompanies(firebaseUser.uid).catch(() => []),
        ]);

        if (existingProfiles[0]) {
          const p = existingProfiles[0];
          setActiveProfileId(p.profileId);
          setDisplayName(p.displayName);
          setPhotoUrl(
            p.photoUrl || (isSafeImageUrl(firebaseUser.photoURL || undefined) ? firebaseUser.photoURL || '' : ''),
          );
          setCountry(p.country);
          setCity(p.city);
          setHeadline(p.headline);
          setBiography(p.biography || '');
          setProfession(p.profession || '');
          setIndustry(p.industry || '');
          setSpecialization(p.specialization || '');
          setExperienceYears(p.experienceYears ?? 2);
          setEducationLevel(p.educationLevel || '');
          setEmploymentStatus(p.employmentStatus || '');
          if (p.availability) setAvailability(p.availability);
          if (p.preferredEmploymentType) setPreferredEmploymentType(p.preferredEmploymentType);
          if (p.languages?.length) setLanguagesText(p.languages.join(', '));
          setIsChurchMember(Boolean(p.isChurchMember));
          setChurchCommunity(p.churchCommunity || '');
          if (p.links) setLinks(p.links);
          setVisibility(p.visibility);
          setContactVisibility(p.contactVisibility);
          setPortfolioVisibility(p.portfolioVisibility);
          setAvailabilityVisibility(p.availabilityVisibility);
          setPublicEmail(p.publicEmail || '');
          setPublicPhone(p.publicPhone || '');
        } else if (isSafeImageUrl(firebaseUser.photoURL || undefined)) {
          setPhotoUrl((prev) => prev || firebaseUser.photoURL || '');
        }

        if (existingCompanies[0]) {
          const co = existingCompanies[0];
          setActiveCompanyId(co.companyId);
          setCompanyNameDraft(co.name);
          setCompanyLogoDraft(co.logoUrl || '');
          setCompanyIndustryDraft(co.industry);
          setCompanySizeDraft(co.size || '1-10');
          setCompanyCountryDraft(co.country);
          setCompanyCityDraft(co.city);
          setCompanyDescriptionDraft(co.description || '');
          setCompanyWebsiteDraft(co.website || '');
          setCompanyEmailDraft(co.publicEmail || '');
          if (co.organizationType) {
            setOrganizationTypeDraft(co.organizationType);
          }
          setVisibility(co.visibility);
          setPublishNow(co.status === 'published');
        }

        setStep((prev) => (prev === 1 ? 2 : prev));
      } catch (err) {
        setErrorMsg(
          getUserErrorMessage(
            err,
            lang,
            'Impossible de restaurer votre profil pour le moment.',
            'Unable to restore your profile draft right now.',
          ),
        );
      }
    };
    void resume();
  }, [firebaseUser, lang]);

  const selectPrimaryAccountType = (type: PrimaryAccountType) => {
    setErrorMsg('');
    setProfileTypes((prev) => {
      const hasChurch = prev.includes('church_member') || isChurchMember;
      return hasChurch ? [type, 'church_member'] : [type];
    });
    if (type === 'organization' && (!companyIndustryDraft || companyIndustryDraft === 'Services & Conseil')) {
      setCompanyIndustryDraft(lang === 'fr' ? 'Action sociale & Communauté' : 'Social Impact & Community');
    }
    if (type === 'entrepreneur' && !serviceCategory) {
      setServiceCategory(lang === 'fr' ? 'Conseil & Stratégie' : 'Consulting & Strategy');
    }
  };

  const toggleChurchAffiliation = () => {
    setIsChurchMember((prev) => {
      const next = !prev;
      setProfileTypes((curr) => {
        const primary = curr.find((item) => item !== 'church_member') || 'professional';
        return next ? [primary, 'church_member'] : [primary];
      });
      return next;
    });
  };

  const passwordStrength = evaluatePasswordStrength(regPassword);

  const mapRegError = (err: unknown): string =>
    getUserErrorMessage(
      err,
      lang,
      "Erreur lors de l'inscription. Veuillez réessayer.",
      'Registration error. Please try again.',
    );

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setVerificationStatusMsg('');
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedEmail = regEmail.trim();

    if (!trimmedFirst || !trimmedLast || !trimmedEmail) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez renseigner votre prénom, votre nom et votre adresse e-mail.'
          : 'Please enter your first name, last name, and email address.',
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez saisir une adresse e-mail valide (ex. nom@exemple.com).'
          : 'Please enter a valid email address (e.g. name@example.com).',
      );
      return;
    }
    if (!passwordStrength.valid) {
      setErrorMsg(
        lang === 'fr'
          ? 'Le mot de passe ne respecte pas encore tous les critères de sécurité.'
          : 'Password does not meet all security requirements yet.',
      );
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg(
        lang === 'fr'
          ? 'Les deux mots de passe ne correspondent pas.'
          : 'Passwords do not match.',
      );
      return;
    }
    if (!termsAccepted) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez accepter les conditions d’utilisation pour créer votre compte.'
          : 'Please accept the terms of service to create your account.',
      );
      return;
    }

    setBusy(true);
    try {
      const result = await registerWithEmailPassword({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        password: regPassword,
        preferredLanguage: lang,
        termsAccepted: true,
      });
      setDisplayName(`${firstName.trim()} ${lastName.trim()}`.trim());
      if (result.emailVerificationSent) {
        setVerificationStatusMsg(
          lang === 'fr'
            ? `Un e-mail de confirmation vient d’être envoyé à ${regEmail.trim()}.`
            : `A verification email has been sent to ${regEmail.trim()}.`,
        );
      }
      setStep(2);
    } catch (err) {
      setErrorMsg(mapRegError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleOnboarding = async () => {
    setErrorMsg('');
    setVerificationStatusMsg('');
    setBusy(true);
    try {
      const user = await signInWithGoogle();
      setDisplayName((prev) => prev || user.displayName || `${firstName.trim()} ${lastName.trim()}`.trim());
      if (isSafeImageUrl(user.photoURL || undefined)) {
        setPhotoUrl((prev) => prev || user.photoURL || '');
      }
      setStep(2);
    } catch (err) {
      setErrorMsg(mapRegError(err));
    } finally {
      setBusy(false);
    }
  };

  const persistPersonalDraft = async (nextStep: number, complete = false) => {
    if (!firebaseUser) return '';
    const isNewProfile = !activeProfileId;
    const pid = activeProfileId || generateId('prof');

    const rawName = displayName.trim() || firebaseUser.displayName || 'Profil Impact Connect';
    const safeName = rawName.length >= 2 ? rawName.slice(0, 120) : `${rawName} Impact Connect`.trim();
    const fallbackHeadline =
      primaryType === 'entrepreneur'
        ? specialization.trim() || 'Entrepreneur & Porteur de projets'
        : 'Professionnel Impact Connect';
    const rawHeadline = headline.trim() || profession.trim() || fallbackHeadline;
    const safeHeadline = rawHeadline.length >= 2 ? rawHeadline.slice(0, 180) : fallbackHeadline;
    const safeCountry = country.trim().length >= 2 ? country.trim().slice(0, 80) : 'Cameroun';
    const safeCity = city.trim().length >= 2 ? city.trim().slice(0, 80) : 'Yaoundé';
    const trimmedPhoto = photoUrl.trim();
    const safePhotoUrl = trimmedPhoto && isSafeImageUrl(trimmedPhoto) ? trimmedPhoto : '';

    const completionScore = calculateProfileCompletion(
      {
        displayName: safeName,
        headline: safeHeadline,
        biography,
        country: safeCountry,
        city: safeCity,
        profession: primaryType === 'entrepreneur' ? profession || 'Entrepreneur' : profession,
        industry,
        availability,
        preferredEmploymentType,
        skillsList: skills.map((s) => s.name),
      },
      {
        skills: skills.length,
        experiences: experiences.length,
        educations: educations.length,
        projects: projects.length,
      },
    );

    const finalVisibility = complete ? visibility : 'private';
    const finalStatus = complete && publishNow && visibility === 'public' ? 'published' : 'draft';
    const tags = serviceTitle.trim() ? [serviceTitle.trim().slice(0, 80)] : [];

    await Promise.all([
      saveProfile(
        pid,
        {
          ownerUid: firebaseUser.uid,
          slug: `${slugify(safeName) || 'profil'}-${pid.slice(-5)}`,
          displayName: safeName,
          photoUrl: safePhotoUrl,
          headline: safeHeadline,
          biography: biography.slice(0, 4000),
          profileTypes,
          country: safeCountry,
          city: safeCity,
          profession: (primaryType === 'entrepreneur' && !profession.trim() ? 'Entrepreneur' : profession).slice(0, 120),
          industry: industry.slice(0, 120),
          specialization: specialization.slice(0, 160),
          experienceYears: Number(experienceYears) || 0,
          educationLevel: primaryType === 'entrepreneur' ? '' : educationLevel.slice(0, 80),
          employmentStatus:
            primaryType === 'entrepreneur'
              ? lang === 'fr'
                ? 'Fondateur / Indépendant'
                : 'Founder / Self-employed'
              : employmentStatus.slice(0, 80),
          availability,
          preferredEmploymentType,
          languages: languagesText
            .split(',')
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 15),
          skillsList: skills.map((s) => s.name).slice(0, 40),
          servicesTags: tags,
          isChurchMember: isChurchMember || profileTypes.includes('church_member'),
          churchCommunity: churchCommunity.slice(0, 160),
          links,
          visibility: finalVisibility,
          contactVisibility,
          portfolioVisibility,
          availabilityVisibility,
          publicEmail: contactVisibility === 'public' ? publicEmail.trim().slice(0, 160) : '',
          publicPhone: contactVisibility === 'public' ? publicPhone.trim().slice(0, 40) : '',
          status: finalStatus,
          completionScore,
        },
        isNewProfile,
      ),
      updateOnboardingProgress(nextStep, complete, profileTypes),
    ]);

    if (isNewProfile) setActiveProfileId(pid);
    return pid;
  };

  const persistCompanyOrOrgDraft = async (nextStep: number, complete = false) => {
    if (!firebaseUser) return '';
    const isNew = !activeCompanyId;
    const cid = activeCompanyId || generateId('comp');
    const entityKind: 'company' | 'organization' = primaryType === 'organization' ? 'organization' : 'company';

    const cleanName = companyNameDraft.trim().slice(0, 140);
    const cleanIndustry = companyIndustryDraft.trim().slice(0, 120);
    const cleanCountry = companyCountryDraft.trim().slice(0, 80);
    const cleanCity = companyCityDraft.trim().slice(0, 80);
    const trimmedLogo = companyLogoDraft.trim();
    const safeLogo = trimmedLogo && isSafeImageUrl(trimmedLogo) ? trimmedLogo : '';
    const cleanWebsite = companyWebsiteDraft.trim();
    const safeWebsite =
      cleanWebsite.startsWith('https://') || cleanWebsite.startsWith('http://')
        ? cleanWebsite.slice(0, 300)
        : '';

    const parsedCheck = companySchema.safeParse({
      name: cleanName,
      entityType: entityKind,
      organizationType: entityKind === 'organization' ? organizationTypeDraft.trim() : '',
      industry: cleanIndustry,
      size: companySizeDraft.trim(),
      country: cleanCountry,
      city: cleanCity,
      description: companyDescriptionDraft.trim(),
      website: safeWebsite,
      publicEmail: companyEmailDraft.trim(),
      visibility: complete ? visibility : 'private',
      status: complete && publishNow && visibility === 'public' ? 'published' : 'draft',
    });

    if (!parsedCheck.success) {
      throw parsedCheck.error;
    }

    const ownerDisplay =
      displayName.trim() ||
      (userAccount ? `${userAccount.firstName} ${userAccount.lastName}`.trim() : '') ||
      firebaseUser.displayName ||
      '';

    await Promise.all([
      saveCompany(
        cid,
        {
          ownerUid: firebaseUser.uid,
          name: parsedCheck.data.name,
          slug: `${slugify(parsedCheck.data.name) || entityKind}-${cid.slice(-4)}`,
          entityType: entityKind,
          organizationType:
            entityKind === 'organization' ? parsedCheck.data.organizationType || 'ONG / Association' : '',
          logoUrl: safeLogo,
          industry: parsedCheck.data.industry,
          size: parsedCheck.data.size || '',
          country: parsedCheck.data.country,
          city: parsedCheck.data.city,
          description: parsedCheck.data.description || '',
          website: parsedCheck.data.website || '',
          publicEmail: parsedCheck.data.publicEmail || '',
          visibility: parsedCheck.data.visibility,
          status: parsedCheck.data.status,
        },
        isNew,
        ownerDisplay,
        firebaseUser.email || '',
      ),
      updateOnboardingProgress(nextStep, complete, profileTypes),
    ]);

    if (isNew) setActiveCompanyId(cid);
    return cid;
  };

  const validateCurrentStepBeforeNext = (): string | null => {
    if (currentStepKind === 'pro_identity' || currentStepKind === 'ent_identity') {
      if (photoUrl.trim() && !isSafeImageUrl(photoUrl.trim())) {
        return lang === 'fr'
          ? 'Veuillez importer une image valide (JPG, PNG, WebP, GIF) ou coller un lien https://.'
          : 'Please import a valid image file (JPG, PNG, WebP, GIF) or paste an https:// URL.';
      }
      if (displayName.trim().length < 2) {
        return lang === 'fr'
          ? 'Veuillez saisir votre nom affiché (min. 2 caractères).'
          : 'Please enter your display name (min. 2 characters).';
      }
      if (country.trim().length < 2 || city.trim().length < 2) {
        return lang === 'fr'
          ? 'Veuillez préciser votre pays et votre ville.'
          : 'Please enter your country and city.';
      }
    }

    if (currentStepKind === 'ent_venture' && serviceTitle.trim().length > 0 && serviceDescription.trim().length < 10) {
      return lang === 'fr'
        ? 'Décrivez votre prestation de service en au moins 10 caractères (ou laissez le titre vide pour l’ajouter plus tard).'
        : 'Describe your service offering in at least 10 characters (or leave the title blank to add it later).';
    }

    if (currentStepKind === 'comp_identity' || currentStepKind === 'org_identity') {
      if (companyLogoDraft.trim() && !isSafeImageUrl(companyLogoDraft.trim())) {
        return lang === 'fr'
          ? 'Veuillez importer un logo valide (JPG, PNG, WebP, GIF) ou coller un lien https://.'
          : 'Please import a valid logo file or paste an https:// URL.';
      }
      if (companyNameDraft.trim().length < 2) {
        return currentStepKind === 'org_identity'
          ? lang === 'fr'
            ? 'Veuillez indiquer le nom de votre organisation (min. 2 caractères).'
            : 'Please enter your organization name (min. 2 characters).'
          : lang === 'fr'
          ? 'Veuillez indiquer le nom de votre entreprise (min. 2 caractères).'
          : 'Please enter your company name (min. 2 characters).';
      }
      if (companyIndustryDraft.trim().length < 2) {
        return lang === 'fr'
          ? 'Veuillez préciser le secteur ou domaine d’activité.'
          : 'Please enter your sector or industry.';
      }
      if (companyCountryDraft.trim().length < 2 || companyCityDraft.trim().length < 2) {
        return lang === 'fr'
          ? 'Veuillez préciser le pays et la ville.'
          : 'Please enter country and city.';
      }
    }

    if (currentStepKind === 'comp_details' || currentStepKind === 'org_details') {
      const site = companyWebsiteDraft.trim();
      if (site && !site.startsWith('https://') && !site.startsWith('http://')) {
        return lang === 'fr'
          ? 'Le site web doit commencer par https:// ou http://.'
          : 'Website URL must start with https:// or http://.';
      }
    }

    if (currentStepKind === 'portfolio') {
      const hasDraftContent =
        Boolean(projInput.imageUrl.trim()) ||
        Boolean(projInput.title.trim()) ||
        Boolean(projInput.description.trim());
      if (hasDraftContent && (projInput.title.trim().length < 2 || projInput.description.trim().length < 10)) {
        return lang === 'fr'
          ? 'Complétez le titre (min. 2 caractères) et la description (min. 10 caractères) de votre projet en cours pour le conserver, ou retirez l’image.'
          : 'Complete the title (min. 2 chars) and description (min. 10 chars) of your drafted project to keep it, or clear the draft.';
      }
      if (projInput.imageUrl.trim() && !isSafeImageUrl(projInput.imageUrl.trim())) {
        return lang === 'fr'
          ? 'Veuillez importer une image valide (JPG, PNG, WebP, GIF) ou coller un lien https://.'
          : 'Please import a valid image file (JPG, PNG, WebP, GIF) or paste an https:// URL.';
      }
    }

    return null;
  };

  const commitDraftProjectIfValid = (): DraftProject[] => {
    if (
      projInput.title.trim().length >= 2 &&
      projInput.description.trim().length >= 10 &&
      (!projInput.imageUrl.trim() || isSafeImageUrl(projInput.imageUrl.trim()))
    ) {
      const nextList = [...projects, projInput];
      setProjects(nextList);
      setProjInput({
        title: '',
        description: '',
        imageUrl: '',
        externalUrl: '',
        technologies: '',
        skillsUsed: '',
        clientName: '',
        contribution: '',
        startDate: '',
        endDate: '',
      });
      return nextList;
    }
    return projects;
  };

  const handleNextStep = async () => {
    setErrorMsg('');
    const validationErr = validateCurrentStepBeforeNext();
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    if (currentStepKind === 'portfolio') {
      commitDraftProjectIfValid();
    }

    setBusy(true);
    try {
      const next = Math.min(totalSteps, clampedStep + 1);
      if (primaryType === 'company' || primaryType === 'organization') {
        if (currentStepKind === 'type') {
          await updateOnboardingProgress(next, false, profileTypes);
        } else {
          await persistCompanyOrOrgDraft(next, false);
        }
      } else {
        await persistPersonalDraft(next, false);
      }
      setStep(next);
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’enregistrer cette étape pour le moment.',
          'Unable to save this step right now.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleQuickLaunchSpace = async () => {
    if (!firebaseUser) return;
    setErrorMsg('');
    setBusy(true);
    try {
      if (primaryType === 'company' || primaryType === 'organization') {
        await updateOnboardingProgress(2, true, profileTypes);
        if (companyNameDraft.trim().length >= 2) {
          await persistCompanyOrOrgDraft(2, true);
          navigate('/dashboard/company', { replace: true });
          return;
        }
        navigate('/dashboard/company/manage', { replace: true });
        return;
      }

      await persistPersonalDraft(2, true);
      navigate(getPrimaryDashboardPath(profileTypes), { replace: true });
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de créer cet espace pour le moment. Vérifiez les champs saisis et réessayez.',
          'Unable to create this workspace right now. Please check your entries and try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFinish = async () => {
    if (!firebaseUser) return;
    setErrorMsg('');
    const validationErr = validateCurrentStepBeforeNext();
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    const finalProjects = commitDraftProjectIfValid();

    setBusy(true);
    try {
      if (primaryType === 'company' || primaryType === 'organization') {
        await persistCompanyOrOrgDraft(totalSteps, true);
        navigate('/dashboard/company', { replace: true });
        return;
      }

      const pid = await persistPersonalDraft(totalSteps, true);
      if (pid) {
        const subWrites: Array<Promise<unknown>> = [
          ...skills.map((sk) =>
            upsertProfileSkill(
              generateId('sk'),
              {
                profileId: pid,
                ownerUid: firebaseUser.uid,
                name: sk.name,
                category: sk.category,
                level: sk.level,
                years: sk.years,
                visibility: 'public',
              },
              true,
            ),
          ),
          ...experiences.map((ex) =>
            upsertExperience(
              generateId('exp'),
              {
                profileId: pid,
                ownerUid: firebaseUser.uid,
                companyName: ex.companyName,
                jobTitle: ex.jobTitle,
                employmentType: ex.employmentType,
                startDate: ex.startDate,
                endDate: ex.currentPosition ? '' : ex.endDate,
                currentPosition: ex.currentPosition,
                responsibilities: ex.responsibilities,
                achievements: ex.achievements,
                visibility: 'public',
              },
              true,
            ),
          ),
          ...educations.map((ed) =>
            upsertEducation(
              generateId('edu'),
              {
                profileId: pid,
                ownerUid: firebaseUser.uid,
                institution: ed.institution,
                degree: ed.degree,
                fieldOfStudy: ed.fieldOfStudy,
                startDate: ed.startDate,
                endDate: ed.endDate,
                visibility: 'public',
              },
              true,
            ),
          ),
          ...certifications.map((ct) =>
            upsertCertification(
              generateId('cert'),
              {
                profileId: pid,
                ownerUid: firebaseUser.uid,
                name: ct.name,
                issuer: ct.issuer,
                issueDate: ct.issueDate,
                credentialUrl: ct.credentialUrl,
                visibility: 'public',
              },
              true,
            ),
          ),
          ...finalProjects.map((pr) =>
            savePortfolioProject(
              generateId('proj'),
              {
                ownerUid: firebaseUser.uid,
                profileId: pid,
                title: pr.title,
                description: pr.description,
                imageUrls: pr.imageUrl && isSafeImageUrl(pr.imageUrl) ? [pr.imageUrl.trim()] : [],
                externalUrl: pr.externalUrl,
                technologies: pr.technologies
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean),
                skillsUsed: pr.skillsUsed
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean),
                clientName: pr.clientName,
                contribution: pr.contribution,
                startDate: pr.startDate,
                endDate: pr.endDate,
                visibility: portfolioVisibility,
                status: publishNow ? 'published' : 'draft',
              },
              true,
            ),
          ),
        ];

        if (primaryType === 'entrepreneur' && serviceTitle.trim().length >= 2 && serviceDescription.trim().length >= 10) {
          const srvParsed = serviceSchema.safeParse({
            providerName: displayName.trim() || firebaseUser.displayName || 'Entrepreneur',
            title: serviceTitle.trim(),
            category: serviceCategory.trim() || 'Conseil & Stratégie',
            description: serviceDescription.trim(),
            pricingModel: servicePricing.trim(),
            country: country.trim(),
            city: city.trim(),
            visibility,
            status: publishNow ? 'published' : 'draft',
          });
          if (srvParsed.success) {
            subWrites.push(
              saveServiceOffering(
                generateId('srv'),
                {
                  ownerUid: firebaseUser.uid,
                  providerName: srvParsed.data.providerName,
                  title: srvParsed.data.title,
                  category: srvParsed.data.category,
                  description: srvParsed.data.description,
                  pricingModel: srvParsed.data.pricingModel || '',
                  country: srvParsed.data.country || '',
                  city: srvParsed.data.city || '',
                  visibility: srvParsed.data.visibility,
                  status: srvParsed.data.status,
                },
                true,
              ),
            );
          }
        }

        await Promise.all(subWrites);
      }

      navigate(getPrimaryDashboardPath(profileTypes), { replace: true });
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de finaliser la création de votre espace. Vérifiez les informations saisies et réessayez.',
          'Unable to complete workspace setup. Please check your details and try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const formatUploadError = (err: unknown) =>
    getUserErrorMessage(
      err,
      lang,
      'Échec de l’importation de l’image.',
      'Image upload failed.',
    );

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setPhotoUploadError('');
    setUploadingPhoto(true);
    try {
      const url = await uploadProfileAvatar(firebaseUser.uid, file);
      setPhotoUrl(url);
    } catch (err) {
      setPhotoUploadError(formatUploadError(err));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCompanyLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setLogoUploadError('');
    setUploadingLogo(true);
    try {
      const url = await uploadCompanyLogo(firebaseUser.uid, file);
      setCompanyLogoDraft(url);
    } catch (err) {
      setLogoUploadError(formatUploadError(err));
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleProjectImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setProjUploadError('');
    setUploadingProjImg(true);
    try {
      const url = await uploadProjectImage(firebaseUser.uid, 'draft_onboarding', file);
      setProjInput((prev) => ({ ...prev, imageUrl: url }));
    } catch (err) {
      setProjUploadError(formatUploadError(err));
    } finally {
      setUploadingProjImg(false);
    }
  };

  const accountTypeCards: Array<{
    type: PrimaryAccountType;
    titleFr: string;
    titleEn: string;
    descFr: string;
    descEn: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      type: 'professional',
      titleFr: 'Professionnel',
      titleEn: 'Professional',
      descFr: 'Carrière, compétences, expériences salariées, diplômes et portfolio.',
      descEn: 'Career profile, skills, work experience, education, and portfolio.',
      icon: Briefcase,
    },
    {
      type: 'entrepreneur',
      titleFr: 'Entrepreneur / Freelance',
      titleEn: 'Entrepreneur / Freelancer',
      descFr: 'Activité indépendante, services proposés, clients et réalisations.',
      descEn: 'Venture or freelance activity, service offerings, clients, and projects.',
      icon: Rocket,
    },
    {
      type: 'company',
      titleFr: 'Entreprise',
      titleEn: 'Company',
      descFr: 'Fiche entreprise, équipe de recrutement, logo et offres d’emploi.',
      descEn: 'Company profile, hiring team, brand logo, and job postings.',
      icon: Building2,
    },
    {
      type: 'organization',
      titleFr: 'Organisation / ONG / Communauté',
      titleEn: 'Organization / NGO / Community',
      descFr: 'Association, fondation, église, institution, mission et membres.',
      descEn: 'Association, foundation, church, institution, mission, and team.',
      icon: Landmark,
    },
  ];

  const orgTypeOptions = lang === 'fr' ? ORG_TYPE_OPTIONS_FR : ORG_TYPE_OPTIONS_EN;

  return (
    <div
      ref={pageTopRef}
      className="max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-9 space-y-4 sm:space-y-6 scroll-mt-16"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4 px-1 sm:px-0">
        <div>
          <h1 className="text-xl sm:text-3xl font-display font-bold text-[#142B4A]">
            {t.onboarding.title}
          </h1>
          {(firebaseUser || clampedStep > 1) && (
            <p className="text-xs sm:text-sm text-slate-700 mt-1">{t.onboarding.resumeBanner}</p>
          )}
        </div>
        <div className="hidden sm:block text-xs font-mono font-semibold text-slate-700 tabular-nums shrink-0">
          {t.onboarding.stepLabel} {clampedStep} {t.onboarding.of} {totalSteps}
        </div>
      </div>

      {/* Dynamic Type-Adaptive Stepper Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 space-y-3">
        <div className="sm:hidden space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#142B4A]">
            <span className="truncate">
              {t.onboarding.stepLabel} {clampedStep} :{' '}
              {lang === 'fr' ? currentStepDef.labelFr : currentStepDef.labelEn}
            </span>
            <span className="tabular-nums text-slate-700 shrink-0 font-mono">
              {clampedStep}/{totalSteps}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1D4ED8] transition-all duration-300"
              style={{ width: `${(clampedStep / totalSteps) * 100}%` }}
            />
          </div>
          {firebaseUser && (
            <div className="overflow-x-auto -mx-1 px-1 pt-1">
              <div className="flex items-center gap-1.5 min-w-max">
                {flowSteps.map((sDef, idx) => {
                  const num = idx + 1;
                  const active = clampedStep === num;
                  const done = clampedStep > num;
                  return (
                    <button
                      key={`mob-${sDef.id}`}
                      type="button"
                      onClick={() => setStep(num)}
                      className={`min-h-[40px] flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#142B4A] text-white'
                          : done
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-50 text-slate-700 border border-slate-200'
                      }`}
                    >
                      <span className="tabular-nums">
                        {done ? <Check className="w-3.5 h-3.5" /> : `${num}.`}
                      </span>
                      <span>{lang === 'fr' ? sDef.labelFr : sDef.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="hidden sm:block overflow-x-auto pb-0.5">
          <div className="flex items-center justify-between gap-2 min-w-max">
            {flowSteps.map((sDef, idx) => {
              const num = idx + 1;
              const active = clampedStep === num;
              const done = clampedStep > num;
              return (
                <button
                  key={sDef.id}
                  type="button"
                  disabled={!firebaseUser && num > 1}
                  onClick={() => firebaseUser && setStep(num)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap min-h-[38px] ${
                    active
                      ? 'bg-[#142B4A] text-white'
                      : done
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-700 hover:bg-slate-100 disabled:opacity-50'
                  }`}
                >
                  <span className="tabular-nums">
                    {done ? <Check className="w-3.5 h-3.5" /> : `${num}.`}
                  </span>
                  <span>{lang === 'fr' ? sDef.labelFr : sDef.labelEn}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-3.5 sm:p-4 text-xs sm:text-sm font-medium text-red-800 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-8 space-y-6">
        {/* ACCOUNT STEP */}
        {currentStepKind === 'account' && (
          <div className="space-y-5 sm:space-y-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#142B4A] text-[#FCD34D] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-display font-semibold text-[#142B4A]">
                  {t.auth.registerTitle}
                </h2>
                <p className="text-xs sm:text-sm text-slate-700 mt-0.5 sm:mt-1">{t.auth.registerSubtitle}</p>
              </div>
            </div>

            {firebaseUser ? (
              <div className="space-y-4">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm font-medium text-emerald-900 break-all">
                      {lang === 'fr' ? 'Compte connecté :' : 'Signed-in account:'}{' '}
                      {userAccount?.email || firebaseUser.email}
                    </div>
                    {verificationStatusMsg && (
                      <div className="text-xs text-emerald-800">{verificationStatusMsg}</div>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="w-full sm:w-auto px-4 py-2.5 text-sm sm:text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[44px]"
                    >
                      {lang === 'fr' ? 'Choisir mon type de profil →' : 'Choose account type →'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void signOut()}
                      className="w-full sm:w-auto text-xs font-semibold text-slate-700 hover:bg-emerald-100/70 rounded-lg px-3 py-2 min-h-[44px]"
                    >
                      {lang === 'fr' ? 'Changer de compte' : 'Switch account'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <button
                  type="button"
                  onClick={handleGoogleOnboarding}
                  disabled={busy}
                  className="w-full py-3 px-4 text-sm font-semibold bg-white hover:bg-slate-50 border-2 border-[#142B4A]/20 text-[#142B4A] rounded-lg transition-colors disabled:opacity-60 min-h-[48px] flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <span>{busy ? t.common.loading : t.auth.googleBtn}</span>
                </button>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="shrink mx-3 text-xs font-medium text-slate-500">
                    {lang === 'fr' ? 'ou créer un compte par e-mail' : 'or sign up with email'}
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>

                <form onSubmit={handleCreateAccount} noValidate className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[#142B4A] shrink-0 mt-0.5" />
                    <span>
                      {lang === 'fr'
                        ? 'Créez votre compte puis choisissez votre profil : Professionnel, Entrepreneur, Entreprise ou Organisation.'
                        : 'Create your account then choose your tailored form: Professional, Entrepreneur, Company, or Organization.'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.firstName}</label>
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        autoComplete="given-name"
                        autoCapitalize="words"
                        className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.lastName}</label>
                      <input
                        type="text"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        autoComplete="family-name"
                        autoCapitalize="words"
                        className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.email}</label>
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        autoComplete="email"
                        inputMode="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="nom@exemple.com"
                        className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {t.auth.phone} ({lang === 'fr' ? 'optionnel' : 'optional'})
                      </label>
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        autoComplete="tel"
                        inputMode="tel"
                        placeholder={lang === 'fr' ? '+237 6XX XXX XXX' : '+1 555 019 2834'}
                        className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.password}</label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          autoComplete="new-password"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          className="w-full pl-3 pr-12 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={
                            showPassword
                              ? lang === 'fr'
                                ? 'Masquer le mot de passe'
                                : 'Hide password'
                              : lang === 'fr'
                              ? 'Afficher le mot de passe'
                              : 'Show password'
                          }
                          className="absolute right-0 top-0 bottom-0 w-11 flex items-center justify-center text-slate-500 hover:text-[#142B4A]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.confirmPassword}</label>
                      <div className="relative">
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          autoComplete="new-password"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          className="w-full pl-3 pr-12 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          aria-label={
                            showConfirmPassword
                              ? lang === 'fr'
                                ? 'Masquer la confirmation'
                                : 'Hide confirm password'
                              : lang === 'fr'
                              ? 'Afficher la confirmation'
                              : 'Show confirm password'
                          }
                          className="absolute right-0 top-0 bottom-0 w-11 flex items-center justify-center text-slate-500 hover:text-[#142B4A]"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Strong Password Checklist */}
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {[
                      { ok: passwordStrength.checks.minLength, labelFr: '10 caractères minimum', labelEn: 'At least 10 characters' },
                      { ok: passwordStrength.checks.hasUppercase, labelFr: '1 majuscule (A-Z)', labelEn: '1 uppercase letter' },
                      { ok: passwordStrength.checks.hasLowercase, labelFr: '1 minuscule (a-z)', labelEn: '1 lowercase letter' },
                      { ok: passwordStrength.checks.hasDigit, labelFr: '1 chiffre (0-9)', labelEn: '1 number (0-9)' },
                      { ok: passwordStrength.checks.hasSpecial, labelFr: '1 caractère spécial (!@#$…)', labelEn: '1 special character (!@#$…)' },
                      ...(regConfirmPassword.length > 0
                        ? [
                            {
                              ok: regPassword === regConfirmPassword && regPassword.length > 0,
                              labelFr: 'Mots de passe identiques',
                              labelEn: 'Passwords match',
                            },
                          ]
                        : []),
                    ].map((item) => (
                      <div
                        key={item.labelEn}
                        className={`flex items-center gap-1.5 ${item.ok ? 'text-emerald-700 font-medium' : 'text-slate-600'}`}
                      >
                        <Check className={`w-3.5 h-3.5 shrink-0 ${item.ok ? 'text-emerald-600' : 'text-slate-400'}`} />
                        <span>{lang === 'fr' ? item.labelFr : item.labelEn}</span>
                      </div>
                    ))}
                  </div>

                  <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs sm:text-sm font-medium text-slate-800 cursor-pointer min-h-[48px]">
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => {
                        setTermsAccepted(e.target.checked);
                        if (e.target.checked && errorMsg) setErrorMsg('');
                      }}
                      className="mt-0.5 w-5 h-5 rounded border-slate-300 shrink-0 accent-[#142B4A]"
                    />
                    <span className="leading-snug">{t.auth.terms}</span>
                  </label>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="sm:hidden bg-red-50 border border-red-200 rounded-xl p-3 text-xs font-medium text-red-800 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 px-4 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg transition-colors disabled:opacity-60 min-h-[48px]"
                  >
                    {busy ? t.common.loading : t.auth.createAccountBtn}
                  </button>

                  <div className="pt-2 border-t border-slate-100 text-xs sm:text-sm text-slate-700 flex items-center justify-between gap-2">
                    <span>{t.auth.hasAccount}</span>
                    <Link
                      to="/login"
                      className="font-semibold text-[#1D4ED8] hover:underline min-h-[44px] inline-flex items-center px-2"
                    >
                      {t.nav.login}
                    </Link>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: ACCOUNT TYPE SELECTION */}
        {currentStepKind === 'type' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {lang === 'fr'
                  ? 'Quel type de profil créez-vous ?'
                  : 'Which type of profile are you creating?'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                {lang === 'fr'
                  ? 'Le formulaire et votre espace de gestion s’adaptent automatiquement selon votre choix.'
                  : 'Both this setup form and your workspace automatically adapt to your selected profile type.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {accountTypeCards.map((card) => {
                const Icon = card.icon;
                const selected = primaryType === card.type;
                return (
                  <button
                    key={card.type}
                    type="button"
                    onClick={() => selectPrimaryAccountType(card.type)}
                    className={`text-left p-4 rounded-xl border transition-all flex items-start gap-3.5 ${
                      selected
                        ? 'border-[#2563EB] bg-[#2563EB]/5 ring-1 ring-[#2563EB]'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                        selected ? 'bg-[#142B4A] text-[#FCD34D]' : 'bg-slate-100 text-[#142B4A]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#142B4A]">
                        {lang === 'fr' ? card.titleFr : card.titleEn}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {lang === 'fr' ? card.descFr : card.descEn}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <label className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer min-h-[48px]">
              <input
                type="checkbox"
                checked={isChurchMember || profileTypes.includes('church_member')}
                onChange={toggleChurchAffiliation}
                className="w-5 h-5 rounded border-slate-300 shrink-0 accent-[#142B4A]"
              />
              <span className="text-sm font-medium text-[#142B4A]">
                {t.profileTypes.church_member}
              </span>
            </label>

            {(isChurchMember || profileTypes.includes('church_member')) && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr'
                    ? 'Communauté / Église rattachée (optionnel)'
                    : 'Church / Community affiliation (optional)'}
                </label>
                <input
                  type="text"
                  value={churchCommunity}
                  onChange={(e) => setChurchCommunity(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-700">
                {lang === 'fr'
                  ? `Parcours adapté : ${totalSteps} étapes configurées pour « ${
                      accountTypeCards.find((c) => c.type === primaryType)?.titleFr
                    } ».`
                  : `Tailored form: ${totalSteps} steps configured for ${
                      accountTypeCards.find((c) => c.type === primaryType)?.titleEn
                    }.`}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleQuickLaunchSpace}
                className="w-full sm:w-auto px-4 py-2.5 text-xs font-semibold text-[#1D4ED8] bg-white border border-[#2563EB]/30 hover:bg-[#2563EB]/5 rounded-lg disabled:opacity-60 transition-colors shrink-0 min-h-[44px]"
              >
                {lang === 'fr' ? 'Accéder directement au tableau de bord →' : 'Skip to dashboard →'}
              </button>
            </div>
          </div>
        )}

        {/* PROFESSIONAL OR ENTREPRENEUR IDENTITY */}
        {(currentStepKind === 'pro_identity' || currentStepKind === 'ent_identity') && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {currentStepKind === 'ent_identity'
                  ? lang === 'fr'
                    ? 'Identité du fondateur / indépendant'
                    : 'Founder / Freelancer Identity'
                  : lang === 'fr'
                  ? 'Informations personnelles'
                  : 'Personal Information'}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {currentStepKind === 'ent_identity'
                  ? lang === 'fr'
                    ? 'Présentez votre profil personnel en tant que porteur de projet ou consultant.'
                    : 'Introduce yourself as an entrepreneur, founder, or independent consultant.'
                  : lang === 'fr'
                  ? 'Ces informations apparaissent en en-tête de votre profil professionnel.'
                  : 'This information appears at the top of your professional profile.'}
              </p>
            </div>
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <SafeImage
                  src={photoUrl}
                  alt={displayName || 'Avatar'}
                  fallbackText={displayName || 'IC'}
                  variant="avatar"
                  className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-300"
                />
                <div className="w-full sm:flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg transition-colors min-h-[44px] ${
                        uploadingPhoto
                          ? 'bg-slate-100 text-slate-600 cursor-wait'
                          : 'cursor-pointer hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <Upload className="w-4 h-4" />
                      <span>
                        {uploadingPhoto
                          ? lang === 'fr'
                            ? 'Importation…'
                            : 'Uploading…'
                          : lang === 'fr'
                          ? 'Importer une photo'
                          : 'Upload photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingPhoto}
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                    </label>
                    {photoUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoUrl('')}
                        className="px-3 py-2 min-h-[44px] text-xs font-semibold text-slate-700 hover:text-red-700"
                      >
                        {lang === 'fr' ? 'Retirer' : 'Remove'}
                      </button>
                    )}
                  </div>
                  {photoUrl.startsWith('data:image/') ? (
                    <div className="px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
                      {lang === 'fr'
                        ? 'Photo importée depuis votre appareil.'
                        : 'Photo imported from your device.'}
                    </div>
                  ) : (
                    <input
                      type="url"
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={photoUrl}
                      onChange={(e) => {
                        setPhotoUrl(e.target.value);
                        if (photoUploadError) setPhotoUploadError('');
                      }}
                      placeholder={
                        lang === 'fr'
                          ? 'Ou collez un lien image https://… (optionnel)'
                          : 'Or paste an https:// image URL (optional)'
                      }
                      className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-xs border border-slate-300 rounded-lg"
                    />
                  )}
                </div>
              </div>
              {photoUploadError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs font-medium text-red-800">
                  {photoUploadError}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Nom affiché *' : 'Display name *'}
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Langue préférée' : 'Preferred language'}
                </label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => {
                    const v = e.target.value as LanguageCode;
                    setPreferredLanguage(v);
                    setLang(v);
                  }}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.country} *
                </label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.city} *
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {currentStepKind === 'ent_identity'
                  ? lang === 'fr'
                    ? 'Titre / Positionnement entrepreneurial'
                    : 'Entrepreneurial Headline / Role'
                  : lang === 'fr'
                  ? 'Titre professionnel'
                  : 'Professional headline'}
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder={
                  currentStepKind === 'ent_identity'
                    ? lang === 'fr'
                      ? 'Ex. Fondateur & Consultant Transformation Digitale'
                      : 'e.g. Founder & Digital Transformation Consultant'
                    : 'Ex. Développeur Full-Stack Java / React'
                }
                className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {currentStepKind === 'ent_identity'
                  ? lang === 'fr'
                    ? 'Présentation & vision entrepreneuriale'
                    : 'Pitch & Entrepreneurial Bio'
                  : lang === 'fr'
                  ? 'Biographie'
                  : 'Biography'}
              </label>
              <textarea
                rows={4}
                value={biography}
                onChange={(e) => setBiography(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        )}

        {/* PROFESSIONAL CAREER */}
        {currentStepKind === 'pro_career' && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {lang === 'fr' ? 'Informations professionnelles' : 'Career Information'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Profession' : 'Profession'}
                </label>
                <input
                  type="text"
                  value={profession}
                  onChange={(e) => setProfession(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.industry}
                </label>
                <input
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Spécialisation' : 'Specialization'}
                </label>
                <input
                  type="text"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.minExperience}
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Number(e.target.value))}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.education}
                </label>
                <input
                  type="text"
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Statut actuel' : 'Employment status'}
                </label>
                <input
                  type="text"
                  value={employmentStatus}
                  onChange={(e) => setEmploymentStatus(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.availability}
                </label>
                <select
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as AvailabilityType)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="immediate">{t.status.immediate}</option>
                  <option value="within_1_month">{t.status.within_1_month}</option>
                  <option value="within_3_months">{t.status.within_3_months}</option>
                  <option value="open_to_offers">{t.status.open_to_offers}</option>
                  <option value="not_available">{t.status.not_available}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.employmentType}
                </label>
                <select
                  value={preferredEmploymentType}
                  onChange={(e) => setPreferredEmploymentType(e.target.value as EmploymentType)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="full_time">{t.status.full_time}</option>
                  <option value="part_time">{t.status.part_time}</option>
                  <option value="freelance">{t.status.freelance}</option>
                  <option value="contract">{t.status.contract}</option>
                  <option value="internship">{t.status.internship}</option>
                  <option value="partnership">{t.status.partnership}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'fr' ? 'Langues parlées (séparées par virgule)' : 'Languages (comma-separated)'}
              </label>
              <input
                type="text"
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        )}

        {/* ENTREPRENEUR VENTURE & STARTER SERVICE */}
        {currentStepKind === 'ent_venture' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {lang === 'fr' ? 'Activité & Offre de services' : 'Venture Activity & Service Offering'}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {lang === 'fr'
                  ? 'Précisez votre cœur d’activité et, si vous le souhaitez, publiez immédiatement votre première prestation.'
                  : 'Specify your core business focus and optionally add your flagship service offering.'}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Nom de l’activité / Studio / Projet' : 'Venture / Studio Name'}
                </label>
                <input
                  type="text"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  placeholder={lang === 'fr' ? 'Ex. Studio Horizon Conseil' : 'e.g. Horizon Advisory Studio'}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.industry}
                </label>
                <input
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Années d’expérience' : 'Years of experience'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Number(e.target.value))}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Disponibilité missions / clients' : 'Client / Mission availability'}
                </label>
                <select
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as AvailabilityType)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="immediate">{t.status.immediate}</option>
                  <option value="within_1_month">{t.status.within_1_month}</option>
                  <option value="within_3_months">{t.status.within_3_months}</option>
                  <option value="open_to_offers">{t.status.open_to_offers}</option>
                  <option value="not_available">{t.status.not_available}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'fr' ? 'Langues de travail (séparées par virgule)' : 'Working languages (comma-separated)'}
              </label>
              <input
                type="text"
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-semibold text-[#142B4A]">
                {lang === 'fr'
                  ? 'Première prestation / service à publier (optionnel)'
                  : 'Flagship service offering to publish (optional)'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={serviceTitle}
                  onChange={(e) => setServiceTitle(e.target.value)}
                  placeholder={lang === 'fr' ? 'Intitulé du service' : 'Service title'}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={serviceCategory}
                  onChange={(e) => setServiceCategory(e.target.value)}
                  placeholder={lang === 'fr' ? 'Catégorie' : 'Category'}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={servicePricing}
                  onChange={(e) => setServicePricing(e.target.value)}
                  placeholder={lang === 'fr' ? 'Tarif indicatif / Sur devis' : 'Pricing / On quote'}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <textarea
                rows={3}
                value={serviceDescription}
                onChange={(e) => setServiceDescription(e.target.value)}
                placeholder={
                  lang === 'fr'
                    ? 'Décrivez ce que vous apportez à vos clients (min. 10 caractères si vous publiez ce service)…'
                    : 'Describe what you deliver for clients (min. 10 chars if publishing this service)…'
                }
                className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        )}

        {/* COMPANY OR ORGANIZATION IDENTITY */}
        {(currentStepKind === 'comp_identity' || currentStepKind === 'org_identity') && (
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {currentStepKind === 'org_identity'
                  ? lang === 'fr'
                    ? 'Identité de votre organisation'
                    : 'Organization Identity'
                  : lang === 'fr'
                  ? 'Identité de votre entreprise'
                  : 'Company Identity'}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {currentStepKind === 'org_identity'
                  ? lang === 'fr'
                    ? 'Renseignez les informations officielles de votre association, fondation, église ou institution.'
                    : 'Enter official details for your NGO, foundation, community, or institution.'
                  : lang === 'fr'
                  ? 'Renseignez la fiche officielle de votre entreprise pour l’annuaire et le recrutement.'
                  : 'Enter your official company details for directory listing and hiring.'}
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <SafeImage
                  src={companyLogoDraft}
                  alt={companyNameDraft || 'Logo'}
                  fallbackText={companyNameDraft || (currentStepKind === 'org_identity' ? 'ORG' : 'CO')}
                  variant="avatar"
                  className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-300"
                />
                <div className="w-full sm:flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg transition-colors min-h-[44px] ${
                        uploadingLogo
                          ? 'bg-slate-100 text-slate-600 cursor-wait'
                          : 'cursor-pointer hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <Upload className="w-4 h-4" />
                      <span>
                        {uploadingLogo
                          ? lang === 'fr'
                            ? 'Importation…'
                            : 'Uploading…'
                          : lang === 'fr'
                          ? 'Importer le logo / emblème'
                          : 'Upload logo / emblem'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingLogo}
                        onChange={handleCompanyLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {companyLogoDraft && (
                      <button
                        type="button"
                        onClick={() => setCompanyLogoDraft('')}
                        className="px-3 py-2 min-h-[44px] text-xs font-semibold text-slate-700 hover:text-red-700"
                      >
                        {lang === 'fr' ? 'Retirer' : 'Remove'}
                      </button>
                    )}
                  </div>
                  {companyLogoDraft.startsWith('data:image/') ? (
                    <div className="px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
                      {lang === 'fr'
                        ? 'Logo importé depuis votre appareil.'
                        : 'Logo imported from your device.'}
                    </div>
                  ) : (
                    <input
                      type="url"
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={companyLogoDraft}
                      onChange={(e) => {
                        setCompanyLogoDraft(e.target.value);
                        if (logoUploadError) setLogoUploadError('');
                      }}
                      placeholder={
                        lang === 'fr'
                          ? 'Ou collez un lien logo https://… (optionnel)'
                          : 'Or paste an https:// logo URL (optional)'
                      }
                      className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-xs border border-slate-300 rounded-lg"
                    />
                  )}
                </div>
              </div>
              {logoUploadError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs font-medium text-red-800">
                  {logoUploadError}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {currentStepKind === 'org_identity'
                    ? lang === 'fr'
                      ? 'Nom de l’organisation *'
                      : 'Organization name *'
                    : lang === 'fr'
                    ? 'Nom de l’entreprise *'
                    : 'Company name *'}
                </label>
                <input
                  type="text"
                  value={companyNameDraft}
                  onChange={(e) => setCompanyNameDraft(e.target.value)}
                  placeholder={
                    currentStepKind === 'org_identity'
                      ? 'Ex. Fondation Espoir & Avenir'
                      : 'Ex. HorizonTech SARL'
                  }
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              {currentStepKind === 'org_identity' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {lang === 'fr' ? 'Nature / Type d’organisation *' : 'Organization Type *'}
                  </label>
                  <select
                    value={organizationTypeDraft}
                    onChange={(e) => setOrganizationTypeDraft(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {orgTypeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {currentStepKind === 'org_identity'
                    ? lang === 'fr'
                      ? 'Domaine d’action / Secteur *'
                      : 'Field of action / Sector *'
                    : `${t.directories.industry} *`}
                </label>
                <input
                  type="text"
                  value={companyIndustryDraft}
                  onChange={(e) => setCompanyIndustryDraft(e.target.value)}
                  placeholder={
                    currentStepKind === 'org_identity'
                      ? 'Ex. Éducation, Santé, Développement communautaire…'
                      : 'Ex. Technologie, Services, BTP…'
                  }
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {currentStepKind === 'org_identity'
                    ? lang === 'fr'
                      ? 'Taille / Membres'
                      : 'Team / Members size'
                    : lang === 'fr'
                    ? 'Taille de l’entreprise'
                    : 'Company size'}
                </label>
                <select
                  value={companySizeDraft}
                  onChange={(e) => setCompanySizeDraft(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {SIZE_OPTIONS.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} {lang === 'fr' ? 'personnes' : 'people'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.directories.country} *
                </label>
                <input
                  type="text"
                  value={companyCountryDraft}
                  onChange={(e) => setCompanyCountryDraft(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.directories.city} *
                </label>
                <input
                  type="text"
                  value={companyCityDraft}
                  onChange={(e) => setCompanyCityDraft(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>
          </div>
        )}

        {/* COMPANY OR ORGANIZATION DETAILS */}
        {(currentStepKind === 'comp_details' || currentStepKind === 'org_details') && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {currentStepKind === 'org_details'
                ? lang === 'fr'
                  ? 'Mission, impact & coordonnées'
                  : 'Mission, Impact & Contact'
                : lang === 'fr'
                ? 'Présentation & Coordonnées entreprise'
                : 'Company Presentation & Contact'}
            </h2>
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {currentStepKind === 'org_details'
                  ? lang === 'fr'
                    ? 'Mission, vision et activités principales'
                    : 'Mission, vision, and main activities'
                  : lang === 'fr'
                  ? 'Présentation de l’entreprise & services'
                  : 'Company description & activities'}
              </label>
              <textarea
                rows={5}
                value={companyDescriptionDraft}
                onChange={(e) => setCompanyDescriptionDraft(e.target.value)}
                placeholder={
                  currentStepKind === 'org_details'
                    ? lang === 'fr'
                      ? 'Décrivez la mission de votre organisation, vos programmes et les profils que vous mobilisez…'
                      : 'Describe your organization mission, programs, and community focus…'
                    : lang === 'fr'
                    ? 'Décrivez votre entreprise, votre expertise et vos projets…'
                    : 'Describe your company, expertise, and projects…'
                }
                className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Site web officiel (https://...)' : 'Official website (https://...)'}
                </label>
                <input
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={companyWebsiteDraft}
                  onChange={(e) => setCompanyWebsiteDraft(e.target.value)}
                  placeholder="https://"
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'E-mail public de contact' : 'Public contact email'}
                </label>
                <input
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={companyEmailDraft}
                  onChange={(e) => setCompanyEmailDraft(e.target.value)}
                  placeholder="contact@exemple.org"
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>
        )}

        {/* SKILLS */}
        {currentStepKind === 'skills' && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {primaryType === 'entrepreneur'
                ? lang === 'fr'
                  ? 'Expertises & Savoir-faire clés'
                  : 'Core Capabilities & Expertise'
                : t.dashboard.skills}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Compétence (ex. Java)' : 'Skill name'}
                value={skillInput.name}
                onChange={(e) => setSkillInput((p) => ({ ...p, name: e.target.value }))}
                className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Catégorie' : 'Category'}
                value={skillInput.category}
                onChange={(e) => setSkillInput((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
              <select
                value={skillInput.level}
                onChange={(e) => setSkillInput((p) => ({ ...p, level: e.target.value as SkillLevel }))}
                className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="beginner">{t.status.beginner}</option>
                <option value="intermediate">{t.status.intermediate}</option>
                <option value="advanced">{t.status.advanced}</option>
                <option value="expert">{t.status.expert}</option>
              </select>
              <div className="flex gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={50}
                  value={skillInput.years}
                  onChange={(e) => setSkillInput((p) => ({ ...p, years: Number(e.target.value) }))}
                  className="w-24 px-2.5 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!skillInput.name.trim()) return;
                    setSkills((prev) => [...prev, { ...skillInput, name: skillInput.name.trim() }]);
                    setSkillInput((p) => ({ ...p, name: '' }));
                  }}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[44px]"
                >
                  <Plus className="w-4 h-4" />
                  {t.common.add}
                </button>
              </div>
            </div>

            {skills.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {skills.map((sk, idx) => (
                  <div key={`${sk.name}-${idx}`} className="pl-4 pr-1.5 py-1.5 flex items-center justify-between gap-2 text-sm text-[#0F172A]">
                    <span className="min-w-0 break-words">
                      <strong>{sk.name}</strong> · {sk.category} · {t.status[sk.level]} · {sk.years} ans
                    </span>
                    <button
                      type="button"
                      onClick={() => setSkills((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={lang === 'fr' ? 'Supprimer la compétence' : 'Remove skill'}
                      className="text-slate-600 hover:text-red-700 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* EXPERIENCE (Professional only) */}
        {currentStepKind === 'experience' && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {t.dashboard.experience}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Entreprise' : 'Company name'}
                value={expInput.companyName}
                onChange={(e) => setExpInput((p) => ({ ...p, companyName: e.target.value }))}
                className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Poste occupé' : 'Job title'}
                value={expInput.jobTitle}
                onChange={(e) => setExpInput((p) => ({ ...p, jobTitle: e.target.value }))}
                className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Début (ex. 2023-01)' : 'Start (YYYY-MM)'}
                value={expInput.startDate}
                onChange={(e) => setExpInput((p) => ({ ...p, startDate: e.target.value }))}
                className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Fin (YYYY-MM)' : 'End (YYYY-MM)'}
                  disabled={expInput.currentPosition}
                  value={expInput.endDate}
                  onChange={(e) => setExpInput((p) => ({ ...p, endDate: e.target.value }))}
                  className="flex-1 min-w-[120px] px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
                <label className="text-xs sm:text-sm font-medium text-slate-700 flex items-center gap-2 whitespace-nowrap min-h-[44px] px-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={expInput.currentPosition}
                    onChange={(e) => setExpInput((p) => ({ ...p, currentPosition: e.target.checked }))}
                    className="w-5 h-5 rounded border-slate-300 accent-[#142B4A]"
                  />
                  <span>{lang === 'fr' ? 'Poste actuel' : 'Current'}</span>
                </label>
              </div>
            </div>
            <textarea
              rows={2}
              placeholder={lang === 'fr' ? 'Responsabilités et réalisations…' : 'Responsibilities & achievements…'}
              value={expInput.responsibilities}
              onChange={(e) => setExpInput((p) => ({ ...p, responsibilities: e.target.value }))}
              className="w-full px-3 py-2.5 text-base sm:text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="button"
              onClick={() => {
                if (!expInput.companyName.trim() || !expInput.jobTitle.trim()) return;
                setExperiences((prev) => [...prev, expInput]);
                setExpInput({
                  companyName: '',
                  jobTitle: '',
                  employmentType: 'full_time',
                  startDate: '2024-01',
                  endDate: '',
                  currentPosition: false,
                  responsibilities: '',
                  achievements: '',
                });
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              {lang === 'fr' ? 'Ajouter cette expérience' : 'Add experience'}
            </button>

            {experiences.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {experiences.map((ex, idx) => (
                  <div key={idx} className="pl-4 pr-1.5 py-2 flex items-center justify-between gap-2 text-sm">
                    <div className="min-w-0 break-words">
                      <strong>{ex.jobTitle}</strong> · {ex.companyName} ({ex.startDate} –{' '}
                      {ex.currentPosition ? 'Présent' : ex.endDate})
                    </div>
                    <button
                      type="button"
                      onClick={() => setExperiences((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={lang === 'fr' ? 'Supprimer cette expérience' : 'Remove experience'}
                      className="text-slate-600 hover:text-red-600 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* EDUCATION & CERTIFICATIONS (Professional only) */}
        {currentStepKind === 'education' && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {t.dashboard.education}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Établissement / Université' : 'Institution'}
                  value={eduInput.institution}
                  onChange={(e) => setEduInput((p) => ({ ...p, institution: e.target.value }))}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Diplôme' : 'Degree'}
                  value={eduInput.degree}
                  onChange={(e) => setEduInput((p) => ({ ...p, degree: e.target.value }))}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!eduInput.institution.trim() || !eduInput.degree.trim()) return;
                  setEducations((prev) => [...prev, eduInput]);
                  setEduInput((p) => ({ ...p, institution: '', degree: '' }));
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[44px]"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'fr' ? 'Ajouter formation' : 'Add education'}
              </button>
              {educations.map((ed, idx) => (
                <div key={idx} className="text-xs sm:text-sm text-slate-700 flex items-center justify-between gap-2 bg-slate-50 pl-3 pr-1 py-1.5 rounded-lg">
                  <span className="min-w-0 break-words">
                    {ed.degree} — {ed.institution}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEducations((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={lang === 'fr' ? 'Supprimer la formation' : 'Remove education'}
                    className="text-slate-600 hover:text-red-600 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#142B4A]">
                {lang === 'fr' ? 'Certifications' : 'Certifications'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Nom de la certification' : 'Certification name'}
                  value={certInput.name}
                  onChange={(e) => setCertInput((p) => ({ ...p, name: e.target.value }))}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Organisme émetteur' : 'Issuer'}
                  value={certInput.issuer}
                  onChange={(e) => setCertInput((p) => ({ ...p, issuer: e.target.value }))}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!certInput.name.trim() || !certInput.issuer.trim()) return;
                  setCertifications((prev) => [...prev, certInput]);
                  setCertInput((p) => ({ ...p, name: '', issuer: '' }));
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-4 py-2.5 text-xs font-semibold bg-slate-800 text-white rounded-lg min-h-[44px]"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'fr' ? 'Ajouter certification' : 'Add certification'}
              </button>
              {certifications.map((c, idx) => (
                <div key={idx} className="text-xs sm:text-sm text-slate-700 flex items-center justify-between gap-2 bg-slate-50 pl-3 pr-1 py-1.5 rounded-lg">
                  <span className="min-w-0 break-words">
                    {c.name} · {c.issuer}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCertifications((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={lang === 'fr' ? 'Supprimer la certification' : 'Remove certification'}
                    className="text-slate-600 hover:text-red-600 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PORTFOLIO / CLIENT CASE STUDIES */}
        {currentStepKind === 'portfolio' && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {primaryType === 'entrepreneur'
                ? lang === 'fr'
                  ? 'Projets & Réalisations clients'
                  : 'Ventures & Client Case Studies'
                : t.dashboard.portfolio}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Titre du projet' : 'Project title'}
                value={projInput.title}
                onChange={(e) => setProjInput((p) => ({ ...p, title: e.target.value }))}
                className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
              />
              {primaryType === 'entrepreneur' ? (
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Client / Partenaire (optionnel)' : 'Client / Partner (optional)'}
                  value={projInput.clientName}
                  onChange={(e) => setProjInput((p) => ({ ...p, clientName: e.target.value }))}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              ) : (
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Technologies (virgule)' : 'Technologies (comma-separated)'}
                  value={projInput.technologies}
                  onChange={(e) => setProjInput((p) => ({ ...p, technologies: e.target.value }))}
                  className="px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                />
              )}
            </div>
            <textarea
              rows={3}
              placeholder={lang === 'fr' ? 'Description du projet (min 10 caractères)…' : 'Project description…'}
              value={projInput.description}
              onChange={(e) => setProjInput((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
            />
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
                <label
                  className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold border border-slate-300 rounded-lg transition-colors min-h-[44px] ${
                    uploadingProjImg
                      ? 'bg-slate-100 text-slate-600 cursor-wait'
                      : 'cursor-pointer hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploadingProjImg
                      ? lang === 'fr'
                        ? 'Importation…'
                        : 'Uploading…'
                      : projInput.imageUrl
                      ? lang === 'fr'
                        ? 'Image prête'
                        : 'Image ready'
                      : lang === 'fr'
                      ? 'Image du projet'
                      : 'Project image'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingProjImg}
                    onChange={handleProjectImageUpload}
                    className="hidden"
                  />
                </label>
                {projInput.imageUrl.startsWith('data:image/') ? (
                  <div className="w-full sm:flex-1 flex items-center justify-between gap-2 pl-3 pr-1.5 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg min-h-[44px]">
                    <span>
                      {lang === 'fr' ? 'Image importée depuis votre appareil' : 'Image imported from device'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setProjInput((p) => ({ ...p, imageUrl: '' }))}
                      className="font-semibold text-red-700 hover:underline shrink-0 px-2.5 py-2 min-h-[40px]"
                    >
                      {lang === 'fr' ? 'Retirer' : 'Remove'}
                    </button>
                  </div>
                ) : (
                  <input
                    type="url"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={projInput.imageUrl}
                    onChange={(e) => {
                      setProjInput((p) => ({ ...p, imageUrl: e.target.value }));
                      if (projUploadError) setProjUploadError('');
                    }}
                    placeholder={
                      lang === 'fr'
                        ? 'Ou lien image https://… (optionnel)'
                        : 'Or https:// image URL (optional)'
                    }
                    className="w-full sm:flex-1 sm:min-w-[200px] px-3 py-2.5 min-h-[44px] text-base sm:text-xs border border-slate-300 rounded-lg"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (projInput.title.trim().length < 2 || projInput.description.trim().length < 10) {
                      setProjUploadError(
                        lang === 'fr'
                          ? 'Veuillez saisir un titre (min. 2 caractères) et une description (min. 10 caractères) pour ajouter ce projet.'
                          : 'Please enter a title (min. 2 characters) and description (min. 10 characters) to add this project.',
                      );
                      return;
                    }
                    if (projInput.imageUrl.trim() && !isSafeImageUrl(projInput.imageUrl.trim())) {
                      setProjUploadError(
                        lang === 'fr'
                          ? 'Veuillez importer une image valide (JPG, PNG, WebP, GIF) ou coller un lien https://.'
                          : 'Please import a valid image file (JPG, PNG, WebP, GIF) or paste an https:// URL.',
                      );
                      return;
                    }
                    setProjUploadError('');
                    setProjects((prev) => [...prev, projInput]);
                    setProjInput({
                      title: '',
                      description: '',
                      imageUrl: '',
                      externalUrl: '',
                      technologies: '',
                      skillsUsed: '',
                      clientName: '',
                      contribution: '',
                      startDate: '',
                      endDate: '',
                    });
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[44px]"
                >
                  <Plus className="w-4 h-4" />
                  {lang === 'fr' ? 'Ajouter au portfolio' : 'Add project'}
                </button>
              </div>
              {projInput.imageUrl && isSafeImageUrl(projInput.imageUrl) && (
                <div className="w-36 aspect-4/3 rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                  <SafeImage
                    src={projInput.imageUrl}
                    alt={projInput.title || 'Preview'}
                    fallbackText={projInput.title || 'Projet'}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              {projUploadError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs font-medium text-red-800">
                  {projUploadError}
                </div>
              )}
            </div>
            {projects.map((pr, idx) => (
              <div key={idx} className="text-xs sm:text-sm font-medium text-slate-800 flex items-center justify-between gap-2 bg-slate-50 pl-3 pr-1 py-1.5 rounded-lg">
                <span className="min-w-0 break-words">
                  {pr.title}
                  {pr.clientName ? ` · ${pr.clientName}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setProjects((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={lang === 'fr' ? 'Supprimer le projet' : 'Remove project'}
                  className="text-slate-600 hover:text-red-700 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 rounded-lg"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* PROFESSIONAL OR BUSINESS LINKS */}
        {currentStepKind === 'links' && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {primaryType === 'entrepreneur'
                ? lang === 'fr'
                  ? 'Liens professionnels & présence en ligne'
                  : 'Business & Social Links'
                : lang === 'fr'
                ? 'Liens professionnels'
                : 'Professional Links'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(['website', 'linkedin', 'github', 'facebook', 'instagram', 'other'] as const).map(
                (field) => (
                  <div key={field}>
                    <label className="block text-xs font-medium text-slate-700 mb-1 capitalize">
                      {field}
                    </label>
                    <input
                      type="url"
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={links[field] || ''}
                      onChange={(e) => setLinks((p) => ({ ...p, [field]: e.target.value }))}
                      placeholder="https://…"
                      className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {/* VISIBILITY & COMPLETION */}
        {currentStepKind === 'visibility' && (
          <div className="space-y-5">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {lang === 'fr' ? 'Paramètres de visibilité & publication' : 'Visibility & Publication'}
            </h2>

            {primaryType === 'company' || primaryType === 'organization' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {primaryType === 'organization'
                      ? lang === 'fr'
                        ? 'Visibilité dans l’annuaire des organisations'
                        : 'Organization directory visibility'
                      : lang === 'fr'
                      ? 'Visibilité dans l’annuaire des entreprises'
                      : 'Company directory visibility'}
                  </label>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as VisibilityLevel)}
                    className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="public">{t.common.public}</option>
                    <option value="private">{t.common.private}</option>
                  </select>
                </div>

                <label className="flex items-center gap-3 text-sm text-slate-700 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={publishNow}
                    onChange={(e) => setPublishNow(e.target.checked)}
                    className="w-5 h-5 rounded border-slate-300 shrink-0 accent-[#142B4A]"
                  />
                  <span>
                    {primaryType === 'organization'
                      ? lang === 'fr'
                        ? 'Publier notre organisation dans l’annuaire public dès maintenant'
                        : 'Publish our organization to the public directory now'
                      : lang === 'fr'
                      ? 'Publier notre entreprise dans l’annuaire public dès maintenant'
                      : 'Publish our company to the public directory now'}
                  </span>
                </label>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {lang === 'fr' ? 'Visibilité du profil' : 'Profile visibility'}
                    </label>
                    <select
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as VisibilityLevel)}
                      className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="public">{t.common.public}</option>
                      <option value="private">{t.common.private}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {lang === 'fr' ? 'Visibilité des coordonnées' : 'Contact visibility'}
                    </label>
                    <select
                      value={contactVisibility}
                      onChange={(e) => setContactVisibility(e.target.value as VisibilityLevel)}
                      className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="private">{t.common.private}</option>
                      <option value="public">{t.common.public}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {lang === 'fr' ? 'Visibilité du portfolio' : 'Portfolio visibility'}
                    </label>
                    <select
                      value={portfolioVisibility}
                      onChange={(e) => setPortfolioVisibility(e.target.value as VisibilityLevel)}
                      className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="public">{t.common.public}</option>
                      <option value="private">{t.common.private}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {lang === 'fr' ? 'Visibilité de disponibilité' : 'Availability visibility'}
                    </label>
                    <select
                      value={availabilityVisibility}
                      onChange={(e) => setAvailabilityVisibility(e.target.value as VisibilityLevel)}
                      className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="public">{t.common.public}</option>
                      <option value="private">{t.common.private}</option>
                    </select>
                  </div>
                </div>

                {contactVisibility === 'public' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {lang === 'fr' ? 'E-mail professionnel public' : 'Public contact email'}
                      </label>
                      <input
                        type="email"
                        inputMode="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        value={publicEmail}
                        onChange={(e) => setPublicEmail(e.target.value)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {lang === 'fr' ? 'Téléphone professionnel public' : 'Public contact phone'}
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={publicPhone}
                        onChange={(e) => setPublicPhone(e.target.value)}
                        className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-3 text-sm text-slate-700 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={publishNow}
                    onChange={(e) => setPublishNow(e.target.checked)}
                    className="w-5 h-5 rounded border-slate-300 shrink-0 accent-[#142B4A]"
                  />
                  <span>
                    {lang === 'fr'
                      ? 'Publier mon profil dans le répertoire public dès maintenant (si visibilité publique)'
                      : 'Publish my profile to the public directory now (when visibility is public)'}
                  </span>
                </label>
              </>
            )}
          </div>
        )}

        {/* Step Navigation */}
        {clampedStep > 1 && (
          <div className="pt-5 border-t border-slate-200 space-y-3">
            {errorMsg && (
              <div
                role="alert"
                className="sm:hidden bg-red-50 border border-red-200 rounded-xl p-3 text-xs font-medium text-red-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(2, s - 1))}
                className="w-full sm:w-auto px-4 py-2.5 text-sm font-semibold border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50 min-h-[46px]"
              >
                {t.onboarding.previous}
              </button>
              {clampedStep < totalSteps ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleNextStep}
                  className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg disabled:opacity-60 transition-colors min-h-[46px]"
                >
                  {busy
                    ? lang === 'fr'
                      ? 'Enregistrement…'
                      : 'Saving…'
                    : t.onboarding.saveContinue}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleFinish}
                  className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg disabled:opacity-60 transition-colors min-h-[46px]"
                >
                  {busy
                    ? lang === 'fr'
                      ? 'Finalisation…'
                      : 'Finishing…'
                    : primaryType === 'organization'
                    ? lang === 'fr'
                      ? 'Créer et ouvrir mon espace Organisation'
                      : 'Create & open Organization space'
                    : primaryType === 'company'
                    ? lang === 'fr'
                      ? 'Créer et ouvrir mon espace Entreprise'
                      : 'Create & open Company space'
                    : t.onboarding.finish}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
