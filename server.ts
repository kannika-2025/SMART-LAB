import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import type {
  AcademicIntegrityAlert,
  AcademicScheme,
  ActivityLog,
  AuthorizedAbsenceCategory,
  AuthorizedAbsenceRequest,
  BatchName,
  ClipboardEventRecord,
  CohortVivaConfig,
  CompilationActivityLog,
  ConductionCriteriaConfig,
  ConductionRubric5,
  DailyLabRunEntry,
  DeductionPolicyConfig,
  DiagramEditorData,
  Experiment,
  ExperimentAttendanceStatus,
  ExperimentEvaluationRecord,
  FacultyNotificationItem,
  LabAttendanceSheet,
  LabSession,
  MakeupApprovalOption,
  MakeupLabRequest,
  PasteActivityLog,
  Quiz,
  QuizAttempt,
  QuizQuestionMedia,
  QuizVivaMarkRecord,
  RubricComponentBreakdown,
  ScheduleSlot,
  SchemeMarksDistribution,
  StudentExecutionLog,
  StudentLabHistoryRecord,
  StudentLabSession,
  StudentNotificationItem,
  Subject,
  Submission,
  SupportedLanguage,
  User,
  UserRole,
  VivaAssessmentMethod,
  VivaAuditEntry,
  VivaEvaluationStatus,
} from './src/types/index.ts';
import {
  ensureQuizMediaDir,
  extractQuestionsFromDocxWithAi,
  QUIZ_MEDIA_DIR,
  saveUploadedQuizImageFile,
} from './server/docxQuizExtractor.ts';
import { extractQuestionsFromPdfWithAi } from './server/pdfQuizExtractor.ts';
import {
  activateAcademicScheme,
  createAuthSession,
  db,
  deleteAuthSession,
  deleteExperimentRecord,
  deleteQuizById,
  deleteScheduleSlot,
  deleteStudentNotificationById,
  deleteUserRecord,
  findAuthSessionUser,
  getAcademicSchemeById,
  getAcademicSchemes,
  getActiveAcademicScheme,
  getActivityLogs,
  getAllUsersSanitized,
  getAuthorizedAbsenceRequests,
  getAvailableDailyReportDates,
  getBatches,
  getClipboardEvents,
  getCohortVivaConfigForCohort,
  getCohortVivaConfigs,
  getCompilationActivityLogs,
  getConductionCriteriaSetting,
  getDefaultMakeupPenaltySetting,
  getExperimentById,
  getExperimentEvaluationById,
  getExperimentEvaluations,
  getExperiments,
  getFacultyNotifications,
  getIntegrityAlerts,
  getLabAttendanceSheetById,
  getLabAttendanceSheets,
  getLabSessionById,
  getLabSessions,
  getMakeupRequests,
  getPasteActivityLogs,
  getQuizAttemptById,
  getQuizAttempts,
  getQuizAttemptsByQuiz,
  getQuizById,
  getQuizVivaMarkById,
  getQuizzes,
  getSchedules,
  getSemesters,
  getStudentExecutionLogs,
  getStudentLabHistoryFiltered,
  getStudentLabSessions,
  getStudentNotifications,
  getSubjects,
  getSubmissions,
  getUserByEmailStored,
  getUserByEmployeeCodeStored,
  getUserByIdStored,
  getUserByUsnStored,
  hashPassword,
  insertActivityLog,
  insertClipboardEvent,
  insertCompilationActivityLog,
  insertExperimentRecord,
  insertPasteActivityLog,
  insertQuizAttempt,
  insertQuizMediaRecord,
  insertScheduleSlot,
  insertSemesterAndBatches,
  insertStudentExecutionLog,
  insertSubjectRecord,
  insertSubmission,
  insertUser,
  insertUserAuthEvent,
  sanitizeUser,
  seedInitialData,
  setConductionCriteriaSetting,
  setDefaultMakeupPenaltySetting,
  setQuizResultsReleasedInDb,
  updateUserRecord,
  upsertAcademicScheme,
  upsertAuthorizedAbsenceRequest,
  upsertCohortVivaConfig,
  upsertExperimentEvaluationRecord,
  upsertExperimentRecord,
  upsertFacultyNotification,
  upsertIntegrityAlert,
  upsertLabAttendanceSheet,
  upsertLabSession,
  upsertMakeupRequest,
  upsertQuiz,
  upsertQuizAttempt,
  upsertQuizResponseRecord,
  upsertQuizResultRecord,
  upsertQuizVivaMark,
  upsertStudentLabSession,
  upsertStudentNotification,
  upsertSubjectRecord,
  verifyPassword,
} from './server/db.ts';
import {
  buildQuizLiveMonitorSummary,
  buildStudentAttemptQuestionView,
  canStudentSeeQuizAnswers,
  computeQuizRemainingSeconds,
  computeQuizStudentMaxMarks,
  generateRandomizedAssignment,
  getEffectiveQuestionsPerStudent,
  getEligibleBankQuestions,
  gradeQuizAttempt,
  isQuizEndedStatus,
  isQuizLiveStatus,
  isQuizWaitingStatus,
  isStudentEligibleForQuiz,
  sanitizeQuizForStudent,
  translateDisplayChoiceToCanonical,
} from './server/quizEngine.ts';
import {
  ABSENT_LOCK_DENIAL_MESSAGE,
  DEFAULT_DEDUCTION_POLICY,
  DEFAULT_MARKS_DISTRIBUTION,
  DEFAULT_RUBRIC_5,
  appendAuditEntry,
  applyAuthorizedPermissionDecision,
  applyMakeupCompletionEvaluation,
  analyzePastedCodeServer,
  calculatePasteDeductionWithPolicy,
  calculateQuizMarksOutOf5,
  calculateVivaMarksOutOf10,
  calculateVivaMarksOutOf5,
  canFacultyEditAttendanceSheet,
  createBaseEvaluationRecord,
  createLockedAttendanceSheet,
  deriveConductionSplit,
  evaluateLabSubmissionServer,
  findStudentAbsentBlock,
  makeEvaluationId,
  recalculateEvaluationRecord,
  roundTo2,
  updateLockedAttendanceSheet,
} from './server/evalMath.ts';
import { evaluateConductionSubmissionServer } from './server/conductionEvaluator.ts';
import {
  executeCodeOnServer,
  runAllTestCasesOnServer,
  testJudge0Connection,
  type ServerJudge0Config,
} from './server/executor.ts';
import {
  buildDailyLabActivityReportCollection,
  ensureDailyReportOnLabStart,
  isTeacherReportAccessEnabled,
  isUserAuthorizedForCohortSubject,
  recordInteractionOnDailyReport,
  recordRunAttemptOnDailyReport,
  recordStudentLoginOnDailyReports,
  recordStudentLogoutOnDailyReports,
  syncAttendanceSheetToDailyReports,
  syncEvaluationMarksToDailyReports,
  todayIsoDate,
} from './server/dailyReportService.ts';
import {
  buildQuizVivaCohortRosterMarks,
  checkTeacherCanAccessStudent,
  ensureOngoingSessionsSyncedToLabHistory,
  getScopedLabHistoryForUser,
  getScopedQuizVivaMarksForUser,
  isTeacherAssignedToCohort,
  makeQuizVivaMarkId,
  resolveAssignedTeacherForCohort,
  resolveSubjectForQuiz,
  syncLabHistoryFromEvaluation,
  syncLabHistoryOnAttendanceSheet,
  syncLabHistoryOnSessionEnd,
  syncLabHistoryOnSessionStart,
  syncLabHistoryOnStudentStart,
  syncLabHistoryOnSubmission,
  syncQuizAttemptToQuizVivaMarks,
} from './server/labHistoryService.ts';

const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE_NAME = 'smartlab_sid';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface AuthedRequest extends Request {
  user?: User;
  sessionToken?: string;
}

function signToken(rawToken: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(rawToken).digest('hex');
  return `${rawToken}.${sig}`;
}

function verifySignedToken(signed: string): string | null {
  const dotIdx = signed.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const rawToken = signed.slice(0, dotIdx);
  const sig = signed.slice(dotIdx + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(rawToken).digest('hex');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return rawToken;
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (fwdProto.split(',').some((p) => p.trim() === 'https')) return true;
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = String(req.headers.referer || '').toLowerCase();
  if (referer.startsWith('https://')) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  if (host.includes('.run.app')) return true;
  return false;
}

function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const signed = signToken(rawToken);
  const isHttps = isHttpsRequest(req);
  const attrs = isHttps
    ? `${SESSION_COOKIE_NAME}=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=604800`
    : `${SESSION_COOKIE_NAME}=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`;
  res.setHeader('Set-Cookie', attrs);
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  const attrs = isHttps
    ? `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`
    : `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  res.setHeader('Set-Cookie', attrs);
}

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const cookieVal = cookies[SESSION_COOKIE_NAME];
  const authHeader = String(req.headers.authorization || '');
  const bearerVal = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';

  for (const candidate of [cookieVal, bearerVal]) {
    if (!candidate) continue;
    const rawToken = verifySignedToken(candidate);
    if (rawToken) {
      const user = findAuthSessionUser(rawToken);
      if (user) {
        req.user = user;
        req.sessionToken = rawToken;
        break;
      }
    }
  }
  next();
}

function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }
  const requestedWith = req.get('X-Requested-With');
  if (requestedWith === 'SmartLab-Client') {
    return next();
  }
  const origin = req.get('Origin');
  const host = req.get('X-Forwarded-Host') || req.get('Host');
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host === host) {
        return next();
      }
    } catch {
      // reject invalid origin below
    }
  }
  res.status(403).json({ error: 'CSRF validation failed: missing X-Requested-With or matching Origin.' });
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied: ${roles.join(' or ')} role required.`,
      });
      return;
    }
    next();
  };
}

function addSystemActivity(
  user: Pick<User, 'id' | 'name' | 'role' | 'usn'>,
  action: string,
  details: string,
  severity: ActivityLog['severity'] = 'info'
): ActivityLog {
  const entry: ActivityLog = {
    id: `act-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    usn: user.usn,
    action,
    details,
    timestamp: new Date().toISOString(),
    severity,
  };
  insertActivityLog(entry);
  return entry;
}

function resolveCohortActivityType(
  semesterNumber: number,
  batch: BatchName,
  experimentId: string,
  labSessionId?: string
): 'viva' | 'quiz' {
  const sessions = getLabSessions();
  if (labSessionId) {
    const exact = sessions.find((s) => s.id === labSessionId);
    if (exact?.evaluationActivityType) return exact.evaluationActivityType;
  }
  const candidates = sessions
    .filter(
      (s) =>
        !s.isMakeup &&
        s.semesterNumber === semesterNumber &&
        s.batch === batch &&
        s.experimentId === experimentId
    )
    .sort((a, b) => {
      if (a.status === 'ongoing' && b.status !== 'ongoing') return -1;
      if (b.status === 'ongoing' && a.status !== 'ongoing') return 1;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  return candidates[0]?.evaluationActivityType === 'viva' ? 'viva' : 'quiz';
}

function resolveExperimentSchemePolicy(exp?: Experiment | null): {
  scheme: AcademicScheme;
  marksDistribution: SchemeMarksDistribution;
  rubric5: ConductionRubric5;
  deductionPolicy: DeductionPolicyConfig;
} {
  const scheme =
    (exp?.schemeId ? getAcademicSchemeById(exp.schemeId) : null) || getActiveAcademicScheme();
  const baseDist = scheme.marksDistribution || DEFAULT_MARKS_DISTRIBUTION;
  const totalMarks = exp?.maxMarks && exp.maxMarks > 0 ? exp.maxMarks : baseDist.totalMarks;
  const marksDistribution: SchemeMarksDistribution =
    totalMarks !== baseDist.totalMarks && baseDist.totalMarks > 0
      ? {
          totalMarks,
          conductionMax: roundTo2((baseDist.conductionMax / baseDist.totalMarks) * totalMarks),
          recordMax: roundTo2((baseDist.recordMax / baseDist.totalMarks) * totalMarks),
          vivaQuizMax: roundTo2(
            totalMarks -
              roundTo2((baseDist.conductionMax / baseDist.totalMarks) * totalMarks) -
              roundTo2((baseDist.recordMax / baseDist.totalMarks) * totalMarks)
          ),
        }
      : { ...baseDist };

  return {
    scheme,
    marksDistribution,
    rubric5: exp?.rubric5 || scheme.conductionRubric5 || DEFAULT_RUBRIC_5,
    deductionPolicy: exp?.deductionPolicy || scheme.deductionPolicy || DEFAULT_DEDUCTION_POLICY,
  };
}

function isFinalizedQuizAttemptRecord(att: QuizAttempt | undefined | null): boolean {
  if (!att) return false;
  return (
    att.status === 'submitted' ||
    att.status === 'auto_submitted' ||
    att.status === 'expired' ||
    !att.status
  );
}

function makeVivaAuditEntry(params: {
  actorName: string;
  actorRole: string;
  method: VivaAssessmentMethod;
  action: string;
  previousValue?: string;
  newValue?: string;
  linkedQuizId?: string;
  linkedQuizTitle?: string;
  quizRawScore?: number;
  quizRawMax?: number;
  notes?: string;
}): VivaAuditEntry {
  return {
    id: `vaudit-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    timestamp: new Date().toISOString(),
    ...params,
  };
}

function ensureEvaluationRecord(
  student: User,
  experiment: Experiment,
  labSessionId?: string,
  originalLabDate?: string,
  attendanceStatus?: ExperimentAttendanceStatus
): ExperimentEvaluationRecord {
  const id = makeEvaluationId(student.id, experiment.id);
  const existing = getExperimentEvaluationById(id);
  if (existing) return recalculateEvaluationRecord(existing);

  const sem = student.semester || student.currentSemester || 5;
  const batch: BatchName = student.batch || 'Batch A';
  const selectedActivityType = resolveCohortActivityType(sem, batch, experiment.id, labSessionId);
  const resolved = resolveExperimentSchemePolicy(experiment);
  const maxVQ = resolved.marksDistribution.vivaQuizMax || 10;
  const cohortVivaCfg = getCohortVivaConfigForCohort(sem, batch, experiment.subjectId, experiment.id);

  // Backfill auto-evaluated Quiz / Viva marks ONLY from finalized quiz attempts (never incomplete ones)
  const allQuizzes = getQuizzes();
  const finalizedAttempts = getQuizAttempts().filter((a) => {
    if (a.studentId !== student.id || !isFinalizedQuizAttemptRecord(a)) return false;
    if (cohortVivaCfg?.method === 'quiz' && cohortVivaCfg.linkedQuizId) {
      return a.quizId === cohortVivaCfg.linkedQuizId;
    }
    const q = allQuizzes.find((item) => item.id === a.quizId);
    return q?.experimentId === experiment.id;
  });

  let autoQuizMarks = 0;
  let autoVivaMarks = 0;
  let sourceScore: number | undefined;
  let sourceMax: number | undefined;
  let sourceQuizId: string | undefined = cohortVivaCfg?.linkedQuizId;
  let sourceQuizTitle: string | undefined = cohortVivaCfg?.linkedQuizTitle;

  for (const att of finalizedAttempts) {
    const q = allQuizzes.find((item) => item.id === att.quizId);
    const scaled = calculateVivaMarksOutOf10(att.score, att.totalMarks, maxVQ);
    if (cohortVivaCfg?.method === 'quiz' && cohortVivaCfg.linkedQuizId === att.quizId) {
      if (scaled >= autoVivaMarks) {
        autoVivaMarks = scaled;
        autoQuizMarks = scaled;
        sourceScore = roundTo2(att.score);
        sourceMax = att.totalMarks;
        sourceQuizId = q?.id || att.quizId;
        sourceQuizTitle = q?.title;
      }
    } else if (q?.assessmentType === 'viva') {
      if (scaled >= autoVivaMarks) {
        autoVivaMarks = scaled;
        sourceScore = roundTo2(att.score);
        sourceMax = att.totalMarks;
        sourceQuizId = q.id;
        sourceQuizTitle = q.title;
      }
    } else if (scaled >= autoQuizMarks) {
      autoQuizMarks = scaled;
      sourceScore = roundTo2(att.score);
      sourceMax = att.totalMarks;
      sourceQuizId = q?.id;
      sourceQuizTitle = q?.title;
    }
  }

  const method: VivaAssessmentMethod = cohortVivaCfg?.method
    ? cohortVivaCfg.method
    : selectedActivityType === 'viva'
      ? 'oral'
      : 'quiz';
  const vivaStatus: VivaEvaluationStatus =
    method === 'quiz'
      ? finalizedAttempts.length > 0
        ? 'Evaluated'
        : 'Pending'
      : autoVivaMarks > 0
        ? 'Evaluated'
        : 'Pending';

  const created = createBaseEvaluationRecord({
    student,
    experiment,
    labSessionId,
    originalLabDate,
    attendanceStatus,
    configuredMakeupPenalty: getDefaultMakeupPenaltySetting(),
    selectedActivityType: method === 'oral' ? 'viva' : 'quiz',
    vivaAssessmentMethod: method,
    linkedVivaQuizId: method === 'quiz' ? sourceQuizId : undefined,
    linkedVivaQuizTitle: method === 'quiz' ? sourceQuizTitle : undefined,
    vivaStatus,
    vivaSourceQuizScore: method === 'quiz' ? sourceScore : undefined,
    vivaSourceQuizMax: method === 'quiz' ? sourceMax : undefined,
    schemeId: resolved.scheme.id,
    schemeName: resolved.scheme.name,
    appliedMarksDistribution: resolved.marksDistribution,
    appliedRubric5: resolved.rubric5,
    appliedDeductionPolicy: resolved.deductionPolicy,
    quizMarks: method === 'quiz' ? autoQuizMarks : 0,
    vivaMarks: method === 'quiz' ? (vivaStatus === 'Evaluated' ? autoVivaMarks : 0) : autoVivaMarks,
  });
  upsertExperimentEvaluationRecord(created);
  return created;
}

function checkStudentExecutionGate(
  student: User,
  targetLabSessionId?: string | null,
  requestedExperimentId?: string
): {
  allowed: boolean;
  reason?: string;
  activeBatchSession: LabSession | null;
  isMakeupAccess?: boolean;
  isAbsentBlocked?: boolean;
  absentDetails?: LabAttendanceSheet;
} {
  const labSessions = getLabSessions();
  const attendanceSheets = getLabAttendanceSheets();
  const sem = student.semester || student.currentSemester || 5;
  const batch = student.batch || 'Batch A';

  let activeBatchSession: LabSession | null = null;
  let isMakeupAccess = false;

  if (targetLabSessionId) {
    const specific = labSessions.find((s) => s.id === targetLabSessionId);
    if (!specific) {
      return {
        allowed: false,
        reason: 'Target laboratory session was not found.',
        activeBatchSession: null,
      };
    }

    if (specific.isMakeup) {
      if (!specific.allowedStudentIds?.includes(student.id)) {
        return {
          allowed: false,
          reason: 'Access denied: this make-up laboratory session is not assigned to your USN.',
          activeBatchSession: null,
        };
      }
      if (specific.status !== 'ongoing') {
        return {
          allowed: false,
          reason: 'Make-up laboratory session is not currently active.',
          activeBatchSession: null,
        };
      }
      if (requestedExperimentId && requestedExperimentId !== specific.experimentId) {
        return {
          allowed: false,
          reason: 'Access denied: make-up laboratory session only authorizes its assigned experiment.',
          activeBatchSession: specific,
        };
      }
      activeBatchSession = specific;
      isMakeupAccess = true;
    } else {
      if (specific.semesterNumber !== sem || specific.batch !== batch) {
        return {
          allowed: false,
          reason: 'Access denied: this lab session belongs to another semester or batch.',
          activeBatchSession: null,
        };
      }
      if (
        specific.allowedStudentIds &&
        specific.allowedStudentIds.length > 0 &&
        !specific.allowedStudentIds.includes(student.id)
      ) {
        return {
          allowed: false,
          reason: 'Access denied: this laboratory program is assigned to specific selected students.',
          activeBatchSession: null,
        };
      }
      const regularAbsent = findStudentAbsentBlock({
        student,
        labSession: specific,
        experimentId: requestedExperimentId || specific.experimentId,
        attendanceSheets,
      });
      if (regularAbsent.blocked) {
        return {
          allowed: false,
          reason: regularAbsent.reason || ABSENT_LOCK_DENIAL_MESSAGE,
          activeBatchSession: specific,
          isAbsentBlocked: true,
          absentDetails: regularAbsent.sheet,
        };
      }
      if (specific.status !== 'ongoing') {
        return {
          allowed: false,
          reason: `Laboratory session "${specific.title}" is not currently active.`,
          activeBatchSession: null,
        };
      }
      activeBatchSession = specific;
    }
  } else {
    activeBatchSession =
      labSessions.find(
        (s) =>
          s.status === 'ongoing' &&
          !s.isMakeup &&
          s.semesterNumber === sem &&
          s.batch === batch &&
          (!s.allowedStudentIds ||
            s.allowedStudentIds.length === 0 ||
            s.allowedStudentIds.includes(student.id)) &&
          (!requestedExperimentId || s.experimentId === requestedExperimentId)
      ) || null;

    if (activeBatchSession) {
      const regularAbsent = findStudentAbsentBlock({
        student,
        labSession: activeBatchSession,
        experimentId: requestedExperimentId || activeBatchSession.experimentId,
        attendanceSheets,
      });
      if (regularAbsent.blocked) {
        const assignedMakeup = labSessions.find(
          (s) =>
            s.status === 'ongoing' &&
            s.isMakeup &&
            s.allowedStudentIds?.includes(student.id) &&
            s.experimentId === (requestedExperimentId || activeBatchSession!.experimentId)
        );
        if (assignedMakeup) {
          activeBatchSession = assignedMakeup;
          isMakeupAccess = true;
        } else {
          return {
            allowed: false,
            reason: regularAbsent.reason || ABSENT_LOCK_DENIAL_MESSAGE,
            activeBatchSession,
            isAbsentBlocked: true,
            absentDetails: regularAbsent.sheet,
          };
        }
      }
    } else {
      const makeup = labSessions.find(
        (s) =>
          s.status === 'ongoing' &&
          s.isMakeup &&
          s.allowedStudentIds?.includes(student.id) &&
          (!requestedExperimentId || s.experimentId === requestedExperimentId)
      );
      if (makeup) {
        activeBatchSession = makeup;
        isMakeupAccess = true;
      } else {
        const absentCheck = findStudentAbsentBlock({
          student,
          labSession: null,
          experimentId: requestedExperimentId,
          attendanceSheets,
        });
        if (absentCheck.blocked) {
          return {
            allowed: false,
            reason: absentCheck.reason || ABSENT_LOCK_DENIAL_MESSAGE,
            activeBatchSession: null,
            isAbsentBlocked: true,
            absentDetails: absentCheck.sheet,
          };
        }
      }
    }
  }

  if (!activeBatchSession) {
    return {
      allowed: false,
      reason: `No active laboratory session is currently running for Semester ${sem} (${batch}). Wait for your faculty in-charge to start the session.`,
      activeBatchSession: null,
    };
  }

  return {
    allowed: true,
    activeBatchSession,
    isMakeupAccess,
  };
}

function recordAbsentBlockedAttempt(params: {
  user: User;
  sheet?: LabAttendanceSheet;
  labSessionId?: string;
  experimentId?: string;
  language?: SupportedLanguage;
  codeLength?: number;
  reason?: string;
}) {
  const { user, sheet, labSessionId, experimentId, language, codeLength, reason } = params;
  const blockedLog: StudentExecutionLog = {
    id: `exlog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    studentId: user.id,
    studentName: user.name,
    usn: user.usn || '',
    semesterNumber: user.semester || sheet?.semesterNumber || 5,
    batch: user.batch || sheet?.batch || 'Batch A',
    labSessionId: sheet?.labSessionId || labSessionId || '',
    experimentId: sheet?.experimentId || experimentId || '',
    experimentNumber: sheet?.experimentNumber || 1,
    experimentTitle: sheet?.experimentTitle || 'Locked Lab Session',
    actionType: 'blocked_absent',
    language: language || 'python',
    timestamp: new Date().toISOString(),
    success: false,
    details: reason || ABSENT_LOCK_DENIAL_MESSAGE,
    codeLength,
    verdict: 'Blocked (Marked Absent)',
  };
  insertStudentExecutionLog(blockedLog);
  addSystemActivity(
    user,
    'Access Denied (Marked Absent)',
    reason || ABSENT_LOCK_DENIAL_MESSAGE,
    'warning'
  );
}

function getOrCreateStudentLabSession(student: User, labSession: LabSession): StudentLabSession {
  const all = getStudentLabSessions();
  const existing = all.find(
    (s) => s.studentId === student.id && s.labSessionId === labSession.id
  );
  if (existing) return existing;

  const exp = getExperimentById(labSession.experimentId);
  const nowIso = new Date().toISOString();
  const durationMinutes = labSession.durationMinutes || 120;
  const created: StudentLabSession = {
    id: `sls-${labSession.id}-${student.id}`,
    studentId: student.id,
    studentName: student.name,
    usn: student.usn || '',
    semesterNumber: student.semester || labSession.semesterNumber,
    batch: student.batch || labSession.batch,
    labSessionId: labSession.id,
    experimentName: labSession.experimentName,
    subjectName: labSession.subjectName,
    programmingLanguage: labSession.programmingLanguage,
    sessionStartTime: nowIso,
    loginTime: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    totalDurationSeconds: 0,
    activeTimeSeconds: 0,
    idleTimeSeconds: 0,
    compilationAttempts: 0,
    successfulCompilations: 0,
    failedCompilations: 0,
    programExecutions: 0,
    executionErrors: 0,
    clipboardViolationCount: 0,
    lastInteractionTime: nowIso,
    status: 'active',
    activityStatus: 'Viewing',
    sessionDurationMinutes: durationMinutes,
    remainingSeconds: durationMinutes * 60,
    testCasesPassed: 0,
    totalTestCases: exp?.testCases.length || 3,
    submissionCount: 0,
    assignmentStatus: 'In Progress',
    currentCode: exp?.starterCode || '# Write your code here\n',
    isSimulated: false,
  };
  upsertStudentLabSession(created);
  return created;
}

function buildBootstrapPayload(user: User) {
  const allUsers = getAllUsersSanitized();
  const academicSchemes = getAcademicSchemes();
  const activeScheme = getActiveAcademicScheme();
  const semesters = getSemesters();
  const batches = getBatches();
  const subjects = getSubjects();
  const experiments = getExperiments();
  const labSessions = getLabSessions();
  const schedules = getSchedules();
  const defaultMakeupPenalty = getDefaultMakeupPenaltySetting();
  const conductionCriteria = getConductionCriteriaSetting();

  if (user.role === 'student') {
    const myStudentSessions = getStudentLabSessions().filter((s) => s.studentId === user.id);
    const mySubmissions = getSubmissions().filter((s) => s.studentId === user.id);
    const myAttempts = getQuizAttempts().filter((a) => a.studentId === user.id);

    const quizzes = getQuizzes().map((q) => {
      const myQuizAttempts = myAttempts.filter((a) => a.quizId === q.id);
      return sanitizeQuizForStudent(q, myQuizAttempts);
    });

    const myEvaluations = getExperimentEvaluations().filter((e) => e.studentId === user.id);
    const myPermissions = getAuthorizedAbsenceRequests().filter((r) => r.studentId === user.id);
    const myMakeupRequests = getMakeupRequests().filter((r) => r.studentId === user.id);
    const myPasteLogs = getPasteActivityLogs().filter((l) => l.studentId === user.id);
    const myCompLogs = getCompilationActivityLogs().filter((l) => l.studentId === user.id);
    const myExecLogs = getStudentExecutionLogs().filter((l) => l.studentId === user.id);
    const myAlerts = getIntegrityAlerts().filter((a) => a.studentId === user.id);
    const myClipboard = getClipboardEvents().filter((c) => c.studentId === user.id);
    const myLogs = getActivityLogs().filter((l) => l.userId === user.id);
    const myNotifs = getStudentNotifications().filter(
      (n) => !n.studentId || n.studentId === user.id
    );

    const sem = user.semester || user.currentSemester || 5;
    const batch = user.batch || 'Batch A';
    const allAttendanceSheets = getLabAttendanceSheets();
    const myAttendanceSheets = allAttendanceSheets
      .filter((s) => s.semesterNumber === sem && s.batch === batch)
      .map((s) => ({
        ...s,
        entries: s.entries.filter((e) => e.studentId === user.id),
      }));

    // Strict backend content lock: redact lab question, starter code, test cases & regular saved code
    // whenever a student is marked ABSENT in a locked attendance sheet and has no ongoing approved make-up lab.
    const ongoingMakeupExpIds = new Set(
      labSessions
        .filter(
          (ls) =>
            ls.isMakeup &&
            ls.status === 'ongoing' &&
            ls.allowedStudentIds?.includes(user.id)
        )
        .map((ls) => ls.experimentId)
    );
    const lockedAbsentRegularSessionIds = new Set<string>();
    const lockedAbsentExpIds = new Set<string>();
    for (const ls of labSessions) {
      if (ls.isMakeup) continue;
      if (ls.semesterNumber !== sem || ls.batch !== batch) continue;
      const absBlock = findStudentAbsentBlock({
        student: user,
        labSession: ls,
        experimentId: ls.experimentId,
        attendanceSheets: allAttendanceSheets,
      });
      if (absBlock.blocked) {
        lockedAbsentRegularSessionIds.add(ls.id);
        if (!ongoingMakeupExpIds.has(ls.experimentId)) {
          lockedAbsentExpIds.add(ls.experimentId);
        }
      }
    }

    const sanitizedExperiments = experiments.map((exp) =>
      lockedAbsentExpIds.has(exp.id)
        ? {
            ...exp,
            description: ABSENT_LOCK_DENIAL_MESSAGE,
            problemStatement: ABSENT_LOCK_DENIAL_MESSAGE,
            inputFormat: 'Locked (Marked Absent)',
            outputFormat: 'Locked (Marked Absent)',
            constraints: [],
            starterCode: '',
            testCases: [],
          }
        : exp
    );

    const sanitizedLabSessions = labSessions.map((ls) =>
      lockedAbsentRegularSessionIds.has(ls.id)
        ? {
            ...ls,
            instructions: ABSENT_LOCK_DENIAL_MESSAGE,
          }
        : ls
    );

    const sanitizedStudentSessions = myStudentSessions.map((sls) =>
      lockedAbsentRegularSessionIds.has(sls.labSessionId)
        ? {
            ...sls,
            currentCode: '',
            draftsByExperiment: undefined,
          }
        : sls
    );

    const scopedUsers = allUsers.map((u) =>
      u.id === user.id || u.role !== 'student'
        ? u
        : { ...u, email: '' }
    );

    return {
      user,
      users: scopedUsers,
      academicSchemes,
      activeScheme,
      semesters,
      batches,
      subjects,
      experiments: sanitizedExperiments,
      labSessions: sanitizedLabSessions,
      studentLabSessions: sanitizedStudentSessions,
      clipboardEvents: myClipboard,
      activityLogs: myLogs,
      submissions: mySubmissions,
      integrityAlerts: myAlerts,
      studentNotifications: myNotifs,
      facultyNotifications: [],
      quizzes,
      quizAttempts: myAttempts,
      makeupRequests: myMakeupRequests,
      experimentEvaluations: myEvaluations,
      authorizedAbsenceRequests: myPermissions,
      pasteActivityLogs: myPasteLogs,
      compilationActivityLogs: myCompLogs,
      defaultMakeupPenalty,
      conductionCriteria,
      labAttendanceSheets: myAttendanceSheets,
      studentExecutionLogs: myExecLogs,
      schedules,
      quizVivaMarks: getScopedQuizVivaMarksForUser(user),
      studentLabHistory: getScopedLabHistoryForUser(user),
      vivaConfigs: getCohortVivaConfigs().filter(
        (c) => c.semesterNumber === stuSem && c.batch === stuBatch
      ),
    };
  }

  return {
    user,
    users: allUsers,
    academicSchemes,
    activeScheme,
    semesters,
    batches,
    subjects,
    experiments,
    labSessions,
    studentLabSessions: getStudentLabSessions(),
    clipboardEvents: getClipboardEvents(),
    activityLogs: getActivityLogs(),
    submissions: getSubmissions(),
    integrityAlerts: getIntegrityAlerts(),
    studentNotifications: getStudentNotifications(),
    facultyNotifications: getFacultyNotifications(),
    quizzes: getQuizzes().map((q) => ({
      ...q,
      questionBankCount: getEligibleBankQuestions(q).length,
      questionsPerStudent: getEffectiveQuestionsPerStudent(q),
    })),
    quizAttempts: getQuizAttempts(),
    makeupRequests: getMakeupRequests(),
    experimentEvaluations: getExperimentEvaluations(),
    authorizedAbsenceRequests: getAuthorizedAbsenceRequests(),
    pasteActivityLogs: getPasteActivityLogs(),
    compilationActivityLogs: getCompilationActivityLogs(),
    defaultMakeupPenalty,
    conductionCriteria,
    labAttendanceSheets: getLabAttendanceSheets(),
    studentExecutionLogs: getStudentExecutionLogs(),
    schedules,
    quizVivaMarks: getScopedQuizVivaMarksForUser(user),
    studentLabHistory: getScopedLabHistoryForUser(user),
    vivaConfigs: getCohortVivaConfigs(),
  };
}

async function createAppServer() {
  ensureOngoingSessionsSyncedToLabHistory();
  ensureQuizMediaDir();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '20mb' }));
  app.use('/api', attachUser);
  app.use('/api', csrfGuard);

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin: true,
      credentials: true,
    },
  });

  const userSocketsMap = new Map<string, Set<string>>();

  const getConnectedStudentIdSet = (): Set<string> => {
    const out = new Set<string>();
    for (const [uid, sockSet] of userSocketsMap.entries()) {
      if (sockSet.size > 0) {
        out.add(uid);
      }
    }
    return out;
  };

  const emitQuizMonitorUpdate = (quizId: string) => {
    const quiz = getQuizById(quizId);
    if (!quiz) return;
    const summary = buildQuizLiveMonitorSummary({
      quiz,
      allUsers: getAllUsersSanitized(),
      attemptsForQuiz: getQuizAttemptsByQuiz(quizId),
      connectedStudentIds: getConnectedStudentIdSet(),
    });
    io.to(`quiz_monitor:${quizId}`).emit('quiz:monitor_update', summary);
    io.to('role:teacher').to('role:admin').emit('quiz:monitor_update', summary);
  };

  const emitQuizEventToCohort = (quiz: Quiz, eventName: string, payload: unknown) => {
    const sem = quiz.semesterNumber;
    if (quiz.batch === 'All Batches') {
      io.to(`cohort_sem:${sem}`).emit(eventName, payload);
    } else {
      io.to(`cohort:${sem}:${quiz.batch}`).emit(eventName, payload);
    }
    io.to('role:teacher').to('role:admin').emit(eventName, payload);
  };

  const finalizeQuizAttemptServer = (params: {
    quiz: Quiz;
    attempt: QuizAttempt;
    student: User;
    isAuto?: boolean;
    reason?: string;
    overrideAnswers?: Record<string, number>;
    submittedAtIso?: string;
  }): {
    attempt: QuizAttempt;
    quizVivaMark?: QuizVivaMarkRecord;
    experimentEvaluation: ExperimentEvaluationRecord | null;
  } => {
    const { quiz, attempt, student, isAuto, reason, overrideAnswers, submittedAtIso } = params;

    if (
      attempt.status === 'submitted' ||
      attempt.status === 'auto_submitted' ||
      attempt.status === 'expired'
    ) {
      return {
        attempt,
        experimentEvaluation: quiz.experimentId
          ? getExperimentEvaluationById(makeEvaluationId(student.id, quiz.experimentId))
          : null,
      };
    }

    const nowIso = submittedAtIso || new Date().toISOString();
    const mergedAnswers = overrideAnswers
      ? { ...(attempt.answers || {}), ...overrideAnswers }
      : attempt.answers || {};

    const attemptWithAnswers: QuizAttempt = {
      ...attempt,
      answers: mergedAnswers,
    };

    const grade = gradeQuizAttempt(quiz, attemptWithAnswers);
    const startMs = attempt.startedAt ? Date.parse(attempt.startedAt) : Date.now() - 60_000;
    const elapsedMinutes = Math.max(
      1,
      Math.round((Date.parse(nowIso) - (Number.isFinite(startMs) ? startMs : Date.now())) / 60_000)
    );

    const finalizedAttempt: QuizAttempt = {
      ...attemptWithAnswers,
      status: isAuto ? 'auto_submitted' : 'submitted',
      score: grade.score,
      totalMarks: grade.maxScore,
      negativeDeductions: grade.negativeDeductions,
      submittedAt: nowIso,
      timeTakenMinutes: elapsedMinutes,
      autoSubmittedReason: isAuto ? reason || 'Time expired or ended by faculty' : undefined,
    };

    upsertQuizAttempt(finalizedAttempt);

    for (const qRes of grade.perQuestionResults) {
      upsertQuizResponseRecord({
        id: `qresp-${finalizedAttempt.id}-${qRes.questionId}`,
        attemptId: finalizedAttempt.id,
        quizId: quiz.id,
        studentId: student.id,
        questionId: qRes.questionId,
        selectedDisplayIndex: qRes.displayIndex,
        selectedCanonicalIndex: qRes.canonicalIndex,
        isCorrect: qRes.isCorrect,
        marksAwarded: qRes.marksAwarded,
        updatedAt: nowIso,
      });
    }

    upsertQuizResultRecord({
      id: `qres-${finalizedAttempt.id}`,
      attemptId: finalizedAttempt.id,
      quizId: quiz.id,
      studentId: student.id,
      studentName: student.name,
      usn: student.usn || '',
      semesterNumber: student.semester || student.currentSemester || quiz.semesterNumber,
      batch: student.batch || 'Batch A',
      score: grade.score,
      maxScore: grade.maxScore,
      correctCount: grade.correctCount,
      wrongCount: grade.wrongCount,
      unansweredCount: grade.unansweredCount,
      negativeDeductions: grade.negativeDeductions,
      released: Boolean(quiz.resultsReleased),
      gradedAt: nowIso,
    });

    const quizVivaMark = syncQuizAttemptToQuizVivaMarks({
      student,
      quiz,
      attempt: finalizedAttempt,
    });

    const studentSem = student.semester || student.currentSemester || quiz.semesterNumber;
    const studentBatch = (student.batch || 'Batch A') as BatchName;
    const quizSubject = resolveSubjectForQuiz(quiz);
    const matchingVivaConfigs = getCohortVivaConfigs().filter(
      (cfg) =>
        cfg.semesterNumber === studentSem &&
        cfg.batch === studentBatch &&
        cfg.subjectId === quizSubject.id &&
        cfg.method === 'quiz' &&
        cfg.linkedQuizId === quiz.id
    );

    const targetExperimentIds = new Set<string>();
    if (quiz.experimentId) targetExperimentIds.add(quiz.experimentId);
    for (const cfg of matchingVivaConfigs) {
      if (cfg.experimentId) targetExperimentIds.add(cfg.experimentId);
    }

    let updatedEval: ExperimentEvaluationRecord | null = null;
    const assessmentKind: 'viva' | 'quiz' = quiz.assessmentType === 'viva' ? 'viva' : 'quiz';

    for (const targetExpId of targetExperimentIds) {
      const exp = getExperimentById(targetExpId);
      if (!exp) continue;
      const baseEval = ensureEvaluationRecord(student, exp);
      const maxVQ = baseEval.appliedMarksDistribution?.vivaQuizMax || 10;
      const convertedViva = calculateVivaMarksOutOf10(grade.score, grade.maxScore, maxVQ);
      const cohortCfg = getCohortVivaConfigForCohort(studentSem, studentBatch, exp.subjectId, exp.id);
      const isLinkedQuizViva =
        (cohortCfg?.method === 'quiz' && cohortCfg.linkedQuizId === quiz.id) ||
        baseEval.vivaAssessmentMethod === 'quiz' ||
        (!cohortCfg && (assessmentKind === 'viva' || baseEval.selectedActivityType !== 'viva'));

      if (cohortCfg?.method === 'oral' || baseEval.vivaAssessmentMethod === 'oral') {
        // Strictly mutually exclusive: Oral Viva is active; never overwrite oral vivaMarks with quiz marks.
        continue;
      }

      if (isLinkedQuizViva) {
        const auditEntry = makeVivaAuditEntry({
          actorName: student.name,
          actorRole: 'student',
          method: 'quiz',
          action: 'Quiz-Based Viva Auto-Evaluated',
          previousValue: `${baseEval.vivaMarks}/${maxVQ} (${baseEval.vivaStatus || 'Pending'})`,
          newValue: `${convertedViva}/${maxVQ}`,
          linkedQuizId: quiz.id,
          linkedQuizTitle: quiz.title,
          quizRawScore: roundTo2(grade.score),
          quizRawMax: grade.maxScore,
          notes: `Submitted quiz "${quiz.title}" (${grade.score}/${grade.maxScore} -> ${convertedViva}/${maxVQ} Viva)`,
        });
        updatedEval = recalculateEvaluationRecord({
          ...baseEval,
          selectedActivityType: 'quiz',
          vivaAssessmentMethod: 'quiz',
          linkedVivaQuizId: quiz.id,
          linkedVivaQuizTitle: quiz.title,
          vivaStatus: 'Evaluated',
          vivaSourceQuizScore: roundTo2(grade.score),
          vivaSourceQuizMax: grade.maxScore,
          vivaMarks: convertedViva,
          quizMarks: convertedViva,
          vivaAuditHistory: [...(baseEval.vivaAuditHistory || []), auditEntry].slice(-25),
          lastUpdatedAt: finalizedAttempt.submittedAt,
          auditTrail: appendAuditEntry(
            baseEval,
            student.name,
            'student',
            'Quiz-Based Viva (Auto-Evaluated)',
            `${baseEval.vivaMarks}/${maxVQ}`,
            `${convertedViva}/${maxVQ}`,
            `Completed quiz "${quiz.title}" (${grade.score}/${grade.maxScore} -> ${convertedViva}/${maxVQ})`
          ),
        });
        upsertExperimentEvaluationRecord(updatedEval);
        syncEvaluationMarksToDailyReports(student.id, exp.id);
        syncLabHistoryFromEvaluation(student.id, exp.id);
      }
    }

    io.to(`user:${student.id}`).to('role:teacher').to('role:admin').emit('viva:marks_updated', {
      studentId: student.id,
      quizId: quiz.id,
      quizVivaMark,
      experimentEvaluation: updatedEval,
    });

    addSystemActivity(
      student,
      assessmentKind === 'viva' ? 'Completed Viva Assessment' : isAuto ? 'Quiz Auto-Submitted' : 'Completed Quiz',
      `${quiz.title}: ${grade.score}/${grade.maxScore}${isAuto && reason ? ` (${reason})` : ''}`,
      'success'
    );

    return {
      attempt: finalizedAttempt,
      quizVivaMark,
      experimentEvaluation: updatedEval,
    };
  };

  const startQuizServer = (quiz: Quiz, actor: User): Quiz => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const durationMin = Math.max(1, Number(quiz.durationMinutes || 15));
    const expiresAtIso = new Date(nowMs + durationMin * 60_000).toISOString();

    const updated: Quiz = {
      ...quiz,
      status: 'live',
      startedAt: nowIso,
      expiresAt: expiresAtIso,
      endedAt: undefined,
    };
    upsertQuiz(updated);

    // Create real-time notification records for eligible students
    const eligibleStudents = getAllUsersSanitized().filter((u) =>
      isStudentEligibleForQuiz(u, updated)
    );
    for (const st of eligibleStudents) {
      upsertStudentNotification({
        id: `snotif-quiz-start-${updated.id}-${st.id}`,
        studentId: st.id,
        title: `Live Quiz Started: ${updated.title}`,
        description: `${actor.name} started "${updated.title}" (${updated.subjectCode}). Duration: ${durationMin} mins · ${getEffectiveQuestionsPerStudent(updated)} questions assigned per student.`,
        category: 'assignment',
        subCategory: 'Live Quiz Started',
        timestamp: nowIso,
        isRead: false,
        priority: 'urgent',
        assignmentName: updated.title,
      });
    }

    addSystemActivity(
      actor,
      'Started Live Quiz',
      `${updated.title} (${updated.subjectCode}, Sem ${updated.semesterNumber} ${updated.batch}) · ${durationMin}m`,
      'success'
    );

    emitQuizEventToCohort(updated, 'quiz:started', {
      quizId: updated.id,
      status: updated.status,
      startedAt: updated.startedAt,
      expiresAt: updated.expiresAt,
      durationMinutes: updated.durationMinutes,
      serverNow: nowIso,
      remainingSeconds: computeQuizRemainingSeconds(updated),
      quizTitle: updated.title,
      subjectCode: updated.subjectCode,
      semesterNumber: updated.semesterNumber,
      batch: updated.batch,
    });
    emitQuizMonitorUpdate(updated.id);

    return updated;
  };

  const endQuizServer = (quiz: Quiz, actor: User | null, reason = 'Ended by faculty'): Quiz => {
    const nowIso = new Date().toISOString();
    const updated: Quiz = {
      ...quiz,
      status: 'completed',
      endedAt: nowIso,
    };
    upsertQuiz(updated);

    const openAttempts = getQuizAttemptsByQuiz(updated.id).filter(
      (a) => a.status === 'started' || a.status === 'in_progress' || a.status === 'disconnected'
    );
    for (const att of openAttempts) {
      const storedStudent = getUserByIdStored(att.studentId);
      const studentObj: User = storedStudent
        ? sanitizeUser(storedStudent)
        : {
            id: att.studentId,
            name: att.studentName,
            email: '',
            role: 'student',
            department: 'Information Science & Engineering',
            createdAt: nowIso,
            usn: att.usn,
            semester: att.semesterNumber,
            currentSemester: att.semesterNumber,
            batch: att.batch,
          };
      const outcome = finalizeQuizAttemptServer({
        quiz: updated,
        attempt: att,
        student: studentObj,
        isAuto: true,
        reason,
        submittedAtIso: nowIso,
      });
      io.to(`user:${att.studentId}`).emit('quiz:attempt_auto_submitted', {
        quizId: updated.id,
        attempt: outcome.attempt,
        reason,
      });
    }

    if (actor) {
      addSystemActivity(
        actor,
        'Ended Live Quiz',
        `${updated.title}: auto-submitted ${openAttempts.length} active attempt(s).`,
        'info'
      );
    }

    emitQuizEventToCohort(updated, 'quiz:ended', {
      quizId: updated.id,
      status: updated.status,
      endedAt: nowIso,
      reason,
      resultsReleased: Boolean(updated.resultsReleased),
    });
    emitQuizMonitorUpdate(updated.id);

    return updated;
  };

  // Socket.IO authentication & real-time presence tracking
  io.use((socket, next) => {
    const authToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : '';
    const authHeader = String(socket.handshake.headers?.authorization || '');
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const cookies = parseCookies(
      typeof socket.handshake.headers?.cookie === 'string'
        ? socket.handshake.headers.cookie
        : undefined
    );
    const cookieVal = cookies[SESSION_COOKIE_NAME];

    for (const candidate of [authToken, bearer, cookieVal]) {
      if (!candidate) continue;
      const rawToken = verifySignedToken(candidate);
      if (rawToken) {
        const user = findAuthSessionUser(rawToken);
        if (user) {
          socket.data.user = user;
          return next();
        }
      }
    }
    return next(new Error('Unauthorized socket connection'));
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as User | undefined;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    let setForUser = userSocketsMap.get(user.id);
    if (!setForUser) {
      setForUser = new Set();
      userSocketsMap.set(user.id, setForUser);
    }
    setForUser.add(socket.id);

    socket.join(`user:${user.id}`);
    socket.join(`role:${user.role}`);
    if (user.role === 'student') {
      const sem = user.semester || user.currentSemester || 5;
      const batch = user.batch || 'Batch A';
      socket.join(`cohort_sem:${sem}`);
      socket.join(`cohort:${sem}:${batch}`);

      // Restore connected status on any open attempts for this student
      const activeStudentAttempts = getQuizAttempts().filter(
        (a) =>
          a.studentId === user.id &&
          (a.status === 'started' || a.status === 'in_progress' || a.status === 'disconnected')
      );
      const nowIso = new Date().toISOString();
      for (const att of activeStudentAttempts) {
        const nextStatus = Object.keys(att.answers || {}).length > 0 ? 'in_progress' : 'started';
        upsertQuizAttempt({
          ...att,
          status: nextStatus,
          connectionStatus: 'connected',
          lastHeartbeatAt: nowIso,
        });
        emitQuizMonitorUpdate(att.quizId);
      }

      // Also notify live monitor for any waiting quizzes eligible for this student
      for (const q of getQuizzes()) {
        if ((isQuizWaitingStatus(q.status) || isQuizLiveStatus(q.status)) && isStudentEligibleForQuiz(user, q)) {
          emitQuizMonitorUpdate(q.id);
        }
      }
    }

    socket.on('quiz:join_monitor', (quizId: string) => {
      if (user.role === 'teacher' || user.role === 'admin') {
        socket.join(`quiz_monitor:${quizId}`);
        emitQuizMonitorUpdate(quizId);
      }
    });

    socket.on('quiz:heartbeat', (payload: { quizId?: string; attemptId?: string }) => {
      if (!payload?.attemptId || user.role !== 'student') return;
      const att = getQuizAttemptById(payload.attemptId);
      if (!att || att.studentId !== user.id) return;
      if (att.status === 'submitted' || att.status === 'auto_submitted' || att.status === 'expired') {
        return;
      }
      upsertQuizAttempt({
        ...att,
        connectionStatus: 'connected',
        status: Object.keys(att.answers || {}).length > 0 ? 'in_progress' : 'started',
        lastHeartbeatAt: new Date().toISOString(),
      });
    });

    socket.on('disconnect', () => {
      const currentSet = userSocketsMap.get(user.id);
      if (currentSet) {
        currentSet.delete(socket.id);
        if (currentSet.size === 0) {
          userSocketsMap.delete(user.id);
        }
      }

      if (user.role === 'student' && (!currentSet || currentSet.size === 0)) {
        const openAttempts = getQuizAttempts().filter(
          (a) =>
            a.studentId === user.id &&
            (a.status === 'started' || a.status === 'in_progress')
        );
        for (const att of openAttempts) {
          upsertQuizAttempt({
            ...att,
            status: 'disconnected',
            connectionStatus: 'disconnected',
          });
          emitQuizMonitorUpdate(att.quizId);
        }
        for (const q of getQuizzes()) {
          if ((isQuizWaitingStatus(q.status) || isQuizLiveStatus(q.status)) && isStudentEligibleForQuiz(user, q)) {
            emitQuizMonitorUpdate(q.id);
          }
        }
      }
    });
  });

  // Authoritative server-side timer enforcement sweeper
  const quizSweeperInterval = setInterval(() => {
    const nowMs = Date.now();
    for (const q of getQuizzes()) {
      if (!isQuizLiveStatus(q.status)) continue;
      if (q.expiresAt) {
        const expMs = Date.parse(q.expiresAt);
        if (Number.isFinite(expMs) && nowMs >= expMs) {
          endQuizServer(q, null, 'Quiz timer expired (server auto-submit)');
          continue;
        }
      }
      // Also check per-attempt expiry if applicable
      const attempts = getQuizAttemptsByQuiz(q.id);
      for (const att of attempts) {
        if (
          (att.status === 'started' || att.status === 'in_progress' || att.status === 'disconnected') &&
          att.expiresAt
        ) {
          const attExpMs = Date.parse(att.expiresAt);
          if (Number.isFinite(attExpMs) && nowMs >= attExpMs) {
            const stored = getUserByIdStored(att.studentId);
            const stu: User = stored
              ? sanitizeUser(stored)
              : {
                  id: att.studentId,
                  name: att.studentName,
                  email: '',
                  role: 'student',
                  department: 'Information Science & Engineering',
                  createdAt: new Date().toISOString(),
                  usn: att.usn,
                  semester: att.semesterNumber,
                  currentSemester: att.semesterNumber,
                  batch: att.batch,
                };
            const outcome = finalizeQuizAttemptServer({
              quiz: q,
              attempt: att,
              student: stu,
              isAuto: true,
              reason: 'Attempt timer expired',
            });
            io.to(`user:${att.studentId}`).emit('quiz:attempt_auto_submitted', {
              quizId: q.id,
              attempt: outcome.attempt,
              reason: 'Attempt timer expired',
            });
            emitQuizMonitorUpdate(q.id);
          }
        }
      }
    }
  }, 2000);
  quizSweeperInterval.unref?.();

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'smartlab-server' });
  });

  // --- Auth Directory & Session Routes ---
  app.get('/api/auth/directory', (_req, res) => {
    const allUsers = getAllUsersSanitized();
    const teachers = allUsers
      .filter((u) => u.role === 'teacher')
      .map((t) => ({
        id: t.id,
        name: t.name,
        email: t.email,
        role: t.role,
        avatar: t.avatar,
        employeeCode: t.employeeCode,
        designation: t.designation,
        department: t.department,
        labRoom: t.labRoom,
        specialization: t.specialization,
        assignedBatches: t.assignedBatches || [],
        canAccessDailyReports: t.canAccessDailyReports !== false,
        createdAt: t.createdAt,
      }));
    const students = allUsers
      .filter((u) => u.role === 'student')
      .map((s) => ({
        id: s.id,
        name: s.name,
        usn: s.usn,
        role: s.role,
        semester: s.semester || s.currentSemester || 5,
        batch: s.batch || 'Batch A',
        department: s.department,
        createdAt: s.createdAt,
      }));
    res.json({
      teachers,
      students,
      subjects: getSubjects(),
      semesters: getSemesters(),
    });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    res.json({ user: req.user || null });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, role, password } = req.body as {
      identifier?: string;
      role?: UserRole;
      password?: string;
    };

    const cleanId = (identifier || '').trim();
    const rawPw = password || '';
    if (!cleanId || !rawPw || !role) {
      res.status(400).json({ error: 'Identifier, role, and password are required.' });
      return;
    }

    if (role === 'student') {
      const student = cleanId.includes('@')
        ? getUserByEmailStored(cleanId.toLowerCase())
        : getUserByUsnStored(cleanId.toUpperCase());
      if (!student || student.role !== 'student') {
        res.status(401).json({
          error: cleanId.includes('@')
            ? 'No student account found for this Gmail address. Please check your email or register.'
            : 'No student account found for this USN. Please check your USN or register.',
        });
        return;
      }
      if (!verifyPassword(rawPw, student.passwordHash)) {
        res.status(401).json({
          error: cleanId.includes('@')
            ? 'Incorrect password for this student account.'
            : 'Incorrect password for this USN.',
        });
        return;
      }
      const token = crypto.randomBytes(32).toString('hex');
      createAuthSession(student.id, token);
      setSessionCookie(req, res, token);
      const safeUser = sanitizeUser(student);
      const loginTs = new Date().toISOString();
      insertUserAuthEvent({
        id: `uae-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: safeUser.id,
        role: 'student',
        usn: safeUser.usn,
        eventType: 'login',
        eventDate: loginTs.split('T')[0],
        timestamp: loginTs,
      });
      recordStudentLoginOnDailyReports(safeUser, loginTs);
      addSystemActivity(
        safeUser,
        'Student Login',
        `Authenticated session started via USN ${safeUser.usn}`,
        'success'
      );
      res.json({
        user: safeUser,
        sessionToken: signToken(token),
        bootstrap: buildBootstrapPayload(safeUser),
      });
      return;
    }

    if (role === 'teacher' || role === 'admin') {
      const account =
        role === 'teacher' && !cleanId.includes('@')
          ? getUserByEmployeeCodeStored(cleanId.toUpperCase())
          : getUserByEmailStored(cleanId);
      if (!account || account.role !== role) {
        res.status(401).json({
          error: `No ${role === 'teacher' ? 'faculty' : 'administrator'} account found matching that ${
            role === 'teacher' && !cleanId.includes('@') ? 'Employee ID' : 'email'
          }.`,
        });
        return;
      }
      if (!verifyPassword(rawPw, account.passwordHash)) {
        res.status(401).json({ error: 'Incorrect password.' });
        return;
      }
      const token = crypto.randomBytes(32).toString('hex');
      createAuthSession(account.id, token);
      setSessionCookie(req, res, token);
      const safeUser = sanitizeUser(account);
      addSystemActivity(
        safeUser,
        role === 'teacher' ? 'Faculty Sign-In' : 'Admin Sign-In',
        `Authenticated ${role} session started for ${safeUser.email}`,
        'info'
      );
      res.json({
        user: safeUser,
        sessionToken: signToken(token),
        bootstrap: buildBootstrapPayload(safeUser),
      });
      return;
    }

    res.status(400).json({ error: 'Invalid role selected.' });
  });

  app.post('/api/auth/register', (req, res) => {
    const body = req.body as {
      name?: string;
      email?: string;
      password?: string;
      role?: string;
      usn?: string;
      semester?: number;
      batch?: BatchName;
      department?: string;
      employeeCode?: string;
      designation?: string;
      labRoom?: string;
      assignedBatches?: Array<{ semester: number; batch: BatchName; subjectId: string }>;
      autoSignIn?: boolean;
    };

    if (body.role !== 'student' && body.role !== 'teacher') {
      res.status(403).json({
        error: 'Self-registration is permitted only for Student and Faculty accounts.',
      });
      return;
    }

    const name = (body.name || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const department = (body.department || 'Information Science & Engineering').trim();

    if (!name || !email || password.length < 6) {
      res.status(400).json({
        error: 'Full name, valid Gmail address (example: name@gmail.com), and password (minimum 6 characters) are required.',
      });
      return;
    }

    if (!/^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(email)) {
      res.status(400).json({
        error: 'Please enter a valid Gmail address (example: name@gmail.com).',
      });
      return;
    }

    if (getUserByEmailStored(email)) {
      res.status(409).json({ error: 'An account with this Gmail address already exists.' });
      return;
    }

    if (body.role === 'student') {
      const usn = (body.usn || '').trim().toUpperCase();
      if (!usn || !/^[0-9][A-Z]{2}[0-9]{2}[A-Z]{2,3}[0-9]{3}$/.test(usn)) {
        res.status(400).json({ error: 'Valid VTU USN format is required (e.g. 4GW24IS010).' });
        return;
      }
      if (getUserByUsnStored(usn)) {
        res.status(409).json({ error: `USN ${usn} is already registered.` });
        return;
      }
      const sem = Number(body.semester) || 5;
      const batch: BatchName = body.batch || 'Batch A';
      const newUser: User = {
        id: `usr-student-${Date.now()}`,
        name,
        studentName: name,
        email,
        role: 'student',
        usn,
        admissionYear: 2024,
        currentSemester: sem,
        semester: sem,
        academicYear: '2026-2027',
        batch,
        department,
        createdAt: new Date().toISOString().split('T')[0],
      };
      const saved = insertUser(newUser, hashPassword(password));
      addSystemActivity(saved, 'Student Registered', `Enrolled ${saved.name} (${saved.usn})`, 'success');
      let signedSessionToken: string | undefined;
      if (body.autoSignIn !== false) {
        const token = crypto.randomBytes(32).toString('hex');
        createAuthSession(saved.id, token);
        setSessionCookie(req, res, token);
        signedSessionToken = signToken(token);
        const loginTs = new Date().toISOString();
        insertUserAuthEvent({
          id: `uae-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          userId: saved.id,
          role: 'student',
          usn: saved.usn,
          eventType: 'login',
          eventDate: loginTs.split('T')[0],
          timestamp: loginTs,
        });
        recordStudentLoginOnDailyReports(saved, loginTs);
      }
      res.status(201).json({
        success: true,
        user: saved,
        sessionToken: signedSessionToken,
        message: `Registered student ${saved.name} (${saved.usn}).`,
      });
      return;
    }

    const empCode = (body.employeeCode || `TCH-ISE-${Math.floor(100 + Math.random() * 899)}`).trim().toUpperCase();
    const newTeacher: User = {
      id: `usr-teacher-${Date.now()}`,
      name,
      email,
      role: 'teacher',
      employeeCode: empCode,
      designation: (body.designation || 'Assistant Professor').trim(),
      labRoom: (body.labRoom || 'ISE-LAB-01').trim(),
      department,
      assignedBatches: Array.isArray(body.assignedBatches) ? body.assignedBatches : [],
      createdAt: new Date().toISOString().split('T')[0],
    };
    const saved = insertUser(newTeacher, hashPassword(password));
    addSystemActivity(saved, 'Faculty Registered', `Added faculty ${saved.name} (${empCode})`, 'success');
    let signedSessionToken: string | undefined;
    if (body.autoSignIn !== false) {
      const token = crypto.randomBytes(32).toString('hex');
      createAuthSession(saved.id, token);
      setSessionCookie(req, res, token);
      signedSessionToken = signToken(token);
    }
    res.status(201).json({
      success: true,
      user: saved,
      sessionToken: signedSessionToken,
      message: `Registered faculty ${saved.name} (${empCode}).`,
    });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    if (req.user?.role === 'student') {
      const logoutTs = new Date().toISOString();
      insertUserAuthEvent({
        id: `uae-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        userId: req.user.id,
        role: 'student',
        usn: req.user.usn,
        eventType: 'logout',
        eventDate: logoutTs.split('T')[0],
        timestamp: logoutTs,
      });
      recordStudentLogoutOnDailyReports(req.user, logoutTs);
    }
    if (req.sessionToken) {
      deleteAuthSession(req.sessionToken);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // --- Bootstrap State ---
  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    res.json(buildBootstrapPayload(req.user!));
  });

  // --- Judge0 Connection Test ---
  app.post('/api/execute/test-judge0', requireAuth, async (req, res) => {
    try {
      const { baseUrl, apiKey } = req.body as { baseUrl?: string; apiKey?: string };
      const result = await testJudge0Connection({ baseUrl, apiKey, useJudge0: true });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to validate Judge0 URL.',
      });
    }
  });

  // --- Real Code Execution ---
  app.post('/api/execute', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { sourceCode, language, stdin, expectedOutput, labSessionId, experimentId, judge0Config } =
      req.body as {
        sourceCode?: string;
        language?: SupportedLanguage;
        stdin?: string;
        expectedOutput?: string;
        labSessionId?: string;
        experimentId?: string;
        judge0Config?: ServerJudge0Config;
      };

    if (!language || !['c', 'python', 'java'].includes(language)) {
      res.status(400).json({ error: 'Unsupported language. Choose c, python, or java.' });
      return;
    }

    let activeSession: LabSession | null = null;
    let studentSession: StudentLabSession | null = null;
    let targetExpId = experimentId;

    if (user.role === 'student') {
      const gate = checkStudentExecutionGate(user, labSessionId, experimentId);
      if (!gate.allowed) {
        if (gate.isAbsentBlocked && gate.absentDetails) {
          const blockedLog: StudentExecutionLog = {
            id: `exlog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            studentId: user.id,
            studentName: user.name,
            usn: user.usn || '',
            semesterNumber: user.semester || gate.absentDetails.semesterNumber,
            batch: user.batch || gate.absentDetails.batch,
            labSessionId: gate.absentDetails.labSessionId,
            experimentId: gate.absentDetails.experimentId,
            experimentNumber: gate.absentDetails.experimentNumber,
            experimentTitle: gate.absentDetails.experimentTitle,
            actionType: 'blocked_absent',
            language,
            timestamp: new Date().toISOString(),
            success: false,
            details: gate.reason || 'Blocked due to locked Absent attendance record.',
            codeLength: (sourceCode || '').length,
            verdict: 'Blocked (Marked Absent)',
          };
          insertStudentExecutionLog(blockedLog);
          addSystemActivity(
            user,
            'Execution Blocked (Marked Absent)',
            gate.reason || 'Absent student attempted code execution.',
            'warning'
          );
        }
        res.status(403).json({
          error: gate.reason || 'Execution is not allowed outside an active batch lab session.',
          isAbsentBlocked: Boolean(gate.isAbsentBlocked),
        });
        return;
      }
      activeSession = gate.activeBatchSession;
      if (activeSession) {
        targetExpId = targetExpId || activeSession.experimentId;
        studentSession = getOrCreateStudentLabSession(user, activeSession);
      }
    }

    try {
      const execRes = await executeCodeOnServer({
        sourceCode: sourceCode || '',
        language,
        stdin: stdin || '',
        expectedOutput,
        judge0Config,
      });

      if (execRes.httpStatus === 422 || execRes.httpStatus === 400) {
        res.status(execRes.httpStatus).json({
          error: execRes.stderr || execRes.status.description,
          execution: execRes,
        });
        return;
      }

      const isCompileError = execRes.status.id === 6;
      const isRuntimeOrWrongError = execRes.status.id !== 3 && execRes.status.id !== 4;
      const success = !isCompileError && !isRuntimeOrWrongError;
      const nowIso = new Date().toISOString();

      let updatedStudentSession: StudentLabSession | null = null;
      let updatedEval: ExperimentEvaluationRecord | null = null;
      let compLog: CompilationActivityLog | null = null;
      let execLog: StudentExecutionLog | null = null;

      if (user.role === 'student' && activeSession && studentSession) {
        const expDraftKey = targetExpId || activeSession.experimentId;
        const nextDrafts = {
          ...(studentSession.draftsByExperiment || {}),
          [expDraftKey]: {
            code: sourceCode || '',
            language,
            updatedAt: nowIso,
          },
        };
        updatedStudentSession = {
          ...studentSession,
          compilationAttempts: studentSession.compilationAttempts + 1,
          successfulCompilations: studentSession.successfulCompilations + (isCompileError ? 0 : 1),
          failedCompilations: studentSession.failedCompilations + (isCompileError ? 1 : 0),
          programExecutions: studentSession.programExecutions + 1,
          executionErrors: studentSession.executionErrors + (success ? 0 : 1),
          activityStatus: isCompileError ? 'Compiling' : 'Typing',
          lastInteractionTime: nowIso,
          currentCode:
            expDraftKey === activeSession.experimentId
              ? sourceCode || studentSession.currentCode
              : studentSession.currentCode,
          draftsByExperiment: nextDrafts,
        };
        upsertStudentLabSession(updatedStudentSession);

        const exp = targetExpId ? getExperimentById(targetExpId) : null;
        if (exp) {
          const baseEval = ensureEvaluationRecord(user, exp, activeSession.id, activeSession.startDate);
          const nextAttempts = baseEval.compilationAttempts + 1;
          updatedEval = recalculateEvaluationRecord({
            ...baseEval,
            compilationAttempts: nextAttempts,
            lastUpdatedAt: nowIso,
          });
          upsertExperimentEvaluationRecord(updatedEval);

          compLog = {
            id: `clog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            studentId: user.id,
            experimentId: exp.id,
            labSessionId: activeSession.id,
            timestamp: nowIso,
            language,
            actionType: 'run',
            success,
            errorSummary: execRes.stderr || execRes.compile_output || undefined,
          };
          insertCompilationActivityLog(compLog);

          execLog = {
            id: `exlog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            studentId: user.id,
            studentName: user.name,
            usn: user.usn || '',
            semesterNumber: user.semester || activeSession.semesterNumber,
            batch: user.batch || activeSession.batch,
            labSessionId: activeSession.id,
            experimentId: exp.id,
            experimentNumber: exp.experimentNumber,
            experimentTitle: exp.title,
            actionType: isCompileError ? 'compilation' : 'execution',
            language,
            timestamp: nowIso,
            success,
            details: success
              ? `Compiled & executed ${language.toUpperCase()} (${execRes.status.description})`
              : `${execRes.status.description}: ${(execRes.stderr || execRes.compile_output || '').slice(0, 120)}`,
            codeLength: (sourceCode || '').length,
            verdict: execRes.status.description,
          };
          insertStudentExecutionLog(execLog);

          const normStdin = (stdin || '').replace(/\r\n/g, '\n').trim();
          const primaryTc = exp.testCases?.[0];
          const primaryTcInput = (primaryTc?.input || '').replace(/\r\n/g, '\n').trim();
          const refExpected =
            expectedOutput !== undefined
              ? expectedOutput
              : primaryTc && (normStdin === primaryTcInput || (!normStdin && !primaryTcInput))
              ? primaryTc.expectedOutput
              : undefined;
          const normStdout = (execRes.stdout || '').replace(/\r\n/g, '\n').trim();
          const normExpected = (refExpected || '').replace(/\r\n/g, '\n').trim();
          const matchedExpected =
            !isCompileError &&
            !isRuntimeOrWrongError &&
            Boolean(normExpected) &&
            normStdout === normExpected;

          const runEntryStatus: DailyLabRunEntry['status'] = isCompileError
            ? 'Compilation Error'
            : execRes.status.id === 4
            ? 'Wrong Answer'
            : execRes.status.id === 5
            ? 'Time Limit Exceeded'
            : isRuntimeOrWrongError
            ? 'Runtime Error'
            : matchedExpected
            ? 'Accepted'
            : normExpected
            ? 'Wrong Answer'
            : 'Executed';

          const errDetail =
            execRes.compile_output ||
            execRes.stderr ||
            (runEntryStatus === 'Wrong Answer'
              ? `Output mismatch (got "${normStdout.slice(0, 80)}", expected "${normExpected.slice(0, 80)}")`
              : undefined);

          recordRunAttemptOnDailyReport({
            student: user,
            labSession: activeSession,
            experiment: exp,
            actionType: 'run',
            language,
            status: runEntryStatus,
            isCorrectOutput: matchedExpected,
            errorMessage: errDetail,
            executionTimeSeconds: Number(execRes.time || 0) || undefined,
            outputSnippet: normStdout,
            sourceCode,
          });
        }
      }

      res.json({
        execution: execRes,
        studentLabSession: updatedStudentSession,
        experimentEvaluation: updatedEval,
        compilationLog: compLog,
        executionLog: execLog,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Code execution failed.',
      });
    }
  });

  // --- Real Test Case Grading & Lab Program Submission ---
  app.post('/api/submit', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'student') {
      res.status(403).json({ error: 'Only students can submit practical lab evaluations.' });
      return;
    }

    const { code, language, labSessionId, experimentId, judge0Config } = req.body as {
      code?: string;
      language?: SupportedLanguage;
      labSessionId?: string;
      experimentId?: string;
      judge0Config?: ServerJudge0Config;
    };

    if (!code || !language || !['c', 'python', 'java'].includes(language)) {
      res.status(400).json({ error: 'Source code and valid language are required.' });
      return;
    }

    const gate = checkStudentExecutionGate(user, labSessionId, experimentId);
    if (!gate.allowed || !gate.activeBatchSession) {
      if (gate.isAbsentBlocked && gate.absentDetails) {
        const blockedLog: StudentExecutionLog = {
          id: `exlog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          studentId: user.id,
          studentName: user.name,
          usn: user.usn || '',
          semesterNumber: user.semester || gate.absentDetails.semesterNumber,
          batch: user.batch || gate.absentDetails.batch,
          labSessionId: gate.absentDetails.labSessionId,
          experimentId: gate.absentDetails.experimentId,
          experimentNumber: gate.absentDetails.experimentNumber,
          experimentTitle: gate.absentDetails.experimentTitle,
          actionType: 'blocked_absent',
          language,
          timestamp: new Date().toISOString(),
          success: false,
          details: gate.reason || 'Submission blocked due to locked Absent status.',
          codeLength: code.length,
          verdict: 'Blocked (Marked Absent)',
        };
        insertStudentExecutionLog(blockedLog);
      }
      res.status(403).json({
        error: gate.reason || 'Submission is blocked because no active lab session is open.',
        isAbsentBlocked: Boolean(gate.isAbsentBlocked),
      });
      return;
    }

    const activeSession = gate.activeBatchSession;
    const exp = getExperimentById(experimentId || activeSession.experimentId);
    if (!exp) {
      res.status(404).json({ error: 'Target experiment not found.' });
      return;
    }

    const suite = await runAllTestCasesOnServer({
      sourceCode: code,
      language,
      testCases: exp.testCases,
      judge0Config,
    });

    if (suite.runtimeUnavailableStatus) {
      res.status(suite.runtimeUnavailableStatus).json({
        error: suite.errorMessage || 'Selected runtime is unavailable.',
      });
      return;
    }

    const passedCount = suite.results.filter((r) => r.passed).length;
    const totalCount = Math.max(1, suite.results.length);
    const allPassed = passedCount === totalCount && !suite.hasCompilationError;

    const baseEval = ensureEvaluationRecord(user, exp, activeSession.id, activeSession.startDate);
    const resolvedScheme = resolveExperimentSchemePolicy(exp);
    const conductionCriteria = getConductionCriteriaSetting();
    const highSimilarityAlert = getIntegrityAlerts().some(
      (a) =>
        a.studentId === user.id &&
        a.labSessionId === activeSession.id &&
        a.similarityScore >= 80 &&
        a.status !== 'Dismissed False Positive'
    );

    const conductionReport = evaluateConductionSubmissionServer({
      code,
      language,
      experiment: exp,
      suiteResults: suite.results,
      hasCompilationError: suite.hasCompilationError,
      criteria: conductionCriteria,
      rubric5: baseEval.appliedRubric5 || resolvedScheme.rubric5,
      conductionMax:
        baseEval.appliedMarksDistribution?.conductionMax ||
        resolvedScheme.marksDistribution.conductionMax,
      pasteAttempts: baseEval.pasteAttempts,
      highSimilarityDetected: highSimilarityAlert,
    });
    const executionMarks = conductionReport.totalConductionMarks;
    const condMax =
      baseEval.appliedMarksDistribution?.conductionMax ||
      resolvedScheme.marksDistribution.conductionMax ||
      18;
    const totalMax =
      baseEval.appliedMarksDistribution?.totalMarks ||
      resolvedScheme.marksDistribution.totalMarks ||
      30;

    const verdictStatus: Submission['status'] = suite.hasCompilationError
      ? 'Compilation Error'
      : allPassed &&
        conductionReport.logicalCorrectnessStatus === 'Correct' &&
        conductionReport.codeCompletenessStatus === 'Complete'
      ? 'Accepted'
      : 'Wrong Answer';

    const scoreTotal = Math.round((executionMarks / condMax) * totalMax);
    const avgTime =
      suite.results.length > 0
        ? Math.round(
            (suite.results.reduce((s, r) => s + r.executionTime, 0) / suite.results.length) * 1000
          ) / 1000
        : 0.02;
    const maxMemory =
      suite.results.length > 0 ? Math.max(...suite.results.map((r) => r.memoryKb)) : 8192;

    const nowIso = new Date().toISOString();
    const studentSession = getOrCreateStudentLabSession(user, activeSession);

    const evaluationSummary =
      conductionReport.deductionReasons.length > 0
        ? `${passedCount}/${totalCount} tests passed (${verdictStatus}) · Conduction: ${executionMarks}/${condMax} · ${conductionReport.deductionReasons[0]}`
        : `${passedCount}/${totalCount} test cases passed (${verdictStatus}) · Complete & Verified (${executionMarks}/${condMax})`;

    const newSub: Submission = {
      id: `sub-${Date.now()}`,
      schemeId: baseEval.schemeId || resolvedScheme.scheme.id,
      schemeName: baseEval.schemeName || resolvedScheme.scheme.name,
      studentLabSessionId: studentSession.id,
      labSessionId: activeSession.id,
      experimentId: exp.id,
      studentId: user.id,
      studentName: user.name,
      usn: user.usn || '',
      semesterNumber: user.semester || activeSession.semesterNumber,
      batch: user.batch || activeSession.batch,
      experimentName: exp.title,
      programmingLanguage: language,
      code,
      status: verdictStatus,
      score: scoreTotal,
      maxScore: totalMax,
      executionTime: avgTime,
      memoryKb: maxMemory,
      submittedAt: nowIso,
      feedback: evaluationSummary,
      testCaseResults: suite.results,
      conductionReport,
      conductionDeductionReasons: conductionReport.deductionReasons,
    };
    insertSubmission(newSub);

    const aiEval = evaluateLabSubmissionServer({
      code,
      language,
      experimentTitle: exp.title,
      testCasesPassed: passedCount,
      totalTestCases: totalCount,
      activeTimeSeconds: studentSession.activeTimeSeconds,
      compilationAttempts: studentSession.compilationAttempts + 1,
      successfulCompilations:
        studentSession.successfulCompilations + (suite.hasCompilationError ? 0 : 1),
      clipboardViolations: studentSession.clipboardViolationCount,
      isSubmitted: true,
      submissionTimeRemainingMinutes: Math.floor(studentSession.remainingSeconds / 60),
    });

    const nextDraftsOnSubmit = {
      ...(studentSession.draftsByExperiment || {}),
      [exp.id]: {
        code,
        language,
        updatedAt: nowIso,
      },
    };
    const updatedStudentSession: StudentLabSession = {
      ...studentSession,
      currentCode:
        exp.id === activeSession.experimentId ? code : studentSession.currentCode,
      draftsByExperiment: nextDraftsOnSubmit,
      compilationAttempts: studentSession.compilationAttempts + 1,
      successfulCompilations:
        studentSession.successfulCompilations + (suite.hasCompilationError ? 0 : 1),
      failedCompilations: studentSession.failedCompilations + (suite.hasCompilationError ? 1 : 0),
      programExecutions: studentSession.programExecutions + 1,
      testCasesPassed: passedCount,
      totalTestCases: totalCount,
      submissionCount: studentSession.submissionCount + 1,
      assignmentStatus: 'Completed',
      status: 'completed',
      activityStatus: 'Submitted',
      score: scoreTotal,
      feedback: newSub.feedback,
      aiEvaluation: aiEval,
      lastInteractionTime: nowIso,
    };
    upsertStudentLabSession(updatedStudentSession);

    let updatedEval: ExperimentEvaluationRecord;
    if (
      activeSession.isMakeup ||
      baseEval.attendanceStatus === 'Make-up Lab Pending' ||
      baseEval.makeupStatus === 'Approved'
    ) {
      const completed = applyMakeupCompletionEvaluation(
        {
          ...baseEval,
          compilationAttempts: baseEval.compilationAttempts + 1,
          executionMarks,
          lastSubmittedCode: code,
          lastSubmissionId: newSub.id,
          conductionReport,
          rubricBreakdown5: conductionReport.rubricBreakdown5,
        },
        {
          completedDate: nowIso.split('T')[0],
          executionMarks,
          actorName: activeSession.teacherName || 'Faculty System',
          remarks: `Make-up lab submitted in ${activeSession.title} (${passedCount}/${totalCount} tests, Conduction ${executionMarks}/${condMax})`,
        }
      );
      updatedEval = completed;

      const matchingMakeup = getMakeupRequests().find(
        (m) =>
          m.studentId === user.id &&
          m.experimentId === exp.id &&
          (m.status === 'Approved' || m.status === 'Pending')
      );
      if (matchingMakeup) {
        upsertMakeupRequest({
          ...matchingMakeup,
          status: 'Completed',
          reviewedAt: nowIso,
        });
      }
    } else {
      const nextWithComp: ExperimentEvaluationRecord = {
        ...baseEval,
        compilationAttempts: baseEval.compilationAttempts + 1,
        executionMarks,
        lastSubmittedCode: code,
        lastSubmissionId: newSub.id,
        conductionReport,
        rubricBreakdown5: conductionReport.rubricBreakdown5,
        lastUpdatedAt: nowIso,
        auditTrail: appendAuditEntry(
          baseEval,
          user.name,
          'student',
          'Intelligent Conduction Evaluation',
          String(baseEval.executionMarks),
          String(executionMarks),
          `Compile: ${conductionReport.compilationStatus} | Logic: ${conductionReport.logicalCorrectnessStatus} | Completeness: ${conductionReport.codeCompletenessStatus} | Tests: ${passedCount}/${totalCount} (${executionMarks}/${condMax})`
        ),
      };
      updatedEval = recalculateEvaluationRecord(nextWithComp);
    }
    upsertExperimentEvaluationRecord(updatedEval);

    const compLog: CompilationActivityLog = {
      id: `clog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      studentId: user.id,
      experimentId: exp.id,
      labSessionId: activeSession.id,
      timestamp: nowIso,
      language,
      actionType: 'submit',
      success: verdictStatus === 'Accepted',
      errorSummary: suite.hasCompilationError ? 'Compilation Error on test suite' : undefined,
    };
    insertCompilationActivityLog(compLog);

    const execLog: StudentExecutionLog = {
      id: `exlog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      studentId: user.id,
      studentName: user.name,
      usn: user.usn || '',
      semesterNumber: user.semester || activeSession.semesterNumber,
      batch: user.batch || activeSession.batch,
      labSessionId: activeSession.id,
      experimentId: exp.id,
      experimentNumber: exp.experimentNumber,
      experimentTitle: exp.title,
      actionType: 'submission',
      language,
      timestamp: nowIso,
      success: verdictStatus === 'Accepted',
      details: evaluationSummary,
      codeLength: code.length,
      verdict: verdictStatus,
    };
    insertStudentExecutionLog(execLog);

    recordRunAttemptOnDailyReport({
      student: user,
      labSession: activeSession,
      experiment: exp,
      actionType: 'submit',
      language,
      status: verdictStatus,
      isCorrectOutput: verdictStatus === 'Accepted',
      errorMessage:
        verdictStatus !== 'Accepted'
          ? suite.results.find((r) => !r.passed)?.errorDetails || evaluationSummary
          : undefined,
      executionTimeSeconds: avgTime,
      testCasesPassed: passedCount,
      totalTestCases: totalCount,
      sourceCode: code,
    });

    syncLabHistoryOnSubmission({
      student: user,
      labSession: activeSession,
      marks: updatedEval.finalMarks ?? newSub.score,
      maxMarks: 30,
      completionTime: nowIso,
    });

    const facultyNotif: FacultyNotificationItem = {
      id: `fnot-${Date.now()}`,
      title: `Program Submitted: ${user.name}`,
      description: `${user.name} (${user.usn}) submitted ${exp.title} — ${passedCount}/${totalCount} tests passed · Conduction ${executionMarks}/${condMax} (${conductionReport.logicalCorrectnessStatus}).`,
      category: 'submission',
      timestamp: 'Just now',
      isRead: false,
      priority: 'normal',
      studentName: user.name,
      usn: user.usn,
      assignmentName: exp.title,
      teacherId: activeSession.teacherId,
      semesterNumber: activeSession.semesterNumber,
      batch: activeSession.batch,
    };
    upsertFacultyNotification(facultyNotif);

    addSystemActivity(
      user,
      'Submitted Lab Program',
      `Submitted ${exp.title} in ${language.toUpperCase()} — ${verdictStatus} (Conduction ${executionMarks}/${condMax})`,
      verdictStatus === 'Accepted' ? 'success' : 'warning'
    );

    res.json({
      submission: newSub,
      testCaseResults: suite.results,
      conductionReport,
      studentLabSession: updatedStudentSession,
      experimentEvaluation: updatedEval,
      facultyNotification: facultyNotif,
      compilationLog: compLog,
      executionLog: execLog,
    });
  });

  // --- Lab Session Lifecycle for Student Editor ---
  app.post('/api/lab/start', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const { labSessionId } = req.body as { labSessionId?: string };
    if (!labSessionId) {
      res.status(400).json({ error: 'labSessionId is required.' });
      return;
    }
    const ls = getLabSessionById(labSessionId);
    if (!ls) {
      res.status(404).json({ error: 'Lab session not found.' });
      return;
    }
    if (user.role === 'student') {
      const gate = checkStudentExecutionGate(user, labSessionId, ls.experimentId);
      if (!gate.allowed) {
        if (gate.isAbsentBlocked) {
          recordAbsentBlockedAttempt({
            user,
            sheet: gate.absentDetails,
            labSessionId: ls.id,
            experimentId: ls.experimentId,
            language: ls.programmingLanguage,
            reason: gate.reason,
          });
        }
        res.status(403).json({
          error: gate.reason || 'Access denied for this session.',
          isAbsentBlocked: Boolean(gate.isAbsentBlocked),
        });
        return;
      }
      const sls = getOrCreateStudentLabSession(user, ls);
      const exp = getExperimentById(ls.experimentId);
      const evaluation = exp ? ensureEvaluationRecord(user, exp, ls.id, ls.startDate) : null;
      ensureDailyReportOnLabStart(user, ls);
      syncLabHistoryOnStudentStart(user, ls);
      addSystemActivity(user, 'Entered Lab Workspace', `Opened ${ls.title}`, 'info');
      res.json({ studentLabSession: sls, experimentEvaluation: evaluation });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/lab/interaction', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'student') {
      res.json({ ok: true });
      return;
    }
    const {
      labSessionId,
      experimentId,
      language,
      currentCode,
      activityStatus,
      deltaActiveSeconds,
      deltaIdleSeconds,
      deltaTypingSeconds,
      remainingSeconds,
      recordCodeModification,
    } = req.body as {
      labSessionId?: string;
      experimentId?: string;
      language?: SupportedLanguage;
      currentCode?: string;
      activityStatus?: StudentLabSession['activityStatus'];
      deltaActiveSeconds?: number;
      deltaIdleSeconds?: number;
      deltaTypingSeconds?: number;
      remainingSeconds?: number;
      recordCodeModification?: boolean;
    };
    if (!labSessionId) {
      res.status(400).json({ error: 'labSessionId is required.' });
      return;
    }
    const ls = getLabSessionById(labSessionId);
    if (!ls) {
      res.status(404).json({ error: 'Lab session not found.' });
      return;
    }

    const targetExpId = experimentId || ls.experimentId;
    const gate = checkStudentExecutionGate(user, labSessionId, targetExpId);
    if (!gate.allowed) {
      if (gate.isAbsentBlocked) {
        recordAbsentBlockedAttempt({
          user,
          sheet: gate.absentDetails,
          labSessionId: ls.id,
          experimentId: targetExpId,
          language: language || ls.programmingLanguage,
          codeLength: typeof currentCode === 'string' ? currentCode.length : undefined,
          reason: gate.reason,
        });
      }
      res.status(403).json({
        error: gate.reason || 'Lab interaction denied for locked or absent session.',
        isAbsentBlocked: Boolean(gate.isAbsentBlocked),
      });
      return;
    }

    const existing = getOrCreateStudentLabSession(user, ls);
    const activeAdd = Math.max(0, Math.min(300, Math.floor(deltaActiveSeconds || 0)));
    const idleAdd = Math.max(0, Math.min(300, Math.floor(deltaIdleSeconds || 0)));
    const nowIso = new Date().toISOString();
    const nextDrafts =
      typeof currentCode === 'string'
        ? {
            ...(existing.draftsByExperiment || {}),
            [targetExpId]: {
              code: currentCode,
              language: language || ls.programmingLanguage,
              updatedAt: nowIso,
            },
          }
        : existing.draftsByExperiment;
    const updated: StudentLabSession = {
      ...existing,
      currentCode:
        typeof currentCode === 'string' && targetExpId === ls.experimentId
          ? currentCode
          : existing.currentCode,
      draftsByExperiment: nextDrafts,
      activityStatus: activityStatus || existing.activityStatus,
      activeTimeSeconds: existing.activeTimeSeconds + activeAdd,
      idleTimeSeconds: existing.idleTimeSeconds + idleAdd,
      totalDurationSeconds: existing.totalDurationSeconds + activeAdd + idleAdd,
      remainingSeconds:
        typeof remainingSeconds === 'number'
          ? Math.max(0, Math.floor(remainingSeconds))
          : existing.remainingSeconds,
      lastInteractionTime: nowIso,
    };
    upsertStudentLabSession(updated);

    const typingAdd = Math.max(0, Math.min(300, Math.floor(deltaTypingSeconds || 0)));
    const interactedExp = getExperimentById(targetExpId);

    if (recordCodeModification && interactedExp) {
      insertStudentExecutionLog({
        id: `exlog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        studentId: user.id,
        studentName: user.name,
        usn: user.usn || '',
        semesterNumber: user.semester || ls.semesterNumber,
        batch: user.batch || ls.batch,
        labSessionId: ls.id,
        experimentId: interactedExp.id,
        experimentNumber: interactedExp.experimentNumber,
        experimentTitle: interactedExp.title,
        actionType: 'code_modified',
        language: language || interactedExp.programmingLanguage,
        timestamp: nowIso,
        success: true,
        details: 'Source code edited in verified student terminal',
        codeLength: typeof currentCode === 'string' ? currentCode.length : updated.currentCode.length,
      });
    }

    recordInteractionOnDailyReport({
      student: user,
      labSession: ls,
      experiment: interactedExp,
      activeAdd,
      idleAdd,
      typingAdd,
      recordCodeModification: Boolean(recordCodeModification),
      currentCode,
    });

    res.json({ studentLabSession: updated });
  });

  app.post('/api/lab/paste', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'student') {
      res.status(403).json({ error: 'Paste tracking applies to student terminals.' });
      return;
    }

    const {
      pastedText,
      linesCount,
      charsCount,
      sourceType,
      labSessionId,
      experimentId,
      action,
    } = req.body as {
      pastedText?: string;
      linesCount?: number;
      charsCount?: number;
      sourceType?: 'external' | 'internal';
      labSessionId?: string;
      experimentId?: string;
      action?: 'copy' | 'paste' | 'cut';
    };

    const gate = checkStudentExecutionGate(user, labSessionId, experimentId);
    if (!gate.allowed || !gate.activeBatchSession) {
      if (gate.isAbsentBlocked) {
        recordAbsentBlockedAttempt({
          user,
          sheet: gate.absentDetails,
          labSessionId,
          experimentId,
          codeLength: (pastedText || '').length,
          reason: gate.reason,
        });
      }
      res.status(403).json({
        error: gate.reason || 'No active lab session found.',
        isAbsentBlocked: Boolean(gate.isAbsentBlocked),
      });
      return;
    }

    const ls = gate.activeBatchSession;

    const exp = getExperimentById(experimentId || ls.experimentId);
    const nowIso = new Date().toISOString();
    const safeLines = Math.max(1, Math.floor(linesCount || (pastedText || '').split('\n').length));
    const safeChars = Math.max(0, Math.floor(charsCount || (pastedText || '').length));
    const pasteSource = sourceType || 'external';
    const actionType = action || 'paste';

    const clipRecord: ClipboardEventRecord = {
      id: `clip-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      studentId: user.id,
      studentName: user.name,
      usn: user.usn || '',
      labSessionId: ls.id,
      experimentName: exp?.title || ls.experimentName,
      action: actionType,
      blocked: Boolean(ls.isCopyPasteRestricted),
      timestamp: nowIso,
      details: `${pasteSource.toUpperCase()} ${actionType} (${safeLines} lines / ${safeChars} chars)`,
    };
    insertClipboardEvent(clipRecord);

    const sls = getOrCreateStudentLabSession(user, ls);
    const updatedSls: StudentLabSession = {
      ...sls,
      clipboardViolationCount: sls.clipboardViolationCount + 1,
      lastInteractionTime: nowIso,
    };
    upsertStudentLabSession(updatedSls);

    let updatedEval: ExperimentEvaluationRecord | null = null;
    let pasteLog: PasteActivityLog | null = null;
    if (exp) {
      const baseEval = ensureEvaluationRecord(user, exp, ls.id, ls.startDate);
      const countedForPenalty = pasteSource === 'external';
      const nextAttempts = countedForPenalty ? baseEval.pasteAttempts + 1 : baseEval.pasteAttempts;
      updatedEval = recalculateEvaluationRecord({
        ...baseEval,
        pasteAttempts: nextAttempts,
        lastUpdatedAt: nowIso,
      });
      upsertExperimentEvaluationRecord(updatedEval);

      pasteLog = {
        id: `plog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        studentId: user.id,
        experimentId: exp.id,
        labSessionId: ls.id,
        timestamp: nowIso,
        sourceType: pasteSource,
        lineCount: safeLines,
        charCount: safeChars,
        snippetPreview: (pastedText || '').slice(0, 140),
        countedForPenalty,
      };
      insertPasteActivityLog(pasteLog);
    }

    const resolvedPolicy = updatedEval?.appliedDeductionPolicy || resolveExperimentSchemePolicy(exp).deductionPolicy;
    const attemptCount = updatedEval?.pasteAttempts ?? updatedSls.clipboardViolationCount;
    const deductionApplied =
      updatedEval?.pasteDeduction ?? calculatePasteDeductionWithPolicy(attemptCount, resolvedPolicy);
    const freeLimit = resolvedPolicy.freePasteAttempts ?? 3;
    const warningText =
      attemptCount <= freeLimit
        ? `Warning ${attemptCount}/${freeLimit}: Copy-paste is blocked in the editor. Exceeding ${freeLimit} attempts deducts ${resolvedPolicy.pastePenaltyPerExtra} marks/attempt (capped at -${resolvedPolicy.maxPasteDeduction} marks).`
        : `Copy-paste violation #${attemptCount}: Total capped paste deduction is -${deductionApplied} marks (max cap -${resolvedPolicy.maxPasteDeduction}; faculty review available).`;

    const analysis = analyzePastedCodeServer(
      pastedText || '',
      user.id,
      getStudentLabSessions().filter((s) => s.labSessionId === ls.id),
      getSubmissions()
    );

    let alert: AcademicIntegrityAlert | null = null;
    let studentNotif: StudentNotificationItem | null = null;
    let facultyNotif: FacultyNotificationItem | null = null;

    if (analysis.isSuspicious || ls.isCopyPasteRestricted) {
      alert = {
        id: `int-${Date.now()}`,
        studentId: user.id,
        studentName: user.name,
        usn: user.usn || '',
        semesterNumber: user.semester || ls.semesterNumber,
        batch: user.batch || ls.batch,
        labSessionId: ls.id,
        assignmentName: exp?.title || ls.experimentName,
        pastedCode: pastedText || `[Blocked ${actionType.toUpperCase()} attempt inside Monaco Editor]`,
        linesPasted: safeLines,
        charactersPasted: safeChars,
        timestamp: nowIso,
        similarityScore: analysis.similarityScore,
        riskLevel: analysis.riskLevel,
        matchedStudentName: analysis.matchedStudentName,
        matchedStudentUsn: analysis.matchedStudentUsn,
        matchedCode: analysis.matchedCode,
        matchedSourceDescription: analysis.matchedSourceDescription,
        structuralMetrics: analysis.structuralMetrics,
        status: 'Pending Review',
        teacherId: ls.teacherId,
      };
      upsertIntegrityAlert(alert);

      studentNotif = {
        id: `snot-int-${Date.now()}`,
        studentId: user.id,
        title: attemptCount <= 3 ? `Copy-Paste Warning (${attemptCount}/3)` : 'Copy-Paste Mark Deduction (-0.5)',
        description: warningText,
        category: 'integrity',
        subCategory: 'copy_paste_warning',
        timestamp: 'Just now',
        isRead: false,
        priority: attemptCount > 3 ? 'urgent' : 'important',
        assignmentName: exp?.title || ls.experimentName,
        copyPasteDetails: `${actionType.toUpperCase()} attempt #${attemptCount} · Deduction: -${deductionApplied}`,
        warningStatus: 'Active Warning',
        integrityAlertId: alert.id,
      };
      upsertStudentNotification(studentNotif);

      facultyNotif = {
        id: `fnot-int-${Date.now()}`,
        title: `Integrity Alert: ${user.name} (${user.usn})`,
        description: `${actionType.toUpperCase()} attempt #${attemptCount} (${safeLines} lines, ${analysis.similarityScore}% structural overlap, -${deductionApplied} coding marks).`,
        category: 'integrity',
        timestamp: 'Just now',
        isRead: false,
        priority: analysis.riskLevel === 'High' || attemptCount > 3 ? 'urgent' : 'important',
        studentName: user.name,
        usn: user.usn,
        assignmentName: exp?.title || ls.experimentName,
        riskLevel: analysis.riskLevel,
        similarityScore: analysis.similarityScore,
        integrityAlertId: alert.id,
        teacherId: ls.teacherId,
        semesterNumber: ls.semesterNumber,
        batch: ls.batch,
      };
      upsertFacultyNotification(facultyNotif);
    }

    res.json({
      analysis,
      attemptCount,
      deductionApplied,
      warningText,
      clipboardEvent: clipRecord,
      studentLabSession: updatedSls,
      experimentEvaluation: updatedEval,
      pasteLog,
      alert,
      studentNotification: studentNotif,
      facultyNotification: facultyNotif,
    });
  });

  // --- Integrity Review (Faculty / Admin Only) ---
  app.post('/api/integrity/:alertId/review', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { alertId } = req.params;
    const { decision, remarks } = req.body as { decision?: string; remarks?: string };
    const existing = getIntegrityAlerts().find((a) => a.id === alertId);
    if (!existing) {
      res.status(404).json({ error: 'Integrity alert not found.' });
      return;
    }
    const updated: AcademicIntegrityAlert = {
      ...existing,
      status: 'Reviewed',
      facultyDecision: decision || 'Reviewed by Faculty',
      facultyRemarks: remarks || '',
      reviewedBy: req.user!.name,
      reviewedAt: new Date().toISOString(),
    };
    upsertIntegrityAlert(updated);
    addSystemActivity(req.user!, 'Integrity Alert Reviewed', `${existing.usn}: ${decision}`, 'info');
    res.json({ alert: updated });
  });

  app.post('/api/integrity/:alertId/dismiss', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { alertId } = req.params;
    const { reason } = req.body as { reason?: string };
    const existing = getIntegrityAlerts().find((a) => a.id === alertId);
    if (!existing) {
      res.status(404).json({ error: 'Integrity alert not found.' });
      return;
    }
    const updated: AcademicIntegrityAlert = {
      ...existing,
      status: 'Dismissed False Positive',
      facultyRemarks: reason || 'Dismissed as false positive',
      reviewedBy: req.user!.name,
      reviewedAt: new Date().toISOString(),
    };
    upsertIntegrityAlert(updated);
    addSystemActivity(req.user!, 'Integrity Alert Dismissed', `${existing.usn}: ${reason}`, 'info');
    res.json({ alert: updated });
  });

  // --- Quiz Media, Diagram Storage & AI DOCX Question Extraction ---
  const isBlockedExternalUrl = (rawUrl: string): string | null => {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      return 'Invalid image URL format.';
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Only http:// and https:// image URLs are allowed.';
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return 'Private or local network URLs cannot be referenced.';
    }
    return null;
  };

  app.get('/api/quiz-media/:fileName', (req, res) => {
    const fileName = String(req.params.fileName || '');
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|svg)$/i.test(fileName)) {
      res.status(400).json({ error: 'Invalid media file identifier.' });
      return;
    }
    const resolved = path.resolve(QUIZ_MEDIA_DIR, fileName);
    if (!resolved.startsWith(QUIZ_MEDIA_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (fileName.toLowerCase().endsWith('.svg')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    }
    res.sendFile(resolved);
  });

  app.post('/api/quiz-media/upload', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { fileName, mimeType, base64Data, caption } = req.body as {
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
      caption?: string;
    };
    if (!base64Data || !mimeType) {
      res.status(400).json({ error: 'Image file data and MIME type are required.' });
      return;
    }
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Image must be non-empty and under 5 MB.' });
      return;
    }
    try {
      const media = saveUploadedQuizImageFile({
        buffer,
        originalFileName: fileName || 'diagram.png',
        mimeType,
        sourceType: 'uploaded_image',
        caption: caption?.trim() || undefined,
        createdBy: req.user!.id,
      });
      res.status(201).json({ media });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to store uploaded image.',
      });
    }
  });

  app.post('/api/quiz-media/diagram', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { diagramData, caption } = req.body as {
      diagramData?: DiagramEditorData;
      caption?: string;
    };
    if (
      !diagramData ||
      !Array.isArray(diagramData.nodes) ||
      !Array.isArray(diagramData.edges) ||
      diagramData.nodes.length === 0
    ) {
      res.status(400).json({ error: 'Diagram must contain at least one node.' });
      return;
    }
    const media: QuizQuestionMedia = {
      id: `qdiag-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      sourceType: 'diagram_editor',
      mimeType: 'application/vnd.smartlab.diagram+json',
      url: '',
      caption: caption?.trim() || diagramData.title?.trim() || undefined,
      diagramData,
      width: diagramData.width || 680,
      height: diagramData.height || 360,
    };
    insertQuizMediaRecord({
      ...media,
      createdBy: req.user!.id,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ media });
  });

  app.post('/api/quiz-media/external', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { url, caption } = req.body as { url?: string; caption?: string };
    if (!url || !url.trim()) {
      res.status(400).json({ error: 'External image URL is required.' });
      return;
    }
    const urlError = isBlockedExternalUrl(url);
    if (urlError) {
      res.status(400).json({ error: urlError });
      return;
    }
    const media: QuizQuestionMedia = {
      id: `qext-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      sourceType: 'external_url',
      mimeType: 'image/external',
      url: url.trim(),
      caption: caption?.trim() || undefined,
    };
    insertQuizMediaRecord({
      ...media,
      createdBy: req.user!.id,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ media });
  });

  const handleQuizDocumentExtraction = async (req: AuthedRequest, res: express.Response) => {
    const { fileName, base64Data, defaultMarksPerQuestion } = req.body as {
      fileName?: string;
      base64Data?: string;
      defaultMarksPerQuestion?: number;
    };
    if (!fileName || !base64Data) {
      res.status(400).json({ error: 'Document (.docx or .pdf) fileName and base64Data are required.' });
      return;
    }
    const trimmedName = fileName.trim();
    const isDocx = /\.docx$/i.test(trimmedName);
    const isPdf = /\.pdf$/i.test(trimmedName);
    if (!isDocx && !isPdf) {
      res.status(400).json({ error: 'Only .docx (Word) and .pdf documents are supported.' });
      return;
    }
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 20 * 1024 * 1024) {
      res.status(400).json({ error: 'Document must be non-empty and up to 20 MB.' });
      return;
    }
    try {
      const result = isPdf
        ? await extractQuestionsFromPdfWithAi({
            buffer,
            fileName: trimmedName,
            uploadedBy: req.user!.id,
            defaultMarksPerQuestion,
          })
        : await extractQuestionsFromDocxWithAi({
            buffer,
            fileName: trimmedName,
            uploadedBy: req.user!.id,
            defaultMarksPerQuestion,
          });
      addSystemActivity(
        req.user!,
        isPdf ? 'Extracted PDF Quiz Bank' : 'Extracted Word Quiz Bank',
        `${trimmedName} → ${result.totalExtracted} question(s) extracted`,
        'info'
      );
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Document question extraction failed.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 422;
      res.status(status).json({ error: message });
    }
  };

  app.post('/api/quizzes/extract-docx', requireRole('teacher', 'admin'), handleQuizDocumentExtraction);
  app.post('/api/quizzes/extract-document', requireRole('teacher', 'admin'), handleQuizDocumentExtraction);

  const validateQuizQuestionsForPublish = (questions: Quiz['questions']): string | null => {
    const active = questions.filter((q) => q.isActive !== false);
    for (let i = 0; i < active.length; i++) {
      const q = active[i];
      const filledOpts = (q.options || []).filter((o) => String(o || '').trim().length > 0);
      if (filledOpts.length < 2) {
        return `Question ${i + 1} must have at least 2 non-empty answer options before publishing.`;
      }
      if (
        typeof q.correctOptionIndex !== 'number' ||
        q.correctOptionIndex < 0 ||
        q.correctOptionIndex >= (q.options || []).length ||
        !String(q.options[q.correctOptionIndex] || '').trim()
      ) {
        return `Question ${i + 1} has no confirmed correct answer. Review flagged items and select the right option before publishing.`;
      }
    }
    return null;
  };

  // --- Quizzes & Viva Assessments (Teacher-Controlled Live Quiz & Randomized Distribution) ---
  app.post('/api/quizzes', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const payload = req.body as Omit<Quiz, 'id' | 'createdAt' | 'createdBy'>;
    if (!payload.title || !Array.isArray(payload.questions) || payload.questions.length === 0) {
      res.status(400).json({ error: 'Assessment title and at least one question are required.' });
      return;
    }

    const activeBank = payload.questions.filter((q) => q.isActive !== false);
    if (activeBank.length === 0) {
      res.status(400).json({ error: 'At least one active question is required in the question bank.' });
      return;
    }

    const requestedPerStudent = Number(payload.questionsPerStudent || activeBank.length);
    if (!Number.isFinite(requestedPerStudent) || requestedPerStudent < 1) {
      res.status(400).json({ error: 'Questions per student must be at least 1.' });
      return;
    }
    if (requestedPerStudent > activeBank.length) {
      res.status(400).json({
        error: `Requested questions per student (${requestedPerStudent}) exceeds eligible questions in bank (${activeBank.length}).`,
      });
      return;
    }

    const initialStatus = payload.status || 'waiting_for_teacher';
    if (initialStatus !== 'draft') {
      const pubErr = validateQuizQuestionsForPublish(activeBank);
      if (pubErr) {
        res.status(400).json({ error: pubErr });
        return;
      }
    }

    const marksPerQuestion =
      Number(payload.marksPerQuestion) > 0 ? Number(payload.marksPerQuestion) : undefined;
    const normalizedQuestions = payload.questions.map((q, idx) => ({
      ...q,
      id: q.id || `q-${Date.now()}-${idx + 1}`,
      questionOrder: q.questionOrder ?? idx,
      marks: marksPerQuestion || Number(q.marks || 1),
      isActive: q.isActive !== false,
    }));

    const isImmediateLive = initialStatus === 'live' || initialStatus === 'active';
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const durationMinutes = Math.min(600, Math.max(1, Number(payload.durationMinutes || 15)));

    const quizBase: Quiz = {
      ...payload,
      id: `${payload.assessmentType === 'viva' ? 'viva' : 'quiz'}-${Date.now()}`,
      assessmentType: payload.assessmentType === 'viva' ? 'viva' : 'quiz',
      section: payload.section || 'All',
      durationMinutes,
      questions: normalizedQuestions,
      questionBankCount: activeBank.length,
      questionsPerStudent: requestedPerStudent,
      marksPerQuestion: marksPerQuestion || Number(normalizedQuestions[0]?.marks || 1),
      negativeMarking: Math.max(0, Number(payload.negativeMarking || 0)),
      maxAttempts: Math.max(1, Math.floor(Number(payload.maxAttempts || 1))),
      shuffleQuestions: payload.shuffleQuestions !== false,
      shuffleOptions: payload.shuffleOptions !== false,
      allowNavigation: payload.allowNavigation !== false,
      resultsReleased: Boolean(payload.resultsReleased),
      status: initialStatus,
      startedAt: isImmediateLive ? nowIso : undefined,
      expiresAt: isImmediateLive ? new Date(nowMs + durationMinutes * 60_000).toISOString() : undefined,
      totalMarks: 0,
      createdBy: req.user!.name,
      createdById: req.user!.id,
      createdAt: nowIso,
    };
    quizBase.totalMarks = computeQuizStudentMaxMarks(quizBase);
    upsertQuiz(quizBase);

    if (isQuizWaitingStatus(quizBase.status)) {
      emitQuizEventToCohort(quizBase, 'quiz:updated', {
        quizId: quizBase.id,
        status: quizBase.status,
      });
    } else if (isImmediateLive) {
      emitQuizEventToCohort(quizBase, 'quiz:started', {
        quizId: quizBase.id,
        status: quizBase.status,
        startedAt: quizBase.startedAt,
        expiresAt: quizBase.expiresAt,
        durationMinutes: quizBase.durationMinutes,
        serverNow: nowIso,
        remainingSeconds: computeQuizRemainingSeconds(quizBase),
        quizTitle: quizBase.title,
        subjectCode: quizBase.subjectCode,
        semesterNumber: quizBase.semesterNumber,
        batch: quizBase.batch,
      });
    }

    addSystemActivity(
      req.user!,
      quizBase.assessmentType === 'viva' ? 'Created Viva Assessment' : 'Created Quiz',
      `${quizBase.title} (${quizBase.subjectCode} · Bank ${activeBank.length}, ${requestedPerStudent}/student)`,
      'success'
    );
    res.status(201).json({ quiz: quizBase });
  });

  app.put('/api/quizzes/:id', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const existing = getQuizById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Quiz/Viva not found.' });
      return;
    }
    const payload = req.body as Partial<Quiz>;
    const nextQuestions = Array.isArray(payload.questions) ? payload.questions : existing.questions;
    const activeBank = nextQuestions.filter((q) => q.isActive !== false);
    const requestedPerStudent = Number(
      payload.questionsPerStudent ?? existing.questionsPerStudent ?? activeBank.length
    );
    if (requestedPerStudent < 1 || requestedPerStudent > activeBank.length) {
      res.status(400).json({
        error: `Questions per student (${requestedPerStudent}) must be between 1 and ${activeBank.length}.`,
      });
      return;
    }
    const nextStatus = payload.status ?? existing.status;
    if (nextStatus !== 'draft') {
      const pubErr = validateQuizQuestionsForPublish(activeBank);
      if (pubErr) {
        res.status(400).json({ error: pubErr });
        return;
      }
    }
    const nextDuration =
      payload.durationMinutes !== undefined
        ? Math.min(600, Math.max(1, Number(payload.durationMinutes)))
        : existing.durationMinutes;

    const updated: Quiz = {
      ...existing,
      ...payload,
      id: existing.id,
      durationMinutes: nextDuration,
      questions: nextQuestions,
      questionBankCount: activeBank.length,
      questionsPerStudent: requestedPerStudent,
    };
    updated.totalMarks = computeQuizStudentMaxMarks(updated);
    upsertQuiz(updated);
    emitQuizEventToCohort(updated, 'quiz:updated', { quizId: updated.id, status: updated.status });
    res.json({ quiz: updated });
  });

  app.delete('/api/quizzes/:id', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const existing = getQuizById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Quiz/Viva not found.' });
      return;
    }
    deleteQuizById(existing.id);
    emitQuizEventToCohort(existing, 'quiz:deleted', { quizId: existing.id });
    res.json({ ok: true });
  });

  app.patch('/api/quizzes/:id/status', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const quiz = getQuizById(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz/Viva not found.' });
      return;
    }
    const { status } = req.body as { status?: Quiz['status'] };
    const allowedStatuses = [
      'draft',
      'scheduled',
      'waiting_for_teacher',
      'live',
      'completed',
      'closed',
      'active',
    ];
    if (!status || !allowedStatuses.includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }

    if (status === 'live' || status === 'active') {
      const pubErr = validateQuizQuestionsForPublish(getEligibleBankQuestions(quiz));
      if (pubErr) {
        res.status(400).json({ error: pubErr });
        return;
      }
      const started = startQuizServer(quiz, req.user!);
      res.json({ quiz: started });
      return;
    }
    if (status === 'completed' || status === 'closed') {
      const ended = endQuizServer(quiz, req.user!, `Status set to ${status} by faculty`);
      const finalQuiz: Quiz = status === 'closed' ? { ...ended, status: 'closed' } : ended;
      if (status === 'closed') upsertQuiz(finalQuiz);
      res.json({ quiz: finalQuiz });
      return;
    }

    const updated: Quiz = { ...quiz, status };
    upsertQuiz(updated);
    emitQuizEventToCohort(updated, 'quiz:updated', { quizId: updated.id, status: updated.status });
    emitQuizMonitorUpdate(updated.id);
    res.json({ quiz: updated });
  });

  app.post('/api/quizzes/:id/start', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const quiz = getQuizById(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    const eligible = getEligibleBankQuestions(quiz);
    const bankCount = eligible.length;
    const perStudent = getEffectiveQuestionsPerStudent(quiz);
    if (bankCount === 0 || perStudent > bankCount) {
      res.status(400).json({
        error: `Cannot start quiz: question bank has ${bankCount} eligible question(s) and requires ${perStudent}.`,
      });
      return;
    }
    const pubErr = validateQuizQuestionsForPublish(eligible);
    if (pubErr) {
      res.status(400).json({ error: pubErr });
      return;
    }
    const started = startQuizServer(quiz, req.user!);
    res.json({ quiz: started, serverNow: new Date().toISOString() });
  });

  app.post('/api/quizzes/:id/end', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const quiz = getQuizById(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    const ended = endQuizServer(quiz, req.user!, 'Ended by faculty');
    const summary = buildQuizLiveMonitorSummary({
      quiz: ended,
      allUsers: getAllUsersSanitized(),
      attemptsForQuiz: getQuizAttemptsByQuiz(ended.id),
      connectedStudentIds: getConnectedStudentIdSet(),
    });
    res.json({ quiz: ended, monitor: summary });
  });

  app.post('/api/quizzes/:id/release-results', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const quiz = getQuizById(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    const released = req.body?.released !== false;
    const updated: Quiz = { ...quiz, resultsReleased: released };
    upsertQuiz(updated);
    setQuizResultsReleasedInDb(updated.id, released);
    emitQuizEventToCohort(updated, 'quiz:results_released', {
      quizId: updated.id,
      resultsReleased: released,
    });
    addSystemActivity(
      req.user!,
      released ? 'Released Quiz Results' : 'Hid Quiz Results',
      `${updated.title} (${updated.subjectCode})`,
      'info'
    );
    res.json({ quiz: updated });
  });

  app.get('/api/quizzes/:id/monitor', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const quiz = getQuizById(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    const summary = buildQuizLiveMonitorSummary({
      quiz,
      allUsers: getAllUsersSanitized(),
      attemptsForQuiz: getQuizAttemptsByQuiz(quiz.id),
      connectedStudentIds: getConnectedStudentIdSet(),
    });
    res.json({ monitor: summary });
  });

  const validateStudentQuizAccess = (
    user: User,
    quiz: Quiz
  ): { allowed: boolean; status?: number; error?: string; isAbsentBlocked?: boolean } => {
    const assessmentKind: 'viva' | 'quiz' = quiz.assessmentType === 'viva' ? 'viva' : 'quiz';
    const sem = user.semester || user.currentSemester || quiz.semesterNumber || 5;
    const batch: BatchName = user.batch || 'Batch A';

    if (sem !== quiz.semesterNumber || (quiz.batch !== 'All Batches' && quiz.batch !== batch)) {
      return {
        allowed: false,
        status: 403,
        error: 'This assessment is not assigned to your semester or batch.',
      };
    }

    if (quiz.experimentId) {
      const hasOngoingMakeup = getLabSessions().some(
        (s) =>
          s.isMakeup &&
          s.status === 'ongoing' &&
          s.experimentId === quiz.experimentId &&
          s.allowedStudentIds?.includes(user.id)
      );
      if (!hasOngoingMakeup) {
        const absentCheck = findStudentAbsentBlock({
          student: user,
          labSession: null,
          experimentId: quiz.experimentId,
          attendanceSheets: getLabAttendanceSheets(),
        });
        if (absentCheck.blocked) {
          recordAbsentBlockedAttempt({
            user,
            sheet: absentCheck.sheet,
            experimentId: quiz.experimentId,
            reason: absentCheck.reason,
          });
          return {
            allowed: false,
            status: 403,
            error: absentCheck.reason || ABSENT_LOCK_DENIAL_MESSAGE,
            isAbsentBlocked: true,
          };
        }
      }

      const existingEval = getExperimentEvaluationById(makeEvaluationId(user.id, quiz.experimentId));
      const hasMatchingSession = getLabSessions().some(
        (s) =>
          !s.isMakeup &&
          s.semesterNumber === sem &&
          s.batch === batch &&
          s.experimentId === quiz.experimentId
      );
      const activeMode: 'viva' | 'quiz' = hasMatchingSession
        ? resolveCohortActivityType(sem, batch, quiz.experimentId)
        : existingEval?.selectedActivityType === 'viva'
        ? 'viva'
        : 'quiz';

      if (assessmentKind === 'viva' && activeMode !== 'viva') {
        return {
          allowed: false,
          status: 403,
          error: `This Viva is locked because faculty selected "Conduct Quiz – 5 Marks" for this experiment.`,
        };
      }
    }

    return { allowed: true };
  };

  app.post('/api/quizzes/:id/start-attempt', requireRole('student'), (req: AuthedRequest, res) => {
    const user = req.user!;
    const quiz = getQuizById(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Assessment not found.' });
      return;
    }

    const access = validateStudentQuizAccess(user, quiz);
    if (!access.allowed) {
      res.status(access.status || 403).json({
        error: access.error,
        isAbsentBlocked: access.isAbsentBlocked,
      });
      return;
    }

    if (isQuizWaitingStatus(quiz.status)) {
      res.status(403).json({
        error: 'Waiting for Teacher to Start. You cannot begin until your faculty starts the quiz.',
        waitingForTeacher: true,
      });
      return;
    }

    if (!isQuizLiveStatus(quiz.status)) {
      res.status(400).json({ error: 'This assessment is not currently live.' });
      return;
    }

    const serverRem = computeQuizRemainingSeconds(quiz);
    if (quiz.expiresAt && serverRem <= 0) {
      endQuizServer(quiz, null, 'Quiz timer expired');
      res.status(400).json({ error: 'Quiz time has expired.' });
      return;
    }

    const allAttemptsForQuiz = getQuizAttemptsByQuiz(quiz.id);
    const myAttempts = allAttemptsForQuiz
      .filter((a) => a.studentId === user.id)
      .sort((a, b) => Number(b.attemptNumber || 1) - Number(a.attemptNumber || 1));

    // Resume existing active attempt cleanly (preserves exact question assignment & option mapping across refreshes!)
    const activeAttempt = myAttempts.find(
      (a) => a.status === 'started' || a.status === 'in_progress' || a.status === 'disconnected'
    );
    if (activeAttempt) {
      const remSec = computeQuizRemainingSeconds(quiz, activeAttempt);
      if (remSec <= 0) {
        const finalized = finalizeQuizAttemptServer({
          quiz,
          attempt: activeAttempt,
          student: user,
          isAuto: true,
          reason: 'Quiz timer expired',
        });
        emitQuizMonitorUpdate(quiz.id);
        res.status(400).json({
          error: 'Quiz time has expired and your saved responses were auto-submitted.',
          attempt: finalized.attempt,
        });
        return;
      }

      const resumed: QuizAttempt = {
        ...activeAttempt,
        status: Object.keys(activeAttempt.answers || {}).length > 0 ? 'in_progress' : 'started',
        connectionStatus: 'connected',
        lastHeartbeatAt: new Date().toISOString(),
      };
      upsertQuizAttempt(resumed);
      emitQuizMonitorUpdate(quiz.id);

      const questions = buildStudentAttemptQuestionView(quiz, resumed, false);
      res.json({
        attempt: resumed,
        quiz: sanitizeQuizForStudent(quiz, [resumed, ...myAttempts.filter((a) => a.id !== resumed.id)]),
        questions,
        remainingSeconds: remSec,
        serverNow: new Date().toISOString(),
      });
      return;
    }

    const maxAttempts = Math.max(1, Number(quiz.maxAttempts || 1));
    const completedCount = myAttempts.filter(
      (a) => a.status === 'submitted' || a.status === 'auto_submitted' || a.status === 'expired' || !a.status
    ).length;

    if (completedCount >= maxAttempts) {
      res.status(409).json({
        error: `Maximum attempts (${maxAttempts}) already reached for this quiz.`,
        attempt: myAttempts[0],
      });
      return;
    }

    // Generate secure server-side randomized question subset & independent option permutations
    const assignment = generateRandomizedAssignment(quiz, allAttemptsForQuiz);
    const nowIso = new Date().toISOString();
    const attemptNumber = myAttempts.length + 1;
    const expiresAtIso =
      quiz.expiresAt ||
      new Date(Date.now() + Math.max(1, Number(quiz.durationMinutes || 15)) * 60_000).toISOString();

    const newAttempt: QuizAttempt = {
      id: `qa-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      quizId: quiz.id,
      studentId: user.id,
      studentName: user.name,
      usn: user.usn || '',
      semesterNumber: user.semester || user.currentSemester || quiz.semesterNumber,
      batch: user.batch || 'Batch A',
      attemptNumber,
      status: 'started',
      assignedQuestionIds: assignment.assignedQuestionIds,
      optionOrderMap: assignment.optionOrderMap,
      answers: {},
      score: 0,
      totalMarks: assignment.maxScore,
      negativeDeductions: 0,
      startedAt: nowIso,
      expiresAt: expiresAtIso,
      submittedAt: '',
      lastHeartbeatAt: nowIso,
      connectionStatus: 'connected',
      timeTakenMinutes: 0,
    };

    upsertQuizAttempt(newAttempt);
    // Mark Quiz-Based Viva status as Pending while attempt is in progress (never score incomplete quiz)
    const startSem = user.semester || user.currentSemester || quiz.semesterNumber;
    const startBatch = (user.batch || 'Batch A') as BatchName;
    const startSub = resolveSubjectForQuiz(quiz);
    const startCfg = getCohortVivaConfigForCohort(startSem, startBatch, startSub.id, quiz.experimentId);
    if (startCfg?.method === 'quiz' && startCfg.linkedQuizId === quiz.id) {
      syncQuizAttemptToQuizVivaMarks({ student: user, quiz, attempt: newAttempt });
      const targetExpId = startCfg.experimentId || quiz.experimentId;
      if (targetExpId) {
        const exp = getExperimentById(targetExpId);
        if (exp) {
          const baseEv = ensureEvaluationRecord(user, exp);
          const pendingEv = recalculateEvaluationRecord({
            ...baseEv,
            vivaAssessmentMethod: 'quiz',
            linkedVivaQuizId: quiz.id,
            linkedVivaQuizTitle: quiz.title,
            vivaStatus: 'Pending',
            vivaMarks: 0,
            quizMarks: 0,
          });
          upsertExperimentEvaluationRecord(pendingEv);
        }
      }
    }
    emitQuizMonitorUpdate(quiz.id);

    const questions = buildStudentAttemptQuestionView(quiz, newAttempt, false);
    const remSec = computeQuizRemainingSeconds(quiz, newAttempt);

    res.status(201).json({
      attempt: newAttempt,
      quiz: sanitizeQuizForStudent(quiz, [newAttempt, ...myAttempts]),
      questions,
      remainingSeconds: remSec,
      serverNow: nowIso,
    });
  });

  app.put(
    '/api/quizzes/:id/attempts/:attemptId/answer',
    requireRole('student'),
    (req: AuthedRequest, res) => {
      const user = req.user!;
      const quiz = getQuizById(req.params.id);
      if (!quiz) {
        res.status(404).json({ error: 'Quiz not found.' });
        return;
      }
      const attempt = getQuizAttemptById(req.params.attemptId);
      if (!attempt || attempt.quizId !== quiz.id || attempt.studentId !== user.id) {
        res.status(404).json({ error: 'Quiz attempt not found or unauthorized.' });
        return;
      }
      if (
        attempt.status === 'submitted' ||
        attempt.status === 'auto_submitted' ||
        attempt.status === 'expired'
      ) {
        res.status(409).json({ error: 'Attempt is already submitted.', attempt });
        return;
      }

      if (!isQuizLiveStatus(quiz.status) || computeQuizRemainingSeconds(quiz, attempt) <= 0) {
        const finalized = finalizeQuizAttemptServer({
          quiz,
          attempt,
          student: user,
          isAuto: true,
          reason: 'Quiz closed or timer expired',
        });
        emitQuizMonitorUpdate(quiz.id);
        res.status(409).json({
          error: 'Time expired or quiz ended; saved responses have been submitted.',
          attempt: finalized.attempt,
        });
        return;
      }

      const { questionId, selectedOptionIndex } = req.body as {
        questionId?: string;
        selectedOptionIndex?: number | null;
      };

      if (!questionId) {
        res.status(400).json({ error: 'questionId is required.' });
        return;
      }
      if (
        Array.isArray(attempt.assignedQuestionIds) &&
        attempt.assignedQuestionIds.length > 0 &&
        !attempt.assignedQuestionIds.includes(questionId)
      ) {
        res.status(403).json({ error: 'Question is not assigned to this attempt.' });
        return;
      }

      const nextAnswers = { ...(attempt.answers || {}) };
      let canonicalIdx: number | null = null;
      let displayIdx: number | null = null;
      if (typeof selectedOptionIndex === 'number' && selectedOptionIndex >= 0) {
        displayIdx = selectedOptionIndex;
        canonicalIdx = translateDisplayChoiceToCanonical(attempt, questionId, selectedOptionIndex);
        nextAnswers[questionId] = selectedOptionIndex;
      } else {
        delete nextAnswers[questionId];
      }

      const nowIso = new Date().toISOString();
      const updatedAttempt: QuizAttempt = {
        ...attempt,
        answers: nextAnswers,
        status: Object.keys(nextAnswers).length > 0 ? 'in_progress' : 'started',
        connectionStatus: 'connected',
        lastHeartbeatAt: nowIso,
      };
      upsertQuizAttempt(updatedAttempt);
      upsertQuizResponseRecord({
        id: `qresp-${updatedAttempt.id}-${questionId}`,
        attemptId: updatedAttempt.id,
        quizId: quiz.id,
        studentId: user.id,
        questionId,
        selectedDisplayIndex: displayIdx,
        selectedCanonicalIndex: canonicalIdx,
        isCorrect: null,
        marksAwarded: 0,
        updatedAt: nowIso,
      });

      emitQuizMonitorUpdate(quiz.id);
      res.json({
        attempt: updatedAttempt,
        remainingSeconds: computeQuizRemainingSeconds(quiz, updatedAttempt),
      });
    }
  );

  app.post(
    '/api/quizzes/:id/attempts/:attemptId/submit',
    requireRole('student'),
    (req: AuthedRequest, res) => {
      const user = req.user!;
      const quiz = getQuizById(req.params.id);
      if (!quiz) {
        res.status(404).json({ error: 'Quiz not found.' });
        return;
      }
      const attempt = getQuizAttemptById(req.params.attemptId);
      if (!attempt || attempt.quizId !== quiz.id || attempt.studentId !== user.id) {
        res.status(404).json({ error: 'Quiz attempt not found or unauthorized.' });
        return;
      }

      if (
        attempt.status === 'submitted' ||
        attempt.status === 'auto_submitted' ||
        attempt.status === 'expired'
      ) {
        res.status(409).json({
          error: 'This attempt has already been submitted.',
          attempt,
        });
        return;
      }

      const { answers } = (req.body || {}) as { answers?: Record<string, number> };
      const outcome = finalizeQuizAttemptServer({
        quiz,
        attempt,
        student: user,
        isAuto: false,
        overrideAnswers: answers,
      });
      emitQuizMonitorUpdate(quiz.id);

      const myAttempts = getQuizAttemptsByQuiz(quiz.id).filter((a) => a.studentId === user.id);
      const canReveal = canStudentSeeQuizAnswers(quiz, myAttempts);

      res.status(201).json({
        attempt: outcome.attempt,
        quizVivaMark: outcome.quizVivaMark,
        experimentEvaluation: outcome.experimentEvaluation,
        quizSanitized: sanitizeQuizForStudent(quiz, myAttempts),
        quizWithAnswers: canReveal ? sanitizeQuizForStudent(quiz, myAttempts) : undefined,
        resultsReleased: Boolean(quiz.resultsReleased),
      });
    }
  );

  // Legacy / direct submit compatibility route (enforces live status & anti-leak)
  app.post('/api/quizzes/:id/attempt', requireRole('student'), (req: AuthedRequest, res) => {
    const user = req.user!;
    const quiz = getQuizById(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Assessment not found.' });
      return;
    }
    if (!isQuizLiveStatus(quiz.status)) {
      res.status(400).json({
        error: isQuizWaitingStatus(quiz.status)
          ? 'Waiting for Teacher to Start. You cannot submit before the quiz is live.'
          : 'This assessment is currently closed or in draft.',
      });
      return;
    }

    const access = validateStudentQuizAccess(user, quiz);
    if (!access.allowed) {
      res.status(access.status || 403).json({
        error: access.error,
        isAbsentBlocked: access.isAbsentBlocked,
      });
      return;
    }

    const allAttempts = getQuizAttemptsByQuiz(quiz.id);
    const myAttempts = allAttempts.filter((a) => a.studentId === user.id);
    const maxAttempts = Math.max(1, Number(quiz.maxAttempts || 1));
    const openAttempt = myAttempts.find(
      (a) => a.status === 'started' || a.status === 'in_progress' || a.status === 'disconnected'
    );
    const completedCount = myAttempts.filter(
      (a) => a.status === 'submitted' || a.status === 'auto_submitted' || a.status === 'expired' || !a.status
    ).length;

    if (!openAttempt && completedCount >= maxAttempts) {
      res.status(409).json({
        error: 'You have already submitted this assessment.',
        attempt: myAttempts[0],
      });
      return;
    }

    const { answers } = req.body as {
      answers?: Record<string, number>;
      timeTakenMinutes?: number;
    };

    const targetAttempt: QuizAttempt =
      openAttempt ||
      (() => {
        const assignment = generateRandomizedAssignment(quiz, allAttempts);
        return {
          id: `qa-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          quizId: quiz.id,
          studentId: user.id,
          studentName: user.name,
          usn: user.usn || '',
          semesterNumber: user.semester || quiz.semesterNumber,
          batch: user.batch || 'Batch A',
          attemptNumber: myAttempts.length + 1,
          status: 'in_progress',
          assignedQuestionIds: assignment.assignedQuestionIds,
          optionOrderMap: assignment.optionOrderMap,
          answers: answers || {},
          score: 0,
          totalMarks: assignment.maxScore,
          startedAt: new Date().toISOString(),
          expiresAt: quiz.expiresAt,
          submittedAt: '',
          timeTakenMinutes: 1,
        };
      })();

    const outcome = finalizeQuizAttemptServer({
      quiz,
      attempt: targetAttempt,
      student: user,
      isAuto: false,
      overrideAnswers: answers || {},
    });
    emitQuizMonitorUpdate(quiz.id);

    const updatedMyAttempts = getQuizAttemptsByQuiz(quiz.id).filter((a) => a.studentId === user.id);
    const canReveal = canStudentSeeQuizAnswers(quiz, updatedMyAttempts);

    res.status(201).json({
      attempt: outcome.attempt,
      quizVivaMark: outcome.quizVivaMark,
      experimentEvaluation: outcome.experimentEvaluation,
      quizSanitized: sanitizeQuizForStudent(quiz, updatedMyAttempts),
      quizWithAnswers: canReveal ? sanitizeQuizForStudent(quiz, updatedMyAttempts) : undefined,
      resultsReleased: Boolean(quiz.resultsReleased),
    });
  });

  // --- Evaluation Settings & Marks Ledger ---
  app.put('/api/settings/makeup-penalty', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { penalty } = req.body as { penalty?: number };
    const saved = setDefaultMakeupPenaltySetting(Number(penalty ?? 2));
    addSystemActivity(req.user!, 'Updated Default Make-up Penalty', `Set default penalty to -${saved} marks`, 'info');
    res.json({ defaultMakeupPenalty: saved });
  });

  app.put('/api/settings/conduction-criteria', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const body = req.body as Partial<ConductionCriteriaConfig>;
    try {
      const saved = setConductionCriteriaSetting({
        executionAndCompilation: Number(body.executionAndCompilation),
        programCorrectness: Number(body.programCorrectness),
        testCaseResults: Number(body.testCaseResults),
      });
      addSystemActivity(
        req.user!,
        'Updated Conduction Criteria',
        `Execution=${saved.executionAndCompilation}, Correctness=${saved.programCorrectness}, Tests=${saved.testCaseResults} (Total 18)`,
        'info'
      );
      res.json({ conductionCriteria: saved });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Conduction criteria weights must equal 18 marks.',
      });
    }
  });

  const checkTeacherCohortEvalAccess = (
    user: User,
    semesterNumber: number,
    batch: BatchName
  ): { allowed: boolean; reason?: string } => {
    if (user.role === 'admin') return { allowed: true };
    if (user.role !== 'teacher') {
      return { allowed: false, reason: 'Only assigned faculty or administrators may modify evaluations.' };
    }
    if (!isTeacherAssignedToCohort(user, { semesterNumber, batch })) {
      return {
        allowed: false,
        reason: `Access denied: you are not assigned to Semester ${semesterNumber} ${batch}.`,
      };
    }
    return { allowed: true };
  };

  app.post('/api/evaluations/initialize-cohort', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { semesterNumber, batch, experimentId, experimentIds, labDate, defaultAttendance } = req.body as {
      semesterNumber?: number;
      batch?: BatchName;
      experimentId?: string;
      experimentIds?: string[];
      labDate?: string;
      defaultAttendance?: ExperimentAttendanceStatus;
    };
    const semNum = Number(semesterNumber || req.user!.assignedBatches?.[0]?.semester || 5);
    const targetBatch: BatchName = batch || req.user!.assignedBatches?.[0]?.batch || 'Batch A';
    const access = checkTeacherCohortEvalAccess(req.user!, semNum, targetBatch);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason });
      return;
    }

    const targetIds = Array.isArray(experimentIds) && experimentIds.length > 0
      ? experimentIds
      : experimentId
      ? [experimentId]
      : [];
    const targetExps = targetIds
      .map((eid) => getExperimentById(eid))
      .filter((e): e is Experiment => Boolean(e));

    if (targetExps.length === 0) {
      res.status(404).json({ error: 'Experiment not found.' });
      return;
    }

    const students = getAllUsersSanitized().filter(
      (u) =>
        u.role === 'student' &&
        (u.semester || u.currentSemester || 5) === semNum &&
        (u.batch || 'Batch A') === targetBatch
    );
    const allSessions = getLabSessions();
    const created: ExperimentEvaluationRecord[] = [];
    for (const exp of targetExps) {
      const matchedSession = allSessions.find(
        (ls) => !ls.isMakeup && ls.semesterNumber === semNum && ls.batch === targetBatch && ls.experimentId === exp.id
      );
      const resolvedDate = labDate || matchedSession?.startDate;
      for (const s of students) {
        const id = makeEvaluationId(s.id, exp.id);
        if (!getExperimentEvaluationById(id)) {
          const rec = ensureEvaluationRecord(s, exp, matchedSession?.id, resolvedDate, defaultAttendance || 'Present');
          created.push(rec);
        }
      }
    }
    res.json({ created, evaluations: getExperimentEvaluations() });
  });

  app.post('/api/evaluations/activity-type', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { semesterNumber, batch, experimentId, activityType, sessionId } = req.body as {
      semesterNumber?: number;
      batch?: BatchName;
      experimentId?: string;
      activityType?: 'viva' | 'quiz';
      sessionId?: string;
    };
    if (activityType !== 'viva' && activityType !== 'quiz') {
      res.status(400).json({ error: 'activityType must be "viva" or "quiz".' });
      return;
    }

    const sem = Number(semesterNumber || 5);
    const targetBatch: BatchName = batch || 'Batch A';
    const access = checkTeacherCohortEvalAccess(req.user!, sem, targetBatch);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason });
      return;
    }
    const exp = experimentId ? getExperimentById(experimentId) : null;
    if (!exp) {
      res.status(404).json({ error: 'Experiment not found.' });
      return;
    }

    const updatedSessions: LabSession[] = [];
    for (const ls of getLabSessions()) {
      const matchesTarget =
        (sessionId && ls.id === sessionId) ||
        (!ls.isMakeup &&
          ls.semesterNumber === sem &&
          ls.batch === targetBatch &&
          ls.experimentId === exp.id);
      if (matchesTarget) {
        const nextLs: LabSession = { ...ls, evaluationActivityType: activityType };
        upsertLabSession(nextLs);
        updatedSessions.push(nextLs);
      }
    }

    const students = getAllUsersSanitized().filter(
      (u) =>
        u.role === 'student' &&
        (u.semester || u.currentSemester || 5) === sem &&
        (u.batch || 'Batch A') === targetBatch
    );
    const nowIso = new Date().toISOString();
    const updatedEvaluations: ExperimentEvaluationRecord[] = [];

    for (const st of students) {
      const current = ensureEvaluationRecord(st, exp);
      const nextMethod: VivaAssessmentMethod = activityType === 'viva' ? 'oral' : 'quiz';
      const nextRec = recalculateEvaluationRecord({
        ...current,
        selectedActivityType: activityType,
        vivaAssessmentMethod: nextMethod,
        vivaStatus: nextMethod === 'quiz' && !(current.quizMarks > 0) ? 'Pending' : current.vivaStatus,
        lastUpdatedAt: nowIso,
        auditTrail: appendAuditEntry(
          current,
          req.user!.name,
          req.user!.role,
          'Viva/Quiz Activity Selection',
          current.selectedActivityType || 'quiz',
          activityType,
          `Faculty selected "${activityType === 'viva' ? 'Oral Viva' : 'Quiz-Based Viva'} – ${current.appliedMarksDistribution?.vivaQuizMax || 10} Marks"`
        ),
      });
      upsertExperimentEvaluationRecord(nextRec);
      updatedEvaluations.push(nextRec);
    }

    addSystemActivity(
      req.user!,
      'Updated Viva/Quiz Mode',
      `Sem ${sem} ${targetBatch} Exp #${exp.experimentNumber}: Conduct ${activityType === 'viva' ? 'Viva' : 'Quiz'} (5 Marks)`,
      'info'
    );

    res.json({
      success: true,
      activityType,
      sessions: updatedSessions,
      evaluations: updatedEvaluations,
    });
  });

  app.post('/api/evaluations/:studentId/:experimentId/record-submit', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { studentId, experimentId } = req.params;
    const { submitted, labRecordMarks, remarks } = req.body as {
      submitted?: boolean;
      labRecordMarks?: number;
      remarks?: string;
    };
    const studentStored = getUserByIdStored(studentId);
    const exp = getExperimentById(experimentId);
    if (!studentStored || !exp) {
      res.status(404).json({ error: 'Student or experiment not found.' });
      return;
    }
    const cleanStu = sanitizeUser(studentStored);
    const access = checkTeacherCohortEvalAccess(
      req.user!,
      cleanStu.semester || cleanStu.currentSemester || 5,
      (cleanStu.batch || 'Batch A') as BatchName
    );
    if (!access.allowed) {
      res.status(403).json({ error: access.reason });
      return;
    }

    const current = ensureEvaluationRecord(cleanStu, exp);
    const nextSubmitted = typeof submitted === 'boolean' ? submitted : true;
    const nowIso = new Date().toISOString();

    const nextRec = recalculateEvaluationRecord({
      ...current,
      recordSubmitted: nextSubmitted,
      recordSubmittedAt: nextSubmitted ? current.recordSubmittedAt || nowIso : undefined,
      recordVerifiedBy: nextSubmitted ? req.user!.name : undefined,
      labRecordMarks:
        labRecordMarks !== undefined ? Number(labRecordMarks) : current.labRecordMarks,
      facultyRemarks: remarks !== undefined ? remarks : current.facultyRemarks,
      lastUpdatedAt: nowIso,
      auditTrail: appendAuditEntry(
        current,
        req.user!.name,
        req.user!.role,
        'Physical Record Verification',
        current.recordSubmitted ? 'Submitted' : 'Not Submitted',
        nextSubmitted ? 'Submitted' : 'Not Submitted',
        remarks ||
          (nextSubmitted
            ? `Physical record verified & marked as Submitted by ${req.user!.name}`
            : `Physical record submission reverted to Not Submitted by ${req.user!.name}`)
      ),
    });

    upsertExperimentEvaluationRecord(nextRec);
    syncEvaluationMarksToDailyReports(studentId, experimentId);
    syncLabHistoryFromEvaluation(studentId, experimentId);
    addSystemActivity(
      req.user!,
      nextSubmitted ? 'Marked Lab Record Submitted' : 'Reverted Lab Record Status',
      `${studentStored.usn} Exp #${exp.experimentNumber}: ${nextSubmitted ? 'Submitted' : 'Not Submitted'} (${nextRec.labRecordMarks}/${nextRec.appliedMarksDistribution?.recordMax || 10})`,
      'success'
    );

    res.json({ success: true, evaluation: nextRec });
  });

  app.put('/api/evaluations/:studentId/:experimentId', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { studentId, experimentId } = req.params;
    const { patch, auditReason } = req.body as {
      patch?: Partial<ExperimentEvaluationRecord>;
      auditReason?: string;
    };
    const studentStored = getUserByIdStored(studentId);
    const exp = getExperimentById(experimentId);
    if (!studentStored || !exp) {
      res.status(404).json({ error: 'Student or experiment not found.' });
      return;
    }
    const cleanStu = sanitizeUser(studentStored);
    const access = checkTeacherCohortEvalAccess(
      req.user!,
      cleanStu.semester || cleanStu.currentSemester || 5,
      (cleanStu.batch || 'Batch A') as BatchName
    );
    if (!access.allowed) {
      res.status(403).json({ error: access.reason });
      return;
    }
    const current = ensureEvaluationRecord(cleanStu, exp);
    const stuSem = cleanStu.semester || cleanStu.currentSemester || 5;
    const stuBatch = (cleanStu.batch || 'Batch A') as BatchName;
    const activeVivaCfg = getCohortVivaConfigForCohort(stuSem, stuBatch, exp.subjectId, exp.id);
    const activeMethod: VivaAssessmentMethod =
      activeVivaCfg?.method || current.vivaAssessmentMethod || (current.selectedActivityType === 'viva' ? 'oral' : 'quiz');

    if (
      activeMethod === 'quiz' &&
      patch?.vivaMarks !== undefined &&
      roundTo2(Number(patch.vivaMarks)) !== roundTo2(Number(current.vivaMarks || 0))
    ) {
      res.status(409).json({
        error:
          'Viva Assessment Method is currently Quiz-Based Viva. Oral Viva and Quiz-Based Viva cannot be combined; switch to Oral Viva to edit manual Viva marks.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const nextSubmitted =
      patch?.recordSubmitted !== undefined ? Boolean(patch.recordSubmitted) : current.recordSubmitted;

    const maxCond = current.appliedMarksDistribution?.conductionMax || 10;
    const progExecMax = roundTo2((maxCond * 3) / 10);
    const outputMax = roundTo2((maxCond * 3) / 10);
    const pracCondMax = roundTo2(Math.max(1, maxCond - progExecMax - outputMax));
    const typingMax = Math.max(1, roundTo2(maxCond - outputMax));
    const maxRec = current.appliedMarksDistribution?.recordMax ?? 10;
    const maxVQ = current.appliedMarksDistribution?.vivaQuizMax ?? 10;

    let nextExecution = patch?.executionMarks ?? current.executionMarks;
    let nextProgramExec = current.programExecutionMarks;
    let nextOutput = current.outputMarks;
    let nextPracticalCond = current.practicalConductionMarks;
    let nextTyping = current.typingMarks;

    const hasThreeSplitPatch =
      patch?.programExecutionMarks !== undefined ||
      patch?.outputMarks !== undefined ||
      patch?.practicalConductionMarks !== undefined;

    if (hasThreeSplitPatch && patch?.executionMarks === undefined) {
      const baseSplit = deriveConductionSplit(current);
      nextProgramExec =
        patch?.programExecutionMarks !== undefined
          ? Math.max(0, Math.min(progExecMax, roundTo2(Number(patch.programExecutionMarks))))
          : baseSplit.programExecutionMarks;
      nextOutput =
        patch?.outputMarks !== undefined
          ? Math.max(0, Math.min(outputMax, roundTo2(Number(patch.outputMarks))))
          : baseSplit.outputMarks;
      nextPracticalCond =
        patch?.practicalConductionMarks !== undefined
          ? Math.max(0, Math.min(pracCondMax, roundTo2(Number(patch.practicalConductionMarks))))
          : baseSplit.practicalConductionMarks;
      nextTyping = roundTo2(nextProgramExec + nextPracticalCond);
      nextExecution = Math.min(
        maxCond,
        Math.max(0, roundTo2(nextProgramExec + nextOutput + nextPracticalCond))
      );
    } else if (
      (patch?.typingMarks !== undefined || patch?.outputMarks !== undefined) &&
      patch?.executionMarks === undefined
    ) {
      const curOutput =
        current.outputMarks ?? Math.min(outputMax, roundTo2((current.executionMarks * outputMax) / maxCond));
      const curTyping = current.typingMarks ?? roundTo2(Math.max(0, current.executionMarks - curOutput));
      nextTyping =
        patch?.typingMarks !== undefined
          ? Math.max(0, Math.min(typingMax, roundTo2(Number(patch.typingMarks))))
          : curTyping;
      nextOutput =
        patch?.outputMarks !== undefined
          ? Math.max(0, Math.min(outputMax, roundTo2(Number(patch.outputMarks))))
          : curOutput;
      nextExecution = Math.min(maxCond, Math.max(0, roundTo2(nextTyping + nextOutput)));
      nextProgramExec = undefined;
      nextPracticalCond = undefined;
    } else if (
      patch?.executionMarks !== undefined &&
      !hasThreeSplitPatch &&
      patch?.typingMarks === undefined
    ) {
      nextProgramExec = undefined;
      nextPracticalCond = undefined;
      nextTyping = undefined;
      nextOutput = undefined;
    }

    const clampedRecordMarks =
      patch?.labRecordMarks !== undefined
        ? Math.max(0, Math.min(maxRec, roundTo2(Number(patch.labRecordMarks))))
        : current.labRecordMarks;
    const clampedVivaMarks =
      patch?.vivaMarks !== undefined
        ? Math.max(0, Math.min(maxVQ, roundTo2(Number(patch.vivaMarks))))
        : current.vivaMarks;

    const vivaUpdatedInOral = activeMethod === 'oral' && patch?.vivaMarks !== undefined;
    const nextVivaAuditHistory = vivaUpdatedInOral
      ? [
          ...(current.vivaAuditHistory || []),
          makeVivaAuditEntry({
            actorName: req.user!.name,
            actorRole: req.user!.role,
            method: 'oral',
            action: 'Oral Viva Marks Updated',
            previousValue: `${current.vivaMarks}/${maxVQ}`,
            newValue: `${clampedVivaMarks}/${maxVQ}`,
            notes: auditReason || 'Manual Oral Viva marks saved',
          }),
        ].slice(-25)
      : current.vivaAuditHistory;

    const merged: ExperimentEvaluationRecord = {
      ...current,
      ...(patch || {}),
      executionMarks: nextExecution,
      labRecordMarks: clampedRecordMarks,
      vivaMarks: clampedVivaMarks,
      vivaAssessmentMethod: activeMethod,
      vivaStatus: vivaUpdatedInOral ? 'Evaluated' : current.vivaStatus,
      vivaAuditHistory: nextVivaAuditHistory,
      programExecutionMarks: nextProgramExec,
      outputMarks: nextOutput,
      practicalConductionMarks: nextPracticalCond,
      typingMarks: nextTyping,
      recordSubmitted: nextSubmitted,
      recordSubmittedAt: nextSubmitted
        ? patch?.recordSubmittedAt || current.recordSubmittedAt || nowIso
        : undefined,
      recordVerifiedBy: nextSubmitted
        ? patch?.recordVerifiedBy || current.recordVerifiedBy || req.user!.name
        : undefined,
      id: current.id,
      studentId: current.studentId,
      experimentId: current.experimentId,
      lastUpdatedAt: nowIso,
    };
    const prevSummary = `${current.attendanceStatus} | Raw ${current.rawMarks} | Final ${current.finalMarks ?? 'Pending'}`;
    const nextRec = recalculateEvaluationRecord(merged);
    const nextSummary = `${nextRec.attendanceStatus} | Raw ${nextRec.rawMarks} | Final ${nextRec.finalMarks ?? 'Pending'}`;
    nextRec.auditTrail = appendAuditEntry(
      current,
      req.user!.name,
      req.user!.role,
      'Faculty Evaluation Update',
      prevSummary,
      nextSummary,
      auditReason || 'Updated component marks / attendance status'
    );
    upsertExperimentEvaluationRecord(nextRec);
    syncEvaluationMarksToDailyReports(studentId, experimentId);
    syncLabHistoryFromEvaluation(studentId, experimentId);
    addSystemActivity(
      req.user!,
      'Updated Experiment Evaluation',
      `${studentStored.usn} Exp #${exp.experimentNumber}: ${nextSummary}`,
      'info'
    );
    res.json({ evaluation: nextRec });
  });

  // --- Faculty Conduction Breakdown Review & Override ---
  app.post('/api/evaluations/:studentId/:experimentId/review', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { studentId, experimentId } = req.params;
    const {
      executionMarks,
      rubricBreakdown5,
      waiveDeductions,
      facultyOverrideReason,
      facultyRemarks,
    } = req.body as {
      executionMarks?: number;
      rubricBreakdown5?: RubricComponentBreakdown;
      waiveDeductions?: boolean;
      facultyOverrideReason?: string;
      facultyRemarks?: string;
    };

    const reasonText = (facultyOverrideReason || '').trim();
    if (!reasonText) {
      res.status(400).json({ error: 'Faculty review/override reason is mandatory.' });
      return;
    }

    const studentStored = getUserByIdStored(studentId);
    const exp = getExperimentById(experimentId);
    if (!studentStored || !exp) {
      res.status(404).json({ error: 'Student or experiment not found.' });
      return;
    }
    const cleanStu = sanitizeUser(studentStored);
    const access = checkTeacherCohortEvalAccess(
      req.user!,
      cleanStu.semester || cleanStu.currentSemester || 5,
      (cleanStu.batch || 'Batch A') as BatchName
    );
    if (!access.allowed) {
      res.status(403).json({ error: access.reason });
      return;
    }

    const current = ensureEvaluationRecord(cleanStu, exp);
    const nowIso = new Date().toISOString();
    const maxCond = current.appliedMarksDistribution?.conductionMax || 10;

    let nextExecution = current.executionMarks;
    let nextRubric = current.rubricBreakdown5 || current.conductionReport?.rubricBreakdown5;
    if (rubricBreakdown5) {
      nextRubric = rubricBreakdown5;
      const sum5 = roundTo2(
        (rubricBreakdown5.compilationAndExecution?.awarded || 0) +
          (rubricBreakdown5.testCaseVerification?.awarded || 0) +
          (rubricBreakdown5.logicalImplementation?.awarded || 0) +
          (rubricBreakdown5.programCompleteness?.awarded || 0) +
          (rubricBreakdown5.independentOriginality?.awarded || 0)
      );
      nextExecution = Math.min(maxCond, Math.max(0, sum5));
    } else if (typeof executionMarks === 'number') {
      nextExecution = Math.min(maxCond, Math.max(0, roundTo2(executionMarks)));
    }

    const nextPolicy = waiveDeductions
      ? {
          ...(current.appliedDeductionPolicy || DEFAULT_DEDUCTION_POLICY),
          restrictCopyPaste: false,
          penalizeCompilationRetries: false,
          policySummary: 'Deductions waived by faculty review.',
        }
      : current.appliedDeductionPolicy;

    const updatedReport = current.conductionReport
      ? {
          ...current.conductionReport,
          rubricBreakdown5: nextRubric,
          totalConductionMarks: nextExecution,
        }
      : undefined;

    const updated = recalculateEvaluationRecord({
      ...current,
      executionMarks: nextExecution,
      programExecutionMarks: undefined,
      outputMarks: undefined,
      practicalConductionMarks: undefined,
      typingMarks: undefined,
      rubricBreakdown5: nextRubric,
      conductionReport: updatedReport,
      appliedDeductionPolicy: nextPolicy,
      facultyOverrideReason: reasonText,
      facultyRemarks: facultyRemarks !== undefined ? facultyRemarks : current.facultyRemarks,
      facultyReviewedBy: req.user!.name,
      facultyReviewedAt: nowIso,
      conductionApproved: true,
      lastUpdatedAt: nowIso,
      auditTrail: appendAuditEntry(
        current,
        req.user!.name,
        req.user!.role,
        waiveDeductions ? 'Faculty Approved & Waived Deductions' : 'Faculty Reviewed Conduction',
        `${current.executionMarks}/${maxCond} (Final ${current.finalMarks ?? 'Pending'})`,
        `${nextExecution}/${maxCond}`,
        reasonText
      ),
    });

    upsertExperimentEvaluationRecord(updated);
    syncEvaluationMarksToDailyReports(studentId, experimentId);
    syncLabHistoryFromEvaluation(studentId, experimentId);
    addSystemActivity(
      req.user!,
      'Reviewed Conduction Breakdown',
      `${studentStored.usn} Exp #${exp.experimentNumber}: ${nextExecution}/${maxCond} (${reasonText})`,
      'success'
    );
    res.json({ evaluation: updated });
  });

  app.post('/api/evaluations/schedule-makeup', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const {
      studentId,
      experimentId,
      scheduledDate,
      deadlineDate,
      penaltyAmount,
      remarks,
      checkedReason,
      assignLab,
    } = req.body as {
      studentId?: string;
      experimentId?: string;
      scheduledDate?: string;
      deadlineDate?: string;
      penaltyAmount?: number;
      remarks?: string;
      checkedReason?: string;
      assignLab?: boolean;
    };
    if (!studentId || !experimentId || !scheduledDate || !deadlineDate) {
      res.status(400).json({ error: 'Student, experiment, scheduled date, and deadline are required.' });
      return;
    }
    const studentStored = getUserByIdStored(studentId);
    const exp = getExperimentById(experimentId);
    if (!studentStored || !exp) {
      res.status(404).json({ error: 'Student or experiment not found.' });
      return;
    }
    const cleanStu = sanitizeUser(studentStored);
    const access = checkTeacherCohortEvalAccess(
      req.user!,
      cleanStu.semester || cleanStu.currentSemester || 5,
      (cleanStu.batch || 'Batch A') as BatchName
    );
    if (!access.allowed) {
      res.status(403).json({ error: access.reason });
      return;
    }

    const base = ensureEvaluationRecord(cleanStu, exp);
    const matchingPerm = getAuthorizedAbsenceRequests().find(
      (r) => r.studentId === studentId && r.experimentId === experimentId
    );
    const matchingMk = getMakeupRequests().find(
      (r) => r.studentId === studentId && r.experimentId === experimentId
    );
    const matchingSheet = getLabAttendanceSheets().find(
      (s) =>
        s.experimentId === experimentId &&
        s.entries.some((e) => e.studentId === studentId && e.status === 'Absent')
    );

    const resolvedReason =
      (checkedReason || '').trim() ||
      matchingMk?.reason ||
      (matchingPerm ? `${matchingPerm.category}: ${matchingPerm.reason} (${matchingPerm.eventName})` : '') ||
      base.absenceReasonChecked ||
      (matchingSheet ? `Absent on ${matchingSheet.date}` : 'Faculty verified absence & rescheduled lab');

    const isAuthAbsence =
      base.permissionStatus === 'Approved Authorized Absence' ||
      base.attendanceStatus === 'Authorized Academic Absence' ||
      matchingPerm?.status === 'Approved Authorized Absence';

    const resolvedPenalty =
      penaltyAmount !== undefined && Number.isFinite(Number(penaltyAmount))
        ? Math.max(0, Math.min(30, roundTo2(Number(penaltyAmount))))
        : isAuthAbsence
        ? 0
        : base.configuredMakeupPenalty ?? getDefaultMakeupPenaltySetting();

    const resolvedApprovalOption: MakeupApprovalOption | undefined =
      resolvedPenalty === 0
        ? 'authorized_no_penalty'
        : resolvedPenalty === 1
        ? 'penalty_1'
        : resolvedPenalty === 2
        ? 'penalty_2'
        : undefined;

    const nowIso = new Date().toISOString();
    const shouldAssign = assignLab !== false;
    const subjects = getSubjects();
    const subject = subjects.find((s) => s.id === exp.subjectId || s.code === exp.subjectCode);
    const stuSem = cleanStu.semester || cleanStu.currentSemester || 5;
    const stuBatch = (cleanStu.batch || 'Batch A') as BatchName;

    let makeupSession: LabSession | null = null;
    let savedMakeupReq: MakeupLabRequest | null = null;

    if (shouldAssign) {
      const existingSession = getLabSessions().find(
        (ls) =>
          ls.isMakeup &&
          ls.status === 'ongoing' &&
          ls.experimentId === exp.id &&
          ls.allowedStudentIds?.includes(cleanStu.id)
      );

      makeupSession = existingSession
        ? {
            ...existingSession,
            startDate: scheduledDate,
            teacherId: req.user!.id,
            teacherName: req.user!.name,
            instructions:
              (remarks || '').trim() ||
              `Rescheduled make-up lab assigned by ${req.user!.name} for ${cleanStu.name} (${cleanStu.usn}). Reason checked: ${resolvedReason}`,
          }
        : {
            id: `ls-makeup-${Date.now()}`,
            title: `Make-up Lab: ${exp.title}`,
            subjectId: subject?.id || exp.subjectId || 'sub-is504',
            subjectName: subject?.name || exp.subjectCode,
            subjectCode: exp.subjectCode,
            semesterNumber: stuSem,
            batch: stuBatch,
            experimentId: exp.id,
            experimentName: exp.title,
            programmingLanguage: exp.programmingLanguage,
            teacherId: req.user!.id,
            teacherName: req.user!.name,
            startDate: scheduledDate,
            startTime: '14:00',
            endTime: '16:00',
            durationMinutes: 120,
            startedAt: nowIso,
            instructions:
              (remarks || '').trim() ||
              `Rescheduled make-up lab assigned by ${req.user!.name} for ${cleanStu.name} (${cleanStu.usn}). Reason checked: ${resolvedReason}`,
            isCopyPasteRestricted: true,
            status: 'ongoing',
            createdAt: nowIso,
            isMakeup: true,
            allowedStudentIds: [cleanStu.id],
          };
      upsertLabSession(makeupSession);
      syncLabHistoryOnSessionStart(makeupSession);

      const penaltyNote =
        resolvedPenalty === 0
          ? '0 Mark Deduction'
          : `-${resolvedPenalty} Mark${resolvedPenalty === 1 ? '' : 's'} Deduction`;

      savedMakeupReq = {
        id: matchingMk?.id || `mk-sched-${Date.now()}`,
        studentId: cleanStu.id,
        studentName: cleanStu.name,
        usn: cleanStu.usn || '',
        semesterNumber: stuSem,
        batch: stuBatch,
        experimentId: exp.id,
        experimentName: exp.title,
        subjectCode: exp.subjectCode,
        subjectName: subject?.name || exp.subjectCode,
        programmingLanguage: exp.programmingLanguage,
        missedLabDate: base.originalLabDate || matchingSheet?.date || scheduledDate,
        reason: resolvedReason,
        preferredSlot: matchingMk?.preferredSlot || 'Faculty Rescheduled Make-up Slot',
        status: 'Approved',
        requestedAt: matchingMk?.requestedAt || nowIso,
        reviewedBy: req.user!.name,
        reviewedAt: nowIso,
        facultyRemarks:
          (remarks || '').trim() ||
          `Rescheduled on ${scheduledDate} (Due: ${deadlineDate}) · ${penaltyNote}. Verified reason: ${resolvedReason}`,
        makeupLabSessionId: makeupSession.id,
        scheduledMakeupDate: scheduledDate,
        completionDeadline: deadlineDate,
        absenceCategory: isAuthAbsence ? base.absenceCategory : 'Regular Absence',
        approvalOption: resolvedApprovalOption,
        approvedPenalty:
          resolvedPenalty === 0 || resolvedPenalty === 1 || resolvedPenalty === 2
            ? resolvedPenalty
            : undefined,
      };
      upsertMakeupRequest(savedMakeupReq);
    }

    const updated = recalculateEvaluationRecord({
      ...base,
      originalLabDate: base.originalLabDate || matchingSheet?.date || scheduledDate,
      attendanceStatus: isAuthAbsence
        ? 'Authorized Academic Absence'
        : 'Make-up Lab Pending',
      absenceReasonChecked: resolvedReason,
      makeupRequestId: savedMakeupReq?.id || base.makeupRequestId,
      makeupLabSessionId: makeupSession?.id || base.makeupLabSessionId,
      makeupStatus: 'Approved',
      makeupApprovalOption: resolvedApprovalOption,
      makeupScheduledDate: scheduledDate,
      makeupDeadline: deadlineDate,
      configuredMakeupPenalty: resolvedPenalty,
      facultyRemarks: remarks || savedMakeupReq?.facultyRemarks || base.facultyRemarks,
      lastUpdatedAt: nowIso,
      auditTrail: appendAuditEntry(
        base,
        req.user!.name,
        req.user!.role,
        'Make-up Lab Rescheduled & Assigned',
        `${base.attendanceStatus} (${base.makeupStatus})`,
        `Assigned ${scheduledDate} (Due ${deadlineDate}) · Penalty -${resolvedPenalty}`,
        `Reason checked: ${resolvedReason}${remarks ? ` · ${remarks}` : ''}`
      ),
    });
    upsertExperimentEvaluationRecord(updated);
    syncEvaluationMarksToDailyReports(studentId, experimentId);
    syncLabHistoryFromEvaluation(studentId, experimentId);

    const penaltyLabel =
      resolvedPenalty === 0
        ? '0 penalty'
        : `-${resolvedPenalty} mark${resolvedPenalty === 1 ? '' : 's'} deduction`;
    const studentNotif: StudentNotificationItem = {
      id: `snot-sched-${Date.now()}`,
      studentId: cleanStu.id,
      title: `Rescheduled Lab Assigned: Exp #${exp.experimentNumber}`,
      description: `Faculty (${req.user!.name}) rescheduled "${exp.title}" for ${scheduledDate} (complete by ${deadlineDate}) with ${penaltyLabel}. Checked reason: ${resolvedReason}. Open Assigned Lab / My Lab to start.`,
      category: 'lab',
      timestamp: 'Just now',
      isRead: false,
      priority: 'urgent',
      assignmentName: exp.title,
    };
    upsertStudentNotification(studentNotif);

    addSystemActivity(
      req.user!,
      'Rescheduled & Assigned Make-up Lab',
      `${cleanStu.usn} Exp #${exp.experimentNumber}: ${scheduledDate} (${penaltyLabel})`,
      'success'
    );

    res.json({
      evaluation: updated,
      labSession: makeupSession,
      makeupRequest: savedMakeupReq,
      studentNotification: studentNotif,
    });
  });

  app.post('/api/evaluations/complete-makeup', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const {
      studentId,
      experimentId,
      completedDate,
      labRecordMarks,
      vivaMarks,
      quizMarks,
      executionMarks,
      programExecutionMarks,
      outputMarks,
      practicalConductionMarks,
      deadlineMissedPenalty,
      makeupApprovalOption,
      configuredMakeupPenalty,
      remarks,
    } = req.body as {
      studentId?: string;
      experimentId?: string;
      completedDate?: string;
      labRecordMarks?: number;
      vivaMarks?: number;
      quizMarks?: number;
      executionMarks?: number;
      programExecutionMarks?: number;
      outputMarks?: number;
      practicalConductionMarks?: number;
      deadlineMissedPenalty?: number;
      makeupApprovalOption?: MakeupApprovalOption;
      configuredMakeupPenalty?: number;
      remarks?: string;
    };
    if (!studentId || !experimentId || !completedDate) {
      res.status(400).json({ error: 'Student, experiment, and completedDate are required.' });
      return;
    }
    const studentStored = getUserByIdStored(studentId);
    const exp = getExperimentById(experimentId);
    if (!studentStored || !exp) {
      res.status(404).json({ error: 'Student or experiment not found.' });
      return;
    }
    const base = ensureEvaluationRecord(sanitizeUser(studentStored), exp);
    const enrichedBase: ExperimentEvaluationRecord = {
      ...base,
      makeupApprovalOption: makeupApprovalOption || base.makeupApprovalOption,
      configuredMakeupPenalty:
        makeupApprovalOption === 'authorized_no_penalty'
          ? 0
          : makeupApprovalOption === 'penalty_1'
          ? 1
          : makeupApprovalOption === 'penalty_2'
          ? 2
          : configuredMakeupPenalty !== undefined
          ? Number(configuredMakeupPenalty)
          : base.configuredMakeupPenalty,
    };
    const completed = applyMakeupCompletionEvaluation(enrichedBase, {
      completedDate,
      labRecordMarks,
      vivaMarks,
      quizMarks,
      executionMarks,
      programExecutionMarks,
      outputMarks,
      practicalConductionMarks,
      deadlineMissedPenalty,
      actorName: req.user!.name,
      remarks,
    });
    upsertExperimentEvaluationRecord(completed);
    syncEvaluationMarksToDailyReports(studentId, experimentId);
    syncLabHistoryFromEvaluation(studentId, experimentId);
    res.json({ evaluation: completed });
  });

  // --- Authorized Absence Permissions ---
  app.post('/api/permissions', requireRole('student'), (req: AuthedRequest, res) => {
    const user = req.user!;
    const {
      experimentId,
      dateOfAbsence,
      category,
      reason,
      eventName,
      eventDescription,
      attachmentName,
      attachmentType,
      attachmentDataUrl,
      remarks,
    } = req.body as {
      experimentId?: string;
      dateOfAbsence?: string;
      category?: AuthorizedAbsenceCategory;
      reason?: string;
      eventName?: string;
      eventDescription?: string;
      attachmentName?: string;
      attachmentType?: string;
      attachmentDataUrl?: string;
      remarks?: string;
    };

    const exp = experimentId ? getExperimentById(experimentId) : null;
    if (!exp || !dateOfAbsence || !category || !reason || !eventName) {
      res.status(400).json({ error: 'Experiment, absence date, category, event name, and reason are required.' });
      return;
    }

    const reqId = `perm-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const request: AuthorizedAbsenceRequest = {
      id: reqId,
      studentId: user.id,
      studentName: user.name,
      usn: user.usn || '',
      semesterNumber: user.semester || 5,
      batch: user.batch || 'Batch A',
      experimentId: exp.id,
      experimentNumber: exp.experimentNumber,
      experimentTitle: exp.title,
      subjectCode: exp.subjectCode,
      dateOfAbsence,
      category,
      reason: reason.trim(),
      eventName: eventName.trim(),
      eventDescription: (eventDescription || '').trim(),
      attachmentName,
      attachmentType,
      attachmentDataUrl,
      remarks,
      status: 'Pending Approval',
      requestedAt: nowIso,
    };
    upsertAuthorizedAbsenceRequest(request);

    const baseEval = ensureEvaluationRecord(user, exp, undefined, dateOfAbsence);
    const updatedEval = recalculateEvaluationRecord({
      ...baseEval,
      originalLabDate: dateOfAbsence,
      attendanceStatus: 'Authorized Academic Absence',
      absenceCategory: category,
      permissionRequestId: request.id,
      permissionStatus: 'Pending Approval',
      lastUpdatedAt: nowIso,
      auditTrail: appendAuditEntry(
        baseEval,
        user.name,
        'student',
        'Permission Request Submitted',
        baseEval.permissionStatus,
        'Pending Approval',
        `${category}: ${eventName}`
      ),
    });
    upsertExperimentEvaluationRecord(updatedEval);

    const facultyNotif: FacultyNotificationItem = {
      id: `fnot-perm-${Date.now()}`,
      title: `Authorized Absence Request: ${user.name}`,
      description: `${user.name} (${user.usn}) requested authorized absence for Exp #${exp.experimentNumber} (${category}: ${eventName}).`,
      category: 'announcement',
      timestamp: 'Just now',
      isRead: false,
      priority: 'important',
      studentName: user.name,
      usn: user.usn,
      assignmentName: exp.title,
      semesterNumber: user.semester || 5,
      batch: user.batch || 'Batch A',
    };
    upsertFacultyNotification(facultyNotif);

    addSystemActivity(
      user,
      'Authorized Absence Requested',
      `${category}: ${eventName} for Exp #${exp.experimentNumber}`,
      'info'
    );

    res.status(201).json({
      success: true,
      message: 'Authorized absence permission request submitted to faculty.',
      request,
      experimentEvaluation: updatedEval,
      facultyNotification: facultyNotif,
    });
  });

  app.post('/api/permissions/:id/review', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const reqObj = getAuthorizedAbsenceRequests().find((r) => r.id === req.params.id);
    if (!reqObj) {
      res.status(404).json({ error: 'Permission request not found.' });
      return;
    }
    const access = checkTeacherCohortEvalAccess(req.user!, reqObj.semesterNumber, reqObj.batch);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason });
      return;
    }
    const {
      decision,
      facultyRemarks,
      deadlineDate,
      scheduledMakeupDate,
      assignMakeupLab,
      penaltyAmount,
    } = req.body as {
      decision?: 'Approved Authorized Absence' | 'Rejected';
      facultyRemarks?: string;
      deadlineDate?: string;
      scheduledMakeupDate?: string;
      assignMakeupLab?: boolean;
      penaltyAmount?: number;
    };
    if (decision !== 'Approved Authorized Absence' && decision !== 'Rejected') {
      res.status(400).json({ error: 'Invalid decision.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const today = nowIso.split('T')[0];
    const studentStored = getUserByIdStored(reqObj.studentId);
    const exp = getExperimentById(reqObj.experimentId);
    const subjects = getSubjects();
    const subject = exp
      ? subjects.find((s) => s.id === exp.subjectId || s.code === exp.subjectCode)
      : subjects.find((s) => s.code === reqObj.subjectCode);

    const shouldAssignMakeup =
      decision === 'Approved Authorized Absence' &&
      (assignMakeupLab === true || Boolean(scheduledMakeupDate));

    const effectivePenalty =
      penaltyAmount !== undefined && Number.isFinite(Number(penaltyAmount))
        ? Math.max(0, Math.min(30, roundTo2(Number(penaltyAmount))))
        : 0;

    let assignedSession: LabSession | null = null;
    let assignedMakeupReq: MakeupLabRequest | null = null;

    if (shouldAssignMakeup && studentStored && exp) {
      const cleanStu = sanitizeUser(studentStored);
      const effectiveDate = scheduledMakeupDate || deadlineDate || today;
      const existingSession = getLabSessions().find(
        (ls) =>
          ls.isMakeup &&
          ls.status === 'ongoing' &&
          ls.experimentId === exp.id &&
          ls.allowedStudentIds?.includes(cleanStu.id)
      );
      assignedSession = existingSession || {
        id: `ls-makeup-${Date.now()}`,
        title: `Make-up Lab: ${exp.title}`,
        subjectId: subject?.id || exp.subjectId || 'sub-is504',
        subjectName: subject?.name || exp.subjectCode,
        subjectCode: exp.subjectCode,
        semesterNumber: reqObj.semesterNumber,
        batch: reqObj.batch,
        experimentId: exp.id,
        experimentName: exp.title,
        programmingLanguage: exp.programmingLanguage,
        teacherId: req.user!.id,
        teacherName: req.user!.name,
        startDate: effectiveDate,
        startTime: '14:00',
        endTime: '16:00',
        durationMinutes: 120,
        startedAt: nowIso,
        instructions:
          (facultyRemarks || '').trim() ||
          `Authorized absence make-up lab (${reqObj.category}: ${reqObj.eventName}) assigned to ${reqObj.studentName}.`,
        isCopyPasteRestricted: true,
        status: 'ongoing',
        createdAt: nowIso,
        isMakeup: true,
        allowedStudentIds: [reqObj.studentId],
      };
      upsertLabSession(assignedSession);
      syncLabHistoryOnSessionStart(assignedSession);

      const approvalOpt: MakeupApprovalOption | undefined =
        effectivePenalty === 0
          ? 'authorized_no_penalty'
          : effectivePenalty === 1
          ? 'penalty_1'
          : effectivePenalty === 2
          ? 'penalty_2'
          : undefined;

      const existingMk = getMakeupRequests().find(
        (m) => m.studentId === reqObj.studentId && m.experimentId === reqObj.experimentId
      );
      assignedMakeupReq = {
        id: existingMk?.id || `mk-auth-${Date.now()}`,
        studentId: reqObj.studentId,
        studentName: reqObj.studentName,
        usn: reqObj.usn,
        semesterNumber: reqObj.semesterNumber,
        batch: reqObj.batch,
        experimentId: exp.id,
        experimentName: exp.title,
        subjectCode: exp.subjectCode,
        subjectName: subject?.name || exp.subjectCode,
        programmingLanguage: exp.programmingLanguage,
        missedLabDate: reqObj.dateOfAbsence,
        reason: `${reqObj.category}: ${reqObj.reason} (${reqObj.eventName})`,
        preferredSlot: 'Authorized Absence Make-up Slot',
        status: 'Approved',
        requestedAt: reqObj.requestedAt,
        reviewedBy: req.user!.name,
        reviewedAt: nowIso,
        facultyRemarks:
          (facultyRemarks || '').trim() ||
          `Authorized Absence Approved (${reqObj.category}) · ${effectivePenalty === 0 ? '0 Penalty' : `-${effectivePenalty} Mark(s)`}`,
        makeupLabSessionId: assignedSession.id,
        scheduledMakeupDate: effectiveDate,
        completionDeadline: deadlineDate || effectiveDate,
        absenceCategory: reqObj.category,
        approvalOption: approvalOpt,
        approvedPenalty:
          effectivePenalty === 0 || effectivePenalty === 1 || effectivePenalty === 2
            ? effectivePenalty
            : undefined,
      };
      upsertMakeupRequest(assignedMakeupReq);
    }

    const updatedReq: AuthorizedAbsenceRequest = {
      ...reqObj,
      status: decision,
      facultyRemarks: facultyRemarks || '',
      reviewedBy: req.user!.name,
      reviewedAt: nowIso,
      approvedDeadline: deadlineDate,
      makeupScheduledDate: scheduledMakeupDate || assignedSession?.startDate,
      makeupLabSessionId: assignedSession?.id || reqObj.makeupLabSessionId,
    };
    upsertAuthorizedAbsenceRequest(updatedReq);

    let updatedEval: ExperimentEvaluationRecord | null = null;
    if (studentStored && exp) {
      const baseEval = ensureEvaluationRecord(sanitizeUser(studentStored), exp, undefined, reqObj.dateOfAbsence);
      updatedEval = applyAuthorizedPermissionDecision(
        baseEval,
        updatedReq,
        decision,
        req.user!.name,
        facultyRemarks || '',
        deadlineDate,
        scheduledMakeupDate || assignedSession?.startDate
      );
      if (decision === 'Approved Authorized Absence') {
        const approvalOpt: MakeupApprovalOption | undefined =
          effectivePenalty === 0
            ? 'authorized_no_penalty'
            : effectivePenalty === 1
            ? 'penalty_1'
            : effectivePenalty === 2
            ? 'penalty_2'
            : undefined;
        updatedEval = recalculateEvaluationRecord({
          ...updatedEval,
          absenceReasonChecked: `${reqObj.category}: ${reqObj.reason}`,
          makeupRequestId: assignedMakeupReq?.id || updatedEval.makeupRequestId,
          makeupLabSessionId: assignedSession?.id || updatedEval.makeupLabSessionId,
          makeupApprovalOption: approvalOpt,
          configuredMakeupPenalty: effectivePenalty,
        });
      }
      upsertExperimentEvaluationRecord(updatedEval);
      syncEvaluationMarksToDailyReports(reqObj.studentId, exp.id);
      syncLabHistoryFromEvaluation(reqObj.studentId, exp.id);
    }

    const studentNotif: StudentNotificationItem = {
      id: `snot-perm-${Date.now()}`,
      studentId: reqObj.studentId,
      title:
        decision === 'Approved Authorized Absence'
          ? assignedSession
            ? `Authorized Absence Approved & Make-up Lab Assigned`
            : 'Authorized Absence Approved'
          : 'Authorized Absence Request Rejected',
      description:
        decision === 'Approved Authorized Absence'
          ? assignedSession
            ? `Approved by ${req.user!.name} for "${reqObj.eventName}" (Exp #${reqObj.experimentNumber}). Make-up lab assigned for ${updatedReq.makeupScheduledDate || deadlineDate || 'your rescheduled slot'} (${effectivePenalty === 0 ? '0 penalty' : `-${effectivePenalty} mark(s)`}).${facultyRemarks ? ` Remarks: ${facultyRemarks}` : ''}`
            : `Approved by ${req.user!.name} for "${reqObj.eventName}" (Exp #${reqObj.experimentNumber}). Complete make-up by ${deadlineDate || 'assigned date'} for 0 absence penalty.${facultyRemarks ? ` Remarks: ${facultyRemarks}` : ''}`
          : `Request for "${reqObj.eventName}" (Exp #${reqObj.experimentNumber}) was rejected by ${req.user!.name}. Remarks: ${facultyRemarks || 'Contact faculty for make-up scheduling.'}`,
      category: 'lab',
      timestamp: 'Just now',
      isRead: false,
      priority: 'urgent',
      assignmentName: reqObj.experimentTitle,
    };
    upsertStudentNotification(studentNotif);

    addSystemActivity(
      req.user!,
      'Reviewed Permission Request',
      `${reqObj.usn} Exp #${reqObj.experimentNumber}: ${decision}${assignedSession ? ' + Make-up Lab Assigned' : ''}`,
      decision === 'Approved Authorized Absence' ? 'success' : 'warning'
    );

    res.json({
      request: updatedReq,
      experimentEvaluation: updatedEval,
      studentNotification: studentNotif,
      labSession: assignedSession,
      makeupRequest: assignedMakeupReq,
    });
  });

  // --- Make-up Lab Requests ---
  app.post('/api/makeup', requireRole('student'), (req: AuthedRequest, res) => {
    const user = req.user!;
    const { experimentId, missedLabDate, reason, preferredSlot } = req.body as {
      experimentId?: string;
      missedLabDate?: string;
      reason?: string;
      preferredSlot?: string;
    };
    const exp = experimentId ? getExperimentById(experimentId) : null;
    if (!exp || !missedLabDate || !reason) {
      res.status(400).json({ error: 'Experiment, missed date, and reason are required.' });
      return;
    }
    const subjects = getSubjects();
    const subject = subjects.find((s) => s.id === exp.subjectId || s.code === exp.subjectCode);
    const nowIso = new Date().toISOString();
    const mkReq: MakeupLabRequest = {
      id: `mk-${Date.now()}`,
      studentId: user.id,
      studentName: user.name,
      usn: user.usn || '',
      semesterNumber: user.semester || 5,
      batch: user.batch || 'Batch A',
      experimentId: exp.id,
      experimentName: exp.title,
      subjectCode: exp.subjectCode,
      subjectName: subject?.name || exp.subjectCode,
      programmingLanguage: exp.programmingLanguage,
      missedLabDate,
      reason: reason.trim(),
      preferredSlot: (preferredSlot || 'Next Lab Makeup Slot').trim(),
      status: 'Pending',
      requestedAt: nowIso,
    };
    upsertMakeupRequest(mkReq);

    const baseEval = ensureEvaluationRecord(user, exp, undefined, missedLabDate);
    const isAuth =
      baseEval.permissionStatus === 'Approved Authorized Absence' ||
      baseEval.attendanceStatus === 'Authorized Academic Absence';
    const updatedEval = recalculateEvaluationRecord({
      ...baseEval,
      originalLabDate: missedLabDate,
      attendanceStatus: isAuth ? 'Authorized Academic Absence' : 'Make-up Lab Pending',
      absenceCategory: isAuth ? baseEval.absenceCategory : 'Regular Absence',
      makeupRequestId: mkReq.id,
      makeupStatus: 'Pending',
      lastUpdatedAt: nowIso,
      auditTrail: appendAuditEntry(
        baseEval,
        user.name,
        'student',
        'Make-up Lab Requested',
        baseEval.makeupStatus,
        'Pending',
        reason.trim()
      ),
    });
    upsertExperimentEvaluationRecord(updatedEval);

    const facultyNotif: FacultyNotificationItem = {
      id: `fnot-mk-${Date.now()}`,
      title: `Make-up Lab Request: ${user.name}`,
      description: `${user.name} (${user.usn}) requested a make-up session for ${exp.title} (Missed: ${missedLabDate}).`,
      category: 'session',
      timestamp: 'Just now',
      isRead: false,
      priority: 'important',
      studentName: user.name,
      usn: user.usn,
      assignmentName: exp.title,
      semesterNumber: user.semester || 5,
      batch: user.batch || 'Batch A',
    };
    upsertFacultyNotification(facultyNotif);

    res.status(201).json({
      success: true,
      message: 'Make-up lab request sent to faculty. Status set to Pending.',
      makeupRequest: mkReq,
      experimentEvaluation: updatedEval,
      facultyNotification: facultyNotif,
    });
  });

  app.post('/api/makeup/:id/approve', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const mkReq = getMakeupRequests().find((r) => r.id === req.params.id);
    if (!mkReq) {
      res.status(404).json({ error: 'Make-up request not found.' });
      return;
    }
    const {
      facultyRemarks,
      scheduledMakeupDate,
      completionDeadline,
      penaltyAmount,
      approvalOption,
    } = req.body as {
      facultyRemarks?: string;
      scheduledMakeupDate?: string;
      completionDeadline?: string;
      penaltyAmount?: number;
      approvalOption?: MakeupApprovalOption;
    };

    const resolvedOption: MakeupApprovalOption =
      approvalOption === 'authorized_no_penalty' ||
      approvalOption === 'penalty_1' ||
      approvalOption === 'penalty_2'
        ? approvalOption
        : Number(penaltyAmount) === 0
        ? 'authorized_no_penalty'
        : Number(penaltyAmount) === 1
        ? 'penalty_1'
        : 'penalty_2';

    const resolvedPenalty: 0 | 1 | 2 =
      resolvedOption === 'authorized_no_penalty'
        ? 0
        : resolvedOption === 'penalty_1'
        ? 1
        : 2;

    const exp = getExperimentById(mkReq.experimentId);
    const subject = getSubjects().find(
      (s) => s.code === mkReq.subjectCode || (exp && s.id === exp.subjectId)
    );
    const nowIso = new Date().toISOString();
    const today = nowIso.split('T')[0];

    // Create ongoing makeup LabSession unlocked specifically for this student
    const makeupSession: LabSession = {
      id: `ls-makeup-${Date.now()}`,
      title: `Make-up Lab: ${mkReq.experimentName}`,
      subjectId: subject?.id || exp?.subjectId || 'sub-is504',
      subjectName: mkReq.subjectName,
      subjectCode: mkReq.subjectCode,
      semesterNumber: mkReq.semesterNumber,
      batch: mkReq.batch,
      experimentId: mkReq.experimentId,
      experimentName: mkReq.experimentName,
      programmingLanguage: mkReq.programmingLanguage,
      teacherId: req.user!.id,
      teacherName: req.user!.name,
      startDate: scheduledMakeupDate || today,
      startTime: '14:00',
      endTime: '16:00',
      durationMinutes: 120,
      startedAt: nowIso,
      instructions: `Approved make-up lab session for ${mkReq.studentName} (${mkReq.usn}).`,
      isCopyPasteRestricted: true,
      status: 'ongoing',
      createdAt: nowIso,
      isMakeup: true,
      allowedStudentIds: [mkReq.studentId],
    };
    upsertLabSession(makeupSession);

    const penaltyLabel =
      resolvedPenalty === 0
        ? 'Option A: Authorized Request (0 Mark Penalty)'
        : resolvedPenalty === 1
        ? 'Option B: Approved Make-up (-1 Mark Deduction)'
        : 'Option B: Approved Make-up (-2 Marks Deduction)';

    const updatedReq: MakeupLabRequest = {
      ...mkReq,
      status: 'Approved',
      reviewedBy: req.user!.name,
      reviewedAt: nowIso,
      facultyRemarks: facultyRemarks || `Make-up lab access approved (${penaltyLabel}).`,
      makeupLabSessionId: makeupSession.id,
      scheduledMakeupDate: scheduledMakeupDate || today,
      completionDeadline: completionDeadline || scheduledMakeupDate || today,
      approvalOption: resolvedOption,
      approvedPenalty: resolvedPenalty,
    };
    upsertMakeupRequest(updatedReq);

    let updatedEval: ExperimentEvaluationRecord | null = null;
    const studentStored = getUserByIdStored(mkReq.studentId);
    if (studentStored && exp) {
      const baseEval = ensureEvaluationRecord(sanitizeUser(studentStored), exp, undefined, mkReq.missedLabDate);
      const isAuth =
        baseEval.permissionStatus === 'Approved Authorized Absence' ||
        baseEval.attendanceStatus === 'Authorized Academic Absence';
      const preservedOrig: ExperimentAttendanceStatus =
        baseEval.originalAttendanceStatus &&
        baseEval.originalAttendanceStatus !== 'Make-up Lab Completed' &&
        baseEval.originalAttendanceStatus !== 'Make-up Lab Pending'
          ? baseEval.originalAttendanceStatus
          : isAuth
          ? 'Authorized Academic Absence'
          : 'Regular Absent';

      updatedEval = recalculateEvaluationRecord({
        ...baseEval,
        originalLabDate: mkReq.missedLabDate || baseEval.originalLabDate,
        originalAttendanceStatus: preservedOrig,
        attendanceStatus: isAuth ? 'Authorized Academic Absence' : 'Make-up Lab Pending',
        makeupRequestId: updatedReq.id,
        makeupStatus: 'Approved',
        makeupApprovalOption: resolvedOption,
        makeupScheduledDate: updatedReq.scheduledMakeupDate,
        makeupDeadline: updatedReq.completionDeadline,
        configuredMakeupPenalty: resolvedPenalty,
        facultyRemarks: updatedReq.facultyRemarks,
        lastUpdatedAt: nowIso,
        auditTrail: appendAuditEntry(
          baseEval,
          req.user!.name,
          req.user!.role,
          'Make-up Approved & Unlocked',
          baseEval.makeupStatus,
          `Approved (${penaltyLabel})`,
          updatedReq.facultyRemarks || 'Make-up session unlocked (original absence record preserved)'
        ),
      });
      upsertExperimentEvaluationRecord(updatedEval);
    }

    const studentNotif: StudentNotificationItem = {
      id: `snot-mk-${Date.now()}`,
      studentId: mkReq.studentId,
      title: 'Make-up Lab Access Unlocked',
      description: `Faculty approved make-up lab for "${mkReq.experimentName}" (${penaltyLabel}). Open Coding Workspace to execute and submit.`,
      category: 'lab',
      timestamp: 'Just now',
      isRead: false,
      priority: 'urgent',
      assignmentName: mkReq.experimentName,
    };
    upsertStudentNotification(studentNotif);

    addSystemActivity(
      req.user!,
      'Approved Make-up Request',
      `Unlocked make-up session for ${mkReq.usn} (${mkReq.experimentName}) · ${penaltyLabel}`,
      'success'
    );

    res.json({
      makeupRequest: updatedReq,
      labSession: makeupSession,
      experimentEvaluation: updatedEval,
      studentNotification: studentNotif,
    });
  });

  app.post('/api/makeup/:id/reject', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const mkReq = getMakeupRequests().find((r) => r.id === req.params.id);
    if (!mkReq) {
      res.status(404).json({ error: 'Make-up request not found.' });
      return;
    }
    const { facultyRemarks } = req.body as { facultyRemarks?: string };
    const nowIso = new Date().toISOString();
    const updatedReq: MakeupLabRequest = {
      ...mkReq,
      status: 'Rejected',
      reviewedBy: req.user!.name,
      reviewedAt: nowIso,
      facultyRemarks: facultyRemarks || 'Make-up request declined.',
    };
    upsertMakeupRequest(updatedReq);

    let updatedEval: ExperimentEvaluationRecord | null = null;
    const studentStored = getUserByIdStored(mkReq.studentId);
    const exp = getExperimentById(mkReq.experimentId);
    if (studentStored && exp) {
      const baseEval = ensureEvaluationRecord(sanitizeUser(studentStored), exp);
      updatedEval = recalculateEvaluationRecord({
        ...baseEval,
        attendanceStatus: 'Regular Absent',
        absenceCategory: 'Regular Absence',
        makeupStatus: 'Rejected',
        facultyRemarks: updatedReq.facultyRemarks,
        lastUpdatedAt: nowIso,
        auditTrail: appendAuditEntry(
          baseEval,
          req.user!.name,
          req.user!.role,
          'Make-up Request Rejected',
          baseEval.makeupStatus,
          'Rejected',
          updatedReq.facultyRemarks || 'Rejected'
        ),
      });
      upsertExperimentEvaluationRecord(updatedEval);
    }

    const studentNotif: StudentNotificationItem = {
      id: `snot-mk-rej-${Date.now()}`,
      studentId: mkReq.studentId,
      title: `Make-up Request Declined: ${mkReq.experimentName}`,
      description: `Faculty (${req.user!.name}) declined your make-up request for "${mkReq.experimentName}". Remarks: ${updatedReq.facultyRemarks}`,
      category: 'lab',
      timestamp: 'Just now',
      isRead: false,
      priority: 'important',
      assignmentName: mkReq.experimentName,
    };
    upsertStudentNotification(studentNotif);

    res.json({
      makeupRequest: updatedReq,
      experimentEvaluation: updatedEval,
      studentNotification: studentNotif,
    });
  });

  // --- Faculty-Controlled Attendance Management ---
  app.post('/api/attendance/submit', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const faculty = req.user!;
    const { date, labSessionId, semesterNumber, batch, experimentId, entries } = req.body as {
      date?: string;
      labSessionId?: string;
      semesterNumber?: number;
      batch?: BatchName;
      experimentId?: string;
      entries?: Array<{ studentId: string; studentName: string; usn: string; status: 'Present' | 'Absent' }>;
    };

    const labSession = labSessionId ? getLabSessionById(labSessionId) : null;
    const exp = experimentId ? getExperimentById(experimentId) : null;
    if (!date || !labSession || !exp || !batch || !Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ error: 'Date, labSessionId, batch, experimentId, and student entries are required.' });
      return;
    }

    const semNum = Number(semesterNumber || labSession.semesterNumber);
    const attAccess = checkTeacherCohortEvalAccess(faculty, semNum, batch);
    if (!attAccess.allowed) {
      res.status(403).json({ error: attAccess.reason || 'Not authorized to submit attendance for this cohort.' });
      return;
    }

    const sheet = createLockedAttendanceSheet({
      date,
      labSession,
      semesterNumber: semNum,
      batch,
      experiment: exp,
      faculty,
      entries,
    });

    const existing = getLabAttendanceSheetById(sheet.id);
    if (existing?.isLocked) {
      res.status(409).json({
        error: `Attendance for ${date} (${batch}, Exp #${exp.experimentNumber}) is already submitted and locked. Use Edit Attendance.`,
        sheet: existing,
      });
      return;
    }

    upsertLabAttendanceSheet(sheet);

    // Sync attendance status onto ExperimentEvaluationRecord & StudentLabSession
    const syncedEvaluations: ExperimentEvaluationRecord[] = [];
    for (const entry of sheet.entries) {
      const stStored = getUserByIdStored(entry.studentId);
      if (!stStored) continue;
      const baseEval = ensureEvaluationRecord(sanitizeUser(stStored), exp, labSession.id, date);
      const isAuthApproved = baseEval.permissionStatus === 'Approved Authorized Absence';
      const nextAtt: ExperimentAttendanceStatus =
        entry.status === 'Present'
          ? 'Present'
          : isAuthApproved
          ? 'Authorized Academic Absence'
          : 'Regular Absent';

      const updatedEval = recalculateEvaluationRecord({
        ...baseEval,
        originalLabDate: date,
        originalAttendanceStatus: nextAtt,
        attendanceStatus: nextAtt,
        executionMarks:
          entry.status === 'Absent' && baseEval.attendanceStatus !== 'Make-up Lab Completed'
            ? 0
            : baseEval.executionMarks,
        absenceCategory:
          entry.status === 'Absent' && !isAuthApproved ? 'Regular Absence' : baseEval.absenceCategory,
        lastUpdatedAt: sheet.submittedAt,
        auditTrail: appendAuditEntry(
          baseEval,
          faculty.name,
          faculty.role,
          'Faculty Attendance Submitted',
          baseEval.attendanceStatus,
          nextAtt,
          `Locked attendance for ${date} (${labSession.title})`
        ),
      });
      upsertExperimentEvaluationRecord(updatedEval);
      syncedEvaluations.push(updatedEval);

      // Update live monitoring status if StudentLabSession exists
      const sls = getStudentLabSessions().find(
        (s) => s.studentId === entry.studentId && s.labSessionId === labSession.id
      );
      if (sls) {
        upsertStudentLabSession({
          ...sls,
          activityStatus: entry.status === 'Absent' ? 'Absent' : sls.activityStatus === 'Absent' ? 'Viewing' : sls.activityStatus,
        });
      }
    }

    syncAttendanceSheetToDailyReports(sheet);
    syncLabHistoryOnAttendanceSheet(sheet);

    addSystemActivity(
      faculty,
      'Attendance Submitted & Locked',
      `${sheet.date} · Sem ${sheet.semesterNumber} ${sheet.batch} Exp #${sheet.experimentNumber} (${entries.filter((e) => e.status === 'Present').length}/${entries.length} Present)`,
      'success'
    );

    res.status(201).json({
      success: true,
      message: `Attendance locked for ${sheet.date} (${sheet.batch}, Exp #${sheet.experimentNumber}).`,
      sheet,
      evaluations: syncedEvaluations,
    });
  });

  app.put('/api/attendance/:sheetId', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const faculty = req.user!;
    const existing = getLabAttendanceSheetById(req.params.sheetId);
    if (!existing) {
      res.status(404).json({ error: 'Attendance sheet not found.' });
      return;
    }

    if (faculty.role !== 'admin') {
      const check = canFacultyEditAttendanceSheet(faculty, existing);
      if (!check.allowed) {
        res.status(403).json({ error: check.reason || 'Not authorized to edit this attendance sheet.' });
        return;
      }
    }

    const { entries, reason } = req.body as {
      entries?: Array<{ studentId: string; studentName: string; usn: string; status: 'Present' | 'Absent' }>;
      reason?: string;
    };
    if (!Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ error: 'Updated student entries are required.' });
      return;
    }

    const updatedSheet = updateLockedAttendanceSheet({
      existing,
      faculty,
      updatedEntries: entries,
      reason: reason || 'Faculty verified and updated locked attendance',
    });
    upsertLabAttendanceSheet(updatedSheet);

    const exp = getExperimentById(updatedSheet.experimentId);
    const syncedEvaluations: ExperimentEvaluationRecord[] = [];
    if (exp) {
      for (const entry of updatedSheet.entries) {
        const stStored = getUserByIdStored(entry.studentId);
        if (!stStored) continue;
        const baseEval = ensureEvaluationRecord(
          sanitizeUser(stStored),
          exp,
          updatedSheet.labSessionId,
          updatedSheet.date
        );
        const isAuthApproved = baseEval.permissionStatus === 'Approved Authorized Absence';
        const nextAtt: ExperimentAttendanceStatus =
          entry.status === 'Present'
            ? 'Present'
            : isAuthApproved
            ? 'Authorized Academic Absence'
            : 'Regular Absent';
        const updatedEval = recalculateEvaluationRecord({
          ...baseEval,
          originalAttendanceStatus: nextAtt,
          attendanceStatus: nextAtt,
          executionMarks:
            entry.status === 'Absent' && baseEval.attendanceStatus !== 'Make-up Lab Completed'
              ? 0
              : baseEval.executionMarks,
          absenceCategory: entry.status === 'Present' ? 'None' : isAuthApproved ? baseEval.absenceCategory : 'Regular Absence',
          lastUpdatedAt: updatedSheet.lastModifiedAt,
          auditTrail: appendAuditEntry(
            baseEval,
            faculty.name,
            faculty.role,
            'Faculty Attendance Edited',
            baseEval.attendanceStatus,
            nextAtt,
            reason || 'Edited locked attendance sheet'
          ),
        });
        upsertExperimentEvaluationRecord(updatedEval);
        syncedEvaluations.push(updatedEval);

        const sls = getStudentLabSessions().find(
          (s) => s.studentId === entry.studentId && s.labSessionId === updatedSheet.labSessionId
        );
        if (sls) {
          upsertStudentLabSession({
            ...sls,
            activityStatus:
              entry.status === 'Absent'
                ? 'Absent'
                : sls.activityStatus === 'Absent'
                ? 'Viewing'
                : sls.activityStatus,
          });
        }
      }
    }

    syncAttendanceSheetToDailyReports(updatedSheet);
    syncLabHistoryOnAttendanceSheet(updatedSheet);

    addSystemActivity(
      faculty,
      'Locked Attendance Modified',
      `Updated ${updatedSheet.date} Sem ${updatedSheet.semesterNumber} ${updatedSheet.batch}: ${reason || 'Verified'}`,
      'info'
    );

    res.json({
      success: true,
      message: 'Locked attendance updated and audit trail saved.',
      sheet: updatedSheet,
      evaluations: syncedEvaluations,
    });
  });

  // --- Lab Session Management (Teacher / Admin) ---
  app.post('/api/sessions', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const body = req.body as Partial<LabSession>;
    const subject = getSubjects().find((s) => s.id === body.subjectId);
    const exp = body.experimentId ? getExperimentById(body.experimentId) : null;
    const nowIso = new Date().toISOString();

    const activityMode: 'viva' | 'quiz' =
      body.evaluationActivityType === 'viva' ? 'viva' : 'quiz';

    const newLs: LabSession = {
      id: `ls-${Date.now()}`,
      title: body.title || `${subject?.code || 'LAB'}: ${exp?.title || 'Practical Session'}`,
      subjectId: body.subjectId || subject?.id || 'sub-is504',
      subjectName: body.subjectName || subject?.name || 'Laboratory Course',
      subjectCode: body.subjectCode || subject?.code || 'IS504',
      semesterNumber: Number(body.semesterNumber || 5),
      batch: body.batch || 'Batch A',
      experimentId: body.experimentId || exp?.id || 'exp-01',
      experimentName: body.experimentName || exp?.title || 'Practical Experiment',
      programmingLanguage: body.programmingLanguage || exp?.programmingLanguage || 'python',
      teacherId: req.user!.id,
      teacherName: req.user!.name,
      startDate: body.startDate || nowIso.split('T')[0],
      startTime: body.startTime || '09:00',
      endTime: body.endTime || '11:00',
      durationMinutes: Number(body.durationMinutes || 120),
      instructions: body.instructions || 'Follow standard SmartLab coding integrity guidelines.',
      isCopyPasteRestricted: body.isCopyPasteRestricted ?? true,
      evaluationActivityType: activityMode,
      status: 'scheduled',
      createdAt: nowIso,
    };
    upsertLabSession(newLs);
    addSystemActivity(req.user!, 'Scheduled Lab Session', `${newLs.title} (${newLs.batch})`, 'success');
    res.status(201).json({ session: newLs });
  });

  app.post('/api/sessions/start-batch', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const {
      semesterNumber,
      batch,
      durationMinutes,
      subjectId,
      experimentId,
      programmingLanguage,
      title,
      isCopyPasteRestricted,
      evaluationActivityType,
    } = req.body as {
      semesterNumber?: number;
      batch?: BatchName;
      durationMinutes?: number;
      subjectId?: string;
      experimentId?: string;
      programmingLanguage?: SupportedLanguage;
      title?: string;
      isCopyPasteRestricted?: boolean;
      evaluationActivityType?: 'viva' | 'quiz';
    };

    const sem = Number(semesterNumber || 5);
    const targetBatch = batch || 'Batch A';
    const activityMode: 'viva' | 'quiz' =
      evaluationActivityType === 'viva' ? 'viva' : 'quiz';

    // End any existing ongoing session for this semester+batch if another starts
    const allSessions = getLabSessions();
    const endedIso = new Date().toISOString();
    for (const ls of allSessions) {
      if (ls.status === 'ongoing' && !ls.isMakeup && ls.semesterNumber === sem && ls.batch === targetBatch) {
        const closedSession: LabSession = { ...ls, status: 'completed', endedAt: endedIso };
        upsertLabSession(closedSession);
        syncLabHistoryOnSessionEnd(closedSession, endedIso);
      }
    }

    const exp = experimentId
      ? getExperimentById(experimentId)
      : getExperiments()[0] || null;
    const sub =
      getSubjects().find((s) => s.id === subjectId || s.code === exp?.subjectCode) ||
      getSubjects()[0];
    const nowIso = new Date().toISOString();

    const newSession: LabSession = {
      id: `ls-live-${Date.now()}`,
      title: title || `${sub?.code || 'LAB'}: ${exp?.title || 'Live Practical Session'}`,
      subjectId: sub?.id || 'sub-is504',
      subjectName: sub?.name || 'Laboratory',
      subjectCode: sub?.code || 'IS504',
      semesterNumber: sem,
      batch: targetBatch,
      experimentId: exp?.id || 'exp-01',
      experimentName: exp?.title || 'Practical Lab',
      programmingLanguage: programmingLanguage || exp?.programmingLanguage || 'python',
      teacherId: req.user!.id,
      teacherName: req.user!.name,
      startDate: nowIso.split('T')[0],
      startTime: new Date().toTimeString().slice(0, 5),
      endTime: new Date(Date.now() + (durationMinutes || 120) * 60000).toTimeString().slice(0, 5),
      durationMinutes: Number(durationMinutes || 120),
      startedAt: nowIso,
      instructions: 'Live batch laboratory session started by faculty.',
      isCopyPasteRestricted: isCopyPasteRestricted ?? true,
      evaluationActivityType: activityMode,
      status: 'ongoing',
      createdAt: nowIso,
    };
    upsertLabSession(newSession);
    if (newSession.status === 'ongoing') {
      syncLabHistoryOnSessionStart(newSession);
    }

    // Initialize StudentLabSession rows for enrolled students in this semester + batch
    const batchStudents = getAllUsersSanitized().filter(
      (u) => u.role === 'student' && (u.semester || 5) === sem && (u.batch || 'Batch A') === targetBatch
    );
    const createdMonitoring: StudentLabSession[] = [];
    for (const s of batchStudents) {
      const sls: StudentLabSession = {
        id: `sls-${newSession.id}-${s.id}`,
        studentId: s.id,
        studentName: s.name,
        usn: s.usn || '',
        semesterNumber: sem,
        batch: targetBatch,
        labSessionId: newSession.id,
        experimentName: newSession.experimentName,
        subjectName: newSession.subjectName,
        programmingLanguage: newSession.programmingLanguage,
        sessionStartTime: nowIso,
        loginTime: 'Not Logged In',
        totalDurationSeconds: 0,
        activeTimeSeconds: 0,
        idleTimeSeconds: 0,
        compilationAttempts: 0,
        successfulCompilations: 0,
        failedCompilations: 0,
        programExecutions: 0,
        executionErrors: 0,
        clipboardViolationCount: 0,
        lastInteractionTime: nowIso,
        status: 'idle',
        activityStatus: 'Absent',
        sessionDurationMinutes: newSession.durationMinutes || 120,
        remainingSeconds: (newSession.durationMinutes || 120) * 60,
        testCasesPassed: 0,
        totalTestCases: exp?.testCases.length || 3,
        submissionCount: 0,
        assignmentStatus: 'Not Started',
        currentCode: exp?.starterCode || '',
        isSimulated: false,
      };
      upsertStudentLabSession(sls);
      createdMonitoring.push(sls);

      if (exp) {
        const curEval = ensureEvaluationRecord(s, exp, newSession.id, newSession.startDate);
        if (curEval.selectedActivityType !== activityMode) {
          upsertExperimentEvaluationRecord(
            recalculateEvaluationRecord({
              ...curEval,
              selectedActivityType: activityMode,
              lastUpdatedAt: nowIso,
            })
          );
        }
      }
    }

    addSystemActivity(
      req.user!,
      'Started Batch Lab Session',
      `Live: ${newSession.title} (Sem ${sem} ${targetBatch} · ${activityMode === 'viva' ? 'Viva' : 'Quiz'} /5)`,
      'success'
    );

    res.status(201).json({
      success: true,
      message: `Started live lab session for Sem ${sem} ${targetBatch} (${activityMode === 'viva' ? 'Conduct Viva – 5 Marks' : 'Conduct Quiz – 5 Marks'}).`,
      session: newSession,
      studentLabSessions: createdMonitoring,
    });
  });

  app.post('/api/sessions/:id/end', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const ls = getLabSessionById(req.params.id);
    if (!ls) {
      res.status(404).json({ error: 'Lab session not found.' });
      return;
    }
    const endedAt = new Date().toISOString();
    const updated: LabSession = {
      ...ls,
      status: 'completed',
      endedAt,
    };
    upsertLabSession(updated);
    syncLabHistoryOnSessionEnd(updated, endedAt);
    addSystemActivity(req.user!, 'Ended Lab Session', updated.title, 'info');
    res.json({ session: updated });
  });

  app.patch('/api/sessions/:id/status', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const ls = getLabSessionById(req.params.id);
    if (!ls) {
      res.status(404).json({ error: 'Lab session not found.' });
      return;
    }
    const { status } = req.body as { status?: LabSession['status'] };
    if (!status || !['scheduled', 'ongoing', 'completed'].includes(status)) {
      res.status(400).json({ error: 'Invalid session status.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const updated: LabSession = {
      ...ls,
      status,
      startedAt: status === 'ongoing' ? ls.startedAt || nowIso : ls.startedAt,
      endedAt: status === 'completed' ? nowIso : undefined,
    };
    upsertLabSession(updated);
    if (status === 'ongoing') {
      syncLabHistoryOnSessionStart(updated);
    } else if (status === 'completed') {
      syncLabHistoryOnSessionEnd(updated, nowIso);
    }
    res.json({ success: true, session: updated });
  });

  app.patch('/api/sessions/:id/activity-type', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const ls = getLabSessionById(req.params.id);
    if (!ls) {
      res.status(404).json({ error: 'Lab session not found.' });
      return;
    }
    const { evaluationActivityType, activityType } = req.body as {
      evaluationActivityType?: 'viva' | 'quiz';
      activityType?: 'viva' | 'quiz';
    };
    const nextType = evaluationActivityType || activityType;
    if (nextType !== 'viva' && nextType !== 'quiz') {
      res.status(400).json({ error: 'evaluationActivityType must be "viva" or "quiz".' });
      return;
    }
    const updated: LabSession = {
      ...ls,
      evaluationActivityType: nextType,
    };
    upsertLabSession(updated);

    const exp = getExperimentById(ls.experimentId);
    const updatedEvaluations: ExperimentEvaluationRecord[] = [];
    if (exp) {
      const students = getAllUsersSanitized().filter(
        (u) =>
          u.role === 'student' &&
          (u.semester || u.currentSemester || 5) === ls.semesterNumber &&
          (u.batch || 'Batch A') === ls.batch
      );
      const nowIso = new Date().toISOString();
      for (const st of students) {
        const cur = ensureEvaluationRecord(st, exp, ls.id, ls.startDate);
        const nextRec = recalculateEvaluationRecord({
          ...cur,
          selectedActivityType: nextType,
          lastUpdatedAt: nowIso,
          auditTrail: appendAuditEntry(
            cur,
            req.user!.name,
            req.user!.role,
            'Session Viva/Quiz Selection',
            cur.selectedActivityType || 'quiz',
            nextType,
            `Faculty selected "Conduct ${nextType === 'viva' ? 'Viva' : 'Quiz'} – 5 Marks" on ${ls.title}`
          ),
        });
        upsertExperimentEvaluationRecord(nextRec);
        updatedEvaluations.push(nextRec);
      }
    }

    addSystemActivity(
      req.user!,
      'Updated Session Activity Type',
      `${ls.title}: Conduct ${nextType === 'viva' ? 'Viva' : 'Quiz'} (5 Marks)`,
      'info'
    );

    res.json({ success: true, session: updated, evaluations: updatedEvaluations });
  });

  app.patch('/api/sessions/:id', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const ls = getLabSessionById(req.params.id);
    if (!ls) {
      res.status(404).json({ error: 'Lab session not found.' });
      return;
    }
    const { isCopyPasteRestricted, evaluationActivityType } = req.body as {
      isCopyPasteRestricted?: boolean;
      evaluationActivityType?: 'viva' | 'quiz';
    };
    const updated: LabSession = {
      ...ls,
      isCopyPasteRestricted:
        typeof isCopyPasteRestricted === 'boolean'
          ? isCopyPasteRestricted
          : ls.isCopyPasteRestricted,
      evaluationActivityType:
        evaluationActivityType === 'viva' || evaluationActivityType === 'quiz'
          ? evaluationActivityType
          : ls.evaluationActivityType,
    };
    upsertLabSession(updated);
    res.json({ session: updated });
  });

  // --- Monitoring Grading & AI Evaluation ---
  app.post('/api/monitoring/:sessionId/grade', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const sls = getStudentLabSessions().find((s) => s.id === req.params.sessionId);
    if (!sls) {
      res.status(404).json({ error: 'Student lab session not found.' });
      return;
    }
    const { score, feedback } = req.body as { score?: number; feedback?: string };
    const updated: StudentLabSession = {
      ...sls,
      score: Number(score ?? sls.score ?? 0),
      feedback: feedback || '',
    };
    upsertStudentLabSession(updated);
    res.json({ studentLabSession: updated });
  });

  app.post('/api/monitoring/:sessionId/approve', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const sls = getStudentLabSessions().find((s) => s.id === req.params.sessionId);
    if (!sls) {
      res.status(404).json({ error: 'Student lab session not found.' });
      return;
    }
    const { approvedScore, feedback } = req.body as { approvedScore?: number; feedback?: string };
    const nowIso = new Date().toISOString();
    const score30 = Math.min(30, Math.max(0, Number(approvedScore ?? sls.score ?? 27)));
    const updated: StudentLabSession = {
      ...sls,
      score: score30,
      facultyApprovedScore: score30,
      facultyFeedback: feedback || 'Approved by faculty.',
      isFacultyApproved: true,
      facultyApprovedAt: nowIso,
    };
    upsertStudentLabSession(updated);

    // Also sync Lab Conduction & Coding Evaluation Marks (/18) onto ExperimentEvaluationRecord if linked
    const ls = getLabSessionById(sls.labSessionId);
    let updatedEval: ExperimentEvaluationRecord | null = null;
    if (ls) {
      const exp = getExperimentById(ls.experimentId);
      const st = getUserByIdStored(sls.studentId);
      if (exp && st) {
        const base = ensureEvaluationRecord(sanitizeUser(st), exp, ls.id, ls.startDate);
        const exec18 = Math.min(18, Math.max(0, Math.round(((score30 / 30) * 18) * 100) / 100));
        updatedEval = recalculateEvaluationRecord({
          ...base,
          executionMarks: exec18,
          facultyRemarks: updated.facultyFeedback,
          lastUpdatedAt: nowIso,
          auditTrail: appendAuditEntry(
            base,
            req.user!.name,
            req.user!.role,
            'Faculty Approved Marks',
            String(base.executionMarks),
            String(exec18),
            `Approved ${score30}/30 -> ${exec18}/18 coding & conduction marks`
          ),
        });
        upsertExperimentEvaluationRecord(updatedEval);
        syncEvaluationMarksToDailyReports(sls.studentId, exp.id);
        syncLabHistoryFromEvaluation(sls.studentId, exp.id);
      }
    }

    res.json({ studentLabSession: updated, experimentEvaluation: updatedEval });
  });

  app.post('/api/monitoring/:sessionId/ai-evaluate', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const sls = getStudentLabSessions().find((s) => s.id === req.params.sessionId);
    if (!sls) {
      res.status(404).json({ error: 'Student lab session not found.' });
      return;
    }
    const aiEval = evaluateLabSubmissionServer({
      code: sls.currentCode,
      language: sls.programmingLanguage,
      experimentTitle: sls.experimentName,
      testCasesPassed: sls.testCasesPassed,
      totalTestCases: sls.totalTestCases,
      activeTimeSeconds: sls.activeTimeSeconds,
      compilationAttempts: sls.compilationAttempts,
      successfulCompilations: sls.successfulCompilations,
      clipboardViolations: sls.clipboardViolationCount,
      isSubmitted: sls.assignmentStatus === 'Completed',
      submissionTimeRemainingMinutes: Math.floor(sls.remainingSeconds / 60),
    });
    const updated: StudentLabSession = {
      ...sls,
      aiEvaluation: aiEval,
      score: aiEval.totalSuggestedScore,
    };
    upsertStudentLabSession(updated);
    res.json({ studentLabSession: updated });
  });

  // --- Teacher Batch Assignment Update ---
  app.put('/api/teacher/batches', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { teacherId, assignedBatches, labRoom } = req.body as {
      teacherId?: string;
      assignedBatches?: Array<{ semester: number; batch: BatchName; subjectId: string }>;
      labRoom?: string;
    };
    const targetId = teacherId || req.user!.id;
    if (req.user!.role !== 'admin' && req.user!.id !== targetId) {
      res.status(403).json({ error: 'Faculty members can only modify their own batch assignments.' });
      return;
    }
    const stored = getUserByIdStored(targetId);
    if (!stored || stored.role !== 'teacher') {
      res.status(404).json({ error: 'Faculty account not found.' });
      return;
    }
    const cleanTarget = sanitizeUser(stored);
    const updated = updateUserRecord(targetId, {
      ...cleanTarget,
      assignedBatches: Array.isArray(assignedBatches) ? assignedBatches : cleanTarget.assignedBatches,
      labRoom: labRoom !== undefined ? labRoom : cleanTarget.labRoom,
    });
    res.json({ user: updated });
  });

  // --- Viva Assessment Mode Configuration (Oral vs Quiz-Based Viva) ---
  app.get('/api/viva/config', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const allConfigs = getCohortVivaConfigs();
    if (user.role === 'student') {
      const stuSem = user.semester || user.currentSemester || 5;
      const stuBatch = user.batch || 'Batch A';
      res.json({
        configs: allConfigs.filter((c) => c.semesterNumber === stuSem && c.batch === stuBatch),
      });
      return;
    }
    if (user.role === 'teacher') {
      res.json({
        configs: allConfigs.filter((c) =>
          isTeacherAssignedToCohort(user, {
            semesterNumber: c.semesterNumber,
            batch: c.batch,
            subjectId: c.subjectId,
          })
        ),
      });
      return;
    }
    res.json({ configs: allConfigs });
  });

  app.post('/api/viva/config', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const faculty = req.user!;
    const {
      semesterNumber,
      batch,
      subjectId,
      experimentId,
      method,
      linkedQuizId,
      confirmSwitch,
      reason,
    } = req.body as {
      semesterNumber?: number;
      batch?: BatchName;
      subjectId?: string;
      experimentId?: string;
      method?: VivaAssessmentMethod;
      linkedQuizId?: string;
      confirmSwitch?: boolean;
      reason?: string;
    };

    if (method !== 'oral' && method !== 'quiz') {
      res.status(400).json({ error: 'Viva assessment method must be "oral" or "quiz".' });
      return;
    }

    const sem = Number(semesterNumber || 5);
    const targetBatch: BatchName = (batch || 'Batch A') as BatchName;
    const subjects = getSubjects();
    const subjectObj =
      subjects.find((s) => s.id === subjectId) ||
      subjects.find((s) => s.semesterNumber === sem);
    const resolvedSubjectId = subjectObj?.id || subjectId || `sub-sem${sem}`;

    if (
      faculty.role === 'teacher' &&
      !isTeacherAssignedToCohort(faculty, {
        semesterNumber: sem,
        batch: targetBatch,
        subjectId: resolvedSubjectId,
      })
    ) {
      res.status(403).json({
        error: `Access denied: you are not assigned to Semester ${sem} ${targetBatch}.`,
      });
      return;
    }

    const resolvedQuiz =
      method === 'quiz' && linkedQuizId && linkedQuizId !== 'subject-viva'
        ? getQuizById(linkedQuizId)
        : null;
    if (method === 'quiz' && !resolvedQuiz) {
      res.status(400).json({
        error: 'Please select or create a valid Quiz to use Quiz-Based Viva mode.',
      });
      return;
    }
    if (resolvedQuiz) {
      if (
        resolvedQuiz.semesterNumber !== sem ||
        (resolvedQuiz.batch !== 'All Batches' && resolvedQuiz.batch !== targetBatch)
      ) {
        res.status(400).json({
          error: `Selected quiz "${resolvedQuiz.title}" does not belong to Sem ${sem} ${targetBatch}.`,
        });
        return;
      }
    }

    const expKey = experimentId || resolvedQuiz?.experimentId || undefined;
    const configId = `${sem}::${targetBatch}::${resolvedSubjectId}::${expKey || 'cohort'}`;
    const existingCfg =
      getCohortVivaConfigForCohort(sem, targetBatch, resolvedSubjectId, expKey) || null;

    const cohortStudents = getAllUsersSanitized().filter(
      (u) =>
        u.role === 'student' &&
        (u.semester || u.currentSemester || 5) === sem &&
        (u.batch || 'Batch A') === targetBatch
    );

    const existingVivaRecords = getQuizVivaMarks().filter(
      (r) =>
        r.semesterNumber === sem &&
        r.batch === targetBatch &&
        r.subjectId === resolvedSubjectId &&
        (r.vivaMarks > 0 || r.vivaStatus === 'Evaluated')
    );
    const existingEvalsWithViva = getExperimentEvaluations().filter(
      (e) =>
        e.semesterNumber === sem &&
        e.batch === targetBatch &&
        (!expKey || e.experimentId === expKey) &&
        (e.vivaMarks > 0 || e.vivaStatus === 'Evaluated')
    );

    const isChangingMethod =
      existingCfg &&
      (existingCfg.method !== method ||
        (method === 'quiz' &&
          existingCfg.linkedQuizId &&
          existingCfg.linkedQuizId !== resolvedQuiz?.id));

    const hasRecordedEvaluations =
      existingVivaRecords.length > 0 || existingEvalsWithViva.length > 0;

    if (isChangingMethod && hasRecordedEvaluations && !confirmSwitch) {
      res.status(409).json({
        requiresConfirmation: true,
        previousMethod: existingCfg.method,
        nextMethod: method,
        existingEvaluatedCount: Math.max(existingVivaRecords.length, existingEvalsWithViva.length),
        error: `Switching Viva Assessment Method from ${existingCfg.method === 'oral' ? 'Oral Viva' : 'Quiz-Based Viva'} to ${method === 'oral' ? 'Oral Viva' : 'Quiz-Based Viva'} will supersede current active Viva marks while preserving history. Please confirm to switch.`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const auditEntry = makeVivaAuditEntry({
      actorName: faculty.name,
      actorRole: faculty.role,
      method,
      action: existingCfg ? `Switched Viva Method to ${method === 'oral' ? 'Oral Viva' : 'Quiz-Based Viva'}` : `Configured Viva Method: ${method === 'oral' ? 'Oral Viva' : 'Quiz-Based Viva'}`,
      previousValue: existingCfg
        ? `${existingCfg.method}${existingCfg.linkedQuizTitle ? ` (${existingCfg.linkedQuizTitle})` : ''}`
        : 'Default',
      newValue: `${method}${resolvedQuiz ? ` (${resolvedQuiz.title})` : ''}`,
      linkedQuizId: resolvedQuiz?.id,
      linkedQuizTitle: resolvedQuiz?.title,
      notes: reason || undefined,
    });

    const nextConfig: CohortVivaConfig = {
      id: existingCfg?.id || configId,
      semesterNumber: sem,
      batch: targetBatch,
      subjectId: resolvedSubjectId,
      experimentId: expKey,
      method,
      linkedQuizId: method === 'quiz' ? resolvedQuiz?.id : undefined,
      linkedQuizTitle: method === 'quiz' ? resolvedQuiz?.title : undefined,
      updatedBy: faculty.name,
      updatedById: faculty.id,
      updatedAt: nowIso,
      previousMethodSnapshot: existingCfg
        ? {
            method: existingCfg.method,
            linkedQuizId: existingCfg.linkedQuizId,
            linkedQuizTitle: existingCfg.linkedQuizTitle,
            switchedAt: nowIso,
            switchedBy: faculty.name,
          }
        : undefined,
      auditHistory: [...(existingCfg?.auditHistory || []), auditEntry].slice(-30),
    };

    upsertCohortVivaConfig(nextConfig);

    // Sync Quiz-Based vs Oral Viva records for all cohort students (mutually exclusive, preserving snapshots)
    const effectiveQuizId = method === 'quiz' && resolvedQuiz ? resolvedQuiz.id : 'subject-viva';
    const effectiveQuizMax = resolvedQuiz?.totalMarks ?? 20;
    const quizAttempts = resolvedQuiz ? getQuizAttemptsByQuiz(resolvedQuiz.id) : [];

    const targetExperiment = expKey ? getExperimentById(expKey) : null;
    const updatedRecords: QuizVivaMarkRecord[] = [];
    const updatedEvaluations: ExperimentEvaluationRecord[] = [];

    for (const st of cohortStudents) {
      const finalizedAttempt = quizAttempts
        .filter((a) => a.studentId === st.id && isFinalizedQuizAttemptRecord(a))
        .sort((a, b) => roundTo2(b.score) - roundTo2(a.score))[0];

      const recId = makeQuizVivaMarkId(st.id, resolvedSubjectId, effectiveQuizId);
      const existingRec =
        getQuizVivaMarkById(recId) ||
        getQuizVivaMarks().find(
          (r) => r.studentId === st.id && r.subjectId === resolvedSubjectId
        );

      const snapshot = existingRec
        ? {
            method: existingRec.vivaAssessmentMethod || (existingCfg?.method || 'oral'),
            vivaMarks: existingRec.vivaMarks,
            vivaMaxMarks: existingRec.vivaMaxMarks || 10,
            linkedQuizId: existingRec.linkedVivaQuizId,
            linkedQuizTitle: existingRec.linkedVivaQuizTitle,
            quizRawScore: existingRec.vivaSourceQuizScore,
            quizRawMax: existingRec.vivaSourceQuizMax,
            capturedAt: nowIso,
            capturedBy: faculty.name,
          }
        : undefined;

      let nextVivaMarks = 0;
      let nextVivaStatus: VivaEvaluationStatus = 'Pending';
      let nextRawScore: number | undefined;
      let nextRawMax = finalizedAttempt?.totalMarks ?? effectiveQuizMax;

      if (method === 'quiz') {
        if (finalizedAttempt) {
          nextRawScore = roundTo2(finalizedAttempt.score);
          nextRawMax = Math.max(1, Number(finalizedAttempt.totalMarks || effectiveQuizMax || 10));
          nextVivaMarks = calculateVivaMarksOutOf10(nextRawScore, nextRawMax, 10);
          nextVivaStatus = 'Evaluated';
        } else {
          nextVivaMarks = 0;
          nextVivaStatus = 'Pending';
        }
      } else {
        // Switching back to Oral Viva: only retain previous oral marks if already recorded under oral mode (never carry over Quiz Viva marks as Oral marks)
        const existingOralRec = getQuizVivaMarkById(makeQuizVivaMarkId(st.id, resolvedSubjectId, 'subject-viva'));
        if (existingOralRec && existingOralRec.vivaAssessmentMethod === 'oral' && existingOralRec.vivaUpdatedAt) {
          nextVivaMarks = roundTo2(Math.min(10, Math.max(0, existingOralRec.vivaMarks)));
          nextVivaStatus = nextVivaMarks > 0 || existingOralRec.vivaUpdatedAt ? 'Evaluated' : 'Pending';
        } else {
          nextVivaMarks = 0;
          nextVivaStatus = 'Pending';
        }
      }

      const savedRec = upsertQuizVivaMark({
        id: recId,
        studentId: st.id,
        studentName: st.name,
        usn: st.usn || '',
        facultyId: faculty.id,
        facultyName: faculty.name,
        subjectId: resolvedSubjectId,
        subjectCode: subjectObj?.code || `IS${sem}04`,
        subjectName: subjectObj?.name || 'Laboratory Course',
        semesterNumber: sem,
        batch: targetBatch,
        quizId: effectiveQuizId,
        quizTitle: resolvedQuiz?.title || `${subjectObj?.code || `IS${sem}04`} Oral Viva (/10)`,
        quizAttemptId: finalizedAttempt?.id,
        experimentId: expKey,
        quizMarks: nextRawScore ?? 0,
        quizMaxMarks: nextRawMax,
        quizRawScore: nextRawScore,
        quizRawMax: nextRawMax,
        vivaMarks: nextVivaMarks,
        vivaMaxMarks: 10,
        totalMarks: nextVivaMarks,
        vivaAssessmentMethod: method,
        linkedVivaQuizId: method === 'quiz' ? resolvedQuiz?.id : undefined,
        linkedVivaQuizTitle: method === 'quiz' ? resolvedQuiz?.title : undefined,
        vivaStatus: nextVivaStatus,
        vivaSourceQuizScore: nextRawScore,
        vivaSourceQuizMax: nextRawMax,
        previousVivaAssessment: isChangingMethod ? snapshot : existingRec?.previousVivaAssessment,
        vivaAuditHistory: [...(existingRec?.vivaAuditHistory || []), auditEntry].slice(-25),
        quizSubmittedAt: finalizedAttempt?.submittedAt,
        vivaUpdatedAt: nextVivaStatus === 'Evaluated' ? nowIso : undefined,
        updatedAt: nowIso,
      });
      updatedRecords.push(savedRec);

      if (targetExperiment) {
        const baseEval = ensureEvaluationRecord(st, targetExperiment);
        const evalSnapshot = isChangingMethod
          ? {
              method: baseEval.vivaAssessmentMethod || 'oral',
              vivaMarks: baseEval.vivaMarks,
              vivaMaxMarks: baseEval.appliedMarksDistribution?.vivaQuizMax || 10,
              linkedQuizId: baseEval.linkedVivaQuizId,
              linkedQuizTitle: baseEval.linkedVivaQuizTitle,
              quizRawScore: baseEval.vivaSourceQuizScore,
              quizRawMax: baseEval.vivaSourceQuizMax,
              capturedAt: nowIso,
              capturedBy: faculty.name,
            }
          : baseEval.previousVivaAssessment;

        const maxVQ = baseEval.appliedMarksDistribution?.vivaQuizMax || 10;
        const scaledEvalViva =
          method === 'quiz' && finalizedAttempt
            ? calculateVivaMarksOutOf10(nextRawScore || 0, nextRawMax, maxVQ)
            : nextVivaMarks;

        const nextEval = recalculateEvaluationRecord({
          ...baseEval,
          selectedActivityType: method === 'oral' ? 'viva' : 'quiz',
          vivaAssessmentMethod: method,
          linkedVivaQuizId: method === 'quiz' ? resolvedQuiz?.id : undefined,
          linkedVivaQuizTitle: method === 'quiz' ? resolvedQuiz?.title : undefined,
          vivaStatus: nextVivaStatus,
          vivaSourceQuizScore: method === 'quiz' ? nextRawScore : undefined,
          vivaSourceQuizMax: method === 'quiz' ? nextRawMax : undefined,
          vivaMarks: method === 'quiz' && nextVivaStatus === 'Pending' ? 0 : scaledEvalViva,
          quizMarks: method === 'quiz' && nextVivaStatus === 'Evaluated' ? scaledEvalViva : 0,
          previousVivaAssessment: evalSnapshot,
          vivaAuditHistory: [...(baseEval.vivaAuditHistory || []), auditEntry].slice(-25),
          lastUpdatedAt: nowIso,
          auditTrail: appendAuditEntry(
            baseEval,
            faculty.name,
            faculty.role,
            'Viva Assessment Method Configured',
            `${baseEval.vivaAssessmentMethod || 'oral'} (${baseEval.vivaMarks})`,
            `${method} (${nextVivaStatus === 'Pending' ? 'Pending' : scaledEvalViva})`,
            reason || `Configured Viva method: ${method === 'oral' ? 'Oral Viva' : `Quiz-Based Viva (${resolvedQuiz?.title})`}`
          ),
        });
        upsertExperimentEvaluationRecord(nextEval);
        syncEvaluationMarksToDailyReports(st.id, targetExperiment.id);
        syncLabHistoryFromEvaluation(st.id, targetExperiment.id);
        updatedEvaluations.push(nextEval);
      }
    }

    io.to(`cohort:${sem}:${targetBatch}`).to('role:teacher').to('role:admin').emit('viva:config_updated', {
      config: nextConfig,
      records: updatedRecords,
      evaluations: updatedEvaluations,
    });

    addSystemActivity(
      faculty,
      'Configured Viva Assessment Method',
      `Sem ${sem} ${targetBatch} (${subjectObj?.code || resolvedSubjectId}): ${method === 'oral' ? 'Oral Viva (/10)' : `Quiz-Based Viva (${resolvedQuiz?.title})`}`,
      'info'
    );

    res.json({
      success: true,
      config: nextConfig,
      records: updatedRecords,
      evaluations: updatedEvaluations,
    });
  });

  // --- Combined Quiz (Auto) & Viva (Manual / Quiz-Based) Marks Integration ---
  app.get('/api/marks/quiz-viva', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role === 'student') {
      const records = getScopedQuizVivaMarksForUser(user);
      res.json({ records });
      return;
    }

    const qSem = Number(req.query.semester || user.assignedBatches?.[0]?.semester || 5);
    const qBatch = String(req.query.batch || user.assignedBatches?.[0]?.batch || 'Batch A') as BatchName;
    const subjects = getSubjects();
    const subjectObj =
      subjects.find((s) => s.id === req.query.subjectId) ||
      subjects.find(
        (s) =>
          s.id === user.assignedBatches?.find((ab) => ab.semester === qSem && ab.batch === qBatch)?.subjectId
      ) ||
      subjects.find((s) => s.semesterNumber === qSem);
    const qSubjectId = String(req.query.subjectId || subjectObj?.id || 'sub-is504');

    if (
      user.role === 'teacher' &&
      !isTeacherAssignedToCohort(user, {
        semesterNumber: qSem,
        batch: qBatch,
        subjectId: qSubjectId,
      })
    ) {
      res.status(403).json({
        error: `Access denied: you are not assigned to Semester ${qSem} ${qBatch} for subject ${qSubjectId}.`,
      });
      return;
    }

    const cohortQuizzes = getQuizzes().filter(
      (q) =>
        q.assessmentType !== 'viva' &&
        q.semesterNumber === qSem &&
        (q.batch === 'All Batches' || q.batch === qBatch) &&
        (!subjectObj || q.subjectCode === subjectObj.code)
    );

    const activeVivaCfg = getCohortVivaConfigForCohort(qSem, qBatch, qSubjectId);
    const requestedQuizId = req.query.quizId ? String(req.query.quizId) : '';
    if (requestedQuizId === 'all') {
      const targetQuizzes = cohortQuizzes.length > 0 ? cohortQuizzes : [];
      if (targetQuizzes.length === 0) {
        const records = buildQuizVivaCohortRosterMarks({
          semesterNumber: qSem,
          batch: qBatch,
          subjectId: qSubjectId,
          quizId: 'subject-viva',
          actingFaculty: user,
        });
        res.json({ records, resolvedQuizId: 'subject-viva', config: activeVivaCfg });
        return;
      }
      const allRecords = targetQuizzes.flatMap((q) =>
        buildQuizVivaCohortRosterMarks({
          semesterNumber: qSem,
          batch: qBatch,
          subjectId: qSubjectId,
          quizId: q.id,
          actingFaculty: user,
        })
      );
      res.json({ records: allRecords, resolvedQuizId: 'all', config: activeVivaCfg });
      return;
    }

    const defaultQuiz =
      (activeVivaCfg?.method === 'quiz' && activeVivaCfg.linkedQuizId
        ? cohortQuizzes.find((q) => q.id === activeVivaCfg.linkedQuizId) || getQuizById(activeVivaCfg.linkedQuizId)
        : null) ||
      cohortQuizzes.find((q) => q.status === 'live' || q.status === 'active') ||
      cohortQuizzes[0] ||
      null;
    const qQuizId =
      activeVivaCfg?.method === 'oral'
        ? 'subject-viva'
        : requestedQuizId || defaultQuiz?.id || 'subject-viva';

    const records = buildQuizVivaCohortRosterMarks({
      semesterNumber: qSem,
      batch: qBatch,
      subjectId: qSubjectId,
      quizId: qQuizId,
      actingFaculty: user,
    });
    res.json({ records, resolvedQuizId: qQuizId, config: activeVivaCfg });
  });

  app.put('/api/marks/quiz-viva/:studentId/viva', requireRole('teacher'), (req: AuthedRequest, res) => {
    const faculty = req.user!;
    const { studentId } = req.params;
    const {
      subjectId,
      quizId,
      experimentId,
      vivaMarks,
      vivaMaxMarks,
      reason,
    } = req.body as {
      subjectId?: string;
      quizId?: string;
      experimentId?: string;
      vivaMarks?: number;
      vivaMaxMarks?: number;
      reason?: string;
    };

    const resolvedQuiz = quizId && quizId !== 'subject-viva' ? getQuizById(quizId) : null;
    if (quizId && quizId !== 'subject-viva' && !resolvedQuiz) {
      res.status(404).json({ error: 'Selected quiz was not found.' });
      return;
    }

    const resolvedSubject = resolvedQuiz
      ? resolveSubjectForQuiz(resolvedQuiz)
      : getSubjects().find((s) => s.id === subjectId) || null;

    const access = checkTeacherCanAccessStudent(faculty, studentId, resolvedSubject?.id || subjectId);
    if (!access.allowed || !access.student) {
      res.status(403).json({ error: access.reason || 'Only assigned faculty may enter or update viva marks.' });
      return;
    }
    const student = access.student;
    const sem = student.semester || student.currentSemester || 5;
    const batch = (student.batch || 'Batch A') as BatchName;

    if (resolvedQuiz) {
      if (
        resolvedQuiz.semesterNumber !== sem ||
        (resolvedQuiz.batch !== 'All Batches' && resolvedQuiz.batch !== batch)
      ) {
        res.status(400).json({ error: 'Selected quiz does not belong to this student cohort.' });
        return;
      }
      if (
        resolvedQuiz.createdById &&
        resolvedQuiz.createdById !== faculty.id &&
        !isTeacherAssignedToCohort(faculty, {
          semesterNumber: sem,
          batch,
          subjectId: resolvedSubject?.id,
        })
      ) {
        res.status(403).json({ error: 'Only the assigned faculty can enter or update viva marks.' });
        return;
      }
    }

    const finalSubject =
      resolvedSubject ||
      getSubjects().find((s) => s.semesterNumber === sem) || {
        id: subjectId || `sub-sem${sem}`,
        code: `IS${sem}04`,
        name: 'Programming Laboratory',
        semesterNumber: sem,
        department: student.department,
        credits: 2,
        primaryLanguage: 'python' as const,
      };

    const cohortCfg = getCohortVivaConfigForCohort(
      sem,
      batch,
      finalSubject.id,
      experimentId || resolvedQuiz?.experimentId
    );
    if (cohortCfg?.method === 'quiz') {
      res.status(409).json({
        error:
          'Viva Assessment Method is set to Quiz-Based Viva. Manual Oral Viva marks cannot be combined with Quiz-Based Viva; switch to Oral Viva first.',
      });
      return;
    }

    const effectiveQuizId = 'subject-viva';
    const recordId = makeQuizVivaMarkId(student.id, finalSubject.id, effectiveQuizId);
    const existing = getQuizVivaMarkById(recordId);

    const maxViva =
      vivaMaxMarks !== undefined &&
      Number.isFinite(Number(vivaMaxMarks)) &&
      Number(vivaMaxMarks) >= 1 &&
      Number(vivaMaxMarks) <= 10
        ? roundTo2(Number(vivaMaxMarks))
        : existing?.vivaMaxMarks && existing.vivaMaxMarks <= 10
          ? existing.vivaMaxMarks
          : 10;
    const numericViva = Number(vivaMarks);
    if (!Number.isFinite(numericViva) || numericViva < 0 || numericViva > maxViva) {
      res.status(400).json({
        error: `Oral Viva marks must be a valid number between 0 and ${maxViva}.`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const roundedViva = roundTo2(numericViva);
    const assignedTeacher =
      resolveAssignedTeacherForCohort({
        semesterNumber: sem,
        batch,
        subjectId: finalSubject.id,
        preferredTeacherId: faculty.id,
      }) || faculty;

    const auditEntry = makeVivaAuditEntry({
      actorName: faculty.name,
      actorRole: faculty.role,
      method: 'oral',
      action: 'Oral Viva Marks Entered',
      previousValue: existing ? `${existing.vivaMarks}/${maxViva}` : 'Pending',
      newValue: `${roundedViva}/${maxViva}`,
      notes: reason || 'Manual Oral Viva marks saved',
    });

    const saved = upsertQuizVivaMark({
      id: recordId,
      studentId: student.id,
      studentName: student.name,
      usn: student.usn || '',
      facultyId: assignedTeacher.id,
      facultyName: assignedTeacher.name,
      subjectId: finalSubject.id,
      subjectCode: finalSubject.code,
      subjectName: finalSubject.name,
      semesterNumber: sem,
      batch,
      quizId: effectiveQuizId,
      quizTitle: `${finalSubject.code} Oral Viva (/10)`,
      experimentId: experimentId || existing?.experimentId || resolvedQuiz?.experimentId || cohortCfg?.experimentId,
      quizMarks: 0,
      quizMaxMarks: existing?.quizMaxMarks ?? 20,
      vivaMarks: roundedViva,
      vivaMaxMarks: maxViva,
      totalMarks: roundedViva,
      vivaAssessmentMethod: 'oral',
      vivaStatus: 'Evaluated',
      previousVivaAssessment: existing?.previousVivaAssessment,
      vivaAuditHistory: [...(existing?.vivaAuditHistory || []), auditEntry].slice(-25),
      vivaUpdatedAt: nowIso,
      updatedAt: nowIso,
    });

    // Keep linked 30-mark experiment evaluation in sync cleanly (/10 Viva)
    let updatedEval: ExperimentEvaluationRecord | null = null;
    const targetExpId = saved.experimentId;
    if (targetExpId) {
      const exp = getExperimentById(targetExpId);
      if (exp) {
        const baseEval = ensureEvaluationRecord(student, exp);
        const evalVivaMax = baseEval.appliedMarksDistribution?.vivaQuizMax || 10;
        const scaledViva = calculateVivaMarksOutOf10(roundedViva, maxViva, evalVivaMax);
        updatedEval = recalculateEvaluationRecord({
          ...baseEval,
          selectedActivityType: 'viva',
          vivaAssessmentMethod: 'oral',
          linkedVivaQuizId: undefined,
          linkedVivaQuizTitle: undefined,
          vivaStatus: 'Evaluated',
          vivaMarks: scaledViva,
          quizMarks: 0,
          vivaAuditHistory: [...(baseEval.vivaAuditHistory || []), auditEntry].slice(-25),
          lastUpdatedAt: nowIso,
          auditTrail: appendAuditEntry(
            baseEval,
            faculty.name,
            faculty.role,
            'Oral Viva Marks Updated',
            `${baseEval.vivaMarks}/${evalVivaMax}`,
            `${scaledViva}/${evalVivaMax}`,
            `Assigned faculty updated Oral Viva marks (${roundedViva}/${maxViva})`
          ),
        });
        upsertExperimentEvaluationRecord(updatedEval);
        syncEvaluationMarksToDailyReports(student.id, exp.id);
        syncLabHistoryFromEvaluation(student.id, exp.id);
      }
    }

    addSystemActivity(
      faculty,
      'Updated Oral Viva Marks',
      `${student.usn || student.name}: Oral Viva ${roundedViva}/${maxViva}`,
      'success'
    );

    res.json({
      success: true,
      record: saved,
      experimentEvaluation: updatedEval,
    });
  });

  app.put('/api/marks/quiz-viva/bulk', requireRole('teacher'), (req: AuthedRequest, res) => {
    const faculty = req.user!;
    const { entries } = req.body as {
      entries?: Array<{
        studentId: string;
        subjectId?: string;
        quizId?: string;
        experimentId?: string;
        vivaMarks: number;
        vivaMaxMarks?: number;
      }>;
    };
    if (!Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ error: 'At least one viva entry is required.' });
      return;
    }

    const savedRecords: QuizVivaMarkRecord[] = [];
    const updatedEvals: ExperimentEvaluationRecord[] = [];

    for (const item of entries) {
      const resolvedQuiz = item.quizId && item.quizId !== 'subject-viva' ? getQuizById(item.quizId) : null;
      const resolvedSubject = resolvedQuiz
        ? resolveSubjectForQuiz(resolvedQuiz)
        : getSubjects().find((s) => s.id === item.subjectId) || null;
      const access = checkTeacherCanAccessStudent(faculty, item.studentId, resolvedSubject?.id || item.subjectId);
      if (!access.allowed || !access.student) {
        res.status(403).json({ error: access.reason || 'Only assigned faculty may update viva marks.' });
        return;
      }
      const student = access.student;
      const sem = student.semester || student.currentSemester || 5;
      const batch = (student.batch || 'Batch A') as BatchName;
      const finalSubject =
        resolvedSubject ||
        getSubjects().find((s) => s.semesterNumber === sem) || {
          id: item.subjectId || `sub-sem${sem}`,
          code: `IS${sem}04`,
          name: 'Programming Laboratory',
          semesterNumber: sem,
          department: student.department,
          credits: 2,
          primaryLanguage: 'python' as const,
        };
      const cohortCfg = getCohortVivaConfigForCohort(
        sem,
        batch,
        finalSubject.id,
        item.experimentId || resolvedQuiz?.experimentId
      );
      if (cohortCfg?.method === 'quiz') {
        res.status(409).json({
          error:
            'Viva Assessment Method is set to Quiz-Based Viva. Manual Oral Viva marks cannot be combined with Quiz-Based Viva; switch to Oral Viva first.',
        });
        return;
      }

      const maxViva =
        item.vivaMaxMarks !== undefined &&
        Number.isFinite(Number(item.vivaMaxMarks)) &&
        Number(item.vivaMaxMarks) >= 1 &&
        Number(item.vivaMaxMarks) <= 10
          ? roundTo2(Number(item.vivaMaxMarks))
          : 10;
      const numericViva = Number(item.vivaMarks);
      if (!Number.isFinite(numericViva) || numericViva < 0 || numericViva > maxViva) {
        res.status(400).json({
          error: `Oral Viva marks for ${student.name} (${student.usn || student.id}) must be between 0 and ${maxViva}.`,
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    for (const item of entries) {
      const resolvedQuiz = item.quizId && item.quizId !== 'subject-viva' ? getQuizById(item.quizId) : null;
      const resolvedSubject = resolvedQuiz
        ? resolveSubjectForQuiz(resolvedQuiz)
        : getSubjects().find((s) => s.id === item.subjectId) || null;
      const access = checkTeacherCanAccessStudent(faculty, item.studentId, resolvedSubject?.id || item.subjectId);
      const student = access.student!;
      const sem = student.semester || student.currentSemester || 5;
      const batch = (student.batch || 'Batch A') as BatchName;
      const finalSubject =
        resolvedSubject ||
        getSubjects().find((s) => s.semesterNumber === sem)!;
      const cohortCfg = getCohortVivaConfigForCohort(
        sem,
        batch,
        finalSubject.id,
        item.experimentId || resolvedQuiz?.experimentId
      );
      const effectiveQuizId = 'subject-viva';
      const recordId = makeQuizVivaMarkId(student.id, finalSubject.id, effectiveQuizId);
      const existing = getQuizVivaMarkById(recordId);
      const maxViva =
        item.vivaMaxMarks !== undefined &&
        Number.isFinite(Number(item.vivaMaxMarks)) &&
        Number(item.vivaMaxMarks) >= 1 &&
        Number(item.vivaMaxMarks) <= 10
          ? roundTo2(Number(item.vivaMaxMarks))
          : 10;
      const roundedViva = roundTo2(Number(item.vivaMarks));
      const assignedTeacher =
        resolveAssignedTeacherForCohort({
          semesterNumber: sem,
          batch,
          subjectId: finalSubject.id,
          preferredTeacherId: faculty.id,
        }) || faculty;

      const auditEntry = makeVivaAuditEntry({
        actorName: faculty.name,
        actorRole: faculty.role,
        method: 'oral',
        action: 'Oral Viva Marks Entered (Batch)',
        previousValue: existing ? `${existing.vivaMarks}/${maxViva}` : 'Pending',
        newValue: `${roundedViva}/${maxViva}`,
        notes: 'Batch Oral Viva save',
      });

      const saved = upsertQuizVivaMark({
        id: recordId,
        studentId: student.id,
        studentName: student.name,
        usn: student.usn || '',
        facultyId: assignedTeacher.id,
        facultyName: assignedTeacher.name,
        subjectId: finalSubject.id,
        subjectCode: finalSubject.code,
        subjectName: finalSubject.name,
        semesterNumber: sem,
        batch,
        quizId: effectiveQuizId,
        quizTitle: `${finalSubject.code} Oral Viva (/10)`,
        experimentId: item.experimentId || existing?.experimentId || resolvedQuiz?.experimentId || cohortCfg?.experimentId,
        quizMarks: 0,
        quizMaxMarks: existing?.quizMaxMarks ?? 20,
        vivaMarks: roundedViva,
        vivaMaxMarks: maxViva,
        totalMarks: roundedViva,
        vivaAssessmentMethod: 'oral',
        vivaStatus: 'Evaluated',
        previousVivaAssessment: existing?.previousVivaAssessment,
        vivaAuditHistory: [...(existing?.vivaAuditHistory || []), auditEntry].slice(-25),
        vivaUpdatedAt: nowIso,
        updatedAt: nowIso,
      });
      savedRecords.push(saved);

      if (saved.experimentId) {
        const exp = getExperimentById(saved.experimentId);
        if (exp) {
          const baseEval = ensureEvaluationRecord(student, exp);
          const evalVivaMax = baseEval.appliedMarksDistribution?.vivaQuizMax || 10;
          const scaledViva = calculateVivaMarksOutOf10(roundedViva, maxViva, evalVivaMax);
          const upd = recalculateEvaluationRecord({
            ...baseEval,
            selectedActivityType: 'viva',
            vivaAssessmentMethod: 'oral',
            linkedVivaQuizId: undefined,
            linkedVivaQuizTitle: undefined,
            vivaStatus: 'Evaluated',
            vivaMarks: scaledViva,
            quizMarks: 0,
            vivaAuditHistory: [...(baseEval.vivaAuditHistory || []), auditEntry].slice(-25),
            lastUpdatedAt: nowIso,
            auditTrail: appendAuditEntry(
              baseEval,
              faculty.name,
              faculty.role,
              'Oral Viva Marks Updated (Batch)',
              `${baseEval.vivaMarks}/${evalVivaMax}`,
              `${scaledViva}/${evalVivaMax}`,
              `Batch Oral Viva save (${roundedViva}/${maxViva})`
            ),
          });
          upsertExperimentEvaluationRecord(upd);
          syncEvaluationMarksToDailyReports(student.id, exp.id);
          syncLabHistoryFromEvaluation(student.id, exp.id);
          updatedEvals.push(upd);
        }
      }
    }

    addSystemActivity(
      faculty,
      'Saved Batch Oral Viva Marks',
      `Updated Oral Viva marks for ${savedRecords.length} student(s)`,
      'success'
    );

    res.json({ success: true, records: savedRecords, evaluations: updatedEvals });
  });

  // --- Real Student Lab History Endpoints (DB-backed, Strict Ownership) ---
  app.get('/api/lab-history', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const qSemester = req.query.semester ? Number(req.query.semester) : undefined;
    const qBatch = req.query.batch ? String(req.query.batch) : undefined;
    const qSubjectId = req.query.subjectId ? String(req.query.subjectId) : undefined;
    const qStudentId = req.query.studentId ? String(req.query.studentId) : undefined;
    const qDate = req.query.date ? String(req.query.date) : undefined;
    const qStatus = req.query.status ? String(req.query.status) : undefined;

    if (user.role === 'student') {
      if (qStudentId && qStudentId !== user.id) {
        res.status(403).json({ error: 'Access denied: students may only view their own lab history.' });
        return;
      }
      const records = getStudentLabHistoryFiltered({
        studentId: user.id,
        subjectId: qSubjectId,
        labDate: qDate,
        status: qStatus,
      });
      res.json({ records });
      return;
    }

    if (user.role === 'teacher') {
      if (qStudentId && qStudentId !== 'all') {
        const access = checkTeacherCanAccessStudent(user, qStudentId);
        if (!access.allowed) {
          res.status(403).json({
            error: access.reason || 'Access denied: student is not in your assigned batches.',
          });
          return;
        }
      }

      if (
        (qSemester !== undefined && Number.isFinite(qSemester)) ||
        (qBatch && qBatch !== 'all') ||
        (qSubjectId && qSubjectId !== 'all')
      ) {
        if (
          !isTeacherAssignedToCohort(user, {
            semesterNumber: qSemester,
            batch: qBatch,
            subjectId: qSubjectId,
          })
        ) {
          res.status(403).json({
            error: 'Access denied: requested cohort or subject is not assigned to you.',
          });
          return;
        }
      }

      const scopedAll = getScopedLabHistoryForUser(user);
      const records = scopedAll.filter((r) => {
        if (qSemester !== undefined && Number.isFinite(qSemester) && r.semesterNumber !== qSemester) return false;
        if (qBatch && qBatch !== 'all' && r.batch !== qBatch) return false;
        if (qSubjectId && qSubjectId !== 'all' && r.subjectId !== qSubjectId) return false;
        if (qStudentId && qStudentId !== 'all' && r.studentId !== qStudentId) return false;
        if (qDate && r.labDate !== qDate) return false;
        if (qStatus && qStatus !== 'all' && r.status !== qStatus) return false;
        return true;
      });
      res.json({ records });
      return;
    }

    const records = getStudentLabHistoryFiltered({
      semesterNumber: qSemester,
      batch: qBatch,
      subjectId: qSubjectId,
      studentId: qStudentId && qStudentId !== 'all' ? qStudentId : undefined,
      labDate: qDate,
      status: qStatus,
    });
    res.json({ records });
  });

  // --- Notifications ---
  app.patch('/api/notifications/student/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const notif = getStudentNotifications().find((n) => n.id === req.params.id);
    if (notif) {
      upsertStudentNotification({ ...notif, isRead: true });
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/student/read-all', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    for (const n of getStudentNotifications()) {
      if (!n.studentId || n.studentId === user.id) {
        upsertStudentNotification({ ...n, isRead: true });
      }
    }
    res.json({ ok: true });
  });

  app.delete('/api/notifications/student/:id', requireAuth, (req, res) => {
    deleteStudentNotificationById(req.params.id);
    res.json({ ok: true });
  });

  app.delete('/api/notifications/student', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    for (const n of getStudentNotifications()) {
      if (n.studentId === user.id || !n.studentId) {
        deleteStudentNotificationById(n.id);
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/student/:id/acknowledge', requireAuth, (req, res) => {
    const notif = getStudentNotifications().find((n) => n.id === req.params.id);
    if (notif) {
      upsertStudentNotification({ ...notif, isRead: true, warningStatus: 'Acknowledged' });
    }
    res.json({ ok: true });
  });

  app.patch('/api/notifications/faculty/:id/read', requireRole('teacher', 'admin'), (req, res) => {
    const notif = getFacultyNotifications().find((n) => n.id === req.params.id);
    if (notif) {
      upsertFacultyNotification({ ...notif, isRead: true });
    }
    res.json({ ok: true });
  });

  app.post('/api/notifications/faculty/read-all', requireRole('teacher', 'admin'), (_req, res) => {
    for (const n of getFacultyNotifications()) {
      upsertFacultyNotification({ ...n, isRead: true });
    }
    res.json({ ok: true });
  });

  app.delete('/api/notifications/faculty', requireRole('teacher', 'admin'), (_req, res) => {
    db.prepare('DELETE FROM faculty_notifications').run();
    res.json({ ok: true });
  });

  // --- Admin Management Routes (Admin Only) ---
  app.post('/api/admin/students', requireRole('admin'), (req: AuthedRequest, res) => {
    const data = req.body as Partial<User> & { password?: string };
    const name = (data.name || '').trim();
    const email = (data.email || '').trim().toLowerCase();
    const usn = (data.usn || '').trim().toUpperCase();
    const password = data.password || 'smartlab2026';

    if (!name || !email || !usn) {
      res.status(400).json({ error: 'Student name, email, and USN are required.' });
      return;
    }
    if (getUserByEmailStored(email) || getUserByUsnStored(usn)) {
      res.status(409).json({ error: 'A student with this email or USN already exists.' });
      return;
    }
    const newStudent: User = {
      id: `usr-student-${Date.now()}`,
      name,
      studentName: name,
      email,
      role: 'student',
      usn,
      admissionYear: Number(data.admissionYear || 2024),
      currentSemester: Number(data.semester || data.currentSemester || 5),
      semester: Number(data.semester || data.currentSemester || 5),
      academicYear: data.academicYear || '2026-2027',
      batch: data.batch || 'Batch A',
      department: data.department || 'Information Science & Engineering',
      createdAt: new Date().toISOString().split('T')[0],
    };
    const saved = insertUser(newStudent, hashPassword(password));
    addSystemActivity(req.user!, 'Admin Added Student', `${saved.name} (${saved.usn})`, 'success');
    res.status(201).json({ success: true, user: saved, message: `Added student ${saved.name}.` });
  });

  app.put('/api/admin/students/:id', requireRole('admin'), (req: AuthedRequest, res) => {
    const stored = getUserByIdStored(req.params.id);
    if (!stored || stored.role !== 'student') {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const data = req.body as Partial<User> & { password?: string };
    const clean = sanitizeUser(stored);
    const merged: User = {
      ...clean,
      ...data,
      id: clean.id,
      role: 'student',
      studentName: data.name || clean.name,
      usn: data.usn ? data.usn.toUpperCase() : clean.usn,
      semester: data.semester ?? data.currentSemester ?? clean.semester,
      currentSemester: data.currentSemester ?? data.semester ?? clean.currentSemester,
    };
    const pwHash = data.password && data.password.trim().length >= 6 ? hashPassword(data.password) : undefined;
    const saved = updateUserRecord(clean.id, merged, pwHash);
    res.json({ user: saved });
  });

  app.delete('/api/admin/students/:id', requireRole('admin'), (req: AuthedRequest, res) => {
    deleteUserRecord(req.params.id);
    addSystemActivity(req.user!, 'Admin Deleted Student', req.params.id, 'warning');
    res.json({ ok: true });
  });

  app.post('/api/admin/teachers', requireRole('admin'), (req: AuthedRequest, res) => {
    const data = req.body as Partial<User> & { password?: string };
    const name = (data.name || '').trim();
    const email = (data.email || '').trim().toLowerCase();
    const password = data.password || 'smartlab2026';

    if (!name || !email) {
      res.status(400).json({ error: 'Faculty name and email are required.' });
      return;
    }
    if (getUserByEmailStored(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const newTeacher: User = {
      id: `usr-teacher-${Date.now()}`,
      name,
      email,
      role: 'teacher',
      employeeCode: (data.employeeCode || `TCH-${Math.floor(100 + Math.random() * 899)}`).toUpperCase(),
      designation: data.designation || 'Assistant Professor',
      department: data.department || 'Information Science & Engineering',
      labRoom: data.labRoom || 'ISE-LAB-01',
      specialization: data.specialization || 'Computer Systems',
      assignedBatches: data.assignedBatches || [],
      createdAt: new Date().toISOString().split('T')[0],
    };
    const saved = insertUser(newTeacher, hashPassword(password));
    addSystemActivity(req.user!, 'Admin Added Faculty', `${saved.name} (${saved.employeeCode})`, 'success');
    res.status(201).json({ success: true, user: saved, message: `Added faculty ${saved.name}.` });
  });

  app.put('/api/admin/teachers/:id', requireRole('admin'), (req: AuthedRequest, res) => {
    const stored = getUserByIdStored(req.params.id);
    if (!stored || stored.role !== 'teacher') {
      res.status(404).json({ error: 'Faculty account not found.' });
      return;
    }
    const data = req.body as Partial<User> & { password?: string };
    const clean = sanitizeUser(stored);
    const merged: User = {
      ...clean,
      ...data,
      id: clean.id,
      role: 'teacher',
    };
    const pwHash = data.password && data.password.trim().length >= 6 ? hashPassword(data.password) : undefined;
    const saved = updateUserRecord(clean.id, merged, pwHash);
    res.json({ user: saved });
  });

  app.delete('/api/admin/teachers/:id', requireRole('admin'), (req: AuthedRequest, res) => {
    deleteUserRecord(req.params.id);
    addSystemActivity(req.user!, 'Admin Deleted Faculty', req.params.id, 'warning');
    res.json({ ok: true });
  });

  app.post('/api/admin/subjects', requireRole('admin'), (req: AuthedRequest, res) => {
    const data = req.body as Partial<Subject>;
    if (!data.code || !data.name) {
      res.status(400).json({ error: 'Subject code and name are required.' });
      return;
    }
    const subject: Subject = {
      id: `sub-${Date.now()}`,
      code: data.code.toUpperCase(),
      name: data.name.trim(),
      semesterNumber: Number(data.semesterNumber || 5),
      department: data.department || 'Information Science & Engineering',
      credits: Number(data.credits || 2),
      primaryLanguage: data.primaryLanguage || 'python',
    };
    insertSubjectRecord(subject);
    res.status(201).json({ subject });
  });

  app.post('/api/admin/experiments', requireRole('admin'), (req: AuthedRequest, res) => {
    const data = req.body as Partial<Experiment>;
    if (!data.title || !data.subjectId) {
      res.status(400).json({ error: 'Experiment title and subjectId are required.' });
      return;
    }
    const sub = getSubjects().find((s) => s.id === data.subjectId);
    const exp: Experiment = {
      id: `exp-${Date.now()}`,
      subjectId: data.subjectId,
      subjectCode: data.subjectCode || sub?.code || 'IS504',
      experimentNumber: Number(data.experimentNumber || getExperiments().length + 1),
      title: data.title.trim(),
      description: data.description || '',
      problemStatement: data.problemStatement || data.description || '',
      inputFormat: data.inputFormat || 'Standard Input',
      outputFormat: data.outputFormat || 'Standard Output',
      constraints: data.constraints || [],
      programmingLanguage: data.programmingLanguage || sub?.primaryLanguage || 'python',
      testCases: Array.isArray(data.testCases) ? data.testCases : [],
      starterCode: data.starterCode || '# Starter Code\n',
      maxMarks: Number(data.maxMarks || 30),
    };
    insertExperimentRecord(exp);
    res.status(201).json({ experiment: exp });
  });

  app.post('/api/admin/semesters', requireRole('admin'), (req: AuthedRequest, res) => {
    const { semesterNumber, academicYear } = req.body as {
      semesterNumber?: number;
      academicYear?: string;
    };
    const num = Number(semesterNumber);
    if (!num || num < 1 || num > 8) {
      res.status(400).json({ error: 'Semester number must be between 1 and 8.' });
      return;
    }
    if (getSemesters().some((s) => s.number === num)) {
      res.status(409).json({ error: `Semester ${num} is already configured.` });
      return;
    }
    const result = insertSemesterAndBatches(num, academicYear || '2026-2027');
    res.status(201).json(result);
  });

  app.post('/api/admin/schedules', requireRole('admin'), (req: AuthedRequest, res) => {
    const data = req.body as Partial<ScheduleSlot>;
    if (!data.day || !data.timeSlot || !data.subjectCode || !data.teacherName || !data.room) {
      res.status(400).json({ error: 'All timetable slot fields are required.' });
      return;
    }
    const slot: ScheduleSlot = {
      id: `sch-${Date.now()}`,
      day: data.day,
      timeSlot: data.timeSlot,
      semesterNumber: Number(data.semesterNumber || 5),
      batch: data.batch || 'Batch A',
      subjectCode: data.subjectCode,
      teacherName: data.teacherName,
      room: data.room,
    };
    insertScheduleSlot(slot);
    res.status(201).json({ schedule: slot });
  });

  app.delete('/api/admin/schedules/:id', requireRole('admin'), (req, res) => {
    deleteScheduleSlot(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/system/reset', requireRole('admin'), (req: AuthedRequest, res) => {
    const adminId = req.user!.id;
    seedInitialData(true);
    ensureOngoingSessionsSyncedToLabHistory();
    // Keep the caller's admin session active after reset
    const newToken = crypto.randomBytes(32).toString('hex');
    createAuthSession(adminId, newToken);
    setSessionCookie(req, res, newToken);
    const adminStored = getUserByIdStored(adminId);
    const safeAdmin = adminStored ? sanitizeUser(adminStored) : req.user!;
    res.json({
      ...buildBootstrapPayload(safeAdmin),
      sessionToken: signToken(newToken),
    });
  });

  // --- Dynamic Academic Scheme Management (Preserves All Historical Records) ---
  app.get('/api/schemes', requireAuth, (_req, res) => {
    res.json({
      schemes: getAcademicSchemes(),
      activeScheme: getActiveAcademicScheme(),
    });
  });

  app.post('/api/schemes', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const body = req.body as Partial<AcademicScheme> & { activateImmediately?: boolean };
    const name = (body.name || '').trim();
    const year = Number(body.year || new Date().getFullYear());
    if (!name || !Number.isFinite(year)) {
      res.status(400).json({ error: 'Scheme name and valid year are required.' });
      return;
    }
    const dist = body.marksDistribution || { ...DEFAULT_MARKS_DISTRIBUTION };
    const r5 = body.conductionRubric5 || { ...DEFAULT_RUBRIC_5 };
    const distSum = roundTo2((dist.conductionMax || 0) + (dist.recordMax || 0) + (dist.vivaQuizMax || 0));
    if (Math.abs(distSum - (dist.totalMarks || 0)) > 0.05 || (dist.totalMarks || 0) <= 0) {
      res.status(400).json({
        error: `Marks components (${dist.conductionMax} + ${dist.recordMax} + ${dist.vivaQuizMax} = ${distSum}) must equal Total Marks (${dist.totalMarks}).`,
      });
      return;
    }
    const r5Sum = roundTo2(
      (r5.compilationAndExecution || 0) +
        (r5.testCaseVerification || 0) +
        (r5.logicalImplementation || 0) +
        (r5.programCompleteness || 0) +
        (r5.independentOriginality || 0)
    );
    if (Math.abs(r5Sum - dist.conductionMax) > 0.05) {
      res.status(400).json({
        error: `5-component conduction rubric sum (${r5Sum}) must match Conduction Max (${dist.conductionMax}).`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const scheme: AcademicScheme = {
      id: body.id || `schm-${year}-${Date.now()}`,
      name,
      year,
      description: (body.description || `${name} CIE Lab Assessment Scheme`).trim(),
      isActive: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      marksDistribution: dist,
      conductionRubric5: r5,
      deductionPolicy: {
        ...DEFAULT_DEDUCTION_POLICY,
        ...(body.deductionPolicy || {}),
      },
    };
    upsertAcademicScheme(scheme);
    const finalScheme = body.activateImmediately ? activateAcademicScheme(scheme.id) || scheme : scheme;
    addSystemActivity(req.user!, 'Created Academic Scheme', `${finalScheme.name} (${finalScheme.year})`, 'success');
    res.status(201).json({
      scheme: finalScheme,
      schemes: getAcademicSchemes(),
      activeScheme: getActiveAcademicScheme(),
    });
  });

  app.put('/api/schemes/:id', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const existing = getAcademicSchemeById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Academic scheme not found.' });
      return;
    }
    const body = req.body as Partial<AcademicScheme>;
    const dist = body.marksDistribution || existing.marksDistribution;
    const r5 = body.conductionRubric5 || existing.conductionRubric5;
    const distSum = roundTo2((dist.conductionMax || 0) + (dist.recordMax || 0) + (dist.vivaQuizMax || 0));
    if (Math.abs(distSum - (dist.totalMarks || 0)) > 0.05 || (dist.totalMarks || 0) <= 0) {
      res.status(400).json({
        error: `Marks components (${distSum}) must equal Total Marks (${dist.totalMarks}).`,
      });
      return;
    }
    const r5Sum = roundTo2(
      (r5.compilationAndExecution || 0) +
        (r5.testCaseVerification || 0) +
        (r5.logicalImplementation || 0) +
        (r5.programCompleteness || 0) +
        (r5.independentOriginality || 0)
    );
    if (Math.abs(r5Sum - dist.conductionMax) > 0.05) {
      res.status(400).json({
        error: `5-component conduction rubric sum (${r5Sum}) must match Conduction Max (${dist.conductionMax}).`,
      });
      return;
    }

    const updated: AcademicScheme = {
      ...existing,
      name: (body.name ?? existing.name).trim(),
      year: Number(body.year ?? existing.year),
      description: (body.description ?? existing.description).trim(),
      marksDistribution: dist,
      conductionRubric5: r5,
      deductionPolicy: {
        ...existing.deductionPolicy,
        ...(body.deductionPolicy || {}),
      },
      updatedAt: new Date().toISOString(),
    };
    upsertAcademicScheme(updated);
    addSystemActivity(req.user!, 'Updated Academic Scheme', updated.name, 'info');
    res.json({
      scheme: updated,
      schemes: getAcademicSchemes(),
      activeScheme: getActiveAcademicScheme(),
    });
  });

  app.post('/api/schemes/:id/activate', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const activated = activateAcademicScheme(req.params.id);
    if (!activated) {
      res.status(404).json({ error: 'Academic scheme not found.' });
      return;
    }
    // Historical ExperimentEvaluationRecords & Submissions remain strictly untouched!
    addSystemActivity(req.user!, 'Activated Academic Scheme', `${activated.name} (historical records preserved)`, 'success');
    res.json({
      scheme: activated,
      schemes: getAcademicSchemes(),
      activeScheme: activated,
    });
  });

  // --- Faculty Subject, Lab Program & Assignment Management ---
  app.post('/api/faculty/subjects', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const data = req.body as Partial<Subject>;
    if (!data.code?.trim() || !data.name?.trim()) {
      res.status(400).json({ error: 'Subject code and name are required.' });
      return;
    }
    const subject: Subject = {
      id: `sub-${Date.now()}`,
      schemeId: data.schemeId || getActiveAcademicScheme().id,
      code: data.code.trim().toUpperCase(),
      name: data.name.trim(),
      semesterNumber: Number(data.semesterNumber || 5),
      department: (data.department || 'Information Science & Engineering').trim(),
      credits: Number(data.credits || 2),
      primaryLanguage: data.primaryLanguage || 'python',
    };
    upsertSubjectRecord(subject);
    addSystemActivity(req.user!, 'Created Subject', `${subject.code} — ${subject.name} (Sem ${subject.semesterNumber})`, 'success');
    res.status(201).json({ subject, subjects: getSubjects() });
  });

  app.put('/api/faculty/subjects/:id', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const existing = getSubjects().find((s) => s.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    const data = req.body as Partial<Subject>;
    const updated = upsertSubjectRecord({
      ...existing,
      schemeId: data.schemeId ?? existing.schemeId,
      code: data.code ? data.code.trim().toUpperCase() : existing.code,
      name: data.name ? data.name.trim() : existing.name,
      semesterNumber: data.semesterNumber ? Number(data.semesterNumber) : existing.semesterNumber,
      department: data.department ? data.department.trim() : existing.department,
      credits: data.credits !== undefined ? Number(data.credits) : existing.credits,
      primaryLanguage: data.primaryLanguage || existing.primaryLanguage,
    });
    res.json({ subject: updated, subjects: getSubjects() });
  });

  app.post('/api/faculty/experiments', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const data = req.body as Partial<Experiment>;
    if (!data.title?.trim() || !data.subjectId) {
      res.status(400).json({ error: 'Program title and subjectId are required.' });
      return;
    }
    const sub = getSubjects().find((s) => s.id === data.subjectId);
    const schemeId = data.schemeId || sub?.schemeId || getActiveAcademicScheme().id;
    const scheme = getAcademicSchemeById(schemeId) || getActiveAcademicScheme();
    const existingInSubject = getExperiments().filter((e) => e.subjectId === data.subjectId);

    const exp: Experiment = {
      id: `exp-${Date.now()}`,
      schemeId,
      subjectId: data.subjectId,
      subjectCode: data.subjectCode || sub?.code || 'IS504',
      experimentNumber: Number(data.experimentNumber || existingInSubject.length + 1),
      title: data.title.trim(),
      description: (data.description || '').trim(),
      problemStatement: (data.problemStatement || data.description || '').trim(),
      inputFormat: (data.inputFormat || 'Standard Input').trim(),
      outputFormat: (data.outputFormat || 'Standard Output').trim(),
      constraints: Array.isArray(data.constraints) ? data.constraints : [],
      programmingLanguage: data.programmingLanguage || sub?.primaryLanguage || 'python',
      testCases: Array.isArray(data.testCases) && data.testCases.length > 0
        ? data.testCases
        : [{ id: `tc-${Date.now()}-1`, input: '', expectedOutput: '', isHidden: false }],
      starterCode: data.starterCode || '# Write your program here\n',
      maxMarks: Number(data.maxMarks || scheme.marksDistribution.totalMarks || 30),
      rubric5: data.rubric5,
      deductionPolicy: data.deductionPolicy,
      requirements: data.requirements || { requiresInputRead: true },
    };
    upsertExperimentRecord(exp);
    addSystemActivity(req.user!, 'Created Lab Program', `${exp.subjectCode} Exp #${exp.experimentNumber}: ${exp.title}`, 'success');
    res.status(201).json({ experiment: exp, experiments: getExperiments() });
  });

  app.put('/api/faculty/experiments/:id', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const existing = getExperimentById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Lab program not found.' });
      return;
    }
    const data = req.body as Partial<Experiment>;
    const updated: Experiment = {
      ...existing,
      ...data,
      id: existing.id,
      title: (data.title ?? existing.title).trim(),
      testCases: Array.isArray(data.testCases) ? data.testCases : existing.testCases,
    };
    upsertExperimentRecord(updated);
    addSystemActivity(req.user!, 'Updated Lab Program', `${updated.subjectCode} Exp #${updated.experimentNumber}: ${updated.title}`, 'info');
    res.json({ experiment: updated, experiments: getExperiments() });
  });

  app.delete('/api/faculty/experiments/:id', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const existing = getExperimentById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Lab program not found.' });
      return;
    }
    deleteExperimentRecord(existing.id);
    addSystemActivity(req.user!, 'Deleted Lab Program', `${existing.subjectCode} Exp #${existing.experimentNumber}: ${existing.title}`, 'warning');
    res.json({ ok: true, experiments: getExperiments() });
  });

  app.post('/api/faculty/assign-program', requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const {
      experimentId,
      semesterNumber,
      batch,
      assignScope,
      allowedStudentIds,
      evaluationActivityType,
      isCopyPasteRestricted,
      startDate,
      startTime,
      endTime,
      durationMinutes,
      instructions,
      launchImmediately,
    } = req.body as {
      experimentId?: string;
      semesterNumber?: number;
      batch?: BatchName;
      assignScope?: 'cohort' | 'individual';
      allowedStudentIds?: string[];
      evaluationActivityType?: 'viva' | 'quiz';
      isCopyPasteRestricted?: boolean;
      startDate?: string;
      startTime?: string;
      endTime?: string;
      durationMinutes?: number;
      instructions?: string;
      launchImmediately?: boolean;
    };

    const exp = experimentId ? getExperimentById(experimentId) : null;
    if (!exp) {
      res.status(404).json({ error: 'Target lab program was not found.' });
      return;
    }
    const sub = getSubjects().find((s) => s.id === exp.subjectId);
    const sem = Number(semesterNumber || sub?.semesterNumber || 5);
    const targetBatch: BatchName = batch || 'Batch A';

    if (assignScope === 'individual' && (!Array.isArray(allowedStudentIds) || allowedStudentIds.length === 0)) {
      res.status(400).json({ error: 'Select at least one student for individual assignment.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const today = startDate || nowIso.split('T')[0];
    const resolvedScheme = resolveExperimentSchemePolicy(exp);

    const newSession: LabSession = {
      id: `ls-assign-${Date.now()}`,
      schemeId: resolvedScheme.scheme.id,
      title: `Exp ${exp.experimentNumber}: ${exp.title}`,
      subjectId: exp.subjectId,
      subjectName: sub?.name || exp.subjectCode,
      subjectCode: exp.subjectCode,
      semesterNumber: sem,
      batch: targetBatch,
      experimentId: exp.id,
      experimentName: exp.title,
      programmingLanguage: exp.programmingLanguage,
      teacherId: req.user!.id,
      teacherName: req.user!.name,
      startDate: today,
      startTime: startTime || '09:00',
      endTime: endTime || '12:00',
      instructions:
        instructions ||
        `Assigned under ${resolvedScheme.scheme.name}. All visible & hidden test cases are automatically evaluated.`,
      isCopyPasteRestricted:
        typeof isCopyPasteRestricted === 'boolean'
          ? isCopyPasteRestricted
          : resolvedScheme.deductionPolicy.restrictCopyPaste,
      evaluationActivityType: evaluationActivityType === 'viva' ? 'viva' : 'quiz',
      status: launchImmediately ? 'ongoing' : 'scheduled',
      durationMinutes: Number(durationMinutes || 120),
      startedAt: launchImmediately ? nowIso : undefined,
      createdAt: nowIso,
      isMakeup: false,
      allowedStudentIds: assignScope === 'individual' ? allowedStudentIds : undefined,
    };

    upsertLabSession(newSession);

    const targetStudents = getAllUsersSanitized().filter((u) => {
      if (u.role !== 'student') return false;
      if (assignScope === 'individual') {
        return Boolean(allowedStudentIds?.includes(u.id));
      }
      return (u.semester || u.currentSemester || 5) === sem && (u.batch || 'Batch A') === targetBatch;
    });

    const createdEvals: ExperimentEvaluationRecord[] = [];
    for (const st of targetStudents) {
      const ev = ensureEvaluationRecord(st, exp, newSession.id, today);
      createdEvals.push(ev);
      upsertStudentNotification({
        id: `snot-assign-${Date.now()}-${st.id.slice(-4)}`,
        studentId: st.id,
        title: `Lab Program Assigned: ${exp.title}`,
        description: `${req.user!.name} assigned ${exp.subjectCode} Exp #${exp.experimentNumber} (${resolvedScheme.scheme.name})${assignScope === 'individual' ? ' directly to your USN' : ` to Sem ${sem} ${targetBatch}`}.`,
        category: 'assignment',
        subCategory: 'new_assignment',
        timestamp: 'Just now',
        isRead: false,
        priority: 'important',
        assignmentName: exp.title,
      });
    }

    addSystemActivity(
      req.user!,
      'Assigned Lab Program',
      `${exp.subjectCode} Exp #${exp.experimentNumber} -> ${assignScope === 'individual' ? `${targetStudents.length} selected student(s)` : `Sem ${sem} ${targetBatch}`}`,
      'success'
    );

    res.status(201).json({
      session: newSession,
      assignedCount: targetStudents.length,
      evaluations: createdEvals,
    });
  });

  // --- Faculty-Only Daily Lab Activity Report System (Strict RBAC & Cohort Enforcement) ---
  app.get('/api/reports/daily-activity', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role === 'student') {
      res.status(403).json({
        error: 'Access denied: Daily Lab Activity Reports are restricted to authorized faculty only.',
      });
      return;
    }
    if (user.role === 'teacher' && !isTeacherReportAccessEnabled(user)) {
      res.status(403).json({
        error: 'Your Daily Lab Activity Report permission has been disabled by the administrator.',
      });
      return;
    }

    const qSem = Number(req.query.semester || user.assignedBatches?.[0]?.semester || 5);
    const qBatch = (String(req.query.batch || user.assignedBatches?.[0]?.batch || 'Batch A') as BatchName);
    const qSubjectId = String(
      req.query.subjectId ||
        user.assignedBatches?.find((ab) => ab.semester === qSem && ab.batch === qBatch)?.subjectId ||
        getSubjects().find((s) => s.semesterNumber === qSem)?.id ||
        'sub-is504'
    );
    const qDate = String(req.query.date || todayIsoDate());
    const qSessionId = req.query.labSessionId ? String(req.query.labSessionId) : undefined;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(qDate)) {
      res.status(400).json({ error: 'Invalid date format. Expected YYYY-MM-DD.' });
      return;
    }

    if (
      user.role === 'teacher' &&
      !isUserAuthorizedForCohortSubject(user, {
        semesterNumber: qSem,
        batch: qBatch,
        subjectId: qSubjectId,
      })
    ) {
      res.status(403).json({
        error: `Access denied: you are not assigned to Semester ${qSem} ${qBatch} for subject ${qSubjectId}.`,
      });
      return;
    }

    const collection = buildDailyLabActivityReportCollection({
      labDate: qDate,
      semesterNumber: qSem,
      batch: qBatch,
      subjectId: qSubjectId,
      labSessionId: qSessionId,
    });

    const availableDates = Array.from(
      new Set([
        todayIsoDate(),
        ...getAvailableDailyReportDates({
          semesterNumber: qSem,
          batch: qBatch,
          subjectId: qSubjectId,
        }),
        ...collection.labSessionsForFilter.map((ls) => ls.startDate).filter(Boolean),
      ])
    ).sort((a, b) => b.localeCompare(a));

    res.json({
      reports: collection.reports,
      summary: collection.summary,
      labSessions: collection.labSessionsForFilter,
      availableDates,
    });
  });

  app.get('/api/reports/daily-activity/student/:studentId', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role === 'student') {
      res.status(403).json({
        error: 'Access denied: Daily Lab Activity Reports are restricted to authorized faculty only.',
      });
      return;
    }
    if (user.role === 'teacher' && !isTeacherReportAccessEnabled(user)) {
      res.status(403).json({
        error: 'Your Daily Lab Activity Report permission has been disabled by the administrator.',
      });
      return;
    }

    const storedStudent = getUserByIdStored(req.params.studentId);
    if (!storedStudent || storedStudent.role !== 'student') {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const student = sanitizeUser(storedStudent);
    const stuSem = student.semester || student.currentSemester || 5;
    const stuBatch = student.batch || 'Batch A';
    const qSubjectId = String(
      req.query.subjectId ||
        user.assignedBatches?.find((ab) => ab.semester === stuSem && ab.batch === stuBatch)?.subjectId ||
        getSubjects().find((s) => s.semesterNumber === stuSem)?.id ||
        'sub-is504'
    );
    const qDate = String(req.query.date || todayIsoDate());
    const qSessionId = req.query.labSessionId ? String(req.query.labSessionId) : undefined;

    if (
      user.role === 'teacher' &&
      !isUserAuthorizedForCohortSubject(user, {
        semesterNumber: stuSem,
        batch: stuBatch,
        subjectId: qSubjectId,
      })
    ) {
      res.status(403).json({
        error: `Access denied: you are not assigned to ${student.name}'s cohort (Sem ${stuSem} ${stuBatch}, subject ${qSubjectId}).`,
      });
      return;
    }

    const collection = buildDailyLabActivityReportCollection({
      labDate: qDate,
      semesterNumber: stuSem,
      batch: stuBatch,
      subjectId: qSubjectId,
      labSessionId: qSessionId,
    });

    const report = collection.reports.find((r) => r.studentId === student.id);
    if (!report) {
      res.status(404).json({ error: 'Individual report could not be resolved.' });
      return;
    }

    res.json({ report, summary: collection.summary });
  });

  app.put('/api/admin/faculty-permissions/:teacherId', requireRole('admin'), (req: AuthedRequest, res) => {
    const stored = getUserByIdStored(req.params.teacherId);
    if (!stored || stored.role !== 'teacher') {
      res.status(404).json({ error: 'Faculty account not found.' });
      return;
    }
    const { canAccessDailyReports, assignedBatches, labRoom } = req.body as {
      canAccessDailyReports?: boolean;
      assignedBatches?: Array<{ semester: number; batch: BatchName; subjectId: string }>;
      labRoom?: string;
    };
    const clean = sanitizeUser(stored);
    const updated = updateUserRecord(clean.id, {
      ...clean,
      canAccessDailyReports:
        typeof canAccessDailyReports === 'boolean'
          ? canAccessDailyReports
          : clean.canAccessDailyReports !== false,
      assignedBatches: Array.isArray(assignedBatches) ? assignedBatches : clean.assignedBatches,
      labRoom: labRoom !== undefined ? labRoom : clean.labRoom,
    });
    addSystemActivity(
      req.user!,
      'Updated Faculty Report Permissions',
      `${updated.name}: Daily Reports ${updated.canAccessDailyReports !== false ? 'Enabled' : 'Restricted'} (${updated.assignedBatches?.length || 0} cohorts)`,
      'info'
    );
    res.json({ user: updated });
  });

  // --- Vite / Static Frontend Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartLab server & Socket.IO listening on http://0.0.0.0:${PORT}`);
  });
}

createAppServer().catch((err) => {
  console.error('Failed to start SmartLab server:', err);
  process.exit(1);
});
