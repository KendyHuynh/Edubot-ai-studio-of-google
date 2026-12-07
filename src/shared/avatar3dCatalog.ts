import type {
  AssessmentLevel,
  EarnedLevelBadge,
  LearnerAvatar3DConfig,
  LearnerProfile,
} from './types';

export type { EarnedLevelBadge, LearnerAvatar3DConfig };

export type Avatar3DCategory = 'base' | 'outfit' | 'headgear' | 'aura' | 'companion';

export type Avatar3DRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export interface LevelMilestoneBadgeSpec {
  level: AssessmentLevel;
  id: string;
  code: string;
  titleVi: string;
  titleEn: string;
  subtitleVi: string;
  subtitleEn: string;
  requirementVi: string;
  requirementEn: string;
  accentHex: string;
  secondaryHex: string;
  badgeClass: string;
  icon: 'sprout' | 'shield' | 'sword' | 'gem' | 'crown' | 'globe';
}

export interface Avatar3DItemSpec {
  id: string;
  category: Avatar3DCategory;
  rarity: Avatar3DRarity;
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  descriptionEn: string;
  xpCost: number;
  minLevel: AssessmentLevel;
  minTotalXp: number;
  minActiveDays: number;
  isDefaultFree?: boolean;
  previewHex: string;
  accentHex: string;
}

export const DEFAULT_AVATAR_3D_CONFIG: LearnerAvatar3DConfig = {
  baseId: 'edubot_classic',
  outfitId: 'outfit_student',
  headgearId: 'head_none',
  auraId: 'aura_none',
  companionId: 'pet_none',
  useAsProfileAvatar: true,
};

export const AVATAR_3D_PHOTO_PREFIX = 'avatar3d:';

/**
 * 6 Automatic Level Milestone Badges (L1 -> L6) automatically issued as soon as a student
 * hits the required level in the 24-Competency Self-Assessment mode.
 */
export const LEVEL_MILESTONE_BADGES: LevelMilestoneBadgeSpec[] = [
  {
    level: 1,
    id: 'lvl_badge_1',
    code: 'L1',
    titleVi: 'Huy hiệu Khởi Hành Số',
    titleEn: 'Digital Starter Badge',
    subtitleVi: 'Bước đầu làm quen Công dân Số',
    subtitleEn: 'First Step into Digital Citizenship',
    requirementVi: 'Hoàn thành bài tập tự đánh giá đầu tiên (Cấp 1)',
    requirementEn: 'Complete your first self-assessment exercise (Level 1)',
    accentHex: '#0284c7',
    secondaryHex: '#38bdf8',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    icon: 'sprout',
  },
  {
    level: 2,
    id: 'lvl_badge_2',
    code: 'L2',
    titleVi: 'Huy hiệu Tân Binh An Toàn',
    titleEn: 'Safe Digital Cadet Badge',
    subtitleVi: 'Vững kỹ năng nền tảng & an toàn mạng',
    subtitleEn: 'Solid Core & Online Safety Skills',
    requirementVi: 'Tự động phát khi đạt Cấp 2 (≥ 6 NL, ≥ 350 XP)',
    requirementEn: 'Auto-issued upon reaching Level 2',
    accentHex: '#059669',
    secondaryHex: '#34d399',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: 'shield',
  },
  {
    level: 3,
    id: 'lvl_badge_3',
    code: 'L3',
    titleVi: 'Huy hiệu Chiến Binh Công Dân Số',
    titleEn: 'Digital Citizen Warrior Badge',
    subtitleVi: 'Thành thạo xử lý tình huống số thực tế',
    subtitleEn: 'Proficient in Real-World Digital Scenarios',
    requirementVi: 'Tự động phát khi đạt Cấp 3 (≥ 14 NL, ≥ 1.100 XP)',
    requirementEn: 'Auto-issued upon reaching Level 3',
    accentHex: '#d97706',
    secondaryHex: '#fbbf24',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: 'sword',
  },
  {
    level: 4,
    id: 'lvl_badge_4',
    code: 'L4',
    titleVi: 'Huy hiệu Chuyên Gia Số Toàn Diện',
    titleEn: 'Digital Expert Badge',
    subtitleVi: 'Làm chủ 24 năng lực cốt lõi & nâng cao',
    subtitleEn: 'Master of Core & Advanced Digital Skills',
    requirementVi: 'Tự động phát khi đạt Cấp 4 (≥ 20 NL, ≥ 2.400 XP)',
    requirementEn: 'Auto-issued upon reaching Level 4',
    accentHex: '#7c3aed',
    secondaryHex: '#a78bfa',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    icon: 'gem',
  },
  {
    level: 5,
    id: 'lvl_badge_5',
    code: 'L5',
    titleVi: 'Huy hiệu Thủ Lĩnh Công Dân Số',
    titleEn: 'Digital Leader Badge',
    subtitleVi: 'Bền bỉ rèn luyện, dẫn dắt an toàn & AI đạo đức',
    subtitleEn: 'Sustained Mastery & Ethical AI Leadership',
    requirementVi: 'Tự động phát khi đạt Cấp 5 (24/24 NL L4+, ≥ 4.500 XP, ≥ 3 ngày)',
    requirementEn: 'Auto-issued upon reaching Level 5',
    accentHex: '#4f46e5',
    secondaryHex: '#818cf8',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    icon: 'crown',
  },
  {
    level: 6,
    id: 'lvl_badge_6',
    code: 'L6',
    titleVi: 'Huy hiệu Đại Sứ Công Dân Số',
    titleEn: 'Global Digital Ambassador Badge',
    subtitleVi: 'Đỉnh cao 24 năng lực Công dân Số',
    subtitleEn: 'Pinnacle of 24 Digital Competencies',
    requirementVi: 'Tự động phát khi đạt Cấp 6 (24/24 NL L5+, ≥ 8.000 XP, ≥ 5 ngày)',
    requirementEn: 'Auto-issued upon reaching Level 6',
    accentHex: '#e11d48',
    secondaryHex: '#fb7185',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: 'globe',
  },
];

export const AVATAR_3D_RARITY_META: Record<
  Avatar3DRarity,
  { labelVi: string; labelEn: string; chipClass: string; glowClass: string }
> = {
  common: {
    labelVi: 'Cơ bản',
    labelEn: 'Starter',
    chipClass: 'bg-slate-100 text-slate-700 border-slate-200',
    glowClass: 'from-slate-100 to-slate-200/70',
  },
  rare: {
    labelVi: 'Hiếm',
    labelEn: 'Rare',
    chipClass: 'bg-sky-50 text-sky-800 border-sky-200',
    glowClass: 'from-sky-100 to-cyan-100',
  },
  epic: {
    labelVi: 'Sử thi',
    labelEn: 'Epic',
    chipClass: 'bg-violet-50 text-violet-800 border-violet-200',
    glowClass: 'from-violet-100 to-fuchsia-100',
  },
  legendary: {
    labelVi: 'Huyền thoại',
    labelEn: 'Legendary',
    chipClass: 'bg-amber-50 text-amber-800 border-amber-300',
    glowClass: 'from-amber-100 to-orange-100',
  },
  mythic: {
    labelVi: 'Thần thoại',
    labelEn: 'Mythic',
    chipClass: 'bg-rose-50 text-rose-800 border-rose-300',
    glowClass: 'from-rose-100 via-amber-100 to-indigo-100',
  },
};

/**
 * 22 high-requirement 3D customizable avatar items across 5 slots.
 * Designed around the sustainable 600 XP/day cap + multi-day active-day gates so students
 * enjoy early milestones (Rare) while Legendary & Mythic outfits demand genuine long-term effort.
 */
export const AVATAR_3D_ITEMS: Avatar3DItemSpec[] = [
  // ---------- 1. BASES (4) ----------
  {
    id: 'edubot_classic',
    category: 'base',
    rarity: 'common',
    nameVi: 'EduBot Học Sinh 3D',
    nameEn: 'Classic EduBot 3D',
    descriptionVi: 'Chú robot Công dân số thân thiện đi cùng em từ những bài học đầu tiên.',
    descriptionEn: 'Friendly Digital Citizen robot accompanying you from day one.',
    xpCost: 0,
    minLevel: 1,
    minTotalXp: 0,
    minActiveDays: 0,
    isDefaultFree: true,
    previewHex: '#0284c7',
    accentHex: '#38bdf8',
  },
  {
    id: 'astro_cub',
    category: 'base',
    rarity: 'rare',
    nameVi: 'Gấu Phi Hành Gia 3D',
    nameEn: 'Astro Cub 3D',
    descriptionVi: 'Chú gấu thám hiểm tri thức số kiên trì rèn luyện qua nhiều ngày học.',
    descriptionEn: 'Space-explorer bear unlocked through consistent multi-day study.',
    xpCost: 1400,
    minLevel: 2,
    minTotalXp: 1800,
    minActiveDays: 3,
    previewHex: '#0d9488',
    accentHex: '#5eead4',
  },
  {
    id: 'cyber_fox',
    category: 'base',
    rarity: 'epic',
    nameVi: 'Cáo Công Nghệ Cyber 3D',
    nameEn: 'Cyber Fox 3D',
    descriptionVi: 'Nhân vật cáo thông minh tinh anh dành cho Chuyên gia Số Cấp 4 trở lên.',
    descriptionEn: 'Sharp-witted cyber fox for dedicated Level 4+ Digital Experts.',
    xpCost: 3800,
    minLevel: 4,
    minTotalXp: 5500,
    minActiveDays: 7,
    previewHex: '#ea580c',
    accentHex: '#fb923c',
  },
  {
    id: 'mecha_dragon',
    category: 'base',
    rarity: 'mythic',
    nameVi: 'Rồng Cơ Giáp Ánh Sáng 3D',
    nameEn: 'Solar Mecha Dragon 3D',
    descriptionVi: 'Biểu tượng tối thượng của Đại Sứ Công Dân Số Cấp 6 kiên trì rèn luyện dài hạn.',
    descriptionEn: 'Ultimate Level 6 Ambassador emblem forged through long-term dedication.',
    xpCost: 12000,
    minLevel: 6,
    minTotalXp: 15000,
    minActiveDays: 15,
    previewHex: '#e11d48',
    accentHex: '#fbbf24',
  },

  // ---------- 2. OUTFITS (6) ----------
  {
    id: 'outfit_student',
    category: 'outfit',
    rarity: 'common',
    nameVi: 'Đồng phục Công dân Số',
    nameEn: 'Digital Citizen Uniform',
    descriptionVi: 'Trang phục học sinh thanh lịch với huy hiệu trường học.',
    descriptionEn: 'Clean student uniform with digital school emblem.',
    xpCost: 0,
    minLevel: 1,
    minTotalXp: 0,
    minActiveDays: 0,
    isDefaultFree: true,
    previewHex: '#2563eb',
    accentHex: '#93c5fd',
  },
  {
    id: 'outfit_explorer',
    category: 'outfit',
    rarity: 'rare',
    nameVi: 'Áo Khoác Thám Hiểm Số',
    nameEn: 'Digital Explorer Jacket',
    descriptionVi: 'Áo khoác năng động dành cho Tân binh An toàn Cấp 2.',
    descriptionEn: 'Adventure jacket crafted for Level 2 Safe Digital Cadets.',
    xpCost: 900,
    minLevel: 2,
    minTotalXp: 1200,
    minActiveDays: 2,
    previewHex: '#059669',
    accentHex: '#6ee7b7',
  },
  {
    id: 'outfit_cyber_jacket',
    category: 'outfit',
    rarity: 'rare',
    nameVi: 'Giáp Neon Phòng Thủ Mạng',
    nameEn: 'Cyber Defense Neon Armor',
    descriptionVi: 'Áo giáp phát sáng Neon thể hiện bản lĩnh Chiến binh Cấp 3.',
    descriptionEn: 'Neon defensive jacket honoring Level 3 Digital Warriors.',
    xpCost: 2200,
    minLevel: 3,
    minTotalXp: 3000,
    minActiveDays: 5,
    previewHex: '#0891b2',
    accentHex: '#22d3ee',
  },
  {
    id: 'outfit_space_suit',
    category: 'outfit',
    rarity: 'epic',
    nameVi: 'Bộ Giáp Vũ Trụ AI',
    nameEn: 'Quantum Space Suit',
    descriptionVi: 'Bộ giáp không gian tích hợp lõi năng lượng cho Chuyên gia Cấp 4.',
    descriptionEn: 'Quantum core space suit built for Level 4 Digital Experts.',
    xpCost: 4500,
    minLevel: 4,
    minTotalXp: 6500,
    minActiveDays: 8,
    previewHex: '#7c3aed',
    accentHex: '#c4b5fd',
  },
  {
    id: 'outfit_royal_cape',
    category: 'outfit',
    rarity: 'legendary',
    nameVi: 'Áo Choàng Thủ Lĩnh Hoàng Kim',
    nameEn: 'Golden Leader Royal Cape',
    descriptionVi: 'Áo choàng danh dự viền vàng kim chỉ dành cho Thủ lĩnh Số Cấp 5.',
    descriptionEn: 'Gold-trimmed royal cape reserved for Level 5 Digital Leaders.',
    xpCost: 7500,
    minLevel: 5,
    minTotalXp: 10000,
    minActiveDays: 12,
    previewHex: '#d97706',
    accentHex: '#fde047',
  },
  {
    id: 'outfit_ambassador_armor',
    category: 'outfit',
    rarity: 'mythic',
    nameVi: 'Chiến Giáp Đại Sứ Kim Cương',
    nameEn: 'Diamond Ambassador Exosuit',
    descriptionVi: 'Tuyệt phẩm trang phục huyền thoại cần tích lũy lâu dài ở Cấp 6.',
    descriptionEn: 'Pinnacle diamond armor requiring sustained Level 6 mastery.',
    xpCost: 14000,
    minLevel: 6,
    minTotalXp: 18000,
    minActiveDays: 18,
    previewHex: '#be123c',
    accentHex: '#fda4af',
  },

  // ---------- 3. HEADGEAR (5) ----------
  {
    id: 'head_none',
    category: 'headgear',
    rarity: 'common',
    nameVi: 'Mặc định (Không mũ)',
    nameEn: 'Default (No Headgear)',
    descriptionVi: 'Giữ nguyên dáng đầu 3D tự nhiên của nhân vật.',
    descriptionEn: 'Keep the clean natural 3D character head.',
    xpCost: 0,
    minLevel: 1,
    minTotalXp: 0,
    minActiveDays: 0,
    isDefaultFree: true,
    previewHex: '#64748b',
    accentHex: '#cbd5e1',
  },
  {
    id: 'head_headphones',
    category: 'headgear',
    rarity: 'rare',
    nameVi: 'Tai Nghe Studio 3D',
    nameEn: '3D Studio Headphones',
    descriptionVi: 'Tai nghe chống ồn ánh xanh cho học sinh chăm chỉ tập trung.',
    descriptionEn: 'Glowing blue studio headphones for focused learners.',
    xpCost: 800,
    minLevel: 2,
    minTotalXp: 1000,
    minActiveDays: 2,
    previewHex: '#0284c7',
    accentHex: '#7dd3fc',
  },
  {
    id: 'head_vr_visor',
    category: 'headgear',
    rarity: 'epic',
    nameVi: 'Kính Thực Tế Ảo Holo-VR',
    nameEn: 'Holo-VR Cyber Visor',
    descriptionVi: 'Kính quét dữ liệu 3 chiều dành cho Chiến binh Số Cấp 3 trở lên.',
    descriptionEn: 'Holographic data-scanning visor for Level 3+ Warriors.',
    xpCost: 2600,
    minLevel: 3,
    minTotalXp: 3600,
    minActiveDays: 5,
    previewHex: '#6366f1',
    accentHex: '#22d3ee',
  },
  {
    id: 'head_leader_crown',
    category: 'headgear',
    rarity: 'legendary',
    nameVi: 'Vương Miện Thủ Lĩnh Ánh Kim',
    nameEn: 'Golden Leader Crown',
    descriptionVi: 'Vương miện 3D đính đá quý khẳng định đẳng cấp Thủ lĩnh Số Cấp 5.',
    descriptionEn: 'Jeweled 3D crown honoring Level 5 Digital Leaders.',
    xpCost: 6000,
    minLevel: 5,
    minTotalXp: 9000,
    minActiveDays: 10,
    previewHex: '#eab308',
    accentHex: '#fef08a',
  },
  {
    id: 'head_celestial_halo',
    category: 'headgear',
    rarity: 'mythic',
    nameVi: 'Vòng Quang Đại Sứ Tinh Tú',
    nameEn: 'Celestial Ambassador Halo',
    descriptionVi: 'Vòng quang lơ lửng tinh tú chỉ mở khóa ở đỉnh cao Cấp 6.',
    descriptionEn: 'Floating starlight halo unlocked only at peak Level 6.',
    xpCost: 10500,
    minLevel: 6,
    minTotalXp: 16000,
    minActiveDays: 16,
    previewHex: '#ec4899',
    accentHex: '#fde047',
  },

  // ---------- 4. AURA (4) ----------
  {
    id: 'aura_none',
    category: 'aura',
    rarity: 'common',
    nameVi: 'Không hào quang',
    nameEn: 'No Aura',
    descriptionVi: 'Hiển thị nền bệ trưng bày 3D tiêu chuẩn.',
    descriptionEn: 'Standard clean 3D pedestal showcase.',
    xpCost: 0,
    minLevel: 1,
    minTotalXp: 0,
    minActiveDays: 0,
    isDefaultFree: true,
    previewHex: '#94a3b8',
    accentHex: '#e2e8f0',
  },
  {
    id: 'aura_matrix_ring',
    category: 'aura',
    rarity: 'rare',
    nameVi: 'Vòng Quỹ Đạo Dữ Liệu',
    nameEn: 'Data Orbit Ring',
    descriptionVi: 'Vòng quỹ đạo quang học xoay quanh nhân vật 3D.',
    descriptionEn: 'Glowing cyber orbit ring circling your 3D avatar.',
    xpCost: 1600,
    minLevel: 3,
    minTotalXp: 2400,
    minActiveDays: 4,
    previewHex: '#06b6d4',
    accentHex: '#67e8f9',
  },
  {
    id: 'aura_solar_flare',
    category: 'aura',
    rarity: 'legendary',
    nameVi: 'Hào Quang Nhật Thực Hoàng Kim',
    nameEn: 'Solar Eclipse Gold Aura',
    descriptionVi: 'Vầng hào quang rực rỡ tôn vinh Thủ lĩnh Số Cấp 5.',
    descriptionEn: 'Radiant golden flare honoring Level 5 Digital Leaders.',
    xpCost: 5200,
    minLevel: 5,
    minTotalXp: 8500,
    minActiveDays: 10,
    previewHex: '#f59e0b',
    accentHex: '#fef08a',
  },
  {
    id: 'aura_quantum_galaxy',
    category: 'aura',
    rarity: 'mythic',
    nameVi: 'Tinh Vân Lượng Tử Cầu Vồng',
    nameEn: 'Quantum Galaxy Nebula',
    descriptionVi: 'Hiệu ứng tinh vân đa sắc tối thượng của Đại Sứ Cấp 6.',
    descriptionEn: 'Ultimate prismatic nebula for Level 6 Digital Ambassadors.',
    xpCost: 11500,
    minLevel: 6,
    minTotalXp: 17000,
    minActiveDays: 17,
    previewHex: '#8b5cf6',
    accentHex: '#f472b6',
  },

  // ---------- 5. COMPANION (3) ----------
  {
    id: 'pet_none',
    category: 'companion',
    rarity: 'common',
    nameVi: 'Chưa mang Trợ lý AI',
    nameEn: 'No AI Companion',
    descriptionVi: 'Trưng bày nhân vật chính không kèm trợ lý bay.',
    descriptionEn: 'Showcase main character without a floating pet.',
    xpCost: 0,
    minLevel: 1,
    minTotalXp: 0,
    minActiveDays: 0,
    isDefaultFree: true,
    previewHex: '#94a3b8',
    accentHex: '#cbd5e1',
  },
  {
    id: 'pet_mini_drone',
    category: 'companion',
    rarity: 'epic',
    nameVi: 'Drone Bay AI Mini',
    nameEn: 'Mini AI Hover Drone',
    descriptionVi: 'Trợ lý drone nhỏ nhắn luôn bay cạnh bên hỗ trợ Chuyên gia Cấp 4.',
    descriptionEn: 'Floating AI drone companion for Level 4+ Digital Experts.',
    xpCost: 3200,
    minLevel: 4,
    minTotalXp: 4800,
    minActiveDays: 6,
    previewHex: '#0ea5e9',
    accentHex: '#bae6fd',
  },
  {
    id: 'pet_phoenix_spark',
    category: 'companion',
    rarity: 'mythic',
    nameVi: 'Phượng Hoàng Dữ Liệu 3D',
    nameEn: '3D Cyber Phoenix',
    descriptionVi: 'Linh thú Phượng Hoàng ánh sáng bay lượn cho Đại Sứ Cấp 6.',
    descriptionEn: 'Mythic digital phoenix soaring beside Level 6 Ambassadors.',
    xpCost: 9800,
    minLevel: 6,
    minTotalXp: 14500,
    minActiveDays: 14,
    previewHex: '#f97316',
    accentHex: '#fde047',
  },
];

const ITEM_BY_ID = new Map<string, Avatar3DItemSpec>(
  AVATAR_3D_ITEMS.map((item) => [item.id, item]),
);

const DEFAULT_FREE_IDS = AVATAR_3D_ITEMS.filter((i) => i.isDefaultFree).map((i) => i.id);

export function getAvatar3DItem(itemId: string): Avatar3DItemSpec | undefined {
  return ITEM_BY_ID.get(itemId);
}

export function getLevelMilestoneBadgeSpec(
  level: AssessmentLevel,
): LevelMilestoneBadgeSpec {
  return (
    LEVEL_MILESTONE_BADGES.find((b) => b.level === level) ??
    LEVEL_MILESTONE_BADGES[0]
  );
}

/**
 * Automatically issues all milestone badges L1..currentLevel that the student qualifies for,
 * preserving original `earnedAt` timestamps and identifying any newly unlocked badges!
 */
export function computeEarnedLevelBadges(
  profile: Pick<LearnerProfile, 'currentLevel' | 'totalExercisesDone' | 'earnedLevelBadges'>,
  nowIso = new Date().toISOString(),
): {
  badges: EarnedLevelBadge[];
  newlyEarned: LevelMilestoneBadgeSpec[];
  highestBadge: LevelMilestoneBadgeSpec | null;
} {
  const existingMap = new Map<AssessmentLevel, string>();
  for (const b of profile.earnedLevelBadges ?? []) {
    if (b && b.level >= 1 && b.level <= 6) {
      const prev = existingMap.get(b.level);
      if (!prev || (b.earnedAt && b.earnedAt < prev)) {
        existingMap.set(b.level, b.earnedAt || nowIso);
      }
    }
  }

  const level = Math.max(1, Math.min(6, Math.round(profile.currentLevel || 1))) as AssessmentLevel;
  const hasStarted = (profile.totalExercisesDone || 0) > 0 || level >= 2;
  const newlyEarned: LevelMilestoneBadgeSpec[] = [];

  if (hasStarted) {
    for (const spec of LEVEL_MILESTONE_BADGES) {
      if (spec.level <= level && !existingMap.has(spec.level)) {
        existingMap.set(spec.level, nowIso);
        newlyEarned.push(spec);
      }
    }
  }

  const badges: EarnedLevelBadge[] = Array.from(existingMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([lvl, earnedAt]) => ({ level: lvl, earnedAt }));

  const highestLevel = badges.length > 0 ? badges[badges.length - 1].level : null;
  const highestBadge = highestLevel ? getLevelMilestoneBadgeSpec(highestLevel) : null;

  return { badges, newlyEarned, highestBadge };
}

export function normalizeAvatar3DConfig(
  raw?: Partial<LearnerAvatar3DConfig> | null,
): LearnerAvatar3DConfig {
  const validSlot = (id: unknown, category: Avatar3DCategory, fallback: string): string => {
    const str = typeof id === 'string' ? id.trim() : '';
    const spec = ITEM_BY_ID.get(str);
    return spec && spec.category === category ? spec.id : fallback;
  };
  return {
    baseId: validSlot(raw?.baseId, 'base', DEFAULT_AVATAR_3D_CONFIG.baseId),
    outfitId: validSlot(raw?.outfitId, 'outfit', DEFAULT_AVATAR_3D_CONFIG.outfitId),
    headgearId: validSlot(raw?.headgearId, 'headgear', DEFAULT_AVATAR_3D_CONFIG.headgearId),
    auraId: validSlot(raw?.auraId, 'aura', DEFAULT_AVATAR_3D_CONFIG.auraId),
    companionId: validSlot(raw?.companionId, 'companion', DEFAULT_AVATAR_3D_CONFIG.companionId),
    useAsProfileAvatar:
      typeof raw?.useAsProfileAvatar === 'boolean'
        ? raw.useAsProfileAvatar
        : DEFAULT_AVATAR_3D_CONFIG.useAsProfileAvatar,
  };
}

/**
 * Encodes a 3D avatar configuration into a compact string (`<= 120 chars`) that fits
 * cleanly inside the existing `photoUrl` string field without changing `firestore.rules`.
 */
export function encodeAvatar3DPhotoMarker(cfg: LearnerAvatar3DConfig): string {
  const norm = normalizeAvatar3DConfig(cfg);
  return `${AVATAR_3D_PHOTO_PREFIX}${norm.baseId}|${norm.outfitId}|${norm.headgearId}|${norm.auraId}|${norm.companionId}`;
}

export function parseAvatar3DPhotoMarker(
  photoUrl?: string | null,
): LearnerAvatar3DConfig | null {
  if (!photoUrl || typeof photoUrl !== 'string') return null;
  if (!photoUrl.startsWith(AVATAR_3D_PHOTO_PREFIX)) return null;
  const parts = photoUrl.slice(AVATAR_3D_PHOTO_PREFIX.length).split('|');
  if (parts.length < 5) return null;
  return normalizeAvatar3DConfig({
    baseId: parts[0],
    outfitId: parts[1],
    headgearId: parts[2],
    auraId: parts[3],
    companionId: parts[4],
    useAsProfileAvatar: true,
  });
}

/**
 * Resolves the effective 3D avatar config to display for any learner profile or honor entry.
 */
export function resolveProfileAvatar3D(
  profile?: Pick<LearnerProfile, 'avatarConfig' | 'photoUrl'> | null,
): LearnerAvatar3DConfig {
  if (profile?.avatarConfig) {
    return normalizeAvatar3DConfig(profile.avatarConfig);
  }
  const fromMarker = parseAvatar3DPhotoMarker(profile?.photoUrl);
  if (fromMarker) return fromMarker;
  return { ...DEFAULT_AVATAR_3D_CONFIG };
}

export function getUnlockedAvatarIds(
  profile?: Pick<LearnerProfile, 'unlockedAvatarIds'> | null,
): string[] {
  const set = new Set<string>(DEFAULT_FREE_IDS);
  for (const id of profile?.unlockedAvatarIds ?? []) {
    if (ITEM_BY_ID.has(id)) set.add(id);
  }
  return Array.from(set);
}

/**
 * Spendable XP shop points = Total XP earned minus XP points already exchanged for costumes.
 * IMPORTANT: Spending costume points NEVER lowers `profile.totalXp`, `currentLevel`, or Honor Board rank!
 */
export function getAvailableAvatarPoints(
  profile?: Pick<LearnerProfile, 'totalXp' | 'avatarPointsSpent'> | null,
): number {
  const total = Math.max(0, Math.round(profile?.totalXp ?? 0));
  const spent = Math.max(0, Math.round(profile?.avatarPointsSpent ?? 0));
  return Math.max(0, total - spent);
}

export interface AvatarItemEligibility {
  item: Avatar3DItemSpec;
  unlocked: boolean;
  canPurchase: boolean;
  meetsLevel: boolean;
  meetsTotalXp: boolean;
  meetsActiveDays: boolean;
  meetsCost: boolean;
  missingPoints: number;
  reasonsVi: string[];
  reasonsEn: string[];
}

export function checkAvatarItemEligibility(
  profile: Pick<
    LearnerProfile,
    'currentLevel' | 'totalXp' | 'activeDaysCount' | 'totalExercisesDone' | 'unlockedAvatarIds' | 'avatarPointsSpent'
  >,
  itemId: string,
): AvatarItemEligibility | null {
  const item = ITEM_BY_ID.get(itemId);
  if (!item) return null;

  const ownedSet = new Set(getUnlockedAvatarIds(profile));
  const unlocked = ownedSet.has(item.id) || Boolean(item.isDefaultFree);
  const currentLevel = Math.max(1, Math.min(6, Math.round(profile.currentLevel || 1)));
  const totalXp = Math.max(0, Math.round(profile.totalXp || 0));
  const activeDays = Math.max(
    profile.totalExercisesDone > 0 ? 1 : 0,
    Math.round(profile.activeDaysCount ?? 0),
  );
  const availablePoints = getAvailableAvatarPoints(profile);

  const meetsLevel = currentLevel >= item.minLevel;
  const meetsTotalXp = totalXp >= item.minTotalXp;
  const meetsActiveDays = activeDays >= item.minActiveDays;
  const meetsCost = availablePoints >= item.xpCost;
  const missingPoints = Math.max(0, item.xpCost - availablePoints);

  const reasonsVi: string[] = [];
  const reasonsEn: string[] = [];
  if (!meetsLevel) {
    reasonsVi.push(`Cần đạt Cấp ${item.minLevel} (hiện tại Cấp ${currentLevel})`);
    reasonsEn.push(`Requires Level ${item.minLevel} (currently L${currentLevel})`);
  }
  if (!meetsTotalXp) {
    reasonsVi.push(`Cần tích lũy ≥ ${item.minTotalXp.toLocaleString('vi-VN')} tổng XP`);
    reasonsEn.push(`Requires ≥ ${item.minTotalXp.toLocaleString('en-US')} total XP`);
  }
  if (!meetsActiveDays) {
    reasonsVi.push(`Cần rèn luyện ít nhất ${item.minActiveDays} ngày (hiện ${activeDays} ngày)`);
    reasonsEn.push(`Requires ≥ ${item.minActiveDays} study days (currently ${activeDays})`);
  }
  if (!meetsCost) {
    reasonsVi.push(`Thiếu ${missingPoints.toLocaleString('vi-VN')} XP khả dụng để đổi`);
    reasonsEn.push(`Need ${missingPoints.toLocaleString('en-US')} more available XP`);
  }

  return {
    item,
    unlocked,
    canPurchase: !unlocked && meetsLevel && meetsTotalXp && meetsActiveDays && meetsCost,
    meetsLevel,
    meetsTotalXp,
    meetsActiveDays,
    meetsCost,
    missingPoints,
    reasonsVi,
    reasonsEn,
  };
}

/**
 * Unlocks (exchanges XP for) a 3D avatar item on a learner profile.
 * Strictly validates all high-progression gates and increments ONLY `avatarPointsSpent`,
 * leaving `totalXp`, `currentLevel`, and Honor Board ranking 100% untouched!
 */
export function unlockAvatarItemOnProfile(
  profile: LearnerProfile,
  itemId: string,
  autoEquip = true,
  nowIso = new Date().toISOString(),
): {
  ok: boolean;
  profile: LearnerProfile;
  errorVi?: string;
  errorEn?: string;
} {
  const elig = checkAvatarItemEligibility(profile, itemId);
  if (!elig) {
    return {
      ok: false,
      profile,
      errorVi: 'Vật phẩm 3D không tồn tại.',
      errorEn: '3D item not found.',
    };
  }
  if (elig.unlocked) {
    return { ok: true, profile };
  }
  if (!elig.canPurchase) {
    return {
      ok: false,
      profile,
      errorVi: elig.reasonsVi.join(' · '),
      errorEn: elig.reasonsEn.join(' · '),
    };
  }

  const nextUnlocked = Array.from(new Set([...getUnlockedAvatarIds(profile), elig.item.id]));
  const nextSpent = Math.max(0, Math.round(profile.avatarPointsSpent ?? 0)) + elig.item.xpCost;
  const baseCfg = resolveProfileAvatar3D(profile);
  const nextCfg: LearnerAvatar3DConfig = autoEquip
    ? {
        ...baseCfg,
        ...(elig.item.category === 'base' ? { baseId: elig.item.id } : {}),
        ...(elig.item.category === 'outfit' ? { outfitId: elig.item.id } : {}),
        ...(elig.item.category === 'headgear' ? { headgearId: elig.item.id } : {}),
        ...(elig.item.category === 'aura' ? { auraId: elig.item.id } : {}),
        ...(elig.item.category === 'companion' ? { companionId: elig.item.id } : {}),
      }
    : baseCfg;

  const nextProfile: LearnerProfile = {
    ...profile,
    unlockedAvatarIds: nextUnlocked,
    avatarPointsSpent: nextSpent,
    avatarConfig: nextCfg,
    updatedAt: nowIso,
  };

  return { ok: true, profile: nextProfile };
}

/**
 * Equips owned 3D avatar items and optionally sets the 3D character as the student's profile avatar.
 */
export function equipAvatarConfigOnProfile(
  profile: LearnerProfile,
  nextConfig: Partial<LearnerAvatar3DConfig>,
  nowIso = new Date().toISOString(),
): {
  ok: boolean;
  profile: LearnerProfile;
  errorVi?: string;
  errorEn?: string;
} {
  const ownedSet = new Set(getUnlockedAvatarIds(profile));
  const merged = normalizeAvatar3DConfig({
    ...resolveProfileAvatar3D(profile),
    ...nextConfig,
  });

  const chosenIds = [
    merged.baseId,
    merged.outfitId,
    merged.headgearId,
    merged.auraId,
    merged.companionId,
  ];
  for (const id of chosenIds) {
    if (!ownedSet.has(id)) {
      const spec = ITEM_BY_ID.get(id);
      return {
        ok: false,
        profile,
        errorVi: `Em chưa mở khóa "${spec?.nameVi ?? id}".`,
        errorEn: `You have not unlocked "${spec?.nameEn ?? id}" yet.`,
      };
    }
  }

  return {
    ok: true,
    profile: {
      ...profile,
      avatarConfig: merged,
      updatedAt: nowIso,
    },
  };
}
