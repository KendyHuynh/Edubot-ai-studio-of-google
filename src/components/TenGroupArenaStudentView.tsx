import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  CheckCircle2,
  Clock,
  CloudOff,
  Crown,
  Hand,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Tablet,
  Trophy,
  Users,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { getCompetencyById, getDomainByCompetencyId } from '../shared/competencies';
import {
  formatTrueFalseMultiAnswer,
  gradeShortAnswer,
  hasMultiFactorAndPattern,
} from '../shared/scoring';
import {
  ShortAnswerBreakdownChips,
  ShortAnswerKeyPills,
} from './ShortAnswerBreakdownView';
import {
  buildTenGroupQuestionBreakdown,
  buildTenGroupStandings,
  getRotationMemberIndex,
  getStageInfo,
  getTabletResetVersion,
  isSubmissionActiveForArena,
  mergeTenGroupArenaSubmissions,
  TenGroupArenaOfflineItem,
  TenGroupArenaRoundSubmission,
  TenGroupArenaState,
} from '../shared/tenGroupArena';
import type { TenGroupArenaRevealedAnswer } from '../shared/tenGroupArenaEngine';
import {
  resetClassroomGroupAvatar,
  resolveClassroomGroupAvatar,
  saveClassroomGroupAvatar,
} from '../shared/classroomAvatar';
import {
  ClassRoom,
  Language,
  LearnerAvatar3DConfig,
  Lesson,
  SessionIdentity,
  UiMode,
} from '../shared/types';
import { apiRequestJson, isStaticHostingEnvironment } from '../utils/apiClient';
import { getClassroomRestPollIntervalMs } from '../utils/classroomSyncSchedule';
import { classroomMusic } from '../utils/classroomMusicEngine';
import { resolveAntiCheatQuestionStartMs } from '../utils/livePresenterRecovery';
import { Avatar3DRenderer } from './Avatar3DRenderer';
import { ClassroomAvatarPickerModal } from './ClassroomAvatarPickerModal';
import {
  enqueueArenaOfflineAnswer,
  loadArenaOfflineQueue,
  loadCachedTenGroupArena,
  saveCachedTenGroupArena,
  subscribeTenGroupArena,
  subscribeTenGroupArenaSubmissions,
  syncArenaOfflineQueueToServer,
} from '../utils/tenGroupArenaSync';

interface TenGroupArenaStudentViewProps {
  session: SessionIdentity;
  classes: ClassRoom[];
  lessons: Lesson[];
  lang: Language;
  uiMode: UiMode;
  isOfflineEffective: boolean;
  groupEarnedPoints?: number;
  onBackToSelfPaced: () => void;
  onUpdateSessionAvatar?: (avatar3d: LearnerAvatar3DConfig) => void;
}

const OPTION_THEMES = [
  { bg: 'bg-rose-600 hover:bg-rose-700', badge: 'bg-rose-800/40', letter: 'A', shape: '▲' },
  { bg: 'bg-sky-600 hover:bg-sky-700', badge: 'bg-sky-800/40', letter: 'B', shape: '◆' },
  { bg: 'bg-amber-500 hover:bg-amber-600', badge: 'bg-amber-700/40', letter: 'C', shape: '●' },
  { bg: 'bg-emerald-600 hover:bg-emerald-700', badge: 'bg-emerald-800/40', letter: 'D', shape: '■' },
  { bg: 'bg-indigo-600 hover:bg-indigo-700', badge: 'bg-indigo-800/40', letter: 'E', shape: '★' },
  { bg: 'bg-teal-600 hover:bg-teal-700', badge: 'bg-teal-800/40', letter: 'F', shape: '⬢' },
];

interface LocalAttemptLock {
  key: string; // `${arenaId}:${tabletResetVersion}:${questionId}`
  userAnswer: string;
  submission?: TenGroupArenaRoundSubmission;
  queuedOffline?: boolean;
}

export function TenGroupArenaStudentView({
  session,
  classes,
  lessons,
  lang,
  uiMode,
  isOfflineEffective,
  groupEarnedPoints = 0,
  onBackToSelfPaced,
  onUpdateSessionAvatar,
}: TenGroupArenaStudentViewProps) {
  const [arena, setArena] = useState<TenGroupArenaState | null>(() => {
    const cached = loadCachedTenGroupArena(session.classId);
    return cached?.arena ?? null;
  });
  const [submissions, setSubmissions] = useState<TenGroupArenaRoundSubmission[]>(() => {
    const cached = loadCachedTenGroupArena(session.classId);
    return cached?.submissions ?? [];
  });
  const [revealedAnswer, setRevealedAnswer] = useState<TenGroupArenaRevealedAnswer | null>(null);
  const [embeddedLesson, setEmbeddedLesson] = useState<Lesson | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<TenGroupArenaOfflineItem[]>(() =>
    loadArenaOfflineQueue(),
  );
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Per-question input state
  const [selectedOption, setSelectedOption] = useState('');
  const [tfMultiSelections, setTfMultiSelections] = useState<Array<boolean | null>>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [remainingSec, setRemainingSec] = useState(25);
  const [localLocks, setLocalLocks] = useState<Record<string, LocalAttemptLock>>({});
  const cloudHasConfirmedActiveRef = useRef<boolean>(false);
  const timerArrivalKeyRef = useRef<string>('');
  const effectiveQuestionStartMsRef = useRef<number>(Date.now());

  const classRoom = useMemo(
    () => classes.find((c) => c.id === session.classId) ?? null,
    [classes, session.classId],
  );

  const activeArena = arena && arena.active ? arena : null;
  const activeLesson = useMemo(() => {
    if (!activeArena) return null;
    const fromWorkspace = lessons.find((l) => l.id === activeArena.lessonId) ?? null;
    if (fromWorkspace) return fromWorkspace;
    if (embeddedLesson && embeddedLesson.id === activeArena.lessonId) {
      return embeddedLesson;
    }
    return null;
  }, [activeArena, lessons, embeddedLesson]);
  const currentQuestion =
    activeArena && activeLesson
      ? activeLesson.questions[activeArena.currentQuestionIndex] ?? null
      : null;

  // Strictly hide correct answers during 'lobby' and 'playing'; unlock on reveal phases
  const effectiveRevealedAnswer = useMemo<TenGroupArenaRevealedAnswer | null>(() => {
    if (
      !activeArena ||
      activeArena.phase === 'lobby' ||
      activeArena.phase === 'playing'
    ) {
      return null;
    }
    if (revealedAnswer && (!currentQuestion || revealedAnswer.questionId === currentQuestion.id)) {
      return revealedAnswer;
    }
    if (currentQuestion && currentQuestion.correctAnswer) {
      return {
        questionId: currentQuestion.id,
        correctAnswer: currentQuestion.correctAnswer,
        explanation: currentQuestion.explanation,
      };
    }
    return revealedAnswer;
  }, [activeArena, currentQuestion, revealedAnswer]);

  const tabletResetVersion = getTabletResetVersion(activeArena, session.tabletNumber);
  const attemptLockKey =
    activeArena && currentQuestion
      ? `${activeArena.arenaId}:v${tabletResetVersion}:${currentQuestion.id}`
      : '';

  const classOfflineItems = useMemo(
    () =>
      offlineQueue.filter(
        (item) =>
          item.classId === session.classId &&
          item.tabletNumber === session.tabletNumber,
      ),
    [offlineQueue, session.classId, session.tabletNumber],
  );

  // Fetch / poll isolated Ten-Group Arena endpoint (fallback that NEVER wipes an active Cloud arena on transient null)
  const fetchArenaSnapshot = useCallback(
    async (sessionOnly = false) => {
      if (!session.classId) return;
      try {
        const res = await apiRequestJson<{
          arena?: TenGroupArenaState | null;
          lesson?: Lesson | null;
          submissions?: TenGroupArenaRoundSubmission[];
          revealedAnswer?: TenGroupArenaRevealedAnswer | null;
        }>(
          `/api/ten-group-arena?classId=${encodeURIComponent(session.classId)}${sessionOnly ? '&sessionOnly=1' : ''}`,
          { method: 'GET' },
          lang,
        );
        if (!res.ok) return;
        const data = res.data ?? {};
        if (data.lesson) {
          const polledLesson = data.lesson;
          setEmbeddedLesson((prev) => {
            // Keep richer embedded copy (from real-time Cloud) if same lesson id
            if (prev && prev.id === polledLesson.id && prev.questions.some((q) => Boolean(q.correctAnswer))) {
              return prev;
            }
            return polledLesson;
          });
        }
        if (data.arena !== undefined) {
          setArena((prev) => {
            if (!data.arena) {
              // Never allow a transient null REST poll to wipe out a live Cloud Firestore arena!
              if (cloudHasConfirmedActiveRef.current) return prev;
              return null;
            }
            if (!prev) return data.arena;
            const prevTs = Date.parse(prev.updatedAt || '') || 0;
            const nextTs = Date.parse(data.arena.updatedAt || '') || 0;
            if (nextTs >= prevTs) {
              if (!data.arena.active) {
                cloudHasConfirmedActiveRef.current = false;
              }
              return data.arena;
            }
            return prev;
          });
        }
        if (Array.isArray(data.submissions) && data.submissions.length > 0) {
          setSubmissions((prev) => mergeTenGroupArenaSubmissions(prev, data.submissions ?? []));
        }
        if (data.revealedAnswer !== undefined) {
          setRevealedAnswer(data.revealedAnswer ?? null);
        }
      } catch {
        // Offline resilient: keep cached state on screen
      }
    },
    [lang, session.classId],
  );

  // Real-time zero-login Firestore subscriptions + lightweight 1-read HTTPS REST fallback
  // (5s during Mon/Tue/Fri 13:00-17:00 VN teaching hours, 15s off-peak) so flaky school Wi-Fi never stalls!
  useEffect(() => {
    cloudHasConfirmedActiveRef.current = false;
    const staticHost = isStaticHostingEnvironment();
    void fetchArenaSnapshot(staticHost);
    const unsubArena = subscribeTenGroupArena(session.classId, (cloudArena, cloudLesson) => {
      if (cloudLesson) {
        setEmbeddedLesson(cloudLesson);
      }
      if (!cloudArena) {
        if (cloudHasConfirmedActiveRef.current) {
          cloudHasConfirmedActiveRef.current = false;
          setArena(null);
        }
        return;
      }
      setArena((prev) => {
        if (!prev) {
          cloudHasConfirmedActiveRef.current = Boolean(cloudArena.active);
          return cloudArena;
        }
        const prevTs = Date.parse(prev.updatedAt || '') || 0;
        const nextTs = Date.parse(cloudArena.updatedAt || '') || 0;
        if (nextTs >= prevTs) {
          cloudHasConfirmedActiveRef.current = Boolean(cloudArena.active);
          return cloudArena;
        }
        return prev;
      });
    });
    const unsubSubs = subscribeTenGroupArenaSubmissions(session.classId, (cloudSubs) => {
      if (cloudSubs.length > 0) {
        setSubmissions((prev) => mergeTenGroupArenaSubmissions(prev, cloudSubs));
      }
    });

    let cancelled = false;
    let timerId: number | null = null;
    const scheduleNext = () => {
      if (cancelled) return;
      const delayMs = getClassroomRestPollIntervalMs('arena_student_session') ?? 15_000;
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        if (typeof document === 'undefined' || !document.hidden) {
          void fetchArenaSnapshot(staticHost);
        }
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();

    return () => {
      cancelled = true;
      unsubArena();
      unsubSubs();
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [session.classId, fetchArenaSnapshot]);

  // Persist isolated cache for flaky classroom Wi-Fi
  useEffect(() => {
    saveCachedTenGroupArena(session.classId, arena, submissions);
  }, [session.classId, arena, submissions]);

  // Replay isolated offline queue automatically on reconnect
  const handleSyncOfflineQueue = useCallback(async () => {
    if (syncingOffline) return;
    const currentQ = loadArenaOfflineQueue();
    if (currentQ.length === 0) return;
    setSyncingOffline(true);
    try {
      const res = await syncArenaOfflineQueueToServer(lang);
      setOfflineQueue(loadArenaOfflineQueue());
      if (res.submissions.length > 0) {
        setSubmissions((prev) => mergeTenGroupArenaSubmissions(prev, res.submissions));
      }
      if (res.syncedCount > 0) {
        setSyncBanner(
          lang === 'vi'
            ? `Đã đồng bộ thành công ${res.syncedCount} câu trả lời lưu tạm khi mất mạng!`
            : `Synced ${res.syncedCount} queued offline answer(s)!`,
        );
        window.setTimeout(() => setSyncBanner(null), 4500);
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [lang, syncingOffline]);

  useEffect(() => {
    if (!isOfflineEffective && offlineQueue.length > 0) {
      void handleSyncOfflineQueue();
    }
  }, [isOfflineEffective, offlineQueue.length, handleSyncOfflineQueue]);

  useEffect(() => {
    const onOnline = () => {
      void handleSyncOfflineQueue();
      void fetchArenaSnapshot();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handleSyncOfflineQueue, fetchArenaSnapshot]);

  // Reset question inputs whenever question or tablet reset version changes
  useEffect(() => {
    setSelectedOption('');
    setTextAnswer('');
    const stmtCount =
      currentQuestion?.type === 'true_false_multi'
        ? currentQuestion.options?.length ?? 0
        : 0;
    setTfMultiSelections(stmtCount > 0 ? Array(stmtCount).fill(null) : []);
  }, [activeArena?.arenaId, activeArena?.currentQuestionIndex, tabletResetVersion, currentQuestion?.id, currentQuestion?.type, currentQuestion?.options?.length]);

  // Synchronized anti-F5 countdown timer during 'playing'
  useEffect(() => {
    if (!activeArena || activeArena.phase !== 'playing') {
      setRemainingSec(activeArena?.questionDurationSec ?? 25);
      return;
    }
    const arrivalKey = `${activeArena.arenaId}:${activeArena.currentQuestionIndex}:${activeArena.questionStartedAt || ''}:${tabletResetVersion}`;
    if (timerArrivalKeyRef.current !== arrivalKey) {
      timerArrivalKeyRef.current = arrivalKey;
      effectiveQuestionStartMsRef.current = resolveAntiCheatQuestionStartMs(
        arrivalKey,
        activeArena.questionStartedAt,
      );
      const elapsedAtArrival = Math.max(
        0,
        (Date.now() - effectiveQuestionStartMsRef.current) / 1000,
      );
      if (elapsedAtArrival < activeArena.questionDurationSec) {
        classroomMusic.playQuestionAppearCue(true);
      }
    }
    const tick = () => {
      const elapsedSec = Math.max(0, (Date.now() - effectiveQuestionStartMsRef.current) / 1000);
      setRemainingSec(Math.max(0, Math.ceil(activeArena.questionDurationSec - elapsedSec)));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [
    activeArena?.arenaId,
    activeArena?.phase,
    activeArena?.questionStartedAt,
    activeArena?.questionDurationSec,
    activeArena?.currentQuestionIndex,
    tabletResetVersion,
  ]);

  // Active submission for this tablet & current reset version on the current question
  const myCurrentSubmission = useMemo(() => {
    if (!activeArena || !currentQuestion) return null;
    return (
      submissions.find(
        (s) =>
          s.tabletNumber === session.tabletNumber &&
          s.questionId === currentQuestion.id &&
          isSubmissionActiveForArena(s, activeArena),
      ) ?? null
    );
  }, [activeArena, currentQuestion, submissions, session.tabletNumber]);

  const localLock = attemptLockKey ? localLocks[attemptLockKey] ?? null : null;
  const hasLockedCurrent = Boolean(myCurrentSubmission || localLock);
  const isTimeUp = activeArena?.phase === 'playing' && remainingSec <= 0;

  const standings = useMemo(() => {
    if (!activeArena || !activeLesson) return [];
    return buildTenGroupStandings(
      activeArena,
      activeLesson,
      submissions,
      activeArena.currentQuestionIndex,
    );
  }, [activeArena, activeLesson, submissions]);

  const myStanding = useMemo(
    () => standings.find((r) => r.tabletNumber === session.tabletNumber) ?? null,
    [standings, session.tabletNumber],
  );

  const breakdown = useMemo(() => {
    if (!activeArena) return null;
    return buildTenGroupQuestionBreakdown(currentQuestion, activeArena, submissions);
  }, [activeArena, currentQuestion, submissions]);

  const submitAnswer = async (rawAnswer: string) => {
    if (!activeArena || !activeLesson || !currentQuestion) return;
    if (activeArena.phase !== 'playing' || isTimeUp || hasLockedCurrent || submitting) return;
    const arrivalKey = `${activeArena.arenaId}:${activeArena.currentQuestionIndex}:${activeArena.questionStartedAt || ''}:${tabletResetVersion}`;
    const verifiedStartMs = resolveAntiCheatQuestionStartMs(
      arrivalKey,
      activeArena.questionStartedAt,
    );
    effectiveQuestionStartMsRef.current = verifiedStartMs;
    if ((Date.now() - verifiedStartMs) / 1000 >= activeArena.questionDurationSec) {
      setRemainingSec(0);
      return;
    }
    const cleaned = rawAnswer.trim();
    if (!cleaned) return;

    const elapsedMs = Math.max(500, Date.now() - verifiedStartMs);

    setSubmitting(true);
    const lockKey = attemptLockKey;
    const offlineItem: TenGroupArenaOfflineItem = {
      localId: `a10-off-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      arenaId: activeArena.arenaId,
      classId: session.classId,
      tabletNumber: session.tabletNumber,
      tabletResetVersion,
      groupId: session.groupId,
      groupName: session.groupName,
      lessonId: activeLesson.id,
      lessonTitle: activeLesson.title,
      questionId: currentQuestion.id,
      competencyId: currentQuestion.competencyId,
      competencyIds: currentQuestion.competencyIds,
      userAnswer: cleaned,
      elapsedMs,
      submittedAt: new Date().toISOString(),
    };

    if (isOfflineEffective) {
      const updatedQ = enqueueArenaOfflineAnswer(offlineItem);
      setOfflineQueue(updatedQ);
      setLocalLocks((prev) => ({
        ...prev,
        [lockKey]: { key: lockKey, userAnswer: cleaned, queuedOffline: true },
      }));
      setSubmitting(false);
      return;
    }

    try {
      const res = await apiRequestJson<{
        submission?: TenGroupArenaRoundSubmission;
      }>(
        '/api/ten-group-arena/submit',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            arenaId: activeArena.arenaId,
            classId: session.classId,
            tabletNumber: session.tabletNumber,
            tabletResetVersion,
            groupName: session.groupName,
            lessonId: activeLesson.id,
            questionId: currentQuestion.id,
            userAnswer: cleaned,
            elapsedMs,
            lang,
          }),
        },
        lang,
      );
      if (!res.ok) throw new Error('Network or server submit error');
      const data = res.data ?? {};
      if (data.submission) {
        setSubmissions((prev) => mergeTenGroupArenaSubmissions(prev, [data.submission!]));
        setLocalLocks((prev) => ({
          ...prev,
          [lockKey]: { key: lockKey, userAnswer: cleaned, submission: data.submission },
        }));
      } else {
        setLocalLocks((prev) => ({
          ...prev,
          [lockKey]: { key: lockKey, userAnswer: cleaned },
        }));
      }
    } catch {
      // Fallback transparently to isolated offline queue
      const updatedQ = enqueueArenaOfflineAnswer(offlineItem);
      setOfflineQueue(updatedQ);
      setLocalLocks((prev) => ({
        ...prev,
        [lockKey]: { key: lockKey, userAnswer: cleaned, queuedOffline: true },
      }));
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await fetchArenaSnapshot();
      if (!isOfflineEffective && offlineQueue.length > 0) {
        await handleSyncOfflineQueue();
      }
    } finally {
      setRefreshing(false);
    }
  };

  const cardRadius = uiMode === 'kid' ? 'rounded-3xl' : 'rounded-2xl';
  const tabletPad = String(session.tabletNumber).padStart(2, '0');
  const stageInfo = activeArena
    ? getStageInfo(
        activeArena.currentQuestionIndex,
        activeArena.totalQuestions,
        activeArena.stageSize,
      )
    : null;
  const rotationMember = activeArena
    ? getRotationMemberIndex(activeArena.currentQuestionIndex, 4)
    : 1;
  const currentComp = currentQuestion ? getCompetencyById(currentQuestion.competencyId) : null;
  const currentDomain = currentQuestion ? getDomainByCompetencyId(currentQuestion.competencyId) : null;
  const myTeamAvatar = resolveClassroomGroupAvatar(
    session.classId,
    session.tabletNumber,
    session.avatar3d,
  );
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 space-y-5">
      {/* Top Identity & Resilience Strip */}
      <div
        className={`${cardRadius} border-2 border-teal-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <Avatar3DRenderer
            config={myTeamAvatar}
            size="sm"
            interactive
            className="shrink-0"
            label={`${session.classId} - Máy ${tabletPad} - ${session.groupName}`}
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-extrabold text-teal-800 border border-teal-200">
                <Radio className="h-3.5 w-3.5 text-teal-600" />
                {lang === 'vi' ? 'ĐẤU TRƯỜNG 10 NHÓM · CHƠI & HỌC' : '10-GROUP ARENA · PLAY & LEARN'}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                {classRoom ? classRoom.name : session.classId}
              </span>
            </div>
            <h2 className="mt-0.5 text-base sm:text-lg font-extrabold text-slate-900">
              {lang === 'vi' ? `Máy ${tabletPad}` : `Tablet ${tabletPad}`} · {session.groupName}
              {tabletResetVersion > 0 && (
                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                  {lang === 'vi' ? `Lượt đặt lại #${tabletResetVersion + 1}` : `Reset Turn #${tabletResetVersion + 1}`}
                </span>
              )}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAvatarPicker(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            <span>{lang === 'vi' ? 'Đổi Avatar 3D' : '3D Avatar'}</span>
          </button>
          {activeArena && myStanding && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-2 text-xs font-black text-white shadow-xs tabular-nums">
              <Trophy className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span>
                {lang === 'vi'
                  ? `Hạng #${myStanding.rank} · ${myStanding.totalScore}đ`
                  : `Rank #${myStanding.rank} · ${myStanding.totalScore} pts`}
              </span>
            </div>
          )}
          {classOfflineItems.length > 0 && (
            <button
              type="button"
              onClick={() => void handleSyncOfflineQueue()}
              disabled={syncingOffline || isOfflineEffective}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
            >
              <CloudOff className="h-4 w-4" />
              {syncingOffline
                ? lang === 'vi'
                  ? 'Đang đồng bộ...'
                  : 'Syncing...'
                : lang === 'vi'
                ? `${classOfflineItems.length} câu chờ đồng bộ`
                : `${classOfflineItems.length} queued`}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {lang === 'vi' ? 'Cập nhật' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={onBackToSelfPaced}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            {lang === 'vi' ? 'Về bài tự chủ' : 'Self-paced'}
          </button>
        </div>
      </div>

      {/* Sync Notification Banner */}
      {syncBanner && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{syncBanner}</span>
        </div>
      )}

      {isOfflineEffective && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm font-bold text-amber-900 flex items-center gap-2">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            {lang === 'vi'
              ? 'Mạng lớp học đang chập chờn / mất kết nối. Nhóm vẫn có thể chọn đáp án — máy sẽ tự lưu tạm và đồng bộ ngay khi có mạng!'
              : 'Classroom Wi-Fi is offline. Answers will be saved locally and synced automatically when reconnected!'}
          </span>
        </div>
      )}

      {/* CASE 1: No active arena yet for this class */}
      {!activeArena && (
        <div className={`${cardRadius} border-2 border-dashed border-teal-200 bg-white p-8 text-center shadow-sm`}>
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-teal-50 text-teal-600 border border-teal-100">
            <Users className="h-8 w-8" />
          </div>
          <h3 className="mt-4 text-xl font-extrabold text-slate-900">
            {lang === 'vi'
              ? 'Đang chờ Giáo viên mở Đấu Trường 10 Nhóm'
              : 'Waiting for Teacher to Launch 10-Group Arena'}
          </h3>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
            {lang === 'vi'
              ? `Máy ${tabletPad} (${session.groupName}) của lớp ${classRoom?.name ?? session.classId} đã sẵn sàng. Ngay khi giáo viên chọn bài học và bấm "Mở Đấu Trường 10 Nhóm", màn hình sẽ tự động đồng bộ!`
              : `Tablet ${tabletPad} (${session.groupName}) in ${classRoom?.name ?? session.classId} is ready. This screen syncs automatically as soon as the teacher starts a session!`}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              className="inline-flex items-center gap-2 rounded-2xl bg-teal-600 px-5 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-teal-700"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              {lang === 'vi' ? 'Kiểm tra phiên mới ngay' : 'Check for Active Arena'}
            </button>
            <button
              type="button"
              onClick={onBackToSelfPaced}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              {lang === 'vi' ? 'Làm bài học nhóm tự chủ' : 'Go to Self-Paced Lessons'}
            </button>
          </div>
        </div>
      )}

      {/* CASE 2: LOBBY */}
      {activeArena && activeArena.phase === 'lobby' && (
        <div className={`${cardRadius} border-2 border-teal-200 bg-white p-6 shadow-sm space-y-5`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">
                <Sparkles className="h-3.5 w-3.5" />
                {lang === 'vi' ? 'PHÒNG CHỜ 10 MÁY TÍNH BẢNG' : '10-TABLET WAITING LOBBY'}
              </span>
              <h3 className="mt-2 text-2xl font-extrabold text-slate-900">
                {activeArena.lessonTitle}
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                {lang === 'vi'
                  ? `Chủ trì: ${activeArena.hostName} · ${activeArena.totalQuestions} câu hỏi · Chặng ngắn ${activeArena.stageSize} câu · ${activeArena.questionDurationSec} giây/câu`
                  : `Host: ${activeArena.hostName} · ${activeArena.totalQuestions} questions · ${activeArena.stageSize}-question stages · ${activeArena.questionDurationSec}s/question`}
              </p>
            </div>
            <div className="rounded-2xl bg-teal-50 border border-teal-200 px-4 py-3 text-right">
              <div className="text-xs font-bold text-teal-700">
                {lang === 'vi' ? 'Vị trí máy của nhóm' : 'Your Tablet Slot'}
              </div>
              <div className="text-2xl font-black text-teal-900">
                {lang === 'vi' ? `Máy ${tabletPad}` : `Tablet ${tabletPad}`}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-3">
            <Users className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
            <div>
              <p className="font-extrabold">
                {lang === 'vi'
                  ? 'Quy tắc luân phiên công bằng trên 10 máy tính bảng:'
                  : 'Fair Teammate Rotation Rule:'}
              </p>
              <p className="mt-0.5 text-xs sm:text-sm text-amber-800">
                {lang === 'vi'
                  ? 'Mỗi câu hỏi mới, các bạn trong nhóm luân phiên đổi người cầm máy (Thành viên #1 → #2 → #3 → #4). Khi đồng hồ về 0 giây, cả nhóm dừng tay ngay lập tức!'
                  : 'Rotate who holds the tablet on every question (Member #1 → #2 → #3 → #4). Stop touching the screen immediately when the timer hits 0!'}
              </p>
            </div>
          </div>

          {/* 10 Tablet Slots Visual */}
          <div>
            <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              {lang === 'vi' ? 'Sơ đồ 10 Máy Tính Bảng trong lớp' : 'Classroom 10-Tablet Grid'}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {Array.from({ length: 10 }, (_, idx) => {
                const tNum = idx + 1;
                const isMe = tNum === session.tabletNumber;
                const slot = breakdown?.tabletSlots[idx];
                return (
                  <div
                    key={tNum}
                    className={`rounded-2xl border p-3 text-center transition ${
                      isMe
                        ? 'border-teal-500 bg-teal-50 ring-2 ring-teal-200'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-black text-slate-700">
                      {lang === 'vi' ? `MÁY ${String(tNum).padStart(2, '0')}` : `TAB ${String(tNum).padStart(2, '0')}`}
                    </div>
                    <div className="mt-1 truncate text-xs font-bold text-slate-600">
                      {isMe
                        ? session.groupName
                        : slot?.groupName || (lang === 'vi' ? 'Sẵn sàng' : 'Ready')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* CASE 3: PLAYING (Active Countdown + Strict Stop-Hands Lock + Hidden Correct Answer) */}
      {activeArena && activeArena.phase === 'playing' && (
        <div className="space-y-4">
          {/* Rotation + Stage + Timer Bar */}
          <div className={`${cardRadius} border-2 border-slate-200 bg-white p-4 shadow-sm space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {stageInfo && (
                  <span className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-white">
                    {lang === 'vi'
                      ? `Chặng ${stageInfo.stageNumber}/${stageInfo.totalStages} · Câu ${activeArena.currentQuestionIndex + 1}/${activeArena.totalQuestions}`
                      : `Stage ${stageInfo.stageNumber}/${stageInfo.totalStages} · Q${activeArena.currentQuestionIndex + 1}/${activeArena.totalQuestions}`}
                  </span>
                )}
                {currentDomain && currentComp && (
                  <span className="rounded-xl bg-teal-50 border border-teal-200 px-3 py-1.5 text-xs font-bold text-teal-800">
                    {currentComp.id} · {lang === 'vi' ? currentDomain.nameVi : currentDomain.nameEn}
                  </span>
                )}
              </div>

              <div
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-lg font-black tabular-nums ${
                  isTimeUp
                    ? 'bg-rose-600 text-white'
                    : remainingSec <= 5
                    ? 'bg-rose-100 text-rose-700 animate-pulse border border-rose-300'
                    : remainingSec <= 10
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                }`}
              >
                <Clock className="h-5 w-5" />
                {isTimeUp
                  ? lang === 'vi'
                    ? '0s · HẾT GIỜ!'
                    : '0s · TIME UP!'
                  : `${remainingSec}s`}
              </div>
            </div>

            {/* Countdown progress bar */}
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full transition-all duration-300 ${
                  isTimeUp
                    ? 'bg-rose-600'
                    : remainingSec <= 5
                    ? 'bg-rose-500'
                    : remainingSec <= 10
                    ? 'bg-amber-500'
                    : 'bg-teal-600'
                }`}
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(100, (remainingSec / Math.max(1, activeArena.questionDurationSec)) * 100),
                  )}%`,
                }}
              />
            </div>

            {/* Teammate Rotation Prompt */}
            <div className="rounded-2xl bg-sky-50 border border-sky-200 px-4 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-sky-900">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-sky-600 shrink-0" />
                <span>
                  {lang === 'vi'
                    ? `Luân phiên thao tác: Mời Thành viên số #${rotationMember} của nhóm cầm máy trả lời câu này!`
                    : `Rotation Turn: Hand the tablet to Teammate #${rotationMember} for this question!`}
                </span>
              </div>
              <span className="rounded-lg bg-sky-600 px-2 py-0.5 text-xs font-black text-white">
                #{rotationMember}
              </span>
            </div>
          </div>

          {/* Strict Stop-Hands Banner when timer reaches 0 */}
          {isTimeUp && !hasLockedCurrent && (
            <div className={`${cardRadius} border-2 border-rose-400 bg-rose-50 p-6 text-center shadow-sm`}>
              <Hand className="mx-auto h-12 w-12 text-rose-600" />
              <h3 className="mt-2 text-2xl font-black text-rose-800">
                {lang === 'vi' ? 'HẾT GIỜ · DỪNG TAY NGAY!' : 'TIME UP · HANDS OFF!'}
              </h3>
              <p className="mt-1 text-sm font-semibold text-rose-700">
                {lang === 'vi'
                  ? 'Hãy hướng mắt lên bảng chính để xem giáo viên chốt đáp án và bảng xếp hạng 10 nhóm.'
                  : 'Look up at the main screen as the teacher reveals the answer and 10-group standings.'}
              </p>
            </div>
          )}

          {/* Question Card */}
          {!currentQuestion ? (
            <div className={`${cardRadius} border border-slate-200 bg-white p-6 text-center text-sm text-slate-600`}>
              {lang === 'vi'
                ? 'Đang tải nội dung câu hỏi từ bài học của lớp...'
                : 'Loading question from class lesson...'}
            </div>
          ) : hasLockedCurrent ? (
            <div className={`${cardRadius} border-2 border-teal-300 bg-teal-50/70 p-7 text-center shadow-sm space-y-3`}>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-teal-600 text-white shadow">
                <ShieldCheck className="h-8 w-8" />
              </div>
              <h3 className="text-xl font-extrabold text-teal-900">
                {lang === 'vi'
                  ? 'Đã khóa đáp án của nhóm!'
                  : 'Group Answer Locked In!'}
              </h3>
              <p className="text-sm font-semibold text-teal-800">
                {lang === 'vi'
                  ? `Đáp án đã gửi: "${myCurrentSubmission?.userAnswer ?? localLock?.userAnswer ?? ''}"`
                  : `Submitted: "${myCurrentSubmission?.userAnswer ?? localLock?.userAnswer ?? ''}"`}
              </p>
              <p className="mx-auto max-w-md text-xs sm:text-sm text-slate-600">
                {localLock?.queuedOffline
                  ? lang === 'vi'
                    ? 'Đáp án đã được lưu an toàn trên máy (ngoại tuyến) và sẽ tự đồng bộ khi có mạng. Đáp án đúng chỉ mở khi giáo viên chốt câu!'
                    : 'Saved safely offline and will auto-sync on reconnect. Correct answer stays hidden until the teacher reveals!'
                  : lang === 'vi'
                  ? 'Đáp án đúng đang được ẩn để đảm bảo công bằng cho cả 10 nhóm. Hãy chờ giáo viên chốt câu!'
                  : 'Correct answer stays hidden until the teacher locks & reveals the round for all 10 groups!'}
              </p>
            </div>
          ) : (
            <div className={`${cardRadius} border-2 border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5`}>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-2xl font-extrabold leading-snug text-slate-900">
                  {currentQuestion.questionText}
                </h3>
              </div>

              {/* Type 1: Multiple Choice */}
              {currentQuestion.type === 'multiple_choice' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(currentQuestion.options ?? []).map((opt, idx) => {
                    const theme = OPTION_THEMES[idx % OPTION_THEMES.length];
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isTimeUp || submitting}
                        onClick={() => {
                          setSelectedOption(opt);
                          void submitAnswer(opt);
                        }}
                        className={`flex items-center gap-3 rounded-2xl p-4 text-left text-white shadow-sm transition active:scale-[0.98] disabled:opacity-40 ${theme.bg} ${
                          selectedOption === opt ? 'ring-4 ring-slate-900/30' : ''
                        }`}
                      >
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-black ${theme.badge}`}
                        >
                          {theme.letter}
                        </span>
                        <span className="text-base font-extrabold leading-snug">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Type 2: True / False */}
              {currentQuestion.type === 'true_false' && (
                <div className="grid grid-cols-2 gap-4">
                  {[
                    { value: 'Đúng', label: lang === 'vi' ? 'ĐÚNG' : 'TRUE', cls: 'bg-emerald-600 hover:bg-emerald-700' },
                    { value: 'Sai', label: lang === 'vi' ? 'SAI' : 'FALSE', cls: 'bg-rose-600 hover:bg-rose-700' },
                  ].map((btn) => (
                    <button
                      key={btn.value}
                      type="button"
                      disabled={isTimeUp || submitting}
                      onClick={() => void submitAnswer(btn.value)}
                      className={`rounded-2xl py-6 text-xl font-black text-white shadow-sm transition active:scale-[0.98] disabled:opacity-40 ${btn.cls}`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Type 3: Multi True / False */}
              {currentQuestion.type === 'true_false_multi' && (
                <div className="space-y-3">
                  {(currentQuestion.options ?? []).map((stmt, idx) => {
                    const chosen = tfMultiSelections[idx] ?? null;
                    const labelChar = String.fromCharCode(97 + idx);
                    return (
                      <div
                        key={idx}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5"
                      >
                        <p className="text-sm sm:text-base font-bold text-slate-800">
                          <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-xs font-black text-white">
                            {labelChar}
                          </span>
                          {stmt}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isTimeUp || submitting}
                            onClick={() =>
                              setTfMultiSelections((prev) => {
                                const next = [...prev];
                                next[idx] = true;
                                return next;
                              })
                            }
                            className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                              chosen === true
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : 'bg-white border border-slate-300 text-slate-700 hover:bg-emerald-50'
                            }`}
                          >
                            {lang === 'vi' ? 'ĐÚNG' : 'TRUE'}
                          </button>
                          <button
                            type="button"
                            disabled={isTimeUp || submitting}
                            onClick={() =>
                              setTfMultiSelections((prev) => {
                                const next = [...prev];
                                next[idx] = false;
                                return next;
                              })
                            }
                            className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                              chosen === false
                                ? 'bg-rose-600 text-white shadow-sm'
                                : 'bg-white border border-slate-300 text-slate-700 hover:bg-rose-50'
                            }`}
                          >
                            {lang === 'vi' ? 'SAI' : 'FALSE'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    disabled={
                      isTimeUp ||
                      submitting ||
                      tfMultiSelections.length === 0 ||
                      tfMultiSelections.some((v) => v === null)
                    }
                    onClick={() =>
                      void submitAnswer(
                        formatTrueFalseMultiAnswer(
                          tfMultiSelections.map((v) => Boolean(v)),
                        ),
                      )
                    }
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-600 py-3.5 text-base font-extrabold text-white shadow-sm hover:bg-teal-700 disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                    {lang === 'vi' ? 'Chốt đáp án các mệnh đề' : 'Submit All Statements'}
                  </button>
                </div>
              )}

              {/* Type 4 & 5: Fill Blank & Short Scenario */}
              {(currentQuestion.type === 'fill_blank' ||
                currentQuestion.type === 'short_answer') && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitAnswer(textAnswer);
                  }}
                  className="space-y-3"
                >
                  {currentQuestion.type === 'short_answer' ? (
                    <textarea
                      rows={3}
                      disabled={isTimeUp || submitting}
                      value={textAnswer}
                      onChange={(e) => setTextAnswer(e.target.value)}
                      placeholder={
                        lang === 'vi'
                          ? 'Thảo luận nhanh trong nhóm và nhập câu trả lời tình huống...'
                          : 'Discuss quickly and type your short scenario answer...'
                      }
                      className="w-full rounded-2xl border-2 border-slate-200 px-4 py-3 text-base font-semibold text-slate-900 focus:border-teal-500 focus:outline-none disabled:bg-slate-100"
                    />
                  ) : (
                    <input
                      type="text"
                      disabled={isTimeUp || submitting}
                      value={textAnswer}
                      onChange={(e) => setTextAnswer(e.target.value)}
                      placeholder={
                        lang === 'vi'
                          ? 'Nhập từ khóa chính xác hoặc gần đúng...'
                          : 'Type the keyword...'
                      }
                      className="w-full rounded-2xl border-2 border-slate-200 px-4 py-3.5 text-base font-semibold text-slate-900 focus:border-teal-500 focus:outline-none disabled:bg-slate-100"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={isTimeUp || submitting || !textAnswer.trim()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-600 py-3.5 text-base font-extrabold text-white shadow-sm hover:bg-teal-700 disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                    {lang === 'vi' ? 'Gửi đáp án ngay' : 'Submit Answer'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* CASE 4: ROUND REVEAL */}
      {activeArena && activeArena.phase === 'round_reveal' && (
        <div className={`${cardRadius} border-2 border-slate-200 bg-white p-6 shadow-sm space-y-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-3 py-1 text-xs font-extrabold text-teal-800">
                <Check className="h-3.5 w-3.5" />
                {lang === 'vi'
                  ? `CHỐT ĐÁP ÁN · CÂU ${activeArena.currentQuestionIndex + 1}/${activeArena.totalQuestions}`
                  : `ANSWER REVEAL · Q${activeArena.currentQuestionIndex + 1}/${activeArena.totalQuestions}`}
              </span>
              {currentQuestion && (
                <h3 className="mt-2 text-lg font-extrabold text-slate-900">
                  {currentQuestion.questionText}
                </h3>
              )}
            </div>
          </div>

          {/* Group's personal result on this question */}
          {myCurrentSubmission ? (
            (() => {
              const revealedKey = effectiveRevealedAnswer?.correctAnswer || '';
              const isMultiShort =
                (currentQuestion?.type === 'short_answer' ||
                  currentQuestion?.type === 'fill_blank') &&
                Boolean(revealedKey) &&
                hasMultiFactorAndPattern(revealedKey);
              const multiGrade = isMultiShort
                ? gradeShortAnswer(myCurrentSubmission.userAnswer, revealedKey, 100)
                : null;
              const isPartial =
                multiGrade
                  ? multiGrade.status === 'partial'
                  : myCurrentSubmission.isCorrect &&
                    myCurrentSubmission.basePoints > 0 &&
                    myCurrentSubmission.basePoints < 100;

              return (
                <div
                  className={`rounded-2xl border-2 p-4 space-y-3 ${
                    isPartial
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : myCurrentSubmission.isCorrect
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-rose-300 bg-rose-50 text-rose-900'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {isPartial ? (
                        <AlertCircle className="h-8 w-8 text-amber-600 shrink-0" />
                      ) : myCurrentSubmission.isCorrect ? (
                        <CheckCircle2 className="h-8 w-8 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="h-8 w-8 text-rose-600 shrink-0" />
                      )}
                      <div>
                        <p className="font-extrabold text-base">
                          {multiGrade
                            ? multiGrade.status === 'full'
                              ? lang === 'vi'
                                ? `Chính xác hoàn toàn (${multiGrade.matchedCount}/${multiGrade.totalCount} ý)!`
                                : `Complete Match (${multiGrade.matchedCount}/${multiGrade.totalCount})!`
                              : multiGrade.status === 'partial'
                                ? lang === 'vi'
                                  ? `Đúng một phần (${multiGrade.matchedCount}/${multiGrade.totalCount} ý)`
                                  : `Partial Match (${multiGrade.matchedCount}/${multiGrade.totalCount})`
                                : lang === 'vi'
                                  ? `Chưa chính xác (0/${multiGrade.totalCount} ý)`
                                  : `Not quite (0/${multiGrade.totalCount})`
                            : myCurrentSubmission.feedbackText}
                        </p>
                        <p className="text-xs font-semibold opacity-85">
                          {lang === 'vi'
                            ? `Nhóm trả lời: "${myCurrentSubmission.userAnswer}" · Thời gian ${(myCurrentSubmission.elapsedMs / 1000).toFixed(1)}s`
                            : `Your answer: "${myCurrentSubmission.userAnswer}" · Time ${(myCurrentSubmission.elapsedMs / 1000).toFixed(1)}s`}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-black">+{myCurrentSubmission.totalPoints}</div>
                      {myCurrentSubmission.speedBonus > 0 && (
                        <div className="text-xs font-bold">
                          {lang === 'vi'
                            ? `Gồm +${myCurrentSubmission.speedBonus} thưởng tốc độ`
                            : `Includes +${myCurrentSubmission.speedBonus} speed`}
                        </div>
                      )}
                    </div>
                  </div>
                  {multiGrade && (
                    <ShortAnswerBreakdownChips
                      matchedKeywords={multiGrade.matchedKeywords}
                      missingKeywords={multiGrade.missingKeywords}
                      matchedCount={multiGrade.matchedCount}
                      totalCount={multiGrade.totalCount}
                      lang={lang}
                    />
                  )}
                </div>
              );
            })()
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-bold text-slate-700">
              {lang === 'vi'
                ? 'Lượt này nhóm chưa kịp gửi đáp án trước khi hết giờ. Cố gắng bứt tốc ở câu sau nhé!'
                : 'No answer submitted before time expired. Get ready for the next question!'}
            </div>
          )}

          {/* Teacher-unlocked Correct Answer & Explanation */}
          {effectiveRevealedAnswer && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/80 p-4 space-y-1.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-teal-700">
                {lang === 'vi' ? 'Đáp án chuẩn Công dân Số' : 'Official Answer'}
              </div>
              <div className="text-base sm:text-lg font-black text-teal-950">
                {effectiveRevealedAnswer.correctAnswer}
              </div>
              <ShortAnswerKeyPills
                correctPattern={effectiveRevealedAnswer.correctAnswer}
                lang={lang}
                variant="projector"
              />
              {effectiveRevealedAnswer.explanation && (
                <p className="text-sm text-slate-700 leading-relaxed">
                  {effectiveRevealedAnswer.explanation}
                </p>
              )}
            </div>
          )}

          {/* Instant Team Total Score & Live Rank Summary right on Reveal screen! */}
          {(myStanding || standings.length > 0) && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm font-extrabold text-amber-950">
                  <Trophy className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>
                    {myStanding
                      ? lang === 'vi'
                        ? `Tổng điểm nhóm: ${myStanding.totalScore}đ · Tạm xếp hạng #${myStanding.rank}/${standings.length}`
                        : `Team Total: ${myStanding.totalScore} pts · Rank #${myStanding.rank}/${standings.length}`
                      : lang === 'vi'
                        ? 'Tạm xếp hạng Top 3 hiện tại'
                        : 'Current Top 3 Standings'}
                  </span>
                </div>
                {myStanding && (
                  <span className="rounded-full bg-white border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 tabular-nums">
                    {lang === 'vi'
                      ? `Đúng ${myStanding.correctCount}/${myStanding.answeredCount} câu`
                      : `${myStanding.correctCount}/${myStanding.answeredCount} correct`}
                  </span>
                )}
              </div>

              {standings.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {standings.slice(0, 3).map((row) => {
                    const isMe = row.tabletNumber === session.tabletNumber;
                    return (
                      <div
                        key={row.tabletNumber}
                        className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                          isMe
                            ? 'border-teal-400 bg-teal-50 font-black text-teal-950'
                            : 'border-amber-200/80 bg-white font-bold text-slate-800'
                        }`}
                      >
                        <span className="truncate">
                          #{row.rank} Máy {String(row.tabletNumber).padStart(2, '0')} · {row.groupName}
                        </span>
                        <span className="shrink-0 font-mono text-teal-700">
                          {row.totalScore}đ
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CASE 5: ROUND LEADERBOARD (Instant 10-Group Ranking after each turn/stage) */}
      {activeArena && activeArena.phase === 'round_leaderboard' && (
        <div className={`${cardRadius} border-2 border-slate-200 bg-white p-6 shadow-sm space-y-5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Trophy className="h-6 w-6 text-amber-500" />
              <div>
                <h3 className="text-xl font-extrabold text-slate-900">
                  {lang === 'vi' ? 'Bảng Xếp Hạng 10 Nhóm Tức Thì' : 'Instant 10-Group Leaderboard'}
                </h3>
                <p className="text-xs text-slate-500">
                  {lang === 'vi'
                    ? `Cập nhật sau câu ${activeArena.currentQuestionIndex + 1}/${activeArena.totalQuestions}`
                    : `Updated after Q${activeArena.currentQuestionIndex + 1}/${activeArena.totalQuestions}`}
                </p>
              </div>
            </div>
            {myStanding && (
              <div className="rounded-2xl bg-teal-600 px-4 py-2 text-white text-right shadow-sm">
                <div className="text-[11px] font-bold uppercase opacity-90">
                  {lang === 'vi' ? 'Hạng của nhóm' : 'Your Rank'}
                </div>
                <div className="text-xl font-black">
                  #{myStanding.rank} · {myStanding.totalScore} {lang === 'vi' ? 'đ' : 'pts'}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            {standings.map((row) => {
              const isMe = row.tabletNumber === session.tabletNumber;
              return (
                <div
                  key={row.tabletNumber}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                    isMe
                      ? 'border-teal-500 bg-teal-50 ring-2 ring-teal-200'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black ${
                        row.rank === 1
                          ? 'bg-amber-400 text-amber-950'
                          : row.rank === 2
                          ? 'bg-slate-300 text-slate-900'
                          : row.rank === 3
                          ? 'bg-orange-300 text-orange-950'
                          : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      #{row.rank}
                    </span>
                    <Avatar3DRenderer
                      config={
                        isMe
                          ? myTeamAvatar
                          : resolveClassroomGroupAvatar(session.classId, row.tabletNumber)
                      }
                      size="sm"
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-extrabold text-sm sm:text-base text-slate-900">
                        {lang === 'vi'
                          ? `Máy ${String(row.tabletNumber).padStart(2, '0')}`
                          : `Tab ${String(row.tabletNumber).padStart(2, '0')}`}{' '}
                        · {row.groupName}
                        {isMe && (
                          <span className="ml-1.5 rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-black text-white">
                            {lang === 'vi' ? 'NHÓM MÌNH' : 'YOU'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {lang === 'vi'
                          ? `Đúng ${row.correctCount}/${row.answeredCount} · Thưởng tốc độ +${row.speedBonusTotal}`
                          : `Correct ${row.correctCount}/${row.answeredCount} · Speed +${row.speedBonusTotal}`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {row.rankDelta !== 0 && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-black ${
                          row.rankDelta > 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {row.rankDelta > 0 ? (
                          <ArrowUp className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5" />
                        )}
                        {Math.abs(row.rankDelta)}
                      </span>
                    )}
                    <div className="text-right">
                      <div className="text-lg font-black text-slate-900 tabular-nums">
                        {row.totalScore}
                      </div>
                      {row.lastQuestionPoints > 0 && (
                        <div className="text-[11px] font-bold text-emerald-600">
                          +{row.lastQuestionPoints}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {standings.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                {lang === 'vi' ? 'Chưa có nhóm nào ghi điểm ở lượt này.' : 'No scores recorded yet.'}
              </p>
            )}
          </div>
        </div>
      )}

      {/* CASE 6: PODIUM (Top 3 Celebration + Final 10-Group Standings) */}
      {activeArena && activeArena.phase === 'podium' && (
        <div className={`${cardRadius} border-2 border-amber-300 bg-white p-6 shadow-sm space-y-6`}>
          <div className="text-center">
            <Crown className="mx-auto h-12 w-12 text-amber-500" />
            <h3 className="mt-2 text-2xl sm:text-3xl font-black text-slate-900">
              {lang === 'vi' ? 'BỤC VINH DANH TOP 3 ĐẤU TRƯỜNG!' : 'TOP 3 ARENA PODIUM!'}
            </h3>
            <p className="mt-1 text-sm text-slate-600">{activeArena.lessonTitle}</p>
          </div>

          {/* Top 3 Podium Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            {[standings[1], standings[0], standings[2]].map((entry, visualIdx) => {
              if (!entry) return <div key={visualIdx} className="hidden sm:block" />;
              const isGold = entry.rank === 1;
              const isSilver = entry.rank === 2;
              const isMePodium = entry.tabletNumber === session.tabletNumber;
              return (
                <div
                  key={entry.tabletNumber}
                  className={`rounded-3xl border-2 p-5 text-center shadow-sm flex flex-col items-center ${
                    isGold
                      ? 'border-amber-400 bg-amber-50 sm:order-2 sm:-translate-y-2'
                      : isSilver
                      ? 'border-slate-300 bg-slate-50 sm:order-1'
                      : 'border-orange-300 bg-orange-50 sm:order-3'
                  }`}
                >
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white shadow-sm text-lg font-black text-slate-900">
                    {isGold ? '🥇' : isSilver ? '🥈' : '🥉'}
                  </div>
                  <Avatar3DRenderer
                    config={
                      isMePodium
                        ? myTeamAvatar
                        : resolveClassroomGroupAvatar(session.classId, entry.tabletNumber)
                    }
                    size={isGold ? 'lg' : 'md'}
                    interactive
                    className="my-2"
                  />
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    {lang === 'vi'
                      ? `Hạng #${entry.rank} · Máy ${String(entry.tabletNumber).padStart(2, '0')}`
                      : `Rank #${entry.rank} · Tab ${String(entry.tabletNumber).padStart(2, '0')}`}
                  </div>
                  <div className="mt-1 truncate text-lg font-black text-slate-900">
                    {entry.groupName}
                  </div>
                  <div className="mt-2 text-2xl font-black text-teal-700 tabular-nums">
                    {entry.totalScore} {lang === 'vi' ? 'đ' : 'pts'}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-slate-600">
                    {lang === 'vi'
                      ? `Đúng ${entry.correctCount}/${entry.answeredCount} · Tốc độ +${entry.speedBonusTotal}`
                      : `Correct ${entry.correctCount}/${entry.answeredCount} · Speed +${entry.speedBonusTotal}`}
                  </div>
                </div>
              );
            })}
          </div>

          {myStanding && (
            <div className="rounded-2xl border-2 border-teal-300 bg-teal-50 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Award className="h-8 w-8 text-teal-600" />
                <div>
                  <div className="text-xs font-extrabold uppercase text-teal-700">
                    {lang === 'vi' ? 'Thành tích chung cuộc của nhóm mình' : 'Your Final Standing'}
                  </div>
                  <div className="text-lg font-black text-teal-950">
                    {lang === 'vi'
                      ? `Hạng #${myStanding.rank} · ${myStanding.totalScore} điểm (Thưởng tốc độ +${myStanding.speedBonusTotal})`
                      : `Rank #${myStanding.rank} · ${myStanding.totalScore} pts (Speed +${myStanding.speedBonusTotal})`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onBackToSelfPaced}
                className="rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-teal-700"
              >
                {lang === 'vi' ? 'Quay về danh sách bài học' : 'Back to Lessons'}
              </button>
            </div>
          )}
        </div>
      )}

      {showAvatarPicker && (
        <ClassroomAvatarPickerModal
          classId={session.classId}
          tabletNumber={session.tabletNumber}
          groupName={session.groupName}
          observedEarnedPoints={Math.max(groupEarnedPoints, myStanding?.totalScore ?? 0)}
          initialConfig={myTeamAvatar}
          lang={lang}
          onSave={(nextCfg) => {
            const saved = saveClassroomGroupAvatar(
              session.classId,
              session.tabletNumber,
              nextCfg,
            );
            onUpdateSessionAvatar?.(saved);
          }}
          onResetDefault={() =>
            resetClassroomGroupAvatar(session.classId, session.tabletNumber)
          }
          onClose={() => setShowAvatarPicker(false)}
        />
      )}
    </div>
  );
}
