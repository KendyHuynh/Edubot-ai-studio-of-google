import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Hand,
  Maximize2,
  Minimize2,
  Music,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Tablet,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { getCompetencyById, getDomainByCompetencyId } from '../shared/competencies';
import { gradeShortAnswer, hasMultiFactorAndPattern } from '../shared/scoring';
import {
  buildTenGroupQuestionBreakdown,
  buildTenGroupStandings,
  getRotationMemberIndex,
  getStageInfo,
  getTabletResetVersion,
  getTenGroupArenaDocId,
  mergeTenGroupArenaSubmissions,
  TenGroupArenaPhase,
  TenGroupArenaRoundSubmission,
  TenGroupArenaState,
} from '../shared/tenGroupArena';
import { ClassRoom, Language, Lesson } from '../shared/types';
import { resolveClassroomGroupAvatar } from '../shared/classroomAvatar';
import { Avatar3DRenderer } from './Avatar3DRenderer';
import {
  ShortAnswerBreakdownChips,
  ShortAnswerKeyPills,
} from './ShortAnswerBreakdownView';
import { apiRequestJson, isStaticHostingEnvironment } from '../utils/apiClient';
import { getClassroomRestPollIntervalMs } from '../utils/classroomSyncSchedule';
import {
  CLASSROOM_MUSIC_THEMES,
  classroomMusic,
  ClassroomMusicTheme,
} from '../utils/classroomMusicEngine';
import { isLessonAssignedToClass } from '../utils/firestoreHelpers';
import { buildTenGroupArenaUrl } from '../utils/routing';
import { closeLiveQuizSessionOnCloud } from '../utils/firestoreSync';
import {
  publishTenGroupArenaToCloud,
  subscribeTenGroupArenaSubmissions,
} from '../utils/tenGroupArenaSync';

interface TenGroupArenaHostModalProps {
  initialLesson: Lesson;
  classes: ClassRoom[];
  lessons: Lesson[];
  initialClassId: string;
  hostName: string;
  ownerUid: string | null;
  workspaceId: string;
  shareBaseUrl: string;
  lang: Language;
  onClose: () => void;
}

const DURATION_OPTIONS = [15, 20, 30, 45, 60];
const STAGE_OPTIONS: Array<1 | 3 | 5> = [1, 3, 5];

export function TenGroupArenaHostModal({
  initialLesson,
  classes,
  lessons,
  initialClassId,
  hostName,
  ownerUid,
  workspaceId,
  shareBaseUrl,
  lang,
  onClose,
}: TenGroupArenaHostModalProps) {
  const [selectedClassId, setSelectedClassId] = useState<string>(
    initialClassId || classes[0]?.id || '',
  );
  const [selectedLessonId, setSelectedLessonId] = useState<string>(initialLesson.id);
  const [durationSec, setDurationSec] = useState<number>(25);
  const [stageSize, setStageSize] = useState<1 | 3 | 5>(3);
  const [arena, setArena] = useState<TenGroupArenaState | null>(null);
  const [submissions, setSubmissions] = useState<TenGroupArenaRoundSubmission[]>([]);
  const [remainingSec, setRemainingSec] = useState<number>(25);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [musicTheme, setMusicTheme] = useState<ClassroomMusicTheme>('arcade_spark');
  const [musicVolume, setMusicVolume] = useState<number>(() =>
    Math.round(classroomMusic.getVolume() * 100),
  );
  const [cloudStatus, setCloudStatus] = useState<'idle' | 'syncing' | 'ok' | 'local'>('idle');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const lastBeepSecRef = useRef<number>(-1);
  const lastPublishedKeyRef = useRef<string>('');
  const lastMusicQuestionKeyRef = useRef<string>('');

  const classLessons = useMemo(() => {
    if (!selectedClassId) return lessons;
    const assigned = lessons.filter((l) => isLessonAssignedToClass(l, selectedClassId));
    return assigned.length > 0 ? assigned : lessons;
  }, [lessons, selectedClassId]);

  const activeLesson = useMemo(
    () =>
      lessons.find((l) => l.id === (arena?.lessonId || selectedLessonId)) ??
      initialLesson,
    [lessons, arena?.lessonId, selectedLessonId, initialLesson],
  );

  const selectedClassObj = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId],
  );

  const currentQuestion =
    arena && activeLesson
      ? activeLesson.questions[arena.currentQuestionIndex] ?? null
      : activeLesson.questions[0] ?? null;

  const studentJoinLink = useMemo(
    () =>
      selectedClassId
        ? buildTenGroupArenaUrl(shareBaseUrl, selectedClassId, undefined, workspaceId)
        : shareBaseUrl,
    [shareBaseUrl, selectedClassId, workspaceId],
  );

  const showToast = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3500);
  }, []);

  const publishArenaIfAuthorized = useCallback(
    async (targetArena: TenGroupArenaState, targetLesson: Lesson) => {
      if (!ownerUid) {
        setCloudStatus('local');
        setCloudError(
          lang === 'vi'
            ? 'Chưa có phiên đăng nhập Google Giáo viên nên 10 máy tính bảng chưa thể nhận tín hiệu trực tiếp qua Cloud.'
            : 'Teacher Google sign-in is required to broadcast Arena live to all 10 student tablets.',
        );
        return;
      }
      const publishKey = `${targetArena.arenaId}:${targetArena.updatedAt}:${ownerUid}`;
      setCloudStatus('syncing');
      const cloud = await publishTenGroupArenaToCloud(targetArena, ownerUid, targetLesson);
      if (cloud.ok) {
        lastPublishedKeyRef.current = publishKey;
        setCloudStatus('ok');
        setCloudError(null);
      } else {
        setCloudStatus('local');
        setCloudError(
          cloud.error ||
            (lang === 'vi'
              ? 'Chưa đồng bộ được Đấu trường lên Cloud Firestore.'
              : 'Could not sync Ten-Group Arena to Cloud Firestore.'),
        );
      }
    },
    [lang, ownerUid],
  );

  const syncControl = useCallback(
    async (payload: Record<string, unknown>) => {
      setBusyAction(true);
      try {
        const actionName = String(payload.action || 'open');
        let resolvedArena: TenGroupArenaState | null = null;
        try {
          const res = await apiRequestJson<{
            arena?: TenGroupArenaState;
            submissions?: TenGroupArenaRoundSubmission[];
            error?: string;
          }>(
            '/api/ten-group-arena/control',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            },
            lang,
          );
          if (res.ok && res.data?.arena) {
            resolvedArena = res.data.arena;
            const nextSubs = Array.isArray(res.data.submissions) ? res.data.submissions : [];
            // CRITICAL: NEVER wipe Cloud-synced student submissions with an empty local-store array!
            // Only clear when teacher explicitly clicks "Đặt lại lượt chơi" (`reset_arena`).
            if (actionName === 'reset_arena') {
              setSubmissions(nextSubs);
            } else if (nextSubs.length > 0) {
              setSubmissions((prev) => mergeTenGroupArenaSubmissions(prev, nextSubs));
            }
          }
        } catch {
          // Non-fatal: still publish to Cloud Firestore below using fallback state
        }

        if (!resolvedArena) {
          const nowIso = new Date().toISOString();
          const action = String(payload.action || 'open');
          const clsId = String(payload.classId || selectedClassId);
          const base = arena && arena.classId === clsId ? arena : null;
          const nextResets = { ...(base?.resetVersionByTablet ?? {}) };
          if (action === 'reset_tablet') {
            const tn = Number(payload.tabletNumber);
            if (Number.isFinite(tn) && tn >= 1 && tn <= 10) {
              nextResets[String(tn)] = (nextResets[String(tn)] ?? 0) + 1;
            }
          }
          resolvedArena = {
            arenaId:
              action === 'open' || action === 'reset_arena' || !base
                ? `a10-${clsId}-${Date.now()}`
                : String(payload.arenaId || base.arenaId),
            classId: clsId,
            lessonId: String(payload.lessonId || base?.lessonId || activeLesson.id),
            lessonTitle: String(payload.lessonTitle || base?.lessonTitle || activeLesson.title),
            totalQuestions: Number(
              payload.totalQuestions ?? base?.totalQuestions ?? activeLesson.questions.length,
            ),
            hostName: String(payload.hostName || base?.hostName || hostName),
            workspaceId: String(
              payload.workspaceId || base?.workspaceId || getTenGroupArenaDocId(clsId),
            ),
            phase:
              action === 'close'
                ? 'podium'
                : ((payload.phase as TenGroupArenaPhase) || base?.phase || 'lobby'),
            currentQuestionIndex:
              typeof payload.currentQuestionIndex === 'number'
                ? payload.currentQuestionIndex
                : action === 'open' || action === 'reset_arena'
                ? 0
                : base?.currentQuestionIndex ?? 0,
            stageSize:
              ((payload.stageSize as 1 | 3 | 5) || base?.stageSize || stageSize),
            questionDurationSec: Number(
              payload.questionDurationSec ?? base?.questionDurationSec ?? durationSec,
            ),
            questionStartedAt: String(
              payload.questionStartedAt || base?.questionStartedAt || nowIso,
            ),
            active: action !== 'close',
            resetVersionByTablet: action === 'reset_arena' ? {} : nextResets,
            updatedAt: nowIso,
          };
        }

        const finalArena: TenGroupArenaState = resolvedArena;
        setArena(finalArena);
        const lessonForPublish =
          lessons.find((l) => l.id === finalArena.lessonId) ?? activeLesson;
        await publishArenaIfAuthorized(finalArena, lessonForPublish);
        return finalArena;
      } finally {
        setBusyAction(false);
      }
    },
    [
      activeLesson,
      arena,
      durationSec,
      hostName,
      lang,
      lessons,
      publishArenaIfAuthorized,
      selectedClassId,
      stageSize,
    ],
  );

  // Open arena immediately on mount for the selected class & lesson
  useEffect(() => {
    if (!selectedClassId || !activeLesson) return;
    void syncControl({
      action: 'open',
      classId: selectedClassId,
      lessonId: activeLesson.id,
      lessonTitle: activeLesson.title,
      totalQuestions: activeLesson.questions.length,
      hostName,
      workspaceId: getTenGroupArenaDocId(selectedClassId),
      phase: 'lobby',
      currentQuestionIndex: 0,
      stageSize,
      questionDurationSec: durationSec,
      questionStartedAt: new Date().toISOString(),
    });
    // Only run on initial mount or explicit class/lesson change before playing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClassId, selectedLessonId]);

  // If Teacher Google Auth (ownerUid) resolves right after opening, immediately publish to Cloud
  useEffect(() => {
    if (!ownerUid || !arena || !activeLesson) return;
    const key = `${arena.arenaId}:${arena.updatedAt}:${ownerUid}`;
    if (lastPublishedKeyRef.current === key) return;
    void publishArenaIfAuthorized(arena, activeLesson);
  }, [ownerUid, arena, activeLesson, publishArenaIfAuthorized]);

  // Automatically close any stale Live Presentation for this class when launching 10-Group Arena
  useEffect(() => {
    if (!ownerUid || !selectedClassId) return;
    void closeLiveQuizSessionOnCloud(selectedClassId, ownerUid);
  }, [ownerUid, selectedClassId]);

  const pollArenaSubmissions = useCallback(async () => {
    if (!selectedClassId) return;
    try {
      const res = await apiRequestJson<{
        submissions?: TenGroupArenaRoundSubmission[];
      }>(
        `/api/ten-group-arena?classId=${encodeURIComponent(selectedClassId)}`,
        { method: 'GET' },
        lang,
      );
      if (!res.ok) return;
      const data = res.data ?? {};
      if (Array.isArray(data.submissions) && data.submissions.length > 0) {
        setSubmissions((prev) => mergeTenGroupArenaSubmissions(prev, data.submissions ?? []));
      }
    } catch {
      // Non-fatal
    }
  }, [lang, selectedClassId]);

  const hasStartedPlay = Boolean(arena && arena.phase !== 'lobby');

  // Play-activated real-time Firestore subscription: stays IDLE (0 reads) on lobby screen until Teacher starts play!
  useEffect(() => {
    if (!selectedClassId || !hasStartedPlay) return;
    const unsub = subscribeTenGroupArenaSubmissions(selectedClassId, (cloudSubs) => {
      if (cloudSubs.length > 0) {
        setSubmissions((prev) => mergeTenGroupArenaSubmissions(prev, cloudSubs));
      }
    });
    return () => {
      unsub();
    };
  }, [hasStartedPlay, selectedClassId]);

  // Express-only fallback poll during active play (0 Firestore reads on local Express;
  // on static hosting, onSnapshot above delivers every answer in <200ms for 1 read/answer!).
  useEffect(() => {
    if (isStaticHostingEnvironment()) return;
    if (!selectedClassId || arena?.phase !== 'playing') return;
    let cancelled = false;
    let timerId: number | null = null;
    const scheduleNext = () => {
      if (cancelled) return;
      const delayMs = getClassroomRestPollIntervalMs('arena_teacher_subs') ?? 15_000;
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        if (typeof document === 'undefined' || !document.hidden) {
          void pollArenaSubmissions();
        }
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [arena?.phase, pollArenaSubmissions, selectedClassId]);

  // Express-only instant sync whenever Teacher enters reveal / leaderboard / podium
  useEffect(() => {
    if (isStaticHostingEnvironment()) return;
    if (
      arena?.phase === 'round_reveal' ||
      arena?.phase === 'round_leaderboard' ||
      arena?.phase === 'podium'
    ) {
      void pollArenaSubmissions();
    }
  }, [arena?.phase, pollArenaSubmissions]);

  // Royalty-free focus background music & question-appear crystal chime
  useEffect(() => {
    classroomMusic.setTheme(musicTheme);
  }, [musicTheme]);

  useEffect(() => {
    if (!arena || !soundEnabled || arena.phase !== 'playing') {
      classroomMusic.stop();
      return;
    }
    const qKey = `${arena.arenaId}:${arena.currentQuestionIndex}:${arena.questionStartedAt}`;
    if (lastMusicQuestionKeyRef.current !== qKey) {
      lastMusicQuestionKeyRef.current = qKey;
      classroomMusic.playQuestionAppearCue(true);
    }
    classroomMusic.start(musicTheme, false);
    return () => {
      classroomMusic.stop();
    };
  }, [arena?.arenaId, arena?.currentQuestionIndex, arena?.phase, arena?.questionStartedAt, musicTheme, soundEnabled]);

  useEffect(() => {
    return () => {
      classroomMusic.stop();
    };
  }, []);

  // Synchronized countdown timer + soft musical countdown cue at last 5 seconds
  useEffect(() => {
    if (!arena || arena.phase !== 'playing') {
      setRemainingSec(arena?.questionDurationSec ?? durationSec);
      lastBeepSecRef.current = -1;
      classroomMusic.setUrgent(false);
      return;
    }
    const tick = () => {
      const startedMs = Date.parse(arena.questionStartedAt || '');
      const elapsedSec = Number.isFinite(startedMs)
        ? Math.max(0, (Date.now() - startedMs) / 1000)
        : 0;
      const rem = Math.max(0, Math.ceil(arena.questionDurationSec - elapsedSec));
      setRemainingSec(rem);
      classroomMusic.setUrgent(rem <= 5 && rem > 0);
      if (rem <= 5 && rem > 0 && lastBeepSecRef.current !== rem) {
        lastBeepSecRef.current = rem;
        classroomMusic.playCountdownTick(soundEnabled, rem <= 3);
      } else if (rem === 0 && lastBeepSecRef.current !== 0) {
        lastBeepSecRef.current = 0;
        classroomMusic.stop();
        classroomMusic.playRevealChime(soundEnabled);
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [arena?.arenaId, arena?.phase, arena?.questionStartedAt, arena?.questionDurationSec, durationSec, soundEnabled]);

  const breakdown = useMemo(() => {
    if (!arena) return null;
    return buildTenGroupQuestionBreakdown(currentQuestion, arena, submissions);
  }, [arena, currentQuestion, submissions]);

  const standings = useMemo(() => {
    if (!arena || !activeLesson) return [];
    return buildTenGroupStandings(arena, activeLesson, submissions, arena.currentQuestionIndex);
  }, [arena, activeLesson, submissions]);

  const updatePhase = useCallback(
    async (
      phase: TenGroupArenaPhase,
      questionIndex?: number,
      extra?: { stageSize?: 1 | 3 | 5; questionDurationSec?: number },
    ) => {
      if (!arena) return;
      const nextIdx =
        typeof questionIndex === 'number' ? questionIndex : arena.currentQuestionIndex;
      await syncControl({
        action: 'update',
        classId: arena.classId,
        arenaId: arena.arenaId,
        lessonId: arena.lessonId,
        lessonTitle: arena.lessonTitle,
        totalQuestions: arena.totalQuestions,
        hostName,
        workspaceId: arena.workspaceId,
        phase,
        currentQuestionIndex: nextIdx,
        stageSize: extra?.stageSize ?? stageSize,
        questionDurationSec: extra?.questionDurationSec ?? durationSec,
        questionStartedAt: phase === 'playing' ? new Date().toISOString() : arena.questionStartedAt,
      });
      if (phase === 'round_reveal') classroomMusic.playRevealChime(soundEnabled);
      if (phase === 'round_leaderboard' || phase === 'podium') {
        classroomMusic.playLeaderboardFanfare(soundEnabled);
      }
    },
    [arena, durationSec, hostName, soundEnabled, stageSize, syncControl],
  );

  const handleAdvanceStep = useCallback(() => {
    if (!arena || busyAction) return;
    if (arena.phase === 'lobby') {
      void updatePhase('playing', 0);
    } else if (arena.phase === 'playing') {
      void updatePhase('round_reveal', arena.currentQuestionIndex);
    } else if (arena.phase === 'round_reveal') {
      void updatePhase('round_leaderboard', arena.currentQuestionIndex);
    } else if (arena.phase === 'round_leaderboard') {
      if (arena.currentQuestionIndex + 1 < arena.totalQuestions) {
        void updatePhase('playing', arena.currentQuestionIndex + 1);
      } else {
        void updatePhase('podium', arena.currentQuestionIndex);
      }
    }
  }, [arena, busyAction, updatePhase]);

  // Keyboard shortcuts (Space / ArrowRight)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.code === 'ArrowRight' || e.code === 'Space') {
        e.preventDefault();
        handleAdvanceStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleAdvanceStep]);

  const handleResetSingleTablet = async (tabletNumber: number) => {
    if (!arena) return;
    const updated = await syncControl({
      action: 'reset_tablet',
      classId: arena.classId,
      tabletNumber,
    });
    if (updated) {
      showToast(
        lang === 'vi'
          ? `Đã đặt lại lượt chơi cho Máy ${String(tabletNumber).padStart(2, '0')} (không xóa lịch sử bài làm cũ!).`
          : `Reset turn for Tablet ${String(tabletNumber).padStart(2, '0')} (existing history preserved!).`,
      );
    }
  };

  const handleResetWholeArena = async () => {
    if (!arena) return;
    const updated = await syncControl({
      action: 'reset_arena',
      classId: arena.classId,
      lessonId: activeLesson.id,
      lessonTitle: activeLesson.title,
      totalQuestions: activeLesson.questions.length,
      hostName,
      stageSize,
      questionDurationSec: durationSec,
    });
    if (updated) {
      setSubmissions([]);
      showToast(
        lang === 'vi'
          ? 'Đã mở lượt Đấu trường mới cho cả 10 máy — lịch sử bài làm cũ vẫn nguyên vẹn!'
          : 'Started a fresh Arena run — all previous classroom history stays intact!',
      );
    }
  };

  const handleCloseArena = async () => {
    if (arena) {
      await syncControl({
        action: 'close',
        classId: arena.classId,
        arenaId: arena.arenaId,
        lessonId: arena.lessonId,
      });
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    onClose();
  };

  const handleCopyStudentLink = async () => {
    try {
      await navigator.clipboard.writeText(studentJoinLink);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToast(studentJoinLink);
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && modalRef.current) {
      void modalRef.current
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => undefined);
    } else if (document.fullscreenElement) {
      void document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => undefined);
    }
  };

  const stageInfo = arena
    ? getStageInfo(arena.currentQuestionIndex, arena.totalQuestions, arena.stageSize)
    : null;
  const rotationMember = arena
    ? getRotationMemberIndex(arena.currentQuestionIndex, 4)
    : 1;
  const currentComp = currentQuestion ? getCompetencyById(currentQuestion.competencyId) : null;
  const currentDomain = currentQuestion ? getDomainByCompetencyId(currentQuestion.competencyId) : null;
  const isTimeUp = arena?.phase === 'playing' && remainingSec <= 0;

  return (
    <div
      ref={modalRef}
      className="fixed inset-0 z-50 flex flex-col bg-slate-50 text-slate-900 overflow-y-auto"
    >
      {/* Top Control Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm">
            <Radio className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-black text-teal-800 uppercase">
                {lang === 'vi' ? 'Đấu Trường 10 Máy Tính Bảng (10 Nhóm)' : '10-Tablet Classroom Arena'}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  cloudStatus === 'ok'
                    ? 'bg-emerald-100 text-emerald-700'
                    : cloudStatus === 'syncing'
                    ? 'bg-sky-100 text-sky-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {cloudStatus === 'ok'
                  ? 'Cloud Live'
                  : cloudStatus === 'syncing'
                  ? 'Đang đồng bộ...'
                  : 'Chế độ cục bộ'}
              </span>
            </div>
            <h2 className="truncate text-base sm:text-lg font-extrabold text-slate-900">
              {selectedClassObj?.name || selectedClassId} · {activeLesson.title}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyStudentLink()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-extrabold text-teal-800 hover:bg-teal-100"
          >
            {copiedLink ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copiedLink
              ? lang === 'vi'
                ? 'Đã chép link 10 nhóm!'
                : 'Copied link!'
              : lang === 'vi'
              ? 'Chép link vào nhanh 10 nhóm'
              : 'Copy 10-Group Join Link'}
          </button>

          <button
            type="button"
            onClick={() => void handleResetWholeArena()}
            disabled={busyAction}
            title="Đặt lại lượt chơi mới mà không xóa lịch sử bài làm cũ"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-800 hover:bg-amber-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {lang === 'vi' ? 'Đặt lại lượt chơi' : 'Reset Arena'}
          </button>

          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1">
            <Music className="h-3.5 w-3.5 text-teal-600 shrink-0" />
            <select
              value={musicTheme}
              onChange={(e) => setMusicTheme(e.target.value as ClassroomMusicTheme)}
              aria-label={lang === 'vi' ? 'Chọn nhạc nền không bản quyền' : 'Select royalty-free focus music'}
              className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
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
                if (!soundEnabled && v > 0) setSoundEnabled(true);
              }}
              aria-label={lang === 'vi' ? 'Âm lượng nhạc nền' : 'Music volume'}
              title={`${lang === 'vi' ? 'Âm lượng' : 'Volume'}: ${musicVolume}%`}
              className="w-14 sm:w-16 accent-teal-600 cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100 cursor-pointer"
            title={soundEnabled ? 'Tắt nhạc & âm thanh' : 'Bật nhạc & âm thanh'}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-teal-600" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100"
            title="Toàn màn hình"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => void handleCloseArena()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-rose-700"
          >
            <X className="h-4 w-4" />
            {lang === 'vi' ? 'Đóng' : 'Close'}
          </button>
        </div>
      </header>

      {/* Cloud Live warning banner */}
      {cloudError && (
        <div className="mx-auto mt-3 max-w-4xl px-4">
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs sm:text-sm font-bold text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>⚠️ {cloudError}</span>
            {ownerUid && arena && (
              <button
                type="button"
                onClick={() => void publishArenaIfAuthorized(arena, activeLesson)}
                className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-extrabold text-white hover:bg-amber-700"
              >
                {lang === 'vi' ? 'Đồng bộ lại ngay' : 'Retry Cloud Sync'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Notice toast */}
      {notice && (
        <div className="mx-auto mt-3 max-w-4xl px-4">
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs sm:text-sm font-bold text-teal-900 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0" />
            <span>{notice}</span>
          </div>
        </div>
      )}

      {/* Main Layout: Stage (Left 8 cols) + Live 10-Tablet Monitor & Per-Tablet Reset (Right 4 cols) */}
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT STAGE */}
        <section className="lg:col-span-8 space-y-4">
          {/* LOBBY VIEW */}
          {(!arena || arena.phase === 'lobby') && (
            <div className="rounded-3xl border-2 border-teal-200 bg-white p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-extrabold text-teal-800">
                    <Sparkles className="h-3.5 w-3.5" />
                    {lang === 'vi' ? 'THIẾT LẬP CHẶNG CHƠI – HỌC 10 NHÓM' : '10-GROUP PLAY & LEARN SETUP'}
                  </span>
                  <h3 className="mt-2 text-2xl sm:text-3xl font-black text-slate-900">
                    {activeLesson.title}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {lang === 'vi'
                      ? 'Chế độ Đấu trường hoạt động hoàn toàn cô lập — không ghi đè điểm bài tập tự chủ hay lịch sử lớp học cũ.'
                      : 'Arena mode runs strictly isolated — never overwrites self-paced classroom grades or existing history.'}
                  </p>
                </div>
              </div>

              {/* Read-only Class & Lesson Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                    {lang === 'vi' ? 'Lớp học thật (chỉ đọc)' : 'Class (read-only)'}
                  </label>
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900"
                  >
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.id})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                    {lang === 'vi' ? 'Bài học có sẵn của lớp' : 'Assigned Class Lesson'}
                  </label>
                  <select
                    value={selectedLessonId}
                    onChange={(e) => setSelectedLessonId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-900"
                  >
                    {classLessons.map((les) => (
                      <option key={les.id} value={les.id}>
                        {les.title} ({les.questions.length} câu)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Stage size & Countdown timer */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                    {lang === 'vi' ? 'Độ dài mỗi chặng ngắn' : 'Short Stage Length'}
                  </label>
                  <div className="flex gap-2">
                    {STAGE_OPTIONS.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          setStageSize(sz);
                          if (arena) void updatePhase('lobby', 0, { stageSize: sz });
                        }}
                        className={`flex-1 rounded-xl py-2.5 text-xs font-extrabold border transition ${
                          stageSize === sz
                            ? 'border-teal-600 bg-teal-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {sz} {lang === 'vi' ? 'câu/chặng' : 'Q/stage'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                    {lang === 'vi' ? 'Thời gian đếm ngược mỗi câu' : 'Countdown per Question'}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {DURATION_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          setDurationSec(sec);
                          if (arena) void updatePhase('lobby', 0, { questionDurationSec: sec });
                        }}
                        className={`rounded-xl px-3 py-2.5 text-xs font-extrabold border transition ${
                          durationSec === sec
                            ? 'border-teal-600 bg-teal-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Start button */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  {lang === 'vi'
                    ? `Gợi ý: Học sinh mở tab "10 Nhóm · Chơi & Học" hoặc link khóa theo lớp/máy (${activeLesson.questions.length} câu hỏi).`
                    : `Students open the "10-Group Arena" tab or locked class/tablet link (${activeLesson.questions.length} questions).`}
                </p>
                <button
                  type="button"
                  disabled={busyAction || !arena}
                  onClick={() => void updatePhase('playing', 0)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-teal-600 px-6 py-3.5 text-base font-black text-white shadow-md hover:bg-teal-700 disabled:opacity-50"
                >
                  <Play className="h-5 w-5" />
                  {lang === 'vi' ? 'Bắt đầu Câu 1 ngay!' : 'Start Question 1!'}
                </button>
              </div>
            </div>
          )}

          {/* PLAYING & REVEAL PROJECTOR VIEW */}
          {arena && (arena.phase === 'playing' || arena.phase === 'round_reveal') && currentQuestion && (
            <div className="rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-sm space-y-5">
              {/* Top question bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {stageInfo && (
                    <span className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-black text-white">
                      {lang === 'vi'
                        ? `Chặng ${stageInfo.stageNumber}/${stageInfo.totalStages} · Câu ${arena.currentQuestionIndex + 1}/${arena.totalQuestions}`
                        : `Stage ${stageInfo.stageNumber}/${stageInfo.totalStages} · Q${arena.currentQuestionIndex + 1}/${arena.totalQuestions}`}
                    </span>
                  )}
                  {currentDomain && currentComp && (
                    <span className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-extrabold text-teal-800">
                      NL {currentComp.id} · {lang === 'vi' ? currentDomain.nameVi : currentDomain.nameEn}
                    </span>
                  )}
                  <span className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-extrabold text-sky-800 inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {lang === 'vi' ? `Luân phiên: TV #${rotationMember}` : `Rotate: Member #${rotationMember}`}
                  </span>
                </div>

                {arena.phase === 'playing' && (
                  <div
                    className={`inline-flex items-center gap-2 rounded-2xl px-5 py-2 text-2xl font-black tabular-nums ${
                      isTimeUp
                        ? 'bg-rose-600 text-white'
                        : remainingSec <= 5
                        ? 'bg-rose-100 text-rose-700 animate-pulse border border-rose-300'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    }`}
                  >
                    <Clock className="h-6 w-6" />
                    {isTimeUp ? (lang === 'vi' ? '0s · DỪNG TAY!' : '0s · STOP!') : `${remainingSec}s`}
                  </div>
                )}
              </div>

              {isTimeUp && (
                <div className="rounded-2xl border-2 border-rose-400 bg-rose-50 px-5 py-3 flex items-center justify-between gap-3 text-rose-800">
                  <div className="flex items-center gap-2 font-black text-base sm:text-lg">
                    <Hand className="h-6 w-6 text-rose-600" />
                    {lang === 'vi'
                      ? 'HẾT GIỜ — CẢ 10 NHÓM DỪNG TAY NGAY!'
                      : 'TIME UP — HANDS OFF ALL 10 TABLETS!'}
                  </div>
                  <button
                    type="button"
                    onClick={() => void updatePhase('round_reveal', arena.currentQuestionIndex)}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700"
                  >
                    {lang === 'vi' ? 'Chốt & Mở đáp án' : 'Reveal Answer'}
                  </button>
                </div>
              )}

              {/* Big Question Prompt */}
              <div className="space-y-3">
                <h3 className="text-xl sm:text-3xl font-black leading-snug text-slate-900">
                  {currentQuestion.questionText}
                </h3>
              </div>

              {/* Options Preview (during playing: answers hidden; during round_reveal: highlight correct + bar chart!) */}
              {arena.phase === 'playing' && currentQuestion.options && currentQuestion.options.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {currentQuestion.options.map((opt, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 flex items-center gap-3"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-xs font-black text-white">
                        {currentQuestion.type === 'true_false_multi'
                          ? String.fromCharCode(97 + idx)
                          : String.fromCharCode(65 + idx)}
                      </span>
                      <span className="text-sm sm:text-base font-bold text-slate-800">{opt}</span>
                    </div>
                  ))}
                </div>
              )}

              {arena.phase === 'round_reveal' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 space-y-1.5">
                    <div className="text-xs font-black uppercase tracking-wider text-emerald-700">
                      {lang === 'vi' ? 'Đáp án chuẩn Công dân Số' : 'Official Answer'}
                    </div>
                    <div className="text-xl font-black text-emerald-950">
                      {currentQuestion.correctAnswer}
                    </div>
                    {currentQuestion.correctAnswer && (
                      <ShortAnswerKeyPills
                        correctPattern={currentQuestion.correctAnswer}
                        lang={lang}
                        variant="projector"
                      />
                    )}
                    {currentQuestion.explanation && (
                      <p className="text-sm text-emerald-900 leading-relaxed">
                        {currentQuestion.explanation}
                      </p>
                    )}
                  </div>

                  {/* Option distribution chart */}
                  {breakdown && breakdown.optionStats.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        {lang === 'vi'
                          ? `Thống kê lựa chọn (${breakdown.correctCount}/${breakdown.totalAnswered} máy đúng · ${breakdown.accuracyPercent}%)`
                          : `Response Distribution (${breakdown.correctCount}/${breakdown.totalAnswered} correct · ${breakdown.accuracyPercent}%)`}
                      </p>
                      <div className="space-y-2">
                        {breakdown.optionStats.map((st) => (
                          <div key={st.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span
                                className={
                                  st.isCorrectOption ? 'text-emerald-700 font-black' : 'text-slate-700'
                                }
                              >
                                {st.label}. {st.optionText} {st.isCorrectOption ? '✓' : ''}
                              </span>
                              <span className="tabular-nums text-slate-600">
                                {st.count} ({st.percent}%)
                              </span>
                            </div>
                            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  st.isCorrectOption ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                                style={{ width: `${Math.max(4, st.percent)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Per-group answer results (visible for ALL question types: fill_blank, short_answer, MC, TF!) */}
                  {breakdown && breakdown.totalAnswered > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        {lang === 'vi'
                          ? `Kết quả các nhóm ở câu này (${breakdown.correctCount}/${breakdown.totalAnswered} đạt điểm)`
                          : `Group Results for This Question (${breakdown.correctCount}/${breakdown.totalAnswered} scored)`}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {breakdown.tabletSlots
                          .filter((slot) => slot.answered)
                          .sort((a, b) => {
                            if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
                            return a.elapsedMs - b.elapsedMs;
                          })
                          .map((slot) => {
                            const isMultiKey =
                              (currentQuestion.type === 'short_answer' ||
                                currentQuestion.type === 'fill_blank') &&
                              Boolean(currentQuestion.correctAnswer) &&
                              hasMultiFactorAndPattern(currentQuestion.correctAnswer ?? '');
                            const multiGrade =
                              isMultiKey && currentQuestion.correctAnswer
                                ? gradeShortAnswer(slot.userAnswer, currentQuestion.correctAnswer, 100)
                                : null;
                            const isPartial = multiGrade
                              ? multiGrade.status === 'partial'
                              : Boolean(slot.isCorrect) && slot.totalPoints > 0 && slot.totalPoints < 100;

                            return (
                              <div
                                key={slot.tabletNumber}
                                className={`rounded-xl border px-3 py-2 text-xs space-y-1.5 ${
                                  isPartial
                                    ? 'border-amber-300 bg-amber-50/80 text-amber-950'
                                    : slot.isCorrect
                                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                                      : 'border-rose-200 bg-rose-50/70 text-rose-950'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-extrabold truncate">
                                      {lang === 'vi'
                                        ? `Máy ${String(slot.tabletNumber).padStart(2, '0')}`
                                        : `Tab ${String(slot.tabletNumber).padStart(2, '0')}`}
                                      {slot.groupName ? ` · ${slot.groupName}` : ''}
                                    </p>
                                    <p className="text-[11px] opacity-85 truncate">
                                      “{slot.userAnswer}” · {(slot.elapsedMs / 1000).toFixed(1)}s
                                    </p>
                                  </div>
                                  <span
                                    className={`shrink-0 font-mono font-black px-2 py-0.5 rounded-lg ${
                                      isPartial
                                        ? 'bg-amber-500 text-white'
                                        : slot.isCorrect
                                          ? 'bg-emerald-600 text-white'
                                          : 'bg-rose-600 text-white'
                                    }`}
                                  >
                                    {multiGrade
                                      ? `${multiGrade.matchedCount}/${multiGrade.totalCount} · +${slot.totalPoints}đ`
                                      : slot.isCorrect
                                        ? `+${slot.totalPoints}đ`
                                        : '0đ'}
                                  </span>
                                </div>
                                {multiGrade && multiGrade.status !== 'full' && (
                                  <ShortAnswerBreakdownChips
                                    matchedKeywords={multiGrade.matchedKeywords}
                                    missingKeywords={multiGrade.missingKeywords}
                                    matchedCount={multiGrade.matchedCount}
                                    totalCount={multiGrade.totalCount}
                                    lang={lang}
                                    compact
                                  />
                                )}
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Bottom primary action bar */}
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-extrabold text-slate-700">
                  {lang === 'vi'
                    ? `Đã nộp: ${breakdown?.totalAnswered ?? 0}/10 máy tính bảng`
                    : `Submitted: ${breakdown?.totalAnswered ?? 0}/10 tablets`}
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleAdvanceStep}
                  className="inline-flex items-center gap-2 rounded-2xl bg-teal-600 px-6 py-3 text-sm sm:text-base font-black text-white shadow hover:bg-teal-700 disabled:opacity-50"
                >
                  {arena.phase === 'playing'
                    ? lang === 'vi'
                      ? 'Chốt câu & Mở đáp án'
                      : 'Lock & Reveal Answer'
                    : lang === 'vi'
                    ? 'Xem Bảng Xếp Hạng 10 Nhóm'
                    : 'Show 10-Group Leaderboard'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* ROUND LEADERBOARD VIEW */}
          {arena && arena.phase === 'round_leaderboard' && (
            <div className="rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Trophy className="h-7 w-7 text-amber-500" />
                  <div>
                    <h3 className="text-2xl font-black text-slate-900">
                      {lang === 'vi' ? 'Bảng Xếp Hạng 10 Nhóm' : '10-Group Live Leaderboard'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {lang === 'vi'
                        ? `Sau câu ${arena.currentQuestionIndex + 1}/${arena.totalQuestions} · Điểm tích lũy + Thưởng tốc độ + Biến động hạng`
                        : `After Q${arena.currentQuestionIndex + 1}/${arena.totalQuestions} · Total + Speed Bonus + Rank Delta`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleAdvanceStep}
                  className="inline-flex items-center gap-2 rounded-2xl bg-teal-600 px-5 py-3 text-sm font-black text-white shadow hover:bg-teal-700"
                >
                  {arena.currentQuestionIndex + 1 < arena.totalQuestions
                    ? lang === 'vi'
                      ? `Qua Câu ${arena.currentQuestionIndex + 2}`
                      : `Next Question (${arena.currentQuestionIndex + 2})`
                    : lang === 'vi'
                    ? 'Mở Bục Vinh Danh Top 3'
                    : 'Open Top 3 Podium'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                {standings.map((row) => (
                  <div
                    key={row.tabletNumber}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3"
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
                        config={resolveClassroomGroupAvatar(
                          arena.classId || selectedClassId || 'DEFAULT',
                          row.tabletNumber,
                        )}
                        size="sm"
                        className="shrink-0"
                        label={`Máy ${row.tabletNumber} · ${row.groupName}`}
                      />
                      <div className="min-w-0">
                        <div className="truncate font-extrabold text-base text-slate-900">
                          {lang === 'vi'
                            ? `Máy ${String(row.tabletNumber).padStart(2, '0')}`
                            : `Tab ${String(row.tabletNumber).padStart(2, '0')}`}{' '}
                          · {row.groupName}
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
                          className={`inline-flex items-center gap-0.5 rounded-full px-2.5 py-1 text-xs font-black ${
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
                        <div className="text-xl font-black text-slate-900 tabular-nums">
                          {row.totalScore}
                        </div>
                        {row.lastQuestionPoints > 0 && (
                          <div className="text-xs font-bold text-emerald-600">
                            +{row.lastQuestionPoints}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {standings.length === 0 && (
                  <p className="py-8 text-center text-sm text-slate-500">
                    {lang === 'vi' ? 'Chưa có nhóm nào nộp bài trong lượt này.' : 'No submissions yet.'}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* PODIUM VIEW */}
          {arena && arena.phase === 'podium' && (
            <div className="rounded-3xl border-2 border-amber-300 bg-white p-6 shadow-sm space-y-6">
              <div className="text-center">
                <Crown className="mx-auto h-14 w-14 text-amber-500" />
                <h3 className="mt-2 text-3xl font-black text-slate-900">
                  {lang === 'vi' ? 'BỤC VINH DANH TOP 3 ĐẤU TRƯỜNG 10 NHÓM!' : 'TOP 3 ARENA PODIUM!'}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  {selectedClassObj?.name || arena.classId} · {arena.lessonTitle}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                {[standings[1], standings[0], standings[2]].map((entry, idx) => {
                  if (!entry) return <div key={idx} className="hidden sm:block" />;
                  const isGold = entry.rank === 1;
                  const isSilver = entry.rank === 2;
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
                      <div className="text-2xl">{isGold ? '🥇' : isSilver ? '🥈' : '🥉'}</div>
                      <Avatar3DRenderer
                        config={resolveClassroomGroupAvatar(
                          arena.classId || selectedClassId || 'DEFAULT',
                          entry.tabletNumber,
                        )}
                        size={isGold ? 'lg' : 'md'}
                        interactive
                        className="my-2"
                        label={`Máy ${entry.tabletNumber} · ${entry.groupName}`}
                      />
                      <div className="text-xs font-extrabold uppercase text-slate-500">
                        {lang === 'vi'
                          ? `Hạng #${entry.rank} · Máy ${String(entry.tabletNumber).padStart(2, '0')}`
                          : `Rank #${entry.rank} · Tab ${String(entry.tabletNumber).padStart(2, '0')}`}
                      </div>
                      <div className="mt-1 truncate text-lg font-black text-slate-900 max-w-full">
                        {entry.groupName}
                      </div>
                      <div className="mt-2 text-2xl font-black text-teal-700 tabular-nums">
                        {entry.totalScore} {lang === 'vi' ? 'điểm' : 'pts'}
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

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void handleResetWholeArena()}
                  className="inline-flex items-center gap-2 rounded-2xl border border-teal-300 bg-teal-50 px-5 py-3 text-sm font-black text-teal-800 hover:bg-teal-100"
                >
                  <RotateCcw className="h-4 w-4" />
                  {lang === 'vi' ? 'Mở lượt mới (giữ nguyên lịch sử cũ)' : 'Play Again (Keep History)'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCloseArena()}
                  className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white hover:bg-slate-800"
                >
                  {lang === 'vi' ? 'Kết thúc & quay lại Cổng Giáo viên' : 'Finish & Return'}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT SIDEBAR: Live 10-Tablet Monitor Grid & Individual Per-Tablet Reset */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Tablet className="h-5 w-5 text-teal-600" />
                <h4 className="font-extrabold text-sm text-slate-900">
                  {lang === 'vi' ? 'Giám sát 10 Máy Tính Bảng' : '10-Tablet Live Monitor'}
                </h4>
              </div>
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-black text-teal-800">
                {breakdown?.totalAnswered ?? 0}/10
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {lang === 'vi'
                ? 'Bấm biểu tượng Đặt lại trên từng máy nếu nhóm đó cần chơi lại lượt này — tuyệt đối không xóa dữ liệu bài làm cũ của lớp.'
                : 'Click Reset on any single tablet to let that group replay without affecting other groups or past classroom records.'}
            </p>

            <div className="grid grid-cols-2 gap-2">
              {Array.from({ length: 10 }, (_, idx) => {
                const tNum = idx + 1;
                const slot = breakdown?.tabletSlots[idx];
                const resetVer = getTabletResetVersion(arena, tNum);
                const showOutcome =
                  arena &&
                  (arena.phase === 'round_reveal' ||
                    arena.phase === 'round_leaderboard' ||
                    arena.phase === 'podium');

                return (
                  <div
                    key={tNum}
                    className={`rounded-2xl border p-2.5 transition ${
                      slot?.answered
                        ? showOutcome
                          ? slot.isCorrect
                            ? 'border-emerald-300 bg-emerald-50'
                            : 'border-rose-300 bg-rose-50'
                          : 'border-teal-300 bg-teal-50'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Avatar3DRenderer
                          config={resolveClassroomGroupAvatar(
                            arena?.classId || selectedClassId || 'DEFAULT',
                            tNum,
                          )}
                          size="xs"
                          className="shrink-0"
                        />
                        <span className="text-xs font-black text-slate-800 truncate">
                          {lang === 'vi' ? `MÁY ${String(tNum).padStart(2, '0')}` : `TAB ${String(tNum).padStart(2, '0')}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction || !arena}
                        onClick={() => void handleResetSingleTablet(tNum)}
                        title={
                          lang === 'vi'
                            ? `Đặt lại riêng lượt chơi của Máy ${String(tNum).padStart(2, '0')}`
                            : `Reset Tablet ${String(tNum).padStart(2, '0')} turn`
                        }
                        className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-amber-700 disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1 truncate text-[11px] font-bold text-slate-700">
                      {slot?.groupName || (lang === 'vi' ? 'Chưa gửi' : 'Waiting')}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] font-extrabold">
                      {slot?.answered ? (
                        showOutcome ? (
                          slot.isCorrect ? (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />+{slot.totalPoints}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-rose-700">
                              <XCircle className="h-3 w-3" />0đ
                            </span>
                          )
                        ) : (
                          <span className="text-teal-700">
                            {lang === 'vi' ? 'Đã khóa ✓' : 'Locked ✓'}
                          </span>
                        )
                      ) : (
                        <span className="text-slate-400">
                          {lang === 'vi' ? 'Đang chờ...' : 'Pending...'}
                        </span>
                      )}
                      {resetVer > 0 && (
                        <span className="rounded bg-amber-200/70 px-1 text-[9px] text-amber-900">
                          v{resetVer + 1}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quick Question Jump (Teacher flexibility) */}
          {arena && activeLesson.questions.length > 1 && (
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                {lang === 'vi' ? 'Điều hướng nhanh câu hỏi' : 'Quick Question Jump'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeLesson.questions.map((q, idx) => (
                  <button
                    key={q.id}
                    type="button"
                    disabled={busyAction}
                    onClick={() => void updatePhase('playing', idx)}
                    className={`h-8 w-8 rounded-xl text-xs font-black transition ${
                      arena.currentQuestionIndex === idx
                        ? 'bg-teal-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-teal-50'
                    }`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}
