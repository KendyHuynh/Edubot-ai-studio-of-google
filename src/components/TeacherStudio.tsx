import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  BookmarkCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cloud,
  CloudOff,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileUp,
  FlaskConical,
  FolderOpen,
  Gift,
  History,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import { COMPETENCIES_24, COMPETENCY_DOMAINS, getCompetencyById } from '../shared/competencies';
import { CopyDict } from '../shared/i18n';
import { CompetencyCoverageStat } from '../shared/scoring';
import {
  ActivityLog,
  AnswerSubmission,
  ClassRoom,
  Language,
  Lesson,
  PushNotification,
} from '../shared/types';
import {
  defaultShareCodeForUid,
  deleteClassFromFirestore,
  deleteLessonFromFirestore,
  deleteSubmissionsFromCloud,
  fetchTeacherCloudData,
  publishPublicWorkspace,
  PublishPublicWorkspaceResult,
  pushWorkspaceToFirestore,
  saveClassToFirestore,
  saveLessonToFirestore,
  syncOverriddenSubmissionToCloud,
  syncUserProfileToFirestore,
  testFirestoreConnection,
} from '../utils/firestoreSync';
import { formatFirebaseAuthError } from '../utils/authErrors';
import {
  auth,
  firebaseGoogleSignIn,
  logoutGoogle,
} from '../utils/googleDrive';
import {
  apiRequestJson,
  isKnownStaticHostname,
  isStaticHostingEnvironment,
} from '../utils/apiClient';
import {
  generateLessonQuestionsInBrowser,
  loadTeacherGeminiApiKey,
  saveTeacherGeminiApiKey,
} from '../utils/browserGeminiGenerator';
import {
  buildStudentJoinUrl,
  buildTeacherPortalUrl,
  resolveShareableBaseUrl,
} from '../utils/routing';
import { parseJsonTextSafe } from '../utils/safeJson';
import {
  hasStrippedAnswers,
  recoverMissingCorrectAnswers,
} from '../utils/answerRecovery';
import {
  countReadyAnswerKeys,
  forgetAiLesson,
  isAiGeneratedOrCustomLesson,
  loadDeletedLessonIds,
  loadRememberedAiLessons,
  rememberAiLessons,
} from '../utils/aiLessonVault';
import {
  dedupeById,
  isDefaultSeedClassesOnly,
  isDemoSeedClass,
  isLessonAssignedToClass,
  normalizeClassCode,
} from '../utils/firestoreHelpers';
import firebaseConfig from '../../firebase-applet-config.json';
import type { SyncLedgerMeta } from '../shared/seedData';
import { fetchPublicWorkspaceSnapshot } from '../utils/publicFirestoreRest';
import {
  loadStudentPublicMemory,
  saveStudentPublicMemory,
  StudentMemoryMeta,
} from '../utils/studentPublicMemory';
import {
  extractTabletNumberFromGroupId,
  loadClassroomGroupWallet,
} from '../shared/classroomAvatar';
import { AdminSecurityPanel } from './AdminSecurityPanel';
import { AuthErrorBanner } from './AuthErrorBanner';
import { Avatar3DRenderer } from './Avatar3DRenderer';
import { GoogleDrivePanel } from './GoogleDrivePanel';
import { LessonEditorModal } from './LessonEditorModal';
import {
  clearLivePresenterRecovery,
  LivePresenterRecoverySnapshot,
  loadLivePresenterRecovery,
} from '../utils/livePresenterRecovery';
import { LiveQuizPresenterModal } from './LiveQuizPresenterModal';
import { TenGroupArenaHostModal } from './TenGroupArenaHostModal';
import { TeacherLearnersPanel } from './TeacherLearnersPanel';
import { TeacherPreviewModal } from './TeacherPreviewModal';

interface TeacherStudioProps {
  classes: ClassRoom[];
  lessons: Lesson[];
  competencyMatrix: CompetencyCoverageStat[];
  activityLogs: ActivityLog[];
  submissions?: AnswerSubmission[];
  notifications?: PushNotification[];
  syncMeta?: SyncLedgerMeta | null;
  studentMemoryMeta?: StudentMemoryMeta | null;
  sharedAppUrl?: string;
  selectedClassId: string;
  onRefreshData: () => Promise<void>;
  onLockTeacherPortal: () => void;
  copy: CopyDict;
  lang: Language;
}

const SAMPLE_LESSON_TEXT = `Bài học: Công dân số thông minh & An toàn AI (TT 02/2025)
1. Khi tìm kiếm tài liệu học tập trên Internet, học sinh nên sử dụng từ khóa cụ thể kết hợp toán tử tìm kiếm và kiểm tra ít nhất 2 nguồn tin uy tín trước khi chia sẻ.
2. Tuyệt đối không chia sẻ mật khẩu, số điện thoại, địa chỉ nhà hoặc ảnh riêng tư cho người lạ trên mạng xã hội. Bật xác thực 2 bước (2FA) cho tài khoản học tập.
3. Khi sử dụng hình ảnh, bài viết của tác giả khác vào bài thuyết trình nhóm, cần ghi rõ nguồn trích dẫn để tôn trọng bản quyền.
4. Khi dùng công cụ AI hỗ trợ học tập, cần kiểm tra lại sự thật vì AI có thể mắc lỗi "ảo giác", đồng thời không sao chép nguyên văn bài làm của AI để nộp cho thầy cô.`;

export function TeacherStudio({
  classes,
  lessons,
  competencyMatrix,
  activityLogs,
  submissions = [],
  notifications = [],
  syncMeta = null,
  studentMemoryMeta = null,
  sharedAppUrl,
  selectedClassId,
  onRefreshData,
  onLockTeacherPortal,
  copy,
  lang,
}: TeacherStudioProps) {
  const [subTab, setSubTab] = useState<
    'generate' | 'drive' | 'classes' | 'reviews' | 'learners' | 'matrix' | 'history' | 'security'
  >('generate');

  // Lesson upload / AI generator form (default 15 questions)
  const [lessonTitle, setLessonTitle] = useState('');
  const [sourceFileName, setSourceFileName] = useState('TaiLieu_CongDanSo.txt');
  const [textContent, setTextContent] = useState('');
  const [base64Data, setBase64Data] = useState<string | undefined>(undefined);
  const [mimeType, setMimeType] = useState<string | undefined>(undefined);
  const [questionCount, setQuestionCount] = useState(15);
  const [questionStyle, setQuestionStyle] = useState<
    | 'mc_and_true_false'
    | 'true_false_focus'
    | 'multiple_choice_only'
    | 'mc_and_blank'
    | 'mixed'
  >('mc_and_true_false');
  const [targetClassIds, setTargetClassIds] = useState<string[]>(() => {
    const initial = selectedClassId || classes[0]?.id;
    return initial ? [initial] : [];
  });
  const [generating, setGenerating] = useState(false);
  const [genStatus, setGenStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const vaultRestoredRef = useRef(false);

  // Classroom create / edit / delete state
  const [newClassCode, setNewClassCode] = useState('');
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState('Khối 5');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [classSaving, setClassSaving] = useState(false);
  const [classActionError, setClassActionError] = useState<string | null>(null);
  const [editingClass, setEditingClass] = useState<{
    originalId: string;
    id: string;
    name: string;
    grade: string;
    teacherName: string;
  } | null>(null);
  const [confirmDeleteClassId, setConfirmDeleteClassId] = useState<string | null>(null);

  // Lesson editor, isolated Teacher Sandbox preview & delete confirmation
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [previewLesson, setPreviewLesson] = useState<Lesson | null>(null);
  const [presentingLesson, setPresentingLesson] = useState<Lesson | null>(null);
  const [presentingClassId, setPresentingClassId] = useState<string | null>(null);
  const [recoverableLive, setRecoverableLive] = useState<LivePresenterRecoverySnapshot | null>(
    () => loadLivePresenterRecovery(),
  );
  const [arena10Lesson, setArena10Lesson] = useState<Lesson | null>(null);
  const [confirmDeleteLessonId, setConfirmDeleteLessonId] = useState<string | null>(null);
  const [teacherGeminiKey, setTeacherGeminiKey] = useState<string>(() =>
    loadTeacherGeminiApiKey(),
  );
  const [showGeminiKeyBox, setShowGeminiKeyBox] = useState<boolean>(
    () => isKnownStaticHostname() || isStaticHostingEnvironment(),
  );
  const [geminiKeySavedFlash, setGeminiKeySavedFlash] = useState<boolean>(false);

  // Student Submissions Archive & Manual Review/Override state
  const [reviewClassId, setReviewClassId] = useState<string>(
    selectedClassId || classes[0]?.id || '',
  );
  const [reviewLessonId, setReviewLessonId] = useState<string>('');
  const [reviewGroupId, setReviewGroupId] = useState<string>('');
  const [reviewStatus, setReviewStatus] = useState<'all' | 'wrong' | 'correct'>('all');
  const [overridingSubId, setOverridingSubId] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  // Firebase Firestore cloud sync state
  const [cloudUser, setCloudUser] = useState<User | null>(() => auth.currentUser);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [signingInCloud, setSigningInCloud] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
    suggestNewTab?: boolean;
    unauthorizedHost?: string | null;
  } | null>(null);
  const [publicPublishInfo, setPublicPublishInfo] =
    useState<PublishPublicWorkspaceResult | null>(null);
  const [localStudentMemMeta, setLocalStudentMemMeta] =
    useState<StudentMemoryMeta | null>(studentMemoryMeta);
  const [publishingStudentMem, setPublishingStudentMem] = useState(false);
  const [incognitoVerify, setIncognitoVerify] = useState<{
    ok: boolean;
    workspaceId: string;
    classesCount: number;
    lessonsCount: number;
    checkedAt: string;
  } | null>(null);
  const [homeLearnersCount, setHomeLearnersCount] = useState<number>(
    () => syncMeta?.learnersCount ?? 0,
  );
  const cloudSyncingRef = useRef(false);
  const hydratedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (studentMemoryMeta) {
      setLocalStudentMemMeta(studentMemoryMeta);
    }
  }, [studentMemoryMeta]);

  const persistDedicatedStudentMemory = useCallback(
    async (payload: {
      classes: ClassRoom[];
      lessons: Lesson[];
      notifications: PushNotification[];
      workspaceId?: string;
      publishedBy?: string;
    }): Promise<StudentMemoryMeta | null> => {
      // 1) Persist directly into browser's dedicated Student Public Memory (independent of Admin session!)
      const localSaved = saveStudentPublicMemory(payload);
      let resolvedMeta: StudentMemoryMeta | null = localSaved
        ? {
            revision: localSaved.revision,
            publishedAt: localSaved.publishedAt,
            publishedBy: localSaved.publishedBy,
            workspaceId: localSaved.workspaceId,
            classesCount: localSaved.classes.length,
            lessonsCount: localSaved.lessons.length,
          }
        : null;

      // 2) Persist into server's dedicated data/student-public-memory.json (works for ALL incognito tabs on the server!)
      try {
        const res = await apiRequestJson<{ ok?: boolean; memory?: StudentMemoryMeta | null }>(
          '/api/student-memory/publish',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
          lang,
        );
        if (res.ok && res.data?.memory) {
          resolvedMeta = res.data.memory;
        }
      } catch {
        // Non-fatal: browser dedicated memory still saved
      }

      if (resolvedMeta) {
        setLocalStudentMemMeta(resolvedMeta);
      }
      return resolvedMeta;
    },
    [lang],
  );

  const verifyZeroLoginCloudRead = useCallback(async () => {
    try {
      const snap = await fetchPublicWorkspaceSnapshot(firebaseConfig, null);
      if (snap && (snap.classes.length > 0 || snap.lessons.length > 0)) {
        const info = {
          ok: snap.classes.length > 0 && snap.lessons.length > 0,
          workspaceId: snap.workspaceId,
          classesCount: snap.classes.length,
          lessonsCount: snap.lessons.length,
          checkedAt: new Date().toISOString(),
        };
        setIncognitoVerify(info);
        return info;
      }
      const emptyInfo = {
        ok: false,
        workspaceId: 'default',
        classesCount: 0,
        lessonsCount: 0,
        checkedAt: new Date().toISOString(),
      };
      setIncognitoVerify(emptyInfo);
      return emptyInfo;
    } catch {
      return null;
    }
  }, []);

  const [jsonLessonId, setJsonLessonId] = useState<string | null>(null);
  const [revealJsonAnswer, setRevealJsonAnswer] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewTablet, setPreviewTablet] = useState<number>(0);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const [transferStatus, setTransferStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const publishLatestPublicSnapshot = useCallback(
    async (
      uid: string,
      overrides?: {
        updatedLesson?: Lesson;
        deletedLessonId?: string;
        updatedClass?: ClassRoom;
        deletedClassId?: string;
      },
    ): Promise<PublishPublicWorkspaceResult | null> => {
      try {
        let nextClasses = classes;
        let nextLessons = lessons;
        let nextNotifications = notifications;
        let gotAuthoritativeTeacherStore = false;

        // Read directly from teacher-only /api/workspace/export first — NEVER hydrates stale publicWorkspaces
        // and NEVER strips correctAnswer keys!
        try {
          const exportRes = await apiRequestJson<{
            classes?: ClassRoom[];
            lessons?: Lesson[];
          }>('/api/workspace/export', {}, lang);
          if (
            exportRes.ok &&
            Array.isArray(exportRes.data?.classes) &&
            Array.isArray(exportRes.data?.lessons)
          ) {
            nextClasses = exportRes.data.classes;
            nextLessons = exportRes.data.lessons;
            gotAuthoritativeTeacherStore = true;
          }
        } catch {
          // Fall back below
        }

        try {
          const res = await apiRequestJson<{
            classes?: ClassRoom[];
            lessons?: Lesson[];
            notifications?: PushNotification[];
          }>('/api/bootstrap?role=teacher', {}, lang);
          if (res.ok && res.data) {
            if (!gotAuthoritativeTeacherStore && Array.isArray(res.data.classes)) {
              nextClasses = res.data.classes;
            }
            if (!gotAuthoritativeTeacherStore && Array.isArray(res.data.lessons)) {
              nextLessons = res.data.lessons;
              gotAuthoritativeTeacherStore = true;
            }
            if (Array.isArray(res.data.notifications)) {
              nextNotifications = res.data.notifications;
            }
          }
        } catch {
          // Keep current in-memory values
        }

        // Apply exact just-saved override directly so student-facing public snapshot is never behind
        if (overrides?.updatedClass) {
          nextClasses = dedupeById([...nextClasses, overrides.updatedClass]);
        }
        if (overrides?.deletedClassId) {
          nextClasses = nextClasses.filter((c) => c.id !== overrides.deletedClassId);
        }
        if (overrides?.updatedLesson) {
          nextLessons = dedupeById([...nextLessons, overrides.updatedLesson]);
        }
        if (overrides?.deletedLessonId) {
          nextLessons = nextLessons.filter((l) => l.id !== overrides.deletedLessonId);
        }

        const safeLessons = recoverMissingCorrectAnswers(
          nextLessons,
          loadRememberedAiLessons(),
        );
        // Never publish student-sanitized lessons (stripped correctAnswer) to publicWorkspaces
        if (
          hasStrippedAnswers(safeLessons) ||
          (!gotAuthoritativeTeacherStore && hasStrippedAnswers(nextLessons))
        ) {
          return null;
        }

        const wsCode = defaultShareCodeForUid(uid);
        // 1) Always write to website's dedicated Student Public Memory (server + browser) decoupled from Admin
        await persistDedicatedStudentMemory({
          classes: nextClasses,
          lessons: safeLessons,
          notifications: nextNotifications,
          workspaceId: wsCode,
          publishedBy: auth.currentUser?.email ?? undefined,
        });

        // 2) Publish to Cloud publicWorkspaces (`WS-<uid>` AND `default` with automatic legacy-rules fallback)
        const pubRes = await publishPublicWorkspace(
          wsCode,
          uid,
          nextClasses,
          safeLessons,
          nextNotifications,
          submissions,
        );
        setPublicPublishInfo(pubRes);
        await verifyZeroLoginCloudRead();
        if (!pubRes.publishedDefault && pubRes.defaultError) {
          setCloudNotice({
            type: 'err',
            text:
              lang === 'vi'
                ? `Đã ghi vào Bộ nhớ Học sinh nội bộ nhưng chưa cập nhật được kho Cloud mặc định (publicWorkspaces/default) cho học sinh ẩn danh máy khác: ${pubRes.defaultError}`
                : `Saved to local Student Public Memory, but failed to update Cloud publicWorkspaces/default: ${pubRes.defaultError}`,
          });
        }
        return pubRes;
      } catch (err) {
        setCloudNotice({
          type: 'err',
          text:
            err instanceof Error
              ? err.message
              : 'Lỗi xuất bản bài học công khai cho học sinh.',
        });
        return null;
      }
    },
    [classes, lang, lessons, notifications, persistDedicatedStudentMemory, submissions, verifyZeroLoginCloudRead],
  );

  const handlePublishStudentMemoryNow = useCallback(async () => {
    if (publishingStudentMem) return;
    setPublishingStudentMem(true);
    setCloudNotice(null);
    try {
      let nextClasses = classes;
      let nextLessons = lessons;
      let nextNotifications = notifications;
      try {
        const exportRes = await apiRequestJson<{
          classes?: ClassRoom[];
          lessons?: Lesson[];
        }>('/api/workspace/export', {}, lang);
        if (exportRes.ok && Array.isArray(exportRes.data?.classes) && Array.isArray(exportRes.data?.lessons)) {
          nextClasses = exportRes.data.classes;
          nextLessons = exportRes.data.lessons;
        }
      } catch {
        // use props
      }
      const directRealClasses = dedupeById(nextClasses.filter((c) => !isDemoSeedClass(c)));
      const realClasses =
        directRealClasses.length > 0
          ? directRealClasses
          : dedupeById(
              (loadStudentPublicMemory()?.classes ?? []).filter(
                (c) => Boolean(c?.id) && !isDemoSeedClass(c),
              ),
            );
      const safeLessons = dedupeById(
        recoverMissingCorrectAnswers(nextLessons, loadRememberedAiLessons()),
      );
      const wsCode = cloudUser ? defaultShareCodeForUid(cloudUser.uid) : 'default';

      const memMeta = await persistDedicatedStudentMemory({
        classes: realClasses,
        lessons: safeLessons,
        notifications: nextNotifications,
        workspaceId: wsCode,
        publishedBy: cloudUser?.email ?? undefined,
      });

      let pubRes: PublishPublicWorkspaceResult | null = null;
      if (cloudUser && auth.currentUser?.uid === cloudUser.uid && cloudUser.emailVerified) {
        pubRes = await publishPublicWorkspace(
          wsCode,
          cloudUser.uid,
          realClasses,
          safeLessons,
          nextNotifications,
          submissions,
        );
        setPublicPublishInfo(pubRes);
      }

      const verified = await verifyZeroLoginCloudRead();
      if (pubRes && !pubRes.publishedDefault && pubRes.defaultError) {
        setCloudNotice({
          type: 'err',
          text:
            lang === 'vi'
              ? `Đã ghi Bộ nhớ Học sinh nội bộ (#${memMeta?.revision ?? 1}: ${realClasses.length} lớp, ${safeLessons.length} bài), nhưng Cloud công khai (default) bị chặn quyền: ${pubRes.defaultError}. Học sinh máy khác cần mở link kèm ?ws=${wsCode} hoặc Admin chính đăng nhập để mở mặc định.`
              : `Saved local Student Memory (#${memMeta?.revision ?? 1}), but Cloud default was blocked: ${pubRes.defaultError}.`,
        });
      } else if (verified && verified.classesCount > 0 && verified.lessonsCount > 0) {
        setCloudNotice({
          type: 'ok',
          text:
            lang === 'vi'
              ? `Đã ghi nhớ vào Bộ nhớ riêng Học sinh (#${memMeta?.revision ?? 1}) & kiểm tra ẩn danh THÀNH CÔNG: Học sinh không cần đăng nhập thấy ngay ${verified.classesCount} lớp và ${verified.lessonsCount} bài học (${verified.workspaceId})!`
              : `Published to Student Public Memory (#${memMeta?.revision ?? 1}) & verified zero-login access: ${verified.classesCount} classes, ${verified.lessonsCount} lessons (${verified.workspaceId})!`,
        });
        window.setTimeout(() => setCloudNotice(null), 7000);
      } else {
        setCloudNotice({
          type: 'ok',
          text:
            lang === 'vi'
              ? `Đã ghi nhớ ${realClasses.length} lớp và ${safeLessons.length} bài học vào Bộ nhớ riêng Học sinh trên trang web (#${memMeta?.revision ?? 1}). Học sinh trên thiết bị/máy chủ này vẫn dùng bình thường ngay cả khi ngắt Admin!`
              : `Saved ${realClasses.length} classes and ${safeLessons.length} lessons to dedicated Student Public Memory (#${memMeta?.revision ?? 1}).`,
        });
        window.setTimeout(() => setCloudNotice(null), 6000);
      }
      await onRefreshData();
    } catch (err) {
      setCloudNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Lỗi ghi nhớ sang Bộ nhớ Học sinh.',
      });
    } finally {
      setPublishingStudentMem(false);
    }
  }, [
    classes,
    cloudUser,
    lang,
    lessons,
    notifications,
    onRefreshData,
    persistDedicatedStudentMemory,
    publishingStudentMem,
    verifyZeroLoginCloudRead,
  ]);

  const syncWithCloud = useCallback(
    async (user: User, manual = false) => {
      if (cloudSyncingRef.current) return;
      if (!auth.currentUser || auth.currentUser.uid !== user.uid || !user.emailVerified) {
        return;
      }
      cloudSyncingRef.current = true;
      setCloudSyncing(true);
      try {
        const connected = await testFirestoreConnection();
        if (!connected) {
          setCloudNotice({
            type: 'err',
            text:
              lang === 'vi'
                ? 'Firestore đang ngoại tuyến, dữ liệu vẫn được lưu trên Bộ nhớ Học sinh nội bộ.'
                : 'Firestore offline; using dedicated local Student Public Memory.',
          });
          return;
        }
        await syncUserProfileToFirestore(user);
        if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
        const cloudData = await fetchTeacherCloudData(user.uid);
        if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;

        // Also rescue any locally remembered AI/custom lessons not yet in Firestore so students see them too
        const deletedIds = loadDeletedLessonIds();
        const cloudLessonIds = new Set(cloudData.lessons.map((l) => l.id));
        const localVaultMissing = loadRememberedAiLessons().filter(
          (l) =>
            !cloudLessonIds.has(l.id) &&
            !deletedIds.has(l.id) &&
            isAiGeneratedOrCustomLesson(l) &&
            !hasStrippedAnswers([l]),
        );
        const mergedCloudLessons = dedupeById([
          ...cloudData.lessons,
          ...localVaultMissing,
        ]);

        // Rescue real classes from dedicated Student Public Memory when migrating to a fresh
        // Firebase project whose `classes` collection is still empty (0 classes in Cloud)!
        const studentMemSnap = loadStudentPublicMemory();
        const rescuedMemClasses = dedupeById(
          (studentMemSnap?.classes ?? []).filter(
            (c) => Boolean(c?.id) && !isDemoSeedClass(c),
          ),
        );
        const mergedCloudClasses = dedupeById([
          ...cloudData.classes,
          ...(cloudData.classes.length === 0 ? rescuedMemClasses : []),
        ]);

        const cloudIsEmptyNewProject =
          cloudData.classes.length === 0 &&
          cloudData.lessons.length === 0 &&
          cloudData.submissions.length === 0;

        // ALWAYS authoritatively overwrite & deduplicate local store from Firebase when Cloud already
        // contains workspace data — but if migrating to a brand-new empty Firebase project, keep the
        // teacher's existing real local classes, lessons, and submissions so they upload cleanly!
        const wsCode = defaultShareCodeForUid(user.uid);
        if (!cloudIsEmptyNewProject) {
          await apiRequestJson(
            '/api/sync/cloud-hydrate',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...cloudData,
                classes: mergedCloudClasses,
                lessons: mergedCloudLessons,
                authoritativeCloud: true,
                workspaceId: wsCode,
                ownerUid: user.uid,
                ownerEmail: user.email ?? undefined,
                source: 'firestore_teacher',
              }),
            },
            lang,
          );
          await onRefreshData();
          if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
        }

        // Always read freshly hydrated teacher store directly via /api/workspace/export (never stripped)
        let freshClasses: ClassRoom[] = mergedCloudClasses;
        let freshLessons: Lesson[] = mergedCloudLessons;
        let freshSubmissions: AnswerSubmission[] = cloudData.submissions;
        let freshNotifications: PushNotification[] = cloudData.notifications;
        let freshLogs: ActivityLog[] = cloudData.activityLogs;
        try {
          const [exportRes, freshRes] = await Promise.all([
            apiRequestJson<{ classes?: ClassRoom[]; lessons?: Lesson[] }>(
              '/api/workspace/export',
              {},
              lang,
            ),
            apiRequestJson<{
              classes?: ClassRoom[];
              lessons?: Lesson[];
              submissions?: AnswerSubmission[];
              notifications?: PushNotification[];
              activityLogs?: ActivityLog[];
            }>('/api/bootstrap?role=teacher&refresh=1', {}, lang),
          ]);
          if (exportRes.ok && exportRes.data) {
            if (Array.isArray(exportRes.data.classes)) freshClasses = exportRes.data.classes;
            if (Array.isArray(exportRes.data.lessons)) freshLessons = exportRes.data.lessons;
          } else if (freshRes.ok && freshRes.data) {
            if (Array.isArray(freshRes.data.classes)) freshClasses = freshRes.data.classes;
            if (Array.isArray(freshRes.data.lessons)) freshLessons = freshRes.data.lessons;
          }
          if (freshRes.ok && freshRes.data) {
            if (Array.isArray(freshRes.data.submissions)) freshSubmissions = freshRes.data.submissions;
            if (Array.isArray(freshRes.data.notifications)) freshNotifications = freshRes.data.notifications;
            if (Array.isArray(freshRes.data.activityLogs)) freshLogs = freshRes.data.activityLogs;
          }
        } catch {
          // Keep cloudData fallback
        }

        const directRealClasses = dedupeById(
          freshClasses.filter((c) => !isDemoSeedClass(c)),
        );
        const realFreshClasses =
          directRealClasses.length > 0 ? directRealClasses : rescuedMemClasses;
        const safeLessons = dedupeById(
          recoverMissingCorrectAnswers(freshLessons, [
            ...cloudData.lessons,
            ...loadRememberedAiLessons(),
          ]),
        );
        const canSafelyPushLessons = safeLessons.length > 0 && !hasStrippedAnswers(safeLessons);
        const canSafelyPushClasses =
          realFreshClasses.length > 0 && !isDefaultSeedClassesOnly(realFreshClasses);
        const effectiveClasses = canSafelyPushClasses ? realFreshClasses : mergedCloudClasses;
        const effectiveLessons = canSafelyPushLessons ? safeLessons : cloudData.lessons;
        if (canSafelyPushLessons) {
          rememberAiLessons(safeLessons);
        }

        // Mirror immediately into website's dedicated Student Public Memory (works even when Admin disconnects!)
        await persistDedicatedStudentMemory({
          classes: effectiveClasses,
          lessons: effectiveLessons,
          notifications: freshNotifications,
          workspaceId: wsCode,
          publishedBy: user.email ?? undefined,
        });

        const existingLogIds = new Set(cloudData.activityLogs.map((l) => l.id));
        await pushWorkspaceToFirestore(
          user.uid,
          {
            classes: canSafelyPushClasses ? realFreshClasses : [],
            lessons: canSafelyPushLessons ? safeLessons : [],
            submissions: freshSubmissions,
            notifications: freshNotifications,
            activityLogs: freshLogs,
          },
          existingLogIds,
        );
        if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;

        // ALWAYS publish public workspace (`WS-<uid>` AND `default`) so zero-login / incognito students
        // immediately see all real classes, assigned lessons, and per-tablet Avatar 3D scores with 0 extra reads!
        let pubRes: PublishPublicWorkspaceResult | null = null;
        if (effectiveClasses.length > 0 || effectiveLessons.length > 0) {
          pubRes = await publishPublicWorkspace(
            wsCode,
            user.uid,
            effectiveClasses,
            effectiveLessons,
            freshNotifications,
            freshSubmissions,
          );
          setPublicPublishInfo(pubRes);
        }
        const verified = await verifyZeroLoginCloudRead();
        hydratedUidRef.current = user.uid;

        if (pubRes && !pubRes.publishedDefault && pubRes.defaultError) {
          setCloudNotice({
            type: 'err',
            text:
              lang === 'vi'
                ? `Đã ghi Bộ nhớ Học sinh nội bộ (${effectiveClasses.length} lớp, ${effectiveLessons.length} bài) nhưng CHƯA cập nhật được Cloud công khai (default) cho học sinh ẩn danh máy khác: ${pubRes.defaultError}. Hãy dùng tài khoản Admin chính hoặc gửi link kèm ?ws=${wsCode}.`
                : `Saved local Student Memory (${effectiveClasses.length} classes, ${effectiveLessons.length} lessons) but failed to publish default public workspace: ${pubRes.defaultError}.`,
          });
        } else if (manual) {
          setCloudNotice({
            type: 'ok',
            text:
              lang === 'vi'
                ? `Đã đồng bộ & ghi nhớ sang Bộ nhớ Học sinh (${effectiveClasses.length} lớp thật, ${effectiveLessons.length} bài học, ${freshSubmissions.length} bài làm). ${
                    verified && verified.classesCount > 0
                      ? `Kiểm tra ẩn danh: thấy ngay ${verified.classesCount} lớp · ${verified.lessonsCount} bài!`
                      : `Mã chia sẻ: ${wsCode}.`
                  }`
                : `Synced & saved to Student Public Memory (${effectiveClasses.length} classes, ${effectiveLessons.length} lessons, ${freshSubmissions.length} submissions).`,
          });
          window.setTimeout(() => setCloudNotice(null), 7000);
        }
      } catch (err) {
        if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
          return;
        }
        setCloudNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Lỗi đồng bộ Firestore.',
        });
      } finally {
        cloudSyncingRef.current = false;
        setCloudSyncing(false);
      }
    },
    [lang, onRefreshData, persistDedicatedStudentMemory, verifyZeroLoginCloudRead],
  );

  const syncWithCloudRef = useRef(syncWithCloud);
  useEffect(() => {
    syncWithCloudRef.current = syncWithCloud;
  }, [syncWithCloud]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      if (user && hydratedUidRef.current !== user.uid) {
        syncWithCloudRef.current(user, false);
      }
    });
    return () => unsub();
  }, []);

  // Publish per-tablet Avatar 3D points & lesson progress summary ONLY when Teacher explicitly
  // refreshes session points, copies a class join link, or clicks `Phiên mới` (zero mid-lesson auto-writes!).
  const [refreshingSessionPoints, setRefreshingSessionPoints] = useState(false);
  const [sessionPointsRefreshed, setSessionPointsRefreshed] = useState(false);
  const lastPublishedSubsSigRef = useRef<string>('');
  const handleRefreshSessionPoints = useCallback(
    async (force = true) => {
      if (!cloudUser?.emailVerified || auth.currentUser?.uid !== cloudUser.uid) return;
      const realClasses = classes.filter((c) => !isDemoSeedClass(c));
      if (realClasses.length === 0) return;
      const totalPts = submissions.reduce((sum, s) => sum + (Number(s.totalPoints) || 0), 0);
      const sig = `${cloudUser.uid}:${realClasses.length}:${submissions.length}:${totalPts}`;
      if (!force && sig === lastPublishedSubsSigRef.current) return;
      setRefreshingSessionPoints(true);
      try {
        const wsCode = defaultShareCodeForUid(cloudUser.uid);
        const pubRes = await publishPublicWorkspace(
          wsCode,
          cloudUser.uid,
          realClasses,
          lessons,
          notifications,
          submissions,
        );
        if (pubRes.publishedPersonal || pubRes.publishedDefault) {
          lastPublishedSubsSigRef.current = sig;
          setPublicPublishInfo(pubRes);
          setSessionPointsRefreshed(true);
          window.setTimeout(() => setSessionPointsRefreshed(false), 3500);
        }
      } catch {
        // Non-fatal
      } finally {
        setRefreshingSessionPoints(false);
      }
    },
    [classes, cloudUser, lessons, notifications, submissions],
  );

  // Keep targetClassIds aligned with real synced classes instead of stale placeholder IDs
  useEffect(() => {
    if (classes.length === 0) return;
    const validIds = new Set(classes.map((c) => c.id));
    setTargetClassIds((prev) => {
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length > 0) return kept;
      const fallback = selectedClassId && validIds.has(selectedClassId) ? selectedClassId : classes[0].id;
      return [fallback];
    });
  }, [classes, selectedClassId]);

  // Automatically back up every teacher lesson with valid answer keys to persistent browser vault
  useEffect(() => {
    if (lessons.length > 0 && !hasStrippedAnswers(lessons)) {
      rememberAiLessons(lessons);
    }
  }, [lessons]);

  // Restore any remembered AI/custom lessons missing from the active store (e.g. after server restart)
  useEffect(() => {
    if (vaultRestoredRef.current) return;
    vaultRestoredRef.current = true;
    const remembered = loadRememberedAiLessons();
    if (remembered.length === 0) return;
    const deletedIds = new Set(loadDeletedLessonIds());
    const currentIds = new Set(lessons.map((l) => l.id));
    const missing = remembered.filter(
      (l) => !currentIds.has(l.id) && !deletedIds.has(l.id) && isAiGeneratedOrCustomLesson(l),
    );
    if (missing.length === 0) return;

    void (async () => {
      try {
        const res = await apiRequestJson(
          '/api/workspace/import',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ classes: [], lessons: missing }),
          },
          lang,
        );
        if (res.ok) {
          if (auth.currentUser?.emailVerified) {
            for (const lesson of missing) {
              await saveLessonToFirestore(lesson, auth.currentUser.uid).catch(() => undefined);
            }
            await publishLatestPublicSnapshot(auth.currentUser.uid);
          }
          await onRefreshData();
        }
      } catch {
        // Non-fatal fallback
      }
    })();
  }, [lang, lessons, onRefreshData, publishLatestPublicSnapshot]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const currentPathname =
    typeof window !== 'undefined' ? window.location.pathname : '/';
  const shareOrigin = resolveShareableBaseUrl(origin, currentPathname, sharedAppUrl);
  const shareCode = cloudUser ? defaultShareCodeForUid(cloudUser.uid) : null;

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      // Clipboard may be restricted in headless contexts
    }
  };

  const handleExportWorkspace = async () => {
    try {
      setTransferStatus(null);
      let exportPayload: { exportedAt: string; classes: ClassRoom[]; lessons: Lesson[] };
      try {
        const res = await apiRequestJson<{
          exportedAt: string;
          classes: ClassRoom[];
          lessons: Lesson[];
        }>('/api/workspace/export', {}, lang);
        if (!res.ok) throw new Error('Export fallback');
        exportPayload = res.data;
      } catch {
        exportPayload = {
          exportedAt: new Date().toISOString(),
          classes,
          lessons,
        };
      }
      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `edubot-cong-dan-so-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setTransferStatus({
        type: 'ok',
        text:
          lang === 'vi'
            ? 'Đã tải xuống file cấu hình Lớp & Bài học (.json). Hãy mở bản Share App / GitHub Pages và bấm "Nhập file (.json)".'
            : 'Downloaded workspace JSON. Import it inside your Share App or GitHub Pages Teacher Portal.',
      });
    } catch (err) {
      setTransferStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Lỗi xuất file JSON.',
      });
    }
  };

  const handleImportWorkspaceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setTransferStatus(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = parseJsonTextSafe<Record<string, unknown>>(
          String(reader.result ?? '{}'),
          lang,
        );
        const res = await apiRequestJson<{
          ok?: boolean;
          importedClasses?: number;
          importedLessons?: number;
          error?: string;
        }>(
          '/api/workspace/import',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(parsed),
          },
          lang,
        );
        const data = res.data;
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || 'Tệp JSON không đúng định dạng.');
        }
        await onRefreshData();
        if (cloudUser) {
          await publishLatestPublicSnapshot(cloudUser.uid);
        }
        setTransferStatus({
          type: 'ok',
          text:
            lang === 'vi'
              ? `Đã nhập thành công ${data.importedClasses ?? 0} lớp học và ${data.importedLessons ?? 0} bài học!`
              : `Imported ${data.importedClasses ?? 0} classes & ${data.importedLessons ?? 0} lessons!`,
        });
      } catch (err) {
        setTransferStatus({
          type: 'err',
          text: err instanceof Error ? err.message : 'Không thể đọc tệp JSON.',
        });
      }
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceFileName(file.name);
    if (!lessonTitle) {
      setLessonTitle(file.name.replace(/\.[^.]+$/, ''));
    }

    const isTextLike =
      file.type.startsWith('text/') ||
      /\.(txt|md|csv|json)$/i.test(file.name);

    const reader = new FileReader();
    if (isTextLike) {
      reader.onload = () => {
        setTextContent(String(reader.result ?? ''));
        setBase64Data(undefined);
        setMimeType(undefined);
      };
      reader.readAsText(file);
    } else {
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const commaIdx = result.indexOf(',');
        setBase64Data(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        setMimeType(file.type || 'application/pdf');
      };
      reader.readAsDataURL(file);
    }
  };

  const toggleTargetClass = (cid: string) => {
    setTargetClassIds((prev) =>
      prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid],
    );
  };

  const handleGenerateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textContent.trim() && !base64Data) {
      setGenStatus({
        type: 'err',
        text:
          lang === 'vi'
            ? 'Vui lòng tải lên tệp bài học hoặc dán nội dung bài học.'
            : 'Please upload a lesson file or paste lesson text.',
      });
      return;
    }

    setGenerating(true);
    setGenStatus(null);
    try {
      let createdLesson: Lesson | null = null;
      let usedBrowserGemini = false;
      const cleanLocalKey = teacherGeminiKey.trim();

      // 1) Try AI Studio / Express backend first when not on a guaranteed static host (github.io)
      let needsBrowserFallback = isKnownStaticHostname();
      if (!needsBrowserFallback) {
        const res = await apiRequestJson<{ lesson?: Lesson; error?: string }>(
          '/api/lessons/generate',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: lessonTitle.trim() || undefined,
              sourceFileName,
              textContent: textContent.trim() || undefined,
              base64Data,
              mimeType,
              questionCount,
              questionStyle,
              assignedClassIds: targetClassIds,
              language: lang,
            }),
          },
          lang,
        );
        if (res.ok && res.data?.lesson) {
          createdLesson = res.data.lesson;
        } else if (
          res.fromStaticFallback ||
          res.status === 503 ||
          /GEMINI_API_KEY/i.test(res.data?.error || '')
        ) {
          needsBrowserFallback = true;
        } else {
          throw new Error(res.data?.error || 'Không thể tạo bài học.');
        }
      }

      // 2) On GitHub Pages (or when backend lacks GEMINI_API_KEY), call Gemini directly from Teacher's browser using Teacher's local API Key!
      if (!createdLesson && needsBrowserFallback) {
        if (!cleanLocalKey) {
          setShowGeminiKeyBox(true);
          throw new Error(
            lang === 'vi'
              ? 'Trang đang chạy trên GitHub Pages (hoặc máy chủ chưa cấu hình GEMINI_API_KEY). Thầy/Cô hãy dán Gemini API Key miễn phí từ Google AI Studio vào ô "Gemini API Key của GV" ngay bên trên rồi bấm Tạo lại nhé!'
              : 'Running on GitHub Pages (or server has no GEMINI_API_KEY). Paste your free Gemini API Key from Google AI Studio into the box above and click Generate again!',
          );
        }
        saveTeacherGeminiApiKey(cleanLocalKey);
        const generated = await generateLessonQuestionsInBrowser(
          {
            title: lessonTitle.trim() || undefined,
            sourceFileName: sourceFileName || 'BaiHoc_CongDanSo.txt',
            textContent: textContent.trim() || undefined,
            base64Data,
            mimeType,
            questionCount,
            questionStyle,
            language: lang,
          },
          cleanLocalKey,
        );
        const targetClasses =
          targetClassIds.length > 0
            ? targetClassIds
            : classes[0]?.id
              ? [classes[0].id]
              : [];
        const draftLesson: Lesson = {
          id: `lesson-${Date.now()}`,
          title: generated.title,
          topic: generated.topic,
          sourceFileName: sourceFileName || 'BaiHoc_CongDanSo.txt',
          summary: generated.summary,
          assignedClassIds: targetClasses,
          createdAt: new Date().toISOString(),
          questions: generated.questions,
        };
        const saveRes = await apiRequestJson<{ lesson?: Lesson; error?: string }>(
          '/api/lessons/save-generated',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lesson: draftLesson }),
          },
          lang,
        );
        createdLesson = saveRes.ok && saveRes.data?.lesson ? saveRes.data.lesson : draftLesson;
        usedBrowserGemini = true;
      }

      if (!createdLesson) {
        throw new Error('Không thể tạo bài học.');
      }

      // Permanently remember this AI-generated lesson + pre-saved answer keys in local vault
      rememberAiLessons([createdLesson]);

      if (cloudUser) {
        await saveLessonToFirestore(createdLesson, cloudUser.uid);
        await publishLatestPublicSnapshot(cloudUser.uid, { updatedLesson: createdLesson });
      }
      await onRefreshData();
      setGenStatus({
        type: 'ok',
        text:
          lang === 'vi'
            ? `Đã tạo và ghi nhớ "${createdLesson.title}" (${createdLesson.questions.length} câu kèm đáp án sẵn${usedBrowserGemini ? ' · Gemini AI trực tiếp' : ''}) tới lớp ${createdLesson.assignedClassIds.join(', ')}!`
            : `Generated & saved "${createdLesson.title}" (${createdLesson.questions.length} pre-keyed questions${usedBrowserGemini ? ' · Direct Gemini AI' : ''}) for ${createdLesson.assignedClassIds.join(', ')}!`,
      });
      setLessonTitle('');
      setTextContent('');
      setBase64Data(undefined);
    } catch (err) {
      setGenStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Lỗi tạo câu hỏi AI.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleLessonClass = async (lesson: Lesson, cid: string) => {
    const normCid = normalizeClassCode(cid);
    const exists = isLessonAssignedToClass(lesson, normCid);
    const nextIds = exists
      ? lesson.assignedClassIds.filter((x) => normalizeClassCode(x) !== normCid)
      : Array.from(new Set([...lesson.assignedClassIds.map((x) => normalizeClassCode(x)), normCid]));
    const res = await apiRequestJson<{ lesson?: Lesson }>(
      `/api/lessons/${lesson.id}/assign`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classIds: nextIds }),
      },
      lang,
    );
    if (res.ok && res.data?.lesson) {
      rememberAiLessons([res.data.lesson]);
      if (cloudUser) {
        try {
          await saveLessonToFirestore(res.data.lesson, cloudUser.uid);
          const pubRes = await publishLatestPublicSnapshot(cloudUser.uid, {
            updatedLesson: res.data.lesson,
          });
          if (pubRes?.publishedDefault) {
            setCloudNotice({
              type: 'ok',
              text:
                lang === 'vi'
                  ? `Đã cập nhật giao bài "${res.data.lesson.title}" cho lớp ${normCid} và xuất bản công khai cho học sinh không cần đăng nhập!`
                  : `Updated assignment for "${res.data.lesson.title}" (${normCid}) and published for zero-login students!`,
            });
            window.setTimeout(() => setCloudNotice(null), 4000);
          }
        } catch (err) {
          setCloudNotice({
            type: 'err',
            text:
              err instanceof Error
                ? err.message
                : 'Lỗi lưu phân công bài học lên Firestore.',
          });
        }
      } else {
        setCloudNotice({
          type: 'err',
          text:
            lang === 'vi'
              ? `Đã giao bài cho lớp ${normCid} trên máy này. Hãy bấm "Kết nối lưu trữ Cloud Firestore" để học sinh mở ẩn danh/máy khác thấy ngay bài học này!`
              : `Assigned to ${normCid} locally. Connect Cloud Firestore so incognito/other student devices receive this lesson immediately.`,
        });
      }
    }
    await onRefreshData();
  };

  const handleDeleteLesson = async (id: string) => {
    forgetAiLesson(id);
    await apiRequestJson(`/api/lessons/${id}`, { method: 'DELETE' }, lang);
    setConfirmDeleteLessonId(null);
    if (cloudUser) {
      await deleteLessonFromFirestore(id);
      await publishLatestPublicSnapshot(cloudUser.uid, { deletedLessonId: id });
    }
    await onRefreshData();
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassCode.trim() || !newClassName.trim()) return;
    setClassSaving(true);
    setClassActionError(null);
    try {
      const res = await apiRequestJson<{ classRoom?: ClassRoom; error?: string }>(
        '/api/classes',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: newClassCode.trim(),
            name: newClassName.trim(),
            grade: newClassGrade.trim(),
            teacherName: newTeacherName.trim() || 'Giáo viên',
          }),
        },
        lang,
      );
      const data = res.data;
      if (!res.ok) {
        throw new Error(data?.error || 'Không thể lưu lớp học.');
      }
      if (cloudUser && data?.classRoom) {
        await saveClassToFirestore(data.classRoom, cloudUser.uid);
        await publishLatestPublicSnapshot(cloudUser.uid, { updatedClass: data.classRoom });
      }
      setNewClassCode('');
      setNewClassName('');
      setNewTeacherName('');
      await onRefreshData();
    } catch (err) {
      setClassActionError(
        err instanceof Error ? err.message : 'Lỗi lưu lớp học.',
      );
    } finally {
      setClassSaving(false);
    }
  };

  const handleSaveEditedClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass) return;
    setClassSaving(true);
    setClassActionError(null);
    try {
      const res = await apiRequestJson<{
        classRoom?: ClassRoom;
        oldId?: string;
        error?: string;
      }>(
        `/api/classes/${encodeURIComponent(editingClass.originalId)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            newId: editingClass.id.trim(),
            name: editingClass.name.trim(),
            grade: editingClass.grade.trim(),
            teacherName: editingClass.teacherName.trim(),
          }),
        },
        lang,
      );
      const data = res.data;
      if (!res.ok || !data?.classRoom) {
        throw new Error(data?.error || 'Không thể cập nhật lớp học.');
      }
      if (cloudUser) {
        if (data.oldId && data.oldId !== data.classRoom.id) {
          await deleteClassFromFirestore(data.oldId);
          // Re-save lessons whose assignedClassIds cascaded from oldId -> newId so Firestore stays aligned
          const exportRes = await apiRequestJson<{ lessons?: Lesson[] }>(
            '/api/workspace/export',
            {},
            lang,
          ).catch(() => null);
          const cascadedLessons = exportRes?.ok && Array.isArray(exportRes.data?.lessons)
            ? exportRes.data.lessons.filter((l) => isLessonAssignedToClass(l, data.classRoom!.id))
            : [];
          for (const lesson of cascadedLessons) {
            await saveLessonToFirestore(lesson, cloudUser.uid).catch(() => undefined);
          }
        }
        await saveClassToFirestore(data.classRoom, cloudUser.uid);
        await publishLatestPublicSnapshot(cloudUser.uid, {
          updatedClass: data.classRoom,
          ...(data.oldId && data.oldId !== data.classRoom.id ? { deletedClassId: data.oldId } : {}),
        });
      }
      setEditingClass(null);
      await onRefreshData();
    } catch (err) {
      setClassActionError(
        err instanceof Error ? err.message : 'Lỗi cập nhật lớp học.',
      );
    } finally {
      setClassSaving(false);
    }
  };

  const handleDeleteClass = async (classId: string) => {
    setClassActionError(null);
    try {
      const res = await apiRequestJson<{ ok?: boolean; error?: string }>(
        `/api/classes/${encodeURIComponent(classId)}`,
        { method: 'DELETE' },
        lang,
      );
      const data = res.data;
      if (!res.ok) {
        throw new Error(data?.error || 'Không thể xóa lớp học.');
      }
      setConfirmDeleteClassId(null);
      if (cloudUser) {
        await deleteClassFromFirestore(classId);
        await publishLatestPublicSnapshot(cloudUser.uid, { deletedClassId: classId });
      }
      await onRefreshData();
    } catch (err) {
      setClassActionError(
        err instanceof Error ? err.message : 'Lỗi xóa lớp học.',
      );
    }
  };

  // Sync reviewClassId when classes list loads
  useEffect(() => {
    if (classes.length === 0) return;
    setReviewClassId((prev) =>
      prev && classes.some((c) => c.id === prev) ? prev : classes[0].id,
    );
  }, [classes]);

  const handleOverrideSubmission = async (sub: AnswerSubmission, nextIsCorrect: boolean) => {
    setOverridingSubId(sub.id);
    setReviewNotice(null);
    try {
      const res = await apiRequestJson<{
        submission?: AnswerSubmission;
        error?: string;
      }>(
        `/api/submissions/${encodeURIComponent(sub.id)}/override`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isCorrect: nextIsCorrect }),
        },
        lang,
      );
      if (!res.ok || !res.data?.submission) {
        throw new Error(res.data?.error || 'Không thể cập nhật kết quả chấm.');
      }
      if (cloudUser) {
        try {
          await syncOverriddenSubmissionToCloud(res.data.submission, cloudUser.uid);
        } catch {
          // Non-fatal
        }
      }
      await onRefreshData();
      setReviewNotice(
        lang === 'vi'
          ? `Đã cập nhật điểm phúc khảo cho ${sub.groupId}: ${
              nextIsCorrect ? `Công nhận đúng (+${res.data.submission.totalPoints}đ)` : 'Chấm chưa đúng (0đ)'
            }.`
          : `Updated grade for ${sub.groupId}: ${
              nextIsCorrect ? `Accepted (+${res.data.submission.totalPoints} pts)` : 'Marked wrong (0 pts)'
            }.`,
      );
      window.setTimeout(() => setReviewNotice(null), 5000);
    } catch (err) {
      setReviewNotice(err instanceof Error ? err.message : 'Lỗi phúc khảo.');
    } finally {
      setOverridingSubId(null);
    }
  };

  const [deletingBulkSubs, setDeletingBulkSubs] = useState(false);

  const handleDeleteSingleSubmission = async (sub: AnswerSubmission) => {
    const confirmMsg =
      lang === 'vi'
        ? `Xóa kết quả câu này của ${sub.groupId} (${sub.lessonTitle || sub.lessonId}) để mở khóa cho máy làm lại?`
        : `Delete this submission from ${sub.groupId} so the tablet can re-answer this question?`;
    if (!window.confirm(confirmMsg)) return;

    setOverridingSubId(sub.id);
    setReviewNotice(null);
    try {
      const res = await apiRequestJson<{
        ok?: boolean;
        deletedIds?: string[];
        error?: string;
      }>(
        `/api/submissions/${encodeURIComponent(sub.id)}`,
        { method: 'DELETE' },
        lang,
      );
      if (!res.ok) {
        throw new Error(res.data?.error || 'Không thể xóa kết quả câu trả lời.');
      }
      if (cloudUser) {
        await deleteSubmissionsFromCloud([sub.id], cloudUser.uid).catch(() => undefined);
      }
      await onRefreshData();
      setReviewNotice(
        lang === 'vi'
          ? `Đã xóa 1 câu trả lời của ${sub.groupId} và mở khóa làm lại! (Nhắc máy học sinh bấm Tải lại trang nếu đang mở sẵn).`
          : `Deleted 1 answer from ${sub.groupId} and unlocked re-attempt!`,
      );
      window.setTimeout(() => setReviewNotice(null), 6000);
    } catch (err) {
      setReviewNotice(err instanceof Error ? err.message : 'Lỗi khi xóa kết quả.');
    } finally {
      setOverridingSubId(null);
    }
  };

  const handleDeleteBulkSubmissions = async (targetSubs: AnswerSubmission[], scopeLabel: string) => {
    if (targetSubs.length === 0 || deletingBulkSubs) return;
    const confirmMsg =
      lang === 'vi'
        ? `Bạn có chắc muốn xóa ${targetSubs.length} kết quả của "${scopeLabel}" để mở khóa cho máy làm lại từ đầu? Thao tác này cũng xóa trên Đám mây (Cloud Firestore) và không thể hoàn tác.`
        : `Delete ${targetSubs.length} submission(s) for "${scopeLabel}" to unlock re-attempt? This also removes them from Cloud Firestore and cannot be undone.`;
    if (!window.confirm(confirmMsg)) return;

    setDeletingBulkSubs(true);
    setReviewNotice(null);
    try {
      const ids = targetSubs.map((s) => s.id);
      const res = await apiRequestJson<{
        ok?: boolean;
        deletedIds?: string[];
        deletedCount?: number;
        error?: string;
      }>(
        '/api/submissions/delete-bulk',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids }),
        },
        lang,
      );
      if (!res.ok) {
        throw new Error(res.data?.error || 'Không thể xóa danh sách kết quả.');
      }
      if (cloudUser) {
        await deleteSubmissionsFromCloud(ids, cloudUser.uid).catch(() => undefined);
      }
      await onRefreshData();
      setReviewNotice(
        lang === 'vi'
          ? `Đã xóa ${res.data?.deletedCount ?? ids.length} kết quả (${scopeLabel}) trên máy & Đám mây — đã mở khóa làm lại! Máy học sinh chỉ cần Tải lại trang (F5) là làm bài mới được ngay.`
          : `Deleted ${res.data?.deletedCount ?? ids.length} submission(s) (${scopeLabel}) locally & on Cloud — unlocked for re-attempt!`,
      );
      window.setTimeout(() => setReviewNotice(null), 7000);
    } catch (err) {
      setReviewNotice(err instanceof Error ? err.message : 'Lỗi khi xóa hàng loạt.');
    } finally {
      setDeletingBulkSubs(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto space-y-6">
      {/* Sub-navigation bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-sky-700">
            {lang === 'vi'
              ? 'Bước 2 & Quản trị · Giáo viên'
              : 'Step 2 & Admin · Teacher Studio'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900">{copy.teacherTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setSubTab('generate')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                subTab === 'generate'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileUp className="w-4 h-4" />
              <span>{lang === 'vi' ? 'Tạo bài học AI' : 'AI Lesson Gen'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('drive')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                subTab === 'drive'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderOpen className="w-4 h-4" />
              <span>Google Drive</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('classes')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                subTab === 'classes'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>{lang === 'vi' ? 'Lớp & Giao bài' : 'Classes & Reuse'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('reviews')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                subTab === 'reviews'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>
                {lang === 'vi'
                  ? `Bài làm & Phúc khảo (${submissions.length})`
                  : `Submissions (${submissions.length})`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('learners')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                subTab === 'learners'
                  ? 'bg-white text-amber-800 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Gift className="w-4 h-4 text-amber-600" />
              <span>
                {lang === 'vi'
                  ? `Tự đánh giá & Vinh danh${homeLearnersCount > 0 ? ` (${homeLearnersCount})` : ''}`
                  : `Self-Study & Honors${homeLearnersCount > 0 ? ` (${homeLearnersCount})` : ''}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('matrix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                subTab === 'matrix'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span>{lang === 'vi' ? '24 Năng lực' : '24 Competencies'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                subTab === 'history'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4" />
              <span>{lang === 'vi' ? 'Lịch sử hoạt động' : 'Activity Log'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('security')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                subTab === 'security'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>{lang === 'vi' ? 'Bảo mật & Admin' : 'Security & Admin'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onLockTeacherPortal}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{lang === 'vi' ? 'Khóa cổng GV' : 'Lock Portal'}</span>
          </button>
        </div>
      </div>

      {/* Recoverable Live Presentation Banner (if browser reloaded / Wi-Fi dropped mid-session) */}
      {!presentingLesson && recoverableLive && (() => {
        const matchedLesson = lessons.find((l) => l.id === recoverableLive.lessonId);
        if (!matchedLesson) return null;
        const uniqueTeams = new Set(recoverableLive.submissions.map((s) => s.groupId)).size;
        return (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <Radio className="w-5 h-5 text-rose-600 animate-pulse shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-amber-950 truncate">
                  {lang === 'vi'
                    ? `Phiên Trình chiếu đang chạy dở · Lớp ${recoverableLive.classId} · Câu ${recoverableLive.questionIndex + 1}/${matchedLesson.questions.length}`
                    : `Interrupted Live Session · Class ${recoverableLive.classId} · Q${recoverableLive.questionIndex + 1}/${matchedLesson.questions.length}`}
                </p>
                <p className="text-xs text-amber-800 truncate">
                  {matchedLesson.title}
                  {uniqueTeams > 0
                    ? lang === 'vi'
                      ? ` · Đang lưu an toàn BXH của ${uniqueTeams} nhóm (${recoverableLive.submissions.length} lượt nộp)`
                      : ` · Preserved leaderboard for ${uniqueTeams} teams`
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPresentingClassId(recoverableLive.classId);
                  setPresentingLesson(matchedLesson);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Tiếp tục trình chiếu & giữ BXH' : 'Resume Live Session'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  clearLivePresenterRecovery();
                  setRecoverableLive(null);
                }}
                className="px-3 py-2 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
              >
                {lang === 'vi' ? 'Bỏ qua' : 'Dismiss'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Persistent Cloud Storage (Firestore) Status Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {cloudUser ? (
              <Cloud className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <CloudOff className="w-5 h-5 text-slate-400 shrink-0" />
            )}
            <div>
              <p className="text-xs sm:text-sm font-semibold text-slate-900">
                {cloudUser
                  ? lang === 'vi'
                    ? `Lưu trữ Đám mây Firestore đang bật (${cloudUser.email})`
                    : `Firestore Cloud Storage Active (${cloudUser.email})`
                  : isStaticHostingEnvironment()
                    ? lang === 'vi'
                      ? 'Dữ liệu đang lưu trên trình duyệt (Chế độ Static / GitHub Pages — bật Cloud Firestore để đồng bộ nhiều máy)'
                      : 'Stored locally in browser (Static / GitHub Pages mode — enable Firestore to sync across devices)'
                    : lang === 'vi'
                      ? 'Dữ liệu đang lưu trên máy chủ web (Đăng nhập Google chỉ dành cho Giáo viên sao lưu Firestore)'
                      : 'Stored on web server (Teacher-only Google Sign-In for Firestore backup)'}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {cloudUser && shareCode
                  ? lang === 'vi'
                    ? `Đã tự động xuất bản lên Cloud (mặc định + mã ${shareCode}) · Không tạo lớp ảo, luôn ghi đè khử trùng từ Firebase.`
                    : `Auto-published to Cloud (default + ${shareCode}) · Zero virtual classes, deduplicated directly from Firebase.`
                  : lang === 'vi'
                    ? 'Học sinh mở link web sẽ tự động tải đúng danh sách lớp & bài đã đồng bộ từ Firebase (không tự tạo lớp ảo).'
                    : 'Students auto-load real classes & lessons synced from Firebase (zero virtual classes).'}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {syncMeta && (
                  <p className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                    <span>
                      {lang === 'vi'
                        ? `Ghi chép đồng bộ #${syncMeta.syncRevision}`
                        : `Sync Ledger #${syncMeta.syncRevision}`}
                    </span>
                    <span>·</span>
                    <span>{new Date(syncMeta.lastSyncedAt).toLocaleString('vi-VN')}</span>
                    <span>·</span>
                    <span>
                      {syncMeta.classesCount} {lang === 'vi' ? 'lớp thật' : 'classes'} ·{' '}
                      {syncMeta.lessonsCount} {lang === 'vi' ? 'bài' : 'lessons'} ·{' '}
                      {syncMeta.submissionsCount} {lang === 'vi' ? 'bài làm' : 'submissions'}
                    </span>
                  </p>
                )}
                {localStudentMemMeta && (
                  <p className="text-[11px] font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1 inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                    <span>
                      {lang === 'vi'
                        ? `Bộ nhớ riêng Học sinh #${localStudentMemMeta.revision}: ${localStudentMemMeta.classesCount} lớp · ${localStudentMemMeta.lessonsCount} bài (dùng độc lập khi ngắt Admin)`
                        : `Student Public Memory #${localStudentMemMeta.revision}: ${localStudentMemMeta.classesCount} classes · ${localStudentMemMeta.lessonsCount} lessons`}
                    </span>
                  </p>
                )}
                {incognitoVerify ? (
                  <p
                    className={`text-[11px] font-medium rounded-lg px-2.5 py-1 border inline-flex items-center gap-1.5 tabular-nums ${
                      incognitoVerify.ok
                        ? 'text-sky-800 bg-sky-50 border-sky-200'
                        : 'text-amber-900 bg-amber-50 border-amber-300'
                    }`}
                  >
                    <span>
                      {incognitoVerify.ok
                        ? lang === 'vi'
                          ? `Ẩn danh Cloud (${incognitoVerify.workspaceId}): đã xác nhận ${incognitoVerify.classesCount} lớp · ${incognitoVerify.lessonsCount} bài`
                          : `Incognito Cloud (${incognitoVerify.workspaceId}): verified ${incognitoVerify.classesCount} classes · ${incognitoVerify.lessonsCount} lessons`
                        : lang === 'vi'
                          ? `Ẩn danh Cloud (${incognitoVerify.workspaceId}): mới có ${incognitoVerify.classesCount} lớp · ${incognitoVerify.lessonsCount} bài — bấm "Ghi nhớ sang Bộ nhớ Học sinh"`
                          : `Incognito Cloud (${incognitoVerify.workspaceId}): ${incognitoVerify.classesCount} classes · ${incognitoVerify.lessonsCount} lessons`}
                    </span>
                  </p>
                ) : (
                  publicPublishInfo && (
                    <p
                      className={`text-[11px] font-medium rounded-lg px-2.5 py-1 border inline-flex items-center gap-1.5 tabular-nums ${
                        publicPublishInfo.publishedDefault
                          ? 'text-sky-800 bg-sky-50 border-sky-200'
                          : 'text-amber-900 bg-amber-50 border-amber-300'
                      }`}
                    >
                      <span>
                        {publicPublishInfo.publishedDefault
                          ? lang === 'vi'
                            ? `Công khai ẩn danh (không cần đăng nhập): ${publicPublishInfo.classesCount} lớp · ${publicPublishInfo.lessonsCount} bài đã mở`
                            : `Zero-login student view live: ${publicPublishInfo.classesCount} classes · ${publicPublishInfo.lessonsCount} lessons`
                          : lang === 'vi'
                            ? `Chưa xuất bản mặc định (chỉ có mã ${publicPublishInfo.workspaceId}) — bấm Đồng bộ bằng Admin chính`
                            : `Default public workspace not updated (${publicPublishInfo.workspaceId} only)`}
                      </span>
                    </p>
                  )
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={publishingStudentMem || cloudSyncing}
              onClick={handlePublishStudentMemoryNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className={`w-3.5 h-3.5 ${publishingStudentMem ? 'animate-pulse' : ''}`} />
              <span>
                {publishingStudentMem
                  ? lang === 'vi'
                    ? 'Đang ghi Bộ nhớ Học sinh...'
                    : 'Publishing Student Memory...'
                  : lang === 'vi'
                    ? 'Ghi nhớ sang Bộ nhớ Học sinh'
                    : 'Save to Student Memory'}
              </span>
            </button>
            {cloudUser ? (
              <>
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() => syncWithCloud(cloudUser, true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
                  <span>
                    {cloudSyncing
                      ? lang === 'vi'
                        ? 'Đang đồng bộ...'
                        : 'Syncing...'
                      : lang === 'vi'
                        ? 'Đồng bộ Firestore ngay'
                        : 'Sync Firestore Now'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await logoutGoogle();
                    setCloudUser(null);
                    hydratedUidRef.current = null;
                    setCloudNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? 'Đăng xuất' : 'Sign out'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={signingInCloud}
                onClick={async () => {
                  setSigningInCloud(true);
                  setCloudNotice(null);
                  try {
                    const res = await firebaseGoogleSignIn();
                    if (res?.user) {
                      await syncWithCloud(res.user, true);
                    }
                  } catch (err) {
                    const formatted = formatFirebaseAuthError(err, lang);
                    setCloudNotice({
                      type: 'err',
                      text: formatted.message,
                      suggestNewTab: formatted.suggestNewTab,
                      unauthorizedHost:
                        formatted.code === 'auth/unauthorized-domain' &&
                        typeof window !== 'undefined'
                          ? window.location.hostname
                          : null,
                    });
                  } finally {
                    setSigningInCloud(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>
                  {signingInCloud
                    ? lang === 'vi'
                      ? 'Đang mở đăng nhập Google...'
                      : 'Signing in...'
                    : lang === 'vi'
                      ? 'Kết nối lưu trữ Cloud Firestore'
                      : 'Connect Cloud Firestore'}
                </span>
              </button>
            )}
          </div>
        </div>

        {cloudNotice &&
          (cloudNotice.type === 'ok' ? (
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-xl border text-xs font-medium bg-emerald-50 border-emerald-200 text-emerald-800"
            >
              <span>{cloudNotice.text}</span>
            </div>
          ) : (
            <AuthErrorBanner
              message={cloudNotice.text}
              lang={lang}
              unauthorizedHost={cloudNotice.unauthorizedHost}
              suggestNewTab={cloudNotice.suggestNewTab}
              tone="warning"
            />
          ))}
      </div>

      {/* TAB: Google Drive Lesson Import & Backup */}
      {subTab === 'drive' && (
        <GoogleDrivePanel
          lessons={lessons}
          lang={lang}
          onImportLessonFile={(payload) => {
            setLessonTitle(payload.title);
            setSourceFileName(payload.fileName);
            setTextContent(payload.textContent ?? '');
            setBase64Data(payload.base64Data);
            setMimeType(payload.mimeType);
            setGenStatus({
              type: 'ok',
              text:
                lang === 'vi'
                  ? `Đã nạp "${payload.fileName}" từ Google Drive! Kiểm tra và bấm tạo câu hỏi AI.`
                  : `Imported "${payload.fileName}" from Google Drive! Ready to generate quiz.`,
            });
            setSubTab('generate');
          }}
        />
      )}

      {/* TAB 1: Upload Lesson & Generate AI Quiz */}
      {subTab === 'generate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleGenerateLesson}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                {copy.uploadLessonTitle}
              </h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSubTab('drive')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'vi' ? 'Lấy từ Google Drive' : 'Import from Drive'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLessonTitle('Công dân số thông minh & An toàn AI');
                    setSourceFileName('BaiHoc_Mau_CongDanSo.txt');
                    setTextContent(SAMPLE_LESSON_TEXT);
                    setBase64Data(undefined);
                  }}
                  className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  {lang === 'vi' ? 'Điền nhanh bài mẫu' : 'Use Sample Lesson'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="lesson-title-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {lang === 'vi' ? 'Tên bài học' : 'Lesson Title'}
                </label>
                <input
                  id="lesson-title-input"
                  type="text"
                  value={lessonTitle}
                  onChange={(e) => setLessonTitle(e.target.value)}
                  placeholder={
                    lang === 'vi'
                      ? 'VD: An toàn mạng & Bản quyền số'
                      : 'e.g. Digital Safety & Copyright'
                  }
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="question-count-select"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {lang === 'vi' ? 'Số lượng câu hỏi' : 'Question Count'}
                </label>
                <select
                  id="question-count-select"
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {[5, 10, 15, 20, 25].map((n) => (
                    <option key={n} value={n}>
                      {n} {lang === 'vi' ? 'câu hỏi' : 'questions'}
                      {n === 15 ? (lang === 'vi' ? ' (Chuẩn)' : ' (Recommended)') : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="question-style-select"
                className="block text-xs font-semibold text-slate-700"
              >
                {lang === 'vi'
                  ? 'Dạng câu hỏi & Chấm điểm trực tiếp (không dùng AI chấm lại)'
                  : 'Question Format & Direct Pre-Keyed Grading (Zero AI Grading)'}
              </label>
              <select
                id="question-style-select"
                value={questionStyle}
                onChange={(e) =>
                  setQuestionStyle(
                    e.target.value as
                      | 'mc_and_true_false'
                      | 'true_false_focus'
                      | 'multiple_choice_only'
                      | 'mc_and_blank'
                      | 'mixed',
                  )
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="mc_and_true_false">
                  {lang === 'vi'
                    ? 'Trắc nghiệm 4 đáp án + Đánh giá thông tin Đúng / Sai (1 ý & 4 ý a–d) — Khuyên dùng'
                    : 'Multiple Choice + True/False Evaluation (Single & 4-Statement a–d) — Recommended'}
                </option>
                <option value="true_false_focus">
                  {lang === 'vi'
                    ? 'Chuyên sâu Đánh giá thông tin nâng cao · Đúng / Sai (Đơn & 4 nhận định a–d chuẩn GDPT 2018)'
                    : 'Advanced Info Evaluation · True/False Focus (Single & 4-Statement a–d)'}
                </option>
                <option value="multiple_choice_only">
                  {lang === 'vi'
                    ? '100% Trắc nghiệm 4 đáp án (Chấm chuẩn tuyệt đối, không cần AI)'
                    : '100% Multiple Choice (Exact answer-key grading, zero AI)'}
                </option>
                <option value="mc_and_blank">
                  {lang === 'vi'
                    ? 'Trắc nghiệm + Điền khuyết (So khớp trực tiếp đáp án đã lưu)'
                    : 'Multiple Choice + Fill-in-the-Blank (Direct key matching)'}
                </option>
                <option value="mixed">
                  {lang === 'vi'
                    ? 'Đa dạng tất cả (Trắc nghiệm + Đúng/Sai nâng cao + Điền khuyết + Câu ngắn)'
                    : 'All Formats Mixed (MC + True/False + Fill-Blank + Short Answer)'}
                </option>
              </select>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {lang === 'vi'
                  ? 'AI chỉ chạy 1 lần khi tạo đề và tạo sẵn đáp án. Bộ đề được tự động ghi nhớ lâu dài; khi học sinh làm bài, hệ thống chấm tức thì theo đáp án lưu sẵn.'
                  : 'AI runs once to build questions & answer keys. Lessons are remembered permanently and graded deterministically with zero runtime AI calls.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="lesson-file-upload"
                className="block text-xs font-semibold text-slate-700"
              >
                {lang === 'vi'
                  ? 'Tải file bài học (.txt, .md, .csv, .pdf, ảnh trang sách)'
                  : 'Upload lesson file (.txt, .md, .csv, .pdf, image)'}
              </label>
              <input
                id="lesson-file-upload"
                type="file"
                accept=".txt,.md,.csv,.pdf,image/*"
                onChange={handleFileChange}
                className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-sky-50 file:text-sky-700 hover:file:bg-sky-100 cursor-pointer"
              />
              {base64Data && (
                <p className="text-xs text-emerald-700 font-medium">
                  {lang === 'vi'
                    ? `Đã nạp tệp đính kèm: ${sourceFileName}`
                    : `Loaded binary attachment: ${sourceFileName}`}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="lesson-content-textarea"
                className="block text-xs font-semibold text-slate-700"
              >
                {lang === 'vi'
                  ? 'Hoặc dán nội dung bài học tại đây'
                  : 'Or paste lesson content here'}
              </label>
              <textarea
                id="lesson-content-textarea"
                rows={6}
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                placeholder={
                  lang === 'vi'
                    ? 'Dán văn bản bài giảng, ghi chú bài học để EduBot tạo câu hỏi kèm từ khóa gợi ý tìm kiếm AI...'
                    : 'Paste lesson text for EduBot to generate questions and AI search keyword hints...'
                }
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700">
                {lang === 'vi'
                  ? 'Giao bài và gửi Thông báo đẩy cho các lớp:'
                  : 'Assign & Push Notification to Classes:'}
              </span>
              <div className="flex flex-wrap gap-2">
                {classes.map((c) => {
                  const active = targetClassIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleTargetClass(c.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                        active
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                      <span>{c.id}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Direct Gemini AI Key panel for GitHub Pages (stored ONLY locally in Teacher browser) */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>
                    {lang === 'vi'
                      ? 'Tạo bài học AI trực tiếp trên GitHub Pages (Gemini API Key của GV)'
                      : 'Direct AI Lesson Generation on GitHub Pages (Teacher Gemini API Key)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGeminiKeyBox((v) => !v)}
                  className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                >
                  {showGeminiKeyBox
                    ? lang === 'vi'
                      ? 'Thu gọn'
                      : 'Hide'
                    : teacherGeminiKey.trim()
                      ? lang === 'vi'
                        ? 'Đã lưu Key · Sửa'
                        : 'Key Saved · Edit'
                      : lang === 'vi'
                        ? 'Nhập Gemini API Key'
                        : 'Enter Gemini API Key'}
                </button>
              </div>
              {showGeminiKeyBox && (
                <div className="space-y-2">
                  <p className="text-[11px] text-indigo-900/80 leading-relaxed">
                    {lang === 'vi'
                      ? 'Khi chạy trên GitHub Pages (không có Node.js backend của AI Studio), Thầy/Cô dán Gemini API Key miễn phí vào đây để tạo bộ câu hỏi trực tiếp. Key chỉ lưu riêng trên trình duyệt máy này, KHÔNG đồng bộ lên Cloud hay lộ cho học sinh.'
                      : 'When running on static GitHub Pages, paste your free Gemini API Key here to generate lessons directly. Stored strictly in this browser only.'}{' '}
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-indigo-700 underline"
                    >
                      {lang === 'vi' ? 'Lấy API Key miễn phí tại Google AI Studio →' : 'Get a free key at Google AI Studio →'}
                    </a>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      value={teacherGeminiKey}
                      onChange={(e) => {
                        setTeacherGeminiKey(e.target.value);
                        setGeminiKeySavedFlash(false);
                      }}
                      placeholder="AIzaSy..."
                      autoComplete="off"
                      className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-indigo-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        saveTeacherGeminiApiKey(teacherGeminiKey);
                        setGeminiKeySavedFlash(true);
                      }}
                      className="px-3 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                    >
                      {lang === 'vi' ? 'Lưu Key trên máy này' : 'Save Key Locally'}
                    </button>
                    {teacherGeminiKey.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setTeacherGeminiKey('');
                          saveTeacherGeminiApiKey('');
                          setGeminiKeySavedFlash(false);
                        }}
                        className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                      >
                        {lang === 'vi' ? 'Xóa' : 'Clear'}
                      </button>
                    )}
                  </div>
                  {geminiKeySavedFlash && teacherGeminiKey.trim() && (
                    <p className="text-[11px] font-semibold text-emerald-700">
                      {lang === 'vi'
                        ? 'Đã lưu Gemini API Key trên trình duyệt máy GV! Thầy/Cô có thể bấm "Tạo bộ câu hỏi Công dân số" ngay bây giờ.'
                        : 'Saved Gemini API Key locally! You can now generate AI lessons directly.'}
                    </p>
                  )}
                </div>
              )}
            </div>

            {genStatus && (
              <p
                role="status"
                className={`text-sm font-medium p-3 rounded-xl border ${
                  genStatus.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {genStatus.text}
              </p>
            )}

            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-xl cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {generating
                  ? lang === 'vi'
                    ? 'EduBot AI đang đọc tài liệu & tạo câu hỏi...'
                    : 'EduBot AI is generating questions...'
                  : copy.generateQuizBtn}
              </span>
            </button>
          </form>

          {/* Existing Lessons Quick Library */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              {lang === 'vi'
                ? `Kho bài học hiện có (${lessons.length})`
                : `Lesson Library (${lessons.length})`}
            </h2>
            <div className="divide-y divide-slate-100">
              {lessons.map((lesson) => {
                const keyStats = countReadyAnswerKeys(lesson);
                const isCustomOrAi = isAiGeneratedOrCustomLesson(lesson);
                return (
                <div key={lesson.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {lesson.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {lesson.questions.length} {lang === 'vi' ? 'câu' : 'Q'} ·{' '}
                        {lesson.assignedClassIds.join(', ') || 'Chưa giao'}
                      </p>
                      <p className="mt-1 inline-flex flex-wrap items-center gap-2 text-[11px] font-medium">
                        <span
                          className={
                            keyStats.ready === keyStats.total && keyStats.total > 0
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }
                        >
                          {lang === 'vi'
                            ? `✓ ${keyStats.ready}/${keyStats.total} đáp án sẵn · Chấm trực tiếp`
                            : `✓ ${keyStats.ready}/${keyStats.total} keys ready · Direct grading`}
                        </span>
                        {isCustomOrAi && (
                          <span className="inline-flex items-center gap-1 text-sky-700">
                            <BookmarkCheck className="w-3 h-3" />
                            <span>{lang === 'vi' ? 'Đã ghi nhớ (AI)' : 'Saved (AI)'}</span>
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Chỉnh sửa ${lesson.title}`}
                        onClick={() => setEditingLesson(lesson)}
                        className="p-1.5 text-slate-500 hover:text-sky-700 hover:bg-sky-50 rounded-lg cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {confirmDeleteLessonId === lesson.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteLesson(lesson.id)}
                            className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                          >
                            {lang === 'vi' ? 'Xóa' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLessonId(null)}
                            className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            {lang === 'vi' ? 'Hủy' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Xóa ${lesson.title}`}
                          onClick={() => setConfirmDeleteLessonId(lesson.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => setPresentingLesson(lesson)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'vi'
                          ? 'Trình chiếu 10 Nhóm (Trực tiếp)'
                          : 'Live 10-Group Present'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewLesson(lesson)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'vi'
                          ? 'Chạy thử đề (Giáo viên)'
                          : 'Test Quiz (Teacher Sandbox)'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingLesson(lesson)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'vi'
                          ? 'Chỉnh sửa bài & câu hỏi'
                          : 'Edit Lesson & Questions'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setJsonLessonId((prev) => (prev === lesson.id ? null : lesson.id))
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>
                        {jsonLessonId === lesson.id
                          ? lang === 'vi'
                            ? 'Ẩn JSON câu hỏi'
                            : 'Hide JSON'
                          : lang === 'vi'
                            ? 'Xem JSON EduBot'
                            : 'View EduBot JSON'}
                      </span>
                    </button>
                  </div>

                  {jsonLessonId === lesson.id && (
                    <div className="mt-3 border border-slate-200 rounded-xl bg-slate-50 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          {lang === 'vi'
                            ? 'Định dạng JSON EduBot Digital Citizen'
                            : 'EduBot Digital Citizen JSON'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRevealJsonAnswer((prev) => !prev)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                        >
                          {revealJsonAnswer ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>{lang === 'vi' ? 'Ẩn đáp án' : 'Mask Answers'}</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>{lang === 'vi' ? 'Hiện đáp án' : 'Reveal Answers'}</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="text-[11px] font-mono-num text-slate-800 overflow-x-auto max-h-64 leading-relaxed">
                        {JSON.stringify(
                          lesson.questions.map((q) => {
                            const ids =
                              q.competencyIds && q.competencyIds.length > 0
                                ? q.competencyIds
                                : [q.competencyId];
                            return {
                              question_text: q.questionText,
                              type: q.type,
                              ...(q.options ? { options: q.options } : {}),
                              keywords_hint: q.aiSearchKeywordHint,
                              correct_answer: revealJsonAnswer
                                ? q.correctAnswer ?? ''
                                : '[ĐÃ ẨN - CHỈ HỆ THỐNG BIẾT]',
                              digital_citizen_competencies: ids.map((id) => {
                                const c = getCompetencyById(id);
                                return `${c.id}. ${lang === 'vi' ? c.nameVi : c.nameEn}`;
                              }),
                            };
                          }),
                          null,
                          2,
                        )}
                      </pre>
                    </div>
                  )}
                </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Clock className="w-3.5 h-3.5 text-sky-600" />
                <span>
                  {lang === 'vi'
                    ? 'Quy tắc tính thời gian & thưởng tốc độ hợp lý'
                    : 'Fair Per-Question Timing & Speed Bonus Rules'}
                </span>
              </div>
              <ul className="text-[11px] text-slate-600 space-y-1 leading-relaxed">
                <li>
                  <strong className="text-slate-800">
                    {lang === 'vi' ? 'Trắc nghiệm:' : 'Multiple Choice:'}
                  </strong>{' '}
                  {lang === 'vi'
                    ? '≤15 giây đọc đề được trọn +50đ thưởng tốc độ, giảm dần đến 60 giây.'
                    : '≤15s reading window earns full +50 speed bonus, tapering to 60s.'}
                </li>
                <li>
                  <strong className="text-slate-800">
                    {lang === 'vi' ? 'Điền khuyết:' : 'Fill-in-Blank:'}
                  </strong>{' '}
                  {lang === 'vi'
                    ? '≤20 giây trọn +50đ thưởng tốc độ, giảm dần đến 75 giây.'
                    : '≤20s earns full +50 speed bonus, tapering to 75s.'}
                </li>
                <li>
                  <strong className="text-slate-800">
                    {lang === 'vi' ? 'Câu trả lời ngắn:' : 'Short Answer:'}
                  </strong>{' '}
                  {lang === 'vi'
                    ? '≤30 giây trọn +50đ thưởng tốc độ, giảm dần đến 90 giây.'
                    : '≤30s earns full +50 speed bonus, tapering to 90s.'}
                </li>
                <li className="text-emerald-700 font-medium">
                  {lang === 'vi'
                    ? 'Sau mốc thưởng, học sinh tra cứu & làm đúng vẫn giữ trọn +100đ chính xác (không trừ điểm, giới hạn treo máy 180s).'
                    : 'After the bonus window, accurate answers still earn full +100 pts (never penalized, idle capped at 180s).'}
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Class Management, Tablet Join Links & Lesson Reuse */}
      {subTab === 'classes' && (
        <div className="space-y-6">
          {/* Student Join Links & Codes Panel */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Link2 className="w-5 h-5 text-sky-600" />
                  <span>
                    {lang === 'vi'
                      ? 'Link & Mã vào lớp cho 10 máy tính bảng học sinh'
                      : 'Student Tablet Join Links & Class Codes'}
                  </span>
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  {lang === 'vi'
                    ? 'Gửi link hoặc đọc Mã lớp cho học sinh mở trên máy tính bảng. Học sinh chỉ thấy giao diện chơi game, không thấy đáp án hay trang giáo viên.'
                    : 'Share a join link or Class Code for student tablets. Students only see the student quiz interface.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {cloudUser?.emailVerified && (
                  <button
                    type="button"
                    disabled={refreshingSessionPoints}
                    onClick={() => void handleRefreshSessionPoints(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition cursor-pointer disabled:opacity-60 ${
                      sessionPointsRefreshed
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                        : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                    }`}
                    title={
                      lang === 'vi'
                        ? 'Cập nhật điểm đổi Avatar 3D và tiến độ 10 máy tính bảng trước khi gửi link cho học sinh vào lớp (0 lượt đọc thêm trên máy học sinh)'
                        : 'Refresh Avatar 3D points & lesson progress summary for all 10 student tablets'
                    }
                  >
                    {sessionPointsRefreshed ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingSessionPoints ? 'animate-spin' : ''}`} />
                    )}
                    <span>
                      {refreshingSessionPoints
                        ? lang === 'vi'
                          ? 'Đang làm mới phiên...'
                          : 'Refreshing...'
                        : sessionPointsRefreshed
                          ? lang === 'vi'
                            ? 'Đã làm mới điểm Avatar 3D!'
                            : 'Points refreshed!'
                          : lang === 'vi'
                            ? 'Làm mới phiên & điểm Avatar 3D'
                            : 'Refresh Session & 3D Points'}
                    </span>
                  </button>
                )}
                <label
                  htmlFor="tablet-link-preset"
                  className="text-xs font-semibold text-slate-600"
                >
                  {lang === 'vi' ? 'Gắn sẵn số máy:' : 'Preset tablet:'}
                </label>
                <select
                  id="tablet-link-preset"
                  value={previewTablet}
                  onChange={(e) => setPreviewTablet(Number(e.target.value))}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                >
                  <option value={0}>
                    {lang === 'vi' ? 'Chung cả lớp (học sinh tự chọn máy)' : 'Class-wide link'}
                  </option>
                  {Array.from({ length: 10 }, (_, idx) => idx + 1).map((num) => (
                    <option key={num} value={num}>
                      {lang === 'vi'
                        ? `Máy ${String(num).padStart(2, '0')}`
                        : `Tablet ${String(num).padStart(2, '0')}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {classActionError && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                {classActionError}
              </p>
            )}

            <div className="p-3.5 rounded-xl bg-sky-50/80 border border-sky-200 text-xs text-slate-700 space-y-1.5">
              <p className="font-semibold text-sky-900">
                {lang === 'vi'
                  ? 'Học sinh KHÔNG cần kết nối Firebase hay đăng nhập Google!'
                  : 'Students NEVER need Firebase or Google login!'}
              </p>
              <p className="leading-relaxed">
                {isStaticHostingEnvironment()
                  ? lang === 'vi'
                    ? `Các link bên dưới đã trỏ tới địa chỉ web công khai (${shareOrigin}) và tự động ẨN nút Cổng Giáo Viên trên máy học sinh. Thầy/cô truy cập cổng quản trị tại ${buildTeacherPortalUrl(shareOrigin)} bằng tài khoản Admin Google hoặc mã PIN riêng.`
                    : `Links below point to your public static URL (${shareOrigin}) and automatically HIDE the Teacher Portal button on student tablets. Teachers sign in at ${buildTeacherPortalUrl(shareOrigin)} using Google Admin or private PIN.`
                  : lang === 'vi'
                    ? `Các link bên dưới đã tự động trỏ tới địa chỉ Share App (${shareOrigin}) và tự động ẨN nút Cổng Giáo Viên trên máy học sinh. Thầy/cô quản trị lớp tại ${buildTeacherPortalUrl(shareOrigin)} bằng Google Admin hoặc mã PIN bảo mật riêng (đổi tại tab Bảo mật & Admin).`
                    : `Links below point automatically to your public Share App URL (${shareOrigin}) and HIDE the Teacher Portal link for students. Manage classes at ${buildTeacherPortalUrl(shareOrigin)} via Google Admin or your private Teacher PIN.`}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {classes.map((cls) => {
                const joinUrl = buildStudentJoinUrl(
                  shareOrigin,
                  cls.id,
                  previewTablet > 0 ? previewTablet : undefined,
                  shareCode,
                );
                const copyId = `class-link-${cls.id}`;
                const isEditingThis = editingClass?.originalId === cls.id;

                if (isEditingThis && editingClass) {
                  return (
                    <form
                      key={cls.id}
                      onSubmit={handleSaveEditedClass}
                      className="p-4 rounded-xl border-2 border-sky-400 bg-sky-50/40 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-sky-800">
                          {lang === 'vi' ? `Sửa lớp ${cls.id}` : `Edit ${cls.id}`}
                        </span>
                      </div>
                      <input
                        type="text"
                        required
                        value={editingClass.id}
                        onChange={(e) =>
                          setEditingClass({
                            ...editingClass,
                            id: e.target.value.toUpperCase(),
                          })
                        }
                        placeholder="Mã lớp (VD: LOP-5A)"
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        required
                        value={editingClass.name}
                        onChange={(e) =>
                          setEditingClass({ ...editingClass, name: e.target.value })
                        }
                        placeholder="Tên lớp học"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editingClass.grade}
                          onChange={(e) =>
                            setEditingClass({ ...editingClass, grade: e.target.value })
                          }
                          placeholder="Khối"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                        <input
                          type="text"
                          value={editingClass.teacherName}
                          onChange={(e) =>
                            setEditingClass({
                              ...editingClass,
                              teacherName: e.target.value,
                            })
                          }
                          placeholder="Giáo viên"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="submit"
                          disabled={classSaving}
                          className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                        >
                          {lang === 'vi' ? 'Lưu' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingClass(null)}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          {lang === 'vi' ? 'Hủy' : 'Cancel'}
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={cls.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-base font-bold text-sky-700">
                        {cls.id}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Sửa lớp ${cls.id}`}
                          onClick={() =>
                            setEditingClass({
                              originalId: cls.id,
                              id: cls.id,
                              name: cls.name,
                              grade: cls.grade,
                              teacherName: cls.teacherName,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-sky-700 hover:bg-sky-50 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{lang === 'vi' ? 'Sửa' : 'Edit'}</span>
                        </button>
                        {confirmDeleteClassId === cls.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteClass(cls.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer"
                            >
                              {lang === 'vi' ? 'Xác nhận' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteClassId(null)}
                              className="px-1.5 py-1 text-[11px] font-semibold text-slate-600 bg-slate-200 rounded-md cursor-pointer"
                            >
                              {lang === 'vi' ? 'Hủy' : 'No'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Xóa lớp ${cls.id}`}
                            onClick={() => setConfirmDeleteClassId(cls.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {cls.name}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {cls.grade} · {cls.teacherName}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono-num text-slate-700 break-all">
                      {joinUrl}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleCopyText(copyId, joinUrl);
                        void handleRefreshSessionPoints(false);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
                    >
                      {copiedKey === copyId ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>{lang === 'vi' ? 'Đã sao chép link!' : 'Copied link!'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'vi' ? `Sao chép link ${cls.id}` : `Copy ${cls.id} link`}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    {lang === 'vi'
                      ? 'Link riêng Giáo viên (Share App):'
                      : 'Dedicated Teacher URL:'}
                  </span>
                  <code className="px-2 py-1 rounded bg-slate-100 font-mono-num text-slate-800 break-all">
                    {buildTeacherPortalUrl(shareOrigin)}
                  </code>
                  <span className="font-semibold text-emerald-700">
                    ({lang === 'vi' ? 'Bảo vệ bởi Admin Google / PIN riêng' : 'Protected by Google Admin / Private PIN'})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText('teacher-portal-url', buildTeacherPortalUrl(shareOrigin))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    {copiedKey === 'teacher-portal-url' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{lang === 'vi' ? 'Đã sao chép!' : 'Copied!'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'vi' ? 'Sao chép link Giáo viên' : 'Copy Teacher URL'}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleExportWorkspace}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'vi'
                        ? 'Xuất Lớp & Bài (.json)'
                        : 'Export Workspace (.json)'}
                    </span>
                  </button>

                  <input
                    ref={importFileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportWorkspaceFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => importFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'vi' ? 'Nhập file (.json)' : 'Import (.json)'}
                    </span>
                  </button>
                </div>
              </div>

              {transferStatus && (
                <p
                  role="status"
                  className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                    transferStatus.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {transferStatus.text}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleCreateClass}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
            >
            <h2 className="text-lg font-bold text-slate-900">
              {lang === 'vi' ? 'Thêm lớp học mới' : 'Create Classroom'}
            </h2>

            <div className="space-y-1.5">
              <label htmlFor="new-class-id" className="block text-xs font-semibold text-slate-700">
                {lang === 'vi' ? 'Mã lớp (VD: LOP-6B)' : 'Class Code'}
              </label>
              <input
                id="new-class-id"
                type="text"
                required
                value={newClassCode}
                onChange={(e) => setNewClassCode(e.target.value.toUpperCase())}
                placeholder="LOP-6B"
                className="w-full px-3.5 py-2 text-sm font-mono-num border border-slate-300 rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-class-name" className="block text-xs font-semibold text-slate-700">
                {lang === 'vi' ? 'Tên lớp học' : 'Class Name'}
              </label>
              <input
                id="new-class-name"
                type="text"
                required
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="Lớp 6B - Công dân số"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="new-class-grade" className="block text-xs font-semibold text-slate-700">
                  {lang === 'vi' ? 'Khối' : 'Grade'}
                </label>
                <input
                  id="new-class-grade"
                  type="text"
                  value={newClassGrade}
                  onChange={(e) => setNewClassGrade(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="new-class-teacher" className="block text-xs font-semibold text-slate-700">
                  {lang === 'vi' ? 'Giáo viên' : 'Teacher'}
                </label>
                <input
                  id="new-class-teacher"
                  type="text"
                  value={newTeacherName}
                  onChange={(e) => setNewTeacherName(e.target.value)}
                  placeholder="Cô Lan"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={classSaving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'vi' ? 'Lưu lớp học' : 'Save Classroom'}</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {lang === 'vi'
                  ? 'Tái sử dụng 1 bài học cho nhiều lớp (Tự động gửi Thông báo đẩy)'
                  : 'Reuse Lessons Across Multiple Classes (Auto Push Alerts)'}
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                {lang === 'vi'
                  ? 'Bật/tắt mã lớp để giao lại cùng một bộ câu hỏi cho các tiết học khác nhau trên 10 máy tính bảng.'
                  : 'Toggle class assignments to reuse any lesson across multiple class periods.'}
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {lessons.map((lesson) => (
                <div key={lesson.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {lesson.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setPresentingLesson(lesson)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'vi'
                            ? 'Trình chiếu 10 Nhóm (Trực tiếp)'
                            : 'Live 10-Group Present'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewLesson(lesson)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                      >
                        <FlaskConical className="w-3 h-3" />
                        <span>{lang === 'vi' ? 'Chạy thử (GV)' : 'Sandbox Test'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingLesson(lesson)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{lang === 'vi' ? 'Chỉnh sửa bài & câu hỏi' : 'Edit'}</span>
                      </button>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {lesson.questions.length} {lang === 'vi' ? 'câu hỏi' : 'questions'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {classes.map((cls) => {
                      const assigned = isLessonAssignedToClass(lesson, cls.id);
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => handleToggleLessonClass(lesson, cls.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                            assigned
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {assigned && <Check className="w-3.5 h-3.5" />}
                          <span>{cls.id}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* TAB 3: 24 Digital Citizenship Competencies Matrix (TT 02/2025) */}
      {subTab === 'matrix' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {copy.competencyMatrixTitle}
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                {lang === 'vi'
                  ? 'Ánh xạ đầy đủ 6 miền và 24 năng lực thành phần theo Khung Năng Lực Số (TT 02/2025).'
                  : 'Complete mapping of 6 domains and 24 competencies from the Digital Competence Framework.'}
              </p>
            </div>
            <a
              href="https://mapify.so/vi/share-link/lHJ3Xmliyz"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-blue-700 hover:underline break-all"
            >
              https://mapify.so/vi/share-link/lHJ3Xmliyz
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {COMPETENCY_DOMAINS.map((domain) => {
              const items = COMPETENCIES_24.filter((c) => c.domainId === domain.id);
              return (
                <div
                  key={domain.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
                >
                  <div
                    className="h-1.5 w-full"
                    style={{ backgroundColor: domain.accentHex }}
                  />
                  <div className="p-5 space-y-3 flex-1">
                    <h3 className={`text-base font-bold ${domain.textClass}`}>
                      {domain.number}. {lang === 'vi' ? domain.nameVi : domain.nameEn}
                    </h3>

                    <div className="space-y-1.5">
                      {items.map((comp) => {
                        const stat = competencyMatrix.find(
                          (m) => m.competencyId === comp.id,
                        );
                        return (
                          <div
                            key={comp.id}
                            className="px-3 py-2 rounded-lg border border-slate-200/80 bg-slate-50/50 text-xs flex items-center justify-between gap-2"
                          >
                            <span className="font-medium text-slate-900">
                              <strong className="font-mono-num">{comp.id}.</strong>{' '}
                              {lang === 'vi' ? comp.nameVi : comp.nameEn}
                            </span>
                            <span className="font-mono-num text-slate-500 shrink-0 tabular-nums">
                              {stat?.questionCount ?? 0}Q
                              {stat?.accuracyPercent !== null &&
                              stat?.accuracyPercent !== undefined
                                ? ` · ${stat.accuracyPercent}%`
                                : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: Student Activity History */}
      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              {copy.activityHistoryTitle}
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {activityLogs.length} {lang === 'vi' ? 'bản ghi' : 'events'}
            </span>
          </div>

          {activityLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {lang === 'vi'
                ? 'Chưa có hoạt động nào được ghi nhận.'
                : 'No activity recorded yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 whitespace-nowrap">
                    <th className="py-3 px-6">{lang === 'vi' ? 'Thời gian' : 'Time'}</th>
                    <th className="py-3 px-4">{lang === 'vi' ? 'Lớp' : 'Class'}</th>
                    <th className="py-3 px-4">{lang === 'vi' ? 'Nhóm / Máy' : 'Group'}</th>
                    <th className="py-3 px-4">{lang === 'vi' ? 'Hoạt động' : 'Action'}</th>
                    <th className="py-3 px-4">{lang === 'vi' ? 'Chi tiết' : 'Detail'}</th>
                    <th className="py-3 px-6 text-right">{lang === 'vi' ? 'Điểm' : 'Points'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {activityLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-6 font-mono-num text-xs text-slate-500 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs font-semibold text-sky-700 whitespace-nowrap">
                        {log.classId}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {log.groupId}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{log.detail}</td>
                      <td className="py-3 px-6 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        {log.pointsDelta !== undefined ? `+${log.pointsDelta}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: Student Submissions Archive & Manual Review / Override */}
      {subTab === 'reviews' && (() => {
        const classSubs = submissions.filter(
          (s) =>
            !reviewClassId ||
            normalizeClassCode(s.classId).replace(/[-_\s]+/g, '-') ===
              normalizeClassCode(reviewClassId).replace(/[-_\s]+/g, '-'),
        );
        const classLessonsForReview = lessons.filter(
          (l) => !reviewClassId || isLessonAssignedToClass(l, reviewClassId),
        );
        const distinctGroups = Array.from(
          new Set(classSubs.map((s) => s.groupId)),
        ).sort();

        // Build per-tablet completion summary so teacher clearly sees who completed which lesson
        const groupSummaryMap = new Map<
          string,
          { groupId: string; lessonsDone: Set<string>; totalQ: number; rightQ: number; score: number }
        >();
        for (const s of classSubs) {
          if (reviewLessonId && s.lessonId !== reviewLessonId) continue;
          const slotKey =
            s.tabletNumber >= 1 && s.tabletNumber <= 10
              ? `T${String(s.tabletNumber).padStart(2, '0')}`
              : s.groupId;
          const entry = groupSummaryMap.get(slotKey) ?? {
            groupId: s.groupId,
            lessonsDone: new Set<string>(),
            totalQ: 0,
            rightQ: 0,
            score: 0,
          };
          entry.lessonsDone.add(s.lessonTitle || s.lessonId);
          entry.totalQ += 1;
          if (s.isCorrect) entry.rightQ += 1;
          entry.score += s.totalPoints;
          groupSummaryMap.set(slotKey, entry);
        }
        const groupSummaries = Array.from(groupSummaryMap.values()).sort(
          (a, b) => b.score - a.score,
        );

        const filteredSubs = classSubs
          .filter((s) => (!reviewLessonId ? true : s.lessonId === reviewLessonId))
          .filter((s) => (!reviewGroupId ? true : s.groupId === reviewGroupId))
          .filter((s) =>
            reviewStatus === 'all'
              ? true
              : reviewStatus === 'wrong'
                ? !s.isCorrect
                : s.isCorrect,
          )
          .slice()
          .sort(
            (a, b) =>
              new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
          );

        return (
          <div className="space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {lang === 'vi'
                      ? 'Kho lưu đáp án học sinh & Phúc khảo điểm'
                      : 'Student Answer Archive & Manual Grade Review'}
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {lang === 'vi'
                      ? 'Mọi câu trả lời của học sinh đều được lưu nguyên văn kèm lớp, nhóm/máy và đáp án chuẩn. Thầy/cô có thể công nhận đúng ngay cho các câu trả lời gần đúng.'
                      : 'Every student answer is archived with class, group/tablet, and reference key. Teachers can override grades in 1 click.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Chọn lớp phúc khảo"
                    value={reviewClassId}
                    onChange={(e) => {
                      setReviewClassId(e.target.value);
                      setReviewLessonId('');
                      setReviewGroupId('');
                    }}
                    className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="">
                      {lang === 'vi' ? 'Tất cả lớp' : 'All Classes'}
                    </option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id} · {c.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Lọc theo bài học"
                    value={reviewLessonId}
                    onChange={(e) => setReviewLessonId(e.target.value)}
                    className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-xl bg-white max-w-[220px]"
                  >
                    <option value="">
                      {lang === 'vi' ? 'Tất cả bài học' : 'All Lessons'}
                    </option>
                    {classLessonsForReview.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Lọc theo nhóm máy"
                    value={reviewGroupId}
                    onChange={(e) => setReviewGroupId(e.target.value)}
                    className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-xl bg-white max-w-[200px]"
                  >
                    <option value="">
                      {lang === 'vi' ? 'Tất cả nhóm / máy' : 'All Groups'}
                    </option>
                    {distinctGroups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Lọc theo kết quả"
                    value={reviewStatus}
                    onChange={(e) =>
                      setReviewStatus(e.target.value as 'all' | 'wrong' | 'correct')
                    }
                    className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="all">
                      {lang === 'vi' ? 'Tất cả kết quả' : 'All Statuses'}
                    </option>
                    <option value="wrong">
                      {lang === 'vi' ? 'Chưa đúng (Cần xem lại)' : 'Incorrect (Needs Review)'}
                    </option>
                    <option value="correct">
                      {lang === 'vi' ? 'Đã đúng' : 'Correct'}
                    </option>
                  </select>
                </div>
              </div>

              {reviewNotice && (
                <div
                  role="status"
                  className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800"
                >
                  {reviewNotice}
                </div>
              )}

              {/* Per-group completion summary strip */}
              {groupSummaries.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-700">
                    {lang === 'vi'
                      ? `Tổng hợp tiến độ các nhóm${reviewClassId ? ` lớp ${reviewClassId}` : ''} (${groupSummaries.length} nhóm đã nộp) — Bấm "Xóa để làm lại" nếu muốn mở khóa cho máy làm lại:`
                      : `Group completion summary (${groupSummaries.length} groups) — Click "Reset" to unlock a tablet for re-attempt:`}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {groupSummaries.map((gs) => {
                      const groupTargetSubs = classSubs.filter(
                        (s) =>
                          s.groupId === gs.groupId &&
                          (!reviewLessonId || s.lessonId === reviewLessonId),
                      );
                      const lessonLabel = reviewLessonId
                        ? lessons.find((l) => l.id === reviewLessonId)?.title || reviewLessonId
                        : lang === 'vi'
                          ? 'tất cả bài đang hiển thị'
                          : 'all shown lessons';
                        const groupTabNum = extractTabletNumberFromGroupId(gs.groupId);
                        const groupClassKey = reviewClassId || classes[0]?.id || 'DEFAULT';
                        const groupWallet = loadClassroomGroupWallet(
                          groupClassKey,
                          groupTabNum,
                          gs.score,
                        );
                        return (
                        <div
                          key={gs.groupId}
                          className={`p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                            reviewGroupId === gs.groupId
                              ? 'bg-sky-50 border-sky-400'
                              : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setReviewGroupId((prev) => (prev === gs.groupId ? '' : gs.groupId))
                            }
                            className="text-left cursor-pointer w-full flex items-center gap-2.5"
                          >
                            <Avatar3DRenderer
                              config={groupWallet.equipped}
                              size="sm"
                              className="shrink-0"
                              label={`${groupClassKey} - ${gs.groupId}`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {gs.groupId}
                                </span>
                                <span className="font-mono-num text-xs font-bold text-sky-700 shrink-0">
                                  {gs.score}đ
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 mt-1 tabular-nums">
                                {lang === 'vi'
                                  ? `Đúng ${gs.rightQ}/${gs.totalQ} câu · ${gs.lessonsDone.size} bài`
                                  : `${gs.rightQ}/${gs.totalQ} correct · ${gs.lessonsDone.size} lesson(s)`}
                              </p>
                            </div>
                          </button>

                          <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setReviewGroupId((prev) => (prev === gs.groupId ? '' : gs.groupId))
                              }
                              className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                            >
                              {reviewGroupId === gs.groupId
                                ? lang === 'vi'
                                  ? 'Đang lọc nhóm này'
                                  : 'Filtering'
                                : lang === 'vi'
                                  ? 'Xem chi tiết'
                                  : 'Filter'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingBulkSubs || groupTargetSubs.length === 0}
                              onClick={() =>
                                void handleDeleteBulkSubmissions(
                                  groupTargetSubs,
                                  `${gs.groupId} (${lessonLabel})`,
                                )
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{lang === 'vi' ? 'Xóa để làm lại' : 'Reset'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Detailed archived answers table */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'vi'
                    ? `Chi tiết câu trả lời đã lưu (${filteredSubs.length})`
                    : `Archived Student Answers (${filteredSubs.length})`}
                </h3>
                {filteredSubs.length > 0 && (
                  <button
                    type="button"
                    disabled={deletingBulkSubs}
                    onClick={() => {
                      const scopeParts: string[] = [];
                      if (reviewClassId) scopeParts.push(`Lớp ${reviewClassId}`);
                      if (reviewLessonId) {
                        scopeParts.push(
                          lessons.find((l) => l.id === reviewLessonId)?.title || reviewLessonId,
                        );
                      }
                      if (reviewGroupId) scopeParts.push(reviewGroupId);
                      const scopeLabel =
                        scopeParts.length > 0
                          ? scopeParts.join(' · ')
                          : lang === 'vi'
                            ? 'Tất cả kết quả đang lọc'
                            : 'All filtered results';
                      void handleDeleteBulkSubmissions(filteredSubs, scopeLabel);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {deletingBulkSubs
                        ? lang === 'vi'
                          ? 'Đang xóa & mở khóa...'
                          : 'Deleting...'
                        : lang === 'vi'
                          ? `Xóa ${filteredSubs.length} kết quả đang lọc (Mở khóa làm lại)`
                          : `Delete ${filteredSubs.length} Filtered (Unlock Re-attempt)`}
                    </span>
                  </button>
                )}
              </div>

              {filteredSubs.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  {lang === 'vi'
                    ? 'Chưa có bài làm nào khớp với bộ lọc hiện tại.'
                    : 'No student submissions match the selected filters.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 whitespace-nowrap">
                        <th className="py-3 px-4">{lang === 'vi' ? 'Lớp / Nhóm' : 'Class / Group'}</th>
                        <th className="py-3 px-4">{lang === 'vi' ? 'Bài học & Câu hỏi' : 'Lesson & Question'}</th>
                        <th className="py-3 px-4">{lang === 'vi' ? 'Học sinh trả lời' : 'Student Answer'}</th>
                        <th className="py-3 px-4">{lang === 'vi' ? 'Đáp án chuẩn' : 'Reference Key'}</th>
                        <th className="py-3 px-4 text-right">{lang === 'vi' ? 'Kết quả' : 'Result'}</th>
                        <th className="py-3 px-4 text-right">{lang === 'vi' ? 'Phúc khảo & Xóa' : 'Review & Delete'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                      {filteredSubs.map((sub) => {
                        const lessonObj = lessons.find((l) => l.id === sub.lessonId);
                        const qObj = lessonObj?.questions.find((q) => q.id === sub.questionId);
                        const busy = overridingSubId === sub.id || deletingBulkSubs;
                        return (
                          <tr key={sub.id} className="hover:bg-slate-50/70 align-top">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className="font-mono-num text-xs font-bold text-sky-700 block">
                                {sub.classId}
                              </span>
                              <span className="font-semibold text-slate-900 block">
                                {sub.groupId}
                              </span>
                              <span className="text-[11px] font-mono-num text-slate-400 block mt-0.5">
                                {new Date(sub.submittedAt).toLocaleTimeString('vi-VN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}{' '}
                                · {(sub.elapsedMs / 1000).toFixed(1)}s
                              </span>
                            </td>
                            <td className="py-3.5 px-4 max-w-[240px]">
                              <p className="text-xs font-semibold text-slate-500 truncate">
                                {lessonObj?.title || sub.lessonTitle || sub.lessonId}
                              </p>
                              <p className="text-xs text-slate-900 mt-0.5 line-clamp-2">
                                {qObj?.questionText || sub.questionId}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 max-w-[200px]">
                              <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 text-slate-900 font-medium break-words">
                                {sub.userAnswer}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 max-w-[200px] text-xs text-emerald-800 font-medium break-words">
                              {qObj?.correctAnswer || '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              {sub.isCorrect && sub.basePoints > 0 && sub.basePoints < 100 ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>
                                    {lang === 'vi'
                                      ? `Gần đúng (${sub.basePoints}%) · +${sub.totalPoints}đ`
                                      : `Partial (${sub.basePoints}%) · +${sub.totalPoints}`}
                                  </span>
                                </span>
                              ) : sub.isCorrect ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>+{sub.totalPoints}đ</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>0đ</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {sub.isCorrect && sub.basePoints > 0 && sub.basePoints < 100 ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleOverrideSubmission(sub, true)}
                                      className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50 cursor-pointer"
                                    >
                                      {lang === 'vi' ? 'Nâng 100%' : 'Full 100%'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleOverrideSubmission(sub, false)}
                                      className="px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg disabled:opacity-50 cursor-pointer"
                                    >
                                      {lang === 'vi' ? 'Sai (0đ)' : 'Wrong'}
                                    </button>
                                  </>
                                ) : sub.isCorrect ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleOverrideSubmission(sub, false)}
                                    className="px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg disabled:opacity-50 cursor-pointer"
                                  >
                                    {lang === 'vi' ? 'Chấm sai (0đ)' : 'Mark Wrong'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleOverrideSubmission(sub, true)}
                                    className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50 cursor-pointer"
                                  >
                                    {lang === 'vi' ? 'Công nhận đúng' : 'Accept Answer'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  title={
                                    lang === 'vi'
                                      ? 'Xóa câu trả lời này để mở khóa cho máy làm lại'
                                      : 'Delete this answer to unlock tablet re-attempt'
                                  }
                                  onClick={() => void handleDeleteSingleSubmission(sub)}
                                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-700 bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-lg disabled:opacity-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{lang === 'vi' ? 'Xóa' : 'Delete'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB: Home Self-Assessment Learners & Teacher Awards */}
      {subTab === 'learners' && (
        <TeacherLearnersPanel
          sharedAppUrl={sharedAppUrl}
          workspaceCode={shareCode}
          cloudSignedIn={Boolean(cloudUser)}
          teacherEmail={cloudUser?.email}
          onSignInCloud={async () => {
            setSigningInCloud(true);
            setCloudNotice(null);
            try {
              const res = await firebaseGoogleSignIn();
              if (res?.user) {
                await syncWithCloud(res.user, true);
              }
            } catch (err) {
              const formatted = formatFirebaseAuthError(err, lang);
              setCloudNotice({
                type: 'err',
                text: formatted.message,
                suggestNewTab: formatted.suggestNewTab,
              });
            } finally {
              setSigningInCloud(false);
            }
          }}
          onLearnersCountChange={setHomeLearnersCount}
          lang={lang}
        />
      )}

      {/* TAB 5: Security, Change PIN & Admin RBAC */}
      {subTab === 'security' && <AdminSecurityPanel lang={lang} />}

      {/* Isolated Teacher Test / Sandbox Modal */}
      {previewLesson && (
        <TeacherPreviewModal
          lesson={previewLesson}
          lang={lang}
          onClose={() => setPreviewLesson(null)}
        />
      )}

      {/* Teacher-Paced Live Classroom Presentation Modal (Kahoot / Quizizz Mode) */}
      {presentingLesson && (
        <LiveQuizPresenterModal
          lesson={presentingLesson}
          classes={classes}
          initialClassId={presentingClassId || selectedClassId}
          submissions={submissions}
          hostName={cloudUser?.displayName || cloudUser?.email || 'Giáo viên'}
          cloudUid={cloudUser?.uid ?? null}
          shareOrigin={shareOrigin}
          lang={lang}
          onRefreshData={onRefreshData}
          onRefreshSessionPoints={() => handleRefreshSessionPoints(true)}
          onClose={() => {
            setPresentingLesson(null);
            setPresentingClassId(null);
            setRecoverableLive(loadLivePresenterRecovery());
          }}
        />
      )}

      {/* Isolated 10-Tablet / 10-Group Classroom Arena Host Console */}
      {arena10Lesson && (
        <TenGroupArenaHostModal
          initialLesson={arena10Lesson}
          classes={classes}
          lessons={lessons}
          initialClassId={selectedClassId}
          hostName={cloudUser?.displayName || cloudUser?.email || 'Giáo viên'}
          ownerUid={cloudUser?.uid ?? null}
          workspaceId={shareCode || ''}
          shareBaseUrl={shareOrigin}
          lang={lang}
          onClose={() => setArena10Lesson(null)}
        />
      )}

      {/* Full Lesson & 15+ Questions Editor Modal */}
      {editingLesson && (
        <LessonEditorModal
          lesson={editingLesson}
          classes={classes}
          lang={lang}
          onClose={() => setEditingLesson(null)}
          onSave={async (updated) => {
            rememberAiLessons([updated]);
            if (cloudUser) {
              await saveLessonToFirestore(updated, cloudUser.uid);
              await publishLatestPublicSnapshot(cloudUser.uid, { updatedLesson: updated });
            }
            await onRefreshData();
          }}
        />
      )}
    </section>
  );
}
