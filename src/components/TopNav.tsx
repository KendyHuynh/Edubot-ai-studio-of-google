import { resolveClassroomGroupAvatar } from '../shared/classroomAvatar';
import { CopyDict } from '../shared/i18n';
import { Language, SessionIdentity } from '../shared/types';
import { AppPortal } from '../utils/routing';
import { Avatar3DRenderer } from './Avatar3DRenderer';

export type ActiveTab = 'identity' | 'play' | 'arena10' | 'self_assess' | 'honor' | 'teacher';

interface TopNavProps {
  portal: AppPortal;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  session: SessionIdentity | null;
  classroomFocusMode?: boolean;
  isLockedStudentLink?: boolean;
  copy: CopyDict;
  lang: Language;
  onQuickSwitchShift: () => void;
  onSwitchToStudentPortal: () => void;
}

export function TopNav({
  portal,
  activeTab,
  onSelectTab,
  session,
  classroomFocusMode = false,
  isLockedStudentLink = false,
  copy,
  lang,
  onQuickSwitchShift,
  onSwitchToStudentPortal,
}: TopNavProps) {
  // In Classroom Focus Mode (or teacher-locked join link), hide home self-assessment tab so students stay focused
  const showSelfAssessTab = !isLockedStudentLink && !classroomFocusMode;

  const studentNavItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'identity', label: copy.navIdentity },
    { id: 'play', label: copy.navPlay },
    {
      id: 'arena10',
      label: lang === 'vi' ? '10 Nhóm · Chơi & Học' : '10-Group Arena',
    },
    ...(showSelfAssessTab
      ? [
          {
            id: 'self_assess' as const,
            label: lang === 'vi' ? 'Tự đánh giá 24 NL' : '24-Skill Check',
          },
        ]
      : []),
    { id: 'honor', label: copy.navHonor },
  ];

  const teacherNavItems: Array<{ id: ActiveTab; label: string }> = [
    {
      id: 'teacher',
      label: lang === 'vi' ? 'Quản trị Giáo viên' : 'Teacher Workspace',
    },
    { id: 'honor', label: copy.navHonor },
  ];

  const navItems = portal === 'teacher' ? teacherNavItems : studentNavItems;

  const brandTitle =
    portal === 'teacher'
      ? lang === 'vi'
        ? 'EduBot Giáo Viên'
        : 'EduBot Teacher'
      : copy.brandName;

  const primaryActionLabel =
    portal === 'teacher'
      ? lang === 'vi'
        ? 'Về cổng Học sinh'
        : 'Student Portal'
      : activeTab === 'self_assess'
        ? lang === 'vi'
          ? 'Vào chế độ Lớp học'
          : 'Classroom Mode'
        : session
          ? `${session.classId} · Máy ${String(session.tabletNumber).padStart(2, '0')}`
          : copy.navIdentity;

  const sessionAvatar =
    portal === 'student' && session && activeTab !== 'self_assess'
      ? resolveClassroomGroupAvatar(session.classId, session.tabletNumber, session.avatar3d)
      : null;

  const handlePrimaryAction =
    portal === 'teacher' ? onSwitchToStudentPortal : onQuickSwitchShift;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab(portal === 'teacher' ? 'teacher' : 'identity')}
          className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-sky-700 transition-colors cursor-pointer"
        >
          {brandTitle}
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Điều hướng chính"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-sky-600 text-sky-700 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className={`inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
              sessionAvatar ? 'pl-1.5 pr-3.5 py-1' : 'px-4 py-2'
            }`}
          >
            {sessionAvatar && (
              <Avatar3DRenderer
                config={sessionAvatar}
                size="xs"
                className="border-white/50 shrink-0"
              />
            )}
            <span>{primaryActionLabel}</span>
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="Điều hướng di động"
        className="flex md:hidden items-center justify-around border-t border-slate-100 px-2 py-1 bg-white"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-2 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'text-sky-700 font-semibold underline underline-offset-4'
                  : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
