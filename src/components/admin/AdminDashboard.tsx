import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { COLLEGE_CONFIG } from '../../constants/college';
import { TeacherDashboardInspector } from './TeacherDashboardInspector';
import { isCohortAssignedToTeacher, isSessionForTeacher } from '../../utils/facultyScope';
import {
  ShieldCheck,
  GraduationCap,
  Users2,
  Layers,
  BookOpen,
  CalendarDays,
  Plus,
  Eye,
  Database,
  RefreshCw,
  RotateCcw,
  Activity,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export const AdminDashboard: React.FC = () => {
  const {
    currentUser,
    users,
    semesters,
    batches,
    subjects,
    experiments,
    labSessions,
    clipboardEvents,
    activityLogs,
    setActiveNavTab,
    resetAllData,
    refreshBootstrap,
  } = useApp();

  const students = users.filter((u) => u.role === 'student');
  const teachers = useMemo(() => users.filter((u) => u.role === 'teacher'), [users]);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [dbFeedback, setDbFeedback] = useState<string | null>(null);
  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) || null,
    [teachers, selectedTeacherId]
  );

  const batchCounts = [
    { name: 'Sem 5 A', count: students.filter((s) => s.semester === 5 && s.batch === 'Batch A').length },
    { name: 'Sem 5 B', count: students.filter((s) => s.semester === 5 && s.batch === 'Batch B').length },
    { name: 'Sem 5 C', count: students.filter((s) => s.semester === 5 && s.batch === 'Batch C').length },
    { name: 'Sem 3 C', count: students.filter((s) => s.semester === 3 && s.batch === 'Batch C').length },
  ];

  const handleSyncDatabase = async () => {
    await refreshBootstrap();
    setDbFeedback('SQLite state synchronized with server.');
    setTimeout(() => setDbFeedback(null), 4000);
  };

  const handleResetDemoDb = async () => {
    if (confirm(`Reset SmartLab SQLite database to initial ${COLLEGE_CONFIG.shortAcronym} demo state?`)) {
      await resetAllData();
      setDbFeedback('Database restored to verified baseline state.');
      setTimeout(() => setDbFeedback(null), 4000);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Dark Navy & Blue Admin Hero Banner */}
      <div className="bg-gradient-to-br from-[#0B1528] via-[#102246] to-[#1D4ED8] text-white border border-slate-800 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-md">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center font-bold text-xl text-white shrink-0">
            <ShieldCheck className="w-7 h-7 text-blue-200" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-white tracking-tight">{currentUser?.name}</h1>
              <span className="text-[11px] font-mono font-semibold text-blue-200 uppercase">
                · System Administrator
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-blue-100">
              <span className="font-medium text-white">{COLLEGE_CONFIG.name}</span>
              <span aria-hidden="true">·</span>
              <span>{currentUser?.designation || 'Head of Academic Computing'}</span>
              <span aria-hidden="true">·</span>
              <span>{experiments.length} Lab Experiments · {subjects.length} Subjects</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveNavTab('admin_students')}
            className="py-2 px-4 rounded-xl bg-white text-[#0B1528] hover:bg-blue-50 text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Enroll Student</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveNavTab('admin_curriculum')}
            className="py-2 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors border border-white/15 cursor-pointer whitespace-nowrap"
          >
            <span>Manage Curriculum</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveNavTab('daily_activity_report')}
            className="py-2 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors border border-white/15 cursor-pointer whitespace-nowrap"
          >
            <span>Activity Report</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5 shadow-xs">
          <span className="text-xs text-slate-600 font-medium">Total Students</span>
          <div className="text-2xl font-bold text-[#0B1528] font-mono tabular-nums">{students.length}</div>
          <span className="text-[11px] text-blue-600 font-medium">Enrolled Cohort</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5 shadow-xs">
          <span className="text-xs text-slate-600 font-medium">Lab Faculty</span>
          <div className="text-2xl font-bold text-blue-600 font-mono tabular-nums">{teachers.length}</div>
          <span className="text-[11px] text-slate-500">Assigned In-Charge</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5 shadow-xs">
          <span className="text-xs text-slate-600 font-medium">Active Semesters</span>
          <div className="text-2xl font-bold text-[#0B1528] font-mono tabular-nums">{semesters.length}</div>
          <span className="text-[11px] text-slate-500">Configured Terms</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5 shadow-xs">
          <span className="text-xs text-slate-600 font-medium">Configured Batches</span>
          <div className="text-2xl font-bold text-blue-700 font-mono tabular-nums">{batches.length}</div>
          <span className="text-[11px] text-slate-500">Batches A, B, C</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5 shadow-xs">
          <span className="text-xs text-slate-600 font-medium">Active Lab Slots</span>
          <div className="text-2xl font-bold text-emerald-600 font-mono tabular-nums">{labSessions.length}</div>
          <span className="text-[11px] text-slate-500">Timetable Slots</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5 shadow-xs">
          <span className="text-xs text-slate-600 font-medium">Clipboard Flags</span>
          <div className="text-2xl font-bold text-rose-600 font-mono tabular-nums">{clipboardEvents.length}</div>
          <span className="text-[11px] text-rose-700">Violations Blocked</span>
        </div>
      </div>

      {/* Main Grid: Management Hub + Batch Chart & Secure Database Ops */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 Cols: Quick Administrative Management Modules */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
          <div>
            <h2 className="text-sm font-bold text-[#0B1528]">Administration Management Hub</h2>
            <p className="text-xs text-slate-600">
              Direct shortcuts to {COLLEGE_CONFIG.shortAcronym} academic and laboratory management
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <button
              type="button"
              onClick={() => setActiveNavTab('admin_students')}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition-all text-left flex items-start gap-3 group cursor-pointer"
            >
              <GraduationCap className="w-5 h-5 text-blue-600 shrink-0 group-hover:scale-105 transition-transform" />
              <div>
                <span className="font-bold text-slate-900 block">Student Accounts &amp; Roster</span>
                <span className="text-[11px] text-slate-600">
                  Manage student Gmail accounts, USNs, semesters, and Batches A/B/C.
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveNavTab('admin_teachers')}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition-all text-left flex items-start gap-3 group cursor-pointer"
            >
              <Users2 className="w-5 h-5 text-blue-600 shrink-0 group-hover:scale-105 transition-transform" />
              <div>
                <span className="font-bold text-slate-900 block">Faculty Staff Management</span>
                <span className="text-[11px] text-slate-600">
                  Assign lab instructors to specific subjects, lab rooms, and batches.
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveNavTab('admin_semesters')}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition-all text-left flex items-start gap-3 group cursor-pointer"
            >
              <Layers className="w-5 h-5 text-blue-700 shrink-0 group-hover:scale-105 transition-transform" />
              <div>
                <span className="font-bold text-slate-900 block">Semester &amp; Batches (A/B/C)</span>
                <span className="text-[11px] text-slate-600">
                  Create semesters and regulate Batch A, B, C capacities.
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveNavTab('admin_curriculum')}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition-all text-left flex items-start gap-3 group cursor-pointer"
            >
              <BookOpen className="w-5 h-5 text-emerald-600 shrink-0 group-hover:scale-105 transition-transform" />
              <div>
                <span className="font-bold text-slate-900 block">Subjects &amp; Experiments</span>
                <span className="text-[11px] text-slate-600">
                  Author syllabus experiments in C, Python, Java with test cases.
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveNavTab('admin_schedules')}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-blue-500 hover:bg-blue-50/40 transition-all text-left flex items-start gap-3 group sm:col-span-2 cursor-pointer"
            >
              <CalendarDays className="w-5 h-5 text-blue-600 shrink-0 group-hover:scale-105 transition-transform" />
              <div>
                <span className="font-bold text-slate-900 block">Laboratory Timetable &amp; Slot Schedules</span>
                <span className="text-[11px] text-slate-600">
                  Master laboratory timetable controlling weekly slot allocations for Batches A, B, and C.
                </span>
              </div>
            </button>
          </div>

          {/* Secure Database Operations & Recent Lab Activity */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              <div className="w-8 h-8 rounded-lg bg-[#0B1528] text-white flex items-center justify-center shrink-0">
                <Database className="w-4 h-4 text-blue-300" />
              </div>
              <div>
                <span className="font-bold text-slate-900 block">Database &amp; Audit Operations</span>
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {activityLogs.length} audit entries · SQLite persistence active
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSyncDatabase}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                <span>Sync Data</span>
              </button>
              <button
                type="button"
                onClick={handleResetDemoDb}
                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Demo DB</span>
              </button>
            </div>
          </div>
          {dbFeedback && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
              {dbFeedback}
            </div>
          )}
        </div>

        {/* Right 5 Cols: Batch Distribution Chart + Live Lab Activity Feed */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-xs">
            <h2 className="text-sm font-bold text-[#0B1528]">Student Distribution by Batch</h2>
            <p className="text-xs text-slate-600">Verified enrollment counts per laboratory division</p>

            <div className="h-52 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={batchCounts} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={10} />
                  <YAxis stroke="#64748b" fontSize={10} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#ffffff', borderColor: '#cbd5e1', fontSize: '11px' }}
                  />
                  <Bar dataKey="count" name="Enrolled Students" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1528] flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                <span>Recent Lab Activity</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveNavTab('daily_activity_report')}
                className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Full Report
              </button>
            </div>
            {activityLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No recent activity logged yet.</p>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                {activityLogs.slice(0, 4).map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 truncate block">
                        {log.userName} · {log.action}
                      </span>
                      <span className="text-[11px] text-slate-500 truncate block">{log.details}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0 tabular-nums">
                      {log.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Admin: Teacher Dashboard Inspector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0B1528] flex items-center gap-2">
              <Eye className="w-4 h-4 text-blue-600" />
              <span>Teacher Dashboard Inspector (Assigned Batches &amp; Student Programs)</span>
            </h2>
            <p className="text-xs text-slate-600">
              Select any faculty member to view their assigned batches, enrolled students, programs, quizzes, attendance, and marks.
            </p>
          </div>
          <select
            value={selectedTeacherId}
            onChange={(e) => setSelectedTeacherId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 focus:outline-hidden focus:border-blue-600 min-w-[240px]"
          >
            <option value="">-- Select a Teacher Dashboard --</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.employeeCode || 'FAC'} · {(t.assignedBatches || []).length} batches)
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {teachers.map((t) => {
            const isSelected = t.id === selectedTeacherId;
            const batchCount = (t.assignedBatches || []).length;
            const studentCount = students.filter((st) =>
              isCohortAssignedToTeacher(t, st.semester || st.currentSemester || 5, st.batch || 'Batch A')
            ).length;
            const programCount = labSessions.filter((ls) => isSessionForTeacher(ls, t)).length;

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTeacherId(isSelected ? '' : t.id)}
                className={`p-3.5 rounded-xl border text-left transition-all space-y-2 cursor-pointer ${
                  isSelected
                    ? 'bg-blue-50 border-blue-600 shadow-xs'
                    : 'bg-slate-50/70 border-slate-200 hover:border-blue-300 hover:bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {t.avatar ? (
                    <img
                      src={t.avatar}
                      alt={t.name}
                      className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-[#0B1528] text-white flex items-center justify-center font-bold text-xs shrink-0">
                      {t.name.charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{t.name}</div>
                    <div className="text-[10px] font-mono text-slate-500 truncate">
                      {t.employeeCode} · {t.labRoom || 'ISE-LAB'}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1 pt-2 border-t border-slate-200 text-[10px] font-mono tabular-nums text-slate-600">
                  <span>Batches: <strong className="text-slate-900">{batchCount}</strong></span>
                  <span>Students: <strong className="text-blue-700">{studentCount}</strong></span>
                  <span>Programs: <strong className="text-emerald-700">{programCount}</strong></span>
                </div>
              </button>
            );
          })}
        </div>

        {selectedTeacher && (
          <div className="pt-2">
            <TeacherDashboardInspector
              teacher={selectedTeacher}
              onClose={() => setSelectedTeacherId('')}
              onManagePermissions={() => setActiveNavTab('admin_teachers')}
            />
          </div>
        )}
      </div>
    </div>
  );
};
