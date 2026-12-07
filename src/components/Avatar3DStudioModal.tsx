import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Coins,
  Crown,
  Eye,
  Lock,
  Save,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AVATAR_3D_ITEMS,
  AVATAR_3D_RARITY_META,
  Avatar3DCategory,
  checkAvatarItemEligibility,
  equipAvatarConfigOnProfile,
  getAvailableAvatarPoints,
  getUnlockedAvatarIds,
  LearnerAvatar3DConfig,
  resolveProfileAvatar3D,
  unlockAvatarItemOnProfile,
} from '../shared/avatar3dCatalog';
import { Language, LearnerProfile } from '../shared/types';
import { Avatar3DRenderer } from './Avatar3DRenderer';

interface Avatar3DStudioModalProps {
  profile: LearnerProfile;
  lang: Language;
  saving?: boolean;
  onPersistProfile: (nextProfile: LearnerProfile) => Promise<void> | void;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: Avatar3DCategory; labelVi: string; labelEn: string }> = [
  { id: 'base', labelVi: 'Nhân vật 3D', labelEn: '3D Character' },
  { id: 'outfit', labelVi: 'Trang phục', labelEn: 'Outfits' },
  { id: 'headgear', labelVi: 'Phụ kiện đầu', labelEn: 'Headgear' },
  { id: 'aura', labelVi: 'Hào quang', labelEn: 'Auras' },
  { id: 'companion', labelVi: 'Trợ lý AI', labelEn: 'AI Pets' },
];

export const Avatar3DStudioModal: React.FC<Avatar3DStudioModalProps> = ({
  profile,
  lang,
  saving = false,
  onPersistProfile,
  onClose,
}) => {
  const [activeCategory, setActiveCategory] = useState<Avatar3DCategory>('outfit');
  const [draftConfig, setDraftConfig] = useState<LearnerAvatar3DConfig>(() =>
    resolveProfileAvatar3D(profile),
  );
  const [previewOverride, setPreviewOverride] = useState<Partial<LearnerAvatar3DConfig> | null>(
    null,
  );
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const ownedSet = useMemo(() => new Set(getUnlockedAvatarIds(profile)), [profile]);
  const availablePoints = useMemo(() => getAvailableAvatarPoints(profile), [profile]);
  const activeDays = Math.max(
    profile.totalExercisesDone > 0 ? 1 : 0,
    Math.round(profile.activeDaysCount ?? 0),
  );

  const stageConfig: LearnerAvatar3DConfig = useMemo(
    () => ({
      ...draftConfig,
      ...(previewOverride ?? {}),
    }),
    [draftConfig, previewOverride],
  );

  const categoryItems = useMemo(
    () => AVATAR_3D_ITEMS.filter((item) => item.category === activeCategory),
    [activeCategory],
  );

  const getEquippedIdForCategory = (cfg: LearnerAvatar3DConfig, cat: Avatar3DCategory) => {
    switch (cat) {
      case 'base':
        return cfg.baseId;
      case 'outfit':
        return cfg.outfitId;
      case 'headgear':
        return cfg.headgearId;
      case 'aura':
        return cfg.auraId;
      case 'companion':
        return cfg.companionId;
    }
  };

  const applySlotToConfig = (
    cfg: LearnerAvatar3DConfig,
    cat: Avatar3DCategory,
    id: string,
  ): LearnerAvatar3DConfig => {
    switch (cat) {
      case 'base':
        return { ...cfg, baseId: id };
      case 'outfit':
        return { ...cfg, outfitId: id };
      case 'headgear':
        return { ...cfg, headgearId: id };
      case 'aura':
        return { ...cfg, auraId: id };
      case 'companion':
        return { ...cfg, companionId: id };
    }
  };

  const handleUnlockItem = async (itemId: string) => {
    const res = unlockAvatarItemOnProfile(profile, itemId, true);
    if (!res.ok) {
      setFeedback({
        tone: 'error',
        text: (lang === 'vi' ? res.errorVi : res.errorEn) || 'Chưa đủ điều kiện mở khóa.',
      });
      return;
    }
    const nextCfg = resolveProfileAvatar3D(res.profile);
    // Keep student's draft equipped slots + newly unlocked slot
    const mergedCfg: LearnerAvatar3DConfig = {
      ...draftConfig,
      ...nextCfg,
      useAsProfileAvatar: draftConfig.useAsProfileAvatar,
    };
    const finalProfile: LearnerProfile = {
      ...res.profile,
      avatarConfig: mergedCfg,
    };
    setDraftConfig(mergedCfg);
    setPreviewOverride(null);
    setFeedback({
      tone: 'success',
      text:
        lang === 'vi'
          ? 'Chúc mừng! Em đã đổi thành công vật phẩm 3D mới và tự động trang bị!'
          : 'Unlocked and equipped your new 3D item!',
    });
    await onPersistProfile(finalProfile);
  };

  const handleEquipOwned = (cat: Avatar3DCategory, itemId: string) => {
    setPreviewOverride(null);
    setDraftConfig((prev) => applySlotToConfig(prev, cat, itemId));
    setFeedback(null);
  };

  const handleSaveEquipment = async () => {
    const res = equipAvatarConfigOnProfile(profile, draftConfig);
    if (!res.ok) {
      setFeedback({
        tone: 'error',
        text: (lang === 'vi' ? res.errorVi : res.errorEn) || 'Không thể lưu trang bị.',
      });
      return;
    }
    setPreviewOverride(null);
    await onPersistProfile(res.profile);
    setFeedback({
      tone: 'success',
      text:
        lang === 'vi'
          ? draftConfig.useAsProfileAvatar
            ? 'Đã lưu Nhân vật 3D & đặt làm Ảnh đại diện Hồ sơ thành công!'
            : 'Đã lưu cấu hình Nhân vật 3D thành công!'
          : '3D character and avatar preference saved!',
    });
  };

  const unlockedCount = ownedSet.size;
  const totalCount = AVATAR_3D_ITEMS.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'vi' ? 'Xưởng Nhân vật 3D & Tủ Trang phục XP' : '3D Character & Costume Studio'}
    >
      <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-indigo-50 via-sky-50 to-white">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-600" />
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                {lang === 'vi'
                  ? 'Xưởng Nhân Vật 3D & Tủ Trang Phục XP'
                  : '3D Character Studio & XP Costume Vault'}
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              {lang === 'vi'
                ? `Cày XP đều đặn qua nhiều ngày để mở khóa trang phục Hiếm → Thần thoại (${unlockedCount}/${totalCount} vật phẩm) và chọn làm Ảnh đại diện Hồ sơ!`
                : `Earn XP consistently across study days to unlock Rare → Mythic 3D gear (${unlockedCount}/${totalCount} owned) and set it as your profile avatar!`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            aria-label={lang === 'vi' ? 'Đóng' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: 2-Column Interactive Stage + Catalog */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Left Column: 3D Interactive Stage & Profile Avatar Toggle */}
          <div className="lg:col-span-5 p-5 sm:p-6 bg-slate-50/80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col items-center justify-between gap-5">
            <div className="w-full space-y-4 flex flex-col items-center">
              {/* Budget Strip */}
              <div className="w-full rounded-2xl bg-white border border-sky-200 p-3.5 space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-800">
                    <Coins className="w-4 h-4 text-amber-500" />
                    {lang === 'vi' ? 'Điểm XP đổi trang phục khả dụng' : 'Available Costume XP'}
                  </span>
                  <span className="font-mono-num text-lg font-extrabold text-sky-700">
                    {availablePoints.toLocaleString('vi-VN')} XP
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {lang === 'vi'
                      ? `Tổng XP: ${profile.totalXp.toLocaleString('vi-VN')} · Cấp ${profile.currentLevel}/6 · ${activeDays} ngày học`
                      : `Total XP: ${profile.totalXp.toLocaleString('en-US')} · Lv.${profile.currentLevel}/6 · ${activeDays} days`}
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1 pt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lang === 'vi'
                      ? 'Đổi trang phục KHÔNG trừ Tổng XP hay thứ hạng Bảng Vinh Danh!'
                      : 'Exchanging costumes NEVER reduces your Total XP or Honor Board rank!'}
                  </span>
                </p>
              </div>

              {/* Interactive 3D Character Stage */}
              <div className="relative flex flex-col items-center gap-2">
                <Avatar3DRenderer
                  config={stageConfig}
                  size="stage"
                  interactive
                  label={profile.fullName}
                />
                <p className="text-[11px] font-semibold text-slate-500 text-center">
                  {previewOverride
                    ? lang === 'vi'
                      ? 'Đang xem thử vật phẩm chưa mở khóa · Di chuột để xoay 3D'
                      : 'Previewing locked item · Move cursor to tilt 3D'
                    : lang === 'vi'
                      ? 'Di chuột hoặc chạm lên nhân vật để xoay góc nhìn 3D'
                      : 'Hover or touch character to tilt in 3D'}
                </p>
                {previewOverride && (
                  <button
                    type="button"
                    onClick={() => setPreviewOverride(null)}
                    className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
                  >
                    {lang === 'vi' ? '← Quay lại trang bị hiện tại' : '← Back to equipped gear'}
                  </button>
                )}
              </div>

              {/* Use as Profile Avatar Toggle */}
              <label className="w-full flex items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 px-4 py-3 cursor-pointer hover:border-sky-300">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-slate-900">
                      {lang === 'vi'
                        ? 'Chọn làm Ảnh đại diện Hồ sơ'
                        : 'Use as Student Profile Avatar'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {lang === 'vi'
                        ? 'Hiển thị trên Hồ sơ cá nhân, Bảng Vinh danh & Bảng Giáo viên'
                        : 'Shown on your Profile, Honor Board & Teacher Dashboard'}
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draftConfig.useAsProfileAvatar}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      useAsProfileAvatar: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 accent-sky-600 rounded cursor-pointer"
                />
              </label>
            </div>

            {/* Save Button + Feedback */}
            <div className="w-full space-y-2">
              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
                    feedback.tone === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {feedback.text}
                </div>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveEquipment()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-2xl shadow-sm cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving
                    ? lang === 'vi'
                      ? 'Đang lưu Nhân vật 3D lên Đám mây...'
                      : 'Saving 3D Avatar...'
                    : lang === 'vi'
                      ? 'Lưu Trang Bị & Ảnh Đại Diện 3D'
                      : 'Save 3D Gear & Profile Avatar'}
                </span>
              </button>
            </div>
          </div>

          {/* Right Column: Category Tabs & High-Requirement Costume Shop */}
          <div className="lg:col-span-7 p-5 sm:p-6 flex flex-col gap-4">
            {/* Category Tabs */}
            <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-2xl">
              {CATEGORIES.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setActiveCategory(cat.id);
                      setPreviewOverride(null);
                    }}
                    className={`flex-1 min-w-[96px] px-3 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      active
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang === 'vi' ? cat.labelVi : cat.labelEn}
                  </button>
                );
              })}
            </div>

            {/* Item Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {categoryItems.map((item) => {
                const elig = checkAvatarItemEligibility(profile, item.id);
                if (!elig) return null;
                const rarityMeta = AVATAR_3D_RARITY_META[item.rarity];
                const equippedId = getEquippedIdForCategory(draftConfig, item.category);
                const isEquipped = elig.unlocked && equippedId === item.id;
                const previewCfg = applySlotToConfig(draftConfig, item.category, item.id);

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition ${
                      isEquipped
                        ? 'border-indigo-400 bg-indigo-50/40 ring-2 ring-indigo-200'
                        : elig.unlocked
                          ? 'border-slate-200 bg-white hover:border-sky-300'
                          : elig.canPurchase
                            ? 'border-amber-300 bg-amber-50/30'
                            : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <Avatar3DRenderer
                        config={previewCfg}
                        size="md"
                        className="shrink-0"
                        label={lang === 'vi' ? item.nameVi : item.nameEn}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${rarityMeta.chipClass}`}
                          >
                            {item.rarity === 'mythic' || item.rarity === 'legendary' ? (
                              <Crown className="w-2.5 h-2.5 mr-1" />
                            ) : null}
                            {lang === 'vi' ? rarityMeta.labelVi : rarityMeta.labelEn}
                          </span>
                          {item.xpCost > 0 ? (
                            <span className="font-mono-num text-[11px] font-extrabold text-amber-700">
                              {item.xpCost.toLocaleString('vi-VN')} XP
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold text-emerald-700">
                              {lang === 'vi' ? 'Miễn phí' : 'Free'}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
                          {lang === 'vi' ? item.nameVi : item.nameEn}
                        </h3>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {lang === 'vi' ? item.descriptionVi : item.descriptionEn}
                        </p>
                      </div>
                    </div>

                    {/* High-Requirement Progression Checklist (for locked items) */}
                    {!elig.unlocked && (
                      <div className="rounded-xl bg-white/90 border border-slate-200 p-2.5 space-y-1 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className={elig.meetsLevel ? 'text-emerald-700 font-bold' : 'text-slate-600'}>
                            {elig.meetsLevel ? '✓' : '○'}{' '}
                            {lang === 'vi' ? `Đạt Cấp ${item.minLevel}+` : `Level ${item.minLevel}+`}
                          </span>
                          <span className={elig.meetsActiveDays ? 'text-emerald-700 font-bold' : 'text-slate-600'}>
                            {elig.meetsActiveDays ? '✓' : '○'}{' '}
                            {lang === 'vi' ? `≥ ${item.minActiveDays} ngày học` : `≥ ${item.minActiveDays} days`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={elig.meetsTotalXp ? 'text-emerald-700 font-bold' : 'text-slate-600'}>
                            {elig.meetsTotalXp ? '✓' : '○'}{' '}
                            {lang === 'vi'
                              ? `Tổng ≥ ${item.minTotalXp.toLocaleString('vi-VN')} XP`
                              : `Total ≥ ${item.minTotalXp.toLocaleString('en-US')} XP`}
                          </span>
                          <span className={elig.meetsCost ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                            {elig.meetsCost
                              ? lang === 'vi'
                                ? '✓ Đủ XP đổi'
                                : '✓ Affordable'
                              : lang === 'vi'
                                ? `Thiếu ${elig.missingPoints.toLocaleString('vi-VN')} XP`
                                : `Need +${elig.missingPoints.toLocaleString('en-US')} XP`}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Card Actions */}
                    <div className="flex items-center gap-2 pt-0.5">
                      {elig.unlocked ? (
                        <button
                          type="button"
                          onClick={() => handleEquipOwned(item.category, item.id)}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                            isEquipped
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 hover:bg-indigo-50 text-slate-800 hover:text-indigo-700'
                          }`}
                        >
                          {isEquipped ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{lang === 'vi' ? 'Đang trang bị' : 'Equipped'}</span>
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>{lang === 'vi' ? 'Trang bị ngay' : 'Equip'}</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewOverride({
                                ...(item.category === 'base' ? { baseId: item.id } : {}),
                                ...(item.category === 'outfit' ? { outfitId: item.id } : {}),
                                ...(item.category === 'headgear' ? { headgearId: item.id } : {}),
                                ...(item.category === 'aura' ? { auraId: item.id } : {}),
                                ...(item.category === 'companion' ? { companionId: item.id } : {}),
                              })
                            }
                            className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{lang === 'vi' ? 'Xem thử' : 'Try'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={!elig.canPurchase || saving}
                            onClick={() => void handleUnlockItem(item.id)}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition ${
                              elig.canPurchase
                                ? 'bg-amber-500 hover:bg-amber-600 text-white cursor-pointer shadow-xs'
                                : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {elig.canPurchase ? (
                              <>
                                <Coins className="w-3.5 h-3.5" />
                                <span>
                                  {lang === 'vi'
                                    ? `Đổi ${item.xpCost.toLocaleString('vi-VN')} XP`
                                    : `Unlock (${item.xpCost} XP)`}
                                </span>
                              </>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                <span>{lang === 'vi' ? 'Chưa đủ điều kiện' : 'Locked'}</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
