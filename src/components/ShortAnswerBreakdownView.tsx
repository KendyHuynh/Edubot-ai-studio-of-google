import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { parseShortAnswerClauses } from '../shared/scoring';
import { Language } from '../shared/types';

interface ShortAnswerBreakdownChipsProps {
  matchedKeywords: string[];
  missingKeywords: string[];
  matchedCount: number;
  totalCount: number;
  lang: Language;
  compact?: boolean;
}

/**
 * Displays per-factor grading results for multi-factor Short Answer questions:
 * - Green check chips for matched ideas
 * - Amber/orange exclamation chips for missing/mistyped ideas
 */
export function ShortAnswerBreakdownChips({
  matchedKeywords,
  missingKeywords,
  matchedCount,
  totalCount,
  lang,
  compact = false,
}: ShortAnswerBreakdownChipsProps) {
  if (totalCount < 2) return null;

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2 text-left'}>
      <div className="flex flex-wrap items-center gap-1.5">
        {matchedKeywords.map((kw, idx) => (
          <span
            key={`m-${idx}-${kw}`}
            className={`inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-100/90 text-emerald-900 font-bold ${
              compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
            }`}
          >
            <CheckCircle2 className={compact ? 'w-3 h-3 text-emerald-700 shrink-0' : 'w-3.5 h-3.5 text-emerald-700 shrink-0'} />
            <span>{kw}</span>
          </span>
        ))}
        {missingKeywords.map((kw, idx) => (
          <span
            key={`x-${idx}-${kw}`}
            className={`inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-100/90 text-amber-950 font-bold ${
              compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
            }`}
          >
            <AlertCircle className={compact ? 'w-3 h-3 text-amber-700 shrink-0' : 'w-3.5 h-3.5 text-amber-700 shrink-0'} />
            <span>
              {lang === 'vi' ? `Thiếu: ${kw}` : `Missing: ${kw}`}
            </span>
          </span>
        ))}
      </div>
      {!compact && matchedCount > 0 && matchedCount < totalCount && (
        <p className="text-[11px] font-semibold text-amber-900/90">
          {lang === 'vi'
            ? `Đạt ${matchedCount}/${totalCount} ý bắt buộc (${Math.round((matchedCount / totalCount) * 100)}% điểm câu hỏi). Bổ sung thêm các ý còn thiếu để đạt điểm tối đa + thưởng tốc độ!`
            : `Matched ${matchedCount}/${totalCount} required points (${Math.round((matchedCount / totalCount) * 100)}% credit). Include all missing ideas for full points + speed bonus!`}
        </p>
      )}
    </div>
  );
}

interface ShortAnswerKeyPillsProps {
  correctPattern: string;
  lang: Language;
  variant?: 'editor' | 'projector';
}

/**
 * Renders parsed AND (`+`/`&`) + OR (`|`) short-answer clauses as numbered pills
 * so teachers can verify their answer key in LessonEditorModal and students can read
 * all required elements clearly on the classroom projector.
 */
export function ShortAnswerKeyPills({
  correctPattern,
  lang,
  variant = 'projector',
}: ShortAnswerKeyPillsProps) {
  const clauses = parseShortAnswerClauses(correctPattern);
  if (clauses.length < 2) return null;

  const pctPerItem = Math.round(100 / clauses.length);
  const isEditor = variant === 'editor';

  return (
    <div className={isEditor ? 'pt-1.5 space-y-1.5' : 'pt-2 space-y-2'}>
      <div className="flex flex-wrap items-center gap-1.5">
        {clauses.map((clause, idx) => (
          <span
            key={`${idx}-${clause.label}`}
            className={`inline-flex items-center gap-1.5 rounded-lg border font-bold ${
              isEditor
                ? 'px-2 py-0.5 text-[11px] border-indigo-200 bg-indigo-50 text-indigo-900'
                : 'px-3 py-1 text-xs sm:text-sm border-emerald-300 bg-white text-emerald-950 shadow-2xs'
            }`}
          >
            <span
              className={`inline-flex items-center justify-center rounded font-black ${
                isEditor
                  ? 'w-4 h-4 text-[10px] bg-indigo-600 text-white'
                  : 'w-5 h-5 text-[11px] bg-emerald-600 text-white'
              }`}
            >
              {idx + 1}
            </span>
            <span>{clause.label}</span>
          </span>
        ))}
      </div>
      <p className={isEditor ? 'text-[11px] text-indigo-700 font-semibold' : 'text-xs text-emerald-800 font-semibold'}>
        {lang === 'vi'
          ? `Chế độ Đủ ý (AND): ${clauses.length} ý bắt buộc (~${pctPerItem}% điểm/ý) · Tự động chấm điểm thành phần & du di lỗi gõ nhẹ.`
          : `Multi-factor AND mode: ${clauses.length} required points (~${pctPerItem}% each) · Instant partial credit & typo tolerance.`}
      </p>
    </div>
  );
}
