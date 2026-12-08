import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Coins,
  Eye,
  Lock,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  AVATAR_3D_ITEMS,
  AVATAR_3D_RARITY_META,
  Avatar3DCategory,
  LearnerAvatar3DConfig,
  normalizeAvatar3DConfig,
} from '../shared/avatar3dCatalog';
import {
  checkClassroomItemEligibility,
  ClassroomGroupWallet,
  equipClassroomAvatarConfig,
  getClassroomGroupAvailablePoints,
  loadClassroomGroupWallet,
  resetClassroomGroupAvatar,
  unlockClassroomAvatarItem,
} from '../shared/classroomAvatar';
import { Language } from '../shared/types';
import { Avatar3DRenderer } from './Avatar3DRenderer';

interface ClassroomAvatarPickerModalProps {
  classId: string;
  tabletNumber: number;
  groupName: string;
  /** Latest observed cumulative classroom points earned by this Class + Tablet group */
  observedEarnedPoints?: number;
  initialConfig?: LearnerAvatar3DConfig;
  lang: Language;
  onSave: (nextConfig: LearnerAvatar3DConfig) => void;
  onResetDefault?: () => LearnerAvatar3DConfig;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: Avatar3DCategory; labelVi: string; labelEn: string }> = [
  { id: 'base', labelVi: 'Nhân vật 3D', labelEn: '3D Mascot' },
  { id: 'outfit', labelVi: 'Trang phục', labelEn: 'Outfits' },
  { id: 'headgear', labelVi: 'Phụ kiện đầu', labelEn: 'Headgear' },
  { id: 'aura', labelVi: 'Hào quang', labelEn: 'Auras' },
  { id: 'companion', labelVi: 'Trợ lý AI', labelEn: 'AI Pets' },
];

export const ClassroomAvatarPickerModal: React.FC<ClassroomAvatarPickerModalProps> = ({
  classId,
  tabletNumber,
  groupName,
  observedEarnedPoints = 0,
  lang,
  onSave,
  onResetDefault,
  onClose,
}) => {
  const [activeCategory, setActiveCategory] = useState<Avatar3DCategory>('outfit');
  const [wallet, setWallet] = useState<ClassroomGroupWallet>(() =>
    loadClassroomGroupWallet(classId, tabletNumber, observedEarnedPoints),
  );
  const [draft, setDraft] = useState<LearnerAvatar3DConfig>(() => wallet.equipped);
  const [previewOverride, setPreviewOverride] = useState<Partial<LearnerAvatar3DConfig> | null>(
    null,
  );
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Keep wallet synced if fresh classroom points arrive while modal is open
  useEffect(() => {
    const refreshed = loadClassroomGroupWallet(classId, tabletNumber, observedEarnedPoints);
    setWallet(refreshed);
  }, [classId, observedEarnedPoints, tabletNumber]);

  const availablePoints = useMemo(() => getClassroomGroupAvailablePoints(wallet), [wallet]);
  const ownedSet = useMemo(() => new Set(wallet.unlockedIds), [wallet.unlockedIds]);

  const stageConfig: LearnerAvatar3DConfig = useMemo(
    () =>
      normalizeAvatar3DConfig({
        ...draft,
        ...(previewOverride ?? {}),
        useAsProfileAvatar: true,
      }),
    [draft, previewOverride],
  );

  const items = useMemo(
    () => AVATAR_3D_ITEMS.filter((item) => item.category === activeCategory),
    [activeCategory],
  );

  const getEquippedId = (cfg: LearnerAvatar3DConfig, cat: Avatar3DCategory): string => {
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

  const applySlot = (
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

  const handleEquipOwned = (cat: Avatar3DCategory, itemId: string) => {
    if (!ownedSet.has(itemId)) return;
    setPreviewOverride(null);
    const nextDraft = applySlot(draft, cat, itemId);
    setDraft(nextDraft);
    const updated = equipClassroomAvatarConfig(
      classId,
      tabletNumber,
      nextDraft,
      wallet.totalEarnedPoints,
    );
    setWallet(updated);
    onSave(updated.equipped);
    setFeedback({
      tone: 'ok',
      text: lang === 'vi' ? 'Đã mặc vật phẩm lên nhân vật nhóm!' : 'Equipped on your team mascot!',
    });
  };

  const handleRedeemItem = (itemId: string) => {
    const res = unlockClassroomAvatarItem(
      classId,
      tabletNumber,
      itemId,
      true,
      wallet.totalEarnedPoints,
    );
    if (!res.ok) {
      setFeedback({
        tone: 'err',
        text: res.error || (lang === 'vi' ? 'Chưa đủ điểm để quy đổi.' : 'Not enough points yet.'),
      });
      return;
    }
    setPreviewOverride(null);
    setWallet(res.wallet);
    setDraft(res.wallet.equipped);
    onSave(res.wallet.equipped);
    setFeedback({
      tone: 'ok',
      text:
        lang === 'vi'
          ? 'Quy đổi thành công và đã trang bị ngay cho nhóm! (Tổng điểm Bảng Vinh Danh vẫn giữ nguyên 100%)'
          : 'Redeemed & equipped! Your Class Honor Board score remains unchanged.',
    });
  };

  const handleReset = () => {
    setPreviewOverride(null);
    const def = onResetDefault
      ? onResetDefault()
      : resetClassroomGroupAvatar(classId, tabletNumber);
    const refreshed = loadClassroomGroupWallet(classId, tabletNumber, wallet.totalEarnedPoints);
    setWallet(refreshed);
    setDraft(def);
    onSave(def);
    setFeedback({
      tone: 'ok',
      text:
        lang === 'vi'
          ? 'Đã chuyển về trang phục mặc định (các món nhóm đã đổi vẫn được giữ nguyên trong tủ đồ!).'
          : 'Switched back to starter look (all redeemed items remain unlocked!).',
    });
  };

  const handleSaveAndClose = () => {
    const updated = equipClassroomAvatarConfig(
      classId,
      tabletNumber,
      draft,
      wallet.totalEarnedPoints,
    );
    setWallet(updated);
    onSave(updated.equipped);
    onClose();
  };

  const padTab = String(tabletNumber).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'vi' ? 'Tủ đồ & Quy đổi Avatar 3D Nhóm Lớp' : 'Team 3D Avatar Wardrobe'}
    >
      <div className="bg-white w-full max-w-5xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-600 via-indigo-600 to-violet-600 px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold truncate">
                {lang === 'vi'
                  ? `Tủ Đồ & Quy Đổi Avatar 3D · Lớp ${classId} · Máy ${padTab}`
                  : `Team 3D Avatar Shop · ${classId} · Tab ${padTab}`}
              </h2>
              <p className="text-xs text-sky-100 truncate">
                {lang === 'vi'
                  ? `Nhóm ${groupName} · Dùng điểm lớp tích lũy để đổi trang phục & nhân vật 3D (không cần chuỗi ngày học!)`
                  : `Team ${groupName} · Redeem 3D outfits with accumulated class points (no day-streak required!)`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/20 border border-amber-300/50 text-amber-100 text-xs font-extrabold tabular-nums">
              <Coins className="w-4 h-4 text-amber-300" />
              <span>
                {lang === 'vi'
                  ? `Điểm đổi đồ: ${availablePoints.toLocaleString('vi-VN')}đ`
                  : `Redeemable: ${availablePoints} pts`}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              aria-label={lang === 'vi' ? 'Đóng' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Live 3D Stage & Team Point Wallet */}
          <div className="lg:col-span-5 flex flex-col items-center gap-4">
            <div className="relative">
              <Avatar3DRenderer
                config={stageConfig}
                size="stage"
                interactive
                label={`${classId} - Máy ${padTab} - ${groupName}`}
              />
              {previewOverride && (
                <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500 text-white text-[11px] font-extrabold shadow">
                  <Eye className="w-3.5 h-3.5" />
                  <span>{lang === 'vi' ? 'Đang mặc thử' : 'Trying on'}</span>
                </span>
              )}
            </div>

            <div className="text-center space-y-1">
              <p className="text-xs font-extrabold uppercase tracking-wide text-sky-700">
                {classId} · {lang === 'vi' ? `Máy ${padTab}` : `Tab ${padTab}`}
              </p>
              <p className="text-base font-black text-slate-900">{groupName}</p>
            </div>

            {/* Persistent Team Points Wallet Summary */}
            <div className="w-full grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3 text-center">
                <p className="text-[11px] font-bold text-sky-800 flex items-center justify-center gap-1">
                  <Trophy className="w-3.5 h-3.5 text-sky-600" />
                  <span>{lang === 'vi' ? 'Tổng điểm tích lũy' : 'Total Earned'}</span>
                </p>
                <p className="text-xl font-black text-sky-900 tabular-nums mt-0.5">
                  {wallet.totalEarnedPoints.toLocaleString('vi-VN')}đ
                </p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-center">
                <p className="text-[11px] font-bold text-amber-900 flex items-center justify-center gap-1">
                  <Coins className="w-3.5 h-3.5 text-amber-600" />
                  <span>{lang === 'vi' ? 'Khả dụng đổi đồ' : 'Available'}</span>
                </p>
                <p className="text-xl font-black text-amber-700 tabular-nums mt-0.5">
                  {availablePoints.toLocaleString('vi-VN')}đ
                </p>
              </div>
            </div>

            <div className="w-full rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-[11px] text-emerald-900 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                {lang === 'vi'
                  ? `Đã mở ${wallet.unlockedIds.length}/${AVATAR_3D_ITEMS.length} món · Không yêu cầu chuỗi ngày học (1 tiết/tuần). Đổi trang phục KHÔNG làm trừ điểm trên Bảng Vinh Danh lớp!`
                  : `Unlocked ${wallet.unlockedIds.length}/${AVATAR_3D_ITEMS.length} items · No streak needed. Redeeming NEVER reduces your Honor Board score!`}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              {previewOverride && (
                <button
                  type="button"
                  onClick={() => setPreviewOverride(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-xs font-bold text-amber-900 cursor-pointer"
                >
                  <span>{lang === 'vi' ? 'Tắt mặc thử' : 'Exit Try-On'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'vi' ? 'Mặc bộ cơ bản' : 'Wear Starter Look'}</span>
              </button>
            </div>
          </div>

          {/* Right: 5-Category Point Redemption Wardrobe */}
          <div className="lg:col-span-7 flex flex-col gap-3.5">
            <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-2xl">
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-sky-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang === 'vi' ? cat.labelVi : cat.labelEn}
                  </button>
                );
              })}
            </div>

            {feedback && (
              <div
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                  feedback.tone === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[370px] overflow-y-auto pr-1">
              {items.map((item) => {
                const elig = checkClassroomItemEligibility(wallet, item.id);
                if (!elig) return null;
                const equipped = getEquippedId(draft, activeCategory) === item.id;
                const rarityMeta = AVATAR_3D_RARITY_META[item.rarity];
                const previewCfg = applySlot(draft, activeCategory, item.id);

                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-2xl border-2 transition-all flex flex-col justify-between gap-2.5 ${
                      equipped
                        ? 'border-sky-600 bg-sky-50/70 shadow-xs'
                        : elig.owned
                          ? 'border-emerald-200 bg-white hover:border-sky-300'
                          : elig.canUnlock
                            ? 'border-amber-300 bg-amber-50/40'
                            : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <Avatar3DRenderer config={previewCfg} size="sm" className="shrink-0" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {lang === 'vi' ? item.nameVi : item.nameEn}
                          </p>
                          {equipped && (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-sky-600 text-white shrink-0">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${rarityMeta.chipClass}`}
                          >
                            {lang === 'vi' ? rarityMeta.labelVi : rarityMeta.labelEn}
                          </span>
                          <span className="text-[11px] font-black text-amber-700 tabular-nums">
                            {elig.cost === 0
                              ? lang === 'vi'
                                ? 'Miễn phí'
                                : 'Free'
                              : `${elig.cost.toLocaleString('vi-VN')}đ`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                      {elig.owned ? (
                        <button
                          type="button"
                          onClick={() => handleEquipOwned(activeCategory, item.id)}
                          disabled={equipped}
                          className={`w-full py-1.5 px-3 rounded-xl text-xs font-extrabold cursor-pointer ${
                            equipped
                              ? 'bg-sky-600 text-white opacity-90 cursor-default'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          }`}
                        >
                          {equipped
                            ? lang === 'vi'
                              ? '✓ Đang trang bị'
                              : '✓ Equipped'
                            : lang === 'vi'
                              ? 'Trang bị ngay'
                              : 'Equip'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewOverride(
                                activeCategory === 'base'
                                  ? { baseId: item.id }
                                  : activeCategory === 'outfit'
                                    ? { outfitId: item.id }
                                    : activeCategory === 'headgear'
                                      ? { headgearId: item.id }
                                      : activeCategory === 'aura'
                                        ? { auraId: item.id }
                                        : { companionId: item.id },
                              )
                            }
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{lang === 'vi' ? 'Mặc thử' : 'Try'}</span>
                          </button>

                          {elig.canUnlock ? (
                            <button
                              type="button"
                              onClick={() => handleRedeemItem(item.id)}
                              className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold shadow-xs cursor-pointer tabular-nums"
                            >
                              <Coins className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'vi'
                                  ? `Đổi ${elig.cost.toLocaleString('vi-VN')}đ`
                                  : `Redeem ${elig.cost}`}
                              </span>
                            </button>
                          ) : (
                            <span className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-200/80 text-slate-600 text-[11px] font-bold tabular-nums">
                              <Lock className="w-3 h-3 shrink-0" />
                              <span>
                                {lang === 'vi'
                                  ? `Thiếu ${elig.missingPoints.toLocaleString('vi-VN')}đ`
                                  : `Need +${elig.missingPoints}`}
                              </span>
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2.5 mt-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs sm:text-sm font-bold text-slate-700 cursor-pointer"
              >
                {lang === 'vi' ? 'Đóng' : 'Close'}
              </button>
              <button
                type="button"
                onClick={handleSaveAndClose}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-xs sm:text-sm font-extrabold text-white shadow-sm cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{lang === 'vi' ? 'Lưu & Dùng Avatar này' : 'Save & Use Avatar'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
