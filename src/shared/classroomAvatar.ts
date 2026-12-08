import {
  AVATAR_3D_ITEMS,
  Avatar3DItemSpec,
  DEFAULT_AVATAR_3D_CONFIG,
  getAvatar3DItem,
  LearnerAvatar3DConfig,
  normalizeAvatar3DConfig,
} from './avatar3dCatalog';
import { AnswerSubmission } from './types';

export interface ClassroomAvatarStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const CLASSROOM_GROUP_WALLETS_KEY = 'edubot_classroom_group_wallets_v1';
const LEGACY_CLASSROOM_GROUP_AVATARS_KEY = 'edubot_classroom_group_avatars_v1';

/**
 * Classroom Group Point Cost table calibrated for weekly classes (1 period/week):
 * - ZERO active-day streak requirement & ZERO level gate!
 * - Groups redeem 3D mascots, outfits, headgear, auras, and AI pets purely using
 *   accumulated classroom points earned across lessons in their class.
 * - Spending points here NEVER reduces the group's score on the Class Honor Board!
 */
export const CLASSROOM_ITEM_COSTS: Record<string, number> = {
  // Starter Free (0 pts)
  edubot_classic: 0,
  outfit_student: 0,
  head_none: 0,
  aura_none: 0,
  pet_none: 0,

  // Rare (400 - 1,200 pts: reachable after Lesson 1)
  head_headphones: 400,
  outfit_explorer: 600,
  astro_cub: 900,
  aura_matrix_ring: 1000,
  outfit_cyber_jacket: 1200,

  // Epic (1,600 - 2,600 pts: reachable after 1 - 2 strong lessons)
  head_vr_visor: 1600,
  pet_mini_drone: 2000,
  cyber_fox: 2200,
  outfit_space_suit: 2600,

  // Legendary (3,500 - 5,000 pts: 3 - 4 lessons)
  aura_solar_flare: 3500,
  head_leader_crown: 4200,
  outfit_royal_cape: 5000,

  // Mythic (6,500 - 9,000 pts: mid/end-of-semester showcase)
  pet_phoenix_spark: 6500,
  head_celestial_halo: 7000,
  aura_quantum_galaxy: 7500,
  mecha_dragon: 8500,
  outfit_ambassador_armor: 9000,
};

export const CLASSROOM_DEFAULT_FREE_IDS: string[] = AVATAR_3D_ITEMS.filter(
  (item) => (CLASSROOM_ITEM_COSTS[item.id] ?? item.xpCost) === 0,
).map((item) => item.id);

export interface ClassroomGroupWallet {
  classId: string;
  tabletNumber: number;
  /** Highest persisted cumulative points earned by this class + tablet group */
  totalEarnedPoints: number;
  /** Cumulative points spent exchanging 3D items (never reduces Honor Board score!) */
  spentPoints: number;
  /** Permanently unlocked 3D item IDs for this class + tablet group */
  unlockedIds: string[];
  /** Currently equipped 3D avatar (strictly from unlockedIds) */
  equipped: LearnerAvatar3DConfig;
  updatedAt: string;
}

export interface ClassroomItemEligibility {
  item: Avatar3DItemSpec;
  cost: number;
  owned: boolean;
  canUnlock: boolean;
  missingPoints: number;
  availablePoints: number;
}

export function normClassroomKey(classId?: string | null): string {
  return (
    String(classId || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'D')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'DEFAULT'
  );
}

function hashClassString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function resolveDefaultStorage(): ClassroomAvatarStorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getClassroomGroupAvatarKey(classId: string, tabletNumber: number): string {
  const safeTab = Math.max(1, Math.min(10, Math.round(Number(tabletNumber) || 1)));
  return `${normClassroomKey(classId)}::T${String(safeTab).padStart(2, '0')}`;
}

export function getClassroomItemCost(itemId: string): number {
  if (itemId in CLASSROOM_ITEM_COSTS) {
    return CLASSROOM_ITEM_COSTS[itemId];
  }
  const spec = getAvatar3DItem(itemId);
  return spec ? spec.xpCost : 0;
}

/**
 * Extracts tablet number (1..10) from a groupId like "Máy-03 · Hải Âu" or "May 07".
 */
export function extractTabletNumberFromGroupId(
  groupId?: string | null,
  explicitTabletNumber?: number | null,
): number {
  if (
    typeof explicitTabletNumber === 'number' &&
    Number.isFinite(explicitTabletNumber) &&
    explicitTabletNumber >= 1 &&
    explicitTabletNumber <= 10
  ) {
    return Math.round(explicitTabletNumber);
  }
  const raw = String(groupId || '');
  const match = raw.match(/(?:m[aá]y|may|tab|tablet|nh[oó]m|nhom)[\s_-]*0*([1-9]|10)\b/i);
  if (match) {
    return Number(match[1]);
  }
  const leadingNum = raw.match(/\b0*([1-9]|10)\b/);
  if (leadingNum) {
    return Number(leadingNum[1]);
  }
  return (hashClassString(raw || '1') % 10) + 1;
}

/**
 * Default starter 3D Avatar for any newly joined Class + Tablet group (0 pts required).
 * Groups earn classroom points across lessons to unlock rarer 3D characters, outfits, headgear, auras, and AI pets!
 */
export function getDefaultClassroomGroupAvatar(
  _classId: string,
  _tabletNumber: number,
): LearnerAvatar3DConfig {
  return normalizeAvatar3DConfig({
    ...DEFAULT_AVATAR_3D_CONFIG,
    useAsProfileAvatar: true,
  });
}

function sanitizeEquippedAgainstUnlocked(
  raw: Partial<LearnerAvatar3DConfig> | null | undefined,
  unlockedIds: string[],
): LearnerAvatar3DConfig {
  const owned = new Set([...CLASSROOM_DEFAULT_FREE_IDS, ...unlockedIds]);
  const norm = normalizeAvatar3DConfig({ ...(raw ?? {}), useAsProfileAvatar: true });
  return {
    baseId: owned.has(norm.baseId) ? norm.baseId : DEFAULT_AVATAR_3D_CONFIG.baseId,
    outfitId: owned.has(norm.outfitId) ? norm.outfitId : DEFAULT_AVATAR_3D_CONFIG.outfitId,
    headgearId: owned.has(norm.headgearId) ? norm.headgearId : DEFAULT_AVATAR_3D_CONFIG.headgearId,
    auraId: owned.has(norm.auraId) ? norm.auraId : DEFAULT_AVATAR_3D_CONFIG.auraId,
    companionId: owned.has(norm.companionId)
      ? norm.companionId
      : DEFAULT_AVATAR_3D_CONFIG.companionId,
    useAsProfileAvatar: true,
  };
}

function normalizeWallet(
  classId: string,
  tabletNumber: number,
  raw?: Partial<ClassroomGroupWallet> | null,
  observedEarnedPoints = 0,
): ClassroomGroupWallet {
  const safeClass = normClassroomKey(classId);
  const safeTab = Math.max(1, Math.min(10, Math.round(Number(tabletNumber) || 1)));
  const unlockedSet = new Set<string>(CLASSROOM_DEFAULT_FREE_IDS);
  if (Array.isArray(raw?.unlockedIds)) {
    for (const id of raw.unlockedIds) {
      if (typeof id === 'string' && getAvatar3DItem(id)) {
        unlockedSet.add(id);
      }
    }
  }
  const unlockedIds = Array.from(unlockedSet);
  const storedEarned = Math.max(0, Math.round(Number(raw?.totalEarnedPoints) || 0));
  const observed = Math.max(0, Math.round(Number(observedEarnedPoints) || 0));
  const totalEarnedPoints = Math.max(storedEarned, observed);
  const spentPoints = Math.max(
    0,
    Math.min(totalEarnedPoints, Math.round(Number(raw?.spentPoints) || 0)),
  );
  const equipped = sanitizeEquippedAgainstUnlocked(raw?.equipped, unlockedIds);

  return {
    classId: safeClass,
    tabletNumber: safeTab,
    totalEarnedPoints,
    spentPoints,
    unlockedIds,
    equipped,
    updatedAt: typeof raw?.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
  };
}

function readWalletMap(
  storage: ClassroomAvatarStorageLike | null,
): Record<string, Partial<ClassroomGroupWallet>> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(CLASSROOM_GROUP_WALLETS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<ClassroomGroupWallet>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeWalletMap(
  storage: ClassroomAvatarStorageLike | null,
  map: Record<string, Partial<ClassroomGroupWallet>>,
): void {
  if (!storage) return;
  try {
    storage.setItem(CLASSROOM_GROUP_WALLETS_KEY, JSON.stringify(map));
  } catch {
    // Non-fatal
  }
}

export function getClassroomGroupAvailablePoints(wallet: ClassroomGroupWallet): number {
  return Math.max(0, wallet.totalEarnedPoints - wallet.spentPoints);
}

/**
 * Loads (and optionally tops up with latest observed class earned points) the persistent
 * Classroom Group Wallet for `(classId, tabletNumber)`.
 */
export function loadClassroomGroupWallet(
  classId: string,
  tabletNumber: number,
  observedEarnedPoints = 0,
  storage: ClassroomAvatarStorageLike | null = resolveDefaultStorage(),
): ClassroomGroupWallet {
  const key = getClassroomGroupAvatarKey(classId, tabletNumber);
  const map = readWalletMap(storage);
  const existing = map[key] ?? null;
  const normalized = normalizeWallet(classId, tabletNumber, existing, observedEarnedPoints);

  // Persist high-water mark whenever new classroom points are observed
  if (
    storage &&
    observedEarnedPoints > 0 &&
    (!existing || normalized.totalEarnedPoints > Math.round(Number(existing.totalEarnedPoints) || 0))
  ) {
    map[key] = normalized;
    writeWalletMap(storage, map);
  }
  return normalized;
}

/**
 * Aggregates cumulative classroom points for every `(classId, tabletNumber)` across all submissions.
 * Deduplicates per `(classId, tabletSlot, lessonId, questionId)` taking the highest score so
 * Live + Self-Paced never double-count.
 */
export function computeAllClassroomGroupPoints(
  submissions: AnswerSubmission[],
): Record<string, number> {
  const bestByQuestion = new Map<string, { groupKey: string; points: number }>();
  for (const sub of submissions) {
    if (!sub?.classId || !sub?.lessonId || !sub?.questionId) continue;
    const tabNum = extractTabletNumberFromGroupId(sub.groupId, sub.tabletNumber);
    const groupKey = getClassroomGroupAvatarKey(sub.classId, tabNum);
    const qKey = `${groupKey}::${sub.lessonId}::${sub.questionId}`;
    const pts = Math.max(0, Math.round(Number(sub.totalPoints) || 0));
    const prev = bestByQuestion.get(qKey);
    if (!prev || pts > prev.points) {
      bestByQuestion.set(qKey, { groupKey, points: pts });
    }
  }
  const totals: Record<string, number> = {};
  for (const entry of bestByQuestion.values()) {
    totals[entry.groupKey] = (totals[entry.groupKey] ?? 0) + entry.points;
  }
  return totals;
}

/**
 * Persists newly earned classroom points from all submissions into each `(classId, tabletNumber)`
 * group wallet so groups never lose accumulated redemption points across sessions!
 */
export function syncClassroomGroupWalletsFromSubmissions(
  submissions: AnswerSubmission[],
  storage: ClassroomAvatarStorageLike | null = resolveDefaultStorage(),
): Record<string, number> {
  const observedMap = computeAllClassroomGroupPoints(submissions);
  if (!storage) return observedMap;

  const wallets = readWalletMap(storage);
  let dirty = false;
  for (const [key, pts] of Object.entries(observedMap)) {
    const [clsPart, tabPart] = key.split('::T');
    const tabNum = Number(tabPart) || 1;
    const prev = wallets[key];
    const prevEarned = Math.max(0, Math.round(Number(prev?.totalEarnedPoints) || 0));
    if (!prev || pts > prevEarned) {
      wallets[key] = normalizeWallet(clsPart, tabNum, prev, pts);
      dirty = true;
    }
  }
  if (dirty) {
    writeWalletMap(storage, wallets);
  }
  // Return persisted max (stored vs observed) for every known group
  const merged: Record<string, number> = { ...observedMap };
  for (const [key, w] of Object.entries(wallets)) {
    const storedPts = Math.max(0, Math.round(Number(w?.totalEarnedPoints) || 0));
    merged[key] = Math.max(merged[key] ?? 0, storedPts);
  }
  return merged;
}

/**
 * Checks whether a classroom group can unlock a 3D item using ONLY its accumulated classroom points.
 * No day-streak and no level gate!
 */
export function checkClassroomItemEligibility(
  wallet: ClassroomGroupWallet,
  itemId: string,
): ClassroomItemEligibility | null {
  const item = getAvatar3DItem(itemId);
  if (!item) return null;
  const cost = getClassroomItemCost(itemId);
  const owned = wallet.unlockedIds.includes(itemId) || cost === 0;
  const availablePoints = getClassroomGroupAvailablePoints(wallet);
  const missingPoints = owned ? 0 : Math.max(0, cost - availablePoints);
  return {
    item,
    cost,
    owned,
    canUnlock: !owned && availablePoints >= cost,
    missingPoints,
    availablePoints,
  };
}

/**
 * Redeems a 3D item using the group's available classroom points (NO day-streak requirement!).
 */
export function unlockClassroomAvatarItem(
  classId: string,
  tabletNumber: number,
  itemId: string,
  autoEquip = true,
  observedEarnedPoints = 0,
  storage: ClassroomAvatarStorageLike | null = resolveDefaultStorage(),
): { ok: boolean; wallet: ClassroomGroupWallet; error?: string } {
  const wallet = loadClassroomGroupWallet(classId, tabletNumber, observedEarnedPoints, storage);
  const check = checkClassroomItemEligibility(wallet, itemId);
  if (!check) {
    return { ok: false, wallet, error: 'Không tìm thấy vật phẩm 3D này.' };
  }
  if (check.owned) {
    if (!autoEquip) return { ok: true, wallet };
    const equippedWallet = equipClassroomAvatarConfig(
      classId,
      tabletNumber,
      applyCategorySlot(wallet.equipped, check.item.category, itemId),
      wallet.totalEarnedPoints,
      storage,
    );
    return { ok: true, wallet: equippedWallet };
  }
  if (!check.canUnlock) {
    return {
      ok: false,
      wallet,
      error: `Nhóm cần thêm ${check.missingPoints.toLocaleString('vi-VN')} điểm để đổi "${check.item.nameVi}".`,
    };
  }

  const nextUnlocked = Array.from(new Set([...wallet.unlockedIds, itemId]));
  const nextEquipped = autoEquip
    ? sanitizeEquippedAgainstUnlocked(
        applyCategorySlot(wallet.equipped, check.item.category, itemId),
        nextUnlocked,
      )
    : wallet.equipped;
  const nextWallet: ClassroomGroupWallet = {
    ...wallet,
    spentPoints: wallet.spentPoints + check.cost,
    unlockedIds: nextUnlocked,
    equipped: nextEquipped,
    updatedAt: new Date().toISOString(),
  };

  const map = readWalletMap(storage);
  map[getClassroomGroupAvatarKey(classId, tabletNumber)] = nextWallet;
  writeWalletMap(storage, map);
  return { ok: true, wallet: nextWallet };
}

function applyCategorySlot(
  cfg: LearnerAvatar3DConfig,
  cat: Avatar3DItemSpec['category'],
  id: string,
): LearnerAvatar3DConfig {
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
}

export function equipClassroomAvatarConfig(
  classId: string,
  tabletNumber: number,
  config: Partial<LearnerAvatar3DConfig>,
  observedEarnedPoints = 0,
  storage: ClassroomAvatarStorageLike | null = resolveDefaultStorage(),
): ClassroomGroupWallet {
  const wallet = loadClassroomGroupWallet(classId, tabletNumber, observedEarnedPoints, storage);
  const nextEquipped = sanitizeEquippedAgainstUnlocked(config, wallet.unlockedIds);
  const nextWallet: ClassroomGroupWallet = {
    ...wallet,
    equipped: nextEquipped,
    updatedAt: new Date().toISOString(),
  };
  const map = readWalletMap(storage);
  map[getClassroomGroupAvatarKey(classId, tabletNumber)] = nextWallet;
  writeWalletMap(storage, map);
  return nextWallet;
}

export function saveClassroomGroupAvatar(
  classId: string,
  tabletNumber: number,
  config: Partial<LearnerAvatar3DConfig>,
  storage: ClassroomAvatarStorageLike | null = resolveDefaultStorage(),
): LearnerAvatar3DConfig {
  const updated = equipClassroomAvatarConfig(classId, tabletNumber, config, 0, storage);
  return updated.equipped;
}

export function resetClassroomGroupAvatar(
  classId: string,
  tabletNumber: number,
  storage: ClassroomAvatarStorageLike | null = resolveDefaultStorage(),
): LearnerAvatar3DConfig {
  const def = getDefaultClassroomGroupAvatar(classId, tabletNumber);
  const updated = equipClassroomAvatarConfig(classId, tabletNumber, def, 0, storage);
  return updated.equipped;
}

/**
 * Resolves the active equipped 3D Avatar for a classroom `(classId, tabletNumber)` from its
 * persistent wallet (or explicit override if provided).
 */
export function resolveClassroomGroupAvatar(
  classId: string,
  tabletNumber: number,
  override?: Partial<LearnerAvatar3DConfig> | null,
  storage: ClassroomAvatarStorageLike | null = resolveDefaultStorage(),
): LearnerAvatar3DConfig {
  const wallet = loadClassroomGroupWallet(classId, tabletNumber, 0, storage);
  if (override && typeof override === 'object' && override.baseId) {
    return sanitizeEquippedAgainstUnlocked(override, wallet.unlockedIds);
  }
  return wallet.equipped;
}

export function getUnlockedClassroomAvatarSummary(
  wallet: ClassroomGroupWallet,
): { unlockedCount: number; totalCount: number; nextTarget: ClassroomItemEligibility | null } {
  const totalCount = AVATAR_3D_ITEMS.length;
  const unlockedCount = wallet.unlockedIds.length;
  const available = getClassroomGroupAvailablePoints(wallet);
  const lockedItems = AVATAR_3D_ITEMS.filter((i) => !wallet.unlockedIds.includes(i.id))
    .map((i) => checkClassroomItemEligibility(wallet, i.id))
    .filter((e): e is ClassroomItemEligibility => Boolean(e))
    .sort((a, b) => a.cost - b.cost);
  // Prefer cheapest currently-affordable item, otherwise cheapest locked goal
  const affordable = lockedItems.find((e) => e.cost <= available);
  return {
    unlockedCount,
    totalCount,
    nextTarget: affordable ?? lockedItems[0] ?? null,
  };
}

// Keep unused legacy constant referenced cleanly for documentation
export const LEGACY_AVATAR_STORAGE_KEY = LEGACY_CLASSROOM_GROUP_AVATARS_KEY;
