import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Maximize2,
  Minimize2,
  Minus,
  Music,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Tablet,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { getCompetencyById } from '../shared/competencies';
import {
  buildLiveCumulativeStandings,
  buildLiveQuestionStats,
  buildLiveSessionSubmissionId,
  createReverseOrderedLiveSessionId,
  filterSubmissionsForLiveSession,
  getLiveSessionDocId,
} from '../shared/liveSession';
import { gradeShortAnswer, hasMultiFactorAndPattern } from '../shared/scoring';
import {
  AnswerSubmission,
  ClassRoom,
  Language,
  Lesson,
  LiveQuizPhase,
  LiveQuizSession,
} from '../shared/types';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  extractTabletNumberFromGroupId,
  resolveClassroomGroupAvatar,
  syncClassroomGroupWalletsFromSubmissions,
} from '../shared/classroomAvatar';
import { Avatar3DRenderer } from './Avatar3DRenderer';
import { ShortAnswerKeyPills } from './ShortAnswerBreakdownView';
import { apiRequestJson, isStaticHostingEnvironment } from '../utils/apiClient';
import { getClassroomRestPollIntervalMs } from '../utils/classroomSyncSchedule';
import {
  CLASSROOM_MUSIC_THEMES,
  classroomMusic,
  ClassroomMusicTheme,
} from '../utils/classroomMusicEngine';
import {
  DEFAULT_PUBLIC_WORKSPACE_ID,
  isLessonAssignedToClass,
  LEGACY_FALLBACK_WORKSPACE_ID,
  mergeLatestSubmissions,
  normalizeClassCode,
} from '../utils/firestoreHelpers';
import {
  cleanupStaleLiveSessionSubmissions,
  defaultShareCodeForUid,
  deleteSubmissionsFromCloud,
  fetchActiveLiveQuizSessionFromCloud,
  fetchPublicSubmissionsViaSdk,
  publishLiveQuizSessionToCloud,
  saveSubmissionToFirestore,
  subscribeLivePublicSubmissions,
  writePublicSubmissionViaSdk,
} from '../utils/firestoreSync';
import { selectMissingOfficialSubmissionsFromLive } from '../utils/livePointsCommit';
import { applyPublicSubmissionsToLocalStore } from '../utils/localStoreApi';
import {
  fetchPublicSubmissionsByIdsViaRest,
  writePublicSubmissionViaRest,
} from '../utils/publicFirestoreRest';
import {
  clearLivePresenterRecovery,
  loadLivePresenterRecovery,
  matchesLivePresenterRecovery,
  saveLivePresenterRecovery,
} from '../utils/livePresenterRecovery';
import { closeTenGroupArenaOnCloud } from '../utils/tenGroupArenaSync';
import { buildStudentJoinUrl } from '../utils/routing';

interface LiveQuizPresenterModalProps {
  lesson: Lesson;
  classes: ClassRoom[];
  initialClassId?: string;
  submissions: AnswerSubmission[];
  hostName: string;
  cloudUid?: string | null;
  shareOrigin: string;
  lang: Language;
  onRefreshData: () => Promise<void>;
  onRefreshSessionPoints?: () => Promise<void>;
  onClose: () => void;
}

const OPTION_STYLES = [
  { bg: 'bg-rose-600', lightBg: 'bg-rose-50', border: 'border-rose-200', bar: 'bg-rose-500', shape: '▲', letter: 'A' },
  { bg: 'bg-blue-600', lightBg: 'bg-blue-50', border: 'border-blue-200', bar: 'bg-blue-500', shape: '◆', letter: 'B' },
  { bg: 'bg-amber-500', lightBg: 'bg-amber-50', border: 'border-amber-200', bar: 'bg-amber-500', shape: '●', letter: 'C' },
  { bg: 'bg-emerald-600', lightBg: 'bg-emerald-50', border: 'border-emerald-200', bar: 'bg-emerald-500', shape: '■', letter: 'D' },
  { bg: 'bg-indigo-600', lightBg: 'bg-indigo-50', border: 'border-indigo-200', bar: 'bg-indigo-500', shape: '★', letter: 'E' },
  { bg: 'bg-teal-600', lightBg: 'bg-teal-50', border: 'border-teal-200', bar: 'bg-teal-500', shape: '⬢', letter: 'F' },
];

const DURATION_OPTIONS = [15, 20, 30, 45, 60];

export function LiveQuizPresenterModal({
  lesson,
  classes,
  initialClassId,
  submissions,
  hostName,
  cloudUid,
  shareOrigin,
  lang,
  onRefreshData,
  onRefreshSessionPoints,
  onClose,
}: LiveQuizPresenterModalProps) {
  const assignedClasses = useMemo(
    () => classes.filter((c) => isLessonAssignedToClass(lesson, c.id)),
    [classes, lesson],
  );
  const selectableClasses = assignedClasses.length > 0 ? assignedClasses : classes;

  const initialRecovery = useMemo(() => {
    const saved = loadLivePresenterRecovery();
    if (!saved || saved.lessonId !== lesson.id) return null;
    if (
      initialClassId &&
      normalizeClassCode(saved.classId) !== normalizeClassCode(initialClassId)
    ) {
      return null;
    }
    return saved;
  }, [initialClassId, lesson.id]);

  const [selectedClassId, setSelectedClassId] = useState<string>(() => {
    if (
      initialRecovery?.classId &&
      selectableClasses.some(
        (c) => normalizeClassCode(c.id) === normalizeClassCode(initialRecovery.classId),
      )
    ) {
      return (
        selectableClasses.find(
          (c) => normalizeClassCode(c.id) === normalizeClassCode(initialRecovery.classId),
        )?.id || initialRecovery.classId
      );
    }
    if (initialClassId && selectableClasses.some((c) => c.id === initialClassId)) {
      return initialClassId;
    }
    return selectableClasses[0]?.id || classes[0]?.id || '';
  });

  const [durationSec, setDurationSec] = useState<number>(
    () => initialRecovery?.durationSec ?? 30,
  );
  // Per-question time adjustment (+10s / -10s) strictly applies to the CURRENT question only and resets to 0 on the next question!
  const [extraTimeSec, setExtraTimeSec] = useState<number>(0);
  const effectiveDurationSec = Math.max(1, durationSec + extraTimeSec);
  const [phase, setPhase] = useState<LiveQuizPhase>(
    () => initialRecovery?.phase ?? 'lobby',
  );
  const [questionIndex, setQuestionIndex] = useState<number>(() =>
    Math.min(
      Math.max(0, initialRecovery?.questionIndex ?? 0),
      Math.max(0, lesson.questions.length - 1),
    ),
  );
  const [questionStartedAt, setQuestionStartedAt] = useState<string>(
    () => initialRecovery?.questionStartedAt || new Date().toISOString(),
  );
  const [remainingSec, setRemainingSec] = useState<number>(
    () => initialRecovery?.durationSec ?? 30,
  );
  const [sessionId, setSessionId] = useState<string>(
    () => initialRecovery?.sessionId || createReverseOrderedLiveSessionId(),
  );
  const [recoveredBanner, setRecoveredBanner] = useState<boolean>(() =>
    Boolean(initialRecovery && (initialRecovery.phase !== 'lobby' || initialRecovery.submissions.length > 0)),
  );
  const [cloudRecoveryCheckedClass, setCloudRecoveryCheckedClass] = useState<string | null>(() =>
    initialRecovery ? normalizeClassCode(initialRecovery.classId) : null,
  );
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [reconnecting, setReconnecting] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [cloudSynced, setCloudSynced] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [musicTheme, setMusicTheme] = useState<ClassroomMusicTheme>('focus_pulse');
  const [musicVolume, setMusicVolume] = useState<number>(() =>
    Math.round(classroomMusic.getVolume() * 100),
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [resettingOld, setResettingOld] = useState<boolean>(false);
  const [liveCloudSubs, setLiveCloudSubs] = useState<AnswerSubmission[]>(() =>
    initialRecovery
      ? filterSubmissionsForLiveSession(initialRecovery.submissions, initialRecovery.sessionId)
      : [],
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastTickSecRef = useRef<number>(-1);
  const stateRef = useRef({
    selectedClassId,
    phase,
    questionIndex,
    durationSec,
    extraTimeSec,
    questionStartedAt,
    sessionId,
  });
  stateRef.current = {
    selectedClassId,
    phase,
    questionIndex,
    durationSec,
    extraTimeSec,
    questionStartedAt,
    sessionId,
  };

  const shareCode = cloudUid ? defaultShareCodeForUid(cloudUid) : null;
  const workspaceId = shareCode || DEFAULT_PUBLIC_WORKSPACE_ID;

  const currentQuestion = lesson.questions[questionIndex] ?? lesson.questions[0] ?? null;
  const currentComp = currentQuestion ? getCompetencyById(currentQuestion.competencyId) : null;

  // Strictly scope live projector stats & standings to THIS Live Presentation sessionId
  // so earlier Self-Paced scores NEVER leak into the live leaderboard or block students!
  const mergedSubmissions = useMemo(
    () => filterSubmissionsForLiveSession(liveCloudSubs, sessionId),
    [liveCloudSubs, sessionId],
  );

  const existingClassLessonSubs = useMemo(() => {
    const normCls = normalizeClassCode(selectedClassId);
    return submissions.filter(
      (s) => normalizeClassCode(s.classId) === normCls && s.lessonId === lesson.id,
    );
  }, [lesson.id, selectedClassId, submissions]);

  const questionStats = useMemo(
    () => buildLiveQuestionStats(currentQuestion, mergedSubmissions, selectedClassId, lesson.id),
    [currentQuestion, lesson.id, mergedSubmissions, selectedClassId],
  );

  const standings = useMemo(
    () => buildLiveCumulativeStandings(lesson, mergedSubmissions, selectedClassId, questionIndex),
    [lesson, mergedSubmissions, questionIndex, selectedClassId],
  );

  // Known group names per tablet slot (1..10) from live + historical class submissions so the 10-tablet monitor shows team names immediately
  const knownGroupNameByTablet = useMemo(() => {
    const map = new Map<number, string>();
    for (const sub of [...submissions, ...mergedSubmissions]) {
      if (!sub?.classId || normalizeClassCode(sub.classId) !== normalizeClassCode(selectedClassId)) {
        continue;
      }
      const tNum = extractTabletNumberFromGroupId(sub.groupId, sub.tabletNumber);
      if (tNum >= 1 && tNum <= 10 && sub.groupName?.trim()) {
        map.set(tNum, sub.groupName.trim());
      }
    }
    return map;
  }, [mergedSubmissions, selectedClassId, submissions]);

  const lessonEmbeddedKeyRef = useRef<string>('');

  const pushLiveState = useCallback(
    async (next: {
      classId: string;
      phase: LiveQuizPhase;
      currentQuestionIndex: number;
      questionDurationSec: number;
      questionStartedAt: string;
      active: boolean;
      overrideSessionId?: string;
      lightweightUpdate?: boolean;
    }) => {
      if (!next.classId) return;
      const effectiveSessionId = next.overrideSessionId || sessionId;
      // Embed compact Top-10 standings directly inside LIVE-{CLASS} so all 10 student tablets
      // display their live rank & score with ZERO extra Firestore submission reads!
      let standingsSummary: LiveQuizSession['standingsSummary'];
      if (next.phase !== 'lobby' && mergedSubmissionsRef.current.length > 0) {
        const upToIdx =
          next.phase === 'question'
            ? next.currentQuestionIndex - 1
            : next.phase === 'finished'
              ? Math.max(0, lesson.questions.length - 1)
              : next.currentQuestionIndex;
        if (upToIdx >= 0) {
          const rows = buildLiveCumulativeStandings(
            lesson,
            mergedSubmissionsRef.current,
            next.classId,
            upToIdx,
          );
          if (rows.length > 0) {
            standingsSummary = rows.slice(0, 10).map((r) => ({
              rank: r.rank,
              tabletNumber: r.tabletNumber,
              groupId: r.groupId,
              groupName: r.groupName,
              totalScore: r.totalScore,
              correctCount: r.correctCount,
              answeredCount: r.answeredCount,
              lastQuestionPoints: r.lastQuestionPoints,
              lastQuestionCorrect: r.lastQuestionCorrect,
              rankDelta: r.rankDelta,
            }));
          }
        }
      }

      const payload: LiveQuizSession = {
        sessionId: effectiveSessionId,
        classId: normalizeClassCode(next.classId),
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        hostName,
        workspaceId,
        phase: next.phase,
        currentQuestionIndex: next.currentQuestionIndex,
        totalQuestions: lesson.questions.length,
        questionDurationSec: next.questionDurationSec,
        questionStartedAt: next.questionStartedAt,
        active: next.active,
        updatedAt: new Date().toISOString(),
        ...(standingsSummary ? { standingsSummary } : {}),
      };

      // Embed the full 25-question lesson JSON ONCE per (classId, sessionId, lesson.id).
      // All subsequent question/reveal/leaderboard pushes update ONLY `classes: [encoded]` (~1 KB vs 40 KB)
      // — 35× lighter on school classroom Wi-Fi and skips an extra getDoc round-trip on every click!
      const embedKey = `${normalizeClassCode(next.classId)}::${effectiveSessionId}::${lesson.id}`;
      const canUseLightweight =
        Boolean(next.lightweightUpdate) ||
        (next.active && lessonEmbeddedKeyRef.current === embedKey);

      // Push to Local/Express API AND Cloud Firestore IN PARALLEL so student tablets get instant updates
      const localPush = apiRequestJson(
        '/api/live-session',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        lang,
      ).catch(() => null);

      const cloudPush = cloudUid
        ? publishLiveQuizSessionToCloud(payload, cloudUid, lesson, {
            lightweightUpdate: canUseLightweight,
          }).then((res) => {
            if (res.ok) {
              if (next.active && !canUseLightweight) {
                lessonEmbeddedKeyRef.current = embedKey;
              }
              setCloudSynced(true);
              setSyncError(null);
            } else {
              setCloudSynced(false);
              setSyncError(res.error || 'Chưa đồng bộ được phiên trình chiếu lên Firestore.');
            }
          })
        : Promise.resolve();

      await Promise.all([localPush, cloudPush]);
    },
    [cloudUid, hostName, lang, lesson, sessionId, workspaceId],
  );

  // Auto-checkpoint active Live Presentation & leaderboard to localStorage so Wi-Fi drops or reloads NEVER lose progress!
  useEffect(() => {
    if (!selectedClassId || !sessionId) return;
    saveLivePresenterRecovery({
      sessionId,
      classId: selectedClassId,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      phase,
      questionIndex,
      durationSec,
      questionStartedAt,
      submissions: mergedSubmissions,
      updatedAt: new Date().toISOString(),
    });
  }, [
    durationSec,
    lesson.id,
    lesson.title,
    mergedSubmissions,
    phase,
    questionIndex,
    questionStartedAt,
    selectedClassId,
    sessionId,
  ]);

  // Check Cloud LIVE-{CLASS} BEFORE publishing a new lobby so re-opening after Wi-Fi drop NEVER overwrites an active session or wipes its leaderboard!
  useEffect(() => {
    if (!selectedClassId) return;
    const normCls = normalizeClassCode(selectedClassId);
    if (cloudRecoveryCheckedClass === normCls) return;

    let cancelled = false;
    const inspectExistingSession = async () => {
      // First check local recovery for this class/lesson
      const localSaved = loadLivePresenterRecovery();
      if (matchesLivePresenterRecovery(localSaved, lesson.id, selectedClassId)) {
        if (cancelled) return;
        setSessionId(localSaved.sessionId);
        setPhase(localSaved.phase);
        setQuestionIndex(
          Math.min(localSaved.questionIndex, Math.max(0, lesson.questions.length - 1)),
        );
        setDurationSec(localSaved.durationSec);
        setQuestionStartedAt(localSaved.questionStartedAt);
        setLiveCloudSubs((prev) =>
          mergeLatestSubmissions(
            prev,
            filterSubmissionsForLiveSession(localSaved.submissions, localSaved.sessionId),
          ),
        );
        if (localSaved.phase !== 'lobby' || localSaved.submissions.length > 0) {
          setRecoveredBanner(true);
        }
        setCloudRecoveryCheckedClass(normCls);
        return;
      }

      // Otherwise check Cloud Firestore for an active session of THIS lesson
      const cloudExisting = await fetchActiveLiveQuizSessionFromCloud(selectedClassId).catch(
        () => null,
      );
      if (cancelled) return;
      if (cloudExisting && cloudExisting.lessonId === lesson.id && cloudExisting.active) {
        setSessionId(cloudExisting.sessionId);
        setPhase(cloudExisting.phase);
        setQuestionIndex(
          Math.min(cloudExisting.currentQuestionIndex, Math.max(0, lesson.questions.length - 1)),
        );
        setDurationSec(cloudExisting.questionDurationSec || 30);
        setQuestionStartedAt(cloudExisting.questionStartedAt || new Date().toISOString());
        if (cloudExisting.phase !== 'lobby') {
          setRecoveredBanner(true);
        }
        const liveDocId = getLiveSessionDocId(selectedClassId);
        const fetched = await fetchPublicSubmissionsViaSdk([liveDocId]).catch(() => ({
          ok: false,
          submissions: [] as AnswerSubmission[],
        }));
        if (!cancelled && fetched.submissions.length > 0) {
          const scoped = filterSubmissionsForLiveSession(
            fetched.submissions,
            cloudExisting.sessionId,
          );
          if (scoped.length > 0) {
            setLiveCloudSubs((prev) => mergeLatestSubmissions(prev, scoped));
          }
        }
      }
      setCloudRecoveryCheckedClass(normCls);
    };
    void inspectExistingSession();
    return () => {
      cancelled = true;
    };
  }, [cloudRecoveryCheckedClass, lesson.id, lesson.questions.length, selectedClassId]);

  // Publish lobby state ONLY after confirming there is no active Cloud session to resume
  useEffect(() => {
    if (!selectedClassId || phase !== 'lobby') return;
    if (cloudRecoveryCheckedClass !== normalizeClassCode(selectedClassId)) return;
    void pushLiveState({
      classId: selectedClassId,
      phase: 'lobby',
      currentQuestionIndex: 0,
      questionDurationSec: durationSec,
      questionStartedAt: new Date().toISOString(),
      active: true,
    });
  }, [cloudRecoveryCheckedClass, durationSec, phase, pushLiveState, selectedClassId]);

  // Close any stale 10-Group Arena session for this class when opening Live Presentation so modes never conflict
  useEffect(() => {
    if (!selectedClassId || !cloudUid || !isOnline) return;
    void closeTenGroupArenaOnCloud(selectedClassId, cloudUid);
  }, [cloudUid, isOnline, selectedClassId]);

  const handleReconnectSync = useCallback(async () => {
    const cur = stateRef.current;
    if (!cur.selectedClassId) return;
    setReconnecting(true);
    try {
      await pushLiveState({
        classId: cur.selectedClassId,
        phase: cur.phase,
        currentQuestionIndex: cur.questionIndex,
        questionDurationSec: Math.max(1, cur.durationSec + cur.extraTimeSec),
        questionStartedAt: cur.questionStartedAt,
        active: true,
        overrideSessionId: cur.sessionId,
      });
      const liveDocId = getLiveSessionDocId(cur.selectedClassId);
      const fetched = await fetchPublicSubmissionsViaSdk([liveDocId]).catch(() => ({
        ok: false,
        submissions: [] as AnswerSubmission[],
      }));
      if (fetched.submissions.length > 0) {
        const scoped = filterSubmissionsForLiveSession(fetched.submissions, cur.sessionId);
        if (scoped.length > 0) {
          setLiveCloudSubs((prev) => mergeLatestSubmissions(prev, scoped));
        }
      }
      void onRefreshData();
    } finally {
      setReconnecting(false);
    }
  }, [onRefreshData, pushLiveState]);

  // Automatic Wi-Fi drop protection & instant reconnect sync when connectivity returns
  useEffect(() => {
    const onOffline = () => {
      setIsOnline(false);
      setCloudSynced(false);
    };
    const onOnline = () => {
      setIsOnline(true);
      void handleReconnectSync();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [handleReconnectSync]);

  const totalAnsweredRef = useRef(0);
  totalAnsweredRef.current = questionStats.totalAnswered;
  const hasStartedPlay = phase !== 'lobby';

  const pollLiveSubsOnce = useCallback(async () => {
    if (!selectedClassId || !isOnline) return;
    try {
      const res = await apiRequestJson<{ submissions?: AnswerSubmission[] }>(
        `/api/live-session?classId=${encodeURIComponent(selectedClassId)}`,
        {},
        lang,
      );
      const scoped = filterSubmissionsForLiveSession(res.data?.submissions ?? [], sessionId);
      if (res.ok && scoped.length > 0) {
        setLiveCloudSubs((prev) => mergeLatestSubmissions(prev, scoped));
      }
    } catch {
      // Non-fatal
    }
  }, [isOnline, lang, selectedClassId, sessionId]);

  const pollMissingTabletsForCurrentQuestion = useCallback(
    async (explicitQuestionId?: string): Promise<AnswerSubmission[]> => {
      const qId = explicitQuestionId || currentQuestion?.id;
      if (!selectedClassId || !isOnline || !qId || !sessionId) return [];
      const existing = mergedSubmissionsRef.current;
      const answeredTablets = new Set<number>();
      for (const s of existing) {
        if (s.questionId === qId && normalizeClassCode(s.classId) === normalizeClassCode(selectedClassId)) {
          answeredTablets.add(extractTabletNumberFromGroupId(s.groupId, s.tabletNumber));
        }
      }
      const missingTablets: number[] = [];
      for (let t = 1; t <= 10; t += 1) {
        if (!answeredTablets.has(t)) missingTablets.push(t);
      }
      if (missingTablets.length === 0) return [];
      const liveDocId = getLiveSessionDocId(selectedClassId);
      const missingIds = missingTablets.map((t) =>
        buildLiveSessionSubmissionId(sessionId, t, qId),
      );
      try {
        const fetched = await fetchPublicSubmissionsByIdsViaRest(
          firebaseConfig,
          liveDocId,
          missingIds,
        );
        const scoped = filterSubmissionsForLiveSession(fetched, sessionId);
        if (scoped.length > 0) {
          const nextMerged = mergeLatestSubmissions(mergedSubmissionsRef.current, scoped);
          mergedSubmissionsRef.current = nextMerged;
          setLiveCloudSubs((prev) => mergeLatestSubmissions(prev, scoped));
        }
        return scoped;
      } catch {
        return [];
      }
    },
    [currentQuestion?.id, isOnline, selectedClassId, sessionId],
  );

  // Play-activated real-time Firestore listener: stays IDLE (0 reads) on lobby screen until Teacher presses Play!
  // Once Play starts, stays permanently connected across question -> reveal -> leaderboard -> final.
  useEffect(() => {
    if (!selectedClassId || !isOnline || !hasStartedPlay) return;
    const liveDocId = getLiveSessionDocId(selectedClassId);
    const unsub = subscribeLivePublicSubmissions([liveDocId], (rows) => {
      const scoped = filterSubmissionsForLiveSession(rows, sessionId);
      if (scoped.length > 0) {
        setLiveCloudSubs((prev) => mergeLatestSubmissions(prev, scoped));
      }
    });
    return () => {
      unsub();
    };
  }, [hasStartedPlay, isOnline, selectedClassId, sessionId]);

  // Smart direct-GET safety-net during active question (works on BOTH GitHub Pages and LAN!):
  // Checks ONLY missing tablets (1 read/missing tablet instead of 300-doc scan; 0 reads once 10/10 answered!).
  useEffect(() => {
    if (!selectedClassId || !isOnline || phase !== 'question') return;
    let cancelled = false;
    let timerId: number | null = null;
    const staticHost = isStaticHostingEnvironment();
    const scheduleNext = () => {
      if (cancelled) return;
      const delayMs = staticHost
        ? 7_000
        : getClassroomRestPollIntervalMs('live_teacher_subs') ?? 10_000;
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        if (
          (typeof document === 'undefined' || !document.hidden) &&
          totalAnsweredRef.current < 10
        ) {
          if (staticHost) {
            void pollMissingTabletsForCurrentQuestion();
          } else {
            void pollLiveSubsOnce();
          }
        }
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [
    isOnline,
    phase,
    pollLiveSubsOnce,
    pollMissingTabletsForCurrentQuestion,
    selectedClassId,
  ]);

  // Late-arrival safety-net on Reveal: 1.2s after revealing, verify any missing tablets (<=10 reads)
  // so students who clicked Submit right at the buzzer still get their results & updated standingsSummary!
  useEffect(() => {
    if (!selectedClassId || !isOnline || phase !== 'reveal') return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled || totalAnsweredRef.current >= 10) return;
      const lateArrivals = await pollMissingTabletsForCurrentQuestion();
      if (cancelled) return;
      if (lateArrivals.length > 0) {
        void pushLiveState({
          classId: selectedClassId,
          phase: 'reveal',
          currentQuestionIndex: stateRef.current.questionIndex,
          questionDurationSec: Math.max(1, stateRef.current.durationSec + stateRef.current.extraTimeSec),
          questionStartedAt: stateRef.current.questionStartedAt,
          active: true,
          lightweightUpdate: true,
        });
      } else if (totalAnsweredRef.current === 0) {
        void pollLiveSubsOnce();
      }
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    isOnline,
    phase,
    pollLiveSubsOnce,
    pollMissingTabletsForCurrentQuestion,
    pushLiveState,
    questionIndex,
    selectedClassId,
  ]);

  // Royalty-free focus background music during active question countdown
  useEffect(() => {
    classroomMusic.setTheme(musicTheme);
  }, [musicTheme]);

  useEffect(() => {
    if (muted || phase !== 'question') {
      classroomMusic.stop();
      return;
    }
    classroomMusic.start(musicTheme, false);
    return () => {
      classroomMusic.stop();
    };
  }, [musicTheme, muted, phase, questionIndex, questionStartedAt]);

  useEffect(() => {
    return () => {
      classroomMusic.stop();
    };
  }, []);

  // Synchronized countdown timer during `question` phase
  useEffect(() => {
    if (phase !== 'question') {
      classroomMusic.setUrgent(false);
      return;
    }
    lastTickSecRef.current = -1;
    const updateClock = () => {
      const startedMs = Date.parse(questionStartedAt) || Date.now();
      const elapsedSec = (Date.now() - startedMs) / 1000;
      const left = Math.max(0, Math.ceil(effectiveDurationSec - elapsedSec));
      setRemainingSec(left);
      classroomMusic.setUrgent(left <= 5 && left > 0);
      if (left <= 5 && left > 0 && left !== lastTickSecRef.current) {
        lastTickSecRef.current = left;
        classroomMusic.playCountdownTick(!muted, left <= 3);
      } else if (left === 0 && lastTickSecRef.current !== 0) {
        lastTickSecRef.current = 0;
        classroomMusic.stop();
        classroomMusic.playRevealChime(!muted);
      }
    };
    updateClock();
    const timer = window.setInterval(updateClock, 250);
    return () => window.clearInterval(timer);
  }, [effectiveDurationSec, muted, phase, questionStartedAt]);

  const handleStartQuestion = useCallback(
    async (idx: number, customDuration = durationSec) => {
      const clamped = Math.max(0, Math.min(lesson.questions.length - 1, idx));
      const nowIso = new Date().toISOString();
      // ALWAYS reset per-question +10s/-10s delta so adjustments from a previous question NEVER leak into later questions!
      stateRef.current.extraTimeSec = 0;
      setExtraTimeSec(0);
      setQuestionIndex(clamped);
      setQuestionStartedAt(nowIso);
      setRemainingSec(customDuration);
      setPhase('question');
      classroomMusic.playQuestionAppearCue(!muted);
      await pushLiveState({
        classId: selectedClassId,
        phase: 'question',
        currentQuestionIndex: clamped,
        questionDurationSec: customDuration,
        questionStartedAt: nowIso,
        active: true,
      });
    },
    [durationSec, lesson.questions.length, muted, pushLiveState, selectedClassId],
  );

  const handleRevealAnswer = useCallback(async () => {
    setPhase('reveal');
    classroomMusic.stop();
    classroomMusic.playRevealChime(!muted);
    // Catch any missing tablets via direct getDoc (<=10 reads) BEFORE publishing reveal standingsSummary!
    await pollMissingTabletsForCurrentQuestion();
    await pushLiveState({
      classId: selectedClassId,
      phase: 'reveal',
      currentQuestionIndex: questionIndex,
      questionDurationSec: effectiveDurationSec,
      questionStartedAt,
      active: true,
    });
  }, [
    effectiveDurationSec,
    muted,
    pollMissingTabletsForCurrentQuestion,
    pushLiveState,
    questionIndex,
    questionStartedAt,
    selectedClassId,
  ]);

  const handleShowLeaderboard = useCallback(async () => {
    setPhase('leaderboard');
    classroomMusic.stop();
    classroomMusic.playLeaderboardFanfare(!muted);
    await pollMissingTabletsForCurrentQuestion();
    await pushLiveState({
      classId: selectedClassId,
      phase: 'leaderboard',
      currentQuestionIndex: questionIndex,
      questionDurationSec: effectiveDurationSec,
      questionStartedAt,
      active: true,
    });
  }, [
    effectiveDurationSec,
    muted,
    pollMissingTabletsForCurrentQuestion,
    pushLiveState,
    questionIndex,
    questionStartedAt,
    selectedClassId,
  ]);

  const [committedGiftNote, setCommittedGiftNote] = useState<string | null>(null);
  const mergedSubmissionsRef = useRef<AnswerSubmission[]>([]);
  mergedSubmissionsRef.current = mergedSubmissions;
  const existingSubmissionsRef = useRef<AnswerSubmission[]>(submissions);
  existingSubmissionsRef.current = submissions;

  /**
   * Permanently commits every Live Presentation question score that a tablet has NEVER
   * officially answered before into:
   *  1) Local store (`store.submissions`) + Classroom Avatar 3D Gift Wallet (`classroomAvatar`)
   *  2) Cloud `publicWorkspaces/default/submissions` + Teacher `WS-{uid}` + Teacher private `submissions`
   *
   * Idempotent by deterministic ID — re-presenting (`Phiên mới`) starts fresh from 0 on the
   * presenter board while crediting ONLY questions never previously completed by each tablet!
   */
  const commitLivePointsToOfficialAndWallets = useCallback(async () => {
    if (!selectedClassId) return;
    const missingOfficial = selectMissingOfficialSubmissionsFromLive(
      mergedSubmissionsRef.current,
      existingSubmissionsRef.current,
      selectedClassId,
      lesson.id,
    );
    if (missingOfficial.length === 0) {
      // Still sync wallets from existing official submissions so wallet high-water marks stay up to date
      syncClassroomGroupWalletsFromSubmissions(existingSubmissionsRef.current);
      return;
    }

    // 1) Immediately persist locally + update Classroom Avatar 3D Reward Wallets
    const mergedLocal = applyPublicSubmissionsToLocalStore(missingOfficial);
    syncClassroomGroupWalletsFromSubmissions(mergedLocal);

    // 2) Push to Cloud (`default` + `WS-{uid}` + teacher private `submissions`) so all tablets & teacher keep scores forever
    const teacherWs = cloudUid ? defaultShareCodeForUid(cloudUid) : null;
    const targetWorkspaces = Array.from(
      new Set([DEFAULT_PUBLIC_WORKSPACE_ID, teacherWs].filter((w): w is string => Boolean(w))),
    );
    try {
      await Promise.all(
        missingOfficial.map(async (sub) => {
          const restOk = await Promise.all(
            targetWorkspaces.map((ws) =>
              writePublicSubmissionViaRest(firebaseConfig, ws, sub).catch(() => false),
            ),
          );
          if (!restOk.some(Boolean)) {
            await Promise.all(
              targetWorkspaces.map((ws) =>
                writePublicSubmissionViaSdk(ws, sub).catch(() => false),
              ),
            );
          }
          if (cloudUid) {
            await saveSubmissionToFirestore(sub, cloudUid).catch(() => undefined);
          }
        }),
      );
    } catch {
      // Non-fatal: local store & wallets already persisted
    }

    const totalNewPoints = missingOfficial.reduce(
      (sum, s) => sum + Math.max(0, Math.round(Number(s.totalPoints) || 0)),
      0,
    );
    const affectedGroups = new Set(
      missingOfficial.map((s) => `${normalizeClassCode(s.classId)}::T${s.tabletNumber}`),
    ).size;
    setCommittedGiftNote(
      lang === 'vi'
        ? `Đã lưu vĩnh viễn +${totalNewPoints.toLocaleString('vi-VN')}đ (${missingOfficial.length} câu mới của ${affectedGroups} nhóm) vào Bảng Vinh Danh & Ví đổi quà Avatar 3D!`
        : `Permanently saved +${totalNewPoints.toLocaleString()} pts (${missingOfficial.length} new answers across ${affectedGroups} teams) to Honor Board & Avatar 3D Gift Wallet!`,
    );
  }, [cloudUid, lang, lesson.id, selectedClassId]);

  const handleFinishSession = useCallback(async () => {
    setPhase('finished');
    classroomMusic.stop();
    classroomMusic.playLeaderboardFanfare(!muted);
    await pollMissingTabletsForCurrentQuestion();
    await pushLiveState({
      classId: selectedClassId,
      phase: 'finished',
      currentQuestionIndex: lesson.questions.length - 1,
      questionDurationSec: effectiveDurationSec,
      questionStartedAt,
      active: true,
    });
    await commitLivePointsToOfficialAndWallets();
    void onRefreshData();
  }, [
    commitLivePointsToOfficialAndWallets,
    effectiveDurationSec,
    lesson.questions.length,
    muted,
    onRefreshData,
    pollMissingTabletsForCurrentQuestion,
    pushLiveState,
    questionStartedAt,
    selectedClassId,
  ]);

  const handleAddExtraTime = useCallback(async () => {
    const startedMs = Date.parse(questionStartedAt) || Date.now();
    const elapsedSec = Math.max(0, (Date.now() - startedMs) / 1000);
    // Add +10s ONLY to extraTimeSec for THIS question (base durationSec stays completely untouched!)
    const curExtra = stateRef.current.extraTimeSec;
    const maxExtra = Math.max(0, 180 - durationSec);
    const nextExtra = Math.min(
      maxExtra,
      Math.max(curExtra + 10, Math.ceil(elapsedSec) + 10 - durationSec),
    );
    const nextEffective = Math.max(1, Math.min(180, durationSec + nextExtra));
    stateRef.current.extraTimeSec = nextExtra;
    setExtraTimeSec(nextExtra);
    setRemainingSec(Math.max(0, Math.ceil(nextEffective - elapsedSec)));
    if (!muted && lastTickSecRef.current === 0) {
      lastTickSecRef.current = -1;
      classroomMusic.start(musicTheme, false);
    }
    await pushLiveState({
      classId: selectedClassId,
      phase: 'question',
      currentQuestionIndex: questionIndex,
      questionDurationSec: nextEffective,
      questionStartedAt,
      active: true,
      lightweightUpdate: true,
    });
  }, [durationSec, musicTheme, muted, pushLiveState, questionIndex, questionStartedAt, selectedClassId]);

  const handleReduceTime = useCallback(async () => {
    const startedMs = Date.parse(questionStartedAt) || Date.now();
    const elapsedSec = Math.max(0, (Date.now() - startedMs) / 1000);
    // Reduce 10s ONLY on THIS question (base durationSec stays completely untouched for next questions!)
    const curEffective = Math.max(1, durationSec + stateRef.current.extraTimeSec);
    const nextEffective = Math.max(1, curEffective - 10);
    const nextExtra = nextEffective - durationSec;
    stateRef.current.extraTimeSec = nextExtra;
    setExtraTimeSec(nextExtra);
    const nextRemaining = Math.max(0, Math.ceil(nextEffective - elapsedSec));
    setRemainingSec(nextRemaining);
    await pushLiveState({
      classId: selectedClassId,
      phase: 'question',
      currentQuestionIndex: questionIndex,
      questionDurationSec: nextEffective,
      questionStartedAt,
      active: true,
      lightweightUpdate: true,
    });
  }, [durationSec, pushLiveState, questionIndex, questionStartedAt, selectedClassId]);

  // Prune stale docs from PREVIOUS live sessions inside LIVE-{CLASS}/submissions immediately on Lobby/Play
  // so LIVE-{CLASS}/submissions starts 100% clean (0 old docs) and NEVER hits Firestore's 300-doc limit!
  const cleanedStaleSessionKeyRef = useRef<string>('');
  useEffect(() => {
    if (!cloudUid || !selectedClassId || !isOnline || !sessionId) return;
    const normCls = normalizeClassCode(selectedClassId);
    if (cloudRecoveryCheckedClass !== normCls) return;
    const key = `${normCls}::${sessionId}`;
    if (cleanedStaleSessionKeyRef.current === key) return;
    cleanedStaleSessionKeyRef.current = key;
    void cleanupStaleLiveSessionSubmissions(selectedClassId, sessionId).catch(() => 0);
  }, [cloudRecoveryCheckedClass, cloudUid, isOnline, selectedClassId, sessionId]);

  const handleStartFreshSession = useCallback(async () => {
    const freshId = createReverseOrderedLiveSessionId();
    const nowIso = new Date().toISOString();
    clearLivePresenterRecovery();
    mergedSubmissionsRef.current = [];
    stateRef.current.sessionId = freshId;
    stateRef.current.extraTimeSec = 0;
    setCommittedGiftNote(null);
    setSessionId(freshId);
    setLiveCloudSubs([]);
    setExtraTimeSec(0);
    setPhase('lobby');
    setQuestionIndex(0);
    setQuestionStartedAt(nowIso);
    setRemainingSec(durationSec);
    setRecoveredBanner(false);
    if (selectedClassId) {
      setCloudRecoveryCheckedClass(normalizeClassCode(selectedClassId));
      if (cloudUid) {
        cleanedStaleSessionKeyRef.current = `${normalizeClassCode(selectedClassId)}::${freshId}`;
        void cleanupStaleLiveSessionSubmissions(selectedClassId, freshId).catch(() => 0);
      }
      await pushLiveState({
        classId: selectedClassId,
        phase: 'lobby',
        currentQuestionIndex: 0,
        questionDurationSec: durationSec,
        questionStartedAt: nowIso,
        active: true,
        overrideSessionId: freshId,
      });
    }
    void onRefreshSessionPoints?.();
    void onRefreshData();
  }, [cloudUid, durationSec, onRefreshData, onRefreshSessionPoints, pushLiveState, selectedClassId]);

  const handleClosePresenter = useCallback(async () => {
    clearLivePresenterRecovery();
    await commitLivePointsToOfficialAndWallets();
    if (selectedClassId) {
      await pushLiveState({
        classId: selectedClassId,
        phase: 'finished',
        currentQuestionIndex: questionIndex,
        questionDurationSec: durationSec,
        questionStartedAt,
        active: false,
      });
    }
    void onRefreshData();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    }
    onClose();
  }, [
    commitLivePointsToOfficialAndWallets,
    durationSec,
    onClose,
    onRefreshData,
    pushLiveState,
    questionIndex,
    questionStartedAt,
    selectedClassId,
  ]);

  const handleResetOldSubmissions = async () => {
    if (!selectedClassId || existingClassLessonSubs.length === 0 || resettingOld) return;
    setResettingOld(true);
    try {
      const ids = existingClassLessonSubs.map((s) => s.id);
      await apiRequestJson(
        '/api/submissions/delete-bulk',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ classId: selectedClassId, lessonId: lesson.id }),
        },
        lang,
      );
      if (cloudUid && ids.length > 0) {
        await deleteSubmissionsFromCloud(ids, cloudUid).catch(() => undefined);
      }
      setLiveCloudSubs((prev) => prev.filter((s) => !ids.includes(s.id)));
      await onRefreshData();
    } finally {
      setResettingOld(false);
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen restriction
    }
  };

  // Keyboard shortcuts for effortless teacher board control (ArrowRight / Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        if (phase === 'lobby' && selectedClassId) {
          void handleStartQuestion(0);
        } else if (phase === 'question') {
          void handleRevealAnswer();
        } else if (phase === 'reveal') {
          void handleShowLeaderboard();
        } else if (phase === 'leaderboard') {
          if (questionIndex + 1 < lesson.questions.length) {
            void handleStartQuestion(questionIndex + 1);
          } else {
            void handleFinishSession();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleFinishSession,
    handleRevealAnswer,
    handleShowLeaderboard,
    handleStartQuestion,
    lesson.questions.length,
    phase,
    questionIndex,
    selectedClassId,
  ]);

  const joinUrl = selectedClassId
    ? buildStudentJoinUrl(shareOrigin, selectedClassId, undefined, shareCode)
    : shareOrigin;

  const isLastQuestion = questionIndex + 1 >= lesson.questions.length;
  const timerPercent =
    effectiveDurationSec > 0
      ? Math.max(0, Math.min(100, (remainingSec / effectiveDurationSec) * 100))
      : 0;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col overflow-hidden"
    >
      {/* Top Projector Control Bar */}
      <header className="px-4 sm:px-6 py-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600 text-white text-xs font-bold tracking-wide shrink-0">
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            <span>{lang === 'vi' ? 'TRÌNH CHIẾU 10 NHÓM' : 'LIVE 10-GROUP QUIZ'}</span>
          </span>
          {selectedClassId && (
            <span className="px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-400/30 text-sky-200 text-xs font-bold font-mono shrink-0">
              {selectedClassId}
            </span>
          )}
          <h2 className="text-sm sm:text-base font-bold text-slate-100 truncate">
            {lesson.title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {phase !== 'lobby' && (
            <span className="px-3 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 tabular-nums">
              {lang === 'vi'
                ? `Câu ${questionIndex + 1} / ${lesson.questions.length}`
                : `Q ${questionIndex + 1} / ${lesson.questions.length}`}
            </span>
          )}
          {!isOnline ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-400/50 text-[11px] font-bold">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Mất Wi-Fi · Đang giữ phiên' : 'Offline · Session Held'}</span>
            </span>
          ) : cloudUid ? (
            <button
              type="button"
              onClick={() => void handleReconnectSync()}
              disabled={reconnecting}
              title={lang === 'vi' ? 'Đồng bộ lại phiên & Bảng xếp hạng ngay' : 'Re-sync session & leaderboard now'}
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                cloudSynced
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
              }`}
            >
              <RefreshCw className={`w-3 h-3 ${reconnecting ? 'animate-spin' : ''}`} />
              <span>
                {reconnecting
                  ? lang === 'vi'
                    ? 'Đang đồng bộ...'
                    : 'Syncing...'
                  : cloudSynced
                    ? lang === 'vi'
                      ? 'Đồng bộ Cloud trực tiếp'
                      : 'Live Cloud Sync'
                    : lang === 'vi'
                      ? 'Đồng bộ lại Cloud'
                      : 'Re-sync Cloud'}
              </span>
            </button>
          ) : (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-200 border border-amber-500/30 text-[11px] font-semibold">
              {lang === 'vi' ? 'Chế độ cục bộ (bật Firestore để đồng bộ nhiều máy)' : 'Local mode'}
            </span>
          )}
          {(phase !== 'lobby' || mergedSubmissions.length > 0) && (
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    lang === 'vi'
                      ? 'Bắt đầu phiên trình chiếu mới từ Câu 1? Tất cả 10 nhóm sẽ được làm mới điểm hoàn toàn (không bị khóa bởi phần Tự chủ học tập hay phiên cũ), và phần Tự chủ sẽ tự động lấy điểm mới từ phiên trình chiếu này!'
                      : 'Start a brand-new live session from Q1? All 10 teams get fresh scores (never locked by Self-Paced), and Self-Paced will inherit these new live scores!',
                  )
                ) {
                  void handleStartFreshSession();
                }
              }}
              title={lang === 'vi' ? 'Bắt đầu phiên mới từ Câu 1' : 'Start fresh session from Q1'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{lang === 'vi' ? 'Phiên mới' : 'New Session'}</span>
            </button>
          )}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200">
            <Music className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <select
              value={musicTheme}
              onChange={(e) => setMusicTheme(e.target.value as ClassroomMusicTheme)}
              aria-label={lang === 'vi' ? 'Chọn nhạc nền không bản quyền' : 'Select royalty-free focus music'}
              className="bg-slate-800 text-xs font-bold text-slate-100 focus:outline-none cursor-pointer"
            >
              {CLASSROOM_MUSIC_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {lang === 'vi' ? t.labelVi : t.labelEn}
                </option>
              ))}
            </select>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={musicVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setMusicVolume(v);
                classroomMusic.setVolume(v / 100);
                if (muted && v > 0) setMuted(false);
              }}
              aria-label={lang === 'vi' ? 'Âm lượng nhạc nền' : 'Music volume'}
              title={`${lang === 'vi' ? 'Âm lượng' : 'Volume'}: ${musicVolume}%`}
              className="w-14 sm:w-16 accent-sky-400 cursor-pointer"
            />
          </div>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? 'Bật nhạc nền & âm thanh' : 'Tắt nhạc nền & âm thanh'}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-400" />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình (Chiếu bảng)'}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleClosePresenter}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
            <span>{lang === 'vi' ? 'Kết thúc' : 'End'}</span>
          </button>
        </div>
      </header>

      {!isOnline && (
        <div className="px-6 py-2.5 bg-amber-500/20 border-b border-amber-400/40 text-amber-100 text-xs font-bold flex flex-wrap items-center justify-center gap-3">
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
          <span>
            {lang === 'vi'
              ? 'Đang mất kết nối Wi-Fi — Hệ thống đang GIỮ NGUYÊN màn hình trình chiếu và toàn bộ Bảng xếp hạng. Khi có mạng trở lại sẽ tự động đồng bộ tiếp!'
              : 'Wi-Fi disconnected — Keeping your live session and full leaderboard safe. Will auto-sync as soon as network returns!'}
          </span>
        </div>
      )}

      {recoveredBanner && (
        <div className="px-6 py-2 bg-emerald-500/20 border-b border-emerald-400/40 text-emerald-100 text-xs font-bold flex flex-wrap items-center justify-center gap-3">
          <span>
            {lang === 'vi'
              ? `✓ Đã tự động khôi phục phiên trình chiếu đang chạy (Câu ${questionIndex + 1}/${lesson.questions.length} · ${standings.length} nhóm trên Bảng xếp hạng)!`
              : `✓ Resumed active live session (Q${questionIndex + 1}/${lesson.questions.length} · ${standings.length} teams on leaderboard)!`}
          </span>
          <button
            type="button"
            onClick={() => setRecoveredBanner(false)}
            className="px-2 py-0.5 rounded bg-emerald-400/20 hover:bg-emerald-400/30 text-emerald-100 cursor-pointer"
          >
            {lang === 'vi' ? 'Đã hiểu' : 'Dismiss'}
          </button>
        </div>
      )}

      {syncError && isOnline && (
        <div className="px-6 py-2 bg-amber-500/20 border-b border-amber-500/30 text-amber-200 text-xs font-medium flex flex-wrap items-center justify-center gap-3">
          <span>⚠️ {syncError}</span>
          {selectedClassId && (
            <button
              type="button"
              onClick={() => void handleReconnectSync()}
              disabled={reconnecting}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer disabled:opacity-50"
            >
              {lang === 'vi' ? 'Đồng bộ lại Cloud ngay' : 'Retry Cloud Sync'}
            </button>
          )}
        </div>
      )}

      {/* Main Stage */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-5 flex flex-col">
        {/* PHASE 1: LOBBY */}
        {phase === 'lobby' && (
          <div className="max-w-5xl w-full mx-auto my-auto space-y-6">
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-sky-400">
                    {lang === 'vi'
                      ? 'Trình chiếu theo tốc độ giáo viên · Cả lớp thi cùng lúc'
                      : 'Teacher-Paced Live Session · Whole Class Together'}
                  </p>
                  <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                    {lesson.title}
                  </h1>
                  <p className="text-sm sm:text-base text-slate-300">
                    {lang === 'vi'
                      ? `${lesson.questions.length} câu hỏi · Xếp hạng ngay sau từng câu & Vinh danh chung cuộc khi hết bài.`
                      : `${lesson.questions.length} questions · Live rankings after every question & final podium.`}
                  </p>
                </div>
                <div className="px-4 py-3 rounded-2xl bg-sky-500/15 border border-sky-400/30 text-center shrink-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    {lang === 'vi' ? 'Mã lớp chiếu' : 'Class Code'}
                  </p>
                  <p className="text-2xl sm:text-3xl font-black font-mono text-white mt-0.5">
                    {selectedClassId || '—'}
                  </p>
                </div>
              </div>

              {/* Controls: Class picker & Time per question */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <p className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-sky-400" />
                    <span>{lang === 'vi' ? 'Chọn lớp đang học trên bảng' : 'Select Active Class'}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectableClasses.map((cls) => (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() => setSelectedClassId(cls.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                          selectedClassId === cls.id
                            ? 'bg-sky-500 border-sky-400 text-white shadow-sm'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {cls.id}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <p className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-400" />
                    <span>{lang === 'vi' ? 'Thời gian trả lời mỗi câu' : 'Timer per Question'}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {DURATION_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDurationSec(sec)}
                        className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border tabular-nums transition-all cursor-pointer ${
                          durationSec === sec
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Instructions for 10 classroom tablets */}
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-emerald-300">
                    {lang === 'vi'
                      ? `Hướng dẫn các nhóm học sinh vào lớp ${selectedClassId}`
                      : `How students join ${selectedClassId}`}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-300">
                    {lang === 'vi'
                      ? 'Các em chỉ cần mở web → chọn đúng Mã lớp & Số máy (01–10) → màn hình máy tính bảng sẽ TỰ ĐỘNG chuyển sang chế độ Trực tiếp đồng bộ theo từng câu của thầy/cô!'
                      : 'Students simply check into their Class & Tablet (01–10) — tablets automatically sync to every question you present!'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(joinUrl);
                      setCopiedLink(true);
                      window.setTimeout(() => setCopiedLink(false), 2000);
                    } catch {
                      // ignore clipboard restriction
                    }
                    void onRefreshSessionPoints?.();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer shrink-0"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Đã sao chép link vào lớp' : 'Sao chép link lớp'}</span>
                </button>
              </div>

              {/* Independent Live Session & Smart Self-Paced Sync Banner */}
              <div className="bg-emerald-500/15 border border-emerald-400/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed">
                  {lang === 'vi'
                    ? `Làm mới điểm trên Trình chiếu · Tự chủ nối tiếp mượt mà: Khi Trình chiếu (hoặc bấm Phiên mới), tất cả 10 nhóm được làm mới điểm hoàn toàn — KHÔNG bị khóa bởi điểm Tự chủ học tập cũ. Sau khi kết thúc hoặc dừng Trình chiếu, phần Tự chủ học tập sẽ tự động lấy điểm các câu đã làm trên Trình chiếu (lưu vĩnh viễn vào Ví đổi quà Avatar 3D) để các em chỉ cần làm tiếp các câu còn lại!`
                    : `Fresh Live Scoring · Seamless Self-Paced Continuation: During Live Presentation (and New Session), all 10 teams get completely fresh scores never locked by Self-Paced. Afterwards, Self-Paced automatically inherits every question done in Live Presentation so students continue only the remaining questions!`}
                </p>
                {existingClassLessonSubs.length > 0 && (
                  <button
                    type="button"
                    disabled={resettingOld}
                    onClick={handleResetOldSubmissions}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
                    title={
                      lang === 'vi'
                        ? 'Chỉ bấm nếu Thầy/Cô muốn xóa cả điểm Tự chủ cũ trên Bảng Vinh danh lớp'
                        : 'Optional: also clear prior Self-Paced scores on the Class Honor Board'
                    }
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${resettingOld ? 'animate-spin' : ''}`} />
                    <span>
                      {resettingOld
                        ? 'Đang xóa...'
                        : `Xóa điểm Tự chủ cũ (${existingClassLessonSubs.length} lượt)`}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <p className="text-xs text-slate-400">
                  {lang === 'vi'
                    ? 'Mẹo chiếu bảng: Bấm phím Space hoặc Mũi tên phải (→) để chuyển nhanh giữa các bước.'
                    : 'Projector tip: Press Space or Right Arrow (→) to advance steps.'}
                </p>
                <button
                  type="button"
                  disabled={!selectedClassId || lesson.questions.length === 0}
                  onClick={() => handleStartQuestion(0)}
                  className="inline-flex items-center gap-2.5 px-7 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-base sm:text-lg font-extrabold shadow-lg disabled:opacity-50 cursor-pointer transition-transform active:scale-[0.98]"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>
                    {lang === 'vi'
                      ? `Bắt đầu Câu 1 / ${lesson.questions.length}`
                      : `Start Question 1 / ${lesson.questions.length}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PHASE 2 & 3: QUESTION + REVEAL (UNIFIED 10-GROUP WIDESCREEN PROJECTOR LAYOUT) */}
        {(phase === 'question' || phase === 'reveal') && currentQuestion && (
          <div className="max-w-[1440px] w-full mx-auto my-auto grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* LEFT 8 COLS: TIMER + HIGH-CONTRAST QUESTION CARD + CONTROLS */}
            <div className="xl:col-span-8 space-y-4 min-w-0">
              {/* Timer & Live Submission Counter Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-center">
                <div className="sm:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="text-sky-300 truncate">
                      {currentComp ? `NL ${currentComp.id} · ${currentComp.nameVi}` : `Câu ${questionIndex + 1}`}
                    </span>
                    <span
                      className={`tabular-nums text-lg font-black shrink-0 ${
                        phase === 'reveal'
                          ? 'text-emerald-400'
                          : remainingSec <= 5
                            ? 'text-rose-400 animate-pulse'
                            : remainingSec <= 10
                              ? 'text-amber-400'
                              : 'text-white'
                      }`}
                    >
                      {phase === 'reveal'
                        ? lang === 'vi'
                          ? 'ĐÃ CHỐT ĐÁP ÁN'
                          : 'ANSWER REVEALED'
                        : (
                          <>
                            {remainingSec}s
                            {extraTimeSec !== 0 && (
                              <span
                                className={`ml-1.5 text-xs font-bold ${
                                  extraTimeSec > 0 ? 'text-sky-300' : 'text-amber-300'
                                }`}
                              >
                                {lang === 'vi'
                                  ? `(${extraTimeSec > 0 ? '+' : ''}${extraTimeSec}s câu này)`
                                  : `(${extraTimeSec > 0 ? '+' : ''}${extraTimeSec}s this Q)`}
                              </span>
                            )}
                          </>
                        )}
                    </span>
                  </div>
                  <div className="h-3 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 rounded-full ${
                        phase === 'reveal'
                          ? 'bg-emerald-500'
                          : remainingSec <= 5
                            ? 'bg-rose-500'
                            : remainingSec <= 10
                              ? 'bg-amber-400'
                              : 'bg-sky-500'
                      }`}
                      style={{ width: phase === 'reveal' ? '100%' : `${timerPercent}%` }}
                    />
                  </div>
                </div>

                <div className="sm:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {lang === 'vi' ? 'Nhóm đã trả lời' : 'Teams Answered'}
                    </p>
                    <p className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                      {questionStats.totalAnswered}
                      <span className="text-sm font-semibold text-slate-400 ml-1">/ 10</span>
                    </p>
                  </div>
                  {phase === 'reveal' ? (
                    <div className="text-right">
                      <p className="text-[11px] font-semibold text-emerald-300">
                        {lang === 'vi' ? 'Trả lời đúng' : 'Correct'}
                      </p>
                      <p className="text-xl font-black text-emerald-400 tabular-nums">
                        {questionStats.correctCount}/{questionStats.totalAnswered} ({questionStats.accuracyPercent}%)
                      </p>
                    </div>
                  ) : (
                    <Users className="w-8 h-8 text-sky-400 shrink-0" />
                  )}
                </div>
              </div>

              {/* Question Card (High contrast white card for projector legibility) */}
              <div className="bg-white text-slate-900 rounded-3xl p-5 sm:p-7 shadow-xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-3 py-1 rounded-full bg-sky-100 text-sky-800 text-xs font-extrabold">
                    {lang === 'vi'
                      ? `CÂU ${questionIndex + 1} / ${lesson.questions.length}`
                      : `QUESTION ${questionIndex + 1} / ${lesson.questions.length}`}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {currentQuestion.type === 'multiple_choice'
                      ? 'Trắc nghiệm 1 đáp án'
                      : currentQuestion.type === 'true_false'
                        ? 'Đúng / Sai'
                        : currentQuestion.type === 'true_false_multi'
                          ? 'Nhiều mệnh đề Đúng / Sai'
                          : currentQuestion.type === 'fill_blank'
                            ? 'Điền từ khóa'
                            : 'Tình huống ngắn'}
                  </span>
                </div>

                <h3 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-slate-900 leading-snug">
                  {currentQuestion.questionText}
                </h3>

                {/* Answer Grid for multiple_choice & true_false */}
                {(currentQuestion.type === 'multiple_choice' ||
                  currentQuestion.type === 'true_false') && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {(currentQuestion.type === 'true_false'
                      ? currentQuestion.options && currentQuestion.options.length >= 2
                        ? currentQuestion.options
                        : ['Đúng', 'Sai']
                      : currentQuestion.options ?? []
                    ).map((opt, idx) => {
                      const style = OPTION_STYLES[idx % OPTION_STYLES.length];
                      const stat = questionStats.optionStats[idx];
                      const isCorrectOpt = Boolean(stat?.isCorrectOption);
                      const dimmed = phase === 'reveal' && !isCorrectOpt;

                      return (
                        <div
                          key={`${idx}-${opt}`}
                          className={`relative rounded-2xl p-4 sm:p-5 transition-all ${
                            phase === 'reveal' && isCorrectOpt
                              ? 'bg-emerald-600 text-white ring-4 ring-emerald-300 shadow-lg scale-[1.01]'
                              : dimmed
                                ? 'bg-slate-100 text-slate-400 border border-slate-200 opacity-70'
                                : `${style.bg} text-white shadow-md`
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <span
                                className={`w-9 h-9 rounded-xl flex items-center justify-center text-base font-black shrink-0 ${
                                  dimmed ? 'bg-slate-200 text-slate-500' : 'bg-black/20 text-white'
                                }`}
                              >
                                {style.shape}
                              </span>
                              <div className="space-y-0.5">
                                <span className="text-[11px] font-bold uppercase opacity-80">
                                  {currentQuestion.type === 'true_false' ? '' : `Đáp án ${style.letter}`}
                                </span>
                                <p className="text-base sm:text-lg font-bold leading-snug">{opt}</p>
                              </div>
                            </div>
                            {phase === 'reveal' && isCorrectOpt && (
                              <CheckCircle2 className="w-6 h-6 text-white shrink-0" />
                            )}
                          </div>

                          {phase === 'reveal' && stat && (
                            <div className="mt-3.5 space-y-1">
                              <div className="flex items-center justify-between text-xs font-bold">
                                <span>
                                  {stat.count} {lang === 'vi' ? 'nhóm chọn' : 'teams'}
                                </span>
                                <span className="tabular-nums">{stat.percent}%</span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-black/20 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${isCorrectOpt ? 'bg-white' : 'bg-slate-400'}`}
                                  style={{ width: `${stat.percent}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* True/False Multi statements */}
                {currentQuestion.type === 'true_false_multi' && (
                  <div className="space-y-2.5">
                    {(currentQuestion.options ?? []).map((stmt, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-3 text-base font-semibold text-slate-800"
                      >
                        <span className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center text-sm font-black shrink-0">
                          {String.fromCharCode(97 + idx)})
                        </span>
                        <span>{stmt}</span>
                      </div>
                    ))}
                    {phase === 'reveal' && currentQuestion.correctAnswer && (
                      <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-400 text-emerald-950 font-bold text-base sm:text-lg">
                        {lang === 'vi' ? 'Đáp án chuẩn: ' : 'Correct Key: '}
                        <span className="font-mono">{currentQuestion.correctAnswer}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Fill-blank / Short-answer prompt */}
                {(currentQuestion.type === 'fill_blank' ||
                  currentQuestion.type === 'short_answer') && (
                  <div className="space-y-3">
                    {phase === 'question' ? (
                      <div className="p-5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-base sm:text-lg font-semibold">
                        {lang === 'vi'
                          ? 'Các nhóm hãy nhập câu trả lời trực tiếp trên máy tính bảng của mình!'
                          : 'Teams: type and submit your answer on your tablet!'}
                      </div>
                    ) : (
                      <div className="p-5 rounded-2xl bg-emerald-50 border-2 border-emerald-400 space-y-2">
                        <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                          {lang === 'vi' ? 'Đáp án chuẩn' : 'Correct Answer'}
                        </p>
                        <p className="text-xl sm:text-2xl font-extrabold text-emerald-950">
                          {currentQuestion.correctAnswer || '—'}
                        </p>
                        {currentQuestion.correctAnswer && (
                          <ShortAnswerKeyPills
                            correctPattern={currentQuestion.correctAnswer}
                            lang={lang}
                            variant="projector"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Explanation callout on Reveal */}
                {phase === 'reveal' && currentQuestion.explanation && (
                  <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950 text-sm sm:text-base">
                    <span className="font-extrabold">
                      {lang === 'vi' ? 'Giải thích nhanh: ' : 'Explanation: '}
                    </span>
                    <span>{currentQuestion.explanation}</span>
                  </div>
                )}
              </div>

              {/* Teacher Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  {phase === 'question' && (
                    <>
                      <button
                        type="button"
                        onClick={handleReduceTime}
                        disabled={remainingSec <= 0 || effectiveDurationSec <= 1}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-700 text-xs sm:text-sm font-bold text-amber-200 cursor-pointer"
                        title={
                          lang === 'vi'
                            ? 'Giảm 10 giây cho riêng câu này (không ảnh hưởng các câu sau)'
                            : 'Subtract 10s for this question only'
                        }
                      >
                        <Minus className="w-4 h-4" />
                        <span>{lang === 'vi' ? '-10 giây' : '-10s'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAddExtraTime}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs sm:text-sm font-bold text-sky-200 cursor-pointer"
                        title={
                          lang === 'vi'
                            ? 'Cộng thêm 10 giây cho riêng câu này (không dồn sang các câu sau)'
                            : 'Add 10s for this question only'
                        }
                      >
                        <Plus className="w-4 h-4" />
                        <span>{lang === 'vi' ? '+10 giây' : '+10s'}</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {phase === 'question' ? (
                    <button
                      type="button"
                      onClick={handleRevealAnswer}
                      className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm sm:text-base font-extrabold shadow-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-5 h-5" />
                      <span>
                        {lang === 'vi' ? 'Chốt câu & Hiện đáp án' : 'Lock & Reveal Answer'}
                      </span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          isLastQuestion
                            ? handleFinishSession()
                            : handleStartQuestion(questionIndex + 1)
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-bold cursor-pointer"
                      >
                        <SkipForward className="w-4 h-4" />
                        <span>
                          {isLastQuestion
                            ? lang === 'vi'
                              ? 'Bỏ qua BXH · Vinh danh luôn'
                              : 'Skip to Podium'
                            : lang === 'vi'
                              ? `Sang luôn Câu ${questionIndex + 2}`
                              : `Skip to Q${questionIndex + 2}`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleShowLeaderboard}
                        className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-white text-sm sm:text-base font-extrabold shadow-lg cursor-pointer"
                      >
                        <Trophy className="w-5 h-5" />
                        <span>
                          {lang === 'vi'
                            ? `Xem Bảng Xếp Hạng sau Câu ${questionIndex + 1}`
                            : `Show Standings After Q${questionIndex + 1}`}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT 4 COLS: BIG 10-TABLET LIVE MONITOR (MÁY 01–10) + QUICK QUESTION NAVIGATOR */}
            <aside className="xl:col-span-4 space-y-4 min-w-0">
              {/* Big 10-Tablet Live Monitor Grid */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 space-y-3 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tablet className="w-5 h-5 text-sky-400 shrink-0" />
                    <h4 className="text-sm sm:text-base font-extrabold text-white truncate">
                      {lang === 'vi' ? 'Giám sát 10 Máy Tính Bảng' : '10-Tablet Live Monitor'}
                    </h4>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-extrabold tabular-nums shrink-0 ${
                      questionStats.totalAnswered >= 10
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                        : 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                    }`}
                  >
                    {questionStats.totalAnswered}/10 {lang === 'vi' ? 'đã nộp' : 'in'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((tabletNum) => {
                    const teamAnswer = questionStats.teams.find(
                      (t) => extractTabletNumberFromGroupId(t.groupId, t.tabletNumber) === tabletNum,
                    );
                    const standingRow = standings.find(
                      (s) => extractTabletNumberFromGroupId(s.groupId, s.tabletNumber) === tabletNum,
                    );
                    const teamName =
                      teamAnswer?.groupName ||
                      standingRow?.groupName ||
                      knownGroupNameByTablet.get(tabletNum) ||
                      '';
                    const tabletLabel = `MÁY ${String(tabletNum).padStart(2, '0')}`;
                    const avatarCfg = resolveClassroomGroupAvatar(selectedClassId, tabletNum);

                    const isMultiKey =
                      Boolean(teamAnswer) &&
                      (currentQuestion.type === 'short_answer' ||
                        currentQuestion.type === 'fill_blank') &&
                      Boolean(currentQuestion.correctAnswer) &&
                      hasMultiFactorAndPattern(currentQuestion.correctAnswer ?? '');
                    const multiGrade =
                      phase === 'reveal' && teamAnswer && isMultiKey && currentQuestion.correctAnswer
                        ? gradeShortAnswer(teamAnswer.userAnswer, currentQuestion.correctAnswer, 100)
                        : null;
                    const isPartial =
                      Boolean(teamAnswer) &&
                      (multiGrade
                        ? multiGrade.status === 'partial'
                        : teamAnswer!.isCorrect &&
                          teamAnswer!.totalPoints > 0 &&
                          teamAnswer!.totalPoints < 100);

                    const cardStyle =
                      phase === 'reveal'
                        ? teamAnswer
                          ? isPartial
                            ? 'bg-amber-500/20 border-amber-400/80 ring-1 ring-amber-400/40'
                            : teamAnswer.isCorrect
                              ? 'bg-emerald-500/20 border-emerald-400/80 ring-1 ring-emerald-400/40'
                              : 'bg-rose-500/20 border-rose-400/80 ring-1 ring-rose-400/40'
                          : 'bg-slate-800/50 border-slate-700/60 opacity-75'
                        : teamAnswer
                          ? 'bg-emerald-500/20 border-emerald-400/80 ring-1 ring-emerald-400/40'
                          : 'bg-slate-800/70 border-slate-700/70';

                    return (
                      <div
                        key={tabletNum}
                        className={`rounded-2xl border p-2.5 transition-all flex flex-col justify-between gap-2 ${cardStyle}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="shrink-0">
                            <Avatar3DRenderer
                              config={avatarCfg}
                              size="sm"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-black tracking-wide text-white tabular-nums">
                                {tabletLabel}
                              </span>
                              {standingRow && (
                                <span className="text-[11px] font-extrabold text-amber-300 tabular-nums">
                                  #{standingRow.rank}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold text-slate-200 truncate">
                              {teamName || (lang === 'vi' ? 'Chờ nhóm...' : 'Waiting...')}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/10">
                          {phase === 'question' ? (
                            teamAnswer ? (
                              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-300">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>{lang === 'vi' ? 'Đã nộp' : 'Sent'}</span>
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-slate-400">
                                {lang === 'vi' ? 'Đang làm...' : 'Thinking...'}
                              </span>
                            )
                          ) : teamAnswer ? (
                            <span
                              className={`inline-flex items-center gap-1 text-sm font-black tabular-nums ${
                                isPartial
                                  ? 'text-amber-300'
                                  : teamAnswer.isCorrect
                                    ? 'text-emerald-300'
                                    : 'text-rose-300'
                              }`}
                            >
                              {teamAnswer.isCorrect ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                              ) : (
                                <XCircle className="w-4 h-4 shrink-0" />
                              )}
                              <span>
                                {multiGrade
                                  ? `${multiGrade.matchedCount}/${multiGrade.totalCount} · +${teamAnswer.totalPoints}đ`
                                  : teamAnswer.isCorrect
                                    ? `+${teamAnswer.totalPoints}đ`
                                    : '0đ'}
                              </span>
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-slate-400">
                              {lang === 'vi' ? 'Chưa nộp' : 'No ans'}
                            </span>
                          )}

                          <span className="text-xs font-black text-sky-200 tabular-nums shrink-0">
                            {standingRow ? `${standingRow.totalScore}đ` : '0đ'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quick Question Jump Grid (1..N) */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    {lang === 'vi'
                      ? `Điều hướng nhanh (${lesson.questions.length} câu)`
                      : `Quick Question Jump (${lesson.questions.length})`}
                  </h4>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {lang === 'vi' ? 'Bấm số để chiếu' : 'Click to jump'}
                  </span>
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-8 xl:grid-cols-5 gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {lesson.questions.map((q, idx) => {
                    const isCurrent = idx === questionIndex;
                    const answeredCountForQ = mergedSubmissions.filter(
                      (s) => s.questionId === q.id && normalizeClassCode(s.classId) === normalizeClassCode(selectedClassId),
                    ).length;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => void handleStartQuestion(idx)}
                        className={`relative h-9 rounded-xl text-xs font-extrabold tabular-nums transition-all cursor-pointer ${
                          isCurrent
                            ? 'bg-sky-500 text-white ring-2 ring-sky-300 shadow-md'
                            : answeredCountForQ > 0
                              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/30'
                              : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 hover:text-white'
                        }`}
                        title={
                          lang === 'vi'
                            ? `Chuyển sang Câu ${idx + 1}${answeredCountForQ > 0 ? ` (${answeredCountForQ} nhóm đã trả lời)` : ''}`
                            : `Jump to Q${idx + 1}`
                        }
                      >
                        {idx + 1}
                        {answeredCountForQ > 0 && !isCurrent && (
                          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* PHASE 4: PER-QUESTION LEADERBOARD */}
        {phase === 'leaderboard' && (
          <div className="max-w-6xl w-full mx-auto my-auto space-y-4">
            <div className="text-center space-y-1">
              <p className="text-xs font-extrabold uppercase tracking-widest text-amber-400">
                {lang === 'vi'
                  ? `Cập nhật thứ hạng sau Câu ${questionIndex + 1} / ${lesson.questions.length}`
                  : `Live Standings After Question ${questionIndex + 1} / ${lesson.questions.length}`}
              </p>
              <h2 className="text-2xl sm:text-3xl font-black text-white">
                {lang === 'vi' ? 'Bảng Xếp Hạng Các Nhóm' : 'Team Leaderboard'}
              </h2>
            </div>

            {standings.length === 0 ? (
              <div className="max-w-2xl mx-auto bg-slate-900 border border-slate-800 rounded-3xl p-10 text-center space-y-2">
                <Trophy className="w-10 h-10 text-slate-500 mx-auto" />
                <p className="text-base font-semibold text-slate-300">
                  {lang === 'vi'
                    ? 'Chưa có nhóm nào ghi điểm ở các câu vừa rồi.'
                    : 'No teams have scored yet.'}
                </p>
              </div>
            ) : (
              <div
                className={
                  standings.length > 5
                    ? 'grid grid-cols-1 lg:grid-cols-2 lg:grid-flow-col lg:grid-rows-5 gap-2.5'
                    : 'max-w-3xl mx-auto space-y-2.5'
                }
              >
                {standings.slice(0, 10).map((row) => {
                  const maxScore = Math.max(1, standings[0]?.totalScore || 1);
                  const barWidth = Math.max(6, Math.round((row.totalScore / maxScore) * 100));
                  const medalStyle =
                    row.rank === 1
                      ? 'bg-amber-400 text-slate-950'
                      : row.rank === 2
                        ? 'bg-slate-200 text-slate-900'
                        : row.rank === 3
                          ? 'bg-orange-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300';

                  return (
                    <div
                      key={row.groupId}
                      className={`bg-slate-900 border rounded-2xl px-3.5 py-2.5 flex items-center gap-3 transition-all ${
                        row.rank === 1
                          ? 'border-amber-400/70 shadow-lg shadow-amber-500/10'
                          : 'border-slate-800'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center text-base font-black shrink-0 tabular-nums ${medalStyle}`}
                      >
                        #{row.rank}
                      </div>

                      <Avatar3DRenderer
                        config={resolveClassroomGroupAvatar(
                          selectedClassId || 'DEFAULT',
                          extractTabletNumberFromGroupId(row.groupId, row.tabletNumber),
                        )}
                        size="sm"
                        className="shrink-0"
                        label={row.groupId}
                      />

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-sm sm:text-base font-extrabold text-white truncate">
                              {row.groupId}
                            </p>
                            {row.rankDelta > 0 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold shrink-0">
                                <ArrowUp className="w-3 h-3" />+{row.rankDelta}
                              </span>
                            )}
                            {row.rankDelta < 0 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[11px] font-bold shrink-0">
                                <ArrowDown className="w-3 h-3" />
                                {Math.abs(row.rankDelta)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {row.lastQuestionPoints > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold tabular-nums">
                                +{row.lastQuestionPoints}đ
                              </span>
                            ) : row.lastQuestionCorrect === false ? (
                              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-xs font-semibold">
                                +0đ
                              </span>
                            ) : null}
                            <span className="text-lg sm:text-xl font-black text-white tabular-nums">
                              {row.totalScore.toLocaleString('vi-VN')}
                              <span className="text-xs font-semibold text-slate-400 ml-0.5">đ</span>
                            </span>
                          </div>
                        </div>

                        <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              row.rank === 1
                                ? 'bg-amber-400'
                                : row.rank === 2
                                  ? 'bg-sky-400'
                                  : row.rank === 3
                                    ? 'bg-orange-400'
                                    : 'bg-emerald-500'
                            }`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-center pt-1">
              {isLastQuestion ? (
                <button
                  type="button"
                  onClick={handleFinishSession}
                  className="inline-flex items-center gap-2.5 px-8 py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-base sm:text-lg font-extrabold shadow-lg cursor-pointer"
                >
                  <Crown className="w-5 h-5" />
                  <span>
                    {lang === 'vi'
                      ? 'Tổng kết & Vinh danh Chung cuộc'
                      : 'Show Final Podium'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleStartQuestion(questionIndex + 1)}
                  className="inline-flex items-center gap-2.5 px-8 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-base sm:text-lg font-extrabold shadow-lg cursor-pointer"
                >
                  <span>
                    {lang === 'vi'
                      ? `Sang Câu ${questionIndex + 2} / ${lesson.questions.length}`
                      : `Next Question (${questionIndex + 2} / ${lesson.questions.length})`}
                  </span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* PHASE 5: FINAL PODIUM & FULL RANKINGS */}
        {phase === 'finished' && (
          <div className="max-w-5xl w-full mx-auto my-auto space-y-6">
            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-extrabold uppercase tracking-wider">
                <Trophy className="w-4 h-4" />
                <span>
                  {lang === 'vi'
                    ? `HOÀN THÀNH ${lesson.questions.length} CÂU HỎI · LỚP ${selectedClassId}`
                    : `COMPLETED ${lesson.questions.length} QUESTIONS · ${selectedClassId}`}
                </span>
              </div>
              <h2 className="text-3xl sm:text-5xl font-black text-white">
                {lang === 'vi' ? 'Bục Vinh Danh Chung Cuộc' : 'Final Champions Podium'}
              </h2>
              <p className="text-sm text-slate-300">
                {lang === 'vi'
                  ? 'Tất cả máy tính bảng của học sinh đã hiển thị thứ hạng và tổng điểm chung cuộc của nhóm mình!'
                  : 'Every student tablet is now displaying its team final rank and total score!'}
              </p>
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
                <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>
                  {committedGiftNote ??
                    (lang === 'vi'
                      ? 'Điểm các câu chưa từng làm đã được lưu vĩnh viễn vào Bảng Vinh Danh & Ví đổi quà Avatar 3D của các nhóm!'
                      : 'All newly completed question points are permanently saved to the Honor Board & Avatar 3D Gift Wallet!')}
                </span>
              </div>
            </div>

            {/* Top 3 Podium */}
            {standings.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end pt-2">
                {/* #2 Silver */}
                <div className="order-2 md:order-1">
                  {standings[1] ? (
                    <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 text-center space-y-2.5 flex flex-col items-center">
                      <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-slate-200 text-slate-900 text-xs font-black uppercase">
                        #2 · Á Quân
                      </span>
                      <Avatar3DRenderer
                        config={resolveClassroomGroupAvatar(
                          selectedClassId || 'DEFAULT',
                          extractTabletNumberFromGroupId(
                            standings[1].groupId,
                            standings[1].tabletNumber,
                          ),
                        )}
                        size="md"
                        interactive
                        label={standings[1].groupId}
                      />
                      <p className="text-lg font-extrabold text-white truncate max-w-full">
                        {standings[1].groupId}
                      </p>
                      <p className="text-3xl font-black text-sky-300 tabular-nums">
                        {standings[1].totalScore.toLocaleString('vi-VN')}đ
                      </p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        Đúng {standings[1].correctCount}/{lesson.questions.length} câu ·{' '}
                        {standings[1].accuracyPercent}%
                      </p>
                    </div>
                  ) : null}
                </div>

                {/* #1 Gold */}
                <div className="order-1 md:order-2">
                  {standings[0] ? (
                    <div className="bg-gradient-to-b from-amber-400/25 to-slate-900 border-2 border-amber-400 rounded-3xl p-7 text-center space-y-2.5 shadow-2xl shadow-amber-500/15 flex flex-col items-center">
                      <Crown className="w-9 h-9 text-amber-300" />
                      <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black uppercase">
                        Quán Quân · Hạng 1
                      </span>
                      <Avatar3DRenderer
                        config={resolveClassroomGroupAvatar(
                          selectedClassId || 'DEFAULT',
                          extractTabletNumberFromGroupId(
                            standings[0].groupId,
                            standings[0].tabletNumber,
                          ),
                        )}
                        size="lg"
                        interactive
                        label={standings[0].groupId}
                      />
                      <p className="text-xl sm:text-2xl font-black text-white truncate max-w-full">
                        {standings[0].groupId}
                      </p>
                      <p className="text-4xl font-black text-amber-300 tabular-nums">
                        {standings[0].totalScore.toLocaleString('vi-VN')}đ
                      </p>
                      <p className="text-xs font-semibold text-amber-100 tabular-nums">
                        Đúng {standings[0].correctCount}/{lesson.questions.length} câu ·{' '}
                        {standings[0].accuracyPercent}%
                      </p>
                    </div>
                  ) : null}
                </div>

                {/* #3 Bronze */}
                <div className="order-3">
                  {standings[2] ? (
                    <div className="bg-slate-900 border border-orange-500/40 rounded-3xl p-6 text-center space-y-2.5 flex flex-col items-center">
                      <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-orange-400 text-slate-950 text-xs font-black uppercase">
                        #3 · Hạng Ba
                      </span>
                      <Avatar3DRenderer
                        config={resolveClassroomGroupAvatar(
                          selectedClassId || 'DEFAULT',
                          extractTabletNumberFromGroupId(
                            standings[2].groupId,
                            standings[2].tabletNumber,
                          ),
                        )}
                        size="md"
                        interactive
                        label={standings[2].groupId}
                      />
                      <p className="text-lg font-extrabold text-white truncate max-w-full">
                        {standings[2].groupId}
                      </p>
                      <p className="text-3xl font-black text-orange-300 tabular-nums">
                        {standings[2].totalScore.toLocaleString('vi-VN')}đ
                      </p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        Đúng {standings[2].correctCount}/{lesson.questions.length} câu ·{' '}
                        {standings[2].accuracyPercent}%
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            )}

            {/* Full Standings Table */}
            {standings.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-400" />
                    <span>
                      {lang === 'vi'
                        ? `Bảng tổng sắp đầy đủ (${standings.length} nhóm)`
                        : `Full Final Standings (${standings.length} teams)`}
                    </span>
                  </h3>
                </div>
                <div className="divide-y divide-slate-800">
                  {standings.map((row) => (
                    <div
                      key={row.groupId}
                      className="px-5 py-3 flex items-center justify-between gap-4 text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 text-center font-black text-slate-300 tabular-nums">
                          #{row.rank}
                        </span>
                        <Avatar3DRenderer
                          config={resolveClassroomGroupAvatar(
                            selectedClassId || 'DEFAULT',
                            extractTabletNumberFromGroupId(row.groupId, row.tabletNumber),
                          )}
                          size="xs"
                          className="shrink-0"
                          label={row.groupId}
                        />
                        <span className="font-bold text-white truncate">{row.groupId}</span>
                      </div>
                      <div className="flex items-center gap-5 shrink-0 tabular-nums">
                        <span className="text-xs text-slate-400 hidden sm:inline">
                          {row.correctCount}/{lesson.questions.length} đúng ({row.accuracyPercent}%)
                        </span>
                        <span className="text-xs text-slate-400 hidden sm:inline">
                          {(row.avgElapsedMs / 1000).toFixed(1)}s/câu
                        </span>
                        <span className="text-base font-black text-emerald-400">
                          {row.totalScore.toLocaleString('vi-VN')}đ
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={handleClosePresenter}
                className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl bg-sky-500 hover:bg-sky-400 text-white text-base font-extrabold shadow-lg cursor-pointer"
              >
                <span>
                  {lang === 'vi'
                    ? 'Kết thúc trình chiếu & Trở về Cổng Giáo Viên'
                    : 'End Live Presentation & Return'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
