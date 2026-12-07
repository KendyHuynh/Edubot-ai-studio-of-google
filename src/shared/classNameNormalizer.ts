import type { LearnerProfile } from './types';

function stripAccents(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D');
}

/**
 * Normalizes messy student-entered class names into a clean, canonical display label:
 * - "Lớp 9/6", "9/6", "LOP_9/6", "LOP-9-6", "lop 9 6", "9.6" -> "9/6"
 * - "Lớp 9/8", "LOP-9-8", "9-8" -> "9/8"
 * - "LỚP-9A6", "lớp 9a6", "9A6" -> "9A6"
 * - "Lớp 7B", "LOP-7B", "7b" -> "7B"
 * - "Lớp GV", "gv" -> "GV"
 */
export function canonicalizeLearnerClassName(raw: string | null | undefined): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  // Remove Vietnamese accents only for prefix stripping & matching, keep clean uppercase ASCII
  let cleaned = stripAccents(trimmed)
    .toUpperCase()
    .replace(/[–—]/g, '-')
    .replace(/\\/g, '/')
    .replace(/\s+/g, ' ')
    .trim();

  // Repeatedly strip redundant leading "LOP" / "CLASS" prefixes (e.g., "Lớp LOP_9/6" -> "9/6")
  for (let i = 0; i < 3; i += 1) {
    const next = cleaned.replace(/^(?:LOP|CLASS)[\s_\-.:/]+/i, '').trim();
    if (next === cleaned) break;
    cleaned = next;
  }

  // Collapse spaces around separators
  cleaned = cleaned.replace(/\s*([/_\-.])\s*/g, '$1').trim();

  // If format is "<digits><sep><digits>" (e.g. "9-6", "9_6", "9.6", "9 6", "9/6") -> canonical "9/6"
  const digitSlashMatch = cleaned.match(/^(\d{1,2})[/_\-.\s]+(\d{1,2})$/);
  if (digitSlashMatch) {
    return `${Number(digitSlashMatch[1])}/${Number(digitSlashMatch[2])}`;
  }

  // If format is "<digits><sep><letters+digits>" (e.g. "9-A6", "7_B", "8 A1") -> "9A6", "7B", "8A1"
  const gradeLetterMatch = cleaned.match(/^(\d{1,2})[/_\-.\s]*([A-Z]{1,3}\d{0,2})$/);
  if (gradeLetterMatch) {
    return `${Number(gradeLetterMatch[1])}${gradeLetterMatch[2]}`;
  }

  // Clean remaining redundant separators
  cleaned = cleaned.replace(/^[/_\-.]+|[/_\-.]+$/g, '');
  return cleaned || trimmed;
}

/**
 * Strict comparison key for automatic exact-equivalent grouping:
 * "9/6", "LOP_9/6", "LOP-9-6", "Lớp 9/6" all share the exact same strict key "9/6".
 */
export function getStrictLearnerClassKey(raw: string | null | undefined): string {
  return canonicalizeLearnerClassName(raw).toUpperCase();
}

/**
 * Looser suggestion key used ONLY to suggest near-duplicate merges to teachers:
 * e.g., "9/6", "LOP_9/6", "LOP-9-6", AND "LỚP-9A6" all share loose key "9-6"
 * so the teacher can review and merge them with 1 click!
 */
export function getLooseClassSuggestionKey(raw: string | null | undefined): string {
  const canon = canonicalizeLearnerClassName(raw);
  if (!canon) return '';
  // Match "<grade>A<section>" or "<grade>/<section>" -> "<grade>-<section>"
  const slash = canon.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (slash) return `${slash[1]}-${slash[2]}`;
  const gradeAlphaNum = canon.match(/^(\d{1,2})[A-Z](\d{1,2})$/);
  if (gradeAlphaNum) return `${gradeAlphaNum[1]}-${gradeAlphaNum[2]}`;
  return canon;
}

export interface DuplicateClassSuggestion {
  groupKey: string;
  suggestedTarget: string;
  rawClassNames: string[];
  learnerCount: number;
  isExactEquivalent: boolean;
}

/**
 * Scans learners to detect duplicate class spellings (both exact punctuation/prefix variants
 * like "9/6" + "LOP_9/6" + "LOP-9-6" AND near variants like "LỚP-9A6") so teachers can merge
 * them into 1 clean class name with a single click.
 */
export function buildDuplicateClassSuggestions(
  learners: Array<Pick<LearnerProfile, 'className'>>,
): DuplicateClassSuggestion[] {
  const countByRaw = new Map<string, number>();
  for (const l of learners) {
    const raw = String(l.className || '').trim();
    if (!raw) continue;
    countByRaw.set(raw, (countByRaw.get(raw) ?? 0) + 1);
  }

  const byLooseKey = new Map<string, string[]>();
  for (const raw of countByRaw.keys()) {
    const key = getLooseClassSuggestionKey(raw);
    if (!key) continue;
    const list = byLooseKey.get(key) ?? [];
    list.push(raw);
    byLooseKey.set(key, list);
  }

  const suggestions: DuplicateClassSuggestion[] = [];
  for (const [groupKey, rawNames] of byLooseKey.entries()) {
    const sortedRaws = [...rawNames].sort((a, b) => a.localeCompare(b));
    const canonicalSet = new Set(sortedRaws.map((r) => canonicalizeLearnerClassName(r)));
    const needsCleanup =
      sortedRaws.length > 1 ||
      (sortedRaws.length === 1 && canonicalizeLearnerClassName(sortedRaws[0]) !== sortedRaws[0]);
    if (!needsCleanup) continue;

    // Prefer clean slash form (e.g. "9/6") if present; otherwise pick canonical of most populated raw name
    const slashCandidate = Array.from(canonicalSet).find((c) => /^\d{1,2}\/\d{1,2}$/.test(c));
    const topRaw = [...sortedRaws].sort(
      (a, b) => (countByRaw.get(b) ?? 0) - (countByRaw.get(a) ?? 0),
    )[0];
    const suggestedTarget = slashCandidate || canonicalizeLearnerClassName(topRaw);
    const learnerCount = sortedRaws.reduce((sum, r) => sum + (countByRaw.get(r) ?? 0), 0);

    suggestions.push({
      groupKey,
      suggestedTarget,
      rawClassNames: sortedRaws,
      learnerCount,
      isExactEquivalent: canonicalSet.size === 1,
    });
  }

  return suggestions.sort((a, b) => b.learnerCount - a.learnerCount);
}
