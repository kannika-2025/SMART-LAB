import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Quiz, QuizLiveMonitorSummary } from '../../types';
import { isQuizForTeacher } from '../../utils/facultyScope';
import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  Play,
  Radio,
  RefreshCw,
  Square,
  Users,
  WifiOff,
  Award,
} from 'lucide-react';

interface LiveQuizMonitorPanelProps {
  initialQuizId?: string;
  compact?: boolean;
}

export const LiveQuizMonitorPanel: React.FC<LiveQuizMonitorPanelProps> = ({
  initialQuizId,
  compact = false,
}) => {
  const {
    currentUser,
    quizzes,
    liveQuizMonitors,
    fetchQuizMonitor,
    joinQuizMonitorRoom,
    startLiveQuiz,
    endLiveQuiz,
    releaseQuizResults,
  } = useApp();

  const teacherQuizzes = useMemo(() => {
    const mine = quizzes.filter((q) => isQuizForTeacher(q, currentUser));
    return mine.length > 0 ? mine : quizzes;
  }, [quizzes, currentUser]);

  const defaultQuizId = useMemo(() => {
    if (initialQuizId && teacherQuizzes.some((q) => q.id === initialQuizId)) {
      return initialQuizId;
    }
    const live = teacherQuizzes.find((q) => q.status === 'live' || q.status === 'active');
    if (live) return live.id;
    const waiting = teacherQuizzes.find(
      (q) => q.status === 'waiting_for_teacher' || q.status === 'scheduled'
    );
    if (waiting) return waiting.id;
    return teacherQuizzes[0]?.id || '';
  }, [initialQuizId, teacherQuizzes]);

  const [selectedQuizId, setSelectedQuizId] = useState<string>(defaultQuizId);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [tickNow, setTickNow] = useState<number>(Date.now());
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (initialQuizId) {
      setSelectedQuizId(initialQuizId);
    } else if (!selectedQuizId && defaultQuizId) {
      setSelectedQuizId(defaultQuizId);
    }
  }, [initialQuizId, defaultQuizId, selectedQuizId]);

  const selectedQuiz: Quiz | undefined = useMemo(
    () => teacherQuizzes.find((q) => q.id === selectedQuizId) || teacherQuizzes[0],
    [teacherQuizzes, selectedQuizId]
  );

  const monitor: QuizLiveMonitorSummary | undefined = selectedQuiz
    ? liveQuizMonitors[selectedQuiz.id]
    : undefined;

  useEffect(() => {
    if (!selectedQuiz?.id) return;
    joinQuizMonitorRoom(selectedQuiz.id);
    void fetchQuizMonitor(selectedQuiz.id);
  }, [selectedQuiz?.id, joinQuizMonitorRoom]);

  // 1-second live countdown + 5s periodic sync while live/waiting
  useEffect(() => {
    const secTimer = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(secTimer);
  }, []);

  useEffect(() => {
    if (!selectedQuiz?.id) return;
    const isLive = selectedQuiz.status === 'live' || selectedQuiz.status === 'active';
    const isWaiting =
      selectedQuiz.status === 'waiting_for_teacher' || selectedQuiz.status === 'scheduled';
    if (!isLive && !isWaiting) return;
    const syncTimer = setInterval(() => {
      void fetchQuizMonitor(selectedQuiz.id);
    }, 5000);
    return () => clearInterval(syncTimer);
  }, [selectedQuiz?.id, selectedQuiz?.status]);

  const remainingSeconds = useMemo(() => {
    if (!selectedQuiz) return 0;
    const isLive = selectedQuiz.status === 'live' || selectedQuiz.status === 'active';
    if (!isLive) return 0;
    const expIso = monitor?.expiresAt || selectedQuiz.expiresAt;
    if (expIso) {
      const expMs = Date.parse(expIso);
      if (Number.isFinite(expMs)) {
        return Math.max(0, Math.floor((expMs - tickNow) / 1000));
      }
    }
    return monitor?.remainingSeconds ?? Math.max(0, selectedQuiz.durationMinutes * 60);
  }, [selectedQuiz, monitor?.expiresAt, monitor?.remainingSeconds, tickNow]);

  const formatMmSs = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleStart = async () => {
    if (!selectedQuiz || actionBusy) return;
    setActionBusy(true);
    setFeedback(null);
    const res = await startLiveQuiz(selectedQuiz.id);
    await fetchQuizMonitor(selectedQuiz.id);
    setActionBusy(false);
    setFeedback({
      type: res.ok ? 'success' : 'error',
      text: res.ok
        ? `Quiz "${selectedQuiz.title}" is now LIVE. All eligible students notified in real time.`
        : res.error || 'Could not start quiz.',
    });
  };

  const handleEnd = async () => {
    if (!selectedQuiz || actionBusy) return;
    setActionBusy(true);
    setFeedback(null);
    const res = await endLiveQuiz(selectedQuiz.id);
    setActionBusy(false);
    setFeedback({
      type: res.ok ? 'success' : 'error',
      text: res.ok
        ? `Quiz ended. Active attempts auto-submitted and graded.`
        : res.error || 'Could not end quiz.',
    });
  };

  const handleToggleRelease = async () => {
    if (!selectedQuiz || actionBusy) return;
    setActionBusy(true);
    setFeedback(null);
    const nextVal = !selectedQuiz.resultsReleased;
    const res = await releaseQuizResults(selectedQuiz.id, nextVal);
    await fetchQuizMonitor(selectedQuiz.id);
    setActionBusy(false);
    setFeedback({
      type: res.ok ? 'success' : 'error',
      text: res.ok
        ? nextVal
          ? 'Results & explanations released to students.'
          : 'Results hidden from students.'
        : res.error || 'Could not update result visibility.',
    });
  };

  const filteredStudents = useMemo(() => {
    const list = monitor?.students || [];
    if (statusFilter === 'all') return list;
    return list.filter((s) => s.quizStatus.toLowerCase().replace(/[^a-z]/g, '') === statusFilter);
  }, [monitor?.students, statusFilter]);

  const statusBadge = (status: string) => {
    switch (status) {
      case 'Submitted':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Auto-Submitted':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      case 'In Progress':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'Started':
        return 'bg-cyan-50 text-cyan-700 border-cyan-200';
      case 'Disconnected':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'Waiting':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  };

  const quizStatusLabel = (status?: string) => {
    switch (status) {
      case 'live':
      case 'active':
        return { text: 'LIVE NOW', cls: 'bg-emerald-600 text-white' };
      case 'waiting_for_teacher':
        return { text: 'WAITING FOR TEACHER', cls: 'bg-amber-500 text-white' };
      case 'scheduled':
        return { text: 'SCHEDULED', cls: 'bg-blue-600 text-white' };
      case 'completed':
        return { text: 'COMPLETED', cls: 'bg-indigo-600 text-white' };
      case 'closed':
        return { text: 'CLOSED', cls: 'bg-slate-600 text-white' };
      default:
        return { text: 'DRAFT', cls: 'bg-slate-400 text-white' };
    }
  };

  if (teacherQuizzes.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-600">
        No quizzes created yet. Create a quiz with a question bank to monitor live student attempts.
      </div>
    );
  }

  const isLive = selectedQuiz?.status === 'live' || selectedQuiz?.status === 'active';
  const isEnded = selectedQuiz?.status === 'completed' || selectedQuiz?.status === 'closed';
  const badge = quizStatusLabel(selectedQuiz?.status);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      {/* Header Bar */}
      <div className="px-5 py-4 bg-gradient-to-r from-[#0B1528] to-[#13294B] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <Radio className={`w-5 h-5 ${isLive ? 'text-emerald-400 animate-pulse' : 'text-blue-300'}`} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-white truncate">
                Live Quiz Monitoring &amp; Control
              </h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${badge.cls}`}>
                {badge.text}
              </span>
            </div>
            <p className="text-[11px] text-blue-200 truncate">
              {selectedQuiz?.title} · Sem {selectedQuiz?.semesterNumber} · {selectedQuiz?.batch} ·{' '}
              {selectedQuiz?.questionsPerStudent || selectedQuiz?.questions.length} Qs/student from{' '}
              {selectedQuiz?.questionBankCount || selectedQuiz?.questions.length} bank
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!compact && (
            <select
              value={selectedQuiz?.id || ''}
              onChange={(e) => setSelectedQuizId(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-xs text-white focus:outline-hidden"
            >
              {teacherQuizzes.map((q) => (
                <option key={q.id} value={q.id} className="text-slate-900">
                  {q.title} ({q.status.replace(/_/g, ' ')})
                </option>
              ))}
            </select>
          )}

          <div className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs font-mono flex items-center gap-1.5 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-amber-300" />
            <span>{isLive ? formatMmSs(remainingSeconds) : `${selectedQuiz?.durationMinutes || 15}m`}</span>
          </div>

          {!isLive && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleStart()}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isEnded ? 'Restart Quiz' : 'Start Quiz'}</span>
            </button>
          )}

          {isLive && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleEnd()}
              className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>End Quiz</span>
            </button>
          )}

          {isEnded && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleToggleRelease()}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                selectedQuiz?.resultsReleased
                  ? 'bg-indigo-500 text-white hover:bg-indigo-400'
                  : 'bg-white text-slate-900 hover:bg-blue-50'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>{selectedQuiz?.resultsReleased ? 'Results Released' : 'Release Results'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => selectedQuiz && void fetchQuizMonitor(selectedQuiz.id)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors cursor-pointer"
            title="Refresh live monitor"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-5 py-2.5 text-xs border-b flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 6 Summary Metrics */}
      <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 bg-slate-50 border-b border-slate-200">
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <div className="text-[10px] font-mono uppercase text-slate-500 flex items-center gap-1">
            <Users className="w-3 h-3 text-slate-500" />
            <span>Assigned</span>
          </div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {monitor?.totalAssigned ?? 0}
          </div>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-3">
          <div className="text-[10px] font-mono uppercase text-amber-700 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            <span>Waiting</span>
          </div>
          <div className="text-xl font-bold text-amber-700 mt-1 tabular-nums">
            {monitor?.waitingCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-cyan-200 rounded-xl p-3">
          <div className="text-[10px] font-mono uppercase text-cyan-700 flex items-center gap-1">
            <Play className="w-3 h-3" />
            <span>Started</span>
          </div>
          <div className="text-xl font-bold text-cyan-700 mt-1 tabular-nums">
            {monitor?.startedCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-blue-200 rounded-xl p-3">
          <div className="text-[10px] font-mono uppercase text-blue-700 flex items-center gap-1">
            <Activity className="w-3 h-3" />
            <span>Attempting</span>
          </div>
          <div className="text-xl font-bold text-blue-700 mt-1 tabular-nums">
            {monitor?.attemptingCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-3">
          <div className="text-[10px] font-mono uppercase text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            <span>Submitted</span>
          </div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {monitor?.submittedCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-rose-200 rounded-xl p-3">
          <div className="text-[10px] font-mono uppercase text-rose-700 flex items-center gap-1">
            <WifiOff className="w-3 h-3" />
            <span>Disconnected</span>
          </div>
          <div className="text-xl font-bold text-rose-700 mt-1 tabular-nums">
            {monitor?.disconnectedCount ?? 0}
          </div>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap bg-white">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {[
            { id: 'all', label: 'All Students' },
            { id: 'waiting', label: 'Waiting' },
            { id: 'inprogress', label: 'In Progress' },
            { id: 'submitted', label: 'Submitted' },
            { id: 'disconnected', label: 'Disconnected' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
          <Eye className="w-3.5 h-3.5" />
          <span>Real-time Socket.IO sync active</span>
        </span>
      </div>

      {/* Student-wise Table */}
      <div className="overflow-x-auto max-h-96 overflow-y-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-mono uppercase text-slate-600 sticky top-0">
            <tr>
              <th className="py-2.5 px-4">Student Name</th>
              <th className="py-2.5 px-3">USN</th>
              <th className="py-2.5 px-3">Batch</th>
              <th className="py-2.5 px-3">Quiz Status</th>
              <th className="py-2.5 px-3 text-center">Questions Attempted</th>
              <th className="py-2.5 px-3 text-right">Score</th>
              <th className="py-2.5 px-4 text-right">Submission Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                  No matching students in this cohort filter.
                </td>
              </tr>
            ) : (
              filteredStudents.map((row) => (
                <tr key={row.studentId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-slate-900">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          row.connectionStatus === 'connected'
                            ? 'bg-emerald-500'
                            : row.connectionStatus === 'disconnected'
                            ? 'bg-rose-500'
                            : 'bg-slate-300'
                        }`}
                        title={`Socket: ${row.connectionStatus}`}
                      />
                      <span>{row.studentName}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-blue-600 font-semibold">{row.usn}</td>
                  <td className="py-2.5 px-3 text-slate-700">{row.batch}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-semibold ${statusBadge(
                        row.quizStatus
                      )}`}
                    >
                      {row.quizStatus}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-800">
                    {row.questionsAttempted} / {row.totalAssignedQuestions}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-slate-900">
                    {row.score !== null && row.score !== undefined
                      ? `${row.score} / ${row.maxScore ?? selectedQuiz?.totalMarks ?? '-'}`
                      : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                    {row.submissionTime
                      ? new Date(row.submissionTime).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })
                      : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
