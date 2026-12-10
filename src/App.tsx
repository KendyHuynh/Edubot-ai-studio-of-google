import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Focus,
  Globe,
  Lock,
  RefreshCw,
  Smile,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { HonorBoard } from './components/HonorBoard';
import { IdentityGate } from './components/IdentityGate';
import { NotificationDrawer } from './components/NotificationDrawer';
import { SelfAssessmentHub } from './components/SelfAssessmentHub';
import { GroupLessonProgress, StudentArena } from './components/StudentArena';
import { TenGroupArenaStudentView } from './components/TenGroupArenaStudentView';
import { TeacherPinGate } from './components/TeacherPinGate';
import { TeacherStudio } from './components/TeacherStudio';
import { ActiveTab, TopNav } from './components/TopNav';
import { getCopy } from './shared/i18n';
import {
  filterSubmissionsForLiveSession,
  getLiveSessionDocId,
  isLiveSessionScopedSubmission,
} from './shared/liveSession';
import {
  buildCompetencyMatrix,
  buildDomainChampions,
  buildLeaderboard,
  CompetencyCoverageStat,
  DomainHonorAward,
  getTabletSlotKey,
  isSameClassId,
} from './shared/scoring';
import type { SyncLedgerMeta } from './shared/seedData';
import {
  extractTabletNumberFromGroupId,
  getClassroomGroupAvatarKey,
  loadClassroomGroupWallet,
  saveClassroomGroupAvatar,
  syncClassroomGroupWalletsFromSubmissions,
} from './shared/classroomAvatar';
import {
  ActivityLog,
  AnswerSubmission,
  ClassRoom,
  Language,
  LeaderboardEntry,
  LearnerAvatar3DConfig,
  Lesson,
  LiveQuizSession,
  OfflineQueueItem,
  PushNotification,
  SessionIdentity,
  UiMode,
} from './shared/types';
import {
  cacheLessonsOffline,
  enqueueOfflineAnswer,
  loadCachedLessons,
  loadOfflineQueue,
  loadSavedSession,
  saveSession,
  syncOfflineQueueToServer,
} from './utils/offlineSync';
import { onAuthStateChanged } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import { apiRequestJson, isStaticHostingEnvironment } from './utils/apiClient';
import { clearAdminSession, getAdminToken } from './utils/authSession';
import { getClassroomRestPollIntervalMs } from './utils/classroomSyncSchedule';
import {
  DEFAULT_PUBLIC_WORKSPACE_ID,
  isLessonAssignedToClass,
  LEGACY_FALLBACK_WORKSPACE_ID,
  mergeLatestSubmissions,
} from './utils/firestoreHelpers';
import {
  defaultShareCodeForUid,
  subscribeLivePublicSubmissions,
  subscribeLiveQuizSession,
  subscribePublicWorkspace,
} from './utils/firestoreSync';
import { auth } from './utils/googleDrive';
import {
  applyPublicSubmissionsToLocalStore,
  applyPublicWorkspaceSnapshotToLocalStore,
} from './utils/localStoreApi';
import {
  fetchPublicSubmissionsViaRestDetailed,
  type PublicWorkspaceSnapshot,
} from './utils/publicFirestoreRest';
import { AppPortal, parseEntryParams } from './utils/routing';
import type { StudentMemoryMeta } from './utils/studentPublicMemory';

interface BootstrapResponse {
  classes: ClassRoom[];
  lessons: Lesson[];
  leaderboard: LeaderboardEntry[];
  domainChampions?: DomainHonorAward[];
  competencyMatrix: CompetencyCoverageStat[];
  notifications: PushNotification[];
  activityLogs: ActivityLog[];
  groupProgress?: Record<string, GroupLessonProgress>;
  submissions?: AnswerSubmission[];
  syncMeta?: SyncLedgerMeta | null;
  studentMemoryMeta?: StudentMemoryMeta | null;
  sharedAppUrl?: string;
}

const WORKSPACE_CODE_KEY = 'edubot_ws_code_v1';

export default function App() {
  const [lang, setLang] = useState<Language>('vi');
  const [uiMode, setUiMode] = useState<UiMode>('kid');

  const [entryParams, setEntryParams] = useState(() =>
    parseEntryParams(window.location.pathname, window.location.search, window.location.hash),
  );
  const [portal, setPortal] = useState<AppPortal>(() => entryParams.portal);
  // Keep Teacher/Admin session strictly in JS memory (never persisted in sessionStorage/localStorage)
  const [teacherUnlocked, setTeacherUnlocked] = useState<boolean>(() =>
    Boolean(getAdminToken()),
  );
  // Hide the Teacher Portal link and home self-assessment tab when students open a shared class/tablet join link
  const isLockedStudentLink = Boolean(
    entryParams.classId || entryParams.tabletNumber || (entryParams.workspaceCode && entryParams.experienceMode !== 'home'),
  );

  const [session, setSession] = useState<SessionIdentity | null>(() => {
    if (entryParams.autostart && entryParams.classId) {
      const tab = entryParams.tabletNumber ?? 3;
      const cls = entryParams.classId;
      return {
        classId: cls,
        tabletNumber: tab,
        groupName: 'Hải Âu',
        groupId: `Máy-${String(tab).padStart(2, '0')} · Hải Âu`,
      };
    }
    if (entryParams.classId || entryParams.tabletNumber) {
      return null;
    }
    return loadSavedSession();
  });

  // Classroom Focus Mode: keeps students strictly focused on their class & tablet assignments
  const [classroomFocusMode, setClassroomFocusMode] = useState<boolean>(() =>
    Boolean(
      entryParams.classId ||
        entryParams.tabletNumber ||
        entryParams.autostart ||
        entryParams.tenGroupArenaMode,
    ),
  );
  const [honorInitialMode, setHonorInitialMode] = useState<'classroom' | 'self_learners'>(
    'classroom',
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (entryParams.portal === 'teacher') return 'teacher';
    if (entryParams.experienceMode === 'home') return 'self_assess';
    if (entryParams.autostart && entryParams.classId) {
      return entryParams.tenGroupArenaMode ? 'arena10' : 'play';
    }
    return 'identity';
  });

  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>(() => loadCachedLessons());
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [domainChampions, setDomainChampions] = useState<DomainHonorAward[]>([]);
  const [competencyMatrix, setCompetencyMatrix] = useState<CompetencyCoverageStat[]>(
    [],
  );
  const [notifications, setNotifications] = useState<PushNotification[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [submissions, setSubmissions] = useState<AnswerSubmission[]>([]);
  const [syncMeta, setSyncMeta] = useState<SyncLedgerMeta | null>(null);
  const [studentMemoryMeta, setStudentMemoryMeta] = useState<StudentMemoryMeta | null>(null);
  const [sharedAppUrl, setSharedAppUrl] = useState<string>('');
  const [workspaceCode, setWorkspaceCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    if (entryParams.workspaceCode) {
      window.localStorage.setItem(WORKSPACE_CODE_KEY, entryParams.workspaceCode);
      return entryParams.workspaceCode;
    }
    return window.localStorage.getItem(WORKSPACE_CODE_KEY);
  });
  const [honorClassId, setHonorClassId] = useState<string>('');
  const [honorLessonId, setHonorLessonId] = useState<string>('');
  const [groupProgress, setGroupProgress] = useState<Record<string, GroupLessonProgress>>({});
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [liveSession, setLiveSession] = useState<LiveQuizSession | null>(null);
  const [dismissedLiveSessionId, setDismissedLiveSessionId] = useState<string | null>(null);
  const [embeddedLiveLesson, setEmbeddedLiveLesson] = useState<Lesson | null>(null);
  const [liveSubmissions, setLiveSubmissions] = useState<AnswerSubmission[]>([]);

  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() =>
    loadOfflineQueue(),
  );
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [notifOpen, setNotifOpen] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const bootstrapSeqRef = useRef<number>(0);
  const cloudPublicSnapRef = useRef<PublicWorkspaceSnapshot | null>(null);
  const cloudSubsRef = useRef<AnswerSubmission[]>([]);
  const lessonsRef = useRef<Lesson[]>([]);
  lessonsRef.current = lessons;

  const isOfflineEffective = !browserOnline || simulateOffline;
  const copy = getCopy(lang, uiMode);

  // In Student Portal, strictly lock rankings & lessons to the checked-in class (or teacher join-link class)
  const studentLockedClassId =
    portal === 'student' ? session?.classId || entryParams.classId || null : null;

  const activeClassId =
    portal === 'student'
      ? studentLockedClassId || honorClassId || classes[0]?.id || ''
      : activeTab === 'honor'
        ? honorClassId || classes[0]?.id || ''
        : honorClassId || classes[0]?.id || '';

  const stripAnswersForStudent = useCallback((rows: Lesson[]): Lesson[] => {
    return rows.map((l) => ({
      ...l,
      questions: l.questions.map((q) => ({ ...q, correctAnswer: undefined })),
    }));
  }, []);

  const recomputeScoreViewsFromSubs = useCallback(
    (allSubs: AnswerSubmission[], targetClass: string, currentLessons: Lesson[]) => {
      const lessonFilter = activeTab === 'honor' && honorLessonId ? honorLessonId : undefined;
      if (targetClass) {
        setLeaderboard(buildLeaderboard(targetClass, allSubs, lang, lessonFilter));
        setDomainChampions(buildDomainChampions(targetClass, allSubs, lang, lessonFilter));
      }
      setCompetencyMatrix(buildCompetencyMatrix(currentLessons, allSubs, targetClass || undefined));
      if (portal === 'student' && session?.classId && session?.tabletNumber) {
        const mySlot = getTabletSlotKey(session.tabletNumber, session.groupId);
        const nextProg: Record<string, GroupLessonProgress> = {};
        for (const sub of allSubs) {
          if (
            isSameClassId(sub.classId, session.classId) &&
            getTabletSlotKey(sub.tabletNumber, sub.groupId) === mySlot
          ) {
            const entry = nextProg[sub.lessonId] ?? {
              answeredQuestionIds: [],
              correctCount: 0,
              totalPoints: 0,
            };
            if (!entry.answeredQuestionIds.includes(sub.questionId)) {
              entry.answeredQuestionIds.push(sub.questionId);
              if (sub.isCorrect) entry.correctCount += 1;
              entry.totalPoints += sub.totalPoints;
            }
            nextProg[sub.lessonId] = entry;
          }
        }
        setGroupProgress(nextProg);
      }
    },
    [activeTab, honorLessonId, lang, portal, session?.classId, session?.groupId, session?.tabletNumber],
  );

  const fetchBootstrap = useCallback(
    async (forceRefresh = false) => {
      if (isOfflineEffective) return;
      const reqId = ++bootstrapSeqRef.current;
      try {
        const roleParam =
          portal === 'teacher' && teacherUnlocked ? 'teacher' : 'student';
        const wsQuery = workspaceCode
          ? `&ws=${encodeURIComponent(workspaceCode)}`
          : '';
        const lessonQuery =
          activeTab === 'honor' && honorLessonId
            ? `&lessonId=${encodeURIComponent(honorLessonId)}`
            : '';
        const groupQuery =
          portal === 'student' && session?.groupId
            ? `&groupId=${encodeURIComponent(session.groupId)}&tabletNumber=${encodeURIComponent(String(session.tabletNumber))}`
            : '';
        const refreshQuery = forceRefresh ? '&refresh=1' : '';
        const url = `/api/bootstrap?classId=${encodeURIComponent(
          activeClassId,
        )}&lang=${lang}&role=${roleParam}${wsQuery}${lessonQuery}${groupQuery}${refreshQuery}`;
        const res = await apiRequestJson<BootstrapResponse>(url, {}, lang);
        // Ignore stale/out-of-order responses so an older classId fetch NEVER wipes out the selected class's lessons!
        if (reqId !== bootstrapSeqRef.current) return;
        if (!res.ok) return;
        const data = res.data;
        const sdkSnap = portal === 'student' ? cloudPublicSnapRef.current : null;

        const effectiveClasses =
          data.classes.length > 0
            ? data.classes
            : sdkSnap && sdkSnap.classes.length > 0
              ? sdkSnap.classes
              : data.classes;

        setClasses(effectiveClasses);
        const resolvedClassId =
          studentLockedClassId ||
          (activeClassId && effectiveClasses.some((c) => c.id === activeClassId)
            ? activeClassId
            : effectiveClasses[0]?.id || activeClassId);
        if (effectiveClasses.length > 0) {
          setHonorClassId((prev) => {
            if (studentLockedClassId) return studentLockedClassId;
            return prev && effectiveClasses.some((c) => c.id === prev)
              ? prev
              : effectiveClasses[0].id;
          });
        }

        let effectiveLessons = data.lessons;
        if (
          portal === 'student' &&
          effectiveLessons.length === 0 &&
          sdkSnap &&
          sdkSnap.lessons.length > 0
        ) {
          const targetCid = studentLockedClassId || activeClassId;
          const filtered = targetCid
            ? sdkSnap.lessons.filter((l) => isLessonAssignedToClass(l, targetCid))
            : sdkSnap.lessons;
          if (filtered.length > 0) {
            effectiveLessons = stripAnswersForStudent(filtered);
          }
        }

        setLessons(effectiveLessons);
        cacheLessonsOffline(effectiveLessons);
        const mergedCloudSubs =
          cloudSubsRef.current.length > 0
            ? mergeLatestSubmissions(data.submissions ?? [], cloudSubsRef.current)
            : (data.submissions ?? []);
        if (cloudSubsRef.current.length > 0 && mergedCloudSubs.length > (data.submissions?.length ?? 0)) {
          recomputeScoreViewsFromSubs(mergedCloudSubs, resolvedClassId, effectiveLessons);
        } else {
          setLeaderboard(data.leaderboard);
          setDomainChampions(data.domainChampions ?? []);
          setCompetencyMatrix(data.competencyMatrix);
          setGroupProgress(data.groupProgress ?? {});
        }
        setNotifications(
          data.notifications.length > 0
            ? data.notifications
            : sdkSnap?.notifications ?? data.notifications,
        );
        setActivityLogs(data.activityLogs);
        if (data.sharedAppUrl) {
          setSharedAppUrl(data.sharedAppUrl);
        }
        if (data.syncMeta !== undefined) {
          setSyncMeta(data.syncMeta ?? null);
        }
        if (data.studentMemoryMeta !== undefined) {
          setStudentMemoryMeta(data.studentMemoryMeta ?? null);
        }
        if (data.submissions || cloudSubsRef.current.length > 0) {
          setSubmissions(mergedCloudSubs);
        }

        if (
          session &&
          browserPermission === 'granted' &&
          typeof window !== 'undefined' &&
          'Notification' in window
        ) {
          for (const n of data.notifications) {
            if (
              n.classId === session.classId &&
              !n.readByGroupIds.includes(session.groupId) &&
              !seenNotifIdsRef.current.has(n.id)
            ) {
              new Notification(n.title, { body: n.message });
              seenNotifIdsRef.current.add(n.id);
            }
          }
        }
      } catch {
        // Keep cached lessons intact when network flickers
      }
    },
    [
      activeClassId,
      activeTab,
      browserPermission,
      honorLessonId,
      isOfflineEffective,
      lang,
      portal,
      recomputeScoreViewsFromSubs,
      session,
      stripAnswersForStudent,
      studentLockedClassId,
      teacherUnlocked,
      workspaceCode,
    ],
  );

  const [teacherCloudUid, setTeacherCloudUid] = useState<string | null>(
    () => auth.currentUser?.uid ?? null,
  );
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setTeacherCloudUid(u?.uid ?? null);
    });
    return () => unsub();
  }, []);

  const activeClassIdRef = useRef(activeClassId);
  activeClassIdRef.current = activeClassId;
  const recomputeScoreViewsFromSubsRef = useRef(recomputeScoreViewsFromSubs);
  recomputeScoreViewsFromSubsRef.current = recomputeScoreViewsFromSubs;

  // Play-activated real-time zero-login Wi-Fi submission sync across ALL 10 student tablets AND Teacher Studio!
  // Students do NOT read submissions on the idle IdentityGate login screen — reading begins ONLY after joining a class!
  const shouldReadClassSubmissions =
    !isOfflineEffective &&
    (portal !== 'student' || Boolean(session?.classId));

  useEffect(() => {
    if (!shouldReadClassSubmissions) return;
    let cancelled = false;
    const teacherShareCode = teacherCloudUid
      ? defaultShareCodeForUid(teacherCloudUid)
      : null;
    const primaryWs = workspaceCode || teacherShareCode || DEFAULT_PUBLIC_WORKSPACE_ID;
    const wsSources = Array.from(new Set([primaryWs, DEFAULT_PUBLIC_WORKSPACE_ID]));

    const applyIncomingRows = (rows: AnswerSubmission[]) => {
      if (cancelled || rows.length === 0) return;
      const officialRows = rows.filter((s) => !isLiveSessionScopedSubmission(s));
      if (officialRows.length === 0) return;
      cloudSubsRef.current = officialRows;
      const mergedAll = applyPublicSubmissionsToLocalStore(officialRows);
      setSubmissions(mergedAll);
      recomputeScoreViewsFromSubsRef.current(
        mergedAll,
        activeClassIdRef.current,
        lessonsRef.current,
      );
    };

    const unsub = subscribeLivePublicSubmissions(wsSources, applyIncomingRows);

    // Self-Paced 10-Group HTTPS REST safety-net for Teacher ONLY during Mon/Tue/Fri 13:00-17:00 VN
    // so flaky school Wi-Fi WebChannel stalls NEVER hide student scores! (0 background reads off-peak)
    let timerId: number | null = null;
    const scheduleSelfPacedFallback = () => {
      if (cancelled || portal !== 'teacher' || !teacherUnlocked) return;
      const delayMs = getClassroomRestPollIntervalMs('self_paced_teacher');
      if (delayMs === null) return;
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        if (typeof document === 'undefined' || !document.hidden) {
          try {
            const results = await Promise.all(
              wsSources.map((ws) => fetchPublicSubmissionsViaRestDetailed(firebaseConfig, ws)),
            );
            const combined = results.flatMap((r) => (r.ok ? r.submissions : []));
            if (combined.length > 0) {
              applyIncomingRows(combined);
            }
          } catch {
            // Non-fatal
          }
        }
        scheduleSelfPacedFallback();
      }, delayMs);
    };
    scheduleSelfPacedFallback();

    return () => {
      cancelled = true;
      unsub();
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [portal, shouldReadClassSubmissions, teacherCloudUid, teacherUnlocked, workspaceCode]);

  // Real-time zero-login Firebase Web SDK subscription for Student Portal (`publicWorkspaces/default` + `WS-...`)
  // Guarantees incognito students ALWAYS see all teacher classes & self-paced lessons even if REST API fails!
  useEffect(() => {
    if (portal !== 'student' || isOfflineEffective) return;
    let cancelled = false;
    const unsub = subscribePublicWorkspace(workspaceCode, (snap) => {
      if (cancelled) return;
      cloudPublicSnapRef.current = snap;
      // Mirror full snapshot (with answer keys) into browser local store so local grading works seamlessly
      applyPublicWorkspaceSnapshotToLocalStore(snap);
      if (snap.classes.length > 0) {
        setClasses((prev) => (snap.classes.length >= prev.length || prev.length === 0 ? snap.classes : prev));
        setHonorClassId((prev) => {
          if (studentLockedClassId) return studentLockedClassId;
          return prev && snap.classes.some((c) => c.id === prev) ? prev : snap.classes[0].id;
        });
      }
      if (snap.lessons.length > 0) {
        const targetCid = studentLockedClassId || '';
        const matching = targetCid
          ? snap.lessons.filter((l) => isLessonAssignedToClass(l, targetCid))
          : snap.lessons;
        const stripped = stripAnswersForStudent(matching);
        setLessons((prev) => {
          if (stripped.length === 0) return prev;
          return stripped;
        });
        cacheLessonsOffline(stripped);
      }
      if (snap.notifications && snap.notifications.length > 0) {
        const targetCid = studentLockedClassId || '';
        setNotifications(
          targetCid
            ? snap.notifications.filter((n) => !n.classId || n.classId === targetCid)
            : snap.notifications,
        );
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [isOfflineEffective, portal, stripAnswersForStudent, studentLockedClassId, workspaceCode]);

  useEffect(() => {
    fetchBootstrap(false);
  }, [fetchBootstrap]);

  useEffect(() => {
    if (activeTab === 'play' || activeTab === 'honor' || activeTab === 'teacher') {
      fetchBootstrap(true);
    }
  }, [activeTab, fetchBootstrap]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseEntryParams(
        window.location.pathname,
        window.location.search,
        window.location.hash,
      );
      setEntryParams(parsed);
      if (parsed.workspaceCode) {
        window.localStorage.setItem(WORKSPACE_CODE_KEY, parsed.workspaceCode);
        setWorkspaceCode(parsed.workspaceCode);
      }
      setPortal(parsed.portal);
      if (parsed.classId || parsed.tabletNumber) {
        setClassroomFocusMode(true);
      }
      setActiveTab(
        parsed.portal === 'teacher'
          ? 'teacher'
          : parsed.experienceMode === 'home'
            ? 'self_assess'
            : parsed.autostart
              ? 'play'
              : 'identity',
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleSyncNow = useCallback(async () => {
    if (isOfflineEffective || offlineQueue.length === 0 || syncing) return;
    setSyncing(true);
    try {
      const result = await syncOfflineQueueToServer(lang);
      setOfflineQueue(result.remaining);
      if (result.syncedCount > 0) {
        setSyncNotice(
          lang === 'vi'
            ? `Đã đồng bộ thành công ${result.syncedCount} câu trả lời ngoại tuyến!`
            : `Synced ${result.syncedCount} offline answers!`,
        );
        window.setTimeout(() => setSyncNotice(null), 4000);
        await fetchBootstrap();
      }
    } catch {
      // Leave in queue if network still flaky
    } finally {
      setSyncing(false);
    }
  }, [fetchBootstrap, isOfflineEffective, lang, offlineQueue.length, syncing]);

  // Auto-sync when connectivity returns and queue has items
  useEffect(() => {
    if (!isOfflineEffective && offlineQueue.length > 0) {
      handleSyncNow();
    }
  }, [handleSyncNow, isOfflineEffective, offlineQueue.length]);

  // Poll for new teacher assignments / notifications only when backed by local Express server.
  // On static hosting (GitHub Pages), real-time Firestore `onSnapshot` subscriptions already push
  // workspace updates, live sessions, and submissions without re-reading the entire database every 20s!
  useEffect(() => {
    if (isStaticHostingEnvironment()) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchBootstrap();
    }, 120000);
    return () => window.clearInterval(timer);
  }, [fetchBootstrap]);

  // Real-time zero-login listener for Teacher-Paced Live Classroom Session (Kahoot/Quizizz mode)
  useEffect(() => {
    if (portal !== 'student' || !session?.classId) {
      setLiveSession(null);
      setEmbeddedLiveLesson(null);
      return;
    }
    // CRITICAL: When Wi-Fi drops briefly, NEVER wipe active liveSession/standings or kick students out!
    if (isOfflineEffective) {
      return;
    }
    let cancelled = false;
    const targetClassId = session.classId;
    let cloudHasConfirmedActive = false;
    const LIVE_SESSION_MAX_AGE_MS = 2 * 60 * 60 * 1000;

    const isFreshActiveSession = (s?: LiveQuizSession | null): boolean => {
      if (!s || !s.active) return false;
      const ts = Date.parse(s.updatedAt || '');
      if (Number.isFinite(ts) && Date.now() - ts > LIVE_SESSION_MAX_AGE_MS) {
        return false;
      }
      return true;
    };

    const mergeEmbeddedLesson = (embedded?: Lesson | null) => {
      if (cancelled || !embedded || !embedded.id || !Array.isArray(embedded.questions) || embedded.questions.length === 0) {
        return;
      }
      const stripped: Lesson = {
        ...embedded,
        questions: embedded.questions.map((q) => ({ ...q, correctAnswer: undefined })),
      };
      setEmbeddedLiveLesson(stripped);
      setLessons((prev) => {
        if (prev.some((l) => l.id === stripped.id)) return prev;
        return [stripped, ...prev];
      });
    };

    // Authoritative push from Cloud Firestore `onSnapshot`
    const applyCloudSnapshot = (
      incoming: LiveQuizSession | null,
      embeddedLesson?: Lesson | null,
    ) => {
      if (cancelled) return;
      mergeEmbeddedLesson(embeddedLesson);
      if (incoming && isFreshActiveSession(incoming)) {
        cloudHasConfirmedActive = true;
        setLiveSession((prev) => {
          if (!prev) return incoming;
          const prevTs = Date.parse(prev.updatedAt || '') || 0;
          const nextTs = Date.parse(incoming.updatedAt || '') || 0;
          return nextTs >= prevTs ? incoming : prev;
        });
      } else {
        cloudHasConfirmedActive = false;
        setLiveSession((prev) => {
          if (!prev) return null;
          if (!incoming) return null;
          const prevTs = Date.parse(prev.updatedAt || '') || 0;
          const nextTs = Date.parse(incoming.updatedAt || '') || 0;
          return nextTs >= prevTs ? null : prev;
        });
      }
    };

    // Fallback poll from `/api/live-session`: NEVER wipe an active Cloud session with a transient `null`!
    const applyPollSnapshot = (
      incoming: LiveQuizSession | null,
      pollLesson?: Lesson | null,
    ) => {
      if (cancelled) return;
      mergeEmbeddedLesson(pollLesson);
      if (!incoming) {
        if (!cloudHasConfirmedActive) {
          setLiveSession((prev) => prev);
        }
        return;
      }
      if (isFreshActiveSession(incoming)) {
        setLiveSession((prev) => {
          if (!prev) return incoming;
          const prevTs = Date.parse(prev.updatedAt || '') || 0;
          const nextTs = Date.parse(incoming.updatedAt || '') || 0;
          return nextTs >= prevTs ? incoming : prev;
        });
      } else {
        setLiveSession((prev) => {
          if (!prev) return null;
          const prevTs = Date.parse(prev.updatedAt || '') || 0;
          const nextTs = Date.parse(incoming.updatedAt || '') || 0;
          return nextTs >= prevTs ? null : prev;
        });
      }
    };

    // 1) Instant push from Cloud Firestore (zero login!)
    const unsubCloud = subscribeLiveQuizSession(targetClassId, applyCloudSnapshot);

    // 2) Lightweight 1-read HTTPS REST fallback (`sessionOnly=1` on static hosting = only 1 Firestore read/tick!):
    // 5s during Mon/Tue/Fri 13:00-17:00 VN teaching hours, 15s off-peak — prevents school Wi-Fi WebChannel stalls!
    const staticHost = isStaticHostingEnvironment();
    const pollLive = async (opts: { localOnly?: boolean; sessionOnly?: boolean } = {}) => {
      try {
        const params = new URLSearchParams({ classId: targetClassId });
        if (opts.localOnly) params.set('localOnly', '1');
        if (opts.sessionOnly) params.set('sessionOnly', '1');
        const res = await apiRequestJson<{
          session?: LiveQuizSession | null;
          submissions?: AnswerSubmission[];
          lesson?: Lesson | null;
        }>(
          `/api/live-session?${params.toString()}`,
          {},
          lang,
        );
        if (cancelled || !res.ok || !res.data) return;
        applyPollSnapshot(res.data.session ?? null, res.data.lesson ?? null);
        if (Array.isArray(res.data.submissions) && res.data.submissions.length > 0 && res.data.session?.sessionId) {
          const scoped = filterSubmissionsForLiveSession(
            res.data.submissions,
            res.data.session.sessionId,
          );
          if (scoped.length > 0) {
            setLiveSubmissions((prev) => mergeLatestSubmissions(prev, scoped));
          }
        }
      } catch {
        // Non-fatal
      }
    };
    void pollLive({ sessionOnly: staticHost });
    let pollTimer: number | null = null;
    const scheduleNextPoll = () => {
      if (cancelled) return;
      const delayMs = getClassroomRestPollIntervalMs('live_student_session') ?? 15_000;
      pollTimer = window.setTimeout(() => {
        if (cancelled) return;
        if (typeof document === 'undefined' || !document.hidden) {
          void pollLive({ sessionOnly: staticHost });
        }
        scheduleNextPoll();
      }, delayMs);
    };
    scheduleNextPoll();
    const onStorageSync = () => {
      void pollLive({ localOnly: staticHost });
    };
    window.addEventListener('storage', onStorageSync);

    return () => {
      cancelled = true;
      unsubCloud();
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      window.removeEventListener('storage', onStorageSync);
    };
  }, [isOfflineEffective, lang, portal, session?.classId]);

  // Real-time submissions stream strictly scoped to THIS Live Presentation sessionId
  useEffect(() => {
    if (portal !== 'student' || !session?.classId || !liveSession?.active || isOfflineEffective) {
      return;
    }
    const activeSessionId = liveSession.sessionId;
    setLiveSubmissions((prev) => filterSubmissionsForLiveSession(prev, activeSessionId));
    const wsSources = [getLiveSessionDocId(session.classId)];
    const unsub = subscribeLivePublicSubmissions(wsSources, (rows) => {
      const relevant = filterSubmissionsForLiveSession(rows, activeSessionId).filter(
        (s) => s.lessonId === liveSession.lessonId,
      );
      if (relevant.length > 0) {
        setLiveSubmissions((prev) => mergeLatestSubmissions(prev, relevant));
      }
    });
    return () => unsub();
  }, [
    isOfflineEffective,
    liveSession?.active,
    liveSession?.lessonId,
    liveSession?.sessionId,
    portal,
    session?.classId,
  ]);

  // Whenever Live Presentation ends or is dismissed, immediately refresh groupProgress so Self-Paced skips already-completed questions!
  useEffect(() => {
    if (portal === 'student' && session?.classId && (!liveSession?.active || Boolean(dismissedLiveSessionId))) {
      void fetchBootstrap(true);
    }
  }, [dismissedLiveSessionId, fetchBootstrap, liveSession?.active, portal, session?.classId]);

  // If a brand-new Live Session starts (different sessionId), clear any earlier dismissal automatically
  useEffect(() => {
    if (liveSession?.active && dismissedLiveSessionId && liveSession.sessionId !== dismissedLiveSessionId) {
      setDismissedLiveSessionId(null);
    }
  }, [dismissedLiveSessionId, liveSession?.active, liveSession?.sessionId]);

  // If teacher starts a live session for a lesson not yet cached on tablet, fetch it right away
  useEffect(() => {
    if (
      portal === 'student' &&
      liveSession?.active &&
      !lessons.some((l) => l.id === liveSession.lessonId)
    ) {
      void fetchBootstrap(true);
    }
  }, [fetchBootstrap, lessons, liveSession?.active, liveSession?.lessonId, portal]);

  const handleConfirmSession = (next: SessionIdentity) => {
    setSession(next);
    saveSession(next);
    setHonorClassId(next.classId);
    setHonorInitialMode('classroom');
    setSelectedLessonId(null);
    setClassroomFocusMode(true);
    setActiveTab('play');
  };

  const handleEnterTenGroupArena = (next: SessionIdentity) => {
    setSession(next);
    saveSession(next);
    setHonorClassId(next.classId);
    setHonorInitialMode('classroom');
    setSelectedLessonId(null);
    setClassroomFocusMode(true);
    setActiveTab('arena10');
  };

  const handleClearSession = () => {
    setSession(null);
    saveSession(null);
    setSelectedLessonId(null);
    if (!isLockedStudentLink) {
      setClassroomFocusMode(false);
    }
    setActiveTab('identity');
  };

  // Persist & aggregate accumulated classroom group points per (Class + Tablet) across all official submissions, leaderboard, and active progress
  const classroomGroupScores = useMemo<Record<string, number>>(() => {
    const merged = syncClassroomGroupWalletsFromSubmissions(submissions);
    const lbClass = (honorClassId || session?.classId || classes[0]?.id || '').trim();
    if (lbClass && !honorLessonId && leaderboard.length > 0) {
      for (const row of leaderboard) {
        const tabNum = extractTabletNumberFromGroupId(row.GroupID);
        const key = getClassroomGroupAvatarKey(lbClass, tabNum);
        const pts = Math.max(0, Math.round(Number(row.Score) || 0));
        if (pts > (merged[key] ?? 0)) {
          const synced = loadClassroomGroupWallet(lbClass, tabNum, pts);
          merged[key] = synced.totalEarnedPoints;
        }
      }
    }
    if (session?.classId && session?.tabletNumber) {
      const progTotal = Object.values(groupProgress).reduce(
        (acc, g) => acc + Math.max(0, Math.round(Number(g?.totalPoints) || 0)),
        0,
      );
      const key = getClassroomGroupAvatarKey(session.classId, session.tabletNumber);
      const best = Math.max(merged[key] ?? 0, progTotal);
      const synced = loadClassroomGroupWallet(session.classId, session.tabletNumber, best);
      merged[key] = synced.totalEarnedPoints;
    }
    return merged;
  }, [
    classes,
    groupProgress,
    honorClassId,
    honorLessonId,
    leaderboard,
    liveSubmissions,
    session?.classId,
    session?.tabletNumber,
    submissions,
  ]);

  const activeGroupEarnedPoints = session
    ? classroomGroupScores[
        getClassroomGroupAvatarKey(session.classId, session.tabletNumber)
      ] ?? 0
    : 0;

  const handleUpdateSessionAvatar = (avatar3d: LearnerAvatar3DConfig) => {
    setSession((prev) => {
      if (!prev) return prev;
      const saved = saveClassroomGroupAvatar(prev.classId, prev.tabletNumber, avatar3d);
      const next: SessionIdentity = { ...prev, avatar3d: saved };
      saveSession(next);
      return next;
    });
  };

  const handleQueueOffline = (item: OfflineQueueItem) => {
    const next = enqueueOfflineAnswer(item);
    setOfflineQueue(next);
  };

  const handleMarkNotifRead = async (id: string) => {
    if (!session) return;
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === id && !n.readByGroupIds.includes(session.groupId)
          ? { ...n, readByGroupIds: [...n.readByGroupIds, session.groupId] }
          : n,
      ),
    );
    try {
      await apiRequestJson(
        '/api/notifications/read',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notificationId: id, groupId: session.groupId }),
        },
        lang,
      );
    } catch {
      // ignore if offline
    }
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setBrowserPermission(perm);
  };

  const unreadCount = session
    ? notifications.filter(
        (n) =>
          n.classId === session.classId &&
          !n.readByGroupIds.includes(session.groupId),
      ).length
    : notifications.length;

  const isSubpathOrStaticHost = () => {
    if (typeof window === 'undefined') return false;
    const pathClean = window.location.pathname
      .replace(/\/(teacher|giao-vien|tu-danh-gia|self-assessment)\/?$/i, '')
      .replace(/\/index\.html$/i, '')
      .replace(/\/+$/, '');
    return window.location.hostname.endsWith('.github.io') || pathClean.length > 0;
  };

  const getCleanBasePath = () => {
    if (typeof window === 'undefined') return '/';
    const cleaned = window.location.pathname
      .replace(/\/(teacher|giao-vien|tu-danh-gia|self-assessment)\/?$/i, '')
      .replace(/\/index\.html$/i, '')
      .replace(/\/+$/, '');
    return cleaned ? `${cleaned}/` : '/';
  };

  const switchToTeacherPortal = () => {
    const nextUrl = isSubpathOrStaticHost()
      ? `${getCleanBasePath()}?role=teacher`
      : '/teacher';
    window.history.pushState({}, '', nextUrl);
    setPortal('teacher');
    setActiveTab('teacher');
  };

  const switchToStudentPortal = () => {
    window.history.pushState({}, '', getCleanBasePath());
    setPortal('student');
    setActiveTab(session ? 'play' : 'identity');
  };

  const handleTeacherUnlocked = () => {
    setTeacherUnlocked(true);
    setActiveTab('teacher');
  };

  const handleLockTeacherPortal = () => {
    clearAdminSession();
    setTeacherUnlocked(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopNav
        portal={portal}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'self_assess' && !isLockedStudentLink) {
            setClassroomFocusMode(false);
          }
          setActiveTab(tab);
        }}
        session={session}
        classroomFocusMode={classroomFocusMode}
        isLockedStudentLink={isLockedStudentLink}
        copy={copy}
        lang={lang}
        onQuickSwitchShift={() => {
          setActiveTab('identity');
        }}
        onSwitchToStudentPortal={switchToStudentPortal}
      />

      {/* Workspace Utility Toolbar (below header, clean controls) */}
      <div className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {/* Language Switcher */}
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              <Globe className="w-3.5 h-3.5 text-slate-500 ml-1.5" />
              <button
                type="button"
                onClick={() => setLang('vi')}
                className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                  lang === 'vi' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Tiếng Việt
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                English
              </button>
            </div>

            {/* Visual/Icon Mode Switcher */}
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              <Smile className="w-3.5 h-3.5 text-slate-500 ml-1.5" />
              <button
                type="button"
                onClick={() => setUiMode('kid')}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  uiMode === 'kid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {copy.kidModeLabel}
              </button>
              <button
                type="button"
                onClick={() => setUiMode('standard')}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                  uiMode === 'standard'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {copy.standardModeLabel}
              </button>
            </div>

            {/* Classroom Focus Mode Indicator / Toggle */}
            {portal === 'student' && (classroomFocusMode || isLockedStudentLink) && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 font-semibold">
                <Focus className="w-3.5 h-3.5 text-sky-600" />
                <span>
                  {lang === 'vi'
                    ? `Tập trung Trên lớp${session ? ` · ${session.classId}` : ''}`
                    : `Classroom Focus${session ? ` · ${session.classId}` : ''}`}
                </span>
                {!isLockedStudentLink && (
                  <button
                    type="button"
                    onClick={() => setClassroomFocusMode(false)}
                    className="ml-1 text-[11px] underline text-sky-700 hover:text-sky-900 cursor-pointer"
                  >
                    {lang === 'vi' ? 'Mở Tự đánh giá' : 'Show Self-Check'}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Offline Sync Control & Simulator */}
            <button
              type="button"
              onClick={() => setSimulateOffline((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
                isOfflineEffective
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isOfflineEffective ? (
                <WifiOff className="w-3.5 h-3.5" />
              ) : (
                <Wifi className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>
                {isOfflineEffective
                  ? copy.offlineSimulatedLabel
                  : copy.offlineReadyLabel}
              </span>
            </button>

            {offlineQueue.length > 0 && (
              <button
                type="button"
                disabled={isOfflineEffective || syncing}
                onClick={handleSyncNow}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-600 text-white font-semibold disabled:opacity-50 cursor-pointer tabular-nums"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>
                  {offlineQueue.length} {copy.pendingSyncLabel} · {copy.syncNowBtn}
                </span>
              </button>
            )}

            {/* Push Notification Center Trigger */}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer tabular-nums"
            >
              <Bell className="w-3.5 h-3.5 text-sky-600" />
              <span>
                {lang === 'vi' ? 'Thông báo' : 'Alerts'} ({unreadCount})
              </span>
            </button>
          </div>
        </div>
      </div>

      {syncNotice && (
        <div
          role="status"
          className="bg-emerald-600 text-white text-xs sm:text-sm font-semibold py-2 px-4 text-center"
        >
          {syncNotice}
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {portal === 'teacher' ? (
          !teacherUnlocked ? (
            <TeacherPinGate
              onUnlocked={handleTeacherUnlocked}
              onBackToStudent={switchToStudentPortal}
              lang={lang}
            />
          ) : activeTab === 'honor' ? (
            <HonorBoard
              classes={classes}
              selectedClassId={honorClassId}
              isTeacherPortal
              onChangeClass={(cid) => {
                setHonorClassId(cid);
                setHonorLessonId('');
              }}
              lessons={lessons}
              selectedLessonId={honorLessonId}
              onChangeLesson={(lid) => setHonorLessonId(lid)}
              leaderboard={leaderboard}
              domainChampions={domainChampions}
              copy={copy}
              lang={lang}
            />
          ) : (
            <TeacherStudio
              classes={classes}
              lessons={lessons}
              competencyMatrix={competencyMatrix}
              activityLogs={activityLogs}
              submissions={submissions}
              notifications={notifications}
              syncMeta={syncMeta}
              studentMemoryMeta={studentMemoryMeta}
              sharedAppUrl={sharedAppUrl}
              selectedClassId={activeClassId}
              onRefreshData={() => fetchBootstrap(true)}
              onLockTeacherPortal={handleLockTeacherPortal}
              copy={copy}
              lang={lang}
            />
          )
        ) : (
          <>
            {activeTab === 'identity' && (
              <IdentityGate
                classes={classes}
                activeSession={session}
                classroomGroupScores={classroomGroupScores}
                initialClassId={entryParams.classId}
                initialTabletNumber={entryParams.tabletNumber}
                isLockedStudentLink={isLockedStudentLink}
                preferTenGroupArena={entryParams.tenGroupArenaMode}
                onConfirmSession={handleConfirmSession}
                onEnterTenGroupArena={handleEnterTenGroupArena}
                onClearSession={handleClearSession}
                onSwitchToHomeAssessment={() => {
                  setClassroomFocusMode(false);
                  setActiveTab('self_assess');
                }}
                copy={copy}
                lang={lang}
                uiMode={uiMode}
              />
            )}

            {activeTab === 'play' && (
              <StudentArena
                session={session}
                lessons={
                  embeddedLiveLesson &&
                  !lessons.some((l) => l.id === embeddedLiveLesson.id)
                    ? [embeddedLiveLesson, ...lessons]
                    : lessons
                }
                liveSession={liveSession}
                liveSessionDismissed={Boolean(
                  liveSession?.active && dismissedLiveSessionId === liveSession.sessionId,
                )}
                onDismissLiveSession={() => {
                  if (liveSession?.sessionId) {
                    setDismissedLiveSessionId(liveSession.sessionId);
                  }
                }}
                onRejoinLiveSession={() => setDismissedLiveSessionId(null)}
                liveSubmissions={liveSubmissions}
                selectedLessonId={selectedLessonId}
                onSelectLesson={setSelectedLessonId}
                groupProgress={groupProgress}
                groupEarnedPoints={activeGroupEarnedPoints}
                notifications={notifications}
                onGoToIdentity={() => setActiveTab('identity')}
                onGoToHonorBoard={() => {
                  if (session) setHonorClassId(session.classId);
                  setHonorLessonId('');
                  setHonorInitialMode('classroom');
                  setActiveTab('honor');
                }}
                onRefreshLessons={() => fetchBootstrap(true)}
                onUpdateSessionAvatar={handleUpdateSessionAvatar}
                isOfflineEffective={isOfflineEffective}
                onOnlineSubmission={(sub, officialSub) => {
                  const isLiveSub = isLiveSessionScopedSubmission(sub);
                  if (isLiveSub) {
                    setLiveSubmissions((prev) => mergeLatestSubmissions(prev, [sub]));
                  }
                  const permanentSub = isLiveSub ? officialSub ?? null : sub;
                  if (permanentSub) {
                    const mergedAll = applyPublicSubmissionsToLocalStore([permanentSub]);
                    setSubmissions(mergedAll);
                    syncClassroomGroupWalletsFromSubmissions(mergedAll);
                    recomputeScoreViewsFromSubsRef.current(
                      mergedAll,
                      activeClassIdRef.current,
                      lessonsRef.current,
                    );
                  }
                  const progressSub = permanentSub ?? sub;
                  setGroupProgress((prev) => {
                    const entry = prev[progressSub.lessonId] ?? {
                      answeredQuestionIds: [],
                      correctCount: 0,
                      totalPoints: 0,
                    };
                    if (entry.answeredQuestionIds.includes(progressSub.questionId)) {
                      return prev;
                    }
                    return {
                      ...prev,
                      [progressSub.lessonId]: {
                        answeredQuestionIds: [...entry.answeredQuestionIds, progressSub.questionId],
                        correctCount: entry.correctCount + (progressSub.isCorrect ? 1 : 0),
                        totalPoints: entry.totalPoints + progressSub.totalPoints,
                      },
                    };
                  });
                  fetchBootstrap(true);
                }}
                onQueueOffline={handleQueueOffline}
                copy={copy}
                lang={lang}
                uiMode={uiMode}
              />
            )}

            {activeTab === 'arena10' &&
              (session ? (
                <TenGroupArenaStudentView
                  session={session}
                  classes={classes}
                  lessons={lessons}
                  lang={lang}
                  uiMode={uiMode}
                  isOfflineEffective={isOfflineEffective}
                  groupEarnedPoints={activeGroupEarnedPoints}
                  onUpdateSessionAvatar={handleUpdateSessionAvatar}
                  onBackToSelfPaced={() => {
                    if (liveSession?.sessionId) {
                      setDismissedLiveSessionId(liveSession.sessionId);
                    }
                    setActiveTab('play');
                  }}
                />
              ) : (
                <IdentityGate
                  classes={classes}
                  activeSession={session}
                  classroomGroupScores={classroomGroupScores}
                  initialClassId={entryParams.classId}
                  initialTabletNumber={entryParams.tabletNumber}
                  isLockedStudentLink={isLockedStudentLink}
                  preferTenGroupArena
                  onConfirmSession={handleConfirmSession}
                  onEnterTenGroupArena={handleEnterTenGroupArena}
                  onClearSession={handleClearSession}
                  onSwitchToHomeAssessment={() => {
                    setClassroomFocusMode(false);
                    setActiveTab('self_assess');
                  }}
                  copy={copy}
                  lang={lang}
                  uiMode={uiMode}
                />
              ))}

            {activeTab === 'self_assess' && !isLockedStudentLink && (
              <SelfAssessmentHub
                classes={classes}
                onSwitchToClassroom={() => {
                  setActiveTab('identity');
                }}
                onGoToHonorBoard={() => {
                  setHonorInitialMode('self_learners');
                  setActiveTab('honor');
                }}
                lang={lang}
                uiMode={uiMode}
              />
            )}

            {activeTab === 'honor' && (
              <HonorBoard
                classes={classes}
                selectedClassId={studentLockedClassId || honorClassId}
                lockedClassId={
                  classroomFocusMode || isLockedStudentLink ? studentLockedClassId : null
                }
                initialBoardMode={honorInitialMode}
                onChangeClass={(cid) => {
                  if (!studentLockedClassId || !classroomFocusMode) {
                    setHonorClassId(cid);
                    setHonorLessonId('');
                  }
                }}
                lessons={lessons}
                selectedLessonId={honorLessonId}
                onChangeLesson={(lid) => setHonorLessonId(lid)}
                leaderboard={leaderboard}
                domainChampions={domainChampions}
                copy={copy}
                lang={lang}
              />
            )}
          </>
        )}
      </main>

      {portal === 'student' && (
        <footer className="border-t border-slate-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>
              {lang === 'vi'
                ? 'Giao diện Học sinh · Công dân số TT 02/2025'
                : 'Student Portal · Digital Citizenship'}
            </span>
            {!isLockedStudentLink && (
              <button
                type="button"
                onClick={switchToTeacherPortal}
                className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-sky-700 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {lang === 'vi'
                    ? 'Cổng Giáo Viên (Admin)'
                    : 'Teacher Portal (Admin)'}
                </span>
              </button>
            )}
          </div>
        </footer>
      )}

      <NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={notifications}
        currentGroupId={session?.groupId}
        onMarkRead={handleMarkNotifRead}
        onJumpToLesson={(lid) => {
          setSelectedLessonId(lid);
          if (portal === 'teacher') {
            window.history.pushState({}, '', getCleanBasePath());
            setPortal('student');
          }
          setActiveTab('play');
        }}
        browserPermission={browserPermission}
        onRequestBrowserPermission={handleRequestBrowserPermission}
        copy={copy}
        lang={lang}
      />
    </div>
  );
}
