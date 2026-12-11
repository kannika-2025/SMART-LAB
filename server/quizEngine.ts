import crypto from 'node:crypto';
import type {
  Quiz,
  QuizAttempt,
  QuizLifecycleStatus,
  QuizLiveMonitorStudentRow,
  QuizLiveMonitorSummary,
  QuizQuestion,
  User,
} from '../src/types/index.ts';

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function isQuizLiveStatus(status?: QuizLifecycleStatus | string): boolean {
  return status === 'live' || status === 'active';
}

export function isQuizWaitingStatus(status?: QuizLifecycleStatus | string): boolean {
  return status === 'waiting_for_teacher' || status === 'scheduled';
}

export function isQuizEndedStatus(status?: QuizLifecycleStatus | string): boolean {
  return status === 'completed' || status === 'closed';
}

export function cryptoShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function getEligibleBankQuestions(quiz: Quiz): QuizQuestion[] {
  return (quiz.questions || []).filter((q) => q.isActive !== false);
}

export function getEffectiveQuestionsPerStudent(quiz: Quiz): number {
  const bank = getEligibleBankQuestions(quiz);
  if (bank.length === 0) return 0;
  const requested = Number(quiz.questionsPerStudent || bank.length);
  if (!Number.isFinite(requested) || requested <= 0) return bank.length;
  return Math.min(Math.floor(requested), bank.length);
}

export function computeQuizStudentMaxMarks(quiz: Quiz, assignedQuestionIds?: string[]): number {
  const bank = getEligibleBankQuestions(quiz);
  if (assignedQuestionIds && assignedQuestionIds.length > 0) {
    const byId = new Map(bank.map((q) => [q.id, q]));
    const sum = assignedQuestionIds.reduce((acc, qId) => {
      const q = byId.get(qId);
      return acc + Number(q?.marks ?? quiz.marksPerQuestion ?? 1);
    }, 0);
    return round2(sum);
  }
  const count = getEffectiveQuestionsPerStudent(quiz);
  if (count === 0) return round2(Number(quiz.totalMarks || 0));
  if (count === bank.length) {
    return round2(
      bank.reduce((acc, q) => acc + Number(q.marks ?? quiz.marksPerQuestion ?? 1), 0)
    );
  }
  const avgOrFixed =
    Number(quiz.marksPerQuestion) > 0
      ? Number(quiz.marksPerQuestion)
      : bank.reduce((acc, q) => acc + Number(q.marks || 1), 0) / bank.length;
  return round2(count * avgOrFixed);
}

/**
 * Selects K distinct questions from the teacher's N-question bank using CSPRNG
 * (crypto.randomInt), balancing usage frequency across prior attempts so different
 * students receive different random subsets wherever combinations allow, and
 * shuffles both question order and option order independently per student.
 */
export function generateRandomizedAssignment(
  quiz: Quiz,
  existingAttemptsForQuiz: QuizAttempt[]
): {
  assignedQuestionIds: string[];
  optionOrderMap: Record<string, number[]>;
  maxScore: number;
} {
  const bank = getEligibleBankQuestions(quiz);
  const count = getEffectiveQuestionsPerStudent(quiz);

  // Track usage count of each question across prior attempts on this quiz
  const usageCounts = new Map<string, number>();
  for (const q of bank) usageCounts.set(q.id, 0);

  const seenSignatures = new Set<string>();
  for (const att of existingAttemptsForQuiz) {
    const qIds = Array.isArray(att.assignedQuestionIds) ? att.assignedQuestionIds : [];
    if (qIds.length > 0) {
      seenSignatures.add([...qIds].sort().join('|'));
      for (const qId of qIds) {
        if (usageCounts.has(qId)) {
          usageCounts.set(qId, (usageCounts.get(qId) || 0) + 1);
        }
      }
    }
  }

  // Group by usage count ascending, and crypto-shuffle within each usage tier
  const buckets = new Map<number, QuizQuestion[]>();
  for (const q of bank) {
    const u = usageCounts.get(q.id) || 0;
    const list = buckets.get(u) || [];
    list.push(q);
    buckets.set(u, list);
  }

  const orderedPool: QuizQuestion[] = [];
  for (const usage of Array.from(buckets.keys()).sort((a, b) => a - b)) {
    orderedPool.push(...cryptoShuffle(buckets.get(usage)!));
  }

  let selected = orderedPool.slice(0, count);

  // If this exact combination has already been assigned and alternatives exist,
  // try randomized boundary swaps to maximize distinctness across students.
  if (count < bank.length && seenSignatures.has(selected.map((q) => q.id).sort().join('|'))) {
    const restPool = orderedPool.slice(count);
    for (let retry = 0; retry < 32; retry++) {
      const candidate = [...selected];
      const replaceIdx = crypto.randomInt(0, candidate.length);
      const replacementSource = retry < 16 ? restPool : bank.filter((b) => !candidate.some((c) => c.id === b.id));
      if (replacementSource.length === 0) break;
      const pickedReplacement = replacementSource[crypto.randomInt(0, replacementSource.length)];
      candidate[replaceIdx] = pickedReplacement;
      const sig = candidate.map((q) => q.id).sort().join('|');
      if (!seenSignatures.has(sig)) {
        selected = candidate;
        break;
      }
    }
  }

  // Guarantee uniqueness inside this student's set
  const deduped: QuizQuestion[] = [];
  const seenInSet = new Set<string>();
  for (const q of selected) {
    if (!seenInSet.has(q.id)) {
      seenInSet.add(q.id);
      deduped.push(q);
    }
  }

  // Shuffle selected question order (or keep bank order if explicitly disabled)
  const finalQuestions =
    quiz.shuffleQuestions === false
      ? deduped.sort((a, b) => (a.questionOrder ?? 0) - (b.questionOrder ?? 0))
      : cryptoShuffle(deduped);

  const assignedQuestionIds = finalQuestions.map((q) => q.id);

  // Independently shuffle options per question for this student
  const optionOrderMap: Record<string, number[]> = {};
  for (const q of finalQuestions) {
    const baseIndices = (q.options || []).map((_, idx) => idx);
    optionOrderMap[q.id] = quiz.shuffleOptions === false ? baseIndices : cryptoShuffle(baseIndices);
  }

  const maxScore = computeQuizStudentMaxMarks(quiz, assignedQuestionIds);

  return {
    assignedQuestionIds,
    optionOrderMap,
    maxScore,
  };
}

/**
 * Builds the student-safe question list in the exact assigned order with shuffled options.
 * NEVER leaks correctOptionIndex or explanation unless revealAnswers === true.
 */
export function buildStudentAttemptQuestionView(
  quiz: Quiz,
  attempt: QuizAttempt | null | undefined,
  revealAnswers: boolean
): QuizQuestion[] {
  if (!attempt) return [];
  const bankById = new Map((quiz.questions || []).map((q) => [q.id, q]));
  const orderedIds =
    Array.isArray(attempt.assignedQuestionIds) && attempt.assignedQuestionIds.length > 0
      ? attempt.assignedQuestionIds
      : (quiz.questions || []).map((q) => q.id);

  const result: QuizQuestion[] = [];
  for (const qId of orderedIds) {
    const q = bankById.get(qId);
    if (!q) continue;
    const perm =
      attempt.optionOrderMap?.[qId] && attempt.optionOrderMap[qId].length === q.options.length
        ? attempt.optionOrderMap[qId]
        : q.options.map((_, i) => i);

    const shuffledOptions = perm.map((canonicalIdx) => q.options[canonicalIdx]);
    const displayCorrectIdx = revealAnswers ? perm.indexOf(q.correctOptionIndex) : -1;

    result.push({
      id: q.id,
      questionText: q.questionText,
      codeSnippet: q.codeSnippet,
      mathExpression: q.mathExpression,
      media: q.media,
      options: shuffledOptions,
      correctOptionIndex: displayCorrectIdx,
      marks: Number(q.marks ?? quiz.marksPerQuestion ?? 1),
      explanation: revealAnswers ? q.explanation : undefined,
      optionMapping: revealAnswers ? perm : undefined,
    });
  }
  return result;
}

export function canStudentSeeQuizAnswers(quiz: Quiz, studentAttempts: QuizAttempt[]): boolean {
  if (!isQuizEndedStatus(quiz.status)) return false;
  if (!quiz.resultsReleased) return false;
  return studentAttempts.some(
    (a) =>
      a.status === 'submitted' ||
      a.status === 'auto_submitted' ||
      a.status === 'expired' ||
      !a.status
  );
}

/**
 * Sanitizes a Quiz object for student delivery:
 * - Hides the raw question bank if the student hasn't started an attempt yet (returns [] with counts)
 * - Strips correctOptionIndex and explanation until quiz is completed AND teacher releases results
 */
export function sanitizeQuizForStudent(quiz: Quiz, studentAttempts: QuizAttempt[]): Quiz {
  const bankCount = getEligibleBankQuestions(quiz).length;
  const perStudent = getEffectiveQuestionsPerStudent(quiz);
  const sortedAttempts = [...studentAttempts].sort(
    (a, b) => Number(b.attemptNumber || 1) - Number(a.attemptNumber || 1)
  );
  const latestAttempt = sortedAttempts[0] || null;
  const revealAnswers = canStudentSeeQuizAnswers(quiz, sortedAttempts);

  const visibleQuestions = latestAttempt
    ? buildStudentAttemptQuestionView(quiz, latestAttempt, revealAnswers)
    : [];

  return {
    ...quiz,
    questionBankCount: bankCount,
    questionsPerStudent: perStudent,
    totalMarks: latestAttempt
      ? latestAttempt.totalMarks
      : computeQuizStudentMaxMarks(quiz),
    questions: visibleQuestions,
  };
}

export function translateDisplayChoiceToCanonical(
  attempt: QuizAttempt,
  questionId: string,
  displayIndex: number
): number {
  const perm = attempt.optionOrderMap?.[questionId];
  if (Array.isArray(perm) && displayIndex >= 0 && displayIndex < perm.length) {
    return perm[displayIndex];
  }
  return displayIndex;
}

export function computeQuizRemainingSeconds(quiz: Quiz, attempt?: QuizAttempt | null): number {
  if (isQuizEndedStatus(quiz.status) || quiz.status === 'draft' || isQuizWaitingStatus(quiz.status)) {
    return 0;
  }
  const nowMs = Date.now();
  const deadlines: number[] = [];
  if (quiz.expiresAt) {
    const ms = Date.parse(quiz.expiresAt);
    if (Number.isFinite(ms)) deadlines.push(ms);
  }
  if (attempt?.expiresAt) {
    const ms = Date.parse(attempt.expiresAt);
    if (Number.isFinite(ms)) deadlines.push(ms);
  }
  if (deadlines.length === 0) {
    // Fallback for legacy 'active' quizzes without expiresAt
    if (attempt?.startedAt) {
      const ms = Date.parse(attempt.startedAt) + Math.max(1, quiz.durationMinutes) * 60_000;
      if (Number.isFinite(ms)) deadlines.push(ms);
    } else {
      return Math.max(0, Math.round(quiz.durationMinutes * 60));
    }
  }
  const effectiveDeadline = Math.min(...deadlines);
  return Math.max(0, Math.floor((effectiveDeadline - nowMs) / 1000));
}

export interface GradeAttemptOutcome {
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  negativeDeductions: number;
  perQuestionResults: Array<{
    questionId: string;
    displayIndex: number | null;
    canonicalIndex: number | null;
    isCorrect: boolean | null;
    marksAwarded: number;
  }>;
}

export function gradeQuizAttempt(quiz: Quiz, attempt: QuizAttempt): GradeAttemptOutcome {
  const bankById = new Map((quiz.questions || []).map((q) => [q.id, q]));
  const questionIds =
    Array.isArray(attempt.assignedQuestionIds) && attempt.assignedQuestionIds.length > 0
      ? attempt.assignedQuestionIds
      : (quiz.questions || []).map((q) => q.id);

  const negativePerWrong = Math.max(0, Number(quiz.negativeMarking || 0));
  let positiveMarks = 0;
  let negativeDeductions = 0;
  let maxScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const perQuestionResults: GradeAttemptOutcome['perQuestionResults'] = [];

  for (const qId of questionIds) {
    const q = bankById.get(qId);
    if (!q) continue;
    const qMarks = Number(q.marks ?? quiz.marksPerQuestion ?? 1);
    maxScore += qMarks;

    const rawAnswer = attempt.answers?.[qId];
    if (typeof rawAnswer !== 'number' || rawAnswer < 0) {
      unansweredCount++;
      perQuestionResults.push({
        questionId: qId,
        displayIndex: null,
        canonicalIndex: null,
        isCorrect: null,
        marksAwarded: 0,
      });
      continue;
    }

    const canonicalIdx = translateDisplayChoiceToCanonical(attempt, qId, rawAnswer);
    const isCorrect = canonicalIdx === q.correctOptionIndex;

    if (isCorrect) {
      correctCount++;
      positiveMarks += qMarks;
      perQuestionResults.push({
        questionId: qId,
        displayIndex: rawAnswer,
        canonicalIndex: canonicalIdx,
        isCorrect: true,
        marksAwarded: round2(qMarks),
      });
    } else {
      wrongCount++;
      negativeDeductions += negativePerWrong;
      perQuestionResults.push({
        questionId: qId,
        displayIndex: rawAnswer,
        canonicalIndex: canonicalIdx,
        isCorrect: false,
        marksAwarded: negativePerWrong > 0 ? round2(-negativePerWrong) : 0,
      });
    }
  }

  const finalScore = Math.max(0, round2(positiveMarks - negativeDeductions));

  return {
    score: finalScore,
    maxScore: round2(maxScore || attempt.totalMarks || quiz.totalMarks),
    correctCount,
    wrongCount,
    unansweredCount,
    negativeDeductions: round2(negativeDeductions),
    perQuestionResults,
  };
}

export function isStudentEligibleForQuiz(student: User, quiz: Quiz): boolean {
  if (student.role !== 'student') return false;
  const sem = student.semester || student.currentSemester || 5;
  const batch = student.batch || 'Batch A';
  if (sem !== quiz.semesterNumber) return false;
  if (quiz.batch !== 'All Batches' && quiz.batch !== batch) return false;
  return true;
}

export function buildQuizLiveMonitorSummary(params: {
  quiz: Quiz;
  allUsers: User[];
  attemptsForQuiz: QuizAttempt[];
  connectedStudentIds: Set<string>;
}): QuizLiveMonitorSummary {
  const { quiz, allUsers, attemptsForQuiz, connectedStudentIds } = params;
  const eligibleStudents = allUsers.filter((u) => isStudentEligibleForQuiz(u, quiz));

  const attemptsByStudent = new Map<string, QuizAttempt[]>();
  for (const att of attemptsForQuiz) {
    const list = attemptsByStudent.get(att.studentId) || [];
    list.push(att);
    attemptsByStudent.set(att.studentId, list);
  }

  let waitingCount = 0;
  let startedCount = 0;
  let attemptingCount = 0;
  let submittedCount = 0;
  let disconnectedCount = 0;

  const nowMs = Date.now();
  const rows: QuizLiveMonitorStudentRow[] = eligibleStudents.map((st) => {
    const stuAttempts = (attemptsByStudent.get(st.id) || []).sort(
      (a, b) => Number(b.attemptNumber || 1) - Number(a.attemptNumber || 1)
    );
    const latest = stuAttempts[0];
    const isSocketOnline = connectedStudentIds.has(st.id);

    if (latest) {
      const answeredCount = Object.keys(latest.answers || {}).length;
      const totalAssigned =
        latest.assignedQuestionIds?.length || getEffectiveQuestionsPerStudent(quiz);
      const attStatus = latest.status || 'submitted';

      if (attStatus === 'submitted') {
        submittedCount++;
        return {
          studentId: st.id,
          studentName: st.name,
          usn: st.usn || '',
          batch: st.batch || 'Batch A',
          semesterNumber: st.semester || st.currentSemester || quiz.semesterNumber,
          attemptId: latest.id,
          attemptNumber: latest.attemptNumber || 1,
          quizStatus: 'Submitted',
          questionsAttempted: answeredCount,
          totalAssignedQuestions: totalAssigned,
          startedAt: latest.startedAt || null,
          submissionTime: latest.submittedAt || null,
          score: latest.score,
          maxScore: latest.totalMarks,
          connectionStatus: isSocketOnline ? 'connected' : 'offline',
        };
      }

      if (attStatus === 'auto_submitted' || attStatus === 'expired') {
        submittedCount++;
        return {
          studentId: st.id,
          studentName: st.name,
          usn: st.usn || '',
          batch: st.batch || 'Batch A',
          semesterNumber: st.semester || st.currentSemester || quiz.semesterNumber,
          attemptId: latest.id,
          attemptNumber: latest.attemptNumber || 1,
          quizStatus: 'Auto-Submitted',
          questionsAttempted: answeredCount,
          totalAssignedQuestions: totalAssigned,
          startedAt: latest.startedAt || null,
          submissionTime: latest.submittedAt || null,
          score: latest.score,
          maxScore: latest.totalMarks,
          connectionStatus: isSocketOnline ? 'connected' : 'offline',
        };
      }

      // Active in-progress attempt
      const lastHbMs = latest.lastHeartbeatAt ? Date.parse(latest.lastHeartbeatAt) : 0;
      const isDisconnected =
        attStatus === 'disconnected' ||
        latest.connectionStatus === 'disconnected' ||
        (!isSocketOnline && (!lastHbMs || nowMs - lastHbMs > 30_000));

      if (isDisconnected) {
        disconnectedCount++;
        return {
          studentId: st.id,
          studentName: st.name,
          usn: st.usn || '',
          batch: st.batch || 'Batch A',
          semesterNumber: st.semester || st.currentSemester || quiz.semesterNumber,
          attemptId: latest.id,
          attemptNumber: latest.attemptNumber || 1,
          quizStatus: 'Disconnected',
          questionsAttempted: answeredCount,
          totalAssignedQuestions: totalAssigned,
          startedAt: latest.startedAt || null,
          submissionTime: null,
          score: null,
          maxScore: latest.totalMarks,
          connectionStatus: 'disconnected',
        };
      }

      startedCount++;
      attemptingCount++;
      return {
        studentId: st.id,
        studentName: st.name,
        usn: st.usn || '',
        batch: st.batch || 'Batch A',
        semesterNumber: st.semester || st.currentSemester || quiz.semesterNumber,
        attemptId: latest.id,
        attemptNumber: latest.attemptNumber || 1,
        quizStatus: answeredCount > 0 ? 'In Progress' : 'Started',
        questionsAttempted: answeredCount,
        totalAssignedQuestions: totalAssigned,
        startedAt: latest.startedAt || null,
        submissionTime: null,
        score: null,
        maxScore: latest.totalMarks,
        connectionStatus: 'connected',
      };
    }

    // No attempt started yet
    const isWaitingState = isQuizWaitingStatus(quiz.status) || isQuizLiveStatus(quiz.status);
    if (isWaitingState) {
      waitingCount++;
    }
    return {
      studentId: st.id,
      studentName: st.name,
      usn: st.usn || '',
      batch: st.batch || 'Batch A',
      semesterNumber: st.semester || st.currentSemester || quiz.semesterNumber,
      quizStatus: isQuizWaitingStatus(quiz.status) || isSocketOnline ? 'Waiting' : 'Not Started',
      questionsAttempted: 0,
      totalAssignedQuestions: getEffectiveQuestionsPerStudent(quiz),
      startedAt: null,
      submissionTime: null,
      score: null,
      maxScore: computeQuizStudentMaxMarks(quiz),
      connectionStatus: isSocketOnline ? 'connected' : 'offline',
    };
  });

  rows.sort((a, b) => (a.usn || a.studentName).localeCompare(b.usn || b.studentName));

  return {
    quizId: quiz.id,
    quizTitle: quiz.title,
    status: quiz.status,
    serverNow: new Date().toISOString(),
    startedAt: quiz.startedAt || null,
    expiresAt: quiz.expiresAt || null,
    endedAt: quiz.endedAt || null,
    remainingSeconds: computeQuizRemainingSeconds(quiz),
    totalAssigned: eligibleStudents.length,
    waitingCount,
    startedCount,
    attemptingCount,
    submittedCount,
    disconnectedCount,
    students: rows,
  };
}
