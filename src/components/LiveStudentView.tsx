import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Radio,
  Send,
  Sparkles,
  Trophy,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  extractTabletNumberFromGroupId,
  resetClassroomGroupAvatar,
  resolveClassroomGroupAvatar,
  saveClassroomGroupAvatar,
} from '../shared/classroomAvatar';
import { getCompetencyById } from '../shared/competencies';
import {
  buildLiveCumulativeStandings,
  filterSubmissionsForLiveSession,
  getLiveSessionDocId,
} from '../shared/liveSession';
import {
  formatTrueFalseMultiAnswer,
  getTabletSlotKey,
  gradeShortAnswer,
  hasMultiFactorAndPattern,
} from '../shared/scoring';
import {
  AnswerSubmission,
  Language,
  LearnerAvatar3DConfig,
  Lesson,
  LiveQuizSession,
  OfflineQueueItem,
  SessionIdentity,
} from '../shared/types';
import { apiRequestJson } from '../utils/apiClient';
import { classroomMusic } from '../utils/classroomMusicEngine';
import { resolveAntiCheatQuestionStartMs } from '../utils/livePresenterRecovery';
import { Avatar3DRenderer } from './Avatar3DRenderer';
import { ClassroomAvatarPickerModal } from './ClassroomAvatarPickerModal';
import { ShortAnswerBreakdownChips } from './ShortAnswerBreakdownView';

interface LiveStudentViewProps {
  liveSession: LiveQuizSession;
  lesson: Lesson | null;
  session: SessionIdentity;
  liveSubmissions: AnswerSubmission[];
  groupEarnedPoints?: number;
  isOfflineEffective: boolean;
  onOnlineSubmission: (
    submission: AnswerSubmission,
    officialSubmission?: AnswerSubmission | null,
  ) => void;
  onQueueOffline: (item: OfflineQueueItem) => void;
  onGoToHonorBoard: () => void;
  onExitToSelfPaced?: () => void;
  onUpdateSessionAvatar?: (avatar3d: LearnerAvatar3DConfig) => void;
  lang: Language;
}

const OPTION_STYLES = [
  { bg: 'bg-rose-600 hover:bg-rose-700', ring: 'ring-rose-300', shape: '▲', letter: 'A' },
  { bg: 'bg-blue-600 hover:bg-blue-700', ring: 'ring-blue-300', shape: '◆', letter: 'B' },
  { bg: 'bg-amber-500 hover:bg-amber-600', ring: 'ring-amber-300', shape: '●', letter: 'C' },
  { bg: 'bg-emerald-600 hover:bg-emerald-700', ring: 'ring-emerald-300', shape: '■', letter: 'D' },
  { bg: 'bg-indigo-600 hover:bg-indigo-700', ring: 'ring-indigo-300', shape: '★', letter: 'E' },
  { bg: 'bg-teal-600 hover:bg-teal-700', ring: 'ring-teal-300', shape: '⬢', letter: 'F' },
];

interface RecordedQuestionResult {
  questionId: string;
  userAnswer: string;
  isCorrect: boolean;
  basePoints?: number;
  totalPoints: number;
  speedBonus: number;
  feedbackText: string;
  explanation?: string;
  isOfflineQueued?: boolean;
}

export function LiveStudentView({
  liveSession,
  lesson,
  session,
  liveSubmissions,
  groupEarnedPoints = 0,
  isOfflineEffective,
  onOnlineSubmission,
  onQueueOffline,
  onGoToHonorBoard,
  onExitToSelfPaced,
  onUpdateSessionAvatar,
  lang,
}: LiveStudentViewProps) {
  const initialArrivalKey = `${liveSession.sessionId}:${liveSession.currentQuestionIndex}:${liveSession.questionStartedAt || ''}`;
  const [selectedOption, setSelectedOption] = useState('');
  const [tfMultiSelections, setTfMultiSelections] = useState<Array<boolean | null>>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const questionStartMsRef = useRef<number>(
    resolveAntiCheatQuestionStartMs(initialArrivalKey, liveSession.questionStartedAt),
  );
  const timerArrivalKeyRef = useRef<string>(initialArrivalKey);
  const audioCueKeyRef = useRef<string>('');
  const [remainingSec, setRemainingSec] = useState<number>(() => {
    if (liveSession.phase !== 'question') return liveSession.questionDurationSec;
    const elapsedSec = Math.max(0, (Date.now() - questionStartMsRef.current) / 1000);
    return Math.max(0, Math.ceil(liveSession.questionDurationSec - elapsedSec));
  });
  const [localResultsByQ, setLocalResultsByQ] = useState<Record<string, RecordedQuestionResult>>({});

  const [timeDeltaNotice, setTimeDeltaNotice] = useState<{ delta: number; id: number } | null>(null);
  const prevDurationTrackingRef = useRef<{ key: string; duration: number }>({
    key: initialArrivalKey,
    duration: liveSession.questionDurationSec,
  });

  const currentQuestion =
    lesson?.questions[liveSession.currentQuestionIndex] ?? null;
  const currentComp = currentQuestion ? getCompetencyById(currentQuestion.competencyId) : null;

  // Reset input controls ONLY when teacher advances to a new question (NEVER wipe typed answers on +10s / -10s!)
  useEffect(() => {
    setSelectedOption('');
    setTextAnswer('');
    setTimeDeltaNotice(null);
    const stmtCount =
      currentQuestion?.type === 'true_false_multi'
        ? currentQuestion.options?.length ?? 0
        : 0;
    setTfMultiSelections(
      stmtCount > 0 ? new Array<boolean | null>(stmtCount).fill(null) : [],
    );
  }, [
    currentQuestion?.id,
    currentQuestion?.options?.length,
    currentQuestion?.type,
    liveSession.sessionId,
    liveSession.currentQuestionIndex,
    liveSession.questionStartedAt,
  ]);

  // Play question-appear cue once per newly started question (only if time still remains)
  useEffect(() => {
    const arrivalKey = `${liveSession.sessionId}:${liveSession.currentQuestionIndex}:${liveSession.questionStartedAt || ''}`;
    if (timerArrivalKeyRef.current !== arrivalKey) {
      timerArrivalKeyRef.current = arrivalKey;
      questionStartMsRef.current = resolveAntiCheatQuestionStartMs(
        arrivalKey,
        liveSession.questionStartedAt,
      );
    }
    if (liveSession.phase === 'question' && audioCueKeyRef.current !== arrivalKey) {
      audioCueKeyRef.current = arrivalKey;
      const elapsedSec = Math.max(0, (Date.now() - questionStartMsRef.current) / 1000);
      if (elapsedSec < liveSession.questionDurationSec) {
        classroomMusic.playQuestionAppearCue(true);
      }
    }
  }, [
    liveSession.phase,
    liveSession.sessionId,
    liveSession.currentQuestionIndex,
    liveSession.questionDurationSec,
    liveSession.questionStartedAt,
  ]);

  // Detect live +10s / -10s adjustments pushed by Teacher for the SAME active question and flash a clear student notice
  useEffect(() => {
    const arrivalKey = `${liveSession.sessionId}:${liveSession.currentQuestionIndex}:${liveSession.questionStartedAt || ''}`;
    const prev = prevDurationTrackingRef.current;
    if (prev.key !== arrivalKey) {
      prevDurationTrackingRef.current = {
        key: arrivalKey,
        duration: liveSession.questionDurationSec,
      };
      return;
    }
    if (
      liveSession.phase === 'question' &&
      liveSession.questionDurationSec !== prev.duration
    ) {
      const delta = liveSession.questionDurationSec - prev.duration;
      prevDurationTrackingRef.current = {
        key: arrivalKey,
        duration: liveSession.questionDurationSec,
      };
      const noticeId = Date.now();
      setTimeDeltaNotice({ delta, id: noticeId });
      const clearTimer = window.setTimeout(() => {
        setTimeDeltaNotice((cur) => (cur?.id === noticeId ? null : cur));
      }, 3500);
      return () => window.clearTimeout(clearTimer);
    }
  }, [
    liveSession.sessionId,
    liveSession.currentQuestionIndex,
    liveSession.phase,
    liveSession.questionDurationSec,
    liveSession.questionStartedAt,
  ]);

  // Synchronized anti-F5 countdown clock matching Teacher Projector (reacts immediately to +10s / -10s!)
  useEffect(() => {
    if (liveSession.phase !== 'question') return;
    const arrivalKey = `${liveSession.sessionId}:${liveSession.currentQuestionIndex}:${liveSession.questionStartedAt || ''}`;
    if (timerArrivalKeyRef.current !== arrivalKey) {
      timerArrivalKeyRef.current = arrivalKey;
      questionStartMsRef.current = resolveAntiCheatQuestionStartMs(
        arrivalKey,
        liveSession.questionStartedAt,
      );
    }
    const tick = () => {
      const elapsedSec = Math.max(0, (Date.now() - questionStartMsRef.current) / 1000);
      setRemainingSec(Math.max(0, Math.ceil(liveSession.questionDurationSec - elapsedSec)));
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [
    liveSession.sessionId,
    liveSession.currentQuestionIndex,
    liveSession.phase,
    liveSession.questionDurationSec,
    liveSession.questionStartedAt,
  ]);

  // Clear locally cached live results whenever a brand-new Live Presentation session starts
  useEffect(() => {
    setLocalResultsByQ({});
  }, [liveSession.sessionId]);

  const myTabletSlot = getTabletSlotKey(session.tabletNumber, session.groupId);

  // Strictly scope to THIS live presentation sessionId so prior Self-Paced answers NEVER lock out the student!
  const sessionLiveSubs = useMemo(
    () => filterSubmissionsForLiveSession(liveSubmissions, liveSession.sessionId),
    [liveSession.sessionId, liveSubmissions],
  );

  // Merge cloud/server submissions with any locally recorded submission for this tablet slot
  const myCurrentCloudSub = useMemo(() => {
    if (!currentQuestion) return null;
    return (
      sessionLiveSubs.find(
        (s) =>
          getTabletSlotKey(s.tabletNumber, s.groupId) === myTabletSlot &&
          s.lessonId === liveSession.lessonId &&
          s.questionId === currentQuestion.id,
      ) ?? null
    );
  }, [currentQuestion, liveSession.lessonId, myTabletSlot, sessionLiveSubs]);

  const myCurrentResult: RecordedQuestionResult | null = useMemo(() => {
    if (!currentQuestion) return null;
    if (myCurrentCloudSub) {
      return {
        questionId: currentQuestion.id,
        userAnswer: myCurrentCloudSub.userAnswer,
        isCorrect: myCurrentCloudSub.isCorrect,
        basePoints: myCurrentCloudSub.basePoints,
        totalPoints: myCurrentCloudSub.totalPoints,
        speedBonus: myCurrentCloudSub.speedBonus,
        feedbackText: myCurrentCloudSub.feedbackText,
        explanation: myCurrentCloudSub.explanation,
      };
    }
    return localResultsByQ[currentQuestion.id] ?? null;
  }, [currentQuestion, localResultsByQ, myCurrentCloudSub]);

  const standings = useMemo(() => {
    const computed = buildLiveCumulativeStandings(
      lesson,
      sessionLiveSubs,
      session.classId,
      liveSession.phase === 'finished'
        ? Math.max(0, (lesson?.questions.length ?? 1) - 1)
        : liveSession.currentQuestionIndex,
    );
    const embedded = liveSession.standingsSummary;
    if (Array.isArray(embedded) && embedded.length > 0) {
      // Teacher embeds the authoritative Top-10 standings directly in LIVE-{CLASS} (0 extra reads for 10 tablets!)
      return embedded.map((row) => ({
        ...row,
        accuracyPercent:
          row.answeredCount > 0 ? Math.round((row.correctCount / row.answeredCount) * 100) : 0,
        avgElapsedMs: 0,
      }));
    }
    return computed;
  }, [
    lesson,
    liveSession.currentQuestionIndex,
    liveSession.phase,
    liveSession.standingsSummary,
    session.classId,
    sessionLiveSubs,
  ]);

  const myStanding = useMemo(
    () =>
      standings.find((r) => getTabletSlotKey(r.tabletNumber, r.groupId) === myTabletSlot) ?? null,
    [myTabletSlot, standings],
  );

  // During `question` phase, show cumulative rank & score from completed questions (0..currentQuestionIndex-1)
  // so students ALWAYS see their live rank mid-question WITHOUT spoiling the hidden current question!
  const priorQuestionStandings = useMemo(() => {
    if (liveSession.phase !== 'question' || liveSession.currentQuestionIndex <= 0) {
      return [];
    }
    if (Array.isArray(liveSession.standingsSummary) && liveSession.standingsSummary.length > 0) {
      return liveSession.standingsSummary.map((row) => ({
        ...row,
        accuracyPercent:
          row.answeredCount > 0 ? Math.round((row.correctCount / row.answeredCount) * 100) : 0,
        avgElapsedMs: 0,
      }));
    }
    return buildLiveCumulativeStandings(
      lesson,
      sessionLiveSubs,
      session.classId,
      liveSession.currentQuestionIndex - 1,
    );
  }, [
    lesson,
    liveSession.currentQuestionIndex,
    liveSession.phase,
    liveSession.standingsSummary,
    session.classId,
    sessionLiveSubs,
  ]);

  const activeStandings =
    liveSession.phase === 'question' ? priorQuestionStandings : standings;
  const activeMyStanding = useMemo(
    () =>
      activeStandings.find((r) => getTabletSlotKey(r.tabletNumber, r.groupId) === myTabletSlot) ??
      null,
    [activeStandings, myTabletSlot],
  );

  const submitAnswerValue = async (answerValue: string) => {
    if (!lesson || !currentQuestion || submitting || myCurrentResult) return;
    if (liveSession.phase !== 'question') return;
    const arrivalKey = `${liveSession.sessionId}:${liveSession.currentQuestionIndex}:${liveSession.questionStartedAt || ''}`;
    const verifiedStartMs = resolveAntiCheatQuestionStartMs(
      arrivalKey,
      liveSession.questionStartedAt,
    );
    questionStartMsRef.current = verifiedStartMs;
    if ((Date.now() - verifiedStartMs) / 1000 >= liveSession.questionDurationSec + 3) {
      setRemainingSec(0);
      return;
    }
    const clean = answerValue.trim();
    if (!clean) return;
    setSubmitting(true);
    const elapsedMs = Math.max(500, Date.now() - verifiedStartMs);

    if (isOfflineEffective) {
      const queued: OfflineQueueItem = {
        localId: `off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        classId: session.classId,
        groupId: session.groupId,
        tabletNumber: session.tabletNumber,
        groupName: session.groupName,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        questionId: currentQuestion.id,
        competencyId: currentQuestion.competencyId,
        competencyIds: currentQuestion.competencyIds,
        userAnswer: clean,
        elapsedMs,
        submittedAt: new Date().toISOString(),
      };
      onQueueOffline(queued);
      setLocalResultsByQ((prev) => ({
        ...prev,
        [currentQuestion.id]: {
          questionId: currentQuestion.id,
          userAnswer: clean,
          isCorrect: false,
          totalPoints: 0,
          speedBonus: 0,
          feedbackText: 'Đã lưu tạm ngoại tuyến, sẽ tự đồng bộ khi có mạng!',
          isOfflineQueued: true,
        },
      }));
      setSubmitting(false);
      return;
    }

    try {
      const submitBody = JSON.stringify({
        classId: session.classId,
        tabletNumber: session.tabletNumber,
        groupName: session.groupName,
        lessonId: lesson.id,
        questionId: currentQuestion.id,
        userAnswer: clean,
        elapsedMs,
        lang,
        liveSessionId: liveSession.sessionId,
        liveSessionDocId: getLiveSessionDocId(session.classId),
        liveWorkspaceId: liveSession.workspaceId,
      });
      let res = await apiRequestJson<{
        submission?: AnswerSubmission;
        officialSubmission?: AnswerSubmission | null;
        error?: string;
      }>(
        '/api/quiz/submit',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: submitBody,
        },
        lang,
      );
      if (!res.fromStaticFallback && res.status === 404) {
        const { handleLocalApi } = await import('../utils/localStoreApi');
        const local = await handleLocalApi('/api/quiz/submit', {
          method: 'POST',
          body: submitBody,
        });
        res = {
          ok: local.ok,
          status: local.status,
          data: local.data as {
            submission?: AnswerSubmission;
            officialSubmission?: AnswerSubmission | null;
            error?: string;
          },
          fromStaticFallback: true,
        };
      }
      if (res.ok && res.data?.submission) {
        const sub = res.data.submission;
        setLocalResultsByQ((prev) => ({
          ...prev,
          [currentQuestion.id]: {
            questionId: currentQuestion.id,
            userAnswer: sub.userAnswer,
            isCorrect: sub.isCorrect,
            basePoints: sub.basePoints,
            totalPoints: sub.totalPoints,
            speedBonus: sub.speedBonus,
            feedbackText: sub.feedbackText,
            explanation: sub.explanation,
          },
        }));
        onOnlineSubmission(sub, res.data.officialSubmission ?? null);
      } else {
        throw new Error(res.data?.error || 'Submit failed');
      }
    } catch {
      const queued: OfflineQueueItem = {
        localId: `off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        classId: session.classId,
        groupId: session.groupId,
        tabletNumber: session.tabletNumber,
        groupName: session.groupName,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        questionId: currentQuestion.id,
        competencyId: currentQuestion.competencyId,
        competencyIds: currentQuestion.competencyIds,
        userAnswer: clean,
        elapsedMs,
        submittedAt: new Date().toISOString(),
      };
      onQueueOffline(queued);
      setLocalResultsByQ((prev) => ({
        ...prev,
        [currentQuestion.id]: {
          questionId: currentQuestion.id,
          userAnswer: clean,
          isCorrect: false,
          totalPoints: 0,
          speedBonus: 0,
          feedbackText:
            lang === 'vi'
              ? 'Mạng chập chờn — đã lưu tạm đáp án của nhóm để tự đồng bộ!'
              : 'Network hiccup — answer safely queued for auto-sync!',
          isOfflineQueued: true,
        },
      }));
    } finally {
      setSubmitting(false);
    }
  };

  const timerPercent =
    liveSession.questionDurationSec > 0
      ? Math.max(0, Math.min(100, (remainingSec / liveSession.questionDurationSec) * 100))
      : 0;
  const isTimeUp = liveSession.phase === 'question' && remainingSec <= 0;

  const myTeamAvatar = resolveClassroomGroupAvatar(
    session.classId,
    session.tabletNumber,
    session.avatar3d,
  );
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);

  return (
    <section className="max-w-4xl mx-auto space-y-5">
      {/* Live Classroom Banner */}
      <div className="bg-slate-900 text-white rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar3DRenderer
            config={myTeamAvatar}
            size="xs"
            className="border-white/30 shrink-0"
            label={session.groupId}
          />
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-extrabold shrink-0">
            <Radio className="w-3.5 h-3.5 animate-pulse" />
            <span>{lang === 'vi' ? 'TRỰC TIẾP CÙNG BẢNG' : 'LIVE CLASS'}</span>
          </span>
          <p className="text-sm font-bold truncate">{liveSession.lessonTitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold shrink-0 tabular-nums">
          <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-sky-300">
            {session.groupId}
          </span>
          {activeMyStanding ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-300/40 text-amber-200 font-extrabold">
              <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>
                {lang === 'vi'
                  ? `Hạng #${activeMyStanding.rank}/${activeStandings.length} · ${activeMyStanding.totalScore.toLocaleString('vi-VN')}đ`
                  : `#${activeMyStanding.rank}/${activeStandings.length} · ${activeMyStanding.totalScore} pts`}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-amber-200/90 font-bold">
              <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{lang === 'vi' ? '0đ' : '0 pts'}</span>
            </span>
          )}
          <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200">
            {lang === 'vi'
              ? `Câu ${liveSession.currentQuestionIndex + 1}/${liveSession.totalQuestions}`
              : `Q ${liveSession.currentQuestionIndex + 1}/${liveSession.totalQuestions}`}
          </span>
          {isOfflineEffective && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200">
              <WifiOff className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Mất mạng · Giữ phiên' : 'Offline · Held'}</span>
            </span>
          )}
          {onExitToSelfPaced && (
            <button
              type="button"
              onClick={onExitToSelfPaced}
              className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white border border-slate-600 cursor-pointer transition-colors"
            >
              {lang === 'vi' ? '← Về tự chủ 10 máy' : '← Self-Paced Mode'}
            </button>
          )}
        </div>
      </div>

      {/* PHASE 1: LOBBY */}
      {liveSession.phase === 'lobby' && (
        <div className="bg-white border border-slate-200 rounded-3xl p-8 sm:p-10 text-center space-y-5 shadow-xs">
          <div className="flex justify-center">
            <Avatar3DRenderer
              config={myTeamAvatar}
              size="lg"
              interactive
              label={`${session.classId} - ${session.groupId}`}
            />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-sky-700">
              {lang === 'vi' ? `Phòng thi trực tiếp · Lớp ${session.classId}` : `Live Lobby · ${session.classId}`}
            </p>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
              {lang === 'vi' ? 'Nhóm em đã sẵn sàng!' : 'Your team is ready!'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 max-w-lg mx-auto">
              {lang === 'vi'
                ? `Thầy/Cô sắp chiếu bài "${liveSession.lessonTitle}" (${liveSession.totalQuestions} câu hỏi). Hãy nhìn lên bảng và chờ hiệu lệnh bắt đầu Câu 1!`
                : `Your teacher is about to launch "${liveSession.lessonTitle}" (${liveSession.totalQuestions} questions). Eyes on the board!`}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>
                {session.classId} · {session.groupId}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowAvatarPicker(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-sm font-extrabold cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>{lang === 'vi' ? 'Đổi trang phục 3D' : 'Customize 3D Avatar'}</span>
            </button>
          </div>
        </div>
      )}

      {/* PHASE 2: QUESTION */}
      {liveSession.phase === 'question' && currentQuestion && (
        <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 space-y-5 shadow-xs">
          {/* Always-visible live rank & Top-3 bar inside active question */}
          {activeStandings.length > 0 && (
            <div className="rounded-2xl bg-amber-50/80 border border-amber-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex items-center gap-1.5 font-extrabold text-amber-950 tabular-nums">
                <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {activeMyStanding
                    ? lang === 'vi'
                      ? `Hạng hiện tại của nhóm: #${activeMyStanding.rank}/${activeStandings.length} · ${activeMyStanding.totalScore.toLocaleString('vi-VN')}đ`
                      : `Your Rank: #${activeMyStanding.rank}/${activeStandings.length} · ${activeMyStanding.totalScore} pts`
                    : lang === 'vi'
                      ? `BXH hiện tại (${activeStandings.length} nhóm đang thi)`
                      : `Live Standings (${activeStandings.length} teams)`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeStandings.slice(0, 3).map((row) => {
                  const isMe = getTabletSlotKey(row.tabletNumber, row.groupId) === myTabletSlot;
                  return (
                    <span
                      key={row.groupId}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums border ${
                        isMe
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-700 border-amber-200'
                      }`}
                    >
                      #{row.rank} {row.groupName || row.groupId} · {row.totalScore}đ
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Synchronized countdown bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="text-sky-700">
                {currentComp ? `NL ${currentComp.id} · ${currentComp.nameVi}` : ''}
              </span>
              <div className="inline-flex items-center gap-2">
                {timeDeltaNotice && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums animate-bounce border ${
                      timeDeltaNotice.delta > 0
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-amber-100 text-amber-900 border-amber-300'
                    }`}
                  >
                    {lang === 'vi'
                      ? `Thầy/Cô ${timeDeltaNotice.delta > 0 ? '+' : ''}${timeDeltaNotice.delta}s!`
                      : `Teacher ${timeDeltaNotice.delta > 0 ? '+' : ''}${timeDeltaNotice.delta}s!`}
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1 text-base font-black tabular-nums ${
                    remainingSec <= 5
                      ? 'text-rose-600 animate-pulse'
                      : remainingSec <= 10
                        ? 'text-amber-600'
                        : 'text-slate-900'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>{remainingSec}s</span>
                </span>
              </div>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 rounded-full ${
                  remainingSec <= 5
                    ? 'bg-rose-500'
                    : remainingSec <= 10
                      ? 'bg-amber-400'
                      : 'bg-sky-500'
                }`}
                style={{ width: `${timerPercent}%` }}
              />
            </div>
          </div>

          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
            {currentQuestion.questionText}
          </h2>

          {/* Locked waiting state after team submits OR time expires */}
          {myCurrentResult ? (
            <div className="bg-sky-50 border-2 border-sky-200 rounded-2xl p-7 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-sky-600 mx-auto" />
              <h3 className="text-lg sm:text-xl font-extrabold text-slate-900">
                {lang === 'vi'
                  ? `Đã khóa đáp án Câu ${liveSession.currentQuestionIndex + 1}!`
                  : `Answer locked for Q${liveSession.currentQuestionIndex + 1}!`}
              </h3>
              <p className="text-sm text-slate-600">
                {lang === 'vi'
                  ? 'Nhóm em hãy nhìn lên bảng và chờ Thầy/Cô chốt câu để xem đáp án & thứ hạng mới nhé!'
                  : 'Look at the board and wait for your teacher to reveal the answer & updated rankings!'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <p className="inline-block px-3.5 py-1.5 rounded-xl bg-white border border-sky-200 text-xs font-bold text-sky-900">
                  {lang === 'vi' ? 'Lựa chọn của nhóm: ' : 'Your pick: '}
                  {myCurrentResult.userAnswer}
                </p>
                {activeMyStanding && (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-100 border border-amber-300 text-xs font-extrabold text-amber-950 tabular-nums">
                    <Trophy className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      {lang === 'vi'
                        ? `Đang xếp hạng #${activeMyStanding.rank}/${activeStandings.length} · ${activeMyStanding.totalScore.toLocaleString('vi-VN')}đ`
                        : `Current Rank #${activeMyStanding.rank}/${activeStandings.length} · ${activeMyStanding.totalScore} pts`}
                    </span>
                  </span>
                )}
              </div>
            </div>
          ) : isTimeUp ? (
            <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-7 text-center space-y-2">
              <Clock className="w-10 h-10 text-amber-600 mx-auto" />
              <h3 className="text-lg font-extrabold text-amber-950">
                {lang === 'vi' ? 'Hết giờ trả lời câu này!' : "Time's up for this question!"}
              </h3>
              <p className="text-sm text-amber-800">
                {lang === 'vi'
                  ? 'Chờ Thầy/Cô công bố đáp án và chuyển sang câu tiếp theo...'
                  : 'Wait for your teacher to reveal the answer and advance...'}
              </p>
            </div>
          ) : (
            <>
              {/* Multiple choice & True/False big Kahoot buttons */}
              {(currentQuestion.type === 'multiple_choice' ||
                currentQuestion.type === 'true_false') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {(currentQuestion.type === 'true_false'
                    ? currentQuestion.options && currentQuestion.options.length >= 2
                      ? currentQuestion.options
                      : ['Đúng', 'Sai']
                    : currentQuestion.options ?? []
                  ).map((opt, idx) => {
                    const style = OPTION_STYLES[idx % OPTION_STYLES.length];
                    const isSelected = selectedOption === opt;
                    return (
                      <button
                        key={`${idx}-${opt}`}
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setSelectedOption(opt);
                          void submitAnswerValue(opt);
                        }}
                        className={`text-left p-5 rounded-2xl text-white font-bold shadow-sm transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer flex items-start gap-3.5 ${style.bg} ${
                          isSelected ? `ring-4 ${style.ring}` : ''
                        }`}
                      >
                        <span className="w-10 h-10 rounded-xl bg-black/20 flex items-center justify-center text-lg font-black shrink-0">
                          {style.shape}
                        </span>
                        <div className="space-y-0.5">
                          {currentQuestion.type === 'multiple_choice' && (
                            <span className="block text-[11px] font-bold uppercase opacity-80">
                              Đáp án {style.letter}
                            </span>
                          )}
                          <span className="text-base sm:text-lg leading-snug block">{opt}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* True/False Multi statements */}
              {currentQuestion.type === 'true_false_multi' && (
                <div className="space-y-3">
                  {(currentQuestion.options ?? []).map((stmt, idx) => {
                    const choice = tfMultiSelections[idx] ?? null;
                    return (
                      <div
                        key={idx}
                        className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                      >
                        <p className="text-sm sm:text-base font-semibold text-slate-900 flex-1 min-w-[200px]">
                          <span className="font-black text-sky-700 mr-2">
                            {String.fromCharCode(97 + idx)})
                          </span>
                          {stmt}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setTfMultiSelections((prev) => {
                                const next = [...prev];
                                next[idx] = true;
                                return next;
                              })
                            }
                            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold border cursor-pointer ${
                              choice === true
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-slate-300 text-slate-700'
                            }`}
                          >
                            Đúng
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTfMultiSelections((prev) => {
                                const next = [...prev];
                                next[idx] = false;
                                return next;
                              })
                            }
                            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold border cursor-pointer ${
                              choice === false
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'bg-white border-slate-300 text-slate-700'
                            }`}
                          >
                            Sai
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    disabled={
                      submitting ||
                      tfMultiSelections.length === 0 ||
                      tfMultiSelections.some((v) => v === null)
                    }
                    onClick={() => {
                      const formatted = formatTrueFalseMultiAnswer(
                        tfMultiSelections.map((v) => Boolean(v)),
                      );
                      void submitAnswerValue(formatted);
                    }}
                    className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-base disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    <span>{lang === 'vi' ? 'Gửi đáp án ngay' : 'Submit Answer'}</span>
                  </button>
                </div>
              )}

              {/* Fill blank / Short answer */}
              {(currentQuestion.type === 'fill_blank' ||
                currentQuestion.type === 'short_answer') && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitAnswerValue(textAnswer);
                  }}
                  className="space-y-3"
                >
                  <textarea
                    rows={currentQuestion.type === 'short_answer' ? 3 : 2}
                    value={textAnswer}
                    onChange={(e) => setTextAnswer(e.target.value)}
                    placeholder={
                      lang === 'vi'
                        ? 'Nhập câu trả lời của nhóm em tại đây...'
                        : 'Type your team answer here...'
                    }
                    className="w-full px-4 py-3 text-base border-2 border-slate-300 focus:border-sky-500 rounded-2xl outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !textAnswer.trim()}
                    className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-base disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <Send className="w-4 h-4" />
                    <span>{lang === 'vi' ? 'Gửi đáp án ngay' : 'Submit Answer'}</span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}

      {/* PHASE 3: REVEAL (Team Result on Just-Finished Question) */}
      {liveSession.phase === 'reveal' &&
        (() => {
          const correctKey = currentQuestion?.correctAnswer || '';
          const isMultiShort =
            Boolean(myCurrentResult) &&
            (currentQuestion?.type === 'short_answer' ||
              currentQuestion?.type === 'fill_blank') &&
            Boolean(correctKey) &&
            hasMultiFactorAndPattern(correctKey);
          const multiGrade =
            isMultiShort && myCurrentResult
              ? gradeShortAnswer(myCurrentResult.userAnswer, correctKey, 100)
              : null;
          const isPartial =
            multiGrade
              ? multiGrade.status === 'partial'
              : Boolean(
                  myCurrentResult?.isCorrect &&
                    ((typeof myCurrentResult.basePoints === 'number' &&
                      myCurrentResult.basePoints > 0 &&
                      myCurrentResult.basePoints < 100) ||
                      (myCurrentResult.totalPoints > 0 && myCurrentResult.totalPoints < 100)),
                );

          return (
            <div
              className={`rounded-3xl p-7 sm:p-9 text-center space-y-4 border-2 shadow-xs ${
                isPartial
                  ? 'bg-amber-50 border-amber-300'
                  : myCurrentResult?.isCorrect
                    ? 'bg-emerald-50 border-emerald-300'
                    : myCurrentResult
                      ? 'bg-rose-50 border-rose-200'
                      : 'bg-slate-50 border-slate-200'
              }`}
            >
              {isPartial ? (
                <AlertCircle className="w-14 h-14 text-amber-500 mx-auto" />
              ) : myCurrentResult?.isCorrect ? (
                <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
              ) : myCurrentResult ? (
                <XCircle className="w-14 h-14 text-rose-500 mx-auto" />
              ) : (
                <Clock className="w-12 h-12 text-slate-400 mx-auto" />
              )}

              <div className="space-y-1">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  {lang === 'vi'
                    ? `Kết quả Câu ${liveSession.currentQuestionIndex + 1} / ${liveSession.totalQuestions}`
                    : `Question ${liveSession.currentQuestionIndex + 1} Result`}
                </p>
                <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
                  {isPartial && myCurrentResult
                    ? multiGrade
                      ? lang === 'vi'
                        ? `Đúng một phần (${multiGrade.matchedCount}/${multiGrade.totalCount} ý) · +${myCurrentResult.totalPoints} điểm`
                        : `Partial Match (${multiGrade.matchedCount}/${multiGrade.totalCount}) · +${myCurrentResult.totalPoints} pts`
                      : lang === 'vi'
                        ? `Đúng một phần · +${myCurrentResult.totalPoints} điểm`
                        : `Partial Credit · +${myCurrentResult.totalPoints} pts`
                    : myCurrentResult?.isCorrect
                      ? multiGrade
                        ? lang === 'vi'
                          ? `Chính xác hoàn toàn (${multiGrade.matchedCount}/${multiGrade.totalCount} ý)! +${myCurrentResult.totalPoints} điểm`
                          : `Complete Match (${multiGrade.matchedCount}/${multiGrade.totalCount})! +${myCurrentResult.totalPoints} pts`
                        : lang === 'vi'
                          ? `Chính xác hoàn toàn! +${myCurrentResult.totalPoints} điểm`
                          : `Correct! +${myCurrentResult.totalPoints} pts`
                      : myCurrentResult
                        ? lang === 'vi'
                          ? 'Chưa chính xác · +0 điểm'
                          : 'Not quite · +0 pts'
                        : lang === 'vi'
                          ? 'Nhóm em chưa kịp trả lời câu này'
                          : 'No answer submitted in time'}
                </h2>
              </div>

              {myCurrentResult?.feedbackText && (
                <p className="text-sm font-semibold text-slate-800 max-w-2xl mx-auto">
                  {myCurrentResult.feedbackText}
                </p>
              )}

              {multiGrade && (
                <div className="max-w-2xl mx-auto bg-white/85 border border-slate-200 rounded-2xl p-4">
                  <ShortAnswerBreakdownChips
                    matchedKeywords={multiGrade.matchedKeywords}
                    missingKeywords={multiGrade.missingKeywords}
                    matchedCount={multiGrade.matchedCount}
                    totalCount={multiGrade.totalCount}
                    lang={lang}
                  />
                </div>
              )}

              {myCurrentResult?.explanation && (
                <p className="text-sm sm:text-base text-slate-700 bg-white/80 border border-slate-200 rounded-2xl p-4 max-w-2xl mx-auto">
                  {myCurrentResult.explanation}
                </p>
              )}

              {myStanding && (
                <div className="inline-flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-white border border-slate-200 text-sm font-extrabold text-slate-900 tabular-nums">
                  <span>
                    {lang === 'vi'
                      ? `Tổng điểm hiện tại: ${myStanding.totalScore.toLocaleString('vi-VN')}đ`
                      : `Total: ${myStanding.totalScore} pts`}
                  </span>
                  <span>·</span>
                  <span className="text-sky-700">
                    {lang === 'vi'
                      ? `Tạm xếp hạng #${myStanding.rank}`
                      : `Current Rank #${myStanding.rank}`}
                  </span>
                </div>
              )}

              <p className="text-xs text-slate-500">
                {lang === 'vi'
                  ? 'Chờ Thầy/Cô mở Bảng Xếp Hạng hoặc chuyển sang câu tiếp theo...'
                  : 'Waiting for teacher to show standings or next question...'}
              </p>
            </div>
          );
        })()}

      {/* PHASE 4: LEADERBOARD AFTER EACH QUESTION */}
      {liveSession.phase === 'leaderboard' && (
        <div className="space-y-5">
          <div className="bg-gradient-to-br from-sky-600 to-indigo-700 text-white rounded-3xl p-7 text-center space-y-3 shadow-md">
            <p className="text-xs font-extrabold uppercase tracking-widest text-sky-100">
              {lang === 'vi'
                ? `Thứ hạng sau Câu ${liveSession.currentQuestionIndex + 1} / ${liveSession.totalQuestions}`
                : `Rank After Q${liveSession.currentQuestionIndex + 1} / ${liveSession.totalQuestions}`}
            </p>
            {myStanding ? (
              <>
                <div className="flex items-center justify-center gap-3">
                  <span className="text-5xl sm:text-6xl font-black tabular-nums">
                    #{myStanding.rank}
                  </span>
                  {myStanding.rankDelta > 0 && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-400 text-slate-950 text-xs font-black">
                      <ArrowUp className="w-3.5 h-3.5" />
                      Tăng {myStanding.rankDelta} bậc
                    </span>
                  )}
                  {myStanding.rankDelta < 0 && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-200 text-rose-950 text-xs font-black">
                      <ArrowDown className="w-3.5 h-3.5" />
                      Giảm {Math.abs(myStanding.rankDelta)} bậc
                    </span>
                  )}
                </div>
                <p className="text-lg font-extrabold tabular-nums">
                  {myStanding.totalScore.toLocaleString('vi-VN')} điểm
                  {myStanding.lastQuestionPoints > 0 && (
                    <span className="ml-2 px-2.5 py-0.5 rounded-full bg-white/20 text-xs">
                      +{myStanding.lastQuestionPoints}đ câu vừa rồi
                    </span>
                  )}
                </p>
                <p className="text-xs text-sky-100">
                  {lang === 'vi'
                    ? `Hạng ${myStanding.rank} / ${standings.length} nhóm · Chuẩn bị sang câu tiếp theo!`
                    : `Rank ${myStanding.rank} of ${standings.length} teams · Get ready for the next question!`}
                </p>
              </>
            ) : (
              <p className="text-base font-bold">
                {lang === 'vi'
                  ? 'Nhóm em chưa có điểm — cố lên ở câu tiếp theo nhé!'
                  : 'No points yet — jump in on the next question!'}
              </p>
            )}
          </div>

          {standings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-500" />
                <span>{lang === 'vi' ? 'Top dẫn đầu lớp hiện tại' : 'Current Top Teams'}</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {standings.slice(0, 5).map((row) => {
                  const isMe = getTabletSlotKey(row.tabletNumber, row.groupId) === myTabletSlot;
                  return (
                    <div
                      key={row.groupId}
                      className={`py-2.5 px-3 rounded-xl flex items-center justify-between gap-3 text-sm ${
                        isMe ? 'bg-sky-50 font-extrabold text-sky-950' : 'text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 font-black tabular-nums text-slate-500">
                          #{row.rank}
                        </span>
                        <Avatar3DRenderer
                          config={
                            isMe
                              ? myTeamAvatar
                              : resolveClassroomGroupAvatar(
                                  session.classId,
                                  extractTabletNumberFromGroupId(row.groupId, row.tabletNumber),
                                )
                          }
                          size="xs"
                          className="shrink-0"
                        />
                        <span className="truncate">
                          {row.groupId} {isMe ? '(Nhóm em)' : ''}
                        </span>
                      </div>
                      <span className="font-black tabular-nums shrink-0">
                        {row.totalScore.toLocaleString('vi-VN')}đ
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PHASE 5: FINISHED — PERSONAL FINAL RANK & SCORE */}
      {liveSession.phase === 'finished' && (
        <div className="space-y-5">
          <div className="bg-gradient-to-br from-amber-50 via-white to-sky-50 border-2 border-amber-300 rounded-3xl p-8 text-center space-y-4 shadow-sm">
            <div className="flex flex-col items-center gap-2">
              {myStanding?.rank === 1 ? (
                <Crown className="w-10 h-10 text-amber-500" />
              ) : (
                <Trophy className="w-10 h-10 text-amber-500" />
              )}
              <Avatar3DRenderer
                config={myTeamAvatar}
                size="lg"
                interactive
                label={`${session.classId} - ${session.groupId}`}
              />
            </div>

            <div className="space-y-1">
              <p className="text-xs font-extrabold uppercase tracking-widest text-amber-700">
                {lang === 'vi'
                  ? `HOÀN THÀNH BÀI THI · LỚP ${session.classId}`
                  : `QUIZ FINISHED · ${session.classId}`}
              </p>
              {myStanding ? (
                <>
                  <h2 className="text-3xl sm:text-4xl font-black text-slate-900">
                    {myStanding.rank === 1
                      ? '🥇 QUÁN QUÂN · HẠNG 1!'
                      : myStanding.rank === 2
                        ? '🥈 Á QUÂN · HẠNG 2!'
                        : myStanding.rank === 3
                          ? '🥉 HẠNG 3 XUẤT SẮC!'
                          : `🏅 HẠNG #${myStanding.rank} / ${standings.length} NHÓM`}
                  </h2>
                  <p className="text-base font-bold text-slate-700">{session.groupId}</p>
                </>
              ) : (
                <h2 className="text-2xl font-black text-slate-900">
                  {lang === 'vi' ? 'Đã kết thúc bài trình chiếu!' : 'Live Quiz Completed!'}
                </h2>
              )}
            </div>

            {myStanding && (
              <div className="grid grid-cols-3 gap-3 max-w-md mx-auto pt-2">
                <div className="bg-white border border-slate-200 rounded-2xl p-3">
                  <p className="text-[11px] font-semibold text-slate-500">Tổng điểm</p>
                  <p className="text-xl sm:text-2xl font-black text-emerald-600 tabular-nums">
                    {myStanding.totalScore.toLocaleString('vi-VN')}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-3">
                  <p className="text-[11px] font-semibold text-slate-500">Câu đúng</p>
                  <p className="text-xl sm:text-2xl font-black text-sky-600 tabular-nums">
                    {myStanding.correctCount}/{liveSession.totalQuestions}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-3">
                  <p className="text-[11px] font-semibold text-slate-500">Chính xác</p>
                  <p className="text-xl sm:text-2xl font-black text-amber-600 tabular-nums">
                    {myStanding.accuracyPercent}%
                  </p>
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onGoToHonorBoard}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-extrabold cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>{lang === 'vi' ? 'Xem Bảng Vinh Danh đầy đủ' : 'View Full Honor Board'}</span>
              </button>
              {onExitToSelfPaced && (
                <button
                  type="button"
                  onClick={onExitToSelfPaced}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-extrabold cursor-pointer"
                >
                  <span>{lang === 'vi' ? '← Về làm bài tự chủ 10 máy' : '← Back to Self-Paced Mode'}</span>
                </button>
              )}
            </div>
          </div>

          {standings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>{lang === 'vi' ? 'Bảng tổng sắp chung cuộc của lớp' : 'Final Class Standings'}</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {standings.map((row) => {
                  const isMe = getTabletSlotKey(row.tabletNumber, row.groupId) === myTabletSlot;
                  return (
                    <div
                      key={row.groupId}
                      className={`py-2.5 px-3 rounded-xl flex items-center justify-between gap-3 text-sm ${
                        isMe ? 'bg-amber-50 font-extrabold text-amber-950' : 'text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 font-black tabular-nums">#{row.rank}</span>
                        <Avatar3DRenderer
                          config={
                            isMe
                              ? myTeamAvatar
                              : resolveClassroomGroupAvatar(
                                  session.classId,
                                  extractTabletNumberFromGroupId(row.groupId, row.tabletNumber),
                                )
                          }
                          size="xs"
                          className="shrink-0"
                        />
                        <span className="truncate">
                          {row.groupId} {isMe ? '(Nhóm em)' : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 shrink-0 tabular-nums">
                        <span className="text-xs text-slate-500">
                          {row.correctCount}/{liveSession.totalQuestions} đúng
                        </span>
                        <span className="font-black text-emerald-700">
                          {row.totalScore.toLocaleString('vi-VN')}đ
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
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
    </section>
  );
}
