import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { COLLEGE_CONFIG } from '../../constants/college';
import {
  Code2,
  Moon,
  Sun,
  Bell,
  RotateCcw,
  ChevronDown,
  LogOut,
  Menu,
} from 'lucide-react';
import { isNotificationForTeacher } from '../../utils/facultyScope';

interface NavbarProps {
  onToggleMobileSidebar?: () => void;
}

const TAB_TITLES: Record<string, string> = {
  dashboard: 'Dashboard Overview',
  my_lab: 'My Lab Coding Workspace',
  lab_history: 'Lab History & Evaluations',
  notifications: 'Student Notifications',
  attendance: 'Lab Attendance Ledger',
  quizzes: 'Quizzes & Viva Preparation',
  support: 'Help & Support',
  profile: 'Account Profile',
  my_batches: 'Student & Batch Management',
  marks_evaluation: 'Viva, Marks & Absence Rescheduling',
  lab_management: 'Lab Session & Integrity Control',
  lab_sessions: 'Lab Sessions',
  faculty_attendance: 'Faculty Attendance',
  scheme_management: 'Evaluation Scheme',
  student_monitoring: 'Live Student Monitor',
  academic_integrity: 'Academic Integrity Review',
  faculty_lab_history: 'Student Lab History',
  teacher_reports: 'Reports & Analytics',
  daily_activity_report: 'Daily Lab Activity Report',
  faculty_notifications: 'Faculty Notifications',
  admin_students: 'Student Accounts Directory',
  admin_teachers: 'Faculty Accounts Directory',
  admin_semesters: 'Semesters & Batch Allocation',
  admin_curriculum: 'Subjects & Lab Experiments',
  admin_schedules: 'Lab Schedule Timetable',
};

export const Navbar: React.FC<NavbarProps> = ({ onToggleMobileSidebar }) => {
  const {
    currentUser,
    currentRole,
    activeNavTab,
    theme,
    toggleTheme,
    logout,
    resetAllData,
    clipboardEvents,
    studentNotifications,
    facultyNotifications,
    setActiveNavTab,
    markStudentNotificationAsRead,
    markFacultyNotificationAsRead,
  } = useApp();

  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const scopedFacultyNotifications =
    currentRole === 'teacher'
      ? facultyNotifications.filter((n) => isNotificationForTeacher(n, currentUser))
      : facultyNotifications;

  const studentUnread = studentNotifications.filter((n) => !n.isRead).length;
  const facultyUnread = scopedFacultyNotifications.filter((n) => !n.isRead).length;
  const unreadCount =
    currentRole === 'student'
      ? studentUnread
      : currentRole === 'teacher'
      ? facultyUnread
      : clipboardEvents.length;

  const activeSectionTitle = TAB_TITLES[activeNavTab] || 'SmartLab Portal';

  return (
    <header className="h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200/90 px-4 lg:px-6 flex items-center justify-between gap-4 select-none sticky top-0 z-40">
      {/* Brand & Active Page Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        {onToggleMobileSidebar && (
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            className="md:hidden p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700"
            aria-label="Open navigation menu"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0B1528] to-blue-700 flex items-center justify-center shrink-0 shadow-xs">
          <Code2 className="w-5 h-5 text-white" />
        </div>
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-base sm:text-lg font-bold tracking-tight text-[#0B1528] font-mono shrink-0">
              Smart<span className="text-blue-600">Lab</span>
            </span>
            <span className="hidden sm:inline text-slate-300">/</span>
            <span className="hidden sm:inline text-xs font-semibold text-slate-700 truncate">
              {activeSectionTitle}
            </span>
          </div>
          <span
            className="text-[11px] text-slate-500 font-medium hidden sm:inline truncate max-w-xs md:max-w-md lg:max-w-lg"
            title={COLLEGE_CONFIG.name}
          >
            {currentRole === 'admin'
              ? `Admin Console · ${COLLEGE_CONFIG.shortName}`
              : currentRole === 'teacher'
              ? `Faculty Workspace · ${currentUser?.labRoom || 'ISE-LAB-01'} · ${COLLEGE_CONFIG.shortName}`
              : `Student Portal · ${currentUser?.usn || ''} · ${COLLEGE_CONFIG.shortName}`}
          </span>
        </div>
      </div>

      {/* Controls: Theme, Notifications, Sync/Reset, User Menu */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-[#0B1528] transition-colors"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} theme`}
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-600" />
          ) : (
            <Moon className="w-4 h-4 text-blue-600" />
          )}
        </button>

        {/* Notifications Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowNotifications((prev) => !prev);
              setShowUserDropdown(false);
            }}
            className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-[#0B1528] transition-colors relative"
            title="Lab & Academic Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-[10px] font-bold text-white flex items-center justify-center ring-2 ring-white tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div
              className="absolute right-0 mt-2 w-84 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl p-3.5 z-50 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">
                    {currentRole === 'student'
                      ? 'Student Notifications'
                      : currentRole === 'teacher'
                      ? 'Faculty Alert Feed'
                      : 'Lab Activity Alerts'}
                  </span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-blue-50 text-blue-700 border border-blue-200 tabular-nums">
                      {unreadCount} unread
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications(false);
                    if (currentRole === 'student') setActiveNavTab('notifications');
                    if (currentRole === 'teacher') setActiveNavTab('faculty_notifications');
                    if (currentRole === 'admin') setActiveNavTab('daily_activity_report');
                  }}
                  className="text-[11px] text-blue-600 hover:text-blue-700 font-semibold hover:underline"
                >
                  View All
                </button>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {currentRole === 'student' && (
                  <>
                    {studentNotifications.length === 0 ? (
                      <p className="text-slate-500 text-center py-4">No notifications yet.</p>
                    ) : (
                      studentNotifications.slice(0, 4).map((notif) => (
                        <div
                          key={notif.id}
                          onClick={() => {
                            void markStudentNotificationAsRead(notif.id);
                            setShowNotifications(false);
                            setActiveNavTab('notifications');
                          }}
                          className={`p-2.5 rounded-xl border cursor-pointer transition-colors ${
                            notif.category === 'integrity'
                              ? 'bg-rose-50 border-rose-200'
                              : !notif.isRead
                              ? 'bg-blue-50/70 border-blue-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-[10px] font-mono uppercase font-semibold text-blue-700">
                              {notif.category}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {notif.timestamp}
                            </span>
                          </div>
                          <p className="font-semibold text-slate-900 text-[11px] leading-tight">
                            {notif.title}
                          </p>
                          <p className="text-[10px] text-slate-600 line-clamp-2 mt-0.5">
                            {notif.description}
                          </p>
                        </div>
                      ))
                    )}
                  </>
                )}

                {currentRole === 'teacher' && (
                  <>
                    {scopedFacultyNotifications.length === 0 ? (
                      <p className="text-slate-500 text-center py-4">
                        No active alerts for your cohorts.
                      </p>
                    ) : (
                      scopedFacultyNotifications.slice(0, 4).map((notif) => (
                        <div
                          key={notif.id}
                          onClick={() => {
                            void markFacultyNotificationAsRead(notif.id);
                            setShowNotifications(false);
                            if (notif.category === 'integrity') {
                              setActiveNavTab('academic_integrity');
                            } else {
                              setActiveNavTab('faculty_notifications');
                            }
                          }}
                          className={`p-2.5 rounded-xl border cursor-pointer transition-colors ${
                            notif.category === 'integrity'
                              ? 'bg-rose-50 border-rose-200'
                              : !notif.isRead
                              ? 'bg-blue-50/70 border-blue-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span
                              className={`text-[10px] font-mono uppercase font-semibold ${
                                notif.category === 'integrity'
                                  ? 'text-rose-700'
                                  : notif.category === 'submission'
                                  ? 'text-emerald-700'
                                  : 'text-blue-700'
                              }`}
                            >
                              {notif.category === 'integrity'
                                ? 'Academic Integrity'
                                : notif.category === 'submission'
                                ? 'Submission'
                                : notif.category === 'session'
                                ? 'Lab Session'
                                : 'Announcement'}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {notif.timestamp}
                            </span>
                          </div>
                          <p className="font-semibold text-slate-900 text-[11px] leading-tight">
                            {notif.title}
                          </p>
                          <p className="text-[10px] text-slate-600 line-clamp-2 mt-0.5">
                            {notif.description}
                          </p>
                        </div>
                      ))
                    )}
                  </>
                )}

                {currentRole === 'admin' && (
                  <>
                    {clipboardEvents.length === 0 ? (
                      <p className="text-slate-500 text-center py-4">No active security alerts.</p>
                    ) : (
                      clipboardEvents.slice(0, 4).map((evt) => (
                        <div
                          key={evt.id}
                          className="p-2.5 rounded-xl bg-slate-50 border border-rose-200 text-rose-700 space-y-1"
                        >
                          <div className="flex items-center justify-between font-semibold text-[11px]">
                            <span>
                              {evt.studentName} ({evt.usn})
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              {new Date(evt.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-700">{evt.details}</p>
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Admin Demo DB Reset / Non-admin Server Sync */}
        <button
          type="button"
          onClick={async () => {
            if (currentRole === 'admin') {
              if (
                confirm(
                  `Reset SmartLab SQLite database to initial ${COLLEGE_CONFIG.shortAcronym} demo state?`
                )
              ) {
                await resetAllData();
              }
            } else {
              await resetAllData();
            }
          }}
          className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-[#0B1528] transition-colors"
          title={
            currentRole === 'admin'
              ? `Reset demo ${COLLEGE_CONFIG.shortAcronym} database`
              : 'Sync latest data from server'
          }
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        {/* User Profile Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowUserDropdown((prev) => !prev);
              setShowNotifications(false);
            }}
            className="flex items-center gap-2 pl-2 pr-2 py-1 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-300 transition-colors text-left"
          >
            {currentUser?.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="w-7 h-7 rounded-full object-cover border border-blue-200"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-[#0B1528] flex items-center justify-center text-xs font-bold text-white">
                {currentUser?.name?.charAt(0) || 'U'}
              </div>
            )}
            <div className="hidden md:flex flex-col text-xs leading-tight">
              <span className="font-semibold text-slate-800">{currentUser?.name}</span>
              <span className="text-[10px] text-slate-500 font-mono">
                {currentUser?.role === 'student'
                  ? `${currentUser.usn} · ${currentUser.batch}`
                  : currentUser?.role === 'teacher'
                  ? `${currentUser.employeeCode || 'FAC'} · ${currentUser.labRoom || 'ISE-LAB-01'}`
                  : 'System Administrator'}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
          </button>

          {showUserDropdown && (
            <div
              className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl py-2 z-50 text-xs"
              onClick={() => setShowUserDropdown(false)}
            >
              <div className="px-3.5 py-2.5 border-b border-slate-100">
                <p className="font-semibold text-slate-900">{currentUser?.name}</p>
                <p className="text-slate-500 text-[11px] truncate">{currentUser?.email}</p>
                {currentUser?.role === 'student' && (
                  <p className="text-[10px] text-blue-700 font-mono mt-1">
                    Semester {currentUser.semester} · {currentUser.batch}
                  </p>
                )}
                {currentUser?.role === 'teacher' && (
                  <p className="text-[10px] text-blue-700 font-mono mt-1">
                    {currentUser.employeeCode} · {currentUser.labRoom || 'ISE-LAB-01'} ·{' '}
                    {currentUser.assignedBatches?.length || 0} batches
                  </p>
                )}
              </div>

              <div className="pt-1.5 px-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                  }}
                  className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-2 text-rose-600 hover:bg-rose-50 transition-colors font-medium"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>
                    {currentRole === 'teacher' ? 'Switch Faculty / Sign Out' : 'Log Out of Session'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
