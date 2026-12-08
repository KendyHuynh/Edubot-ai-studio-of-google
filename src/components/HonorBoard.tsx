import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Crown,
  Download,
  GraduationCap,
  Lock,
  Medal,
  RefreshCw,
  School,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  buildPublicLearnerHonorList,
  getLevelMeta,
} from '../shared/assessmentEngine';
import { canonicalizeLearnerClassName } from '../shared/classNameNormalizer';
import {
  extractTabletNumberFromGroupId,
  resolveClassroomGroupAvatar,
} from '../shared/classroomAvatar';
import { COMPETENCY_DOMAINS } from '../shared/competencies';
import { CopyDict } from '../shared/i18n';
import { DomainHonorAward } from '../shared/scoring';
import {
  ClassRoom,
  Language,
  LeaderboardEntry,
  Lesson,
  PublicLearnerHonorEntry,
} from '../shared/types';
import { apiRequestJson } from '../utils/apiClient';
import { isLessonAssignedToClass } from '../utils/firestoreHelpers';
import { clearFirestoreQuotaCooldown } from '../utils/firestoreQuotaGuard';
import {
  fetchAllLearnersFromFirestore,
  fetchPublicLearnerHonorDetailedFromFirestore,
} from '../utils/firestoreSync';
import { auth } from '../utils/googleDrive';
import { Avatar3DRenderer } from './Avatar3DRenderer';

const PUBLIC_HONOR_CACHE_KEY = 'edubot_public_honor_cache_v1';

function loadCachedPublicHonor(): PublicLearnerHonorEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PUBLIC_HONOR_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PublicLearnerHonorEntry[]) : [];
  } catch {
    return [];
  }
}

function saveCachedPublicHonor(entries: PublicLearnerHonorEntry[]): void {
  if (typeof window === 'undefined' || entries.length === 0) return;
  try {
    window.localStorage.setItem(PUBLIC_HONOR_CACHE_KEY, JSON.stringify(entries.slice(0, 200)));
  } catch {
    // Non-fatal
  }
}

interface HonorBoardProps {
  classes: ClassRoom[];
  selectedClassId: string;
  lockedClassId?: string | null;
  isTeacherPortal?: boolean;
  initialBoardMode?: 'classroom' | 'self_learners';
  onChangeClass: (classId: string) => void;
  lessons?: Lesson[];
  selectedLessonId?: string;
  onChangeLesson?: (lessonId: string) => void;
  leaderboard: LeaderboardEntry[];
  domainChampions: DomainHonorAward[];
  copy: CopyDict;
  lang: Language;
}

export function HonorBoard({
  classes,
  selectedClassId,
  lockedClassId = null,
  isTeacherPortal = false,
  initialBoardMode = 'classroom',
  onChangeClass,
  lessons = [],
  selectedLessonId = '',
  onChangeLesson,
  leaderboard,
  domainChampions,
  copy,
  lang,
}: HonorBoardProps) {
  const [boardMode, setBoardMode] = useState<'classroom' | 'self_learners'>(() =>
    lockedClassId ? 'classroom' : initialBoardMode,
  );
  const [learnerHonor, setLearnerHonor] = useState<PublicLearnerHonorEntry[]>(() =>
    loadCachedPublicHonor(),
  );
  const [loadingLearners, setLoadingLearners] = useState(false);
  const [honorCloudWarning, setHonorCloudWarning] = useState<string | null>(null);
  const [honorSearch, setHonorSearch] = useState('');
  const [honorClassFilter, setHonorClassFilter] = useState('ALL');

  useEffect(() => {
    if (lockedClassId) {
      setBoardMode('classroom');
    } else {
      setBoardMode(initialBoardMode);
    }
  }, [lockedClassId, initialBoardMode]);

  const loadLearnerHonor = useCallback(
    async (manualRefresh = false) => {
      if (manualRefresh) {
        clearFirestoreQuotaCooldown();
      }
      setLoadingLearners(true);
      setHonorCloudWarning(null);
      try {
        const [apiRes, publicCloudRes, teacherCloud] = await Promise.all([
          apiRequestJson<{ entries?: PublicLearnerHonorEntry[] }>(
            '/api/learners/honor',
            {},
            lang,
          ).catch(() => null),
          fetchPublicLearnerHonorDetailedFromFirestore().catch(() => ({
            ok: false,
            entries: [] as PublicLearnerHonorEntry[],
            error: undefined as string | undefined,
          })),
          isTeacherPortal && auth.currentUser?.emailVerified
            ? fetchAllLearnersFromFirestore().catch(() => ({
                learners: [],
                attempts: [],
                awards: [],
              }))
            : Promise.resolve({ learners: [], attempts: [], awards: [] }),
        ]);

        if (!publicCloudRes.ok && publicCloudRes.error) {
          setHonorCloudWarning(publicCloudRes.error);
        }

        const teacherEntries =
          teacherCloud.learners.length > 0
            ? buildPublicLearnerHonorList(teacherCloud.learners, teacherCloud.awards)
            : [];
        const cachedEntries = loadCachedPublicHonor();

        const merged = new Map<string, PublicLearnerHonorEntry>();
        for (const row of [
          ...cachedEntries,
          ...(apiRes?.ok ? apiRes.data.entries ?? [] : []),
          ...publicCloudRes.entries,
          ...teacherEntries,
        ]) {
          if (!row?.uid || row.uid.startsWith('guest-')) continue;
          const prev = merged.get(row.uid);
          if (
            !prev ||
            row.totalXp > prev.totalXp ||
            (row.totalXp === prev.totalXp && row.masteredCount > prev.masteredCount) ||
            (row.totalXp === prev.totalXp &&
              row.masteredCount === prev.masteredCount &&
              row.awardsCount > prev.awardsCount) ||
            (row.totalXp === prev.totalXp &&
              row.masteredCount === prev.masteredCount &&
              row.awardsCount === prev.awardsCount &&
              (row.lastActiveAt || '') >= (prev.lastActiveAt || ''))
          ) {
            merged.set(row.uid, {
              ...prev,
              ...row,
              awardsCount: Math.max(prev?.awardsCount ?? 0, row.awardsCount ?? 0),
              latestBadgeTitle: row.latestBadgeTitle || prev?.latestBadgeTitle,
            });
          }
        }

        const sorted = Array.from(merged.values()).sort((a, b) => {
          if (b.totalXp !== a.totalXp) return b.totalXp - a.totalXp;
          if (b.masteredCount !== a.masteredCount) return b.masteredCount - a.masteredCount;
          return b.accuracyPercent - a.accuracyPercent;
        });
        setLearnerHonor(sorted);
        if (publicCloudRes.ok && sorted.length > 0) {
          saveCachedPublicHonor(sorted);
        }
      } finally {
        setLoadingLearners(false);
      }
    },
    [isTeacherPortal, lang],
  );

  useEffect(() => {
    if (boardMode !== 'self_learners' || lockedClassId) return;
    void loadLearnerHonor();
  }, [boardMode, lockedClassId, loadLearnerHonor]);

  const effectiveClassId = lockedClassId || selectedClassId;
  const activeClassObj = classes.find((c) => c.id === effectiveClassId);
  const classLessons = lessons.filter(
    (l) => !effectiveClassId || isLessonAssignedToClass(l, effectiveClassId),
  );

  const handleDownloadJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      ClassID: effectiveClassId,
      LessonID: selectedLessonId || 'ALL',
      rankings: leaderboard.map((row) => ({
        ClassID: row.ClassID,
        GroupID: row.GroupID,
        Score: row.Score,
        Rank: row.Rank,
        SkillLevel: row.SkillLevel,
        AccuracyPercent: row.accuracyPercent,
        AvgTimeSeconds: Number((row.avgElapsedMs / 1000).toFixed(1)),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vinh-danh-${effectiveClassId}${selectedLessonId ? `-${selectedLessonId}` : ''}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const honorClasses = Array.from(
    new Set(
      learnerHonor
        .map((e) => canonicalizeLearnerClassName(e.className) || e.className.trim())
        .filter(Boolean),
    ),
  ).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));

  const filteredLearnerHonor = learnerHonor.filter((row) => {
    const canonicalClass = canonicalizeLearnerClassName(row.className) || row.className.trim();
    if (honorClassFilter !== 'ALL' && canonicalClass !== honorClassFilter) return false;
    const q = honorSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      row.fullName.toLowerCase().includes(q) ||
      row.className.toLowerCase().includes(q) ||
      canonicalClass.toLowerCase().includes(q) ||
      row.schoolName.toLowerCase().includes(q)
    );
  });

  const topThree = leaderboard.slice(0, 3);
  const topThreeLearners = filteredLearnerHonor.slice(0, 3);

  if (boardMode === 'self_learners' && !lockedClassId) {
    return (
      <section className="max-w-6xl mx-auto space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {lang === 'vi'
                    ? 'Thành tích Công khai · Lưu theo Gmail cá nhân trên Google Cloud Firestore'
                    : 'Public Achievements · Verified Gmail Sync on Google Cloud Firestore'}
                </span>
              </p>
              <h1 className="text-2xl font-bold text-slate-900">
                {lang === 'vi'
                  ? 'Bảng Vinh Danh Công Khai · 24 Năng Lực Tự Học'
                  : 'Public 24-Competency Self-Study Honor Board'}
              </h1>
              <p className="text-xs text-slate-500">
                {lang === 'vi'
                  ? 'Mọi học sinh, phụ huynh và thầy cô đều có thể xem công khai thành tích 24 năng lực (địa chỉ Gmail được ẩn bảo mật; chỉ tài khoản Gmail đã xác thực mới được vào làm bài và ghi điểm).'
                  : 'Publicly viewable by students, parents, and teachers (personal Gmail addresses are kept private; only verified Gmail learners can record scores).'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loadingLearners}
                onClick={() => void loadLearnerHonor(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLearners ? 'animate-spin' : ''}`} />
                <span>{lang === 'vi' ? 'Cập nhật' : 'Refresh'}</span>
              </button>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs sm:text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => setBoardMode('classroom')}
                  className="px-3.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {lang === 'vi' ? 'Vinh danh Lớp học' : 'Class Board'}
                </button>
                <button
                  type="button"
                  onClick={() => setBoardMode('self_learners')}
                  className="px-3.5 py-1.5 rounded-lg bg-white text-emerald-700 shadow-xs cursor-pointer"
                >
                  {lang === 'vi' ? 'Vinh danh Tự học ở nhà' : 'Home Self-Study'}
                </button>
              </div>
            </div>
          </div>

          {honorCloudWarning && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  {lang === 'vi'
                    ? 'Tạm chưa tải được bảng xếp hạng mới nhất từ Đám mây'
                    : 'Unable to fetch latest Cloud leaderboard right now'}
                </p>
                <p className="text-amber-800">{honorCloudWarning}</p>
              </div>
            </div>
          )}

          {learnerHonor.length > 0 && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={honorSearch}
                onChange={(e) => setHonorSearch(e.target.value)}
                placeholder={
                  lang === 'vi'
                    ? 'Tìm tên học sinh, lớp hoặc trường...'
                    : 'Search student name, class, or school...'
                }
                className="flex-1 min-w-[220px] px-3.5 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {honorClasses.length > 1 && (
                <select
                  aria-label={lang === 'vi' ? 'Lọc theo lớp' : 'Filter by class'}
                  value={honorClassFilter}
                  onChange={(e) => setHonorClassFilter(e.target.value)}
                  className="px-3.5 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white font-semibold text-slate-700"
                >
                  <option value="ALL">
                    {lang === 'vi' ? `Tất cả lớp (${learnerHonor.length})` : `All Classes (${learnerHonor.length})`}
                  </option>
                  {honorClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {lang === 'vi' ? `Lớp ${cls}` : `Class ${cls}`}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* Top 3 Home Self-Assessment Podium */}
        {topThreeLearners.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {topThreeLearners.map((entry, idx) => {
              const lvl = getLevelMeta(entry.currentLevel);
              const rankStyles =
                idx === 0
                  ? 'border-amber-300 bg-amber-50/50'
                  : idx === 1
                    ? 'border-slate-300 bg-slate-50/70'
                    : 'border-orange-200 bg-orange-50/40';
              return (
                <div
                  key={entry.uid}
                  className={`bg-white border rounded-2xl p-5 space-y-3 ${rankStyles}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      {idx === 0 ? (
                        <Crown className="w-5 h-5 text-amber-500" />
                      ) : (
                        <Medal className="w-5 h-5 text-slate-500" />
                      )}
                      <span>
                        {lang === 'vi' ? `Hạng #${idx + 1}` : `Rank #${idx + 1}`}
                      </span>
                    </span>
                    <span className="font-mono-num text-xl font-extrabold text-sky-700">
                      {entry.totalXp} XP
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Avatar3DRenderer
                      config={entry.avatarConfig}
                      size="sm"
                      className="shrink-0"
                      label={entry.fullName}
                    />
                    <div className="min-w-0">
                      <h2 className="text-lg font-bold text-slate-900 truncate">
                        {entry.fullName}
                      </h2>
                      <p className="text-xs text-slate-600 truncate">
                        {canonicalizeLearnerClassName(entry.className) || entry.className} · {entry.schoolName}
                      </p>
                      {entry.latestBadgeTitle && (
                        <p className="text-xs font-bold text-amber-700 mt-0.5 truncate">
                          ★ {entry.latestBadgeTitle}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="pt-2.5 border-t border-slate-200/70 flex items-center justify-between text-xs tabular-nums">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full font-bold border ${lvl.badgeClass}`}
                    >
                      {lang === 'vi' ? lvl.nameVi : lvl.nameEn}
                    </span>
                    <span className="font-mono-num font-bold text-slate-800">
                      {entry.masteredCount}/24 NL · {entry.accuracyPercent}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {loadingLearners ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {lang === 'vi' ? 'Đang tải bảng vinh danh tự học...' : 'Loading self-study board...'}
            </div>
          ) : filteredLearnerHonor.length === 0 ? (
            <div className="p-10 text-center space-y-2 text-sm text-slate-500">
              <Sparkles className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="font-semibold text-slate-800">
                {lang === 'vi'
                  ? 'Chưa có học sinh nào hoàn thành tự đánh giá 24 năng lực (hoặc không khớp bộ lọc).'
                  : 'No home self-assessment completions recorded yet.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 whitespace-nowrap">
                    <th className="py-3 px-6">{lang === 'vi' ? 'Hạng' : 'Rank'}</th>
                    <th className="py-3 px-4">{lang === 'vi' ? 'Học sinh' : 'Student'}</th>
                    <th className="py-3 px-4">{lang === 'vi' ? 'Lớp · Trường' : 'Class · School'}</th>
                    <th className="py-3 px-4">{lang === 'vi' ? 'Cấp độ' : 'Level'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'vi' ? '24 Năng lực' : '24 Skills'}</th>
                    <th className="py-3 px-4 text-center">{lang === 'vi' ? 'Khen thưởng GV' : 'Awards'}</th>
                    <th className="py-3 px-6 text-right">XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredLearnerHonor.map((row, idx) => {
                    const lvl = getLevelMeta(row.currentLevel);
                    return (
                      <tr key={row.uid} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-6 font-mono-num font-bold text-slate-900">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <Avatar3DRenderer
                              config={row.avatarConfig}
                              size="xs"
                              className="shrink-0"
                              label={row.fullName}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-900 truncate">{row.fullName}</span>
                                {row.authType === 'google' && (
                                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                )}
                              </div>
                              {row.latestBadgeTitle && (
                                <p className="text-xs font-semibold text-amber-700 mt-0.5 truncate max-w-[240px]">
                                  ★ {row.latestBadgeTitle}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-700">
                          <p className="font-semibold flex items-center gap-1">
                            <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                            {canonicalizeLearnerClassName(row.className) || row.className}
                          </p>
                          <p className="text-slate-500 flex items-center gap-1 mt-0.5">
                            <School className="w-3.5 h-3.5 text-slate-400" />
                            {row.schoolName}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${lvl.badgeClass}`}
                            >
                              {lang === 'vi' ? lvl.nameVi : lvl.nameEn}
                            </span>
                            {(Boolean(row.prestigeStars && row.prestigeStars > 0) ||
                              Boolean(row.streakDays && row.streakDays > 0)) && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                                {row.prestigeStars && row.prestigeStars > 0 && (
                                  <span className="text-amber-600">
                                    {'★'.repeat(Math.min(5, row.prestigeStars))}
                                  </span>
                                )}
                                {row.streakDays && row.streakDays > 0 && (
                                  <span className="text-orange-600">
                                    🔥 {row.streakDays} {lang === 'vi' ? 'ngày' : 'd'}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num font-bold text-slate-900">
                          {row.masteredCount}/24
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                            <Award className="w-3.5 h-3.5" />
                            {row.awardsCount}
                          </span>
                        </td>
                        <td className="py-3.5 px-6 text-right font-mono-num font-extrabold text-sky-700">
                          {row.totalXp} XP
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-6xl mx-auto space-y-6">
      {/* Header & Class / Lesson Filter */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-sky-700">
            {lang === 'vi'
              ? 'Bước 4 · Tổng hợp điểm & Bảng vinh danh'
              : 'Step 4 · Class Rankings & Skill Honor Board'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900">
            {copy.leaderboardTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!lockedClassId && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setBoardMode('classroom')}
                className="px-3 py-1.5 rounded-lg bg-white text-sky-700 shadow-xs cursor-pointer"
              >
                {lang === 'vi' ? 'Lớp học' : 'Class'}
              </button>
              <button
                type="button"
                onClick={() => setBoardMode('self_learners')}
                className="px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {lang === 'vi' ? 'Tự học ở nhà' : 'Home Study'}
              </button>
            </div>
          )}
          {lockedClassId ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded-xl">
              <Lock className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <span>
                {lang === 'vi'
                  ? `Lớp ${effectiveClassId}${activeClassObj ? ` · ${activeClassObj.name}` : ''} (Nội bộ lớp)`
                  : `Class ${effectiveClassId} (Class-Only Ranking)`}
              </span>
            </div>
          ) : (
            <>
              <label htmlFor="honor-class-filter" className="text-sm font-medium text-slate-600">
                {lang === 'vi' ? 'Lớp:' : 'Class:'}
              </label>
              <select
                id="honor-class-filter"
                value={effectiveClassId}
                onChange={(e) => onChangeClass(e.target.value)}
                className="px-3.5 py-2 text-sm font-semibold border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} · {c.name}
                  </option>
                ))}
              </select>
            </>
          )}

          {onChangeLesson && classLessons.length > 0 && (
            <select
              id="honor-lesson-filter"
              aria-label={lang === 'vi' ? 'Lọc theo bài học' : 'Filter by lesson'}
              value={selectedLessonId}
              onChange={(e) => onChangeLesson(e.target.value)}
              className="px-3.5 py-2 text-sm font-medium border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 max-w-[260px]"
            >
              <option value="">
                {lang === 'vi' ? 'Tất cả bài học của lớp' : 'All Class Lessons'}
              </option>
              {classLessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{lang === 'vi' ? 'Xuất JSON' : 'Export JSON'}</span>
          </button>
        </div>
      </div>

      {/* Top 3 Podium Cards */}
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {topThree.map((entry) => {
            const domain =
              COMPETENCY_DOMAINS.find((d) => d.id === entry.topDomainId) ??
              COMPETENCY_DOMAINS[0];
            const rankStyles =
              entry.Rank === 1
                ? 'border-amber-300 bg-amber-50/40'
                : entry.Rank === 2
                  ? 'border-slate-300 bg-slate-50/70'
                  : 'border-orange-200 bg-orange-50/30';
            const slotAvatar = resolveClassroomGroupAvatar(
              effectiveClassId || 'DEFAULT',
              extractTabletNumberFromGroupId(entry.GroupID),
            );

            return (
              <div
                key={entry.GroupID}
                className={`bg-white border rounded-2xl p-6 space-y-4 ${rankStyles}`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    {entry.Rank === 1 ? (
                      <Trophy className="w-5 h-5 text-amber-600" />
                    ) : (
                      <Medal className="w-5 h-5 text-slate-500" />
                    )}
                    <span>
                      {lang === 'vi' ? `Hạng #${entry.Rank}` : `Rank #${entry.Rank}`}
                    </span>
                  </span>
                  <span className="font-mono-num text-xl font-extrabold text-sky-700">
                    {entry.Score} {lang === 'vi' ? 'đ' : 'pts'}
                  </span>
                </div>

                <div className="flex items-center gap-3.5">
                  <Avatar3DRenderer
                    config={slotAvatar}
                    size="md"
                    interactive
                    className="shrink-0"
                    label={`${effectiveClassId} - ${entry.GroupID}`}
                  />
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-slate-900 truncate">
                      {entry.GroupID}
                    </h2>
                    <p className={`text-sm font-semibold mt-1 ${domain.textClass}`}>
                      {entry.SkillLevel}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                  <span>
                    {lang === 'vi' ? 'Chính xác' : 'Accuracy'}:{' '}
                    <strong className="text-slate-900">{entry.accuracyPercent}%</strong> (
                    {entry.correctCount}/{entry.totalAnswered})
                  </span>
                  <span>
                    {lang === 'vi' ? 'TB' : 'Avg'}:{' '}
                    <strong className="text-slate-900">
                      {(entry.avgElapsedMs / 1000).toFixed(1)}s
                    </strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Ranked Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            {copy.honorBoardTitle}
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {leaderboard.length}{' '}
            {lang === 'vi' ? 'nhóm tham gia' : 'participating groups'}
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {lang === 'vi'
              ? `Lớp ${effectiveClassId} chưa có lượt trả lời nào${selectedLessonId ? ' cho bài học này' : ''}. Hãy vào mục Trò chơi để ghi điểm đầu tiên!`
              : `No answers recorded yet for ${effectiveClassId}. Start a quiz to earn points!`}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  <th className="py-3 px-6">{lang === 'vi' ? 'Hạng' : 'Rank'}</th>
                  <th className="py-3 px-4">{lang === 'vi' ? 'Nhóm / Máy' : 'GroupID'}</th>
                  <th className="py-3 px-4">{lang === 'vi' ? 'Danh hiệu Vinh danh' : 'SkillLevel'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'vi' ? 'Độ chính xác' : 'Accuracy'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'vi' ? 'Tốc độ TB' : 'Avg Speed'}</th>
                  <th className="py-3 px-6 text-right">{lang === 'vi' ? 'Tổng điểm' : 'Score'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {leaderboard.map((row) => {
                  const domain =
                    COMPETENCY_DOMAINS.find((d) => d.id === row.topDomainId) ??
                    COMPETENCY_DOMAINS[0];
                  const rowAvatar = resolveClassroomGroupAvatar(
                    effectiveClassId || 'DEFAULT',
                    extractTabletNumberFromGroupId(row.GroupID),
                  );
                  return (
                    <tr key={row.GroupID} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-6 font-mono-num font-bold text-slate-900">
                        #{row.Rank}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        <div className="inline-flex items-center gap-2.5">
                          <Avatar3DRenderer
                            config={rowAvatar}
                            size="xs"
                            className="shrink-0"
                            label={`${effectiveClassId} - ${row.GroupID}`}
                          />
                          <span>{row.GroupID}</span>
                        </div>
                      </td>
                      <td className={`py-3.5 px-4 font-semibold ${domain.textClass}`}>
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                          <span>{row.SkillLevel}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                        {row.accuracyPercent}% ({row.correctCount}/{row.totalAnswered})
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-slate-700">
                        {(row.avgElapsedMs / 1000).toFixed(1)}s
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono-num font-bold text-sky-700">
                        {row.Score}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detailed Skill-Level Domain Champions */}
      {domainChampions.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {lang === 'vi'
                  ? 'Đề xuất Danh hiệu Vinh danh Theo Từng Nhóm Kỹ Năng'
                  : 'Proposed Skill-Level Honor Titles by Competency Domain'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'vi'
                  ? 'EduBot phân tích điểm chính xác và tốc độ từng miền năng lực để đề xuất danh hiệu cho các nhóm xuất sắc.'
                  : 'EduBot evaluates per-domain accuracy and speed to award specialized digital citizen titles.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {domainChampions.map((award) => {
              const domain =
                COMPETENCY_DOMAINS.find((d) => d.id === award.domainId) ??
                COMPETENCY_DOMAINS[0];
              return (
                <div
                  key={`${award.domainId}-${award.groupId}`}
                  className="border border-slate-200 rounded-xl p-4 space-y-2 bg-slate-50/40"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium truncate">
                      {domain.number}. {award.domainName}
                    </span>
                    <span className="font-mono-num font-bold text-slate-900 shrink-0">
                      {award.domainScore} {lang === 'vi' ? 'đ' : 'pts'}
                    </span>
                  </div>
                  <div className={`flex items-center gap-1.5 text-sm font-bold ${domain.textClass}`}>
                    <Award className="w-4 h-4 shrink-0" />
                    <span>{award.honorTitle}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {award.groupId}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {award.skillTierLabel} · {award.accuracyPercent}% ·{' '}
                    {(award.avgElapsedMs / 1000).toFixed(1)}s
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
