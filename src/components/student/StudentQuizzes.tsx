import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Quiz, QuizAttempt, QuizQuestion } from '../../types';
import { COLLEGE_CONFIG } from '../../constants/college';
import {
  calculateQuizMarksOutOf5,
  calculateVivaMarksOutOf5,
} from '../../services/marksEvaluationService';
import {
  ClipboardList,
  Clock,
  CheckCircle2,
  Award,
  Play,
  ArrowRight,
  ArrowLeft,
  BookOpen,
  AlertCircle,
  Eye,
  X,
  XCircle,
  Lock,
  Radio,
  Save,
  Shuffle,
} from 'lucide-react';
import { QuestionMediaRenderer } from '../shared/QuestionMediaRenderer';

export const StudentQuizzes: React.FC = () => {
  const {
    currentUser,
    quizzes,
    quizAttempts,
    labSessions,
    experimentEvaluations,
    quizVivaMarks,
    quizRealtimeBanner,
    dismissQuizRealtimeBanner,
    fetchQuizVivaMarks,
    startQuizAttempt,
    autoSaveQuizAnswer,
    submitActiveQuizAttempt,
    sendQuizHeartbeat,
    canStudentExecute,
  } = useApp();

  useEffect(() => {
    void fetchQuizVivaMarks();
  }, [currentUser?.id]);

  const studentSemester = currentUser?.semester || currentUser?.currentSemester || 5;
  const studentBatch = currentUser?.batch || 'Batch A';

  const resolveExperimentActivityMode = (experimentId?: string): 'quiz' | 'viva' => {
    const matchingSessions = labSessions.filter(
      (ls) =>
        !ls.isMakeup &&
        ls.semesterNumber === studentSemester &&
        ls.batch === studentBatch &&
        (!experimentId || ls.experimentId === experimentId)
    );
    const preferredSession =
      matchingSessions.find((ls) => ls.status === 'ongoing') || matchingSessions[0];
    if (preferredSession?.evaluationActivityType) {
      return preferredSession.evaluationActivityType;
    }
    if (experimentId && currentUser?.id) {
      const matchedEval = experimentEvaluations.find(
        (ev) => ev.studentId === currentUser.id && ev.experimentId === experimentId
      );
      if (matchedEval?.selectedActivityType) {
        return matchedEval.selectedActivityType;
      }
    }
    return 'quiz';
  };

  const eligibleQuizzes = useMemo(
    () =>
      quizzes.filter((q) => {
        const semOk = q.semesterNumber === studentSemester;
        const batchOk = q.batch === 'All Batches' || q.batch === studentBatch;
        const publishedOk = q.status !== 'draft';
        const resolvedType = q.assessmentType === 'viva' ? 'viva' : 'quiz';
        const activeMode = resolveExperimentActivityMode(q.experimentId);
        return semOk && batchOk && publishedOk && (resolvedType === 'quiz' || resolvedType === activeMode);
      }),
    [quizzes, studentSemester, studentBatch, labSessions, experimentEvaluations, currentUser?.id]
  );

  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<QuizAttempt | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [isStartingQuizId, setIsStartingQuizId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [recentOutcome, setRecentOutcome] = useState<{
    attempt: QuizAttempt;
    assessmentType: 'quiz' | 'viva';
    quizTitle: string;
    resultsReleased: boolean;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reviewingQuizId, setReviewingQuizId] = useState<string | null>(null);

  const activeQuizRef = useRef<Quiz | null>(null);
  const activeAttemptRef = useRef<QuizAttempt | null>(null);
  const answersRef = useRef<Record<string, number>>({});
  activeQuizRef.current = activeQuiz;
  activeAttemptRef.current = activeAttempt;
  answersRef.current = answers;

  // Sync live quiz closure/auto-submission pushed via Socket.IO
  useEffect(() => {
    if (!activeQuiz || !activeAttempt) return;
    const latestQuizState = quizzes.find((q) => q.id === activeQuiz.id);
    const latestAttemptState = quizAttempts.find((a) => a.id === activeAttempt.id);

    if (
      latestAttemptState &&
      (latestAttemptState.status === 'submitted' ||
        latestAttemptState.status === 'auto_submitted' ||
        latestAttemptState.status === 'expired')
    ) {
      setRecentOutcome({
        attempt: latestAttemptState,
        assessmentType: activeQuiz.assessmentType === 'viva' ? 'viva' : 'quiz',
        quizTitle: activeQuiz.title,
        resultsReleased: Boolean(latestQuizState?.resultsReleased),
      });
      setActiveQuiz(null);
      setActiveAttempt(null);
      setActiveQuestions([]);
      return;
    }

    if (
      latestQuizState &&
      (latestQuizState.status === 'completed' || latestQuizState.status === 'closed')
    ) {
      void submitCurrentAssessment();
    }
  }, [quizzes, quizAttempts, activeQuiz?.id, activeAttempt?.id]);

  const submitCurrentAssessment = async () => {
    const targetQuiz = activeQuizRef.current;
    const targetAttempt = activeAttemptRef.current;
    if (!targetQuiz || !targetAttempt || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await submitActiveQuizAttempt(
        targetQuiz.id,
        targetAttempt.id,
        answersRef.current
      );
      if (res.ok && res.attempt) {
        setRecentOutcome({
          attempt: res.attempt,
          assessmentType: targetQuiz.assessmentType === 'viva' ? 'viva' : 'quiz',
          quizTitle: targetQuiz.title,
          resultsReleased: Boolean(res.resultsReleased),
        });
        setActiveQuiz(null);
        setActiveAttempt(null);
        setActiveQuestions([]);
      } else {
        setSubmitError(
          res.error || 'Unable to submit assessment. It may already have been submitted or closed by faculty.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Server-anchored countdown timer + 10s Socket.IO heartbeat while attempting
  useEffect(() => {
    if (!activeQuiz || !activeAttempt) return;
    const expiresIso = activeAttempt.expiresAt || activeQuiz.expiresAt;

    const timer = setInterval(() => {
      if (expiresIso) {
        const expMs = Date.parse(expiresIso);
        if (Number.isFinite(expMs)) {
          const rem = Math.max(0, Math.floor((expMs - Date.now()) / 1000));
          setSecondsLeft(rem);
          if (rem <= 0) {
            clearInterval(timer);
            void submitCurrentAssessment();
          }
          return;
        }
      }
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          void submitCurrentAssessment();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const hbTimer = setInterval(() => {
      sendQuizHeartbeat(activeQuiz.id, activeAttempt.id);
    }, 10_000);

    return () => {
      clearInterval(timer);
      clearInterval(hbTimer);
    };
  }, [activeQuiz?.id, activeAttempt?.id, activeAttempt?.expiresAt, activeQuiz?.expiresAt]);

  const handleStartOrResumeQuiz = async (quiz: Quiz) => {
    if (isStartingQuizId) return;
    setIsStartingQuizId(quiz.id);
    setCardError(null);
    setSubmitError(null);
    try {
      const res = await startQuizAttempt(quiz.id);
      if (!res.ok || !res.attempt) {
        setCardError(res.error || 'Unable to start this quiz right now.');
        return;
      }
      const loadedQuestions = res.questions || [];
      setActiveQuiz(res.quiz || quiz);
      setActiveAttempt(res.attempt);
      setActiveQuestions(loadedQuestions);
      setAnswers(res.attempt.answers || {});
      setCurrentQuestionIndex(0);
      setSecondsLeft(
        typeof res.remainingSeconds === 'number'
          ? res.remainingSeconds
          : Math.max(1, quiz.durationMinutes * 60)
      );
      setSaveState('idle');
      setRecentOutcome(null);
    } finally {
      setIsStartingQuizId(null);
    }
  };

  const handleSelectOption = async (questionId: string, optionIdx: number) => {
    if (!activeQuiz || !activeAttempt) return;
    setAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
    setSaveState('saving');
    const res = await autoSaveQuizAnswer(
      activeQuiz.id,
      activeAttempt.id,
      questionId,
      optionIdx
    );
    if (res.ok) {
      setSaveState('saved');
      if (typeof res.remainingSeconds === 'number') {
        setSecondsLeft(res.remainingSeconds);
      }
    } else {
      setSaveState('error');
      if (res.error) setSubmitError(res.error);
    }
  };

  const formatTimer = (sec: number) => {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const rem = sec % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  // Interactive Single-Question-at-a-Time Quiz / Viva Workspace
  if (activeQuiz && activeAttempt) {
    const totalQuestions = activeQuestions.length;
    const safeIdx = Math.min(Math.max(0, currentQuestionIndex), Math.max(0, totalQuestions - 1));
    const currentQ = activeQuestions[safeIdx];
    const answeredCount = Object.keys(answers).length;
    const isViva = activeQuiz.assessmentType === 'viva';
    const allowNav = activeQuiz.allowNavigation !== false;

    return (
      <div className="p-6 max-w-4xl mx-auto space-y-5">
        {/* Top Quiz Bar */}
        <div className="bg-white border border-blue-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 sticky top-2 z-10 shadow-lg">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold uppercase ${
                  isViva
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}
              >
                {isViva ? 'LIVE VIVA' : 'LIVE QUIZ'}
              </span>
              <span className="text-[11px] font-mono text-blue-700 font-semibold">
                {activeQuiz.subjectCode} · {activeQuiz.subjectName}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                Sem {activeQuiz.semesterNumber} ({studentBatch})
              </span>
            </div>
            <h2 className="text-base font-bold text-slate-900 truncate">{activeQuiz.title}</h2>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 tabular-nums">
              {answeredCount}/{totalQuestions} Answered
            </div>

            <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono flex items-center gap-1">
              <Save className="w-3.5 h-3.5 text-blue-600" />
              <span>
                {saveState === 'saving'
                  ? 'Saving...'
                  : saveState === 'saved'
                  ? 'Auto-saved'
                  : saveState === 'error'
                  ? 'Sync retry'
                  : 'Ready'}
              </span>
            </div>

            <div
              className={`px-3 py-1.5 rounded-lg border font-mono text-xs font-bold flex items-center gap-1.5 tabular-nums ${
                secondsLeft < 60
                  ? 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{formatTimer(secondsLeft)}</span>
            </div>
          </div>
        </div>

        {submitError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {submitError}
          </div>
        )}

        {/* Question Counter & Quick Navigator */}
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-800">
            <span>
              Question {totalQuestions > 0 ? safeIdx + 1 : 0} of {totalQuestions}
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-[11px] font-normal text-slate-600 flex items-center gap-1">
              <Shuffle className="w-3 h-3 text-blue-600" />
              Personalized randomized set
            </span>
          </div>

          {allowNav && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeQuestions.map((q, idx) => {
                const isCurr = idx === safeIdx;
                const isDone = answers[q.id] !== undefined;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentQuestionIndex(idx)}
                    className={`w-7 h-7 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                      isCurr
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : isDone
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Single Active Question Card */}
        {currentQ && (
          <div className="bg-white border border-blue-100 rounded-2xl p-6 space-y-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-relaxed">
                <span className="text-blue-600 font-mono mr-2">Q{safeIdx + 1}.</span>
                {currentQ.questionText}
              </h3>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-100 shrink-0 font-bold">
                {currentQ.marks} Mark{currentQ.marks === 1 ? '' : 's'}
              </span>
            </div>

            {currentQ.codeSnippet && (
              <pre className="p-3.5 rounded-xl bg-slate-900 text-blue-100 text-xs font-mono overflow-x-auto">
                {currentQ.codeSnippet}
              </pre>
            )}

            {(currentQ.mathExpression || (currentQ.media && currentQ.media.length > 0)) && (
              <QuestionMediaRenderer
                mathExpression={currentQ.mathExpression}
                media={currentQ.media}
                allowZoom
              />
            )}

            <div className="grid grid-cols-1 gap-2.5 pt-1">
              {currentQ.options.map((opt, optIdx) => {
                const isSelected = answers[currentQ.id] === optIdx;
                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() => void handleSelectOption(currentQ.id, optIdx)}
                    className={`p-3.5 rounded-xl border text-left text-xs sm:text-sm transition-all flex items-center gap-3 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 border-blue-500 text-blue-950 font-semibold shadow-xs'
                        : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:border-blue-300 hover:bg-blue-50/30'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono font-bold border shrink-0 ${
                        isSelected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white border-slate-300 text-slate-600'
                      }`}
                    >
                      {String.fromCharCode(65 + optIdx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Navigation & Submit Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            {allowNav && (
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => setCurrentQuestionIndex((i) => Math.max(0, i - 1))}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
            )}
            <button
              type="button"
              disabled={safeIdx >= totalQuestions - 1}
              onClick={() =>
                setCurrentQuestionIndex((i) => Math.min(totalQuestions - 1, i + 1))
              }
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <span>Next Question</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void submitCurrentAssessment()}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 shadow-md disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {isSubmitting
                ? 'Submitting...'
                : isViva
                ? 'Submit Viva Quiz'
                : 'Submit Quiz'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  const reviewedQuiz = reviewingQuizId
    ? quizzes.find((q) => q.id === reviewingQuizId) || null
    : null;
  const reviewedAttempt = reviewedQuiz
    ? quizAttempts
        .filter((a) => a.quizId === reviewedQuiz.id && a.studentId === currentUser?.id)
        .sort((a, b) => Number(b.attemptNumber || 1) - Number(a.attemptNumber || 1))[0] || null
    : null;

  const isReviewedAnswersReleased = Boolean(
    reviewedQuiz &&
      (reviewedQuiz.status === 'completed' || reviewedQuiz.status === 'closed') &&
      reviewedQuiz.resultsReleased
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header + Faculty-Controlled Mode Notice */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-blue-600" />
            <span>Live Quizzes &amp; Viva Assessments</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            {COLLEGE_CONFIG.name} · Semester {studentSemester} · {studentBatch} · Real-time faculty-controlled start with randomized questions
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 self-start sm:self-auto">
          <Radio className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Live Socket.IO Sync Active</span>
        </div>
      </div>

      {/* Real-time Start / End / Release Banner */}
      {quizRealtimeBanner && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
            quizRealtimeBanner.type === 'started'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : quizRealtimeBanner.type === 'results'
              ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
              : 'bg-blue-50 border-blue-300 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2.5 text-xs font-semibold">
            <Radio className="w-4 h-4 shrink-0 animate-pulse" />
            <span>
              {quizRealtimeBanner.type === 'started'
                ? `Quiz Started by Faculty: "${quizRealtimeBanner.title}" — You can start your attempt now!`
                : quizRealtimeBanner.type === 'results'
                ? `Results Released: Review answers and explanations for "${quizRealtimeBanner.title}".`
                : `Quiz Ended by Faculty: "${quizRealtimeBanner.title}" has been completed.`}
            </span>
          </div>
          <button
            type="button"
            onClick={dismissQuizRealtimeBanner}
            className="text-xs underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {cardError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span>{cardError}</span>
          <button type="button" onClick={() => setCardError(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Submission Confirmation Banner */}
      {recentOutcome && (
        <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Award className="w-8 h-8 text-emerald-600 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {recentOutcome.assessmentType === 'viva'
                  ? 'Viva Submitted!'
                  : 'Quiz Submitted!'}{' '}
                ({recentOutcome.quizTitle})
              </h3>
              <p className="text-xs text-emerald-800 mt-0.5 tabular-nums">
                Score recorded:{' '}
                <span className="font-bold">
                  {recentOutcome.attempt.score} / {recentOutcome.attempt.totalMarks}
                </span>{' '}
                (
                {recentOutcome.assessmentType === 'viva'
                  ? `${calculateVivaMarksOutOf5(
                      recentOutcome.attempt.score,
                      recentOutcome.attempt.totalMarks
                    )} / 5 Internal Viva Marks`
                  : `${calculateQuizMarksOutOf5(
                      recentOutcome.attempt.score,
                      recentOutcome.attempt.totalMarks
                    )} / 5 Internal Quiz Marks`}
                ) in {recentOutcome.attempt.timeTakenMinutes} minute(s).
                {!recentOutcome.resultsReleased &&
                  ' Correct answers & explanations remain hidden until your faculty completes the quiz and releases results.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setReviewingQuizId(recentOutcome.attempt.quizId)}
              className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold hover:bg-emerald-100"
            >
              View Submission
            </button>
            <button
              type="button"
              onClick={() => setRecentOutcome(null)}
              className="text-xs text-slate-700 hover:text-slate-900 underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Available Quizzes & Viva Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {eligibleQuizzes.length === 0 ? (
          <div className="col-span-full bg-white border border-blue-100 rounded-xl p-10 text-center space-y-2">
            <AlertCircle className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-xs text-slate-600">
              No quizzes or viva assessments are assigned for Semester {studentSemester} ({studentBatch}).
            </p>
          </div>
        ) : (
          eligibleQuizzes.map((quiz) => {
            const myAttemptsForQuiz = quizAttempts
              .filter((a) => a.quizId === quiz.id && a.studentId === currentUser?.id)
              .sort((a, b) => Number(b.attemptNumber || 1) - Number(a.attemptNumber || 1));

            const openAttempt = myAttemptsForQuiz.find(
              (a) => a.status === 'started' || a.status === 'in_progress' || a.status === 'disconnected'
            );
            const completedAttempts = myAttemptsForQuiz.filter(
              (a) =>
                a.status === 'submitted' ||
                a.status === 'auto_submitted' ||
                a.status === 'expired' ||
                !a.status
            );
            const latestCompleted = completedAttempts[0];
            const maxAttempts = Math.max(1, Number(quiz.maxAttempts || 1));
            const canRetry =
              (quiz.status === 'live' || quiz.status === 'active') &&
              !openAttempt &&
              completedAttempts.length > 0 &&
              completedAttempts.length < maxAttempts;

            const isViva = quiz.assessmentType === 'viva';
            const scaledText = latestCompleted
              ? isViva
                ? `${calculateVivaMarksOutOf5(latestCompleted.score, latestCompleted.totalMarks)}/5 Viva`
                : `${calculateQuizMarksOutOf5(latestCompleted.score, latestCompleted.totalMarks)}/5 Quiz`
              : null;

            const isLive = quiz.status === 'live' || quiz.status === 'active';
            const isWaiting =
              quiz.status === 'waiting_for_teacher' || quiz.status === 'scheduled';
            const isEnded = quiz.status === 'completed' || quiz.status === 'closed';

            const hasOngoingMakeup = quiz.experimentId
              ? labSessions.some(
                  (ls) =>
                    ls.isMakeup &&
                    ls.status === 'ongoing' &&
                    ls.experimentId === quiz.experimentId &&
                    Boolean(currentUser?.id && ls.allowedStudentIds?.includes(currentUser.id))
                )
              : false;
            const matchingRegSession = quiz.experimentId
              ? labSessions.find(
                  (ls) =>
                    !ls.isMakeup &&
                    ls.semesterNumber === studentSemester &&
                    ls.batch === studentBatch &&
                    ls.experimentId === quiz.experimentId
                )
              : undefined;
            const quizAbsentBlocked =
              !hasOngoingMakeup &&
              Boolean(
                matchingRegSession &&
                  canStudentExecute(currentUser, matchingRegSession.id).isAbsentBlocked
              );

            const displayQuestionCount =
              quiz.questionsPerStudent || quiz.questions.length || 0;

            return (
              <div
                key={quiz.id}
                className="bg-white border border-blue-100 rounded-xl p-5 flex flex-col justify-between gap-4 shadow-sm"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-mono font-bold">
                      {quiz.subjectCode} · {quiz.batch}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold uppercase ${
                          isViva
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {isViva ? 'VIVA /5' : 'QUIZ /5'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold uppercase ${
                          quizAbsentBlocked
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : openAttempt
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : latestCompleted && !canRetry
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : isLive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : isWaiting
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {quizAbsentBlocked
                          ? 'Absent Locked'
                          : openAttempt
                          ? 'In Progress'
                          : latestCompleted && !canRetry
                          ? 'Submitted'
                          : isLive
                          ? 'Live Now'
                          : isWaiting
                          ? 'Waiting for Teacher'
                          : 'Completed'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug">{quiz.title}</h3>
                    <p className="text-[11px] text-slate-600 mt-0.5 flex items-center gap-1">
                      <BookOpen className="w-3 h-3 text-blue-600" />
                      <span>{quiz.subjectName}</span>
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-blue-50/60 border border-blue-100 text-center font-mono">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Your Qs</span>
                      <span className="text-xs font-bold text-slate-900 tabular-nums">
                        {displayQuestionCount}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Duration</span>
                      <span className="text-xs font-bold text-blue-600 tabular-nums">
                        {quiz.durationMinutes}m
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Max Marks</span>
                      <span className="text-xs font-bold text-emerald-600 tabular-nums">
                        {quiz.totalMarks}
                      </span>
                    </div>
                  </div>

                  {isWaiting && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Waiting for Teacher to Start. Quiz will unlock automatically.</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-blue-100 flex items-center justify-between gap-2">
                  {quizAbsentBlocked ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2 px-4 rounded-lg bg-rose-100 border border-rose-300 text-rose-800 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Access Denied (Marked Absent)</span>
                    </button>
                  ) : openAttempt && isLive ? (
                    <button
                      type="button"
                      disabled={isStartingQuizId === quiz.id}
                      onClick={() => void handleStartOrResumeQuiz(quiz)}
                      className="w-full py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>
                        {isStartingQuizId === quiz.id ? 'Restoring...' : 'Resume Live Quiz'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : latestCompleted && !canRetry ? (
                    <div className="w-full flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-mono font-bold text-emerald-600 tabular-nums block">
                          {latestCompleted.score} / {latestCompleted.totalMarks} ({scaledText})
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                          {latestCompleted.timeTakenMinutes} min · Attempt {completedAttempts.length}/{maxAttempts}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReviewingQuizId(quiz.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-blue-600" />
                        <span>{isEnded && quiz.resultsReleased ? 'Review Answers' : 'View Status'}</span>
                      </button>
                    </div>
                  ) : isLive ? (
                    <button
                      type="button"
                      disabled={isStartingQuizId === quiz.id}
                      onClick={() => void handleStartOrResumeQuiz(quiz)}
                      className="w-full py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>
                        {isStartingQuizId === quiz.id
                          ? 'Preparing Randomized Questions...'
                          : canRetry
                          ? `Retake Quiz (${completedAttempts.length}/${maxAttempts})`
                          : isViva
                          ? 'Start Viva'
                          : 'Start Quiz'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : isWaiting ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2 px-4 rounded-lg bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Waiting for Teacher to Start</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500 font-mono">
                      {isViva ? 'Viva Completed / Closed' : 'Quiz Completed / Closed'}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* My Quiz & Viva Combined Marks Summary */}
      {(() => {
        const myMarks = quizVivaMarks.filter((m) => m.studentId === currentUser?.id);
        return (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  My Quiz &amp; Viva Marks Summary
                </h2>
                <p className="text-xs text-slate-600">
                  Automatic quiz marks combined with faculty-entered manual viva marks
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {myMarks.length} record{myMarks.length === 1 ? '' : 's'}
              </span>
            </div>

            {myMarks.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Complete a published quiz or wait for your faculty to enter viva marks to see your combined total here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-mono text-slate-600">
                      <th className="py-2.5 px-4 font-semibold">Subject</th>
                      <th className="py-2.5 px-4 font-semibold">Quiz / Assessment</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Quiz (Auto)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Viva (Manual)</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Total Marks</th>
                      <th className="py-2.5 px-4 font-semibold">Faculty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myMarks.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-semibold text-blue-700">
                          {rec.subjectCode}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {rec.quizTitle}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                          {rec.quizMarks} / {rec.quizMaxMarks}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-indigo-700 font-semibold">
                          {rec.vivaMarks} / {rec.vivaMaxMarks}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                          {rec.totalMarks} / {rec.quizMaxMarks + rec.vivaMaxMarks}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{rec.facultyName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

      {/* Answer & Explanation Review Modal (Hidden until Quiz Completed + Teacher Releases Results) */}
      {reviewedQuiz && reviewedAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {reviewedQuiz.title} — {isReviewedAnswersReleased ? 'Answer Review' : 'Submission Status'}
                </h2>
                <p className="text-xs text-slate-600 font-mono mt-0.5 tabular-nums">
                  Score: {reviewedAttempt.score}/{reviewedAttempt.totalMarks} ·{' '}
                  {reviewedQuiz.assessmentType === 'viva'
                    ? `${calculateVivaMarksOutOf5(reviewedAttempt.score, reviewedAttempt.totalMarks)}/5 Internal Viva Marks`
                    : `${calculateQuizMarksOutOf5(reviewedAttempt.score, reviewedAttempt.totalMarks)}/5 Internal Quiz Marks`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingQuizId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {!isReviewedAnswersReleased ? (
                <div className="p-5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3">
                  <Lock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold">Answer Key &amp; Explanations Locked</div>
                    <p className="text-xs text-amber-800">
                      To preserve quiz integrity, correct answers and explanations are hidden until the quiz is completed and your teacher releases the results.
                    </p>
                  </div>
                </div>
              ) : null}

              {reviewedQuiz.questions.map((q, idx) => {
                const chosen = reviewedAttempt.answers[q.id];
                const isCorrect = isReviewedAnswersReleased && chosen === q.correctOptionIndex;
                return (
                  <div
                    key={q.id}
                    className={`p-4 rounded-xl border space-y-2.5 ${
                      !isReviewedAnswersReleased
                        ? 'bg-slate-50 border-slate-200'
                        : isCorrect
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : 'bg-rose-50/40 border-rose-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        Q{idx + 1}. {q.questionText}
                      </span>
                      {isReviewedAnswersReleased && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                            isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {isCorrect ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                          {isCorrect ? `+${q.marks}` : `0/${q.marks}`}
                        </span>
                      )}
                    </div>

                    {q.codeSnippet && (
                      <pre className="p-2.5 rounded-lg bg-slate-900 text-blue-100 text-[11px] font-mono overflow-x-auto">
                        {q.codeSnippet}
                      </pre>
                    )}

                    {(q.mathExpression || (q.media && q.media.length > 0)) && (
                      <QuestionMediaRenderer
                        compact
                        mathExpression={q.mathExpression}
                        media={q.media}
                        allowZoom
                      />
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => {
                        const isAnswer = isReviewedAnswersReleased && optIdx === q.correctOptionIndex;
                        const wasChosen = optIdx === chosen;
                        return (
                          <div
                            key={optIdx}
                            className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between ${
                              isAnswer
                                ? 'bg-emerald-100/70 border-emerald-300 text-emerald-900 font-semibold'
                                : wasChosen && isReviewedAnswersReleased
                                ? 'bg-rose-100/70 border-rose-300 text-rose-900 font-semibold'
                                : wasChosen
                                ? 'bg-blue-50 border-blue-300 text-blue-900 font-semibold'
                                : 'bg-white border-slate-200 text-slate-600'
                            }`}
                          >
                            <span>
                              {String.fromCharCode(65 + optIdx)}. {opt}
                            </span>
                            {isAnswer && <span className="text-[10px] font-mono">Correct</span>}
                            {!isAnswer && wasChosen && <span className="text-[10px] font-mono">Your Pick</span>}
                          </div>
                        );
                      })}
                    </div>

                    {isReviewedAnswersReleased && q.explanation && (
                      <p className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">
                        <strong>Explanation:</strong> {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
