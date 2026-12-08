import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Coins,
  Compass,
  Focus,
  Link2,
  Radio,
  RotateCcw,
  Sparkles,
  Tablet,
  Users,
} from 'lucide-react';
import {
  getClassroomGroupAvailablePoints,
  getClassroomGroupAvatarKey,
  getUnlockedClassroomAvatarSummary,
  loadClassroomGroupWallet,
  resetClassroomGroupAvatar,
  resolveClassroomGroupAvatar,
  saveClassroomGroupAvatar,
} from '../shared/classroomAvatar';
import { CopyDict } from '../shared/i18n';
import { formatGroupId } from '../shared/scoring';
import {
  ClassRoom,
  Language,
  LearnerAvatar3DConfig,
  SessionIdentity,
  UiMode,
} from '../shared/types';
import { Avatar3DRenderer } from './Avatar3DRenderer';
import { ClassroomAvatarPickerModal } from './ClassroomAvatarPickerModal';

interface IdentityGateProps {
  classes: ClassRoom[];
  activeSession: SessionIdentity | null;
  classroomGroupScores?: Record<string, number>;
  initialClassId?: string | null;
  initialTabletNumber?: number | null;
  isLockedStudentLink?: boolean;
  preferTenGroupArena?: boolean;
  onConfirmSession: (session: SessionIdentity) => void;
  onEnterTenGroupArena?: (session: SessionIdentity) => void;
  onClearSession: () => void;
  onSwitchToHomeAssessment?: () => void;
  copy: CopyDict;
  lang: Language;
  uiMode: UiMode;
}

const DEFAULT_TEAM_NAMES = [
  'Sao Xanh',
  'Tia Chớp',
  'Hải Âu',
  'Robot Nhí',
  'Họa Mi',
  'Mặt Trời',
  'Đại Dương',
  'Cánh Diều',
  'Bình Minh',
  'Khám Phá',
];

export function IdentityGate({
  classes,
  activeSession,
  classroomGroupScores = {},
  initialClassId,
  initialTabletNumber,
  isLockedStudentLink = false,
  preferTenGroupArena = false,
  onConfirmSession,
  onEnterTenGroupArena,
  onClearSession,
  onSwitchToHomeAssessment,
  copy,
  lang,
  uiMode,
}: IdentityGateProps) {
  const defaultTablet = activeSession?.tabletNumber || initialTabletNumber || 3;
  const [selectedClassId, setSelectedClassId] = useState(
    activeSession?.classId || initialClassId || classes[0]?.id || '',
  );
  const [tabletNumber, setTabletNumber] = useState<number>(defaultTablet);
  const [groupName, setGroupName] = useState<string>(
    activeSession?.groupName ||
      DEFAULT_TEAM_NAMES[defaultTablet - 1] ||
      DEFAULT_TEAM_NAMES[2],
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [avatarConfig, setAvatarConfig] = useState<LearnerAvatar3DConfig>(() =>
    resolveClassroomGroupAvatar(
      activeSession?.classId || initialClassId || classes[0]?.id || 'DEFAULT',
      defaultTablet,
      activeSession?.avatar3d,
    ),
  );
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);

  // Sync displayed 3D avatar whenever student changes Class or Tablet number
  useEffect(() => {
    const cls = selectedClassId.trim().toUpperCase() || 'DEFAULT';
    const override =
      activeSession &&
      activeSession.classId.trim().toUpperCase() === cls &&
      activeSession.tabletNumber === tabletNumber
        ? activeSession.avatar3d
        : undefined;
    setAvatarConfig(resolveClassroomGroupAvatar(cls, tabletNumber, override));
  }, [activeSession, selectedClassId, tabletNumber]);

  useEffect(() => {
    if (initialClassId && !activeSession) {
      setSelectedClassId(initialClassId);
    }
  }, [initialClassId, activeSession]);

  useEffect(() => {
    if (!activeSession && !initialClassId && classes.length > 0) {
      setSelectedClassId((prev) =>
        prev && classes.some((c) => c.id === prev) ? prev : classes[0].id,
      );
    }
  }, [classes, activeSession, initialClassId]);

  useEffect(() => {
    if (
      initialTabletNumber &&
      initialTabletNumber >= 1 &&
      initialTabletNumber <= 10 &&
      !activeSession
    ) {
      setTabletNumber(initialTabletNumber);
      setGroupName((prev) =>
        !prev || DEFAULT_TEAM_NAMES.includes(prev)
          ? DEFAULT_TEAM_NAMES[initialTabletNumber - 1] ?? `Nhóm ${initialTabletNumber}`
          : prev,
      );
    }
  }, [initialTabletNumber, activeSession]);

  const handleTabletPick = (num: number) => {
    setTabletNumber(num);
    if (!groupName || DEFAULT_TEAM_NAMES.includes(groupName)) {
      setGroupName(DEFAULT_TEAM_NAMES[num - 1] ?? `Nhóm ${num}`);
    }
  };

  const handleSaveCustomAvatar = (nextCfg: LearnerAvatar3DConfig) => {
    const cls = selectedClassId.trim().toUpperCase() || 'DEFAULT';
    const saved = saveClassroomGroupAvatar(cls, tabletNumber, nextCfg);
    setAvatarConfig(saved);
  };

  const buildValidatedSession = (): SessionIdentity | null => {
    const cleanClass = selectedClassId.trim().toUpperCase();
    const cleanGroup = groupName.trim();
    if (!cleanClass) {
      setErrorMsg(
        lang === 'vi'
          ? 'Vui lòng chọn hoặc nhập Mã lớp học trước khi bắt đầu.'
          : 'Please select or enter a Class Code first.',
      );
      return null;
    }
    if (!cleanGroup) {
      setErrorMsg(
        lang === 'vi'
          ? 'Vui lòng nhập Tên nhóm của em trên máy tính bảng này.'
          : 'Please enter your Team / Group Name.',
      );
      return null;
    }
    setErrorMsg('');
    const savedAvatar = saveClassroomGroupAvatar(cleanClass, tabletNumber, avatarConfig);
    return {
      classId: cleanClass,
      tabletNumber,
      groupName: cleanGroup,
      groupId: formatGroupId(tabletNumber, cleanGroup),
      avatar3d: savedAvatar,
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const built = buildValidatedSession();
    if (!built) return;
    if (preferTenGroupArena && onEnterTenGroupArena) {
      onEnterTenGroupArena(built);
    } else {
      onConfirmSession(built);
    }
  };

  const handleQuickEnterArena10 = () => {
    const built = buildValidatedSession();
    if (!built) return;
    if (onEnterTenGroupArena) {
      onEnterTenGroupArena(built);
    } else {
      onConfirmSession(built);
    }
  };

  return (
    <section className="max-w-4xl mx-auto space-y-5">
      {/* Mode Choice Banner (Only shown when NOT opened from a teacher-locked classroom link) */}
      {!isLockedStudentLink && onSwitchToHomeAssessment && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="p-4 rounded-2xl border-2 border-sky-600 bg-sky-50/60 flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Focus className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-sm font-bold text-slate-900">
                  {lang === 'vi'
                    ? 'Trên Lớp · Tập trung'
                    : 'Classroom Focus'}
                </p>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-sky-600 text-white">
                  {lang === 'vi' ? 'Mặc định' : 'Default'}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {lang === 'vi'
                  ? 'Làm bài nhóm tự chủ hoặc trình chiếu trực tiếp theo lớp & Máy (01–10).'
                  : 'Self-paced group lessons or live teacher quiz by Class & Tablet (01–10).'}
              </p>
            </div>
          </div>

          {onEnterTenGroupArena && (
            <button
              type="button"
              onClick={handleQuickEnterArena10}
              className={`text-left p-4 rounded-2xl border transition-all flex items-start justify-between gap-2.5 cursor-pointer ${
                preferTenGroupArena
                  ? 'border-2 border-teal-600 bg-teal-50/70'
                  : 'border-teal-200 bg-white hover:border-teal-500 hover:bg-teal-50/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-bold text-slate-900">
                      {lang === 'vi'
                        ? 'Chế độ 10 Nhóm · Chơi & Học'
                        : '10-Group Arena · Play & Learn'}
                    </p>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">
                      {lang === 'vi' ? 'Mới' : 'New'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {lang === 'vi'
                      ? 'Đấu trường 10 máy tính bảng: chặng ngắn bấm giờ, luân phiên cầm máy, xếp hạng tức thì & Top 3!'
                      : '10-tablet timed arena: short stages, teammate rotation, live rankings & Top 3 podium!'}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-teal-700 shrink-0 mt-1" />
            </button>
          )}

          <button
            type="button"
            onClick={onSwitchToHomeAssessment}
            className="text-left p-4 rounded-2xl border border-emerald-200 bg-white hover:border-emerald-500 hover:bg-emerald-50/40 transition-all flex items-start justify-between gap-2.5 cursor-pointer"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <span>
                    {lang === 'vi'
                      ? 'Ở Nhà · Tự Đánh Giá 24 NL'
                      : 'At Home · 24-Skill Check'}
                  </span>
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {lang === 'vi'
                    ? 'Đăng nhập Google để tự rèn luyện 24 năng lực số (144 bài tập mở khóa theo cấp).'
                    : 'Google Sign-In to practice 24 digital competencies (144 progressive exercises).'}
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-emerald-700 shrink-0 mt-1" />
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-sky-700">
              {lang === 'vi'
                ? 'Bước 1 · Chế độ Tập trung Trên lớp (10 Máy tính bảng dùng chung)'
                : 'Step 1 · Classroom Focus Mode (Shared Tablets)'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 text-balance">
              {copy.step1Title}
            </h1>
            <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
              {copy.step1Subtitle}
            </p>
          </div>
          {isLockedStudentLink && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-xs font-bold text-sky-800">
              <Focus className="w-3.5 h-3.5" />
              <span>{lang === 'vi' ? 'Chế độ Tập trung Trên lớp' : 'Classroom Focus Locked'}</span>
            </span>
          )}
        </div>

        {(initialClassId || initialTabletNumber) && !activeSession && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs sm:text-sm text-sky-900">
            <Link2 className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <span>
              {lang === 'vi'
                ? `Đã nhận thông tin từ link giáo viên: Lớp ${initialClassId ?? selectedClassId}${
                    initialTabletNumber
                      ? ` · Máy ${String(initialTabletNumber).padStart(2, '0')}`
                      : ''
                  }. Kiểm tra lại tên nhóm rồi bấm Bắt đầu!`
                : `Joined via teacher link: Class ${initialClassId ?? selectedClassId}${
                    initialTabletNumber
                      ? ` · Tablet ${String(initialTabletNumber).padStart(2, '0')}`
                      : ''
                  }. Verify your team name and start!`}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Class selection */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="class-code-select"
                className="flex items-center gap-2 text-sm font-semibold text-slate-900"
              >
                <Users className="w-4 h-4 text-sky-600" />
                <span>{copy.classCodeLabel}</span>
              </label>
              {initialClassId && (
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">
                  {lang === 'vi'
                    ? `Đã khóa vào lớp ${initialClassId} theo link giáo viên`
                    : `Locked to class ${initialClassId} by teacher link`}
                </span>
              )}
            </div>

            {classes.length === 0 ? (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm text-slate-500">
                {lang === 'vi'
                  ? 'Đang đồng bộ danh sách lớp học mới nhất từ giáo viên...'
                  : 'Loading latest classes from your teacher...'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(initialClassId
                  ? classes.filter((c) => c.id === initialClassId)
                  : classes
                ).map((cls) => {
                  const selected = selectedClassId === cls.id;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      disabled={Boolean(initialClassId)}
                      onClick={() => setSelectedClassId(cls.id)}
                      className={`text-left p-4 rounded-xl border transition-colors min-h-[56px] ${
                        initialClassId ? 'cursor-default' : 'cursor-pointer'
                      } ${
                        selected
                          ? 'border-sky-600 bg-sky-50/70 text-slate-900'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-sm font-bold text-sky-700">
                          {cls.id}
                        </span>
                        {selected && <Check className="w-4 h-4 text-sky-600" />}
                      </div>
                      <p className="text-sm font-medium text-slate-900 mt-1 truncate">
                        {cls.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {cls.grade} · {cls.teacherName}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {!initialClassId && (
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <input
                  id="class-code-select"
                  type="text"
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value.toUpperCase())}
                  placeholder={classes[0]?.id || 'LOP-8A'}
                  className="w-full sm:w-64 px-3.5 py-2.5 text-sm font-mono-num font-semibold border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <span className="text-xs text-slate-500">
                  {lang === 'vi'
                    ? 'Nhập Mã lớp giáo viên cung cấp hoặc mở link tham gia lớp.'
                    : 'Enter the Class Code shared by your teacher or open their join link.'}
                </span>
              </div>
            )}
          </div>

          {/* 10 Shared Tablets Grid */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Tablet className="w-4 h-4 text-sky-600" />
                <span>{copy.tabletSelectLabel}</span>
              </span>
              <span className="text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-lg">
                {lang === 'vi'
                  ? '🔒 Tiến độ & điểm khóa theo Mã lớp + Số máy (đổi tên nhóm không làm mới bài)'
                  : '🔒 Progress & scores lock to Class + Tablet (renaming team never resets attempts)'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => {
                const selected = tabletNumber === num;
                const pad = String(num).padStart(2, '0');
                const activeCls = selectedClassId.trim().toUpperCase() || 'DEFAULT';
                const slotKey = getClassroomGroupAvatarKey(activeCls, num);
                const slotWallet = loadClassroomGroupWallet(
                  activeCls,
                  num,
                  classroomGroupScores[slotKey] ?? 0,
                );
                const slotAvatar = selected ? avatarConfig : slotWallet.equipped;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handleTabletPick(num)}
                    className={`flex items-center gap-2 rounded-xl border transition-all cursor-pointer font-semibold tabular-nums ${
                      uiMode === 'kid' ? 'py-2 px-2.5 text-sm sm:text-base' : 'py-2 px-2.5 text-sm'
                    } ${
                      selected
                        ? 'bg-sky-600 border-sky-600 text-white shadow-sm ring-2 ring-sky-200'
                        : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-sky-50/50 hover:border-sky-300'
                    }`}
                  >
                    <Avatar3DRenderer
                      config={slotAvatar}
                      size="xs"
                      className={`shrink-0 ${selected ? 'border-white/60' : ''}`}
                    />
                    <div className="min-w-0 text-left leading-tight">
                      <div className="truncate">
                        {lang === 'vi' ? `Máy ${pad}` : `Tab ${pad}`}
                      </div>
                      {slotWallet.totalEarnedPoints > 0 && (
                        <div
                          className={`text-[10px] font-extrabold truncate ${
                            selected ? 'text-amber-200' : 'text-amber-700'
                          }`}
                        >
                          {slotWallet.totalEarnedPoints.toLocaleString('vi-VN')}đ
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Team 3D Avatar & Point-Redemption Wallet Card */}
          {(() => {
            const activeCls = selectedClassId.trim().toUpperCase() || 'DEFAULT';
            const slotKey = getClassroomGroupAvatarKey(activeCls, tabletNumber);
            const observedPts = classroomGroupScores[slotKey] ?? 0;
            const activeWallet = loadClassroomGroupWallet(activeCls, tabletNumber, observedPts);
            const availPts = getClassroomGroupAvailablePoints(activeWallet);
            const summary = getUnlockedClassroomAvatarSummary(activeWallet);
            const canBuyNow = Boolean(summary.nextTarget && summary.nextTarget.canUnlock);
            return (
              <div className="rounded-2xl border-2 border-indigo-200/80 bg-gradient-to-r from-sky-50 via-indigo-50/70 to-violet-50/60 p-4 flex flex-col sm:flex-row items-center gap-4">
                <Avatar3DRenderer
                  config={avatarConfig}
                  size="md"
                  interactive
                  className="shrink-0"
                  label={`${activeCls} - Máy ${String(tabletNumber).padStart(2, '0')}`}
                />
                <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold uppercase tracking-wide">
                      <Sparkles className="w-3 h-3" />
                      <span>{lang === 'vi' ? 'Tủ Đồ Avatar 3D Nhóm' : 'Team 3D Wardrobe'}</span>
                    </span>
                    <span className="text-xs font-bold text-indigo-800 font-mono-num">
                      {activeCls} ·{' '}
                      {lang === 'vi'
                        ? `Máy ${String(tabletNumber).padStart(2, '0')}`
                        : `Tab ${String(tabletNumber).padStart(2, '0')}`}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold tabular-nums">
                      <Coins className="w-3 h-3 text-amber-600" />
                      <span>
                        {lang === 'vi'
                          ? `Điểm đổi đồ: ${availPts.toLocaleString('vi-VN')}đ`
                          : `Redeem: ${availPts} pts`}
                      </span>
                    </span>
                  </div>
                  <p className="text-sm font-extrabold text-slate-900 truncate">
                    {groupName.trim() || `Nhóm ${tabletNumber}`}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      · {lang === 'vi'
                        ? `Đã mở ${summary.unlockedCount}/${summary.totalCount} món · Tổng tích lũy ${activeWallet.totalEarnedPoints.toLocaleString('vi-VN')}đ`
                        : `${summary.unlockedCount}/${summary.totalCount} unlocked · ${activeWallet.totalEarnedPoints} earned`}
                    </span>
                  </p>
                  <p className="text-xs text-slate-600">
                    {canBuyNow && summary.nextTarget
                      ? lang === 'vi'
                        ? `🎉 Nhóm đã đủ điểm đổi "${summary.nextTarget.item.nameVi}" (${summary.nextTarget.cost.toLocaleString('vi-VN')}đ)! Không cần chuỗi ngày học.`
                        : `🎉 Enough points to unlock "${summary.nextTarget.item.nameEn}" (${summary.nextTarget.cost} pts)! No streak needed.`
                      : summary.nextTarget
                        ? lang === 'vi'
                          ? `Mục tiêu tiếp theo: "${summary.nextTarget.item.nameVi}" (${summary.nextTarget.cost.toLocaleString('vi-VN')}đ — thiếu ${summary.nextTarget.missingPoints.toLocaleString('vi-VN')}đ). Đổi đồ không trừ điểm BXH lớp!`
                          : `Next goal: "${summary.nextTarget.item.nameEn}" (${summary.nextTarget.cost} pts — need +${summary.nextTarget.missingPoints}).`
                        : lang === 'vi'
                          ? '🏆 Tuyệt vời! Nhóm em đã sưu tập trọn bộ 22 vật phẩm 3D Công dân Số!'
                          : '🏆 Amazing! Your team collected all 22 3D items!'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowAvatarPicker(true)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold text-white shadow-xs cursor-pointer ${
                      canBuyNow
                        ? 'bg-amber-500 hover:bg-amber-600 animate-pulse'
                        : 'bg-indigo-600 hover:bg-indigo-700'
                    }`}
                  >
                    <Coins className="w-4 h-4" />
                    <span>
                      {canBuyNow
                        ? lang === 'vi'
                          ? 'Đổi trang phục 3D ngay!'
                          : 'Redeem 3D Outfit!'
                        : lang === 'vi'
                          ? 'Tủ đồ & Đổi 3D'
                          : '3D Wardrobe'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Group Name */}
          <div className="space-y-2">
            <label
              htmlFor="group-name-input"
              className="block text-sm font-semibold text-slate-900"
            >
              {copy.groupNameLabel}
            </label>
            <input
              id="group-name-input"
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder={copy.groupNamePlaceholder}
              className={`w-full px-4 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                uiMode === 'kid' ? 'py-3.5 text-base font-medium' : 'py-2.5 text-sm'
              }`}
            />
            <p className="text-xs text-slate-500">
              {lang === 'vi'
                ? 'Lưu ý: Nhập đúng Tên nhóm hoặc Họ tên thành viên nhóm em (VD: Nhóm 1 - An, Bình) để thầy/cô dễ nhận biết bài làm và không bị trùng với ca học khác.'
                : 'Tip: Enter your exact Team Name or student names so your teacher can clearly track your group’s work.'}
            </p>
          </div>

          {errorMsg && (
            <p role="alert" className="text-sm font-medium text-rose-700">
              {errorMsg}
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100">
            {activeSession ? (
              <button
                type="button"
                onClick={onClearSession}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{copy.switchShiftBtn}</span>
              </button>
            ) : (
              <span className="text-xs text-slate-500">
                {lang === 'vi'
                  ? 'Thông tin định danh được lưu an toàn trên máy này.'
                  : 'Identity is saved locally for this tablet shift.'}
              </span>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {onEnterTenGroupArena && !preferTenGroupArena && (
                <button
                  type="button"
                  onClick={handleQuickEnterArena10}
                  className={`inline-flex items-center gap-2 px-5 font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-300 rounded-xl transition-colors cursor-pointer ${
                    uiMode === 'kid' ? 'py-3.5 text-base' : 'py-2.5 text-sm'
                  }`}
                >
                  <Radio className="w-4 h-4 text-teal-600" />
                  <span>
                    {lang === 'vi' ? 'Vào 10 Nhóm · Chơi & Học' : 'Enter 10-Group Arena'}
                  </span>
                </button>
              )}

              <button
                type="submit"
                className={`inline-flex items-center gap-2 px-6 font-semibold text-white rounded-xl transition-colors cursor-pointer ${
                  preferTenGroupArena
                    ? 'bg-teal-600 hover:bg-teal-700'
                    : 'bg-sky-600 hover:bg-sky-700'
                } ${uiMode === 'kid' ? 'py-3.5 text-base' : 'py-2.5 text-sm'}`}
              >
                <span>
                  {preferTenGroupArena
                    ? lang === 'vi'
                      ? 'Vào Đấu Trường 10 Nhóm'
                      : 'Join 10-Group Arena'
                    : copy.startMissionBtn}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>
      </div>

      {showAvatarPicker && (
        <ClassroomAvatarPickerModal
          classId={selectedClassId.trim().toUpperCase() || 'DEFAULT'}
          tabletNumber={tabletNumber}
          groupName={groupName.trim() || `Nhóm ${tabletNumber}`}
          observedEarnedPoints={
            classroomGroupScores[
              getClassroomGroupAvatarKey(
                selectedClassId.trim().toUpperCase() || 'DEFAULT',
                tabletNumber,
              )
            ] ?? 0
          }
          initialConfig={avatarConfig}
          lang={lang}
          onSave={handleSaveCustomAvatar}
          onResetDefault={() =>
            resetClassroomGroupAvatar(
              selectedClassId.trim().toUpperCase() || 'DEFAULT',
              tabletNumber,
            )
          }
          onClose={() => setShowAvatarPicker(false)}
        />
      )}
    </section>
  );
}
