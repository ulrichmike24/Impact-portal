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
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage, handleFirestoreError, OperationType } from '../firebase/config';
import type {
  PublicProfile,
  ProfileSkill,
  ExperienceItem,
  EducationItem,
  CertificationItem,
  PortfolioProject,
  ServiceOffering,
} from '../../types/domain';
import { compressImageFile, compressImageToDataUrl, generateId, isRasterImageFile } from '../../utils/helpers';
import { evaluateProfileVerificationEligibility } from '../../utils/verification';
import {
  filterPersonalProfiles,
  filterPersonalProjects,
  filterPersonalServices,
  filterPublicProfiles,
  filterPublicProjects,
  filterPublicServices,
  isFictionalProfile,
} from '../../utils/starterCatalogIds';
import { MediaUploadException, ValidationException } from '../../utils/exceptions';

export async function fetchPublicProfiles(filters?: {
  profileType?: string;
  country?: string;
  city?: string;
  industry?: string;
  skill?: string;
  availability?: string;
  employmentType?: string;
  minExperience?: number;
  churchOnly?: boolean;
  maxResults?: number;
}): Promise<PublicProfile[]> {
  const path = 'profiles';
  try {
    const constraints = [
      where('visibility', '==', 'public'),
      where('status', '==', 'published'),
    ];
    if (filters?.profileType) {
      constraints.push(where('profileTypes', 'array-contains', filters.profileType));
    } else if (filters?.skill) {
      constraints.push(where('skillsList', 'array-contains', filters.skill));
    }
    if (filters?.country) {
      constraints.push(where('country', '==', filters.country));
    }
    if (filters?.availability) {
      constraints.push(where('availability', '==', filters.availability));
    }
    const q = query(collection(db, 'profiles'), ...constraints, limit(filters?.maxResults ?? 60));
    const snap = await getDocs(q);
    let items = filterPublicProfiles(snap.docs.map((d) => d.data() as PublicProfile));

    if (filters?.city) {
      const c = filters.city.toLowerCase();
      items = items.filter((p) => p.city?.toLowerCase().includes(c));
    }
    if (filters?.industry) {
      const ind = filters.industry.toLowerCase();
      items = items.filter((p) => p.industry?.toLowerCase().includes(ind));
    }
    if (filters?.skill && filters?.profileType) {
      const sk = filters.skill.toLowerCase();
      items = items.filter((p) => p.skillsList?.some((s) => s.toLowerCase().includes(sk)));
    }
    if (filters?.employmentType) {
      items = items.filter((p) => p.preferredEmploymentType === filters.employmentType);
    }
    if (typeof filters?.minExperience === 'number' && filters.minExperience > 0) {
      items = items.filter((p) => (p.experienceYears ?? 0) >= filters.minExperience!);
    }
    if (filters?.churchOnly) {
      items = items.filter((p) => Boolean(p.isChurchMember));
    }

    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMyProfiles(uid: string): Promise<PublicProfile[]> {
  const path = 'profiles';
  try {
    const q = query(collection(db, 'profiles'), where('ownerUid', '==', uid), limit(20));
    const snap = await getDocs(q);
    return filterPersonalProfiles(snap.docs.map((d) => d.data() as PublicProfile), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchProfileById(profileId: string): Promise<PublicProfile | null> {
  const path = `profiles/${profileId}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', profileId));
    if (!snap.exists()) return null;
    const data = snap.data() as PublicProfile;
    return isFictionalProfile(data) ? null : data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveProfile(
  profileId: string,
  data: Omit<PublicProfile, 'profileId' | 'createdAt' | 'updatedAt' | 'verified' | 'viewsCount'>,
  isNew: boolean,
): Promise<void> {
  const path = `profiles/${profileId}`;
  try {
    const docRef = doc(db, 'profiles', profileId);
    if (isNew) {
      await setDoc(docRef, {
        ...data,
        profileId,
        verified: false,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerUid: _owner, ...updatable } = data;
      await updateDoc(docRef, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteProfileRecord(profileId: string): Promise<void> {
  const path = `profiles/${profileId}`;
  try {
    await deleteDoc(doc(db, 'profiles', profileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncProfileCompletionAndSkills(
  profileId: string,
  updates: { completionScore: number; skillsList?: string[] },
): Promise<void> {
  const path = `profiles/${profileId}`;
  try {
    const payload: Record<string, unknown> = {
      completionScore: Math.min(100, Math.max(0, Math.round(updates.completionScore))),
      updatedAt: serverTimestamp(),
    };
    if (updates.skillsList) {
      payload.skillsList = updates.skillsList.slice(0, 40);
    }
    await updateDoc(doc(db, 'profiles', profileId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProfilePhoto(profileId: string, photoUrl: string): Promise<void> {
  const path = `profiles/${profileId}`;
  const trimmed = photoUrl.trim();
  if (trimmed.length > 200_000) {
    throw new MediaUploadException(
      'MEDIA_FILE_TOO_LARGE',
      'La photo sélectionnée est trop volumineuse. Veuillez importer une image plus légère.',
      'The selected photo is too large. Please upload a smaller image.',
    );
  }
  try {
    await updateDoc(doc(db, 'profiles', profileId), {
      photoUrl: trimmed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function autoVerifyProfile(params: {
  profile: PublicProfile;
  isEmailVerified: boolean;
  skillsCount: number;
  experiencesCount: number;
  educationsCount: number;
  projectsCount: number;
  skillNames?: string[];
}) {
  const { profile, isEmailVerified, skillsCount, experiencesCount, educationsCount, projectsCount, skillNames } = params;
  const mergedSkills = skillNames && skillNames.length > 0 ? skillNames.slice(0, 40) : profile.skillsList || [];
  const profileForEval: PublicProfile = {
    ...profile,
    skillsList: mergedSkills,
  };

  const evaluation = evaluateProfileVerificationEligibility({
    profile: profileForEval,
    isEmailVerified,
    skillsCount,
    experiencesCount,
    educationsCount,
    projectsCount,
  });

  if (!evaluation.eligible) {
    throw new ValidationException(
      'Votre profil ne remplit pas encore tous les critères requis pour la vérification automatique.',
      'Your profile does not meet all criteria required for automatic verification yet.',
    );
  }

  const requestId = generateId('ver');
  const notificationId = generateId('notif');
  const batch = writeBatch(db);

  batch.update(doc(db, 'profiles', profile.profileId), {
    verified: true,
    completionScore: evaluation.computedScore,
    skillsList: mergedSkills,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'verificationRequests', requestId), {
    requestId,
    ownerUid: profile.ownerUid,
    targetType: 'profile',
    targetId: profile.profileId,
    targetName: profile.displayName.slice(0, 140),
    notes: `Vérification automatique validée (${evaluation.passedCount}/${evaluation.totalCount} critères · score ${evaluation.computedScore}%)`,
    status: 'approved',
    reviewedBy: 'auto_verifier',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', notificationId), {
    notificationId,
    recipientUid: profile.ownerUid,
    type: 'verification_approved',
    title: 'Profil vérifié Impact Connect',
    message: `Félicitations ! Votre profil ${profile.displayName} a satisfait toutes les conditions et obtenu le badge vérifié.`,
    read: false,
    link: `/profile/${profile.profileId}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { evaluation, requestId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${profile.profileId}`);
  }
}

// Profile Sub-Collections
export async function fetchProfileSkills(profileId: string, ownerUid?: string): Promise<ProfileSkill[]> {
  const path = 'profileSkills';
  try {
    const constraints = ownerUid
      ? [where('profileId', '==', profileId), where('ownerUid', '==', ownerUid)]
      : [where('profileId', '==', profileId), where('visibility', '==', 'public')];
    const snap = await getDocs(query(collection(db, 'profileSkills'), ...constraints, limit(40)));
    return snap.docs.map((d) => d.data() as ProfileSkill);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertProfileSkill(
  recordId: string,
  data: Omit<ProfileSkill, 'recordId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `profileSkills/${recordId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'profileSkills', recordId), {
        ...data,
        recordId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { profileId: _p, ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'profileSkills', recordId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteProfileSkill(recordId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'profileSkills', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `profileSkills/${recordId}`);
  }
}

export async function fetchExperiences(profileId: string, ownerUid?: string): Promise<ExperienceItem[]> {
  const path = 'experiences';
  try {
    const constraints = ownerUid
      ? [where('profileId', '==', profileId), where('ownerUid', '==', ownerUid)]
      : [where('profileId', '==', profileId), where('visibility', '==', 'public')];
    const snap = await getDocs(query(collection(db, 'experiences'), ...constraints, limit(30)));
    return snap.docs.map((d) => d.data() as ExperienceItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertExperience(
  experienceId: string,
  data: Omit<ExperienceItem, 'experienceId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `experiences/${experienceId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'experiences', experienceId), {
        ...data,
        experienceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { profileId: _p, ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'experiences', experienceId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteExperience(experienceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'experiences', experienceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `experiences/${experienceId}`);
  }
}

export async function fetchEducations(profileId: string, ownerUid?: string): Promise<EducationItem[]> {
  const path = 'educations';
  try {
    const constraints = ownerUid
      ? [where('profileId', '==', profileId), where('ownerUid', '==', ownerUid)]
      : [where('profileId', '==', profileId), where('visibility', '==', 'public')];
    const snap = await getDocs(query(collection(db, 'educations'), ...constraints, limit(20)));
    return snap.docs.map((d) => d.data() as EducationItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertEducation(
  educationId: string,
  data: Omit<EducationItem, 'educationId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `educations/${educationId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'educations', educationId), {
        ...data,
        educationId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { profileId: _p, ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'educations', educationId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteEducation(educationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'educations', educationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `educations/${educationId}`);
  }
}

export async function fetchCertifications(profileId: string, ownerUid?: string): Promise<CertificationItem[]> {
  const path = 'certifications';
  try {
    const constraints = ownerUid
      ? [where('profileId', '==', profileId), where('ownerUid', '==', ownerUid)]
      : [where('profileId', '==', profileId), where('visibility', '==', 'public')];
    const snap = await getDocs(query(collection(db, 'certifications'), ...constraints, limit(20)));
    return snap.docs.map((d) => d.data() as CertificationItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCertification(
  certificationId: string,
  data: Omit<CertificationItem, 'certificationId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `certifications/${certificationId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'certifications', certificationId), {
        ...data,
        certificationId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { profileId: _p, ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'certifications', certificationId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCertification(certificationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'certifications', certificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `certifications/${certificationId}`);
  }
}

// Portfolio Projects
export async function fetchPublicProjects(maxResults = 40): Promise<PortfolioProject[]> {
  try {
    const q = query(
      collection(db, 'projects'),
      where('visibility', '==', 'public'),
      where('status', '==', 'published'),
      limit(maxResults),
    );
    const snap = await getDocs(q);
    return filterPublicProjects(snap.docs.map((d) => d.data() as PortfolioProject));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }
}

export async function fetchMyProjects(uid: string): Promise<PortfolioProject[]> {
  try {
    const snap = await getDocs(query(collection(db, 'projects'), where('ownerUid', '==', uid), limit(30)));
    return filterPersonalProjects(snap.docs.map((d) => d.data() as PortfolioProject), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }
}

export async function savePortfolioProject(
  projectId: string,
  data: Omit<PortfolioProject, 'projectId' | 'createdAt' | 'updatedAt' | 'viewsCount'>,
  isNew: boolean,
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'projects', projectId), {
        ...data,
        projectId,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'projects', projectId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deletePortfolioProject(projectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${projectId}`);
  }
}

// Services
export async function fetchPublicServices(maxResults = 40): Promise<ServiceOffering[]> {
  try {
    const q = query(
      collection(db, 'services'),
      where('visibility', '==', 'public'),
      where('status', '==', 'published'),
      limit(maxResults),
    );
    const snap = await getDocs(q);
    return filterPublicServices(snap.docs.map((d) => d.data() as ServiceOffering));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'services');
  }
}

export async function fetchMyServices(uid: string): Promise<ServiceOffering[]> {
  try {
    const snap = await getDocs(query(collection(db, 'services'), where('ownerUid', '==', uid), limit(30)));
    return filterPersonalServices(snap.docs.map((d) => d.data() as ServiceOffering), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'services');
  }
}

export async function saveServiceOffering(
  serviceId: string,
  data: Omit<ServiceOffering, 'serviceId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `services/${serviceId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'services', serviceId), {
        ...data,
        serviceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'services', serviceId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteServiceOffering(serviceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'services', serviceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `services/${serviceId}`);
  }
}

// Saved Profiles
export async function fetchSavedProfileIds(uid: string): Promise<string[]> {
  try {
    const snap = await getDocs(query(collection(db, 'savedProfiles'), where('ownerUid', '==', uid), limit(100)));
    return snap.docs.map((d) => (d.data() as { profileId: string }).profileId);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'savedProfiles');
  }
}

export async function toggleSavedProfile(uid: string, profileId: string, currentlySaved: boolean): Promise<boolean> {
  const recordId = `${uid}_${profileId}`;
  const path = `savedProfiles/${recordId}`;
  try {
    if (currentlySaved) {
      await deleteDoc(doc(db, 'savedProfiles', recordId));
      return false;
    } else {
      await setDoc(doc(db, 'savedProfiles', recordId), {
        recordId,
        ownerUid: uid,
        profileId,
        createdAt: serverTimestamp(),
      });
      return true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Storage Uploads
let storageUnavailableForSession = false;

export function resetStorageAvailabilityCache(): void {
  storageUnavailableForSession = false;
}

function isPermanentStorageFailure(err: unknown): boolean {
  const raw =
    err && typeof err === 'object'
      ? `${String((err as { code?: unknown }).code || '')} ${String((err as { message?: unknown }).message || '')}`.toLowerCase()
      : String(err || '').toLowerCase();
  return (
    raw.includes('storage/bucket-not-found') ||
    raw.includes('storage/project-not-found') ||
    raw.includes('storage/unauthorized') ||
    raw.includes('storage/unauthenticated') ||
    raw.includes('storage/retry-limit-exceeded') ||
    raw.includes('storage/unknown') ||
    raw.includes('media_processing_failed') ||
    raw.includes('cors') ||
    raw.includes('network')
  );
}

async function withUploadTimeout<T>(promise: Promise<T>, ms = 2500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(
        new MediaUploadException(
          'MEDIA_PROCESSING_FAILED',
          'Le service de stockage est momentanément indisponible.',
          'Storage service is temporarily unavailable.',
        ),
      );
    }, ms);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

async function dataUrlToJpegBlob(dataUrl: string, fallbackFile: File): Promise<Blob> {
  try {
    const res = await fetch(dataUrl);
    return await res.blob();
  } catch {
    return compressImageFile(fallbackFile, 960, 0.82);
  }
}

async function uploadImageWithFallback(
  storagePath: string,
  file: File,
  maxDimension: number,
  maxDataUrlLength: number,
): Promise<string> {
  if (file.size > 25 * 1024 * 1024) {
    throw new MediaUploadException(
      'MEDIA_FILE_TOO_LARGE',
      'Le fichier image dépasse la taille maximale autorisée (25 Mo).',
      'Image file exceeds the maximum allowed size (25 MB).',
    );
  }
  if (!isRasterImageFile(file)) {
    throw new MediaUploadException(
      'UNSUPPORTED_MEDIA_TYPE',
      'Format non pris en charge. Utilisez JPG, PNG, WebP ou GIF.',
      'Unsupported file format. Please use JPG, PNG, WebP, or GIF.',
    );
  }

  let inlineDataUrl: string;
  try {
    inlineDataUrl = await compressImageToDataUrl(file, {
      maxDimension,
      initialQuality: 0.84,
      maxDataUrlLength,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNSUPPORTED_IMAGE_FILE') {
      throw new MediaUploadException(
        'UNSUPPORTED_MEDIA_TYPE',
        'Format non pris en charge. Utilisez JPG, PNG, WebP ou GIF.',
        'Unsupported file format. Please use JPG, PNG, WebP, or GIF.',
        err,
        err,
      );
    }
    throw new MediaUploadException(
      'MEDIA_PROCESSING_FAILED',
      'Impossible de traiter cette image. Essayez un autre fichier JPG ou PNG.',
      'Unable to process this image. Please try another JPG or PNG file.',
      err,
      err,
    );
  }

  if (storageUnavailableForSession) {
    return inlineDataUrl;
  }

  try {
    const blob = await dataUrlToJpegBlob(inlineDataUrl, file);
    const storageRef = ref(storage, storagePath);
    await withUploadTimeout(uploadBytes(storageRef, blob, { contentType: 'image/jpeg' }), 2500);
    return await withUploadTimeout(getDownloadURL(storageRef), 2500);
  } catch (err) {
    if (isPermanentStorageFailure(err)) {
      storageUnavailableForSession = true;
    }
    // Cloud Storage may not be enabled on Spark plan or offline; return verified compressed JPEG data URL
    return inlineDataUrl;
  }
}

export async function uploadProfileAvatar(uid: string, file: File): Promise<string> {
  return uploadImageWithFallback(
    `users/${uid}/profile/avatar_${Date.now()}.jpg`,
    file,
    480,
    90_000,
  );
}

export async function uploadCompanyLogo(uid: string, file: File): Promise<string> {
  return uploadImageWithFallback(
    `users/${uid}/companies/logo_${Date.now()}.jpg`,
    file,
    480,
    90_000,
  );
}

export async function uploadProjectImage(uid: string, projectId: string, file: File): Promise<string> {
  return uploadImageWithFallback(
    `users/${uid}/portfolio/${projectId}/${generateId('img')}.jpg`,
    file,
    960,
    150_000,
  );
}

const ALLOWED_CV_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

function isSupportedCvFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (ALLOWED_CV_MIME_TYPES.has(mime)) return true;
  return /\.(pdf|docx?)$/i.test(file.name || '');
}

export async function uploadPrivateCv(uid: string, file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) {
    throw new MediaUploadException(
      'MEDIA_FILE_TOO_LARGE',
      'Le fichier dépasse la taille maximale autorisée (10 Mo).',
      'The selected file exceeds the 10 MB limit.',
    );
  }
  if (!isSupportedCvFile(file)) {
    throw new MediaUploadException(
      'UNSUPPORTED_MEDIA_TYPE',
      'Format de CV non pris en charge. Utilisez un fichier PDF, DOC ou DOCX.',
      'Unsupported CV format. Please use a PDF, DOC, or DOCX file.',
    );
  }
  if (storageUnavailableForSession) {
    throw new MediaUploadException(
      'MEDIA_PROCESSING_FAILED',
      'Le stockage de fichiers CV est momentanément indisponible. Retirez le fichier joint pour postuler avec votre profil complet.',
      'CV file storage is temporarily unavailable. Remove the attached file to apply using your complete profile.',
    );
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'cv.pdf';
  const path = `users/${uid}/documents/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, path);
  try {
    await withUploadTimeout(
      uploadBytes(storageRef, file, { contentType: file.type || 'application/pdf' }),
      5000,
    );
    const downloadUrl = await withUploadTimeout(getDownloadURL(storageRef), 3000);
    return downloadUrl.length <= 500 ? downloadUrl : path;
  } catch (err) {
    if (isPermanentStorageFailure(err)) {
      storageUnavailableForSession = true;
    }
    throw new MediaUploadException(
      'MEDIA_PROCESSING_FAILED',
      'Impossible d’importer le CV pour le moment. Retirez la pièce jointe pour postuler directement avec votre profil.',
      'Unable to upload your CV right now. Remove the attachment to apply directly with your profile.',
      err,
      err,
    );
  }
}
