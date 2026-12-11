import type {
  BatchName,
  LabAttendanceSheet,
  LabSession,
  Quiz,
  QuizAttempt,
  QuizVivaMarkRecord,
  StudentLabHistoryRecord,
  Subject,
  User,
  VivaAssessmentMethod,
  VivaEvaluationStatus,
} from '../src/types/index.ts';
import {
  getAllUsersSanitized,
  getCohortVivaConfigForCohort,
  getExperimentEvaluations,
  getLabSessionById,
  getLabSessions,
  getQuizAttempts,
  getQuizById,
  getQuizVivaMarkById,
  getQuizVivaMarks,
  getQuizVivaMarksFiltered,
  getQuizzes,
  getStudentLabHistoryAll,
  getStudentLabHistoryById,
  getStudentLabHistoryFiltered,
  getSubjects,
  getSubmissions,
  getUserByIdStored,
  sanitizeUser,
  upsertQuizVivaMark,
  upsertStudentLabHistory,
} from './db.ts';
import { calculateVivaMarksOutOf10, roundTo2 } from './evalMath.ts';

function isFinalizedQuizAttempt(attempt: QuizAttempt | undefined | null): boolean {
  if (!attempt) return false;
  return (
    attempt.status === 'submitted' ||
    attempt.status === 'auto_submitted' ||
    attempt.status === 'expired' ||
    !attempt.status
  );
}

export function makeStudentLabHistoryId(studentId: string, labSessionId: string): string {
  return `${studentId}::${labSessionId}`;
}

export function makeQuizVivaMarkId(studentId: string, subjectId: string, quizId: string): string {
  return `${studentId}::${subjectId}::${quizId}`;
}

export function isTeacherAssignedToCohort(
  teacher: User | undefined | null,
  params: { semesterNumber?: number; batch?: string; subjectId?: string }
): boolean {
  if (!teacher || teacher.role !== 'teacher') return false;
  const assigned = teacher.assignedBatches || [];
  if (assigned.length === 0) return false;

  return assigned.some((ab) => {
    const semOk = params.semesterNumber === undefined || ab.semester === params.semesterNumber;
    const batchOk = !params.batch || params.batch === 'all' || ab.batch === params.batch;
    const subOk = !params.subjectId || params.subjectId === 'all' || ab.subjectId === params.subjectId;
    return semOk && batchOk && subOk;
  });
}

export function resolveAssignedTeacherForCohort(params: {
  semesterNumber: number;
  batch: BatchName | string;
  subjectId?: string;
  preferredTeacherId?: string;
}): User | null {
  const teachers = getAllUsersSanitized().filter((u) => u.role === 'teacher');
  if (params.preferredTeacherId) {
    const pref = teachers.find((t) => t.id === params.preferredTeacherId);
    if (pref) return pref;
  }
  const exact = teachers.find((t) =>
    (t.assignedBatches || []).some(
      (ab) =>
        ab.semester === params.semesterNumber &&
        ab.batch === params.batch &&
        (!params.subjectId || ab.subjectId === params.subjectId)
    )
  );
  if (exact) return exact;
  return (
    teachers.find((t) =>
      (t.assignedBatches || []).some(
        (ab) => ab.semester === params.semesterNumber && ab.batch === params.batch
      )
    ) || null
  );
}

export function resolveSubjectForQuiz(quiz: Quiz): Subject {
  const subjects = getSubjects();
  return (
    subjects.find((s) => s.code === quiz.subjectCode && s.semesterNumber === quiz.semesterNumber) ||
    subjects.find((s) => s.code === quiz.subjectCode) ||
    subjects.find((s) => s.semesterNumber === quiz.semesterNumber) || {
      id: `sub-${quiz.subjectCode.toLowerCase()}`,
      code: quiz.subjectCode,
      name: quiz.subjectName,
      semesterNumber: quiz.semesterNumber,
      department: 'Information Science & Engineering',
      credits: 2,
      primaryLanguage: 'python',
    }
  );
}

function getEnrolledStudentsForCohort(semesterNumber: number, batch: BatchName): User[] {
  return getAllUsersSanitized()
    .filter(
      (u) =>
        u.role === 'student' &&
        (u.semester || u.currentSemester || 5) === semesterNumber &&
        (u.batch || 'Batch A') === batch
    )
    .sort((a, b) => (a.usn || '').localeCompare(b.usn || ''));
}

export function syncLabHistoryOnSessionStart(labSession: LabSession): void {
  const students = getEnrolledStudentsForCohort(labSession.semesterNumber, labSession.batch);
  const targetStudents =
    labSession.isMakeup && labSession.allowedStudentIds?.length
      ? students.filter((s) => labSession.allowedStudentIds!.includes(s.id))
      : students;

  const nowIso = new Date().toISOString();
  const startIso = labSession.startedAt || nowIso;

  for (const st of targetStudents) {
    const id = makeStudentLabHistoryId(st.id, labSession.id);
    const existing = getStudentLabHistoryById(id);
    if (existing) {
      upsertStudentLabHistory({
        ...existing,
        studentName: st.name,
        usn: st.usn || existing.usn,
        facultyId: labSession.teacherId || existing.facultyId,
        facultyName: labSession.teacherName || existing.facultyName,
        startTime: existing.startTime || startIso,
        updatedAt: nowIso,
      });
      continue;
    }

    upsertStudentLabHistory({
      id,
      studentId: st.id,
      studentName: st.name,
      usn: st.usn || '',
      semesterNumber: labSession.semesterNumber,
      batch: labSession.batch,
      facultyId: labSession.teacherId,
      facultyName: labSession.teacherName,
      subjectId: labSession.subjectId,
      subjectCode: labSession.subjectCode,
      subjectName: labSession.subjectName,
      labSessionId: labSession.id,
      labName: labSession.title,
      experimentId: labSession.experimentId,
      experimentName: labSession.experimentName,
      labDate: labSession.startDate || nowIso.split('T')[0],
      startTime: startIso,
      completionTime: null,
      status: 'Pending',
      marks: null,
      maxMarks: 30,
      updatedAt: nowIso,
    });
  }
}

export function ensureOngoingSessionsSyncedToLabHistory(): void {
  const existingHistory = getStudentLabHistoryAll();
  const ongoingSessions = getLabSessions().filter((ls) => ls.status === 'ongoing');
  for (const ls of ongoingSessions) {
    const hasRows = existingHistory.some((h) => h.labSessionId === ls.id);
    if (!hasRows) {
      syncLabHistoryOnSessionStart(ls);
    }
  }
}

export function syncLabHistoryOnStudentStart(student: User, labSession: LabSession): void {
  const nowIso = new Date().toISOString();
  const id = makeStudentLabHistoryId(student.id, labSession.id);
  const existing = getStudentLabHistoryById(id);
  if (existing) {
    upsertStudentLabHistory({
      ...existing,
      startTime: existing.startTime || nowIso,
      updatedAt: nowIso,
    });
    return;
  }

  upsertStudentLabHistory({
    id,
    studentId: student.id,
    studentName: student.name,
    usn: student.usn || '',
    semesterNumber: student.semester || student.currentSemester || labSession.semesterNumber,
    batch: (student.batch || labSession.batch) as BatchName,
    facultyId: labSession.teacherId,
    facultyName: labSession.teacherName,
    subjectId: labSession.subjectId,
    subjectCode: labSession.subjectCode,
    subjectName: labSession.subjectName,
    labSessionId: labSession.id,
    labName: labSession.title,
    experimentId: labSession.experimentId,
    experimentName: labSession.experimentName,
    labDate: labSession.startDate || nowIso.split('T')[0],
    startTime: nowIso,
    completionTime: null,
    status: 'Pending',
    marks: null,
    maxMarks: 30,
    updatedAt: nowIso,
  });
}

export function syncLabHistoryOnSubmission(params: {
  student: User;
  labSession: LabSession;
  marks: number | null;
  maxMarks?: number;
  completionTime: string;
}): void {
  const id = makeStudentLabHistoryId(params.student.id, params.labSession.id);
  const existing = getStudentLabHistoryById(id);
  const nowIso = new Date().toISOString();

  upsertStudentLabHistory({
    id,
    studentId: params.student.id,
    studentName: params.student.name,
    usn: params.student.usn || existing?.usn || '',
    semesterNumber:
      params.student.semester || params.student.currentSemester || params.labSession.semesterNumber,
    batch: (params.student.batch || params.labSession.batch) as BatchName,
    facultyId: params.labSession.teacherId || existing?.facultyId || '',
    facultyName: params.labSession.teacherName || existing?.facultyName || 'Faculty',
    subjectId: params.labSession.subjectId,
    subjectCode: params.labSession.subjectCode,
    subjectName: params.labSession.subjectName,
    labSessionId: params.labSession.id,
    labName: params.labSession.title,
    experimentId: params.labSession.experimentId,
    experimentName: params.labSession.experimentName,
    labDate: params.labSession.startDate || params.completionTime.split('T')[0],
    startTime: existing?.startTime || params.labSession.startedAt || params.completionTime,
    completionTime: params.completionTime,
    status: 'Completed',
    marks: params.marks,
    maxMarks: params.maxMarks ?? 30,
    updatedAt: nowIso,
  });
}

export function syncLabHistoryOnAttendanceSheet(sheet: LabAttendanceSheet): void {
  const ls = getLabSessionById(sheet.labSessionId);
  const evals = getExperimentEvaluations();
  const subjects = getSubjects();
  const sub =
    subjects.find((s) => s.id === ls?.subjectId || s.code === sheet.subjectCode) || null;
  const nowIso = new Date().toISOString();

  for (const entry of sheet.entries) {
    const id = makeStudentLabHistoryId(entry.studentId, sheet.labSessionId);
    const existing = getStudentLabHistoryById(id);
    const ev = evals.find(
      (e) => e.studentId === entry.studentId && e.experimentId === sheet.experimentId
    );
    const isMakeupDone = ev?.attendanceStatus === 'Make-up Lab Completed';

    let nextStatus: StudentLabHistoryRecord['status'] = existing?.status || 'Pending';
    let nextMarks = existing?.marks ?? ev?.finalMarks ?? null;
    let nextCompletionTime = existing?.completionTime || null;

    if (entry.status === 'Absent' && !isMakeupDone) {
      nextStatus = 'Missed';
      nextMarks = 0;
      nextCompletionTime = null;
    } else if (entry.status === 'Present') {
      if (isMakeupDone || existing?.status === 'Completed' || Boolean(ev?.lastSubmissionId)) {
        nextStatus = 'Completed';
        nextMarks = ev?.finalMarks ?? existing?.marks ?? null;
        nextCompletionTime = existing?.completionTime || nowIso;
      } else {
        nextStatus = 'Pending';
        nextMarks = ev?.finalMarks ?? null;
      }
    }

    upsertStudentLabHistory({
      id,
      studentId: entry.studentId,
      studentName: entry.studentName,
      usn: entry.usn,
      semesterNumber: sheet.semesterNumber,
      batch: sheet.batch,
      facultyId: sheet.facultyId || ls?.teacherId || existing?.facultyId || '',
      facultyName: sheet.facultyName || ls?.teacherName || existing?.facultyName || 'Faculty',
      subjectId: ls?.subjectId || sub?.id || existing?.subjectId || '',
      subjectCode: sheet.subjectCode,
      subjectName: ls?.subjectName || sub?.name || existing?.subjectName || sheet.subjectCode,
      labSessionId: sheet.labSessionId,
      labName: ls?.title || sheet.labSessionTitle || existing?.labName || sheet.experimentTitle,
      experimentId: sheet.experimentId,
      experimentName: sheet.experimentTitle,
      labDate: sheet.date || ls?.startDate || nowIso.split('T')[0],
      startTime: existing?.startTime || ls?.startedAt || sheet.submittedAt,
      completionTime: nextCompletionTime,
      status: nextStatus,
      marks: nextMarks,
      maxMarks: 30,
      updatedAt: nowIso,
    });
  }
}

export function syncLabHistoryOnSessionEnd(labSession: LabSession, endedAt: string): void {
  const students = getEnrolledStudentsForCohort(labSession.semesterNumber, labSession.batch);
  const targetStudents =
    labSession.isMakeup && labSession.allowedStudentIds?.length
      ? students.filter((s) => labSession.allowedStudentIds!.includes(s.id))
      : students;
  const evals = getExperimentEvaluations();
  const submissions = getSubmissions();

  for (const st of targetStudents) {
    const id = makeStudentLabHistoryId(st.id, labSession.id);
    const existing = getStudentLabHistoryById(id);
    const ev = evals.find(
      (e) => e.studentId === st.id && e.experimentId === labSession.experimentId
    );
    const submittedInSession = submissions.some(
      (s) => s.studentId === st.id && s.labSessionId === labSession.id
    );
    const alreadySubmitted =
      existing?.status === 'Completed' ||
      submittedInSession ||
      (Boolean(ev?.lastSubmissionId) && ev?.lastUpdatedAt && ev.lastUpdatedAt >= (labSession.startedAt || ''));

    if (alreadySubmitted) {
      upsertStudentLabHistory({
        id,
        studentId: st.id,
        studentName: st.name,
        usn: st.usn || existing?.usn || '',
        semesterNumber: labSession.semesterNumber,
        batch: labSession.batch,
        facultyId: labSession.teacherId,
        facultyName: labSession.teacherName,
        subjectId: labSession.subjectId,
        subjectCode: labSession.subjectCode,
        subjectName: labSession.subjectName,
        labSessionId: labSession.id,
        labName: labSession.title,
        experimentId: labSession.experimentId,
        experimentName: labSession.experimentName,
        labDate: labSession.startDate || endedAt.split('T')[0],
        startTime: existing?.startTime || labSession.startedAt || endedAt,
        completionTime: existing?.completionTime || ev?.lastUpdatedAt || endedAt,
        status: 'Completed',
        marks: existing?.marks ?? ev?.finalMarks ?? null,
        maxMarks: 30,
        updatedAt: endedAt,
      });
    } else {
      upsertStudentLabHistory({
        id,
        studentId: st.id,
        studentName: st.name,
        usn: st.usn || existing?.usn || '',
        semesterNumber: labSession.semesterNumber,
        batch: labSession.batch,
        facultyId: labSession.teacherId,
        facultyName: labSession.teacherName,
        subjectId: labSession.subjectId,
        subjectCode: labSession.subjectCode,
        subjectName: labSession.subjectName,
        labSessionId: labSession.id,
        labName: labSession.title,
        experimentId: labSession.experimentId,
        experimentName: labSession.experimentName,
        labDate: labSession.startDate || endedAt.split('T')[0],
        startTime: existing?.startTime || labSession.startedAt || endedAt,
        completionTime: null,
        status: 'Missed',
        marks: existing?.marks ?? 0,
        maxMarks: 30,
        updatedAt: endedAt,
      });
    }
  }
}

export function syncLabHistoryFromEvaluation(studentId: string, experimentId: string): void {
  const ev = getExperimentEvaluations().find(
    (e) => e.studentId === studentId && e.experimentId === experimentId
  );
  if (!ev) return;

  const allRows = getStudentLabHistoryFiltered({ studentId }).filter(
    (r) => r.experimentId === experimentId
  );
  const nowIso = new Date().toISOString();

  for (const row of allRows) {
    let nextStatus = row.status;
    let nextCompletionTime = row.completionTime;
    if (ev.attendanceStatus === 'Make-up Lab Completed') {
      nextStatus = 'Completed';
      nextCompletionTime = nextCompletionTime || ev.makeupCompletedDate || nowIso;
    } else if (
      ev.attendanceStatus === 'Regular Absent' ||
      ev.attendanceStatus === 'Authorized Academic Absence'
    ) {
      nextStatus = 'Missed';
    }
    upsertStudentLabHistory({
      ...row,
      status: nextStatus,
      completionTime: nextCompletionTime,
      marks: ev.finalMarks,
      updatedAt: nowIso,
    });
  }
}

export function syncQuizAttemptToQuizVivaMarks(params: {
  student: User;
  quiz: Quiz;
  attempt: QuizAttempt;
}): QuizVivaMarkRecord {
  const subject = resolveSubjectForQuiz(params.quiz);
  const batch = (params.student.batch ||
    (params.quiz.batch !== 'All Batches' ? params.quiz.batch : 'Batch A')) as BatchName;
  const sem =
    params.student.semester || params.student.currentSemester || params.quiz.semesterNumber || 5;
  const teacher = resolveAssignedTeacherForCohort({
    semesterNumber: sem,
    batch,
    subjectId: subject.id,
    preferredTeacherId: params.quiz.createdById,
  });

  const recordId = makeQuizVivaMarkId(params.student.id, subject.id, params.quiz.id);
  const existing = getQuizVivaMarkById(recordId);
  const nowIso = params.attempt.submittedAt || new Date().toISOString();
  const cohortConfig = getCohortVivaConfigForCohort(
    sem,
    batch,
    subject.id,
    params.quiz.experimentId
  );

  const finalized = isFinalizedQuizAttempt(params.attempt);
  const quizRawScore = finalized ? roundTo2(params.attempt.score) : 0;
  const quizRawMax = Math.max(1, Number(params.attempt.totalMarks || params.quiz.totalMarks || 10));
  const convertedViva10 = finalized ? calculateVivaMarksOutOf10(quizRawScore, quizRawMax, 10) : 0;

  const isQuizVivaMode = cohortConfig
    ? cohortConfig.method === 'quiz' &&
      (!cohortConfig.linkedQuizId || cohortConfig.linkedQuizId === params.quiz.id)
    : existing?.vivaAssessmentMethod
      ? existing.vivaAssessmentMethod === 'quiz'
      : true;

  const method: VivaAssessmentMethod = isQuizVivaMode ? 'quiz' : 'oral';
  const vivaMaxMarks = 10;
  const vivaMarks =
    method === 'quiz'
      ? finalized
        ? convertedViva10
        : 0
      : roundTo2(Math.min(vivaMaxMarks, existing?.vivaMarks ?? 0));
  const vivaStatus: VivaEvaluationStatus =
    method === 'quiz'
      ? finalized
        ? 'Evaluated'
        : 'Pending'
      : existing?.vivaStatus || (existing?.vivaUpdatedAt ? 'Evaluated' : 'Pending');

  const targetExperimentId = params.quiz.experimentId || existing?.experimentId;
  const matchedEval = targetExperimentId
    ? getExperimentEvaluations().find(
        (e) => e.studentId === params.student.id && e.experimentId === targetExperimentId
      )
    : undefined;
  const labConductionMarks = matchedEval ? roundTo2(matchedEval.executionMarks || 0) : existing?.labConductionMarks;
  const labRecordMarks = matchedEval
    ? matchedEval.recordSubmitted
      ? roundTo2(matchedEval.labRecordMarks || 0)
      : 0
    : existing?.labRecordMarks;
  const labTotalMarks =
    matchedEval && typeof matchedEval.finalMarks === 'number'
      ? roundTo2(matchedEval.finalMarks)
      : labConductionMarks !== undefined && labRecordMarks !== undefined
        ? roundTo2(Math.min(30, labConductionMarks + labRecordMarks + vivaMarks))
        : existing?.labTotalMarks;

  const auditEntry =
    method === 'quiz' && finalized
      ? {
          id: `vaudit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          actorName: params.student.name,
          actorRole: 'student',
          method: 'quiz' as const,
          action: 'Quiz-Based Viva Auto-Evaluated',
          previousValue: existing ? `${existing.vivaMarks}/10 (${existing.vivaStatus || 'Pending'})` : 'Pending',
          newValue: `${convertedViva10}/10`,
          linkedQuizId: params.quiz.id,
          linkedQuizTitle: params.quiz.title,
          quizRawScore,
          quizRawMax,
          notes: `Submitted quiz "${params.quiz.title}": ${quizRawScore}/${quizRawMax} -> ${convertedViva10}/10 Viva`,
        }
      : null;

  const nextHistory = auditEntry
    ? [...(existing?.vivaAuditHistory || []), auditEntry].slice(-25)
    : existing?.vivaAuditHistory;

  const saved = upsertQuizVivaMark({
    id: recordId,
    studentId: params.student.id,
    studentName: params.student.name,
    usn: params.student.usn || '',
    facultyId: teacher?.id || params.quiz.createdById || existing?.facultyId || '',
    facultyName: teacher?.name || params.quiz.createdBy || existing?.facultyName || 'Assigned Faculty',
    subjectId: subject.id,
    subjectCode: subject.code,
    subjectName: subject.name,
    semesterNumber: sem,
    batch,
    quizId: params.quiz.id,
    quizTitle: params.quiz.title,
    quizAttemptId: params.attempt.id,
    experimentId: targetExperimentId,
    quizMarks: quizRawScore,
    quizMaxMarks: quizRawMax,
    quizRawScore: finalized ? quizRawScore : undefined,
    quizRawMax,
    vivaMarks,
    vivaMaxMarks,
    totalMarks: vivaMarks,
    vivaAssessmentMethod: method,
    linkedVivaQuizId: method === 'quiz' ? params.quiz.id : existing?.linkedVivaQuizId,
    linkedVivaQuizTitle: method === 'quiz' ? params.quiz.title : existing?.linkedVivaQuizTitle,
    vivaStatus,
    vivaSourceQuizScore: finalized ? quizRawScore : undefined,
    vivaSourceQuizMax: quizRawMax,
    labConductionMarks,
    labRecordMarks,
    labTotalMarks,
    previousVivaAssessment: existing?.previousVivaAssessment,
    vivaAuditHistory: nextHistory,
    quizSubmittedAt: finalized ? nowIso : undefined,
    vivaUpdatedAt: method === 'quiz' && finalized ? nowIso : existing?.vivaUpdatedAt,
    updatedAt: nowIso,
  });
  return saved;
}

export function buildQuizVivaCohortRosterMarks(params: {
  semesterNumber: number;
  batch: BatchName;
  subjectId: string;
  quizId: string;
  vivaMaxMarks?: number;
  actingFaculty: User;
}): QuizVivaMarkRecord[] {
  const students = getEnrolledStudentsForCohort(params.semesterNumber, params.batch);
  const subjects = getSubjects();
  const subject =
    subjects.find((s) => s.id === params.subjectId) ||
    subjects.find((s) => s.semesterNumber === params.semesterNumber) || {
      id: params.subjectId,
      code: `IS${params.semesterNumber}04`,
      name: 'Laboratory Course',
      semesterNumber: params.semesterNumber,
      department: 'Information Science & Engineering',
      credits: 2,
      primaryLanguage: 'python',
    };

  const cohortConfig = getCohortVivaConfigForCohort(params.semesterNumber, params.batch, subject.id);
  const requestedQuiz =
    params.quizId && params.quizId !== 'subject-viva' ? getQuizById(params.quizId) : null;
  const linkedQuiz =
    cohortConfig?.method === 'quiz' && cohortConfig.linkedQuizId
      ? getQuizById(cohortConfig.linkedQuizId) || requestedQuiz
      : requestedQuiz;

  const effectiveQuiz = linkedQuiz;
  const effectiveQuizId = effectiveQuiz ? effectiveQuiz.id : params.quizId || 'subject-viva';
  const effectiveQuizTitle = effectiveQuiz
    ? effectiveQuiz.title
    : `${subject.code} Oral Viva (/10)`;
  const effectiveQuizMax = effectiveQuiz?.totalMarks ?? 20;
  const activeMethod: VivaAssessmentMethod =
    cohortConfig?.method || (effectiveQuiz && effectiveQuizId !== 'subject-viva' ? 'quiz' : 'oral');

  const existingRecords = getQuizVivaMarksFiltered({
    semesterNumber: params.semesterNumber,
    batch: params.batch,
    subjectId: subject.id,
    quizId: effectiveQuizId,
  });
  const byStudentId = new Map(existingRecords.map((r) => [r.studentId, r]));

  // Also index fallback oral records keyed by subject-viva if switched
  const oralFallbackRecords = getQuizVivaMarksFiltered({
    semesterNumber: params.semesterNumber,
    batch: params.batch,
    subjectId: subject.id,
    quizId: 'subject-viva',
  });
  const oralByStudentId = new Map(oralFallbackRecords.map((r) => [r.studentId, r]));

  const attempts = effectiveQuiz ? getQuizAttempts().filter((a) => a.quizId === effectiveQuiz.id) : [];
  const finalizedAttemptByStudent = new Map<string, QuizAttempt>();
  const latestAttemptByStudent = new Map<string, QuizAttempt>();
  for (const att of attempts) {
    const prevLatest = latestAttemptByStudent.get(att.studentId);
    if (!prevLatest || Number(att.attemptNumber || 1) >= Number(prevLatest.attemptNumber || 1)) {
      latestAttemptByStudent.set(att.studentId, att);
    }
    if (isFinalizedQuizAttempt(att)) {
      const prevFin = finalizedAttemptByStudent.get(att.studentId);
      if (!prevFin || roundTo2(att.score) >= roundTo2(prevFin.score)) {
        finalizedAttemptByStudent.set(att.studentId, att);
      }
    }
  }

  const allEvals = getExperimentEvaluations().filter(
    (e) =>
      e.semesterNumber === params.semesterNumber &&
      e.batch === params.batch &&
      e.subjectCode === subject.code
  );
  const targetExpId = effectiveQuiz?.experimentId || cohortConfig?.experimentId;

  const assignedTeacher =
    resolveAssignedTeacherForCohort({
      semesterNumber: params.semesterNumber,
      batch: params.batch,
      subjectId: subject.id,
      preferredTeacherId: params.actingFaculty.id,
    }) || params.actingFaculty;

  return students.map((st) => {
    const existing = byStudentId.get(st.id) || (activeMethod === 'oral' ? oralByStudentId.get(st.id) : undefined);
    const finalizedAttempt = finalizedAttemptByStudent.get(st.id);
    const latestAttempt = latestAttemptByStudent.get(st.id);

    const vivaMax = params.vivaMaxMarks ?? existing?.vivaMaxMarks ?? 10;
    let vivaMarks = 0;
    let vivaStatus: VivaEvaluationStatus = 'Pending';
    let quizRawScore: number | undefined;
    let quizRawMax = finalizedAttempt?.totalMarks ?? effectiveQuizMax;

    if (activeMethod === 'quiz') {
      if (finalizedAttempt) {
        quizRawScore = roundTo2(finalizedAttempt.score);
        quizRawMax = Math.max(1, Number(finalizedAttempt.totalMarks || effectiveQuizMax || 10));
        vivaMarks = calculateVivaMarksOutOf10(quizRawScore, quizRawMax, vivaMax);
        vivaStatus = 'Evaluated';
      } else {
        vivaMarks = 0;
        vivaStatus = 'Pending';
        quizRawScore = undefined;
      }
    } else {
      vivaMarks = roundTo2(Math.min(vivaMax, Math.max(0, existing?.vivaMarks ?? 0)));
      vivaStatus = existing?.vivaUpdatedAt || vivaMarks > 0 ? 'Evaluated' : existing?.vivaStatus || 'Pending';
      if (finalizedAttempt) {
        quizRawScore = roundTo2(finalizedAttempt.score);
        quizRawMax = Math.max(1, Number(finalizedAttempt.totalMarks || effectiveQuizMax || 10));
      }
    }

    const stuEval = targetExpId
      ? allEvals.find((e) => e.studentId === st.id && e.experimentId === targetExpId)
      : allEvals.find((e) => e.studentId === st.id);

    const labConductionMarks = stuEval ? roundTo2(stuEval.executionMarks || 0) : existing?.labConductionMarks;
    const labRecordMarks = stuEval
      ? stuEval.recordSubmitted
        ? roundTo2(stuEval.labRecordMarks || 0)
        : 0
      : existing?.labRecordMarks;
    const labTotalMarks =
      stuEval && typeof stuEval.finalMarks === 'number' && vivaStatus !== 'Pending'
        ? roundTo2(stuEval.finalMarks)
        : labConductionMarks !== undefined && labRecordMarks !== undefined && vivaStatus !== 'Pending'
          ? roundTo2(Math.min(30, labConductionMarks + labRecordMarks + vivaMarks))
          : null;

    return {
      id: makeQuizVivaMarkId(st.id, subject.id, effectiveQuizId),
      studentId: st.id,
      studentName: st.name,
      usn: st.usn || '',
      facultyId: existing?.facultyId || assignedTeacher.id,
      facultyName: existing?.facultyName || assignedTeacher.name,
      subjectId: subject.id,
      subjectCode: subject.code,
      subjectName: subject.name,
      semesterNumber: params.semesterNumber,
      batch: params.batch,
      quizId: effectiveQuizId,
      quizTitle: effectiveQuizTitle,
      quizAttemptId: finalizedAttempt?.id || latestAttempt?.id || existing?.quizAttemptId,
      experimentId: targetExpId || existing?.experimentId,
      quizMarks: quizRawScore ?? 0,
      quizMaxMarks: quizRawMax,
      quizRawScore,
      quizRawMax,
      vivaMarks,
      vivaMaxMarks: vivaMax,
      totalMarks: vivaMarks,
      vivaAssessmentMethod: activeMethod,
      linkedVivaQuizId: activeMethod === 'quiz' ? effectiveQuiz?.id || cohortConfig?.linkedQuizId : undefined,
      linkedVivaQuizTitle:
        activeMethod === 'quiz' ? effectiveQuiz?.title || cohortConfig?.linkedQuizTitle : undefined,
      vivaStatus,
      vivaSourceQuizScore: quizRawScore,
      vivaSourceQuizMax: quizRawMax,
      labConductionMarks,
      labRecordMarks,
      labTotalMarks,
      previousVivaAssessment: existing?.previousVivaAssessment,
      vivaAuditHistory: existing?.vivaAuditHistory,
      quizSubmittedAt: finalizedAttempt?.submittedAt,
      vivaUpdatedAt:
        activeMethod === 'quiz' ? finalizedAttempt?.submittedAt : existing?.vivaUpdatedAt,
      updatedAt: existing?.updatedAt || finalizedAttempt?.submittedAt || '',
    };
  });
}

export function getScopedQuizVivaMarksForUser(user: User): QuizVivaMarkRecord[] {
  const all = getQuizVivaMarks();
  if (user.role === 'student') {
    return all.filter((r) => r.studentId === user.id);
  }
  if (user.role === 'teacher') {
    return all.filter(
      (r) =>
        r.facultyId === user.id ||
        isTeacherAssignedToCohort(user, {
          semesterNumber: r.semesterNumber,
          batch: r.batch,
          subjectId: r.subjectId,
        })
    );
  }
  return all;
}

export function getScopedLabHistoryForUser(user: User): StudentLabHistoryRecord[] {
  const all = getStudentLabHistoryAll();
  if (user.role === 'student') {
    return all.filter((r) => r.studentId === user.id);
  }
  if (user.role === 'teacher') {
    return all.filter(
      (r) =>
        r.facultyId === user.id ||
        isTeacherAssignedToCohort(user, {
          semesterNumber: r.semesterNumber,
          batch: r.batch,
        })
    );
  }
  return all;
}

export function checkTeacherCanAccessStudent(
  teacher: User,
  studentId: string,
  subjectId?: string
): { allowed: boolean; student?: User; reason?: string } {
  if (teacher.role !== 'teacher') {
    return { allowed: false, reason: 'Only assigned faculty are authorized for this operation.' };
  }
  const stStored = getUserByIdStored(studentId);
  if (!stStored || stStored.role !== 'student') {
    return { allowed: false, reason: 'Student not found.' };
  }
  const student = sanitizeUser(stStored);
  const sem = student.semester || student.currentSemester || 5;
  const batch = student.batch || 'Batch A';
  const assigned = isTeacherAssignedToCohort(teacher, {
    semesterNumber: sem,
    batch,
    subjectId,
  });
  if (!assigned) {
    return {
      allowed: false,
      student,
      reason: `Access denied: ${student.name} (${student.usn || student.id}, Sem ${sem} ${batch}) is not in your assigned batches.`,
    };
  }
  return { allowed: true, student };
}
