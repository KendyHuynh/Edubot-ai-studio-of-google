import {
  Award,
  CalendarCheck,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Lock,
  Play,
  Shield,
  Sparkles,
  Star,
  Target,
} from 'lucide-react';
import {
  computePrestigeAndBadges,
  DAILY_CHALLENGE_BONUS_XP,
  DAILY_XP_CAP,
  DomainBadgeTier,
  getDailyXpStatus,
  getNextLevelRoadmap,
} from '../shared/assessmentProgression';
import {
  AVATAR_3D_ITEMS,
  computeEarnedLevelBadges,
  getAvailableAvatarPoints,
  getUnlockedAvatarIds,
  LEVEL_MILESTONE_BADGES,
  resolveProfileAvatar3D,
} from '../shared/avatar3dCatalog';
import { ExpansionUnlockSummary } from '../shared/assessmentEngine';
import { Language, LearnerProfile } from '../shared/types';
import { Avatar3DRenderer } from './Avatar3DRenderer';

interface AssessmentMasteryDashboardProps {
  profile: LearnerProfile;
  unlockSummary: ExpansionUnlockSummary;
  lang: Language;
  onStartDailyChallenge: () => void;
  onStartMasteryPack: (level: 5 | 6) => void;
  onOpenAvatarStudio?: () => void;
}

const TIER_STYLES: Record<
  DomainBadgeTier,
  { badge: string; labelVi: string; labelEn: string; border: string }
> = {
  locked: {
    badge: 'bg-slate-100 text-slate-500',
    labelVi: 'Chưa mở',
    labelEn: 'Locked',
    border: 'border-slate-200 bg-slate-50/70',
  },
  bronze: {
    badge: 'bg-orange-100 text-orange-800',
    labelVi: 'Hạng Đồng',
    labelEn: 'Bronze',
    border: 'border-orange-200 bg-orange-50/40',
  },
  silver: {
    badge: 'bg-slate-200 text-slate-800',
    labelVi: 'Hạng Bạc',
    labelEn: 'Silver',
    border: 'border-slate-300 bg-slate-50',
  },
  gold: {
    badge: 'bg-amber-100 text-amber-800',
    labelVi: 'Hạng Vàng',
    labelEn: 'Gold',
    border: 'border-amber-300 bg-amber-50/60',
  },
  diamond: {
    badge: 'bg-indigo-600 text-white',
    labelVi: 'Kim Cương',
    labelEn: 'Diamond',
    border: 'border-indigo-300 bg-indigo-50/60',
  },
};

export function AssessmentMasteryDashboard({
  profile,
  unlockSummary,
  lang,
  onStartDailyChallenge,
  onStartMasteryPack,
  onOpenAvatarStudio,
}: AssessmentMasteryDashboardProps) {
  const daily = getDailyXpStatus(profile);
  const prestige = computePrestigeAndBadges(profile);
  const roadmap = getNextLevelRoadmap(profile);
  const packL5 = unlockSummary.packs.find((p) => p.level === 5);
  const packL6 = unlockSummary.packs.find((p) => p.level === 6);
  const levelBadgesEval = computeEarnedLevelBadges(profile);
  const earnedLevelMap = new Map(levelBadgesEval.badges.map((b) => [b.level, b.earnedAt]));
  const availableAvatarXp = getAvailableAvatarPoints(profile);
  const unlockedAvatarCount = getUnlockedAvatarIds(profile).length;
  const avatarCfg = resolveProfileAvatar3D(profile);

  const dailyPct = Math.min(100, Math.round((daily.earnedToday / Math.max(1, DAILY_XP_CAP)) * 100));

  return (
    <div className="space-y-4">
      {/* Row 1: Daily Challenge + Streak + Sustainable Daily XP Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50/60 p-5 shadow-xs space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-black text-white">
                  <CalendarCheck className="w-3.5 h-3.5" />
                  {lang === 'vi' ? `THỬ THÁCH HÔM NAY · ${daily.dateKey}` : `DAILY CHALLENGE · ${daily.dateKey}`}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-extrabold text-orange-800 border border-orange-200">
                  <Flame className="w-3.5 h-3.5 text-orange-600" />
                  {lang === 'vi'
                    ? `Chuỗi ${daily.streakDays} ngày (Kỷ lục: ${daily.bestStreakDays})`
                    : `${daily.streakDays}-day Streak (Best: ${daily.bestStreakDays})`}
                </span>
              </div>
              <h3 className="text-lg font-extrabold text-slate-900">
                {lang === 'vi'
                  ? '6 câu hỏi tổng hợp 6 Miền năng lực mỗi ngày'
                  : '6 Curated Questions Across All 6 Domains Daily'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {lang === 'vi'
                  ? `Mỗi ngày mở 1 bộ 6 câu mới ưu tiên phần em chưa làm. Đạt ≥ 50% để nhận thưởng +${DAILY_CHALLENGE_BONUS_XP} XP (ngoài hạn mức ngày) và cộng chuỗi ngày học!`
                  : `Fresh 6-question set each day prioritizing unmastered skills. Score ≥ 50% for +${DAILY_CHALLENGE_BONUS_XP} Bonus XP and extend your streak!`}
              </p>
            </div>

            {daily.dailyChallengeDone ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100 border border-emerald-300 px-3.5 py-2 text-xs font-extrabold text-emerald-800 shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {lang === 'vi' ? 'Đã xong hôm nay ✓' : 'Done Today ✓'}
              </span>
            ) : (
              <button
                type="button"
                onClick={onStartDailyChallenge}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-sm cursor-pointer shrink-0"
              >
                <Play className="w-4 h-4" />
                {lang === 'vi' ? `Làm ngay (+${DAILY_CHALLENGE_BONUS_XP} XP)` : `Play Now (+${DAILY_CHALLENGE_BONUS_XP} XP)`}
              </button>
            )}
          </div>

          {/* Sustainable Daily XP Cap Meter */}
          <div className="rounded-xl border border-amber-200/80 bg-white/90 p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700">
                {lang === 'vi'
                  ? `Hạn mức XP thưởng bền vững hôm nay (${daily.activeDaysCount} ngày đã học)`
                  : `Sustainable Daily XP Cap (${daily.activeDaysCount} active study days)`}
              </span>
              <span className="font-extrabold tabular-nums text-amber-800">
                {daily.earnedToday} / {daily.cap} XP
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-amber-100">
              <div
                className={`h-full rounded-full transition-all ${
                  daily.capReached ? 'bg-emerald-600' : 'bg-amber-500'
                }`}
                style={{ width: `${dailyPct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              {daily.capReached
                ? lang === 'vi'
                  ? 'Em đã đạt tối đa 600 XP thưởng hôm nay — vẫn có thể luyện tập & mở khóa kỹ năng L5–L6 không giới hạn, quay lại ngày mai để nhận tiếp XP nhé!'
                  : 'You hit today’s 600 XP reward cap — keep practicing & mastering L5–L6 freely, and return tomorrow for fresh XP!'
                : lang === 'vi'
                ? `Còn ${daily.remainingCap} XP thưởng hôm nay. Học đều mỗi ngày giúp lên Cấp 5 & Cấp 6 nhanh hơn cày dồn 1 hôm!`
                : `${daily.remainingCap} reward XP remaining today. Steady daily practice unlocks L5 & L6 faster than cramming!`}
            </p>
          </div>
        </div>

        {/* Right: Prestige Stars & Season Status */}
        <div className="lg:col-span-5 rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-violet-50/60 p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-black text-white">
                <Crown className="w-3.5 h-3.5" />
                {lang === 'vi' ? prestige.seasonLabelVi : prestige.seasonLabelEn}
              </span>
              <span className="text-xs font-extrabold text-indigo-700 tabular-nums">
                {prestige.uniqueMasteredExercises}/{unlockSummary.totalBankSize}{' '}
                {lang === 'vi' ? 'câu mới' : 'unique'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pt-0.5">
              {Array.from({ length: prestige.maxStars }, (_, i) => {
                const earned = i < prestige.stars;
                return (
                  <Star
                    key={i}
                    className={`w-6 h-6 ${
                      earned
                        ? 'text-amber-500 fill-amber-400'
                        : 'text-slate-300 fill-slate-100'
                    }`}
                  />
                );
              })}
              <span className="ml-1.5 text-sm font-extrabold text-slate-900">
                {lang === 'vi' ? prestige.titleVi : prestige.titleEn}
              </span>
            </div>

            <div className="space-y-1 pt-1">
              {prestige.milestones.map((m) => (
                <div
                  key={m.star}
                  className={`flex items-start gap-2 rounded-lg px-2 py-1 text-[11px] ${
                    m.achieved
                      ? 'bg-emerald-50/90 text-emerald-900 font-semibold'
                      : 'text-slate-600'
                  }`}
                >
                  <span className="shrink-0 font-black">
                    {m.achieved ? '★' : '☆'}
                  </span>
                  <span>
                    <strong className="font-bold">
                      {lang === 'vi' ? m.titleVi : m.titleEn}:
                    </strong>{' '}
                    {lang === 'vi' ? m.descVi : m.descEn}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Row 1.5: 3D Character Avatar Studio Preview + 6 Automatic Level Milestone Badges (L1 -> L6) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 3D Character Showcase Card */}
        <div className="lg:col-span-5 rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-sky-50/70 p-5 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex items-start gap-4">
            <Avatar3DRenderer
              config={avatarCfg}
              size="lg"
              interactive
              className="shrink-0"
              label={profile.fullName}
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                <Sparkles className="w-3 h-3" />
                {lang === 'vi' ? 'NHÂN VẬT 3D & TRANG PHỤC' : '3D CHARACTER & GEAR'}
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                {lang === 'vi'
                  ? 'Cày XP Đổi Trang Phục 3D'
                  : 'Earn XP for 3D Costumes'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {lang === 'vi'
                  ? 'Tùy biến nhân vật 3D với trang phục, phụ kiện, hào quang & chọn làm Ảnh đại diện Hồ sơ (đổi không trừ Tổng XP!).'
                  : 'Customize your 3D avatar with outfits, headgear & auras and equip as your profile avatar (never lowers Total XP!).'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 border border-indigo-100 px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-sky-800">
              <Coins className="w-4 h-4 text-amber-500" />
              <span className="font-mono-num">
                {availableAvatarXp.toLocaleString('vi-VN')} XP
              </span>
              <span className="font-semibold text-slate-500">
                {lang === 'vi' ? 'khả dụng' : 'available'}
              </span>
            </span>
            <span className="font-bold text-indigo-700 tabular-nums">
              {unlockedAvatarCount}/{AVATAR_3D_ITEMS.length}{' '}
              {lang === 'vi' ? 'vật phẩm' : 'items'}
            </span>
          </div>

          {onOpenAvatarStudio && (
            <button
              type="button"
              onClick={onOpenAvatarStudio}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-xs cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {lang === 'vi'
                  ? 'Mở Xưởng Nhân Vật 3D & Đổi Trang Phục'
                  : 'Open 3D Avatar Studio & Costume Shop'}
              </span>
            </button>
          )}
        </div>

        {/* 6 Automatic Level Milestone Badges (L1 -> L6) */}
        <div className="lg:col-span-7 rounded-2xl border border-amber-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-600" />
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  {lang === 'vi'
                    ? `Huy Hiệu Tự Phát Theo Cấp Độ (${levelBadgesEval.badges.length}/6 đã nhận)`
                    : `Automatic Level Milestone Badges (${levelBadgesEval.badges.length}/6 Earned)`}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {lang === 'vi'
                    ? 'Hệ thống tự động phát huy hiệu danh dự ngay khi em chạm mốc Cấp 1 → Cấp 6.'
                    : 'Automatically issued by the system as soon as you reach Level 1 → Level 6.'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {LEVEL_MILESTONE_BADGES.map((spec) => {
              const earnedAt = earnedLevelMap.get(spec.level);
              const unlocked = Boolean(earnedAt);
              return (
                <div
                  key={spec.id}
                  className={`rounded-xl border p-3 flex items-start gap-2.5 transition ${
                    unlocked
                      ? 'border-amber-200 bg-gradient-to-br from-amber-50/70 to-white'
                      : 'border-slate-200 bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 shadow-2xs ${
                      unlocked ? 'text-white' : 'bg-slate-200 text-slate-500'
                    }`}
                    style={
                      unlocked
                        ? {
                            background: `linear-gradient(135deg, ${spec.accentHex}, ${spec.secondaryHex})`,
                          }
                        : undefined
                    }
                  >
                    {unlocked ? spec.code : <Lock className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1">
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        {lang === 'vi' ? spec.titleVi : spec.titleEn}
                      </p>
                      {unlocked && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      {unlocked
                        ? lang === 'vi'
                          ? `Đã tự phát · ${new Date(earnedAt!).toLocaleDateString('vi-VN')}`
                          : `Auto-awarded · ${new Date(earnedAt!).toLocaleDateString('en-US')}`
                        : lang === 'vi'
                          ? spec.requirementVi
                          : spec.requirementEn}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: L5 & L6 Mastery Packs + Next-Level Roadmap */}
      <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'vi'
                  ? 'Kho Chuyên Sâu Cấp 5 & Cấp 6 (+96 câu THCS/THPT mới · Tổng 240 bài)'
                  : 'Level 5 & Level 6 Mastery Vault (+96 New Challenges · 240 Total)'}
              </h3>
              <p className="text-xs text-slate-500">
                {roadmap.nextLevel
                  ? lang === 'vi'
                    ? `Mục tiêu tiếp theo: ${roadmap.nextLevelNameVi}`
                    : `Next Milestone: ${roadmap.nextLevelNameEn}`
                  : lang === 'vi'
                  ? 'Em đã chinh phục đỉnh cao Cấp 6 · Đại sứ Công dân Số! Tiếp tục sưu tầm 5 Sao Tinh Thông & 6 Huy hiệu Kim Cương!'
                  : 'You reached peak Level 6 · Digital Ambassador! Collect all 5 Prestige Stars & 6 Diamond Domain Badges!'}
              </p>
            </div>
          </div>
        </div>

        {/* Next-Level Checklist (especially helpful for L4 -> L5 and L5 -> L6) */}
        {roadmap.goals.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {roadmap.goals.map((g, idx) => {
              const pct = Math.min(100, Math.round((g.current / Math.max(1, g.target)) * 100));
              return (
                <div
                  key={idx}
                  className={`rounded-xl border p-3 space-y-1.5 ${
                    g.met
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="font-bold text-slate-800 leading-snug">
                      {lang === 'vi' ? g.labelVi : g.labelEn}
                    </span>
                    {g.met && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full ${g.met ? 'bg-emerald-600' : 'bg-indigo-600'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-extrabold tabular-nums text-slate-600">
                    {g.current}/{g.target} {lang === 'vi' ? g.unitVi : g.unitEn}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* L5 & L6 Launch Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {[
            {
              level: 5 as const,
              pack: packL5,
              titleVi: 'Cấp 5 · Thủ lĩnh Số (48 câu mới)',
              titleEn: 'Level 5 · Digital Leader (48 New)',
              descVi:
                'Mở khóa từ Cấp 4 · Kiểm chứng deepfake, sao lưu 3-2-1, Creative Commons, phòng thủ phishing & ứng dụng AI có đạo đức.',
              descEn:
                'Unlocks at Level 4 · Deepfake checks, 3-2-1 backup, Creative Commons, anti-phishing & ethical AI workflows.',
              tone: 'border-indigo-200 bg-indigo-50/50',
              btn: 'bg-indigo-600 hover:bg-indigo-700',
            },
            {
              level: 6 as const,
              pack: packL6,
              titleVi: 'Cấp 6 · Đại sứ Công dân Số (48 câu mới)',
              titleEn: 'Level 6 · Digital Ambassador (48 New)',
              descVi:
                'Mở khóa từ Cấp 5 · Đọc ngang kiểm chứng, ứng cứu tài khoản, bảo vệ PII, thiết kế giải pháp số xanh & quản trị AI học đường.',
              descEn:
                'Unlocks at Level 5 · Lateral reading, incident response, PII privacy, green tech & ethical AI governance.',
              tone: 'border-violet-200 bg-violet-50/50',
              btn: 'bg-violet-700 hover:bg-violet-800',
            },
          ].map((item) => {
            const unlocked = Boolean(item.pack?.unlocked);
            const mastered = item.pack?.masteredCount ?? 0;
            const total = item.pack?.totalCount ?? 48;
            return (
              <div
                key={item.level}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  unlocked ? item.tone : 'border-slate-200 bg-slate-50 opacity-85'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                      {unlocked ? (
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-400" />
                      )}
                      {lang === 'vi' ? item.titleVi : item.titleEn}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-slate-700 border border-slate-200 tabular-nums">
                      {mastered}/{total}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {lang === 'vi' ? item.descVi : item.descEn}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-700">
                    +{item.pack?.xpPerCorrect ?? (item.level === 5 ? 110 : 140)} XP /{' '}
                    {lang === 'vi' ? 'câu mới' : 'fresh item'}
                  </span>
                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => onStartMasteryPack(item.level)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-xs cursor-pointer ${item.btn}`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      {lang === 'vi' ? `Chinh phục L${item.level} (10 câu)` : `Play L${item.level} (10 Qs)`}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
                      <Lock className="w-3.5 h-3.5" />
                      {lang === 'vi'
                        ? `Đạt Cấp ${item.pack?.unlockMinLevel ?? item.level - 1} để mở`
                        : `Reach L${item.pack?.unlockMinLevel ?? item.level - 1} to unlock`}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Row 3: 6 Automatic Domain Badges */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-600" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              {lang === 'vi'
                ? `Huy hiệu Tự động 6 Miền Năng lực (${prestige.earnedDomainBadgesCount}/6 đã mở · ${prestige.diamondDomainsCount} Kim Cương)`
                : `6 Automatic Domain Badges (${prestige.earnedDomainBadgesCount}/6 Earned · ${prestige.diamondDomainsCount} Diamond)`}
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            {lang === 'vi'
              ? 'Đồng → Bạc → Vàng (100% L4) → Kim Cương (100% L5 & có L6)'
              : 'Bronze → Silver → Gold (100% L4) → Diamond (100% L5 & L6)'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {prestige.domainBadges.map((badge) => {
            const st = TIER_STYLES[badge.tier];
            return (
              <div
                key={badge.domainId}
                className={`rounded-xl border p-3 flex items-start justify-between gap-2.5 ${st.border}`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="truncate text-xs font-extrabold text-slate-900">
                      {lang === 'vi' ? badge.badgeTitleVi : badge.badgeTitleEn}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 truncate">
                    {lang === 'vi'
                      ? `Miền ${badge.domainNumber}: ${badge.domainNameVi}`
                      : `Domain ${badge.domainNumber}: ${badge.domainNameEn}`}
                  </p>
                  <div className="text-[10px] font-bold text-slate-500 tabular-nums">
                    {badge.coveredCount}/{badge.totalInDomain} NL · TB L{badge.avgLevel}/6
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${st.badge}`}
                >
                  {lang === 'vi' ? st.labelVi : st.labelEn}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
