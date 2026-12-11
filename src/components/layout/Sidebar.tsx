import React from 'react';
import { useApp } from '../../context/AppContext';
import { COLLEGE_CONFIG } from '../../constants/college';
import {
  LayoutDashboard,
  FlaskConical,
  History,
  User,
  LogOut,
  Users2,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  BookOpen,
  CalendarDays,
  Bell,
  Percent,
  HelpCircle,
  ClipboardList,
  Award,
  FileText,
  Wrench,
  X,
} from 'lucide-react';
import { isAlertForTeacher, isNotificationForTeacher } from '../../utils/facultyScope';

interface SidebarProps {
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const {
    currentRole,
    activeNavTab,
    setActiveNavTab,
    logout,
    currentUser,
    studentNotifications,
    facultyNotifications,
    integrityAlerts,
    authorizedAbsenceRequests,
    makeupRequests,
  } = useApp();

  const navigate = (tab: string) => {
    setActiveNavTab(tab);
    onCloseMobile?.();
  };

  const studentUnreadCount = studentNotifications.filter((n) => !n.isRead).length;
  const hasActiveWarning = studentNotifications.some(
    (n) => n.category === 'integrity' && n.warningStatus === 'Active Warning'
  );

  const facultyUnreadCount = facultyNotifications.filter(
    (n) => !n.isRead && isNotificationForTeacher(n, currentUser)
  ).length;
  const pendingIntegrityAlerts = integrityAlerts.filter(
    (a) => a.status === 'Pending Review' && isAlertForTeacher(a, currentUser)
  ).length;
  const pendingEvaluationActions =
    authorizedAbsenceRequests.filter((r) => r.status === 'Pending Approval').length +
    makeupRequests.filter((r) => r.status === 'Pending').length;

  const isLabMgmtActive = [
    'lab_management',
    'lab_sessions',
    'faculty_attendance',
    'scheme_management',
    'student_monitoring',
    'academic_integrity',
  ].includes(activeNavTab);
  const isReportsActive = ['teacher_reports', 'daily_activity_report'].includes(activeNavTab);
  const isProfileActive = ['profile', 'faculty_notifications'].includes(activeNavTab);

  const navItemClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
      active
        ? 'bg-blue-600 text-white shadow-sm shadow-blue-950/40'
        : 'text-slate-300 hover:text-white hover:bg-white/[0.07]'
    }`;

  const iconClass = (active: boolean) =>
    `w-4 h-4 shrink-0 transition-colors ${active ? 'text-white' : 'text-blue-300/80'}`;

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs md:hidden"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0B1528] text-slate-200 border-r border-slate-800/90 flex flex-col shrink-0 select-none transition-transform duration-200 md:sticky md:top-0 md:h-screen md:translate-x-0 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Institution Header */}
        <div className="px-4 py-3.5 border-b border-slate-800/90 bg-[#08101E]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shrink-0 shadow-sm shadow-blue-950/60">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <span
                className="text-xs font-bold text-white block truncate leading-tight tracking-tight"
                title={COLLEGE_CONFIG.name}
              >
                {COLLEGE_CONFIG.shortName}
              </span>
              <span className="text-[10px] text-blue-300 font-mono block truncate mt-0.5">
                {currentRole === 'teacher' && currentUser?.labRoom
                  ? `${currentUser.labRoom} · ${COLLEGE_CONFIG.department}`
                  : currentRole === 'admin'
                  ? 'Central Admin Console'
                  : COLLEGE_CONFIG.department}
              </span>
            </div>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Scroll Area */}
        <nav className="flex-1 py-4 px-3 space-y-5 overflow-y-auto">
          {/* STUDENT ROLE LINKS */}
          {currentRole === 'student' && (
            <div>
              <div className="px-3 mb-2.5 flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                  Student Workspace
                </span>
                <span className="text-[10px] font-mono text-blue-300 font-semibold">
                  Sem {currentUser?.semester || 5}
                </span>
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className={navItemClass(activeNavTab === 'dashboard')}
                >
                  <div className="flex items-center gap-3">
                    <LayoutDashboard className={iconClass(activeNavTab === 'dashboard')} />
                    <span>Dashboard</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('my_lab')}
                  className={navItemClass(activeNavTab === 'my_lab')}
                >
                  <div className="flex items-center gap-3">
                    <FlaskConical className={iconClass(activeNavTab === 'my_lab')} />
                    <span>My Lab</span>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded tabular-nums ${
                      activeNavTab === 'my_lab'
                        ? 'bg-white/20 text-white'
                        : 'bg-blue-500/15 text-blue-200 border border-blue-400/20'
                    }`}
                  >
                    {currentUser?.batch || 'Batch A'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('lab_history')}
                  className={navItemClass(activeNavTab === 'lab_history')}
                >
                  <div className="flex items-center gap-3">
                    <History className={iconClass(activeNavTab === 'lab_history')} />
                    <span>Lab History</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('notifications')}
                  className={navItemClass(activeNavTab === 'notifications')}
                >
                  <div className="flex items-center gap-3">
                    <Bell className={iconClass(activeNavTab === 'notifications')} />
                    <span>Notifications</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {hasActiveWarning && (
                      <span
                        className="w-2 h-2 rounded-full bg-rose-400"
                        title="Active Academic Integrity Warning"
                      />
                    )}
                    {studentUnreadCount > 0 && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded tabular-nums ${
                          activeNavTab === 'notifications'
                            ? 'bg-white/20 text-white'
                            : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                        }`}
                      >
                        {studentUnreadCount}
                      </span>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('attendance')}
                  className={navItemClass(activeNavTab === 'attendance')}
                >
                  <div className="flex items-center gap-3">
                    <Percent className={iconClass(activeNavTab === 'attendance')} />
                    <span>Lab Attendance</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('quizzes')}
                  className={navItemClass(activeNavTab === 'quizzes')}
                >
                  <div className="flex items-center gap-3">
                    <ClipboardList className={iconClass(activeNavTab === 'quizzes')} />
                    <span>Quizzes &amp; Viva</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('support')}
                  className={navItemClass(activeNavTab === 'support')}
                >
                  <div className="flex items-center gap-3">
                    <HelpCircle className={iconClass(activeNavTab === 'support')} />
                    <span>Help &amp; Support</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('profile')}
                  className={navItemClass(activeNavTab === 'profile')}
                >
                  <div className="flex items-center gap-3">
                    <User className={iconClass(activeNavTab === 'profile')} />
                    <span>Student Profile</span>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* FACULTY ROLE LINKS */}
          {currentRole === 'teacher' && (
            <div>
              <div className="px-3 mb-2.5 flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                  Faculty Workspace
                </span>
                <span className="text-[10px] font-mono text-blue-300 font-semibold">
                  {currentUser?.employeeCode || 'FAC'}
                </span>
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className={navItemClass(activeNavTab === 'dashboard')}
                >
                  <div className="flex items-center gap-3">
                    <LayoutDashboard className={iconClass(activeNavTab === 'dashboard')} />
                    <span>Dashboard</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('my_batches')}
                  className={navItemClass(activeNavTab === 'my_batches')}
                >
                  <div className="flex items-center gap-3">
                    <Users2 className={iconClass(activeNavTab === 'my_batches')} />
                    <span>My Students</span>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded tabular-nums ${
                      activeNavTab === 'my_batches'
                        ? 'bg-white/20 text-white'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {currentUser?.assignedBatches?.length || 0}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('quizzes')}
                  className={navItemClass(activeNavTab === 'quizzes')}
                >
                  <div className="flex items-center gap-3">
                    <ClipboardList className={iconClass(activeNavTab === 'quizzes')} />
                    <span>Quiz Management</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('marks_evaluation')}
                  className={navItemClass(activeNavTab === 'marks_evaluation')}
                >
                  <div className="flex items-center gap-3">
                    <Award className={iconClass(activeNavTab === 'marks_evaluation')} />
                    <span>Viva &amp; Marks</span>
                  </div>
                  {pendingEvaluationActions > 0 && (
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded tabular-nums ${
                        activeNavTab === 'marks_evaluation'
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                      }`}
                    >
                      {pendingEvaluationActions}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => navigate('lab_management')}
                  className={navItemClass(isLabMgmtActive)}
                >
                  <div className="flex items-center gap-3">
                    <Wrench className={iconClass(isLabMgmtActive)} />
                    <span>Lab Management</span>
                  </div>
                  {pendingIntegrityAlerts > 0 && (
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded tabular-nums ${
                        isLabMgmtActive
                          ? 'bg-white/20 text-white'
                          : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                      }`}
                    >
                      {pendingIntegrityAlerts}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => navigate('faculty_lab_history')}
                  className={navItemClass(activeNavTab === 'faculty_lab_history')}
                >
                  <div className="flex items-center gap-3">
                    <History className={iconClass(activeNavTab === 'faculty_lab_history')} />
                    <span>Student Lab History</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('teacher_reports')}
                  className={navItemClass(isReportsActive)}
                >
                  <div className="flex items-center gap-3">
                    <FileSpreadsheet className={iconClass(isReportsActive)} />
                    <span>Reports</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('profile')}
                  className={navItemClass(isProfileActive)}
                >
                  <div className="flex items-center gap-3">
                    <User className={iconClass(isProfileActive)} />
                    <span>My Profile</span>
                  </div>
                  {facultyUnreadCount > 0 && (
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded tabular-nums ${
                        isProfileActive
                          ? 'bg-white/20 text-white'
                          : 'bg-blue-500/20 text-blue-200 border border-blue-400/30'
                      }`}
                    >
                      {facultyUnreadCount}
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ADMIN ROLE LINKS */}
          {currentRole === 'admin' && (
            <div>
              <div className="px-3 mb-2.5 flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono">
                  Administrator Control
                </span>
                <span className="text-[10px] font-mono text-blue-300 font-semibold">
                  ADMIN
                </span>
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className={navItemClass(activeNavTab === 'dashboard')}
                >
                  <div className="flex items-center gap-3">
                    <LayoutDashboard className={iconClass(activeNavTab === 'dashboard')} />
                    <span>Admin Dashboard</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('admin_students')}
                  className={navItemClass(activeNavTab === 'admin_students')}
                >
                  <div className="flex items-center gap-3">
                    <GraduationCap className={iconClass(activeNavTab === 'admin_students')} />
                    <span>Student Management</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('admin_teachers')}
                  className={navItemClass(activeNavTab === 'admin_teachers')}
                >
                  <div className="flex items-center gap-3">
                    <Users2 className={iconClass(activeNavTab === 'admin_teachers')} />
                    <span>Faculty Management</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('admin_semesters')}
                  className={navItemClass(activeNavTab === 'admin_semesters')}
                >
                  <div className="flex items-center gap-3">
                    <Layers className={iconClass(activeNavTab === 'admin_semesters')} />
                    <span>Semester &amp; Batches</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('admin_curriculum')}
                  className={navItemClass(activeNavTab === 'admin_curriculum')}
                >
                  <div className="flex items-center gap-3">
                    <BookOpen className={iconClass(activeNavTab === 'admin_curriculum')} />
                    <span>Subjects &amp; Experiments</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('admin_schedules')}
                  className={navItemClass(activeNavTab === 'admin_schedules')}
                >
                  <div className="flex items-center gap-3">
                    <CalendarDays className={iconClass(activeNavTab === 'admin_schedules')} />
                    <span>Lab Schedule Timetable</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('daily_activity_report')}
                  className={navItemClass(activeNavTab === 'daily_activity_report')}
                >
                  <div className="flex items-center gap-3">
                    <FileText className={iconClass(activeNavTab === 'daily_activity_report')} />
                    <span>Daily Activity Report</span>
                  </div>
                </button>
              </div>
            </div>
          )}
        </nav>

        {/* Sidebar Footer / User & Logout */}
        <div className="p-3.5 border-t border-slate-800/90 bg-[#08101E] space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-white truncate">
                {currentUser?.name || currentRole.toUpperCase()}
              </div>
              <div className="text-[10px] font-mono text-slate-400 truncate">
                {currentUser?.usn || currentUser?.employeeCode || currentUser?.email}
              </div>
            </div>
            <span className="text-[10px] font-mono text-blue-300 shrink-0">
              {currentRole.toUpperCase()}
            </span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full py-2 px-3 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 text-slate-200 hover:text-rose-200 border border-slate-700/80 hover:border-rose-400/40 transition-colors flex items-center justify-center gap-2 text-xs font-semibold"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{currentRole === 'teacher' ? 'Logout' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>
    </>
  );
};
