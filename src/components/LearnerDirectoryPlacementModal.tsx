import { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  GitMerge,
  GraduationCap,
  Plus,
  School,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  buildDuplicateClassSuggestions,
  canonicalizeLearnerClassName,
} from '../shared/classNameNormalizer';
import {
  Language,
  LearnerDirectorySchool,
  LearnerGradeBand,
  LearnerProfile,
} from '../shared/types';

type ModalTab = 'directory' | 'placement' | 'merge';
type PlacementStatusFilter = 'all' | 'unmatched' | 'matched';

const KEEP_UNCHANGED_VALUE = '__KEEP__';
const CUSTOM_INPUT_VALUE = '__CUSTOM__';

export interface LearnerDirectoryPlacementModalProps {
  open: boolean;
  initialTab?: ModalTab;
  lang: Language;
  cloudSignedIn: boolean;
  learners: LearnerProfile[];
  directorySchools: LearnerDirectorySchool[];
  savingDirectory: boolean;
  assigningPlacement: boolean;
  mergingClasses: boolean;
  onClose: () => void;
  onSaveDirectory: (nextSchools: LearnerDirectorySchool[]) => Promise<void>;
  onAssignPlacement: (payload: {
    learnerUids: string[];
    targetSchoolName?: string;
    targetClassName?: string;
  }) => Promise<void>;
  onMergeClasses: (sourceClassNames: string[], targetClassName: string) => Promise<void>;
  onAutoMergeAllClasses: () => Promise<void>;
}

function parseClassListInput(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

function isLearnerMatchedToDirectory(
  learner: LearnerProfile,
  schools: LearnerDirectorySchool[],
): { schoolMatched: boolean; classMatched: boolean; fullyMatched: boolean } {
  const sClean = String(learner.schoolName || '').trim().normalize('NFC');
  const cClean = String(learner.className || '').trim().normalize('NFC');
  const matchedSchool = schools.find(
    (s) => s.name.trim().normalize('NFC') === sClean,
  );
  const schoolMatched = Boolean(matchedSchool);
  const classMatched = Boolean(
    matchedSchool &&
      matchedSchool.classes.some((c) => c.trim().normalize('NFC') === cClean),
  );
  return {
    schoolMatched,
    classMatched,
    fullyMatched: schoolMatched && classMatched,
  };
}

export function LearnerDirectoryPlacementModal({
  open,
  initialTab = 'directory',
  lang,
  cloudSignedIn,
  learners,
  directorySchools,
  savingDirectory,
  assigningPlacement,
  mergingClasses,
  onClose,
  onSaveDirectory,
  onAssignPlacement,
  onMergeClasses,
  onAutoMergeAllClasses,
}: LearnerDirectoryPlacementModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);

  // --- Tab 1: Directory Management State ---
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newSchoolGradeBand, setNewSchoolGradeBand] = useState<LearnerGradeBand>('middle');
  const [newSchoolClassesRaw, setNewSchoolClassesRaw] = useState('');
  const [addClassDraftBySchool, setAddClassDraftBySchool] = useState<Record<string, string>>({});

  // --- Tab 2: Student Placement State ---
  const [placementStatusFilter, setPlacementStatusFilter] =
    useState<PlacementStatusFilter>('all');
  const [rawSchoolFilter, setRawSchoolFilter] = useState('');
  const [rawClassFilter, setRawClassFilter] = useState('');
  const [placementSearch, setPlacementSearch] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [targetSchoolChoice, setTargetSchoolChoice] = useState<string>(KEEP_UNCHANGED_VALUE);
  const [customTargetSchool, setCustomTargetSchool] = useState('');
  const [targetClassChoice, setTargetClassChoice] = useState<string>(KEEP_UNCHANGED_VALUE);
  const [customTargetClass, setCustomTargetClass] = useState('');

  // --- Tab 3: Quick Class Merge State ---
  const [mergeSelectedClasses, setMergeSelectedClasses] = useState<string[]>([]);
  const [mergeTargetClass, setMergeTargetClass] = useState('');

  const rawSchoolCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of learners) {
      const s = String(l.schoolName || '').trim();
      if (!s) continue;
      map.set(s, (map.get(s) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], 'vi', { numeric: true }),
    );
  }, [learners]);

  const rawClassCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of learners) {
      const c = String(l.className || '').trim();
      if (!c) continue;
      map.set(c, (map.get(c) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], 'vi', { numeric: true }),
    );
  }, [learners]);

  const unmatchedCount = useMemo(() => {
    if (directorySchools.length === 0) return learners.length;
    return learners.filter(
      (l) => !isLearnerMatchedToDirectory(l, directorySchools).fullyMatched,
    ).length;
  }, [directorySchools, learners]);

  const duplicateClassSuggestions = useMemo(
    () => buildDuplicateClassSuggestions(learners),
    [learners],
  );

  const filteredPlacementLearners = useMemo(() => {
    const q = placementSearch.trim().toLowerCase();
    return learners.filter((l) => {
      if (rawSchoolFilter && String(l.schoolName || '').trim() !== rawSchoolFilter) {
        return false;
      }
      if (rawClassFilter && String(l.className || '').trim() !== rawClassFilter) {
        return false;
      }
      if (placementStatusFilter !== 'all' && directorySchools.length > 0) {
        const status = isLearnerMatchedToDirectory(l, directorySchools);
        if (placementStatusFilter === 'unmatched' && status.fullyMatched) return false;
        if (placementStatusFilter === 'matched' && !status.fullyMatched) return false;
      }
      if (q) {
        const match =
          l.fullName.toLowerCase().includes(q) ||
          (l.email || '').toLowerCase().includes(q) ||
          (l.schoolName || '').toLowerCase().includes(q) ||
          (l.className || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    directorySchools,
    learners,
    placementSearch,
    placementStatusFilter,
    rawClassFilter,
    rawSchoolFilter,
  ]);

  const availableTargetClasses = useMemo(() => {
    if (
      targetSchoolChoice &&
      targetSchoolChoice !== KEEP_UNCHANGED_VALUE &&
      targetSchoolChoice !== CUSTOM_INPUT_VALUE
    ) {
      const found = directorySchools.find((s) => s.name === targetSchoolChoice);
      return found?.classes ?? [];
    }
    const all = new Set<string>();
    for (const s of directorySchools) {
      for (const c of s.classes) all.add(c);
    }
    return Array.from(all).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  }, [directorySchools, targetSchoolChoice]);

  if (!open) return null;

  const handleAddSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newSchoolName.trim().replace(/\s+/g, ' ');
    if (!cleanName) return;
    const now = new Date().toISOString();
    const classesToAdd = parseClassListInput(newSchoolClassesRaw);
    const existingIdx = directorySchools.findIndex(
      (s) => s.name.trim().normalize('NFC').toLowerCase() === cleanName.normalize('NFC').toLowerCase(),
    );
    let nextSchools: LearnerDirectorySchool[];
    if (existingIdx >= 0) {
      const prev = directorySchools[existingIdx];
      nextSchools = directorySchools.map((s, idx) =>
        idx === existingIdx
          ? {
              ...prev,
              gradeBand: newSchoolGradeBand,
              classes: Array.from(new Set([...prev.classes, ...classesToAdd])),
              updatedAt: now,
            }
          : s,
      );
    } else {
      nextSchools = [
        ...directorySchools,
        {
          id: `school-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          gradeBand: newSchoolGradeBand,
          classes: classesToAdd,
          createdAt: now,
          updatedAt: now,
        },
      ];
    }
    await onSaveDirectory(nextSchools);
    setNewSchoolName('');
    setNewSchoolClassesRaw('');
  };

  const handleAddClassesToSchool = async (schoolId: string) => {
    const raw = addClassDraftBySchool[schoolId] || '';
    const toAdd = parseClassListInput(raw);
    if (toAdd.length === 0) return;
    const now = new Date().toISOString();
    const nextSchools = directorySchools.map((s) =>
      s.id === schoolId
        ? {
            ...s,
            classes: Array.from(new Set([...s.classes, ...toAdd])),
            updatedAt: now,
          }
        : s,
    );
    await onSaveDirectory(nextSchools);
    setAddClassDraftBySchool((prev) => ({ ...prev, [schoolId]: '' }));
  };

  const handleRemoveClassFromSchool = async (schoolId: string, className: string) => {
    const now = new Date().toISOString();
    const nextSchools = directorySchools.map((s) =>
      s.id === schoolId
        ? {
            ...s,
            classes: s.classes.filter((c) => c !== className),
            updatedAt: now,
          }
        : s,
    );
    await onSaveDirectory(nextSchools);
  };

  const handleRemoveSchool = async (schoolId: string) => {
    const nextSchools = directorySchools.filter((s) => s.id !== schoolId);
    await onSaveDirectory(nextSchools);
  };

  const resolvedTargetSchool =
    targetSchoolChoice === KEEP_UNCHANGED_VALUE
      ? undefined
      : targetSchoolChoice === CUSTOM_INPUT_VALUE
        ? customTargetSchool.trim() || undefined
        : targetSchoolChoice;

  const resolvedTargetClass =
    targetClassChoice === KEEP_UNCHANGED_VALUE
      ? undefined
      : targetClassChoice === CUSTOM_INPUT_VALUE
        ? customTargetClass.trim() || undefined
        : targetClassChoice;

  const allFilteredSelected =
    filteredPlacementLearners.length > 0 &&
    filteredPlacementLearners.every((l) => selectedUids.includes(l.uid));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredPlacementLearners.map((l) => l.uid));
      setSelectedUids((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set([
        ...selectedUids,
        ...filteredPlacementLearners.map((l) => l.uid),
      ]);
      setSelectedUids(Array.from(merged));
    }
  };

  const toggleSingleUid = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleExecutePlacement = async () => {
    if (selectedUids.length === 0 || (!resolvedTargetSchool && !resolvedTargetClass)) return;
    await onAssignPlacement({
      learnerUids: selectedUids,
      targetSchoolName: resolvedTargetSchool,
      targetClassName: resolvedTargetClass,
    });
    setSelectedUids([]);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-indigo-600" />
              <span>
                {lang === 'vi'
                  ? 'Quản Lý Danh Mục Trường/Lớp & Phân Lớp Học Sinh'
                  : 'School/Class Directory & Student Placement'}
              </span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {lang === 'vi'
                ? 'Tạo danh sách Trường & Lớp chuẩn cho học sinh chọn (có mục Khác để tự nhập), đồng thời xếp lại học sinh cũ mà không mất điểm XP hay hồ sơ.'
                : 'Configure official School & Class dropdowns (with Other fallback) and safely reassign existing learners without losing XP.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 bg-white flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-t-xl border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'directory'
                ? 'border-indigo-600 text-indigo-700 bg-indigo-50/60'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <School className="w-4 h-4" />
            <span>
              {lang === 'vi'
                ? `1. Danh mục Trường & Lớp chuẩn (${directorySchools.length})`
                : `1. Official Directory (${directorySchools.length})`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('placement')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-t-xl border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'placement'
                ? 'border-indigo-600 text-indigo-700 bg-indigo-50/60'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>
              {lang === 'vi' ? '2. Phân Trường & Lớp cho học sinh cũ' : '2. Reassign Existing Learners'}
            </span>
            {unmatchedCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                {unmatchedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('merge')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-t-xl border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'merge'
                ? 'border-indigo-600 text-indigo-700 bg-indigo-50/60'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitMerge className="w-4 h-4" />
            <span>{lang === 'vi' ? '3. Gộp nhanh lớp trùng tên' : '3. Quick Class Merge'}</span>
            {duplicateClassSuggestions.length > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                {duplicateClassSuggestions.length}
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {!cloudSignedIn && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {lang === 'vi'
                ? 'Lưu ý: Đang thao tác ở chế độ cục bộ. Hãy đăng nhập Google Cloud (Admin) để danh mục Trường/Lớp và kết quả phân lớp đồng bộ ngay tới tất cả máy học sinh.'
                : 'Note: Sign in with Admin Google Cloud so the directory and reassignments sync to all student devices.'}
            </div>
          )}

          {/* TAB 1: ADMIN OFFICIAL DIRECTORY */}
          {activeTab === 'directory' && (
            <div className="space-y-5">
              <form
                onSubmit={(e) => void handleAddSchool(e)}
                className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-indigo-900 uppercase tracking-wide flex items-center gap-1.5">
                    <Plus className="w-4 h-4" />
                    <span>
                      {lang === 'vi'
                        ? 'Thêm Trường học & danh sách Lớp mới (hiển thị trong ô chọn của học sinh)'
                        : 'Add New Official School & Classes (shown in student dropdowns)'}
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {lang === 'vi' ? 'Tên trường chuẩn *' : 'Official School Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newSchoolName}
                      onChange={(e) => setNewSchoolName(e.target.value)}
                      placeholder={
                        lang === 'vi'
                          ? 'VD: THCS Nguyễn Thái Bình'
                          : 'e.g. Nguyen Thai Binh Secondary School'
                      }
                      className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {lang === 'vi' ? 'Cấp học' : 'Level'}
                    </label>
                    <select
                      value={newSchoolGradeBand}
                      onChange={(e) => setNewSchoolGradeBand(e.target.value as LearnerGradeBand)}
                      className="w-full px-2.5 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="primary">{lang === 'vi' ? 'Tiểu học' : 'Primary'}</option>
                      <option value="middle">{lang === 'vi' ? 'THCS' : 'Middle'}</option>
                      <option value="high">{lang === 'vi' ? 'THPT' : 'High'}</option>
                    </select>
                  </div>
                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {lang === 'vi'
                        ? 'Các lớp ban đầu (cách nhau bằng dấu phẩy)'
                        : 'Initial Classes (comma-separated)'}
                    </label>
                    <input
                      type="text"
                      value={newSchoolClassesRaw}
                      onChange={(e) => setNewSchoolClassesRaw(e.target.value)}
                      placeholder={lang === 'vi' ? 'VD: 6/1, 7B, 9/6, 9/8' : 'e.g. 6/1, 7B, 9/6'}
                      className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-[11px] text-slate-600">
                    {lang === 'vi'
                      ? 'Học sinh sẽ thấy danh sách này dạng lựa chọn Select; nếu không tìm thấy trường/lớp của mình vẫn có mục "Khác" để tự nhập.'
                      : 'Students select from this list, with an "Other" option if their school/class is not listed.'}
                  </p>
                  <button
                    type="submit"
                    disabled={savingDirectory || !newSchoolName.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {savingDirectory
                        ? lang === 'vi'
                          ? 'Đang lưu...'
                          : 'Saving...'
                        : lang === 'vi'
                          ? 'Thêm trường vào danh mục'
                          : 'Add School to Directory'}
                    </span>
                  </button>
                </div>
              </form>

              {directorySchools.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-2">
                  <School className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-bold text-slate-800">
                    {lang === 'vi'
                      ? 'Chưa có Trường học nào trong danh mục chuẩn'
                      : 'No official schools configured yet'}
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {lang === 'vi'
                      ? 'Hãy thêm trường (ví dụ: THCS Nguyễn Thái Bình) và các lớp (ví dụ: 7B, 9/6, 9/8) ở khung phía trên. Sau đó chuyển sang Tab 2 để phân các học sinh cũ vào đúng trường/lớp chuẩn.'
                      : 'Add schools and classes above, then switch to Tab 2 to assign existing students.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {directorySchools.map((school) => {
                    const matchedLearnersCount = learners.filter(
                      (l) =>
                        String(l.schoolName || '').trim().normalize('NFC') ===
                        school.name.trim().normalize('NFC'),
                    ).length;
                    const draft = addClassDraftBySchool[school.id] ?? '';
                    return (
                      <div
                        key={school.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                              <School className="w-4 h-4 text-indigo-600" />
                              {school.name}
                            </span>
                            {school.gradeBand && (
                              <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-slate-100 text-slate-600">
                                {school.gradeBand === 'primary'
                                  ? 'Tiểu học'
                                  : school.gradeBand === 'middle'
                                    ? 'THCS'
                                    : 'THPT'}
                              </span>
                            )}
                            <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {matchedLearnersCount} HS đang thuộc trường này
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={savingDirectory}
                            onClick={() => void handleRemoveSchool(school.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 cursor-pointer"
                            title="Chỉ xóa khỏi danh sách chọn, KHÔNG xóa hồ sơ hay điểm của học sinh"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{lang === 'vi' ? 'Xóa khỏi danh mục' : 'Remove'}</span>
                          </button>
                        </div>

                        {/* Classes chips */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {school.classes.length === 0 ? (
                            <span className="text-xs italic text-slate-400">
                              {lang === 'vi'
                                ? 'Chưa có lớp nào — thêm lớp ở ô bên dưới.'
                                : 'No classes yet — add classes below.'}
                            </span>
                          ) : (
                            school.classes.map((cls) => (
                              <span
                                key={cls}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-50 text-sky-900 border border-sky-200"
                              >
                                <GraduationCap className="w-3.5 h-3.5 text-sky-600" />
                                <span>{cls}</span>
                                <button
                                  type="button"
                                  disabled={savingDirectory}
                                  onClick={() => void handleRemoveClassFromSchool(school.id, cls)}
                                  className="ml-0.5 text-sky-500 hover:text-rose-600 cursor-pointer"
                                  aria-label={`Remove ${cls}`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))
                          )}
                        </div>

                        {/* Inline Add Classes */}
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                          <input
                            type="text"
                            value={draft}
                            onChange={(e) =>
                              setAddClassDraftBySchool((prev) => ({
                                ...prev,
                                [school.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleAddClassesToSchool(school.id);
                              }
                            }}
                            placeholder={
                              lang === 'vi'
                                ? 'Thêm lớp cho trường này (VD: 9/1, 9/6, 9/8)...'
                                : 'Add classes (e.g. 9/1, 9/6, 9/8)...'
                            }
                            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <button
                            type="button"
                            disabled={savingDirectory || !draft.trim()}
                            onClick={() => void handleAddClassesToSchool(school.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-50 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{lang === 'vi' ? 'Thêm lớp' : 'Add Classes'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: REASSIGN EXISTING LEARNERS SAFELY */}
          {activeTab === 'placement' && (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">
                    {lang === 'vi'
                      ? 'An toàn tuyệt đối cho hồ sơ & điểm số cũ'
                      : '100% Safe for Existing Scores & Profiles'}
                  </p>
                  <p className="mt-0.5 text-emerald-800">
                    {lang === 'vi'
                      ? 'Tên Trường & Lớp học sinh đã điền trước đây được giữ nguyên để thầy/cô nhận biết. Khi thầy/cô phân lại Trường/Lớp chuẩn, toàn bộ XP, 24 năng lực, lịch sử luyện tập, huy hiệu và nhân vật 3D của các em đều giữ nguyên 100%.'
                      : 'Original student-entered school & class names are shown verbatim so you know where each learner belongs. Reassignment preserves 100% of XP, mastery, attempts, awards, and 3D avatars.'}
                  </p>
                </div>
              </div>

              {/* Filter Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={placementSearch}
                    onChange={(e) => setPlacementSearch(e.target.value)}
                    placeholder={lang === 'vi' ? 'Tìm tên HS, trường/lớp cũ...' : 'Search student...'}
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                  />
                </div>
                <select
                  value={placementStatusFilter}
                  onChange={(e) =>
                    setPlacementStatusFilter(e.target.value as PlacementStatusFilter)
                  }
                  className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white text-slate-700"
                >
                  <option value="all">
                    {lang === 'vi' ? `Tất cả học sinh (${learners.length})` : `All (${learners.length})`}
                  </option>
                  <option value="unmatched">
                    {lang === 'vi'
                      ? `Chưa khớp danh mục chuẩn (${unmatchedCount})`
                      : `Unmatched (${unmatchedCount})`}
                  </option>
                  <option value="matched">
                    {lang === 'vi'
                      ? `Đã xếp đúng danh mục (${learners.length - unmatchedCount})`
                      : `Matched (${learners.length - unmatchedCount})`}
                  </option>
                </select>
                <select
                  value={rawSchoolFilter}
                  onChange={(e) => setRawSchoolFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white text-slate-700"
                >
                  <option value="">
                    {lang === 'vi'
                      ? `Tất cả Trường cũ (${rawSchoolCounts.length})`
                      : `All Raw Schools (${rawSchoolCounts.length})`}
                  </option>
                  {rawSchoolCounts.map(([school, count]) => (
                    <option key={school} value={school}>
                      {school} ({count})
                    </option>
                  ))}
                </select>
                <select
                  value={rawClassFilter}
                  onChange={(e) => setRawClassFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white text-slate-700"
                >
                  <option value="">
                    {lang === 'vi'
                      ? `Tất cả Lớp cũ (${rawClassCounts.length})`
                      : `All Raw Classes (${rawClassCounts.length})`}
                  </option>
                  {rawClassCounts.map(([cls, count]) => (
                    <option key={cls} value={cls}>
                      {cls} ({count})
                    </option>
                  ))}
                </select>
              </div>

              {/* Bulk Assignment Controls */}
              <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-indigo-950">
                    {lang === 'vi'
                      ? `Đang chọn ${selectedUids.length} học sinh để phân vào Trường / Lớp chuẩn:`
                      : `${selectedUids.length} learners selected for reassignment:`}
                  </p>
                  {selectedUids.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedUids([])}
                      className="text-[11px] font-bold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                    >
                      {lang === 'vi' ? 'Bỏ chọn tất cả' : 'Clear selection'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-5 space-y-1">
                    <label className="block text-[11px] font-bold text-slate-700">
                      {lang === 'vi' ? 'Trường chuẩn đích' : 'Target Official School'}
                    </label>
                    <select
                      value={targetSchoolChoice}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTargetSchoolChoice(val);
                        if (val !== KEEP_UNCHANGED_VALUE && val !== CUSTOM_INPUT_VALUE) {
                          const found = directorySchools.find((s) => s.name === val);
                          if (
                            targetClassChoice !== KEEP_UNCHANGED_VALUE &&
                            targetClassChoice !== CUSTOM_INPUT_VALUE &&
                            found &&
                            !found.classes.includes(targetClassChoice)
                          ) {
                            setTargetClassChoice(KEEP_UNCHANGED_VALUE);
                          }
                        }
                      }}
                      className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white"
                    >
                      <option value={KEEP_UNCHANGED_VALUE}>
                        {lang === 'vi' ? '— Giữ nguyên Trường cũ —' : '— Keep current school —'}
                      </option>
                      {directorySchools.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                      <option value={CUSTOM_INPUT_VALUE}>
                        {lang === 'vi' ? 'Khác (Tự nhập tên trường đích...)' : 'Custom school...'}
                      </option>
                    </select>
                    {targetSchoolChoice === CUSTOM_INPUT_VALUE && (
                      <input
                        type="text"
                        value={customTargetSchool}
                        onChange={(e) => setCustomTargetSchool(e.target.value)}
                        placeholder={lang === 'vi' ? 'Nhập tên trường đích...' : 'Enter school...'}
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    )}
                  </div>

                  <div className="md:col-span-4 space-y-1">
                    <label className="block text-[11px] font-bold text-slate-700">
                      {lang === 'vi' ? 'Lớp chuẩn đích' : 'Target Official Class'}
                    </label>
                    <select
                      value={targetClassChoice}
                      onChange={(e) => setTargetClassChoice(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white"
                    >
                      <option value={KEEP_UNCHANGED_VALUE}>
                        {lang === 'vi' ? '— Giữ nguyên Lớp cũ —' : '— Keep current class —'}
                      </option>
                      {availableTargetClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                      <option value={CUSTOM_INPUT_VALUE}>
                        {lang === 'vi' ? 'Khác (Tự nhập lớp đích...)' : 'Custom class...'}
                      </option>
                    </select>
                    {targetClassChoice === CUSTOM_INPUT_VALUE && (
                      <input
                        type="text"
                        value={customTargetClass}
                        onChange={(e) => setCustomTargetClass(e.target.value)}
                        placeholder={lang === 'vi' ? 'VD: 9/6' : 'e.g. 9/6'}
                        className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    )}
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="button"
                      disabled={
                        assigningPlacement ||
                        selectedUids.length === 0 ||
                        (!resolvedTargetSchool && !resolvedTargetClass)
                      }
                      onClick={() => void handleExecutePlacement()}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {assigningPlacement
                          ? lang === 'vi'
                            ? 'Đang phân lớp...'
                            : 'Assigning...'
                          : lang === 'vi'
                            ? `Phân ${selectedUids.length} HS`
                            : `Assign (${selectedUids.length})`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Learners Table with Raw Old School & Old Class Preserved */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto max-h-[340px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                      <tr className="text-slate-600 font-bold">
                        <th className="py-2.5 px-3 w-10">
                          <input
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={toggleSelectAllFiltered}
                            aria-label="Chọn tất cả học sinh đang lọc"
                            className="rounded border-slate-300 cursor-pointer"
                          />
                        </th>
                        <th className="py-2.5 px-3">{lang === 'vi' ? 'Học sinh' : 'Learner'}</th>
                        <th className="py-2.5 px-3">
                          {lang === 'vi' ? 'Trường cũ / đang lưu' : 'Current School'}
                        </th>
                        <th className="py-2.5 px-3">
                          {lang === 'vi' ? 'Lớp cũ / đang lưu' : 'Current Class'}
                        </th>
                        <th className="py-2.5 px-3 text-right">
                          {lang === 'vi' ? 'Điểm được giữ nguyên' : 'Preserved Progress'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPlacementLearners.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-500">
                            {lang === 'vi'
                              ? 'Không có học sinh nào khớp bộ lọc hiện tại.'
                              : 'No learners match the current filters.'}
                          </td>
                        </tr>
                      ) : (
                        filteredPlacementLearners.map((l) => {
                          const checked = selectedUids.includes(l.uid);
                          const match = isLearnerMatchedToDirectory(l, directorySchools);
                          const masteredCount = Object.values(l.masteryByCompetency || {}).filter(
                            (m) => m.highestLevel >= 1,
                          ).length;
                          return (
                            <tr
                              key={l.uid}
                              onClick={() => toggleSingleUid(l.uid)}
                              className={`cursor-pointer transition ${
                                checked ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2.5 px-3">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSingleUid(l.uid)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="rounded border-slate-300 cursor-pointer"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <p className="font-bold text-slate-900">{l.fullName}</p>
                                {l.email && (
                                  <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                    {l.email}
                                  </p>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-slate-800">
                                    {l.schoolName || '—'}
                                  </span>
                                  {directorySchools.length > 0 && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                        match.schoolMatched
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-amber-50 text-amber-800 border-amber-200'
                                      }`}
                                    >
                                      {match.schoolMatched ? 'Chuẩn' : 'Chưa xếp'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-900">
                                    {l.className || '—'}
                                  </span>
                                  {directorySchools.length > 0 && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                        match.classMatched
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-amber-50 text-amber-800 border-amber-200'
                                      }`}
                                    >
                                      {match.classMatched ? 'Chuẩn' : 'Cũ'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                                <span className="font-extrabold text-sky-700">{l.totalXp} XP</span>
                                <span className="text-slate-400 mx-1">·</span>
                                <span className="text-slate-600">{masteredCount}/24 NL</span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: QUICK DUPLICATE CLASS MERGE */}
          {activeTab === 'merge' && (
            <div className="space-y-5">
              {duplicateClassSuggestions.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-amber-800 uppercase tracking-wide flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>
                        {lang === 'vi'
                          ? `Phát hiện ${duplicateClassSuggestions.length} cụm lớp trùng / đặt khác ký tự`
                          : `Detected ${duplicateClassSuggestions.length} duplicate class clusters`}
                      </span>
                    </h4>
                    <button
                      type="button"
                      disabled={mergingClasses}
                      onClick={() => void onAutoMergeAllClasses()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>
                        {mergingClasses
                          ? lang === 'vi'
                            ? 'Đang chuẩn hóa...'
                            : 'Merging...'
                          : lang === 'vi'
                            ? 'Chuẩn hóa tất cả tự động'
                            : 'Auto-normalize All'}
                      </span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {duplicateClassSuggestions.map((s) => (
                      <div
                        key={s.groupKey}
                        className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {s.rawClassNames.map((raw) => (
                              <span
                                key={raw}
                                className="px-2 py-0.5 rounded-md text-xs font-bold bg-white border border-slate-200 text-slate-800"
                              >
                                {raw}
                              </span>
                            ))}
                            <span className="text-xs font-bold text-amber-700">→</span>
                            <span className="px-2.5 py-0.5 rounded-md text-xs font-extrabold bg-emerald-100 border border-emerald-300 text-emerald-900">
                              Lớp {s.suggestedTarget}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            {lang === 'vi'
                              ? `Ảnh hưởng ${s.learnerCount} học sinh · Giữ nguyên 100% điểm XP và lịch sử`
                              : `Affects ${s.learnerCount} learners · Preserves 100% XP & history`}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={mergingClasses}
                          onClick={() => void onMergeClasses(s.rawClassNames, s.suggestedTarget)}
                          className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {lang === 'vi' ? 'Gộp ngay' : 'Merge now'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Manual class merge */}
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
                  {lang === 'vi'
                    ? 'Tự chọn các tên lớp muốn gộp chung'
                    : 'Manual Class Merge'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {rawClassCounts.map(([cls, count]) => {
                    const checked = mergeSelectedClasses.includes(cls);
                    return (
                      <label
                        key={cls}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                          checked
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...mergeSelectedClasses, cls]
                                : mergeSelectedClasses.filter((c) => c !== cls);
                              setMergeSelectedClasses(next);
                              if (!mergeTargetClass.trim() && next.length > 0) {
                                setMergeTargetClass(canonicalizeLearnerClassName(next[0]) || next[0]);
                              }
                            }}
                            className="rounded border-slate-300"
                          />
                          <span className="truncate font-bold">{cls}</span>
                        </span>
                        <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                          {count} HS
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <input
                    type="text"
                    value={mergeTargetClass}
                    onChange={(e) => setMergeTargetClass(e.target.value)}
                    placeholder={
                      lang === 'vi'
                        ? 'Nhập tên lớp chuẩn sau khi gộp (VD: 9/6)'
                        : 'Target class name (e.g. 9/6)'
                    }
                    className="flex-1 min-w-[200px] px-3.5 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={
                      mergingClasses ||
                      mergeSelectedClasses.length === 0 ||
                      !mergeTargetClass.trim()
                    }
                    onClick={async () => {
                      await onMergeClasses(mergeSelectedClasses, mergeTargetClass.trim());
                      setMergeSelectedClasses([]);
                      setMergeTargetClass('');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    <GitMerge className="w-4 h-4" />
                    <span>
                      {lang === 'vi'
                        ? `Gộp ${mergeSelectedClasses.length} lớp đã chọn`
                        : `Merge ${mergeSelectedClasses.length} selected`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
