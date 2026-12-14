import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, ensureFreshVerifiedSession, handleFirestoreError, OperationType } from '../firebase/config';
import type { Company, CompanyMember, CompanyRole, VerificationRequest } from '../../types/domain';
import { generateId, slugify } from '../../utils/helpers';
import {
  filterPersonalCompanies,
  filterPersonalVerificationRequests,
  filterPublicCompanies,
  isFictionalCompany,
} from '../../utils/starterCatalogIds';
import { MediaUploadException, ValidationException } from '../../utils/exceptions';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export async function fetchPublicCompanies(maxResults = 40): Promise<Company[]> {
  try {
    const q = query(
      collection(db, 'companies'),
      where('visibility', '==', 'public'),
      where('status', '==', 'published'),
      limit(maxResults),
    );
    const snap = await getDocs(q);
    return filterPublicCompanies(snap.docs.map((d) => d.data() as Company));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'companies');
  }
}

export async function fetchMyCompanies(uid: string): Promise<Company[]> {
  try {
    const snap = await getDocs(query(collection(db, 'companies'), where('ownerUid', '==', uid), limit(20)));
    return filterPersonalCompanies(snap.docs.map((d) => d.data() as Company), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'companies');
  }
}

export async function fetchCompanyById(companyId: string): Promise<Company | null> {
  const path = `companies/${companyId}`;
  try {
    const snap = await getDoc(doc(db, 'companies', companyId));
    if (!snap.exists()) return null;
    const data = snap.data() as Company;
    return isFictionalCompany(data) ? null : data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCompany(
  companyId: string,
  data: Omit<Company, 'companyId' | 'createdAt' | 'updatedAt' | 'verified' | 'viewsCount'>,
  isNew: boolean,
  ownerDisplayName?: string,
  ownerEmail?: string,
): Promise<void> {
  const path = `companies/${companyId}`;

  if (!VALID_ID_REGEX.test(companyId) || !VALID_ID_REGEX.test(data.ownerUid)) {
    throw new ValidationException(
      "Identifiant d'entreprise ou d'utilisateur invalide.",
      'Invalid company or owner identifier.',
    );
  }

  const normalizedName = data.name.trim().slice(0, 140);
  const normalizedIndustry = data.industry.trim().slice(0, 120);
  const normalizedCountry = data.country.trim().slice(0, 80);
  const normalizedCity = data.city.trim().slice(0, 80);

  if (
    normalizedName.length < 2 ||
    normalizedIndustry.length < 2 ||
    normalizedCountry.length < 2 ||
    normalizedCity.length < 2
  ) {
    throw new ValidationException(
      'Veuillez renseigner un nom, un secteur, un pays et une ville valides (minimum 2 caractères chacun).',
      'Please provide a valid company name, industry, country, and city (at least 2 characters each).',
    );
  }

  const trimmedLogo = (data.logoUrl || '').trim();
  if (trimmedLogo.length > 200_000) {
    throw new MediaUploadException(
      'MEDIA_FILE_TOO_LARGE',
      'Le logo sélectionné est trop volumineux. Veuillez importer une image plus légère.',
      'The selected logo is too large. Please upload a smaller image.',
    );
  }

  const rawSlug = data.slug.trim();
  const safeSlug = (
    rawSlug.length >= 2
      ? rawSlug
      : `${slugify(normalizedName) || 'entreprise'}-${companyId.slice(-4)}`
  ).slice(0, 140);

  const normalizedPayload: Record<string, unknown> = {
    name: normalizedName,
    slug: safeSlug,
    entityType: data.entityType === 'organization' ? 'organization' : 'company',
    organizationType: (data.organizationType || '').trim().slice(0, 80),
    logoUrl: trimmedLogo,
    industry: normalizedIndustry,
    size: (data.size || '').trim().slice(0, 60),
    country: normalizedCountry,
    city: normalizedCity,
    description: (data.description || '').trim().slice(0, 4000),
    website: (data.website || '').trim().slice(0, 300),
    publicEmail: (data.publicEmail || '').trim().slice(0, 160),
    visibility: data.visibility,
    status: data.status,
  };

  try {
    await ensureFreshVerifiedSession();

    if (isNew) {
      const batch = writeBatch(db);
      const companyRef = doc(db, 'companies', companyId);
      const membershipId = `${companyId}_${data.ownerUid}`;
      const memberRef = doc(db, 'companyMembers', membershipId);

      batch.set(companyRef, {
        ...normalizedPayload,
        companyId,
        ownerUid: data.ownerUid,
        verified: false,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(memberRef, {
        membershipId,
        companyId,
        companyOwnerUid: data.ownerUid,
        uid: data.ownerUid,
        role: 'OWNER',
        status: 'active',
        displayName: (ownerDisplayName || '').trim().slice(0, 120),
        email: (ownerEmail || '').trim().slice(0, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
    } else {
      await updateDoc(doc(db, 'companies', companyId), {
        ...normalizedPayload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function updateCompanyLogoUrl(companyId: string, logoUrl: string): Promise<void> {
  const path = `companies/${companyId}`;
  const trimmed = logoUrl.trim();
  if (trimmed.length > 200_000) {
    throw new MediaUploadException(
      'MEDIA_FILE_TOO_LARGE',
      'Le logo sélectionné est trop volumineux. Veuillez importer une image plus légère.',
      'The selected logo is too large. Please upload a smaller image.',
    );
  }
  try {
    await ensureFreshVerifiedSession();
    await updateDoc(doc(db, 'companies', companyId), {
      logoUrl: trimmed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCompanyMembers(companyId: string, ownerUid: string): Promise<CompanyMember[]> {
  try {
    const q = query(
      collection(db, 'companyMembers'),
      where('companyId', '==', companyId),
      where('companyOwnerUid', '==', ownerUid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CompanyMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'companyMembers');
  }
}

export async function addCompanyMember(params: {
  companyId: string;
  companyOwnerUid: string;
  uid: string;
  role: CompanyRole;
  displayName?: string;
  email?: string;
}): Promise<void> {
  const membershipId = `${params.companyId}_${params.uid}`;
  try {
    await ensureFreshVerifiedSession();
    await setDoc(doc(db, 'companyMembers', membershipId), {
      membershipId,
      companyId: params.companyId,
      companyOwnerUid: params.companyOwnerUid,
      uid: params.uid,
      role: params.role,
      status: 'active',
      displayName: (params.displayName || '').trim().slice(0, 120),
      email: (params.email || '').trim().slice(0, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `companyMembers/${membershipId}`);
  }
}

export async function removeCompanyMember(membershipId: string): Promise<void> {
  try {
    await ensureFreshVerifiedSession();
    await deleteDoc(doc(db, 'companyMembers', membershipId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `companyMembers/${membershipId}`);
  }
}

export async function submitVerificationRequest(params: {
  ownerUid: string;
  targetType: 'profile' | 'company';
  targetId: string;
  targetName: string;
  notes?: string;
}): Promise<string> {
  const requestId = generateId('ver');
  try {
    await ensureFreshVerifiedSession();
    await setDoc(doc(db, 'verificationRequests', requestId), {
      requestId,
      ownerUid: params.ownerUid,
      targetType: params.targetType,
      targetId: params.targetId,
      targetName: params.targetName.trim().slice(0, 140),
      notes: (params.notes || '').trim().slice(0, 1500),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `verificationRequests/${requestId}`);
  }
}

export async function fetchMyVerificationRequests(uid: string): Promise<VerificationRequest[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'verificationRequests'), where('ownerUid', '==', uid), limit(20)),
    );
    return filterPersonalVerificationRequests(snap.docs.map((d) => d.data() as VerificationRequest), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'verificationRequests');
  }
}
