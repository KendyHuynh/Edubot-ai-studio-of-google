import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ActivityLog,
  AnswerSubmission,
  AssessmentSessionAttempt,
  ClassRoom,
  LearnerDirectoryConfig,
  LearnerDirectorySchool,
  LearnerProfile,
  Lesson,
  LiveQuizSession,
  PublicLearnerHonorEntry,
  PushNotification,
  Question,
  TeacherAward,
} from '../shared/types';
import { buildClassTabletProgressSummary } from '../shared/scoring';
import { sanitizeLearnerDirectorySchools } from '../shared/learnerStoreOps';
import {
  decodeLiveSessionFromPublicDoc,
  encodeLiveSessionForPublicDoc,
  getLiveSessionDocId,
  isLiveSessionScopedSubmission,
} from '../shared/liveSession';
import {
  computeOverallLevel,
  dedupePublicLearnerHonorEntries,
  resolveHonorLevelFromWire,
  sanitizeMasteryForFirestore,
} from '../shared/assessmentEngine';
import {
  computePrestigeAndBadges,
  packProgressionIntoMastery,
  unpackProgressionFromRawMastery,
} from '../shared/assessmentProgression';
import {
  computeEarnedLevelBadges,
  getUnlockedAvatarIds,
  resolveProfileAvatar3D,
} from '../shared/avatar3dCatalog';
import {
  hasStrippedAnswers,
  recoverMissingCorrectAnswers,
} from './answerRecovery';
import {
  DEFAULT_PUBLIC_WORKSPACE_ID,
  LEGACY_FALLBACK_WORKSPACE_ID,
  dedupeById,
  isDemoSeedArtifactId,
  isDemoSeedClass,
  mergeLatestSubmissions,
  mergeSubmissionActivityLogs,
  normalizeClassCode,
  resolveCandidateWorkspaceIds,
  sanitizeLessonFieldsForFirestore,
  toFirestoreDocId,
} from './firestoreHelpers';
import type { PublicWorkspaceSnapshot } from './publicFirestoreRest';
import {
  formatFirestoreQuotaErrorMessage,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  markFirestoreQuotaExceeded,
} from './firestoreQuotaGuard';
import { app, auth } from './googleDrive';

export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);

function isActiveOwner(ownerUid: string): boolean {
  const current = auth.currentUser;
  return Boolean(current && current.uid === ownerUid && current.emailVerified);
}

function isSignedInVerified(): boolean {
  const current = auth.currentUser;
  return Boolean(current && current.emailVerified);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  if (isFirestoreQuotaError(error)) {
    markFirestoreQuotaExceeded();
    console.warn(`Firestore daily quota reached during ${operationType} (${path ?? 'unknown'}).`);
    throw new Error(formatFirestoreQuotaErrorMessage('vi'));
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.toLowerCase().includes('the client is offline')
    ) {
      console.error(
        'Please check your Firebase configuration: Firestore client is offline.',
      );
      return false;
    }
    return true;
  }
}

export async function syncUserProfileToFirestore(user: User): Promise<void> {
  if (!isActiveOwner(user.uid)) return;
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!isActiveOwner(user.uid)) return;
    const displayName = (user.displayName || user.email || 'Giáo viên').slice(0, 120);
    const email = (user.email || '').slice(0, 200);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        role: 'teacher',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (!isActiveOwner(user.uid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveClassToFirestore(
  cls: ClassRoom,
  ownerUid: string,
): Promise<void> {
  if (!isActiveOwner(ownerUid)) return;
  const docId = toFirestoreDocId(cls.id, 64);
  const path = `classes/${docId}`;
  try {
    const ref = doc(db, 'classes', docId);
    const snap = await getDoc(ref);
    if (!isActiveOwner(ownerUid)) return;
    const mutable = {
      name: (cls.name || docId).slice(0, 160),
      grade: (cls.grade || 'Khối 5').slice(0, 60),
      teacherName: (cls.teacherName || 'Giáo viên').slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        id: docId,
        ownerUid,
        ...mutable,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (error) {
    if (!isActiveOwner(ownerUid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteClassFromFirestore(classId: string): Promise<void> {
  if (!isSignedInVerified()) return;
  const docId = toFirestoreDocId(classId, 64);
  const path = `classes/${docId}`;
  try {
    await deleteDoc(doc(db, 'classes', docId));
  } catch (error) {
    if (!isSignedInVerified()) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveLessonToFirestore(
  lesson: Lesson,
  ownerUid: string,
): Promise<void> {
  if (!isActiveOwner(ownerUid)) return;
  const docId = toFirestoreDocId(lesson.id, 80);
  const path = `lessons/${docId}`;
  try {
    const ref = doc(db, 'lessons', docId);
    const snap = await getDoc(ref);
    if (!isActiveOwner(ownerUid)) return;
    const existingLesson: Lesson[] = snap.exists()
      ? [
          {
            ...lesson,
            id: docId,
            questions: Array.isArray(snap.data()?.questions)
              ? (snap.data().questions as Question[])
              : [],
          },
        ]
      : [];
    const [healedLesson] = recoverMissingCorrectAnswers([lesson], existingLesson);
    // Hard anti-wipe guard: never overwrite an existing Firestore lesson with student-stripped blank answers
    if (snap.exists() && hasStrippedAnswers([healedLesson])) {
      return;
    }
    const mutable = sanitizeLessonFieldsForFirestore(healedLesson, docId);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: docId,
        ownerUid,
        ...mutable,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...mutable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (!isActiveOwner(ownerUid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLessonFromFirestore(lessonId: string): Promise<void> {
  if (!isSignedInVerified()) return;
  const docId = toFirestoreDocId(lessonId, 80);
  const path = `lessons/${docId}`;
  try {
    await deleteDoc(doc(db, 'lessons', docId));
  } catch (error) {
    if (!isSignedInVerified()) return;
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSubmissionToFirestore(
  sub: AnswerSubmission,
  ownerUid: string,
): Promise<void> {
  if (!isActiveOwner(ownerUid)) return;
  const docId = toFirestoreDocId(sub.id, 80);
  const path = `submissions/${docId}`;
  try {
    const ref = doc(db, 'submissions', docId);
    const snap = await getDoc(ref);
    if (!isActiveOwner(ownerUid)) return;
    const mutable = {
      userAnswer: (sub.userAnswer ?? '').slice(0, 1000),
      isCorrect: Boolean(sub.isCorrect),
      basePoints: Math.max(0, Math.min(1000, Math.round(sub.basePoints))),
      speedBonus: Math.max(0, Math.min(1000, Math.round(sub.speedBonus))),
      totalPoints: Math.max(0, Math.min(2000, Math.round(sub.totalPoints))),
      elapsedMs: Math.max(0, Math.round(sub.elapsedMs)),
      submittedAt: (sub.submittedAt || new Date().toISOString()).slice(0, 64),
      feedbackText: (sub.feedbackText ?? '').slice(0, 500),
      explanation: (sub.explanation ?? '').slice(0, 1200),
      syncedFromOffline: Boolean(sub.syncedFromOffline),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        id: docId,
        ownerUid,
        classId: (sub.classId || '').slice(0, 64),
        groupId: (sub.groupId || 'May-01').slice(0, 120),
        tabletNumber: Math.max(1, Math.min(10, Math.round(sub.tabletNumber || 1))),
        groupName: (sub.groupName || 'Nhóm 1').slice(0, 80),
        lessonId: toFirestoreDocId(sub.lessonId || 'lesson', 80),
        lessonTitle: (sub.lessonTitle || 'Bài học').slice(0, 240),
        questionId: toFirestoreDocId(sub.questionId || 'q1', 80),
        competencyId: (sub.competencyId || '1.1').slice(0, 16),
        competencyIds: (sub.competencyIds ?? [sub.competencyId || '1.1']).slice(0, 10),
        ...mutable,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, mutable);
    }
  } catch (error) {
    if (!isActiveOwner(ownerUid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Syncs a teacher's manual grade override to both private `submissions` and published
 * `publicWorkspaces/{ws}/submissions` (permitted for admins in firestore.rules).
 */
export async function syncOverriddenSubmissionToCloud(
  sub: AnswerSubmission,
  ownerUid: string,
): Promise<void> {
  if (!isActiveOwner(ownerUid)) return;
  await saveSubmissionToFirestore(sub, ownerUid);
  const docId = toFirestoreDocId(sub.id, 128);
  const targetWorkspaces = Array.from(
    new Set([
      DEFAULT_PUBLIC_WORKSPACE_ID,
      LEGACY_FALLBACK_WORKSPACE_ID,
      defaultShareCodeForUid(ownerUid),
      ...(sub.classId ? [getLiveSessionDocId(sub.classId)] : []),
    ]),
  );
  const mutable = {
    userAnswer: (sub.userAnswer ?? '').slice(0, 1000),
    isCorrect: Boolean(sub.isCorrect),
    basePoints: Math.max(0, Math.min(1000, Math.round(sub.basePoints))),
    speedBonus: Math.max(0, Math.min(1000, Math.round(sub.speedBonus))),
    totalPoints: Math.max(0, Math.min(2000, Math.round(sub.totalPoints))),
    elapsedMs: Math.max(0, Math.min(3600000, Math.round(sub.elapsedMs))),
    submittedAt: (sub.submittedAt || new Date().toISOString()).slice(0, 64),
    feedbackText: (sub.feedbackText ?? '').slice(0, 500),
    explanation: (sub.explanation ?? '').slice(0, 1200),
    syncedFromOffline: Boolean(sub.syncedFromOffline),
  };
  for (const wsId of targetWorkspaces) {
    try {
      const ref = doc(db, 'publicWorkspaces', wsId, 'submissions', docId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, mutable);
      }
    } catch {
      // Non-fatal if doc was not created in this public workspace
    }
  }
}

/**
 * Deletes one or more student submissions from BOTH the teacher's private `submissions`
 * collection AND all published `publicWorkspaces/{ws}/submissions` subcollections so
 * locked student tablets unlock cleanly upon refresh.
 */
export async function deleteSubmissionsFromCloud(
  submissionIds: string[],
  ownerUid: string,
): Promise<{ deletedCount: number; failedCount: number }> {
  if (!isActiveOwner(ownerUid) || submissionIds.length === 0) {
    return { deletedCount: 0, failedCount: 0 };
  }
  const uniqueDocIds = Array.from(
    new Set(submissionIds.map((id) => toFirestoreDocId(id, 128)).filter(Boolean)),
  );
  const targetWorkspaces = Array.from(
    new Set([
      DEFAULT_PUBLIC_WORKSPACE_ID,
      defaultShareCodeForUid(ownerUid),
      LEGACY_FALLBACK_WORKSPACE_ID,
    ]),
  );

  let deletedCount = 0;
  let failedCount = 0;

  for (const docId of uniqueDocIds) {
    let anyDeleted = false;
    let hadError = false;

    try {
      await deleteDoc(doc(db, 'submissions', docId));
      anyDeleted = true;
    } catch {
      hadError = true;
    }

    for (const wsId of targetWorkspaces) {
      try {
        await deleteDoc(doc(db, 'publicWorkspaces', wsId, 'submissions', docId));
        anyDeleted = true;
      } catch {
        // Non-fatal if doc didn't exist in this workspace or non-admin
      }
    }

    // Best-effort cleanup of synthetic submission activity log
    try {
      const logDocId = toFirestoreDocId(`log-sub-${docId}`, 80);
      await deleteDoc(doc(db, 'activityLogs', logDocId));
    } catch {
      // Non-fatal
    }

    if (anyDeleted) deletedCount++;
    else if (hadError) failedCount++;
  }

  return { deletedCount, failedCount };
}

export async function saveNotificationToFirestore(
  notif: PushNotification,
  ownerUid: string,
): Promise<void> {
  if (!isActiveOwner(ownerUid)) return;
  const docId = toFirestoreDocId(notif.id, 80);
  const path = `notifications/${docId}`;
  try {
    const ref = doc(db, 'notifications', docId);
    const snap = await getDoc(ref);
    if (!isActiveOwner(ownerUid)) return;
    if (!snap.exists()) {
      await setDoc(ref, {
        id: docId,
        ownerUid,
        classId: (notif.classId || '').slice(0, 64),
        lessonId: toFirestoreDocId(notif.lessonId || 'lesson', 80),
        title: (notif.title || 'Thông báo').slice(0, 240),
        message: (notif.message || '').slice(0, 1000),
        readByGroupIds: (notif.readByGroupIds ?? []).slice(0, 100),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        readByGroupIds: (notif.readByGroupIds ?? []).slice(0, 100),
      });
    }
  } catch (error) {
    if (!isActiveOwner(ownerUid)) return;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveActivityLogToFirestore(
  log: ActivityLog,
  ownerUid: string,
  knownExists?: boolean,
): Promise<void> {
  if (!isActiveOwner(ownerUid)) return;
  if (knownExists === true) return; // activityLogs are immutable once created
  const docId = toFirestoreDocId(log.id, 80);
  const path = `activityLogs/${docId}`;
  try {
    const ref = doc(db, 'activityLogs', docId);
    let shouldCreate = knownExists === false;
    if (knownExists === undefined) {
      const snap = await getDoc(ref);
      if (!isActiveOwner(ownerUid)) return;
      shouldCreate = !snap.exists();
    }
    if (shouldCreate) {
      if (!isActiveOwner(ownerUid)) return;
      await setDoc(ref, {
        id: docId,
        ownerUid,
        classId: (log.classId || '').slice(0, 64),
        groupId: (log.groupId || 'Hệ thống').slice(0, 120),
        action: (log.action || 'Hoạt động').slice(0, 120),
        detail: (log.detail || '').slice(0, 500),
        ...(log.competencyId ? { competencyId: String(log.competencyId).slice(0, 16) } : {}),
        ...(typeof log.pointsDelta === 'number' && Number.isFinite(log.pointsDelta)
          ? { pointsDelta: Math.round(log.pointsDelta) }
          : {}),
        timestamp: (log.timestamp || new Date().toISOString()).slice(0, 64),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (!isActiveOwner(ownerUid)) return;
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function normalizeTimestampToIso(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function fetchTeacherCloudData(ownerUid: string): Promise<{
  classes: ClassRoom[];
  lessons: Lesson[];
  submissions: AnswerSubmission[];
  notifications: PushNotification[];
  activityLogs: ActivityLog[];
}> {
  if (!isActiveOwner(ownerUid)) {
    return { classes: [], lessons: [], submissions: [], notifications: [], activityLogs: [] };
  }
  try {
    const [clsSnap, lesSnap, subSnap, notifSnap, logSnap] = await Promise.all([
      getDocs(query(collection(db, 'classes'), where('ownerUid', '==', ownerUid))),
      getDocs(query(collection(db, 'lessons'), where('ownerUid', '==', ownerUid))),
      getDocs(query(collection(db, 'submissions'), where('ownerUid', '==', ownerUid))),
      getDocs(query(collection(db, 'notifications'), where('ownerUid', '==', ownerUid))),
      getDocs(query(collection(db, 'activityLogs'), where('ownerUid', '==', ownerUid))),
    ]);

    const classes: ClassRoom[] = clsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        name: String(data.name),
        grade: String(data.grade ?? 'Khối 5'),
        teacherName: String(data.teacherName ?? 'Giáo viên'),
        createdAt: normalizeTimestampToIso(data.createdAt),
      };
    });

    const lessons: Lesson[] = lesSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        title: String(data.title),
        topic: String(data.topic ?? ''),
        sourceFileName: String(data.sourceFileName ?? ''),
        summary: String(data.summary ?? ''),
        assignedClassIds: Array.isArray(data.assignedClassIds) ? data.assignedClassIds : [],
        createdAt: normalizeTimestampToIso(data.createdAt),
        questions: Array.isArray(data.questions) ? data.questions : [],
      };
    });

    const submissions: AnswerSubmission[] = subSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        classId: String(data.classId),
        groupId: String(data.groupId),
        tabletNumber: Number(data.tabletNumber ?? 1),
        groupName: String(data.groupName ?? ''),
        lessonId: String(data.lessonId),
        lessonTitle: String(data.lessonTitle ?? ''),
        questionId: String(data.questionId),
        competencyId: String(data.competencyId ?? '1.1'),
        competencyIds: Array.isArray(data.competencyIds) ? data.competencyIds : undefined,
        userAnswer: String(data.userAnswer ?? ''),
        isCorrect: Boolean(data.isCorrect),
        basePoints: Number(data.basePoints ?? 0),
        speedBonus: Number(data.speedBonus ?? 0),
        totalPoints: Number(data.totalPoints ?? 0),
        elapsedMs: Number(data.elapsedMs ?? 0),
        submittedAt: String(data.submittedAt ?? normalizeTimestampToIso(data.createdAt)),
        feedbackText: String(data.feedbackText ?? ''),
        explanation: String(data.explanation ?? ''),
        syncedFromOffline: Boolean(data.syncedFromOffline),
      };
    });

    const notifications: PushNotification[] = notifSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        classId: String(data.classId),
        lessonId: String(data.lessonId),
        title: String(data.title),
        message: String(data.message),
        createdAt: normalizeTimestampToIso(data.createdAt),
        readByGroupIds: Array.isArray(data.readByGroupIds) ? data.readByGroupIds : [],
      };
    });

    const activityLogs: ActivityLog[] = logSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        classId: String(data.classId),
        groupId: String(data.groupId),
        action: String(data.action),
        detail: String(data.detail),
        competencyId: data.competencyId ? String(data.competencyId) : undefined,
        pointsDelta: typeof data.pointsDelta === 'number' ? data.pointsDelta : undefined,
        timestamp: String(data.timestamp ?? normalizeTimestampToIso(data.createdAt)),
      };
    });

    const shareCode = defaultShareCodeForUid(ownerUid);
    const liveClassDocs = classes
      .filter((c) => Boolean(c?.id) && !isDemoSeedClass(c))
      .slice(0, 20)
      .map((c) => getLiveSessionDocId(c.id));
    const publicSubSources = Array.from(
      new Set([
        DEFAULT_PUBLIC_WORKSPACE_ID,
        LEGACY_FALLBACK_WORKSPACE_ID,
        shareCode,
        ...liveClassDocs,
      ]),
    );
    const publicSubmissions: AnswerSubmission[] = [];
    for (const wsId of publicSubSources) {
      try {
        const pubSnap = await getDocs(
          query(
            collection(db, 'publicWorkspaces', wsId, 'submissions'),
            where('workspaceId', '==', wsId),
            limit(300),
          ),
        );
        for (const d of pubSnap.docs) {
          const data = d.data();
          if (isLiveSessionScopedSubmission({ id: String(data.id ?? '') })) continue;
          publicSubmissions.push({
            id: String(data.id),
            classId: String(data.classId),
            groupId: String(data.groupId),
            tabletNumber: Number(data.tabletNumber ?? 1),
            groupName: String(data.groupName ?? ''),
            lessonId: String(data.lessonId),
            lessonTitle: String(data.lessonTitle ?? ''),
            questionId: String(data.questionId),
            competencyId: String(data.competencyId ?? '1.1'),
            competencyIds: Array.isArray(data.competencyIds) ? data.competencyIds : undefined,
            userAnswer: String(data.userAnswer ?? ''),
            isCorrect: Boolean(data.isCorrect),
            basePoints: Number(data.basePoints ?? 0),
            speedBonus: Number(data.speedBonus ?? 0),
            totalPoints: Number(data.totalPoints ?? 0),
            elapsedMs: Number(data.elapsedMs ?? 0),
            submittedAt: String(data.submittedAt ?? normalizeTimestampToIso(data.createdAt)),
            feedbackText: String(data.feedbackText ?? ''),
            explanation: String(data.explanation ?? ''),
            syncedFromOffline: Boolean(data.syncedFromOffline),
          });
        }
      } catch {
        // Non-fatal if a workspace doc or subcollection doesn't exist yet
      }
    }

    const cleanClasses = dedupeById(classes.filter((c) => !isDemoSeedClass(c)));
    const cleanNotifs = dedupeById(
      notifications.filter((n) => !isDemoSeedArtifactId(n.id)),
    );
    const mergedSubmissions = mergeLatestSubmissions(
      submissions.filter((s) => !isDemoSeedArtifactId(s.id)),
      publicSubmissions.filter((s) => !isDemoSeedArtifactId(s.id)),
    );
    const mergedActivityLogs = mergeSubmissionActivityLogs(
      activityLogs.filter((l) => !isDemoSeedArtifactId(l.id)),
      mergedSubmissions,
    );

    const healedLessons = dedupeById(recoverMissingCorrectAnswers(lessons));

    return {
      classes: cleanClasses,
      lessons: healedLessons,
      submissions: mergedSubmissions,
      notifications: cleanNotifs,
      activityLogs: mergedActivityLogs,
    };
  } catch (error) {
    if (!isActiveOwner(ownerUid)) {
      return { classes: [], lessons: [], submissions: [], notifications: [], activityLogs: [] };
    }
    handleFirestoreError(error, OperationType.LIST, 'teacher_workspace');
  }
}

export interface PushWorkspaceResult {
  savedClasses: number;
  savedLessons: number;
  warnings: string[];
}

export async function pushWorkspaceToFirestore(
  ownerUid: string,
  payload: {
    classes: ClassRoom[];
    lessons: Lesson[];
    submissions: AnswerSubmission[];
    notifications: PushNotification[];
    activityLogs: ActivityLog[];
  },
  existingLogIds?: Set<string>,
): Promise<PushWorkspaceResult> {
  const warnings: string[] = [];
  let savedClasses = 0;
  let savedLessons = 0;

  const realClasses = dedupeById(payload.classes.filter((c) => !isDemoSeedClass(c)));
  for (const cls of realClasses) {
    if (!isActiveOwner(ownerUid)) return { savedClasses, savedLessons, warnings };
    try {
      await saveClassToFirestore(cls, ownerUid);
      savedClasses += 1;
    } catch (err) {
      warnings.push(`class:${cls.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const uniqueLessons = dedupeById(payload.lessons);
  for (const lesson of uniqueLessons) {
    if (!isActiveOwner(ownerUid)) return { savedClasses, savedLessons, warnings };
    try {
      await saveLessonToFirestore(lesson, ownerUid);
      savedLessons += 1;
    } catch (err) {
      warnings.push(`lesson:${lesson.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const realSubs = payload.submissions.filter((s) => !isDemoSeedArtifactId(s.id));
  for (const sub of realSubs.slice(0, 40)) {
    if (!isActiveOwner(ownerUid)) return { savedClasses, savedLessons, warnings };
    try {
      await saveSubmissionToFirestore(sub, ownerUid);
    } catch (err) {
      warnings.push(`sub:${sub.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const realNotifs = dedupeById(
    payload.notifications.filter((n) => !isDemoSeedArtifactId(n.id)),
  );
  for (const notif of realNotifs.slice(0, 20)) {
    if (!isActiveOwner(ownerUid)) return { savedClasses, savedLessons, warnings };
    try {
      await saveNotificationToFirestore(notif, ownerUid);
    } catch (err) {
      warnings.push(`notif:${notif.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const realLogs = dedupeById(
    payload.activityLogs.filter((l) => !isDemoSeedArtifactId(l.id)),
  );
  for (const log of realLogs.slice(0, 30)) {
    if (!isActiveOwner(ownerUid)) return { savedClasses, savedLessons, warnings };
    const docId = toFirestoreDocId(log.id, 80);
    const knownExists = existingLogIds ? existingLogIds.has(docId) : undefined;
    try {
      await saveActivityLogToFirestore(log, ownerUid, knownExists);
    } catch (err) {
      warnings.push(`log:${log.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { savedClasses, savedLessons, warnings };
}

export function defaultShareCodeForUid(uid: string): string {
  return `WS-${toFirestoreDocId(uid, 12).toUpperCase()}`;
}

function compactLessonsForPublicDoc(
  cleanLessons: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  return cleanLessons.slice(0, 60).map((l) => {
    const qs = Array.isArray(l.questions) ? (l.questions as Array<Record<string, unknown>>) : [];
    return {
      ...l,
      summary: String(l.summary ?? '').slice(0, 400),
      questions: qs.slice(0, 25).map((q) => ({
        ...q,
        questionText: String(q.questionText ?? '').slice(0, 450),
        aiSearchKeywordHint: String(q.aiSearchKeywordHint ?? '').slice(0, 120),
        explanation: String(q.explanation ?? '').slice(0, 280),
      })),
    };
  });
}

async function writeSinglePublicWorkspaceDoc(
  docId: string,
  ownerUid: string,
  cleanClasses: Array<Record<string, unknown>>,
  cleanLessons: Array<Record<string, unknown>>,
  cleanNotifications: Array<Record<string, unknown>>,
): Promise<void> {
  const ref = doc(db, 'publicWorkspaces', docId);
  const snap = await getDoc(ref);
  if (!isActiveOwner(ownerUid)) return;

  const attemptWrite = async (
    lessonsPayload: Array<Record<string, unknown>>,
    includeNotifications: boolean,
  ): Promise<void> => {
    if (!snap.exists()) {
      await setDoc(ref, {
        id: docId,
        ownerUid,
        classes: cleanClasses,
        lessons: lessonsPayload,
        ...(includeNotifications ? { notifications: cleanNotifications } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        classes: cleanClasses,
        lessons: lessonsPayload,
        ...(includeNotifications ? { notifications: cleanNotifications } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  };

  try {
    await attemptWrite(cleanLessons, true);
    return;
  } catch (firstErr) {
    // Fallback 1: retry WITHOUT `notifications` in case deployed firestore.rules still uses legacy key allowlist
    try {
      await attemptWrite(cleanLessons, false);
      return;
    } catch {
      // Fallback 2: retry with compacted lessons in case document exceeded Firestore 1 MiB limit
      try {
        await attemptWrite(compactLessonsForPublicDoc(cleanLessons), false);
        return;
      } catch {
        throw firstErr;
      }
    }
  }
}

export interface PublishPublicWorkspaceResult {
  workspaceId: string;
  publishedPersonal: boolean;
  publishedDefault: boolean;
  personalError?: string;
  defaultError?: string;
  skippedStrippedAnswers?: boolean;
  classesCount: number;
  lessonsCount: number;
  notificationsCount: number;
}

export async function publishPublicWorkspace(
  workspaceCode: string,
  ownerUid: string,
  classes: ClassRoom[],
  lessons: Lesson[],
  notifications: PushNotification[] = [],
  submissions?: AnswerSubmission[],
): Promise<PublishPublicWorkspaceResult> {
  const docId = toFirestoreDocId(workspaceCode, 64);
  if (!isActiveOwner(ownerUid)) {
    return {
      workspaceId: docId,
      publishedPersonal: false,
      publishedDefault: false,
      classesCount: 0,
      lessonsCount: 0,
      notificationsCount: 0,
    };
  }

  let existingLessons: Lesson[] = [];
  const existingSummaryByClass = new Map<string, ClassRoom['tabletProgressSummary']>();
  for (const checkId of Array.from(new Set([docId, DEFAULT_PUBLIC_WORKSPACE_ID]))) {
    try {
      const existingSnap = await getDoc(doc(db, 'publicWorkspaces', checkId));
      if (existingSnap.exists()) {
        const rawData = existingSnap.data();
        if (Array.isArray(rawData?.lessons)) {
          existingLessons = [...existingLessons, ...(rawData.lessons as Lesson[])];
        }
        if (Array.isArray(rawData?.classes)) {
          for (const rawCls of rawData.classes as ClassRoom[]) {
            const normId = normalizeClassCode(String(rawCls?.id ?? ''));
            if (normId && rawCls?.tabletProgressSummary && Object.keys(rawCls.tabletProgressSummary).length > 0) {
              existingSummaryByClass.set(normId, rawCls.tabletProgressSummary);
            }
          }
        }
      }
    } catch {
      // Non-fatal
    }
  }

  const healedLessons = dedupeById(recoverMissingCorrectAnswers(lessons, existingLessons));
  // Hard anti-wipe guard: never publish student-sanitized lessons (all blank answers) to publicWorkspaces
  if (hasStrippedAnswers(healedLessons)) {
    return {
      workspaceId: docId,
      publishedPersonal: false,
      publishedDefault: false,
      skippedStrippedAnswers: true,
      classesCount: 0,
      lessonsCount: 0,
      notificationsCount: 0,
    };
  }

  const hasSubmissionsArg = Array.isArray(submissions);
  const cleanClasses = dedupeById(classes.filter((c) => !isDemoSeedClass(c)))
    .slice(0, 100)
    .map((c) => {
      const normId = normalizeClassCode(String(c.id));
      const computedSummary = hasSubmissionsArg
        ? buildClassTabletProgressSummary(normId, submissions)
        : undefined;
      const resolvedSummary =
        computedSummary !== undefined
          ? computedSummary
          : c.tabletProgressSummary ?? existingSummaryByClass.get(normId);
      return {
        id: normId,
        name: String(c.name || c.id).slice(0, 160),
        grade: String(c.grade || 'Khối 5').slice(0, 60),
        teacherName: String(c.teacherName || 'Giáo viên').slice(0, 120),
        createdAt: String(c.createdAt || new Date().toISOString()).slice(0, 64),
        ...(resolvedSummary && Object.keys(resolvedSummary).length > 0
          ? { tabletProgressSummary: resolvedSummary }
          : {}),
      };
    });
  const cleanLessons = healedLessons.slice(0, 100).map((l) => {
    const lid = toFirestoreDocId(l.id, 80);
    return {
      id: lid,
      createdAt: String(l.createdAt || new Date().toISOString()).slice(0, 64),
      ...sanitizeLessonFieldsForFirestore(l, lid),
    };
  });
  const cleanNotifications = dedupeById(
    notifications.filter((n) => !isDemoSeedArtifactId(n.id)),
  )
    .slice(0, 50)
    .map((n) => ({
      id: toFirestoreDocId(n.id || 'notif', 80),
      classId: n.classId ? normalizeClassCode(String(n.classId)) : '',
      lessonId: toFirestoreDocId(n.lessonId || 'lesson', 80),
      title: String(n.title || 'Thông báo').slice(0, 240),
      message: String(n.message || '').slice(0, 1000),
      createdAt: String(n.createdAt || new Date().toISOString()).slice(0, 64),
      readByGroupIds: (n.readByGroupIds ?? []).slice(0, 100).map((g) => String(g).slice(0, 120)),
    }));

  let publishedPersonal = false;
  let personalError: string | undefined;
  try {
    await writeSinglePublicWorkspaceDoc(
      docId,
      ownerUid,
      cleanClasses,
      cleanLessons,
      cleanNotifications,
    );
    publishedPersonal = true;
  } catch (error) {
    personalError = error instanceof Error ? error.message : String(error);
    console.warn(`Failed to publish publicWorkspaces/${docId}:`, personalError);
  }

  // Also update the school-wide `default` public workspace so students opening the root URL
  // in an incognito tab (without ?ws=... or login) automatically see all classes & assigned lessons.
  let publishedDefault = docId === DEFAULT_PUBLIC_WORKSPACE_ID ? publishedPersonal : false;
  let defaultError: string | undefined =
    docId === DEFAULT_PUBLIC_WORKSPACE_ID ? personalError : undefined;

  if (docId !== DEFAULT_PUBLIC_WORKSPACE_ID && isActiveOwner(ownerUid)) {
    try {
      await writeSinglePublicWorkspaceDoc(
        DEFAULT_PUBLIC_WORKSPACE_ID,
        ownerUid,
        cleanClasses,
        cleanLessons,
        cleanNotifications,
      );
      publishedDefault = true;
    } catch (error) {
      defaultError = error instanceof Error ? error.message : String(error);
      console.warn('Failed to publish publicWorkspaces/default:', defaultError);
    }
  }

  return {
    workspaceId: docId,
    publishedPersonal,
    publishedDefault,
    personalError,
    defaultError,
    classesCount: cleanClasses.length,
    lessonsCount: cleanLessons.length,
    notificationsCount: cleanNotifications.length,
  };
}

// =========================================================================
// PERSONAL HOME LEARNER PROFILES, ATTEMPTS, HONORS & TEACHER AWARDS SYNC
// =========================================================================

export interface LearnerCloudWriteResult {
  ok: boolean;
  savedAt?: string;
  error?: string;
  permissionDenied?: boolean;
  honorSynced?: boolean;
}

function isPermissionDeniedError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err && 'code' in err
      ? String((err as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();
  return code.includes('permission-denied') || msg.includes('permission') || msg.includes('insufficient');
}

function parseLearnerDoc(id: string, d: Record<string, unknown>): LearnerProfile {
  const cleanMastery =
    d.masteryByCompetency && typeof d.masteryByCompetency === 'object'
      ? sanitizeMasteryForFirestore(
          d.masteryByCompetency as LearnerProfile['masteryByCompetency'],
        )
      : {};
  const unpacked = unpackProgressionFromRawMastery(d.masteryByCompetency);
  const totalXp = Number(d.totalXp ?? 0);
  const totalExercisesDone = Number(d.totalExercisesDone ?? 0);
  const totalCorrect = Number(d.totalCorrect ?? 0);
  const activeDaysCount = Math.max(
    totalExercisesDone > 0 ? 1 : 0,
    unpacked.activeDaysCount ?? 0,
  );
  const computedLevel = computeOverallLevel(cleanMastery, totalXp, {
    totalExercisesDone,
    totalCorrect,
    activeDaysCount,
  });
  const wireLevel = Math.max(1, Math.min(6, Number(d.currentLevel ?? 1)));
  const resolvedLevel = Math.max(
    wireLevel,
    unpacked.trueLevel ?? 1,
    computedLevel,
  ) as LearnerProfile['currentLevel'];

  const updatedAtIso = normalizeTimestampToIso(d.updatedAt);
  const lastActiveAtIso = String(d.lastActiveAt ?? updatedAtIso);
  const badgeEval = computeEarnedLevelBadges(
    {
      currentLevel: resolvedLevel,
      totalExercisesDone,
      earnedLevelBadges: unpacked.earnedLevelBadges,
    },
    lastActiveAtIso,
  );
  const rawPhotoUrl = d.photoUrl ? String(d.photoUrl) : undefined;
  const resolvedAvatar = resolveProfileAvatar3D({
    avatarConfig: unpacked.avatarConfig,
    photoUrl: rawPhotoUrl,
  });

  return {
    uid: String(d.uid ?? id),
    authType: d.authType === 'guest' ? 'guest' : 'google',
    email: d.email ? String(d.email) : undefined,
    photoUrl: rawPhotoUrl,
    fullName: String(d.fullName ?? ''),
    className: String(d.className ?? ''),
    schoolName: String(d.schoolName ?? ''),
    gradeBand:
      d.gradeBand === 'middle' || d.gradeBand === 'high' ? d.gradeBand : 'primary',
    role: 'student',
    profileCompleted: Boolean(d.profileCompleted),
    currentLevel: resolvedLevel,
    totalXp,
    bestCombo: Number(d.bestCombo ?? 0),
    totalExercisesDone,
    totalCorrect,
    masteryByCompetency: cleanMastery,
    streakDays: unpacked.streakDays ?? 0,
    bestStreakDays: unpacked.bestStreakDays ?? 0,
    activeDaysCount,
    lastStudyDate: unpacked.lastStudyDate || undefined,
    dailyChallengeCompletedDates: unpacked.dailyChallengeCompletedDates ?? [],
    dailyXpDate: unpacked.dailyXpDate || undefined,
    dailyXpEarned: unpacked.dailyXpEarned ?? 0,
    earnedLevelBadges: badgeEval.badges,
    avatarConfig: resolvedAvatar,
    unlockedAvatarIds: getUnlockedAvatarIds({ unlockedAvatarIds: unpacked.unlockedAvatarIds }),
    avatarPointsSpent: Math.min(totalXp, Math.max(0, unpacked.avatarPointsSpent ?? 0)),
    createdAt: normalizeTimestampToIso(d.createdAt),
    updatedAt: updatedAtIso,
    lastActiveAt: lastActiveAtIso,
  };
}

function parseAwardDoc(id: string, d: Record<string, unknown>): TeacherAward {
  return {
    id: String(d.id ?? id),
    learnerUid: String(d.learnerUid ?? ''),
    learnerName: String(d.learnerName ?? ''),
    className: String(d.className ?? ''),
    schoolName: String(d.schoolName ?? ''),
    badgeId: String(d.badgeId ?? 'custom'),
    badgeTitle: String(d.badgeTitle ?? ''),
    message: String(d.message ?? ''),
    bonusXp: Number(d.bonusXp ?? 0),
    awardedByName: String(d.awardedByName ?? 'Giáo viên'),
    awardedByEmail: d.awardedByEmail ? String(d.awardedByEmail) : undefined,
    createdAt: normalizeTimestampToIso(d.createdAt),
  };
}

function parseAttemptDoc(id: string, d: Record<string, unknown>): AssessmentSessionAttempt {
  const rawMode = String(d.mode ?? 'variety_sprint');
  const mode: AssessmentSessionAttempt['mode'] =
    rawMode === 'diagnostic' ||
    rawMode === 'level_challenge' ||
    rawMode === 'competency_focus' ||
    rawMode === 'advanced_pack' ||
    rawMode === 'daily_challenge'
      ? rawMode
      : 'variety_sprint';
  const rawTargetLvl = Number(d.targetLevel);
  return {
    id: String(d.id ?? id),
    learnerUid: String(d.learnerUid ?? ''),
    learnerName: String(d.learnerName ?? ''),
    className: String(d.className ?? ''),
    schoolName: String(d.schoolName ?? ''),
    mode,
    targetLevel:
      Number.isInteger(rawTargetLvl) && rawTargetLvl >= 1 && rawTargetLvl <= 6
        ? (rawTargetLvl as 1 | 2 | 3 | 4 | 5 | 6)
        : undefined,
    targetCompetencyId: d.targetCompetencyId ? String(d.targetCompetencyId) : undefined,
    totalQuestions: Number(d.totalQuestions ?? 0),
    correctCount: Number(d.correctCount ?? 0),
    accuracyPercent: Number(d.accuracyPercent ?? 0),
    xpEarned: Number(d.xpEarned ?? 0),
    maxCombo: Number(d.maxCombo ?? 0),
    competencyIds: Array.isArray(d.competencyIds)
      ? d.competencyIds.map((c) => String(c))
      : [],
    completedAt: String(d.completedAt ?? normalizeTimestampToIso(d.createdAt)),
  };
}

export async function savePublicLearnerHonorToFirestore(
  profile: LearnerProfile,
  awardsCount = 0,
  latestBadgeTitle?: string,
): Promise<boolean> {
  if (!isSignedInVerified()) return false;
  try {
    const docId = toFirestoreDocId(profile.uid, 128);
    const cleanMastery = sanitizeMasteryForFirestore(profile.masteryByCompetency);
    const records = Object.values(cleanMastery);
    const masteredCount = Math.min(
      24,
      records.filter((r) => r.highestLevel >= 1).length,
    );
    const expertCount = Math.min(
      24,
      records.filter((r) => r.highestLevel >= 3).length,
    );
    const totalDone = Math.max(0, Math.min(100000, Math.round(profile.totalExercisesDone || 0)));
    const totalCorrect = Math.max(0, Math.min(totalDone, Math.round(profile.totalCorrect || 0)));
    const accuracyPercent =
      totalDone > 0 ? Math.min(100, Math.round((totalCorrect / totalDone) * 100)) : 0;
    const prestige = computePrestigeAndBadges({ ...profile, masteryByCompetency: cleanMastery });
    const levelBadges = computeEarnedLevelBadges(profile, profile.lastActiveAt || profile.updatedAt);
    const autoBadge =
      levelBadges.highestBadge
        ? `${levelBadges.highestBadge.titleVi}${
            prestige.stars > 0 ? ` · ${'★'.repeat(prestige.stars)}` : ''
          }${(profile.streakDays ?? 0) >= 2 ? ` · Chuỗi ${profile.streakDays} ngày` : ''}`
        : profile.currentLevel >= 5 || prestige.stars > 0
          ? `Cấp ${profile.currentLevel}${prestige.stars > 0 ? ` · ${'★'.repeat(prestige.stars)}` : ''}`
          : '';
    const baseBadgeTitle = (latestBadgeTitle?.trim() || autoBadge).trim();
    const trueLevel = Math.max(1, Math.min(6, Math.round(profile.currentLevel || 1)));
    let resolvedBadgeTitle = baseBadgeTitle;
    if (trueLevel >= 5) {
      const levelMarker = `Cấp ${trueLevel}`;
      if (!new RegExp(`Cấp\\s*${trueLevel}`, 'i').test(resolvedBadgeTitle)) {
        if (!resolvedBadgeTitle) {
          resolvedBadgeTitle = levelMarker;
        } else {
          const maxPrefixLen = Math.max(0, 140 - levelMarker.length - 3);
          resolvedBadgeTitle = `${resolvedBadgeTitle.slice(0, maxPrefixLen).trim()} · ${levelMarker}`;
        }
      }
    }
    resolvedBadgeTitle = resolvedBadgeTitle.slice(0, 140);

    // Publicly readable honor summary (NO email or photoUrl PII!)
    // Keeps wire `currentLevel <= 4` for 100% live firestore.rules compatibility
    await setDoc(doc(db, 'publicLearnerHonor', docId), {
      uid: docId,
      fullName: (profile.fullName || 'Học sinh').trim().slice(0, 120) || 'Học sinh',
      className: (profile.className || 'Tự học').trim().slice(0, 60) || 'Tự học',
      schoolName: (profile.schoolName || 'Trường học').trim().slice(0, 160) || 'Trường học',
      gradeBand:
        profile.gradeBand === 'middle' || profile.gradeBand === 'high'
          ? profile.gradeBand
          : 'primary',
      authType: 'google',
      currentLevel: Math.max(1, Math.min(4, Math.round(profile.currentLevel || 1))),
      totalXp: Math.max(0, Math.min(1000000, Math.round(profile.totalXp || 0))),
      masteredCount,
      expertCount,
      accuracyPercent,
      totalExercisesDone: totalDone,
      awardsCount: Math.max(0, Math.min(1000, Math.round(awardsCount || 0))),
      ...(resolvedBadgeTitle ? { latestBadgeTitle: resolvedBadgeTitle } : {}),
      lastActiveAt: (profile.lastActiveAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
    return false;
  }
}

function isDocNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '').toLowerCase();
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return code === 'not-found' || code === 'firestore/not-found' || msg.includes('no document to update');
}

export async function saveLearnerProfileToFirestore(
  profile: LearnerProfile,
  options: {
    allowAdminWrite?: boolean;
    awardsCount?: number;
    latestBadgeTitle?: string;
  } = {},
): Promise<LearnerCloudWriteResult> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) {
    return {
      ok: false,
      error: 'Chưa đăng nhập tài khoản Gmail (Google) đã xác thực.',
    };
  }
  if (!options.allowAdminWrite && current.uid !== profile.uid) {
    return {
      ok: false,
      error: 'Tài khoản Gmail đăng nhập không khớp với hồ sơ học sinh.',
    };
  }

  const cleanMastery = sanitizeMasteryForFirestore(profile.masteryByCompetency);
  const packedMastery = packProgressionIntoMastery(profile, cleanMastery);
  const cleanFullName = (profile.fullName || 'Học sinh').trim().slice(0, 120) || 'Học sinh';
  const cleanClassName = (profile.className || 'Tự học').trim().slice(0, 60) || 'Tự học';
  const cleanSchoolName =
    (profile.schoolName || 'Trường học').trim().slice(0, 160) || 'Trường học';
  const totalDone = Math.max(0, Math.min(100000, Math.round(profile.totalExercisesDone || 0)));
  const totalCorrect = Math.max(0, Math.min(totalDone, Math.round(profile.totalCorrect || 0)));

  try {
    const docId = toFirestoreDocId(profile.uid, 128);
    const ref = doc(db, 'learnerProfiles', docId);

    // Keep top-level wire currentLevel <= 4 for live firestore.rules compatibility;
    // true L5/L6 level, streaks & daily challenge progress live cleanly in packedMastery.__progression!
    const payload = {
      uid: docId,
      authType: 'google' as const,
      ...(profile.email?.trim() ? { email: profile.email.trim().slice(0, 200) } : {}),
      ...(profile.photoUrl?.trim() ? { photoUrl: profile.photoUrl.trim().slice(0, 500) } : {}),
      fullName: cleanFullName,
      className: cleanClassName,
      schoolName: cleanSchoolName,
      gradeBand:
        profile.gradeBand === 'middle' || profile.gradeBand === 'high'
          ? profile.gradeBand
          : 'primary',
      role: 'student' as const,
      profileCompleted: Boolean(profile.profileCompleted),
      currentLevel: Math.max(1, Math.min(4, Math.round(profile.currentLevel || 1))),
      totalXp: Math.max(0, Math.min(1000000, Math.round(profile.totalXp || 0))),
      bestCombo: Math.max(0, Math.min(1000, Math.round(profile.bestCombo || 0))),
      totalExercisesDone: totalDone,
      totalCorrect,
      masteryByCompetency: packedMastery,
      lastActiveAt: (profile.lastActiveAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp(),
    };

    // Zero-read write path: attempt updateDoc directly without a prior getDoc read unit;
    // when the learner document does not exist yet, Firestore rules referencing `existing()`
    // throw `permission-denied` (or `not-found`), so fall back cleanly to `setDoc` with `createdAt`!
    try {
      await updateDoc(ref, payload);
    } catch (updateErr) {
      if (isDocNotFoundError(updateErr) || isPermissionDeniedError(updateErr)) {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } else {
        throw updateErr;
      }
    }

    // Automatically publish verified achievement summary to publicLearnerHonor so everyone can see it
    const honorSynced = await savePublicLearnerHonorToFirestore(
      { ...profile, authType: 'google', masteryByCompetency: cleanMastery },
      options.awardsCount ?? 0,
      options.latestBadgeTitle,
    );

    return {
      ok: true,
      savedAt: new Date().toISOString(),
      honorSynced,
    };
  } catch (err) {
    // Even if learnerProfiles write hit quota/error, still try publishing publicLearnerHonor
    // (0 Firestore read units for owner writes!) so the student can appear on the public leaderboard.
    const honorSynced = await savePublicLearnerHonorToFirestore(
      { ...profile, authType: 'google', masteryByCompetency: cleanMastery },
      options.awardsCount ?? 0,
      options.latestBadgeTitle,
    ).catch(() => false);

    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return {
        ok: false,
        honorSynced,
        error: formatFirestoreQuotaErrorMessage('vi'),
      };
    }
    const permissionDenied = isPermissionDeniedError(err);
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      permissionDenied,
      honorSynced,
      error: permissionDenied
        ? 'Quyền ghi Cloud Firestore cho learnerProfiles bị từ chối. Vui lòng Publish file firestore.rules mới trên Firebase Console.'
        : rawMsg,
    };
  }
}

/**
 * Admin/Teacher batch utility to unify messy student-entered class names directly on
 * Cloud Firestore (`learnerProfiles/{uid}` AND `publicLearnerHonor/{uid}`) without requiring
 * students to edit their profiles manually.
 */
export async function batchUpdateLearnerClassInFirestore(
  learners: LearnerProfile[],
  targetClassName: string,
  awards: TeacherAward[] = [],
): Promise<{
  ok: boolean;
  updatedCount: number;
  failedCount: number;
  error?: string;
}> {
  const cleanTarget = String(targetClassName || '').trim().slice(0, 60);
  if (!cleanTarget || learners.length === 0) {
    return { ok: true, updatedCount: 0, failedCount: 0 };
  }
  const now = new Date().toISOString();
  let updatedCount = 0;
  let failedCount = 0;
  let firstError: string | undefined;

  for (const learner of learners) {
    if (!learner?.uid) continue;
    const learnerAwards = awards
      .filter((a) => a.learnerUid === learner.uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const res = await saveLearnerProfileToFirestore(
      {
        ...learner,
        className: cleanTarget,
        updatedAt: now,
      },
      {
        allowAdminWrite: true,
        awardsCount: learnerAwards.length,
        latestBadgeTitle: learnerAwards[0]?.badgeTitle,
      },
    );
    if (res.ok) {
      updatedCount += 1;
    } else {
      failedCount += 1;
      if (!firstError && res.error) firstError = res.error;
    }
  }

  return {
    ok: failedCount === 0,
    updatedCount,
    failedCount,
    error: firstError,
  };
}

/**
 * Safely updates `schoolName` and/or `className` for selected learners on Cloud Firestore
 * (`learnerProfiles/{uid}` AND `publicLearnerHonor/{uid}`), leaving 100% of XP, mastery,
 * exercises, badges, and 3D avatar untouched!
 */
export async function batchUpdateLearnerSchoolClassInFirestore(
  learners: LearnerProfile[],
  placement: {
    targetSchoolName?: string;
    targetClassName?: string;
  },
  awards: TeacherAward[] = [],
): Promise<{
  ok: boolean;
  updatedCount: number;
  failedCount: number;
  error?: string;
}> {
  const cleanSchool = placement.targetSchoolName
    ? String(placement.targetSchoolName).trim().slice(0, 160)
    : undefined;
  const cleanClass = placement.targetClassName
    ? String(placement.targetClassName).trim().slice(0, 60)
    : undefined;
  if ((!cleanSchool && !cleanClass) || learners.length === 0) {
    return { ok: true, updatedCount: 0, failedCount: 0 };
  }
  const now = new Date().toISOString();
  let updatedCount = 0;
  let failedCount = 0;
  let firstError: string | undefined;

  for (const learner of learners) {
    if (!learner?.uid) continue;
    const learnerAwards = awards
      .filter((a) => a.learnerUid === learner.uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const res = await saveLearnerProfileToFirestore(
      {
        ...learner,
        schoolName: cleanSchool ?? learner.schoolName,
        className: cleanClass ?? learner.className,
        updatedAt: now,
      },
      {
        allowAdminWrite: true,
        awardsCount: learnerAwards.length,
        latestBadgeTitle: learnerAwards[0]?.badgeTitle,
      },
    );
    if (res.ok) {
      updatedCount += 1;
    } else {
      failedCount += 1;
      if (!firstError && res.error) firstError = res.error;
    }
  }

  return {
    ok: failedCount === 0,
    updatedCount,
    failedCount,
    error: firstError,
  };
}

const LEARNER_DIRECTORY_DOC_ID = 'learner-directory';

/**
 * Publicly readable Admin-managed School & Class directory stored in
 * `publicWorkspaces/learner-directory` (100% compatible with existing firestore.rules).
 */
export async function fetchLearnerDirectoryFromFirestore(): Promise<LearnerDirectoryConfig> {
  if (isFirestoreQuotaCooldownActive()) {
    return { schools: [], updatedAt: '' };
  }
  try {
    const ref = doc(db, 'publicWorkspaces', LEARNER_DIRECTORY_DOC_ID);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { schools: [], updatedAt: '' };
    }
    const data = snap.data();
    const schools = sanitizeLearnerDirectorySchools(data?.classes);
    const updatedAt = normalizeTimestampToIso(data?.updatedAt);
    return { schools, updatedAt };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
    return { schools: [], updatedAt: '' };
  }
}

/**
 * Saves Admin-managed School & Class directory to `publicWorkspaces/learner-directory`.
 * Preserves `createdAt` and `ownerUid` on update to satisfy strict Firestore security rules.
 */
export async function saveLearnerDirectoryToFirestore(
  schools: LearnerDirectorySchool[],
): Promise<{
  ok: boolean;
  directory?: LearnerDirectoryConfig;
  error?: string;
}> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) {
    return { ok: false, error: 'Chưa đăng nhập tài khoản Quản trị viên (Google Cloud).' };
  }
  const cleanSchools = sanitizeLearnerDirectorySchools(schools);
  const nowIso = new Date().toISOString();
  try {
    const ref = doc(db, 'publicWorkspaces', LEARNER_DIRECTORY_DOC_ID);
    const existingSnap = await getDoc(ref).catch(() => null);
    const existingData = existingSnap?.exists() ? existingSnap.data() : null;
    if (existingData) {
      await updateDoc(ref, {
        id: LEARNER_DIRECTORY_DOC_ID,
        ownerUid: existingData.ownerUid || current.uid,
        classes: cleanSchools.map((s) => ({
          id: s.id,
          name: s.name,
          ...(s.gradeBand ? { gradeBand: s.gradeBand } : {}),
          classes: s.classes,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        })),
        lessons: [],
        notifications: [],
        createdAt: existingData.createdAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: LEARNER_DIRECTORY_DOC_ID,
        ownerUid: current.uid,
        classes: cleanSchools.map((s) => ({
          id: s.id,
          name: s.name,
          ...(s.gradeBand ? { gradeBand: s.gradeBand } : {}),
          classes: s.classes,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        })),
        lessons: [],
        notifications: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ok: true,
      directory: { schools: cleanSchools, updatedAt: nowIso },
    };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return { ok: false, error: formatFirestoreQuotaErrorMessage('vi') };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function saveAssessmentAttemptToFirestore(
  attempt: AssessmentSessionAttempt,
): Promise<boolean> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified || current.uid !== attempt.learnerUid) {
    return false;
  }
  try {
    const docId = toFirestoreDocId(attempt.id, 80);
    // Map daily_challenge -> advanced_pack on Firestore wire for 100% live firestore.rules compatibility
    const wireMode = attempt.mode === 'daily_challenge' ? 'advanced_pack' : attempt.mode;
    await setDoc(doc(db, 'assessmentAttempts', docId), {
      id: docId,
      learnerUid: toFirestoreDocId(attempt.learnerUid, 128),
      learnerName: (attempt.learnerName || 'Học sinh').slice(0, 120),
      className: (attempt.className || 'Tự học').slice(0, 60),
      schoolName: (attempt.schoolName || 'Trường học').slice(0, 160),
      mode: wireMode,
      ...(typeof attempt.targetLevel === 'number'
        ? { targetLevel: Math.max(1, Math.min(4, Math.round(attempt.targetLevel))) }
        : {}),
      ...(attempt.targetCompetencyId
        ? { targetCompetencyId: String(attempt.targetCompetencyId).slice(0, 16) }
        : {}),
      totalQuestions: Math.max(0, Math.min(100, Math.round(attempt.totalQuestions || 0))),
      correctCount: Math.max(0, Math.min(100, Math.round(attempt.correctCount || 0))),
      accuracyPercent: Math.max(0, Math.min(100, Math.round(attempt.accuracyPercent || 0))),
      xpEarned: Math.max(0, Math.min(10000, Math.round(attempt.xpEarned || 0))),
      maxCombo: Math.max(0, Math.min(100, Math.round(attempt.maxCombo || 0))),
      competencyIds: (attempt.competencyIds ?? []).slice(0, 24).map((c) => String(c).slice(0, 16)),
      completedAt: (attempt.completedAt || new Date().toISOString()).slice(0, 64),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
    }
    return false;
  }
}

export async function fetchLearnerCloudBundle(uid: string): Promise<{
  profile: LearnerProfile | null;
  attempts: AssessmentSessionAttempt[];
  awards: TeacherAward[];
  error?: string;
  permissionDenied?: boolean;
}> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified || current.uid !== uid) {
    return { profile: null, attempts: [], awards: [] };
  }
  if (isFirestoreQuotaCooldownActive()) {
    return {
      profile: null,
      attempts: [],
      awards: [],
      error: formatFirestoreQuotaErrorMessage('vi'),
    };
  }
  try {
    const docId = toFirestoreDocId(uid, 128);
    const [profileSnap, awardsSnap, attemptsSnap] = await Promise.all([
      getDoc(doc(db, 'learnerProfiles', docId)),
      getDocs(
        query(collection(db, 'teacherAwards'), where('learnerUid', '==', docId)),
      ).catch(() => null),
      getDocs(
        query(collection(db, 'assessmentAttempts'), where('learnerUid', '==', docId)),
      ).catch(() => null),
    ]);

    const profile = profileSnap.exists()
      ? parseLearnerDoc(profileSnap.id, profileSnap.data() as Record<string, unknown>)
      : null;

    const awards: TeacherAward[] = awardsSnap
      ? awardsSnap.docs
          .map((row) => parseAwardDoc(row.id, row.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : [];

    const attempts: AssessmentSessionAttempt[] = attemptsSnap
      ? attemptsSnap.docs
          .map((row) => parseAttemptDoc(row.id, row.data() as Record<string, unknown>))
          .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
          .slice(0, 40)
      : [];

    return { profile, attempts, awards };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return {
        profile: null,
        attempts: [],
        awards: [],
        error: formatFirestoreQuotaErrorMessage('vi'),
      };
    }
    const permissionDenied = isPermissionDeniedError(err);
    return {
      profile: null,
      attempts: [],
      awards: [],
      permissionDenied,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchAllLearnersFromFirestore(): Promise<{
  learners: LearnerProfile[];
  attempts: AssessmentSessionAttempt[];
  awards: TeacherAward[];
  error?: string;
  permissionDenied?: boolean;
}> {
  if (!isSignedInVerified()) {
    return { learners: [], attempts: [], awards: [] };
  }
  if (isFirestoreQuotaCooldownActive()) {
    return {
      learners: [],
      attempts: [],
      awards: [],
      error: formatFirestoreQuotaErrorMessage('vi'),
    };
  }
  try {
    const [profilesSnap, awardsSnap, attemptsSnap] = await Promise.all([
      getDocs(collection(db, 'learnerProfiles')),
      getDocs(collection(db, 'teacherAwards')),
      getDocs(query(collection(db, 'assessmentAttempts'), limit(100))).catch(() => null),
    ]);

    const learners: LearnerProfile[] = profilesSnap.docs.map((row) =>
      parseLearnerDoc(row.id, row.data() as Record<string, unknown>),
    );

    const awards: TeacherAward[] = awardsSnap.docs
      .map((row) => parseAwardDoc(row.id, row.data() as Record<string, unknown>))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const attempts: AssessmentSessionAttempt[] = attemptsSnap
      ? attemptsSnap.docs
          .map((row) => parseAttemptDoc(row.id, row.data() as Record<string, unknown>))
          .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
          .slice(0, 300)
      : [];

    return { learners, attempts, awards };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return {
        learners: [],
        attempts: [],
        awards: [],
        error: formatFirestoreQuotaErrorMessage('vi'),
      };
    }
    const permissionDenied = isPermissionDeniedError(err);
    return {
      learners: [],
      attempts: [],
      awards: [],
      permissionDenied,
      error: permissionDenied
        ? 'Tài khoản hiện tại không có quyền đọc danh sách learnerProfiles trên Firestore (hoặc firestore.rules chưa được cập nhật lên Firebase Console).'
        : err instanceof Error
          ? err.message
          : String(err),
    };
  }
}

export async function fetchPublicLearnerHonorDetailedFromFirestore(): Promise<{
  ok: boolean;
  entries: PublicLearnerHonorEntry[];
  error?: string;
}> {
  if (isFirestoreQuotaCooldownActive()) {
    return { ok: false, entries: [], error: formatFirestoreQuotaErrorMessage('vi') };
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'publicLearnerHonor'), limit(200)),
    );
    const rawEntries = snap.docs
      .map((row) => {
        const d = row.data();
        const badgeStr = d.latestBadgeTitle ? String(d.latestBadgeTitle) : undefined;
        const resolvedLvl = resolveHonorLevelFromWire(Number(d.currentLevel ?? 1), badgeStr);
        const starCount = badgeStr ? (badgeStr.match(/★/g) ?? []).length : 0;
        const streakMatch = badgeStr?.match(/Chuỗi\s*(\d+)/i);
        return {
          uid: String(d.uid ?? row.id),
          fullName: String(d.fullName ?? ''),
          className: String(d.className ?? ''),
          schoolName: String(d.schoolName ?? ''),
          gradeBand: (
            d.gradeBand === 'middle' || d.gradeBand === 'high' ? d.gradeBand : 'primary'
          ) as PublicLearnerHonorEntry['gradeBand'],
          authType: 'google' as PublicLearnerHonorEntry['authType'],
          currentLevel: resolvedLvl,
          totalXp: Number(d.totalXp ?? 0),
          masteredCount: Number(d.masteredCount ?? 0),
          expertCount: Number(d.expertCount ?? 0),
          accuracyPercent: Number(d.accuracyPercent ?? 0),
          totalExercisesDone: Number(d.totalExercisesDone ?? 0),
          awardsCount: Number(d.awardsCount ?? 0),
          latestBadgeTitle: badgeStr,
          prestigeStars: starCount > 0 ? Math.min(5, starCount) : undefined,
          streakDays: streakMatch ? Number(streakMatch[1]) : undefined,
          lastActiveAt: String(d.lastActiveAt ?? normalizeTimestampToIso(d.updatedAt)),
        };
      })
      .filter((e) => e.fullName.length > 0 && !e.uid.startsWith('guest-'));
    const entries = dedupePublicLearnerHonorEntries(rawEntries);
    return { ok: true, entries };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExceeded();
      return { ok: false, entries: [], error: formatFirestoreQuotaErrorMessage('vi') };
    }
    return {
      ok: false,
      entries: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchPublicLearnerHonorFromFirestore(): Promise<
  PublicLearnerHonorEntry[]
> {
  const res = await fetchPublicLearnerHonorDetailedFromFirestore();
  return res.entries;
}

/**
 * Admin-only cleanup utility: deletes stale duplicate UID documents from both
 * `publicLearnerHonor` and `learnerProfiles` after merging two UIDs sharing the same Gmail.
 * Compatible with existing live `firestore.rules` (`allow delete: if isValidId(userId) && isAdmin()`).
 */
export async function deleteDuplicateLearnerDocsFromFirestore(
  duplicateUids: string[],
): Promise<{ deletedCount: number }> {
  if (!isSignedInVerified() || duplicateUids.length === 0) {
    return { deletedCount: 0 };
  }
  const uniqueIds = Array.from(
    new Set(
      duplicateUids
        .map((id) => String(id || '').trim())
        .filter((id) => id.length > 0 && !id.startsWith('guest-')),
    ),
  );
  let deletedCount = 0;
  for (const rawUid of uniqueIds) {
    const docId = toFirestoreDocId(rawUid, 128);
    const [honorRes, profileRes] = await Promise.allSettled([
      deleteDoc(doc(db, 'publicLearnerHonor', docId)),
      deleteDoc(doc(db, 'learnerProfiles', docId)),
    ]);
    if (honorRes.status === 'fulfilled' || profileRes.status === 'fulfilled') {
      deletedCount += 1;
    }
  }
  return { deletedCount };
}

export async function saveTeacherAwardToFirestore(
  award: TeacherAward,
  learnerProfile?: LearnerProfile,
  nextAwardsCount?: number,
): Promise<{ ok: boolean; error?: string; xpUpdated?: boolean }> {
  if (!isSignedInVerified()) {
    return { ok: false, error: 'Giáo viên chưa đăng nhập Google Đám mây.' };
  }
  try {
    const docId = toFirestoreDocId(award.id, 80);
    await setDoc(doc(db, 'teacherAwards', docId), {
      id: docId,
      learnerUid: toFirestoreDocId(award.learnerUid, 128),
      learnerName: (award.learnerName || '').slice(0, 120),
      className: (award.className || '').slice(0, 60),
      schoolName: (award.schoolName || '').slice(0, 160),
      badgeId: (award.badgeId || 'custom').slice(0, 64),
      badgeTitle: (award.badgeTitle || 'Khen thưởng').slice(0, 140),
      message: (award.message || '').slice(0, 500),
      bonusXp: Math.max(0, Math.min(500, Math.round(award.bonusXp || 0))),
      awardedByName: (award.awardedByName || 'Giáo viên').slice(0, 120),
      ...(award.awardedByEmail
        ? { awardedByEmail: award.awardedByEmail.slice(0, 200) }
        : {}),
      createdAt: serverTimestamp(),
    });

    // Also update the student's learnerProfiles/{uid} XP & level + public honor board in Firestore!
    let xpUpdated = false;
    if (learnerProfile) {
      const bonus = Math.max(0, Math.min(500, Math.round(award.bonusXp || 0)));
      const nextXp = Math.min(1000000, (learnerProfile.totalXp || 0) + bonus);
      const nextLevel = Math.max(
        learnerProfile.currentLevel || 1,
        computeOverallLevel(learnerProfile.masteryByCompetency ?? {}, nextXp),
      ) as 1 | 2 | 3 | 4;
      const updatedProfile: LearnerProfile = {
        ...learnerProfile,
        totalXp: nextXp,
        currentLevel: nextLevel,
        updatedAt: new Date().toISOString(),
      };
      const profileRes = await saveLearnerProfileToFirestore(updatedProfile, {
        allowAdminWrite: true,
        awardsCount: nextAwardsCount ?? 1,
        latestBadgeTitle: award.badgeTitle,
      });
      xpUpdated = profileRes.ok;
    }

    return { ok: true, xpUpdated };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function deleteTeacherAwardFromFirestore(
  awardId: string,
): Promise<boolean> {
  if (!isSignedInVerified()) return false;
  try {
    const docId = toFirestoreDocId(awardId, 80);
    await deleteDoc(doc(db, 'teacherAwards', docId));
    return true;
  } catch {
    return false;
  }
}

// =========================================================================
// TEACHER-PACED LIVE CLASSROOM PRESENTATION (KAHOOT / QUIZIZZ REAL-TIME SYNC)
// =========================================================================

/**
 * Publishes or updates the live teacher-paced session state at `publicWorkspaces/LIVE-{classId}`.
 * Uses `classes: [encodedSession]` and `lessons: []` so it satisfies deployed `firestore.rules`
 * (`isValidPublicWorkspace`) natively with zero rules changes and supports instant zero-login
 * `onSnapshot` push to all 10 student tablets!
 */
export async function publishLiveQuizSessionToCloud(
  session: LiveQuizSession,
  ownerUid: string,
  lesson?: Lesson | null,
  options?: { lightweightUpdate?: boolean },
): Promise<{ ok: boolean; docId: string; error?: string }> {
  const docId = getLiveSessionDocId(session.classId);
  if (!isActiveOwner(ownerUid)) {
    return { ok: false, docId, error: 'Chưa đăng nhập tài khoản Google Giáo viên.' };
  }
  const encoded = encodeLiveSessionForPublicDoc({
    ...session,
    updatedAt: session.updatedAt || new Date().toISOString(),
  });
  // Fast single-RTT path for mid-question timer updates (+10s / -10s) so every student tablet updates instantaneously
  if (options?.lightweightUpdate) {
    try {
      const ref = doc(db, 'publicWorkspaces', docId);
      await updateDoc(ref, {
        classes: [encoded],
        updatedAt: serverTimestamp(),
      });
      return { ok: true, docId };
    } catch {
      // Fall through to full create/update path if document does not exist yet
    }
  }
  const embeddedLessons =
    session.active && lesson
      ? [
          (() => {
            const lessonDocId = toFirestoreDocId(lesson.id, 80);
            return {
              id: lessonDocId,
              ...sanitizeLessonFieldsForFirestore(lesson, lessonDocId),
            };
          })(),
        ]
      : [];
  const writeWithLessons = async (lessonsPayload: Array<Record<string, unknown>>) => {
    const ref = doc(db, 'publicWorkspaces', docId);
    const snap = await getDoc(ref);
    if (!isActiveOwner(ownerUid)) {
      throw new Error('Phiên đăng nhập Giáo viên đã thay đổi.');
    }
    if (!snap.exists()) {
      await setDoc(ref, {
        id: docId,
        ownerUid,
        classes: [encoded],
        lessons: lessonsPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        classes: [encoded],
        lessons: lessonsPayload,
        updatedAt: serverTimestamp(),
      });
    }
  };
  try {
    try {
      await writeWithLessons(embeddedLessons);
    } catch (firstErr) {
      if (embeddedLessons.length > 0) {
        // Fallback 1: compact lesson text fields if payload was near Firestore limits
        try {
          await writeWithLessons(compactLessonsForPublicDoc(embeddedLessons));
        } catch {
          // Fallback 2: always deliver the live phase/question state even with empty embedded lessons
          await writeWithLessons([]);
        }
      } else {
        throw firstErr;
      }
    }
    return { ok: true, docId };
  } catch (err) {
    return {
      ok: false,
      docId,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Cleanly marks `publicWorkspaces/LIVE-{classId}` inactive when switching modes (e.g. entering 10-Group Arena)
 * so student tablets are never stuck inside an old live presentation.
 */
export async function closeLiveQuizSessionOnCloud(
  classId: string,
  ownerUid: string,
): Promise<void> {
  if (!classId?.trim() || !isActiveOwner(ownerUid)) return;
  const docId = getLiveSessionDocId(classId);
  try {
    const ref = doc(db, 'publicWorkspaces', docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const existing = decodeLiveSessionFromPublicDoc(snap.data() as Record<string, unknown>);
    if (!existing || !existing.active) return;
    const closed = encodeLiveSessionForPublicDoc({
      ...existing,
      phase: 'finished',
      active: false,
      updatedAt: new Date().toISOString(),
    });
    await updateDoc(ref, {
      classes: [closed],
      lessons: [],
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Subscribes in real time (zero-login!) to the teacher's live presentation state
 * AND embedded active lesson for `classId` (`publicWorkspaces/LIVE-{classId}`).
 */
export function subscribeLiveQuizSession(
  classId: string,
  onChange: (session: LiveQuizSession | null, embeddedLesson?: Lesson | null) => void,
): () => void {
  if (!classId?.trim()) {
    onChange(null, null);
    return () => undefined;
  }
  const docId = getLiveSessionDocId(classId);
  try {
    const ref = doc(db, 'publicWorkspaces', docId);
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          // Never kick students out on a transient offline cache miss
          if (snap.metadata?.fromCache) return;
          onChange(null, null);
          return;
        }
        const raw = snap.data() as Record<string, unknown>;
        const parsed = decodeLiveSessionFromPublicDoc(raw);
        const lessonsArr = Array.isArray(raw.lessons) ? (raw.lessons as Lesson[]) : [];
        const embeddedLesson =
          lessonsArr[0] &&
          lessonsArr[0].id &&
          Array.isArray(lessonsArr[0].questions) &&
          lessonsArr[0].questions.length > 0
            ? lessonsArr[0]
            : null;
        onChange(parsed, embeddedLesson);
      },
      () => {
        // Non-fatal: polling fallback remains active
      },
    );
  } catch {
    return () => undefined;
  }
}

/**
 * One-shot fetch of an active Cloud Live Presentation session for a class (`LIVE-{CLASS}`)
 * so Teacher Presenter can seamlessly resume an interrupted session & keep its leaderboard
 * instead of accidentally overwriting it with a fresh lobby.
 */
export async function fetchActiveLiveQuizSessionFromCloud(
  classId: string,
): Promise<LiveQuizSession | null> {
  if (!classId?.trim()) return null;
  const docId = getLiveSessionDocId(classId);
  try {
    const ref = doc(db, 'publicWorkspaces', docId);
    const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const parsed = decodeLiveSessionFromPublicDoc(raw);
    if (!parsed || !parsed.active) return null;
    const ts = Date.parse(parsed.updatedAt || '');
    if (Number.isFinite(ts) && Date.now() - ts > 2 * 60 * 60 * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Prunes stale submissions from PREVIOUS live sessions inside `publicWorkspaces/LIVE-{CLASS}/submissions`
 * (uses Admin `allow delete` rule already active in `firestore.rules`).
 * Guarantees:
 *  1) `LIVE-{CLASS}/submissions` NEVER overflows Firestore's 300-doc `limit(300)` cap across multiple lessons/sessions.
 *  2) Saves up to 300 initial Firestore reads per class when starting a fresh presentation!
 */
export async function cleanupStaleLiveSessionSubmissions(
  classId: string,
  activeSessionId: string,
): Promise<number> {
  if (!classId?.trim() || !activeSessionId?.trim()) return 0;
  if (!auth.currentUser) return 0;
  const docId = getLiveSessionDocId(classId);
  try {
    const activePrefix = `live--${activeSessionId.trim().replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 44)}--`;
    let deleted = 0;
    for (let pass = 0; pass < 3; pass++) {
      const q = query(
        collection(db, 'publicWorkspaces', docId, 'submissions'),
        where('workspaceId', '==', docId),
        limit(300),
      );
      const snap = await getDocs(q);
      if (snap.empty) break;
      const staleDocs = snap.docs.filter((d) => !d.id.startsWith(activePrefix));
      if (staleDocs.length === 0) break;
      // Delete in parallel batches of 25 to avoid overwhelming mobile/school networks
      let passDeleted = 0;
      for (let i = 0; i < staleDocs.length; i += 25) {
        const batch = staleDocs.slice(i, i + 25);
        const results = await Promise.all(
          batch.map((d) =>
            deleteDoc(d.ref)
              .then(() => true)
              .catch(() => false),
          ),
        );
        passDeleted += results.filter(Boolean).length;
      }
      deleted += passDeleted;
      if (passDeleted === 0 || snap.docs.length < 250) break;
    }
    return deleted;
  } catch {
    return 0;
  }
}

/**
 * Subscribes in real time (zero-login!) to student submissions under one or more
 * `publicWorkspaces/{wsId}/submissions` collections so the Teacher Projector and Student Tablets
 * show live answer counts and instant per-question rankings.
 */
export function subscribeLivePublicSubmissions(
  workspaceIds: string[],
  onSubmissions: (subs: AnswerSubmission[]) => void,
): () => void {
  const uniqueIds = Array.from(
    new Set(
      workspaceIds
        .map((id) => toFirestoreDocId(id, 64))
        .filter(Boolean),
    ),
  );
  if (uniqueIds.length === 0) return () => undefined;

  const byWorkspace = new Map<string, AnswerSubmission[]>();
  const emitMerged = () => {
    let merged: AnswerSubmission[] = [];
    for (const rows of byWorkspace.values()) {
      merged = mergeLatestSubmissions(merged, rows);
    }
    onSubmissions(merged);
  };

  const unsubs: Array<() => void> = [];
  for (const wsId of uniqueIds) {
    try {
      const q = query(
        collection(db, 'publicWorkspaces', wsId, 'submissions'),
        where('workspaceId', '==', wsId),
        limit(300),
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const rows: AnswerSubmission[] = [];
          for (const d of snap.docs) {
            const data = d.data();
            if (!data?.id || !data?.classId || !data?.lessonId || !data?.questionId) continue;
            if (isDemoSeedArtifactId(String(data.id))) continue;
            rows.push({
              id: String(data.id),
              classId: String(data.classId),
              groupId: String(data.groupId ?? ''),
              tabletNumber: Number(data.tabletNumber ?? 1),
              groupName: String(data.groupName ?? ''),
              lessonId: String(data.lessonId),
              lessonTitle: String(data.lessonTitle ?? ''),
              questionId: String(data.questionId),
              competencyId: String(data.competencyId ?? '1.1'),
              competencyIds: Array.isArray(data.competencyIds)
                ? data.competencyIds.map((c) => String(c))
                : undefined,
              userAnswer: String(data.userAnswer ?? ''),
              isCorrect: Boolean(data.isCorrect),
              basePoints: Number(data.basePoints ?? 0),
              speedBonus: Number(data.speedBonus ?? 0),
              totalPoints: Number(data.totalPoints ?? 0),
              elapsedMs: Number(data.elapsedMs ?? 0),
              submittedAt: String(
                data.submittedAt ?? normalizeTimestampToIso(data.createdAt),
              ),
              feedbackText: String(data.feedbackText ?? ''),
              explanation: String(data.explanation ?? ''),
              syncedFromOffline: Boolean(data.syncedFromOffline),
            });
          }
          byWorkspace.set(wsId, rows);
          emitMerged();
        },
        () => {
          // Non-fatal: polling fallback remains active
        },
      );
      unsubs.push(unsub);
    } catch {
      // Ignore individual workspace listener errors
    }
  }

  return () => {
    for (const u of unsubs) u();
  };
}

function parsePublicWorkspaceDocData(
  wsId: string,
  raw: Record<string, unknown> | undefined,
): PublicWorkspaceSnapshot | null {
  if (!raw) return null;
  const rawClasses = Array.isArray(raw.classes) ? (raw.classes as ClassRoom[]) : [];
  const rawLessons = Array.isArray(raw.lessons) ? (raw.lessons as Lesson[]) : [];
  const rawNotifs = Array.isArray(raw.notifications) ? (raw.notifications as PushNotification[]) : undefined;

  const classes = dedupeById(
    rawClasses
      .filter((c) => Boolean(c?.id && c?.name) && !isDemoSeedClass(c))
      .map((c) => ({
        ...c,
        id: normalizeClassCode(String(c.id)),
      })),
  );
  const lessons = dedupeById(
    rawLessons
      .filter((l) => Boolean(l?.id && l?.title && Array.isArray(l.questions) && l.questions.length > 0))
      .map((l) => ({
        ...l,
        assignedClassIds: Array.isArray(l.assignedClassIds)
          ? Array.from(
              new Set(
                l.assignedClassIds
                  .map((cid) => String(cid ?? '').trim())
                  .filter(Boolean)
                  .map((cid) => normalizeClassCode(cid))
                  .filter(Boolean),
              ),
            )
          : [],
      })),
  );
  const notifications = rawNotifs
    ? rawNotifs
        .filter((n) => Boolean(n?.id && n?.classId) && !isDemoSeedArtifactId(String(n.id)))
        .map((n) => ({
          ...n,
          classId: normalizeClassCode(String(n.classId)),
        }))
    : undefined;

  if (classes.length === 0 && lessons.length === 0) return null;
  const updatedAt = normalizeTimestampToIso(raw.updatedAt);
  return {
    workspaceId: wsId,
    classes,
    lessons,
    notifications,
    updatedAt,
  };
}

function pickBestPublicWorkspaceSnapshot(
  snapshots: PublicWorkspaceSnapshot[],
  explicitWs?: string,
): PublicWorkspaceSnapshot | null {
  if (snapshots.length === 0) return null;
  if (snapshots.length === 1) return snapshots[0];

  const parseMs = (iso?: string) => {
    const ms = iso ? Date.parse(iso) : 0;
    return Number.isFinite(ms) ? ms : 0;
  };

  if (explicitWs) {
    const explicitSnap = snapshots.find((s) => s.workspaceId === explicitWs);
    if (explicitSnap && explicitSnap.lessons.length > 0) return explicitSnap;
  }

  const withLessons = snapshots.filter((s) => s.lessons.length > 0);
  if (withLessons.length === 0) return snapshots[0];

  let best = withLessons[0];
  let bestTs = parseMs(best.updatedAt);
  for (let i = 1; i < withLessons.length; i++) {
    const curr = withLessons[i];
    const currTs = parseMs(curr.updatedAt);
    if (currTs > bestTs) {
      best = curr;
      bestTs = currTs;
    }
  }

  // Merge classes from any sibling snapshot so classes created in `default` or personal WS never disappear
  const mergedClasses = dedupeById([
    ...snapshots.flatMap((s) => s.classes),
  ]);
  return {
    ...best,
    classes: mergedClasses.length > 0 ? mergedClasses : best.classes,
  };
}

/**
 * Zero-login Firebase Web SDK reader for `publicWorkspaces/{wsId}` (default + legacy fallback).
 * Works reliably in incognito browsers even when raw Firestore REST calls fail or are blocked.
 */
export async function fetchPublicWorkspaceViaSdk(
  requestedWs?: string | null,
): Promise<PublicWorkspaceSnapshot | null> {
  const candidates = resolveCandidateWorkspaceIds(requestedWs);
  const explicitWs = (requestedWs ?? '').trim();
  const snapshots: PublicWorkspaceSnapshot[] = [];

  await Promise.all(
    candidates.map(async (wsId) => {
      try {
        const snap = await getDoc(doc(db, 'publicWorkspaces', wsId));
        if (!snap.exists()) return;
        const parsed = parsePublicWorkspaceDocData(wsId, snap.data() as Record<string, unknown>);
        if (parsed) snapshots.push(parsed);
      } catch {
        // Non-fatal: continue with other candidate workspaces
      }
    }),
  );

  return pickBestPublicWorkspaceSnapshot(snapshots, explicitWs || undefined);
}

/**
 * Real-time zero-login Firebase Web SDK listener across candidate public workspaces
 * (`?ws=`, `default`, `WS-...`) so incognito student tablets receive all classes & lessons
 * instantaneously without login and stay up to date when the teacher assigns a new lesson.
 */
export function subscribePublicWorkspace(
  requestedWs: string | null | undefined,
  onUpdate: (snapshot: PublicWorkspaceSnapshot) => void,
): () => void {
  const candidates = resolveCandidateWorkspaceIds(requestedWs);
  const explicitWs = (requestedWs ?? '').trim();
  const byWorkspace = new Map<string, PublicWorkspaceSnapshot>();
  const unsubs: Array<() => void> = [];

  const emitBest = () => {
    const best = pickBestPublicWorkspaceSnapshot(
      Array.from(byWorkspace.values()),
      explicitWs || undefined,
    );
    if (best) onUpdate(best);
  };

  for (const wsId of candidates) {
    try {
      const unsub = onSnapshot(
        doc(db, 'publicWorkspaces', wsId),
        (snap) => {
          if (!snap.exists()) {
            byWorkspace.delete(wsId);
            emitBest();
            return;
          }
          const parsed = parsePublicWorkspaceDocData(wsId, snap.data() as Record<string, unknown>);
          if (parsed) {
            byWorkspace.set(wsId, parsed);
          } else {
            byWorkspace.delete(wsId);
          }
          emitBest();
        },
        () => {
          // Non-fatal: REST fallback remains active
        },
      );
      unsubs.push(unsub);
    } catch {
      // Non-fatal
    }
  }

  return () => {
    for (const u of unsubs) u();
  };
}

/**
 * Zero-login Firebase Web SDK writer for a single student submission under
 * `/publicWorkspaces/{workspaceId}/submissions/{docId}` (fallback when REST commit fails).
 */
export async function writePublicSubmissionViaSdk(
  workspaceId: string,
  submission: AnswerSubmission,
): Promise<boolean> {
  const cleanWs = toFirestoreDocId(workspaceId || DEFAULT_PUBLIC_WORKSPACE_ID, 64);
  const docId = toFirestoreDocId(
    submission.id || `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    128,
  );
  const compId = String(submission.competencyId || '1.1').slice(0, 16);
  const compIds = (
    Array.isArray(submission.competencyIds) && submission.competencyIds.length > 0
      ? submission.competencyIds
      : [compId]
  )
    .slice(0, 10)
    .map((c) => String(c).slice(0, 16));

  try {
    await setDoc(doc(db, 'publicWorkspaces', cleanWs, 'submissions', docId), {
      id: docId,
      workspaceId: cleanWs,
      classId: String(submission.classId || 'LOP-8A').slice(0, 64),
      groupId: String(submission.groupId || 'Máy-01 · Nhóm 1').slice(0, 120),
      tabletNumber: Math.max(1, Math.min(10, Math.round(Number(submission.tabletNumber) || 1))),
      groupName: String(submission.groupName || 'Nhóm 1').slice(0, 80),
      lessonId: String(submission.lessonId || 'lesson').slice(0, 80),
      lessonTitle: String(submission.lessonTitle || '').slice(0, 240),
      questionId: String(submission.questionId || 'q').slice(0, 80),
      competencyId: compId,
      competencyIds: compIds,
      userAnswer: String(submission.userAnswer ?? '').slice(0, 1000),
      isCorrect: Boolean(submission.isCorrect),
      basePoints: Math.max(0, Math.min(1000, Math.round(Number(submission.basePoints) || 0))),
      speedBonus: Math.max(0, Math.min(1000, Math.round(Number(submission.speedBonus) || 0))),
      totalPoints: Math.max(0, Math.min(2000, Math.round(Number(submission.totalPoints) || 0))),
      elapsedMs: Math.max(0, Math.min(3_600_000, Math.round(Number(submission.elapsedMs) || 0))),
      submittedAt: String(submission.submittedAt || new Date().toISOString()).slice(0, 64),
      feedbackText: String(submission.feedbackText ?? '').slice(0, 500),
      explanation: String(submission.explanation ?? '').slice(0, 1200),
      syncedFromOffline: Boolean(submission.syncedFromOffline),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Zero-login Firebase Web SDK reader for student submissions across one or more
 * `/publicWorkspaces/{wsId}/submissions` collections (fallback when raw REST fails).
 */
export async function fetchPublicSubmissionsViaSdk(
  workspaceIds: string[],
): Promise<{ ok: boolean; submissions: AnswerSubmission[] }> {
  if (isFirestoreQuotaCooldownActive()) return { ok: false, submissions: [] };
  const uniqueIds = Array.from(
    new Set(workspaceIds.map((w) => toFirestoreDocId(w, 64)).filter(Boolean)),
  );
  if (uniqueIds.length === 0) return { ok: false, submissions: [] };
  const allRows: AnswerSubmission[] = [];
  let anySuccess = false;

  await Promise.all(
    uniqueIds.map(async (wsId) => {
      if (isFirestoreQuotaCooldownActive()) return;
      try {
        const snap = await getDocs(
          query(
            collection(db, 'publicWorkspaces', wsId, 'submissions'),
            where('workspaceId', '==', wsId),
            limit(300),
          ),
        );
        anySuccess = true;
        for (const d of snap.docs) {
          const data = d.data();
          if (!data?.id || !data?.classId || !data?.lessonId || !data?.questionId) continue;
          if (isDemoSeedArtifactId(String(data.id))) continue;
          allRows.push({
            id: String(data.id),
            classId: String(data.classId),
            groupId: String(data.groupId ?? ''),
            tabletNumber: Number(data.tabletNumber ?? 1),
            groupName: String(data.groupName ?? ''),
            lessonId: String(data.lessonId),
            lessonTitle: String(data.lessonTitle ?? ''),
            questionId: String(data.questionId),
            competencyId: String(data.competencyId ?? '1.1'),
            competencyIds: Array.isArray(data.competencyIds)
              ? data.competencyIds.map((c) => String(c))
              : undefined,
            userAnswer: String(data.userAnswer ?? ''),
            isCorrect: Boolean(data.isCorrect),
            basePoints: Number(data.basePoints ?? 0),
            speedBonus: Number(data.speedBonus ?? 0),
            totalPoints: Number(data.totalPoints ?? 0),
            elapsedMs: Number(data.elapsedMs ?? 0),
            submittedAt: String(data.submittedAt ?? normalizeTimestampToIso(data.createdAt)),
            feedbackText: String(data.feedbackText ?? ''),
            explanation: String(data.explanation ?? ''),
            syncedFromOffline: Boolean(data.syncedFromOffline),
          });
        }
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExceeded();
        }
        // Non-fatal: continue querying remaining workspaces
      }
    }),
  );

  return {
    ok: anySuccess,
    submissions: mergeLatestSubmissions([], allRows),
  };
}


