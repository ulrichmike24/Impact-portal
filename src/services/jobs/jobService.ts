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
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import type { JobListing, JobApplication, ApplicationStatus, NotificationItem } from '../../types/domain';
import { generateId } from '../../utils/helpers';
import {
  filterCompanyApplicationsForOwner,
  filterOwnerNotifications,
  filterPersonalJobs,
  filterPublicJobs,
  isFictionalJob,
} from '../../utils/starterCatalogIds';
import { ConflictException, isAppException } from '../../utils/exceptions';

export async function fetchPublishedJobs(filters?: {
  country?: string;
  workMode?: string;
  employmentType?: string;
  maxResults?: number;
}): Promise<JobListing[]> {
  try {
    const constraints = [where('status', '==', 'published')];
    if (filters?.country) constraints.push(where('country', '==', filters.country));
    if (filters?.workMode) constraints.push(where('workMode', '==', filters.workMode));
    const snap = await getDocs(
      query(collection(db, 'jobs'), ...constraints, limit(filters?.maxResults ?? 60)),
    );
    let items = filterPublicJobs(snap.docs.map((d) => d.data() as JobListing));
    if (filters?.employmentType) {
      items = items.filter((j) => j.employmentType === filters.employmentType);
    }
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'jobs');
  }
}

export async function fetchCompanyJobs(ownerUid: string): Promise<JobListing[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'jobs'), where('ownerUid', '==', ownerUid), limit(50)),
    );
    return filterPersonalJobs(snap.docs.map((d) => d.data() as JobListing), ownerUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'jobs');
  }
}

export async function fetchJobById(jobId: string): Promise<JobListing | null> {
  try {
    const snap = await getDoc(doc(db, 'jobs', jobId));
    if (!snap.exists()) return null;
    const data = snap.data() as JobListing;
    return isFictionalJob(data) ? null : data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `jobs/${jobId}`);
  }
}

export async function saveJobListing(
  jobId: string,
  data: Omit<JobListing, 'jobId' | 'createdAt' | 'updatedAt' | 'viewsCount' | 'applicationsCount'>,
  isNew: boolean,
): Promise<void> {
  const path = `jobs/${jobId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'jobs', jobId), {
        ...data,
        jobId,
        viewsCount: 0,
        applicationsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerUid: _o, companyId: _c, ...updatable } = data;
      await updateDoc(doc(db, 'jobs', jobId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteJobListing(jobId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'jobs', jobId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `jobs/${jobId}`);
  }
}

// Applications
export async function submitJobApplication(params: {
  job: JobListing;
  companyOwnerUid: string;
  applicantUid: string;
  profileId: string;
  applicantName: string;
  coverLetter: string;
  cvUrl?: string;
}): Promise<string> {
  const applicationId = `${params.job.jobId}_${params.applicantUid}`;
  const path = `applications/${applicationId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'applications', applicationId));
    if (existingSnap.exists()) {
      throw new ConflictException(
        'DUPLICATE_APPLICATION',
        'Vous avez déjà postulé à cette offre.',
        'You have already applied to this opportunity.',
      );
    }
    await setDoc(doc(db, 'applications', applicationId), {
      applicationId,
      jobId: params.job.jobId,
      companyId: params.job.companyId,
      companyOwnerUid: params.companyOwnerUid,
      applicantUid: params.applicantUid,
      profileId: params.profileId,
      applicantName: params.applicantName.slice(0, 120),
      jobTitle: params.job.title.slice(0, 160),
      companyName: params.job.companyName.slice(0, 140),
      coverLetter: params.coverLetter.slice(0, 4000),
      cvUrl: (params.cvUrl || '').slice(0, 500),
      status: 'received',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Notify company owner
    await createNotification({
      recipientUid: params.companyOwnerUid,
      type: 'application_received',
      title: `Nouvelle candidature : ${params.job.title}`.slice(0, 160),
      message: `${params.applicantName} a postulé pour ${params.job.title} chez ${params.job.companyName}.`.slice(0, 600),
      link: '/dashboard/company/applications',
    });

    return applicationId;
  } catch (error) {
    if (isAppException(error)) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMyApplications(applicantUid: string): Promise<JobApplication[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'applications'), where('applicantUid', '==', applicantUid), limit(50)),
    );
    return snap.docs
      .map((d) => d.data() as JobApplication)
      .filter((app) => app.applicantUid === applicantUid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export async function fetchCompanyApplications(companyOwnerUid: string): Promise<JobApplication[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'applications'), where('companyOwnerUid', '==', companyOwnerUid), limit(100)),
    );
    return filterCompanyApplicationsForOwner(
      snap.docs.map((d) => d.data() as JobApplication),
      companyOwnerUid,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'applications');
  }
}

export async function updateApplicationStatus(
  application: JobApplication,
  nextStatus: ApplicationStatus,
): Promise<void> {
  const path = `applications/${application.applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', application.applicationId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    if (nextStatus !== 'withdrawn') {
      await createNotification({
        recipientUid: application.applicantUid,
        type: 'application_status',
        title: `Mise à jour candidature : ${application.jobTitle}`.slice(0, 160),
        message: `Votre candidature chez ${application.companyName} est maintenant : ${nextStatus}.`.slice(0, 600),
        link: '/dashboard/applications',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateApplicationRecruiterNotes(
  applicationId: string,
  recruiterNotes: string,
): Promise<void> {
  const path = `applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'applications', applicationId), {
      recruiterNotes: recruiterNotes.trim().slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Saved Jobs
export async function fetchSavedJobIds(uid: string): Promise<string[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'savedJobs'), where('ownerUid', '==', uid), limit(100)),
    );
    return snap.docs.map((d) => (d.data() as { jobId: string }).jobId);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'savedJobs');
  }
}

export async function toggleSavedJob(uid: string, jobId: string, currentlySaved: boolean): Promise<boolean> {
  const recordId = `${uid}_${jobId}`;
  try {
    if (currentlySaved) {
      await deleteDoc(doc(db, 'savedJobs', recordId));
      return false;
    } else {
      await setDoc(doc(db, 'savedJobs', recordId), {
        recordId,
        ownerUid: uid,
        jobId,
        createdAt: serverTimestamp(),
      });
      return true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `savedJobs/${recordId}`);
  }
}

// Notifications
export async function createNotification(params: {
  recipientUid: string;
  type: NotificationItem['type'];
  title: string;
  message: string;
  link?: string;
}): Promise<void> {
  const notificationId = generateId('notif');
  try {
    await setDoc(doc(db, 'notifications', notificationId), {
      notificationId,
      recipientUid: params.recipientUid,
      type: params.type,
      title: params.title.slice(0, 160),
      message: params.message.slice(0, 600),
      read: false,
      link: (params.link || '/dashboard/notifications').slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${notificationId}`);
  }
}

export async function fetchMyNotifications(uid: string): Promise<NotificationItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('recipientUid', '==', uid), limit(50)),
    );
    return filterOwnerNotifications(snap.docs.map((d) => d.data() as NotificationItem), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}
