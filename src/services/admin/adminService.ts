import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import type {
  UserAccount,
  PublicProfile,
  Company,
  JobListing,
  PortfolioProject,
  CategoryItem,
  SkillTaxonomyItem,
  ModerationReport,
  VerificationRequest,
  AuditLog,
} from '../../types/domain';
import { generateId } from '../../utils/helpers';
import {
  CATALOG_SYSTEM_UID,
  STARTER_COMPANY_IDS,
  STARTER_JOB_IDS,
  STARTER_PROFILE_IDS,
  STARTER_PROJECT_IDS,
  STARTER_SERVICE_IDS,
  filterPublicCompanies,
  filterPublicJobs,
  filterPublicProfiles,
  filterPublicProjects,
  isFictionalCompany,
  isFictionalJob,
  isFictionalProfile,
  isFictionalProject,
} from '../../utils/starterCatalogIds';
import { createNotification } from '../jobs/jobService';

export async function recordAuditLog(params: {
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const logId = generateId('audit');
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      actorUid: params.actorUid,
      action: params.action.slice(0, 120),
      targetType: params.targetType.slice(0, 80),
      targetId: params.targetId.slice(0, 128),
      summary: params.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${logId}`);
  }
}

export async function fetchAdminOverviewData() {
  try {
    const [usersSnap, profilesSnap, companiesSnap, jobsSnap, projectsSnap, reportsSnap, verifSnap, logsSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'profiles'), limit(100))),
        getDocs(query(collection(db, 'companies'), limit(100))),
        getDocs(query(collection(db, 'jobs'), limit(100))),
        getDocs(query(collection(db, 'projects'), limit(100))),
        getDocs(query(collection(db, 'reports'), limit(100))),
        getDocs(query(collection(db, 'verificationRequests'), limit(100))),
        getDocs(query(collection(db, 'auditLogs'), limit(60))),
      ]);

    const rawProfiles = profilesSnap.docs.map((d) => d.data() as PublicProfile);
    const rawCompanies = companiesSnap.docs.map((d) => d.data() as Company);
    const rawJobs = jobsSnap.docs.map((d) => d.data() as JobListing);
    const rawProjects = projectsSnap.docs.map((d) => d.data() as PortfolioProject);

    const profiles = filterPublicProfiles(rawProfiles);
    const companies = filterPublicCompanies(rawCompanies);
    const jobs = filterPublicJobs(rawJobs);
    const projects = filterPublicProjects(rawProjects);

    const legacyFictionalCount =
      rawProfiles.filter(isFictionalProfile).length +
      rawCompanies.filter(isFictionalCompany).length +
      rawJobs.filter(isFictionalJob).length +
      rawProjects.filter(isFictionalProject).length;

    return {
      users: usersSnap.docs.map((d) => d.data() as UserAccount),
      profiles,
      companies,
      jobs,
      projects,
      reports: reportsSnap.docs.map((d) => d.data() as ModerationReport),
      verificationRequests: verifSnap.docs.map((d) => d.data() as VerificationRequest),
      auditLogs: logsSnap.docs.map((d) => d.data() as AuditLog),
      legacyFictionalCount,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_overview');
  }
}

export async function adminSetAccountStatus(
  actorUid: string,
  targetUid: string,
  nextStatus: 'active' | 'suspended',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      accountStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: nextStatus === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
      targetType: 'user',
      targetId: targetUid,
      summary: `Statut du compte modifié en ${nextStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminModerateEntity(
  actorUid: string,
  collectionName: 'profiles' | 'companies' | 'jobs' | 'projects',
  targetId: string,
  nextStatus: 'published' | 'flagged' | 'suspended' | 'closed',
): Promise<void> {
  try {
    await updateDoc(doc(db, collectionName, targetId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: `MODERATE_${collectionName.toUpperCase()}`,
      targetType: collectionName,
      targetId,
      summary: `Statut modifié en ${nextStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${targetId}`);
  }
}

export async function adminVerifyUser(params: {
  actorUid: string;
  user: UserAccount;
  verified: boolean;
  profileIds?: string[];
  companyIds?: string[];
  pendingVerificationRequests?: VerificationRequest[];
}): Promise<void> {
  const { actorUid, user, verified, profileIds, companyIds, pendingVerificationRequests } = params;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      adminVerified: verified,
      updatedAt: serverTimestamp(),
    });

    if (verified) {
      const targetProfileIds =
        profileIds ??
        (
          await getDocs(query(collection(db, 'profiles'), where('ownerUid', '==', user.uid), limit(20))).catch(
            () => null,
          )
        )?.docs.map((d) => d.id) ??
        [];

      const targetCompanyIds =
        companyIds ??
        (
          await getDocs(query(collection(db, 'companies'), where('ownerUid', '==', user.uid), limit(20))).catch(
            () => null,
          )
        )?.docs.map((d) => d.id) ??
        [];

      await Promise.all([
        ...targetProfileIds.map((pid) =>
          updateDoc(doc(db, 'profiles', pid), {
            verified: true,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined),
        ),
        ...targetCompanyIds.map((cid) =>
          updateDoc(doc(db, 'companies', cid), {
            verified: true,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined),
        ),
        ...(pendingVerificationRequests || [])
          .filter((req) => req.ownerUid === user.uid && req.status === 'pending')
          .map((req) =>
            updateDoc(doc(db, 'verificationRequests', req.requestId), {
              status: 'approved',
              reviewedBy: actorUid,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined),
          ),
      ]);

      await createNotification({
        recipientUid: user.uid,
        type: 'verification_approved',
        title: 'Compte vérifié par l’administrateur',
        message:
          'Votre compte a été vérifié par le Super Admin Impact Connect. Vous pouvez envoyer et recevoir des messages directement.',
        link: '/messages',
      }).catch(() => undefined);
    }

    await recordAuditLog({
      actorUid,
      action: verified ? 'VERIFY_USER' : 'UNVERIFY_USER',
      targetType: 'user',
      targetId: user.uid,
      summary: verified
        ? `Compte utilisateur vérifié manuellement (${user.email})`
        : `Vérification manuelle retirée (${user.email})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function adminReviewVerification(
  actorUid: string,
  req: VerificationRequest,
  decision: 'approved' | 'rejected',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'verificationRequests', req.requestId), {
      status: decision,
      reviewedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    if (decision === 'approved') {
      const targetCol = req.targetType === 'profile' ? 'profiles' : 'companies';
      await Promise.all([
        updateDoc(doc(db, targetCol, req.targetId), {
          verified: true,
          updatedAt: serverTimestamp(),
        }),
        updateDoc(doc(db, 'users', req.ownerUid), {
          adminVerified: true,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined),
      ]);
    }
    await createNotification({
      recipientUid: req.ownerUid,
      type: decision === 'approved' ? 'verification_approved' : 'verification_rejected',
      title: decision === 'approved' ? 'Vérification approuvée' : 'Vérification refusée',
      message:
        decision === 'approved'
          ? `Le badge vérifié a été activé pour ${req.targetName}.`
          : `Votre demande de vérification pour ${req.targetName} nécessite des informations complémentaires.`,
    });
    await recordAuditLog({
      actorUid,
      action: `VERIFICATION_${decision.toUpperCase()}`,
      targetType: req.targetType,
      targetId: req.targetId,
      summary: `${req.targetName} : ${decision}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `verificationRequests/${req.requestId}`);
  }
}

export async function adminResolveReport(
  actorUid: string,
  reportId: string,
  status: 'reviewed' | 'resolved' | 'dismissed',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: 'RESOLVE_REPORT',
      targetType: 'report',
      targetId: reportId,
      summary: `Signalement marqué ${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function fetchCategories(): Promise<CategoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), where('active', '==', true), limit(50)));
    return snap.docs.map((d) => d.data() as CategoryItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function fetchSkillTaxonomy(): Promise<SkillTaxonomyItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'skills'), where('active', '==', true), limit(100)));
    return snap.docs.map((d) => d.data() as SkillTaxonomyItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'skills');
  }
}

export async function adminCreateCategory(actorUid: string, nameFr: string, nameEn: string): Promise<void> {
  const categoryId = generateId('cat');
  const slug = nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  try {
    await setDoc(doc(db, 'categories', categoryId), {
      categoryId,
      nameFr: nameFr.slice(0, 100),
      nameEn: nameEn.slice(0, 100),
      slug: slug.slice(0, 100),
      active: true,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: 'CREATE_CATEGORY',
      targetType: 'category',
      targetId: categoryId,
      summary: `Catégorie ajoutée : ${nameFr} / ${nameEn}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${categoryId}`);
  }
}

export async function adminCreateSkillTaxonomy(actorUid: string, name: string, category: string): Promise<void> {
  const skillId = generateId('sk');
  try {
    await setDoc(doc(db, 'skills', skillId), {
      skillId,
      name: name.slice(0, 80),
      category: category.slice(0, 80),
      active: true,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: 'CREATE_SKILL_TAXONOMY',
      targetType: 'skill',
      targetId: skillId,
      summary: `Compétence ajoutée : ${name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `skills/${skillId}`);
  }
}

export async function adminDeleteCategory(categoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function submitReport(params: {
  reporterUid: string;
  targetType: ModerationReport['targetType'];
  targetId: string;
  reason: string;
  details?: string;
}): Promise<void> {
  const reportId = generateId('rep');
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reportId,
      reporterUid: params.reporterUid,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason.slice(0, 160),
      details: (params.details || '').slice(0, 1500),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }
}

export async function submitContactMessage(params: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const messageId = generateId('msg');
  try {
    await setDoc(doc(db, 'contactMessages', messageId), {
      messageId,
      name: params.name.slice(0, 120),
      email: params.email.slice(0, 160),
      subject: params.subject.slice(0, 160),
      message: params.message.slice(0, 3000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contactMessages/${messageId}`);
  }
}

export async function adminPurgeFictionalCatalogData(actorUid: string): Promise<number> {
  const targetsByCollection: Array<{ col: string; ids: string[]; ownerField: 'ownerUid' | 'companyOwnerUid' }> = [
    { col: 'profiles', ids: Array.from(STARTER_PROFILE_IDS), ownerField: 'ownerUid' },
    { col: 'companies', ids: Array.from(STARTER_COMPANY_IDS), ownerField: 'ownerUid' },
    {
      col: 'companyMembers',
      ids: Array.from(STARTER_COMPANY_IDS).map((cid) => `${cid}_${CATALOG_SYSTEM_UID}`),
      ownerField: 'companyOwnerUid',
    },
    { col: 'projects', ids: Array.from(STARTER_PROJECT_IDS), ownerField: 'ownerUid' },
    { col: 'services', ids: Array.from(STARTER_SERVICE_IDS), ownerField: 'ownerUid' },
    { col: 'jobs', ids: Array.from(STARTER_JOB_IDS), ownerField: 'ownerUid' },
  ];

  const deletedPaths = new Set<string>();

  for (const target of targetsByCollection) {
    // 1. Delete known seeded document IDs directly
    for (const id of target.ids) {
      const path = `${target.col}/${id}`;
      try {
        await deleteDoc(doc(db, target.col, id));
        deletedPaths.add(path);
      } catch {
        // Ignore missing docs or non-existent references
      }
    }

    // 2. Also query any documents authored under CATALOG_SYSTEM_UID
    try {
      const snap = await getDocs(
        query(collection(db, target.col), where(target.ownerField, '==', CATALOG_SYSTEM_UID), limit(100)),
      );
      for (const docSnap of snap.docs) {
        const path = `${target.col}/${docSnap.id}`;
        if (!deletedPaths.has(path)) {
          await deleteDoc(doc(db, target.col, docSnap.id));
          deletedPaths.add(path);
        }
      }
    } catch {
      // Non-bootstrap admin may not have cross-owner list access; direct ID deletions above still apply
    }
  }

  if (deletedPaths.size > 0) {
    await recordAuditLog({
      actorUid,
      action: 'PURGE_FICTIONAL_CATALOG',
      targetType: 'platform',
      targetId: 'catalog',
      summary: `Suppression des données fictives de démonstration (${deletedPaths.size} documents vérifiés).`,
    });
  }

  return deletedPaths.size;
}
