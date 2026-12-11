import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { BatchName, ExperimentEvaluationRecord, QuizVivaMarkRecord } from '../../types';
import {
  clamp,
  deriveConductionSplit,
  getDisplayAttendanceLabel,
  makeEvaluationId,
  MARKS_WEIGHTAGE,
  roundTo2,
} from '../../services/marksEvaluationService';
import { downloadQuizVivaMarksExcel } from '../../utils/dailyReportExport';
import {
  Award,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Layers,
  RefreshCw,
  Save,
  Search,
  UserCheck,
  AlertCircle,
  Eye,
  X,
} from 'lucide-react';

interface BatchLabDraft {
  labDate?: string;
  record?: string;
  viva?: string;
  programExecution?: string;
  output?: string;
  practicalConduction?: string;
}

export const QuizVivaMarksView: React.FC = () => {
  const {
    currentUser,
    users,
    subjects,
    experiments,
    labSessions,
    experimentEvaluations,
    quizzes,
    fetchQuizVivaMarks,
    updateManualVivaMarks,
    updateBulkManualVivaMarks,
    upsertExperimentEvaluation,
    initializeCohortExperimentEvaluations,
    updateCohortActivityType,
  } = useApp();

  const assignedBatches = useMemo(
    () => currentUser?.assignedBatches || [],
    [currentUser?.assignedBatches]
  );

  const [selectedCohortKey, setSelectedCohortKey] = useState<string>(() => {
    const first = assignedBatches[0];
    return first ? `${first.semester}::${first.batch}::${first.subjectId}` : '5::Batch A::sub-is504';
  });

  useEffect(() => {
    if (assignedBatches.length > 0) {
      const exists = assignedBatches.some(
        (ab) => `${ab.semester}::${ab.batch}::${ab.subjectId}` === selectedCohortKey
      );
      if (!exists) {
        const first = assignedBatches[0];
        setSelectedCohortKey(`${first.semester}::${first.batch}::${first.subjectId}`);
      }
    }
  }, [assignedBatches, selectedCohortKey]);

  const parsedCohort = useMemo(() => {
    const [semStr, batchStr, subId] = selectedCohortKey.split('::');
    const semester = Number(semStr || 5);
    const batch = (batchStr || 'Batch A') as BatchName;
    const subject =
      subjects.find((s) => s.id === subId) ||
      subjects.find((s) => s.semesterNumber === semester);
    return {
      semester,
      batch,
      subjectId: subId || subject?.id || 'sub-is504',
      subjectCode: subject?.code || `IS${semester}04`,
      subjectName: subject?.name || 'Laboratory Course',
    };
  }, [selectedCohortKey, subjects]);

  const cohortQuizzes = useMemo(() => {
    return quizzes.filter(
      (q) =>
        q.assessmentType !== 'viva' &&
        q.semesterNumber === parsedCohort.semester &&
        (q.batch === 'All Batches' || q.batch === parsedCohort.batch) &&
        q.subjectCode === parsedCohort.subjectCode
    );
  }, [quizzes, parsedCohort]);

  const cohortExperiments = useMemo(() => {
    const subjectIdsInSem = new Set(
      subjects.filter((s) => s.semesterNumber === parsedCohort.semester).map((s) => s.id)
    );
    const bySubject = experiments.filter(
      (ex) =>
        ex.subjectCode === parsedCohort.subjectCode ||
        ex.subjectId === parsedCohort.subjectId ||
        subjectIdsInSem.has(ex.subjectId)
    );
    return bySubject.length > 0 ? bySubject : experiments;
  }, [experiments, subjects, parsedCohort.subjectCode, parsedCohort.subjectId, parsedCohort.semester]);

  const [registerViewMode, setRegisterViewMode] = useState<'batch_labs' | 'quiz_viva'>(
    'batch_labs'
  );
  const [batchLabExpFilter, setBatchLabExpFilter] = useState<string>('all');
  const [batchLabSearch, setBatchLabSearch] = useState<string>('');
  const [batchDrafts, setBatchDrafts] = useState<Record<string, BatchLabDraft>>({});
  const [savingBatchRowKey, setSavingBatchRowKey] = useState<string | null>(null);
  const [isSavingAllBatchRows, setIsSavingAllBatchRows] = useState<boolean>(false);
  const [isInitializingBatchLabs, setIsInitializingBatchLabs] = useState<boolean>(false);

  const [selectedQuizId, setSelectedQuizId] = useState<string>('');
  const [selectedExperimentId, setSelectedExperimentId] = useState<string>(
    () => cohortExperiments[0]?.id || experiments[0]?.id || 'exp-01'
  );
  const [records, setRecords] = useState<QuizVivaMarkRecord[]>([]);
  const [vivaDrafts, setVivaDrafts] = useState<Record<string, string>>({});
  const [recordMarkDrafts, setRecordMarkDrafts] = useState<Record<string, string>>({});
  const [vivaMaxInput, setVivaMaxInput] = useState<number>(10);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const [isBulkSaving, setIsBulkSaving] = useState<boolean>(false);
  const [isSwitchingMode, setIsSwitchingMode] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [studentModalRecord, setStudentModalRecord] = useState<QuizVivaMarkRecord | null>(null);

  useEffect(() => {
    const active = cohortQuizzes.find((q) => q.status === 'active') || cohortQuizzes[0];
    setSelectedQuizId(active ? active.id : 'subject-viva');
    if (active?.experimentId) {
      setSelectedExperimentId(active.experimentId);
    } else if (cohortExperiments[0]?.id) {
      setSelectedExperimentId(cohortExperiments[0].id);
    }
  }, [parsedCohort.semester, parsedCohort.batch, parsedCohort.subjectCode]);

  const selectedQuizObj = useMemo(
    () => cohortQuizzes.find((q) => q.id === selectedQuizId) || null,
    [cohortQuizzes, selectedQuizId]
  );

  const activeExperimentId =
    selectedQuizObj?.experimentId || selectedExperimentId || cohortExperiments[0]?.id || 'exp-01';

  const activeExperimentObj = useMemo(
    () => experiments.find((ex) => ex.id === activeExperimentId) || null,
    [experiments, activeExperimentId]
  );

  const matchingCohortSession = useMemo(
    () =>
      labSessions.find(
        (ls) =>
          !ls.isMakeup &&
          ls.semesterNumber === parsedCohort.semester &&
          ls.batch === parsedCohort.batch &&
          ls.experimentId === activeExperimentId
      ) || null,
    [labSessions, parsedCohort.semester, parsedCohort.batch, activeExperimentId]
  );

  const activeMode: 'quiz' | 'viva' = useMemo(() => {
    if (matchingCohortSession?.evaluationActivityType) {
      return matchingCohortSession.evaluationActivityType;
    }
    const sampleEval = experimentEvaluations.find(
      (ev) =>
        ev.semesterNumber === parsedCohort.semester &&
        ev.batch === parsedCohort.batch &&
        ev.experimentId === activeExperimentId
    );
    if (sampleEval?.selectedActivityType) return sampleEval.selectedActivityType;
    if (selectedQuizId === 'subject-viva') return 'viva';
    return 'quiz';
  }, [
    matchingCohortSession,
    experimentEvaluations,
    parsedCohort.semester,
    parsedCohort.batch,
    activeExperimentId,
    selectedQuizId,
  ]);

  const evalByStudentId = useMemo(() => {
    const map = new Map<string, (typeof experimentEvaluations)[number]>();
    for (const ev of experimentEvaluations) {
      if (ev.experimentId === activeExperimentId) {
        map.set(ev.studentId, ev);
      }
    }
    return map;
  }, [experimentEvaluations, activeExperimentId]);

  const loadMarks = useCallback(async () => {
    if (!parsedCohort.subjectId) return;
    setIsLoading(true);
    setStatusMessage(null);
    const res = await fetchQuizVivaMarks({
      semester: parsedCohort.semester,
      batch: parsedCohort.batch,
      subjectId: parsedCohort.subjectId,
      quizId: selectedQuizId || undefined,
    });
    if (!res.ok) {
      setStatusMessage({
        type: 'error',
        text: res.error || 'Unable to fetch quiz & viva marks for this batch.',
      });
      setRecords([]);
    } else {
      const list = res.records || [];
      setRecords(list);
      const drafts: Record<string, string> = {};
      for (const r of list) {
        drafts[r.id] = String(r.vivaMarks ?? 0);
      }
      setVivaDrafts(drafts);
      if (list[0]?.vivaMaxMarks) {
        setVivaMaxInput(list[0].vivaMaxMarks);
      }
      if (res.resolvedQuizId && !selectedQuizId) {
        setSelectedQuizId(res.resolvedQuizId);
      }
    }
    setIsLoading(false);
  }, [fetchQuizVivaMarks, parsedCohort, selectedQuizId]);

  useEffect(() => {
    setRecordMarkDrafts((prev) => {
      const next: Record<string, string> = { ...prev };
      for (const r of records) {
        const linkedEval = evalByStudentId.get(r.studentId);
        next[r.studentId] = String(linkedEval?.labRecordMarks ?? 0);
      }
      return next;
    });
  }, [activeExperimentId, evalByStudentId, records]);

  useEffect(() => {
    if (assignedBatches.length > 0 || currentUser?.role === 'admin') {
      void loadMarks();
    }
  }, [loadMarks, assignedBatches.length, currentUser?.role]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (!q) return true;
      return (
        r.studentName.toLowerCase().includes(q) ||
        (r.usn || '').toLowerCase().includes(q) ||
        r.studentId.toLowerCase().includes(q) ||
        r.quizTitle.toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery]);

  const getDraftViva = (rec: QuizVivaMarkRecord): number => {
    const raw = vivaDrafts[rec.id];
    if (raw === undefined || raw.trim() === '') return 0;
    const num = Number(raw);
    return Number.isFinite(num) ? num : 0;
  };

  const getDraftRecordMark = (studentId: string): number => {
    const linkedEval = evalByStudentId.get(studentId);
    const raw = recordMarkDrafts[studentId];
    if (raw === undefined || raw.trim() === '') return linkedEval?.labRecordMarks ?? 0;
    const num = Number(raw);
    return Number.isFinite(num) ? num : linkedEval?.labRecordMarks ?? 0;
  };

  const dirtyRows = useMemo(() => {
    return records.filter((r) => {
      const draftStr = vivaDrafts[r.id];
      const vivaNum = draftStr !== undefined ? Number(draftStr) : r.vivaMarks;
      const vivaChanged =
        activeMode === 'viva' &&
        Number.isFinite(vivaNum) &&
        (Math.round(vivaNum * 100) !== Math.round(r.vivaMarks * 100) ||
          r.vivaMaxMarks !== vivaMaxInput);

      const linkedEval = evalByStudentId.get(r.studentId);
      const recStr = recordMarkDrafts[r.studentId];
      const recNum = recStr !== undefined ? Number(recStr) : linkedEval?.labRecordMarks ?? 0;
      const recChanged =
        Number.isFinite(recNum) &&
        Math.round(recNum * 100) !== Math.round((linkedEval?.labRecordMarks ?? 0) * 100);

      return vivaChanged || recChanged;
    });
  }, [records, vivaDrafts, vivaMaxInput, recordMarkDrafts, evalByStudentId, activeMode]);

  const quizSubmittedCount = records.filter(
    (r) => Boolean(r.quizSubmittedAt) || r.quizMarks > 0
  ).length;
  const vivaEnteredCount = records.filter((r) => Boolean(r.vivaUpdatedAt)).length;
  const avgTotal =
    records.length > 0
      ? Math.round(
          (records.reduce((sum, r) => sum + r.quizMarks + getDraftViva(r), 0) /
            records.length) *
            100
        ) / 100
      : 0;

  const handleSwitchMode = async (nextMode: 'quiz' | 'viva') => {
    if (isSwitchingMode) return;
    setIsSwitchingMode(true);
    setStatusMessage(null);
    try {
      await updateCohortActivityType({
        semesterNumber: parsedCohort.semester,
        batch: parsedCohort.batch,
        experimentId: activeExperimentId,
        activityType: nextMode,
        sessionId: matchingCohortSession?.id,
      });
      setStatusMessage({
        type: 'success',
        text:
          nextMode === 'quiz'
            ? `Switched Sem ${parsedCohort.semester} ${parsedCohort.batch} (Exp #${activeExperimentObj?.experimentNumber || 1}) to Conduct Quiz — quiz marks are auto-allotted directly from submissions.`
            : `Switched Sem ${parsedCohort.semester} ${parsedCohort.batch} (Exp #${activeExperimentObj?.experimentNumber || 1}) to Conduct Viva — teacher assigns Viva marks manually.`,
      });
    } finally {
      setIsSwitchingMode(false);
    }
  };

  const handleSaveSingleRow = async (rec: QuizVivaMarkRecord) => {
    const numericViva = Number(vivaDrafts[rec.id] ?? rec.vivaMarks);
    const numericRecord = Number(
      recordMarkDrafts[rec.studentId] ?? evalByStudentId.get(rec.studentId)?.labRecordMarks ?? 0
    );

    if (activeMode === 'viva' && (!Number.isFinite(numericViva) || numericViva < 0 || numericViva > vivaMaxInput)) {
      setStatusMessage({
        type: 'error',
        text: `Viva marks for ${rec.studentName} must be between 0 and ${vivaMaxInput}.`,
      });
      return;
    }
    if (!Number.isFinite(numericRecord) || numericRecord < 0 || numericRecord > 7) {
      setStatusMessage({
        type: 'error',
        text: `Record marks for ${rec.studentName} must be between 0 and 7.`,
      });
      return;
    }

    setSavingRowId(rec.id);
    setStatusMessage(null);

    let savedRec = rec;
    if (activeMode === 'viva') {
      const res = await updateManualVivaMarks(rec.studentId, {
        subjectId: rec.subjectId,
        quizId: rec.quizId,
        experimentId: activeExperimentId,
        vivaMarks: numericViva,
        vivaMaxMarks: vivaMaxInput,
      });
      if (!res.ok || !res.record) {
        setSavingRowId(null);
        setStatusMessage({
          type: 'error',
          text: res.error || 'Only assigned faculty can enter or update viva marks.',
        });
        return;
      }
      savedRec = res.record;
      setRecords((prev) => prev.map((r) => (r.id === savedRec.id ? savedRec : r)));
      setVivaDrafts((prev) => ({ ...prev, [savedRec.id]: String(savedRec.vivaMarks) }));
    }

    await upsertExperimentEvaluation(
      rec.studentId,
      activeExperimentId,
      {
        labRecordMarks: numericRecord,
        recordSubmitted: numericRecord > 0 ? true : evalByStudentId.get(rec.studentId)?.recordSubmitted,
      },
      `Faculty assigned manual Record marks (${numericRecord}/7) from Batch Marks Console`
    );

    setSavingRowId(null);
    setStatusMessage({
      type: 'success',
      text:
        activeMode === 'viva'
          ? `Saved Record (${numericRecord}/7) & Viva (${savedRec.vivaMarks}/${vivaMaxInput}) for ${savedRec.studentName} (${savedRec.usn}).`
          : `Saved manual Record marks (${numericRecord}/7) for ${savedRec.studentName} (${savedRec.usn}); Quiz marks (${savedRec.quizMarks}) remain auto-allotted.`,
    });
  };

  const handleSaveAllModified = async () => {
    const targets = dirtyRows.length > 0 ? dirtyRows : records;
    if (targets.length === 0) return;

    for (const r of targets) {
      if (activeMode === 'viva') {
        const val = Number(vivaDrafts[r.id] ?? r.vivaMarks);
        if (!Number.isFinite(val) || val < 0 || val > vivaMaxInput) {
          setStatusMessage({
            type: 'error',
            text: `Invalid viva mark for ${r.studentName} (${r.usn}). Enter a number between 0 and ${vivaMaxInput}.`,
          });
          return;
        }
      }
      const recVal = getDraftRecordMark(r.studentId);
      if (!Number.isFinite(recVal) || recVal < 0 || recVal > 7) {
        setStatusMessage({
          type: 'error',
          text: `Invalid Record mark for ${r.studentName} (${r.usn}). Enter a number between 0 and 7.`,
        });
        return;
      }
    }

    setIsBulkSaving(true);
    setStatusMessage(null);

    if (activeMode === 'viva') {
      const res = await updateBulkManualVivaMarks(
        targets.map((r) => ({
          studentId: r.studentId,
          subjectId: r.subjectId,
          quizId: r.quizId,
          experimentId: activeExperimentId,
          vivaMarks: Number(vivaDrafts[r.id] ?? r.vivaMarks),
          vivaMaxMarks: vivaMaxInput,
        }))
      );
      if (!res.ok || !res.records) {
        setIsBulkSaving(false);
        setStatusMessage({
          type: 'error',
          text: res.error || 'Failed to save viva marks batch update.',
        });
        return;
      }
      const updatedMap = new Map(res.records.map((r) => [r.id, r]));
      setRecords((prev) => prev.map((r) => updatedMap.get(r.id) || r));
    }

    // Save any changed Record Marks (/7)
    let recordUpdateCount = 0;
    for (const r of targets) {
      const recVal = getDraftRecordMark(r.studentId);
      const existingRec = evalByStudentId.get(r.studentId)?.labRecordMarks ?? 0;
      if (Math.round(recVal * 100) !== Math.round(existingRec * 100)) {
        await upsertExperimentEvaluation(
          r.studentId,
          activeExperimentId,
          {
            labRecordMarks: recVal,
            recordSubmitted: recVal > 0 ? true : evalByStudentId.get(r.studentId)?.recordSubmitted,
          },
          `Batch assigned manual Record marks (${recVal}/7)`
        );
        recordUpdateCount += 1;
      }
    }

    setIsBulkSaving(false);
    setStatusMessage({
      type: 'success',
      text:
        activeMode === 'viva'
          ? `Saved manual Viva marks${recordUpdateCount > 0 ? ` and ${recordUpdateCount} Record mark(s)` : ''} across ${targets.length} student(s).`
          : `Saved manual Record marks for ${recordUpdateCount || targets.length} student(s). Auto-evaluated Quiz marks preserved.`,
    });
  };

  const handleExportStudentWiseCsv = () => {
    const headers = [
      'Student ID',
      'USN',
      'Student Name',
      'Batch',
      'Subject',
      'Quiz Title',
      'Quiz Marks',
      'Quiz Max',
      'Viva Marks',
      'Viva Max',
      'Total Marks',
      'Assigned Faculty',
    ];
    const rows = filteredRecords.map((r) => [
      r.studentId,
      r.usn || '',
      r.studentName,
      `Sem ${r.semesterNumber} ${r.batch}`,
      `${r.subjectCode} - ${r.subjectName}`,
      r.quizTitle,
      String(r.quizMarks),
      String(r.quizMaxMarks),
      String(r.vivaMarks),
      String(r.vivaMaxMarks),
      String(r.totalMarks),
      r.facultyName,
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Student_Wise_Quiz_Viva_Report_Sem${parsedCohort.semester}_${parsedCohort.batch.replace(/\s+/g, '')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Batch Lab Marks Register helpers (Viva · Typing · Output · Manual Record · Total + Date) ──
  const todayIsoDate = new Date().toISOString().slice(0, 10);

  const batchStudents = useMemo(() => {
    const q = batchLabSearch.trim().toLowerCase();
    return users
      .filter(
        (u) =>
          u.role === 'student' &&
          (u.semester || u.currentSemester || 5) === parsedCohort.semester &&
          (u.batch || 'Batch A') === parsedCohort.batch
      )
      .filter((u) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          (u.usn || '').toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.usn || a.name).localeCompare(b.usn || b.name));
  }, [users, parsedCohort.semester, parsedCohort.batch, batchLabSearch]);

  const sortedBatchExperiments = useMemo(() => {
    return [...cohortExperiments]
      .filter((ex) => batchLabExpFilter === 'all' || ex.id === batchLabExpFilter)
      .sort((a, b) => a.experimentNumber - b.experimentNumber);
  }, [cohortExperiments, batchLabExpFilter]);

  const evalByPairId = useMemo(() => {
    const map = new Map<string, ExperimentEvaluationRecord>();
    for (const ev of experimentEvaluations) {
      map.set(makeEvaluationId(ev.studentId, ev.experimentId), ev);
    }
    return map;
  }, [experimentEvaluations]);

  const defaultLabDateByExpId = useMemo(() => {
    const map = new Map<string, string>();
    for (const ls of labSessions) {
      if (
        !ls.isMakeup &&
        ls.semesterNumber === parsedCohort.semester &&
        ls.batch === parsedCohort.batch &&
        ls.startDate
      ) {
        map.set(ls.experimentId, ls.startDate);
      }
    }
    return map;
  }, [labSessions, parsedCohort.semester, parsedCohort.batch]);

  const getBatchRowValues = useCallback(
    (studentId: string, expId: string) => {
      const key = makeEvaluationId(studentId, expId);
      const ev = evalByPairId.get(key);
      const draft = batchDrafts[key];

      const storedDate =
        ev?.originalLabDate || defaultLabDateByExpId.get(expId) || todayIsoDate;
      const storedSplit = deriveConductionSplit(ev || {});
      const storedProgExec = storedSplit.programExecutionMarks;
      const storedOutput = storedSplit.outputMarks;
      const storedPracCond = storedSplit.practicalConductionMarks;
      const storedViva = roundTo2(ev?.vivaMarks ?? 0);
      const storedRecord = roundTo2(ev?.labRecordMarks ?? 0);

      const labDate = draft?.labDate ?? storedDate;
      const recordNum = draft?.record !== undefined ? Number(draft.record) : storedRecord;
      const vivaNum = draft?.viva !== undefined ? Number(draft.viva) : storedViva;
      const progExecNum =
        draft?.programExecution !== undefined ? Number(draft.programExecution) : storedProgExec;
      const outputNum = draft?.output !== undefined ? Number(draft.output) : storedOutput;
      const pracCondNum =
        draft?.practicalConduction !== undefined ? Number(draft.practicalConduction) : storedPracCond;

      const safeRecord = Number.isFinite(recordNum)
        ? clamp(roundTo2(recordNum), 0, MARKS_WEIGHTAGE.LAB_RECORD_MAX)
        : 0;
      const safeViva = Number.isFinite(vivaNum)
        ? clamp(roundTo2(vivaNum), 0, MARKS_WEIGHTAGE.VIVA_MAX)
        : 0;
      const safeProgExec = Number.isFinite(progExecNum)
        ? clamp(roundTo2(progExecNum), 0, MARKS_WEIGHTAGE.PROGRAM_EXECUTION_MAX)
        : 0;
      const safeOutput = Number.isFinite(outputNum)
        ? clamp(roundTo2(outputNum), 0, MARKS_WEIGHTAGE.CORRECT_OUTPUT_MAX)
        : 0;
      const safePracCond = Number.isFinite(pracCondNum)
        ? clamp(roundTo2(pracCondNum), 0, MARKS_WEIGHTAGE.PRACTICAL_CONDUCTION_MAX)
        : 0;

      const deductions = ev
        ? roundTo2(
            (ev.pasteDeduction || 0) +
              (ev.compilationDeduction || 0) +
              (ev.makeupPenalty || 0)
          )
        : 0;

      const isLockedZero = ev?.resultStatus === 'Absent Zero';
      const isPending = ev?.resultStatus === 'Pending';

      const liveTotal = isLockedZero
        ? 0
        : isPending
        ? null
        : clamp(
            roundTo2(
              safeRecord + safeViva + safeProgExec + safeOutput + safePracCond - deductions
            ),
            0,
            MARKS_WEIGHTAGE.TOTAL_MAX
          );

      const isDirty = Boolean(
        draft &&
          ((draft.labDate !== undefined && draft.labDate !== storedDate) ||
            (draft.record !== undefined && roundTo2(Number(draft.record)) !== storedRecord) ||
            (draft.viva !== undefined && roundTo2(Number(draft.viva)) !== storedViva) ||
            (draft.programExecution !== undefined &&
              roundTo2(Number(draft.programExecution)) !== storedProgExec) ||
            (draft.output !== undefined && roundTo2(Number(draft.output)) !== storedOutput) ||
            (draft.practicalConduction !== undefined &&
              roundTo2(Number(draft.practicalConduction)) !== storedPracCond))
      );

      const hasInvalid =
        (draft?.record !== undefined &&
          (!Number.isFinite(recordNum) ||
            recordNum < 0 ||
            recordNum > MARKS_WEIGHTAGE.LAB_RECORD_MAX)) ||
        (draft?.viva !== undefined &&
          (!Number.isFinite(vivaNum) || vivaNum < 0 || vivaNum > MARKS_WEIGHTAGE.VIVA_MAX)) ||
        (draft?.programExecution !== undefined &&
          (!Number.isFinite(progExecNum) ||
            progExecNum < 0 ||
            progExecNum > MARKS_WEIGHTAGE.PROGRAM_EXECUTION_MAX)) ||
        (draft?.output !== undefined &&
          (!Number.isFinite(outputNum) ||
            outputNum < 0 ||
            outputNum > MARKS_WEIGHTAGE.CORRECT_OUTPUT_MAX)) ||
        (draft?.practicalConduction !== undefined &&
          (!Number.isFinite(pracCondNum) ||
            pracCondNum < 0 ||
            pracCondNum > MARKS_WEIGHTAGE.PRACTICAL_CONDUCTION_MAX));

      return {
        key,
        ev,
        labDate,
        recordStr: draft?.record ?? String(storedRecord),
        vivaStr: draft?.viva ?? String(storedViva),
        progExecStr: draft?.programExecution ?? String(storedProgExec),
        outputStr: draft?.output ?? String(storedOutput),
        pracCondStr: draft?.practicalConduction ?? String(storedPracCond),
        safeRecord,
        safeViva,
        safeProgExec,
        safeOutput,
        safePracCond,
        deductions,
        liveTotal,
        isDirty,
        hasInvalid,
        isLockedZero,
        isPending,
      };
    },
    [evalByPairId, batchDrafts, defaultLabDateByExpId, todayIsoDate]
  );

  const dirtyBatchPairs = useMemo(() => {
    const pairs: Array<{ studentId: string; expId: string; studentName: string; expNumber: number }> = [];
    for (const st of batchStudents) {
      for (const ex of sortedBatchExperiments) {
        const vals = getBatchRowValues(st.id, ex.id);
        if (vals.isDirty) {
          pairs.push({
            studentId: st.id,
            expId: ex.id,
            studentName: st.name,
            expNumber: ex.experimentNumber,
          });
        }
      }
    }
    return pairs;
  }, [batchStudents, sortedBatchExperiments, getBatchRowValues]);

  const batchRegisterStats = useMemo(() => {
    let totalPairs = 0;
    let recordAssignedCount = 0;
    let evaluatedTotalSum = 0;
    let evaluatedCount = 0;
    for (const st of batchStudents) {
      for (const ex of sortedBatchExperiments) {
        totalPairs += 1;
        const row = getBatchRowValues(st.id, ex.id);
        if (row.safeRecord > 0 || row.ev?.recordSubmitted) {
          recordAssignedCount += 1;
        }
        if (row.liveTotal !== null && (row.ev || row.liveTotal > 0)) {
          evaluatedTotalSum += row.liveTotal;
          evaluatedCount += 1;
        }
      }
    }
    const avgLabTotal =
      evaluatedCount > 0 ? roundTo2(evaluatedTotalSum / evaluatedCount) : 0;
    return { totalPairs, recordAssignedCount, avgLabTotal, evaluatedCount };
  }, [batchStudents, sortedBatchExperiments, getBatchRowValues]);

  const saveSingleBatchRow = async (
    studentId: string,
    studentName: string,
    expId: string,
    expNumber: number
  ) => {
    const vals = getBatchRowValues(studentId, expId);
    if (vals.hasInvalid) {
      setStatusMessage({
        type: 'error',
        text: `Invalid marks for ${studentName} (Exp #${expNumber}). Limits: Record 0–7, Viva 0–5, Program Execution 0–5, Correct Output 0–5, Practical Conduction 0–8.`,
      });
      return;
    }
    setSavingBatchRowKey(vals.key);
    setStatusMessage(null);

    const draft = batchDrafts[vals.key];
    const vivaEdited = draft?.viva !== undefined;
    const patch: Partial<ExperimentEvaluationRecord> = {
      originalLabDate: vals.labDate,
      labRecordMarks: vals.safeRecord,
      vivaMarks: vals.safeViva,
      programExecutionMarks: vals.safeProgExec,
      outputMarks: vals.safeOutput,
      practicalConductionMarks: vals.safePracCond,
      recordSubmitted: vals.safeRecord > 0 ? true : vals.ev?.recordSubmitted ?? false,
      ...(vivaEdited || vals.safeViva > 0 ? { selectedActivityType: 'viva' as const } : {}),
    };

    try {
      await upsertExperimentEvaluation(
        studentId,
        expId,
        patch,
        `Faculty assigned Lab Marks (Date ${vals.labDate}: Record ${vals.safeRecord}/7, Viva ${vals.safeViva}/5, Program Execution ${vals.safeProgExec}/5, Correct Output ${vals.safeOutput}/5, Practical Conduction ${vals.safePracCond}/8)`
      );
      setBatchDrafts((prev) => {
        const next = { ...prev };
        delete next[vals.key];
        return next;
      });
      setStatusMessage({
        type: 'success',
        text: `Saved Exp #${expNumber} (${vals.labDate}) marks for ${studentName}: Record ${vals.safeRecord}/7 · Viva ${vals.safeViva}/5 · Exec ${vals.safeProgExec}/5 · Output ${vals.safeOutput}/5 · Conduction ${vals.safePracCond}/8 · Total ${vals.liveTotal ?? 'Pending'}/30.`,
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: `Failed to save Exp #${expNumber} marks for ${studentName}.`,
      });
    } finally {
      setSavingBatchRowKey(null);
    }
  };

  const handleSaveAllBatchRows = async () => {
    if (dirtyBatchPairs.length === 0) return;
    for (const p of dirtyBatchPairs) {
      const vals = getBatchRowValues(p.studentId, p.expId);
      if (vals.hasInvalid) {
        setStatusMessage({
          type: 'error',
          text: `Invalid marks for ${p.studentName} (Exp #${p.expNumber}). Limits: Record 0–7, Viva 0–5, Program Execution 0–5, Correct Output 0–5, Practical Conduction 0–8.`,
        });
        return;
      }
    }

    setIsSavingAllBatchRows(true);
    setStatusMessage(null);
    let savedCount = 0;
    const clearedKeys: string[] = [];

    for (const p of dirtyBatchPairs) {
      const vals = getBatchRowValues(p.studentId, p.expId);
      const draft = batchDrafts[vals.key];
      const vivaEdited = draft?.viva !== undefined;
      try {
        await upsertExperimentEvaluation(
          p.studentId,
          p.expId,
          {
            originalLabDate: vals.labDate,
            labRecordMarks: vals.safeRecord,
            vivaMarks: vals.safeViva,
            programExecutionMarks: vals.safeProgExec,
            outputMarks: vals.safeOutput,
            practicalConductionMarks: vals.safePracCond,
            recordSubmitted: vals.safeRecord > 0 ? true : vals.ev?.recordSubmitted ?? false,
            ...(vivaEdited || vals.safeViva > 0 ? { selectedActivityType: 'viva' as const } : {}),
          },
          `Batch Lab Register save (Date ${vals.labDate})`
        );
        savedCount += 1;
        clearedKeys.push(vals.key);
      } catch {
        // continue saving remaining rows
      }
    }

    setBatchDrafts((prev) => {
      const next = { ...prev };
      for (const k of clearedKeys) delete next[k];
      return next;
    });
    setIsSavingAllBatchRows(false);
    setStatusMessage({
      type: 'success',
      text: `Saved marks for ${savedCount} lab evaluation row(s) in Sem ${parsedCohort.semester} ${parsedCohort.batch}.`,
    });
  };

  const handleInitializeAllBatchLabs = async () => {
    if (cohortExperiments.length === 0) return;
    setIsInitializingBatchLabs(true);
    setStatusMessage(null);
    try {
      await initializeCohortExperimentEvaluations(
        parsedCohort.semester,
        parsedCohort.batch,
        cohortExperiments.map((e) => e.id),
        'Present'
      );
      setStatusMessage({
        type: 'success',
        text: `Initialized lab mark records for all students in Sem ${parsedCohort.semester} ${parsedCohort.batch} across ${cohortExperiments.length} lab(s).`,
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Could not initialize batch lab records.',
      });
    } finally {
      setIsInitializingBatchLabs(false);
    }
  };

  const handleExportBatchLabCsv = () => {
    const headers = [
      'USN',
      'Student Name',
      'Semester',
      'Batch',
      'Subject',
      'Lab Exp #',
      'Lab Title',
      'Lab Date',
      'Attendance',
      'Record Writing (/7)',
      'Viva (/5)',
      'Program Execution (/5)',
      'Correct Output/Result (/5)',
      'Practical Conduction/Performance (/8)',
      'Deductions',
      'Lab Total (/30)',
      'Student Batch Total',
    ];
    const rows: string[][] = [];
    for (const st of batchStudents) {
      let studentSum = 0;
      let studentMax = 0;
      const stRows: Array<ReturnType<typeof getBatchRowValues> & { ex: (typeof sortedBatchExperiments)[number] }> = [];
      for (const ex of sortedBatchExperiments) {
        const vals = getBatchRowValues(st.id, ex.id);
        stRows.push({ ...vals, ex });
        if (vals.liveTotal !== null) {
          studentSum = roundTo2(studentSum + vals.liveTotal);
          studentMax += 30;
        }
      }
      for (const r of stRows) {
        rows.push([
          st.usn || st.id,
          st.name,
          String(parsedCohort.semester),
          parsedCohort.batch,
          `${parsedCohort.subjectCode} - ${parsedCohort.subjectName}`,
          `Exp #${r.ex.experimentNumber}`,
          r.ex.title,
          r.labDate,
          r.ev ? getDisplayAttendanceLabel(r.ev) : 'Not Recorded',
          String(r.safeRecord),
          String(r.safeViva),
          String(r.safeProgExec),
          String(r.safeOutput),
          String(r.safePracCond),
          r.deductions > 0 ? `-${r.deductions}` : '0',
          r.liveTotal === null ? 'Pending' : String(r.liveTotal),
          `${studentSum} / ${studentMax || 30}`,
        ]);
      }
    }
    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Batch_Lab_Marks_Sem${parsedCohort.semester}_${parsedCohort.batch.replace(/\s+/g, '')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Sub-mode Switcher: Batch Lab Marks Register vs Quiz & Viva Combined */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 border border-slate-200 p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => setRegisterViewMode('batch_labs')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              registerViewMode === 'batch_labs'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Batch Lab Marks (30M Rubric: 7 · 5 · 5 · 5 · 8)</span>
          </button>
          <button
            type="button"
            onClick={() => setRegisterViewMode('quiz_viva')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              registerViewMode === 'quiz_viva'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Quiz (Auto) &amp; Viva (Manual) Register</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
            Batch:
          </label>
          <select
            value={selectedCohortKey}
            onChange={(e) => setSelectedCohortKey(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-hidden focus:border-blue-500"
          >
            {assignedBatches.length === 0 ? (
              <option value="5::Batch A::sub-is504">Sem 5 · Batch A · IS504</option>
            ) : (
              assignedBatches.map((ab) => {
                const sub = subjects.find((s) => s.id === ab.subjectId);
                const key = `${ab.semester}::${ab.batch}::${ab.subjectId}`;
                return (
                  <option key={key} value={key}>
                    Sem {ab.semester} · {ab.batch} ({sub?.code || ab.subjectId})
                  </option>
                );
              })
            )}
          </select>
        </div>
      </div>

      {registerViewMode === 'batch_labs' && (
        <div className="space-y-4">
          {/* Batch Lab Marks Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Filter Lab Experiment
                  </label>
                  <select
                    value={batchLabExpFilter}
                    onChange={(e) => setBatchLabExpFilter(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-hidden focus:border-blue-500"
                  >
                    <option value="all">
                      All Labs in {parsedCohort.subjectCode} ({cohortExperiments.length} Labs)
                    </option>
                    {cohortExperiments.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        Exp #{ex.experimentNumber} — {ex.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-600 block mb-1">
                    Search Student in {parsedCohort.batch}
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={batchLabSearch}
                      onChange={(e) => setBatchLabSearch(e.target.value)}
                      placeholder="Filter by USN or student name..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isInitializingBatchLabs || cohortExperiments.length === 0}
                  onClick={() => void handleInitializeAllBatchLabs()}
                  className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isInitializingBatchLabs ? 'animate-spin' : ''}`} />
                  <span>Initialize Batch Labs</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportBatchLabCsv}
                  disabled={batchStudents.length === 0}
                  className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  <span>Export Batch CSV</span>
                </button>
                <button
                  type="button"
                  disabled={isSavingAllBatchRows || dirtyBatchPairs.length === 0}
                  onClick={() => void handleSaveAllBatchRows()}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {isSavingAllBatchRows
                      ? 'Saving...'
                      : dirtyBatchPairs.length > 0
                      ? `Save All Changes (${dirtyBatchPairs.length})`
                      : 'All Marks Saved'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-xs text-slate-600">Students in Batch</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {batchStudents.length}
              </div>
              <span className="text-[11px] text-slate-500">
                Sem {parsedCohort.semester} · {parsedCohort.batch}
              </span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-xs text-slate-600">Labs Shown</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-600">
                {sortedBatchExperiments.length}
              </div>
              <span className="text-[11px] text-slate-500">
                {parsedCohort.subjectCode} ({batchRegisterStats.totalPairs} lab entries)
              </span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-xs text-slate-600">Manual Records Assigned</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600">
                {batchRegisterStats.recordAssignedCount} / {batchRegisterStats.totalPairs}
              </div>
              <span className="text-[11px] text-slate-500">Assigned manually by faculty (/7)</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <span className="text-xs text-slate-600">Batch Average Lab Total</span>
              <div className="text-2xl font-bold font-mono tabular-nums text-indigo-600">
                {batchRegisterStats.avgLabTotal} <span className="text-sm text-slate-400">/ 30</span>
              </div>
              <span className="text-[11px] text-slate-500">
                Across {batchRegisterStats.evaluatedCount} lab record(s)
              </span>
            </div>
          </div>

          {statusMessage && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Student-Grouped Batch Lab Marks Table */}
          {batchStudents.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              No students found in Sem {parsedCohort.semester} · {parsedCohort.batch}.
            </div>
          ) : (
            <div className="space-y-4">
              {batchStudents.map((st) => {
                const studentLabRows = sortedBatchExperiments.map((ex) => ({
                  ex,
                  ...getBatchRowValues(st.id, ex.id),
                }));
                const evaluatedTotals = studentLabRows
                  .map((r) => r.liveTotal)
                  .filter((v): v is number => v !== null);
                const studentGrandTotal = roundTo2(
                  evaluatedTotals.reduce((acc, v) => acc + v, 0)
                );
                const studentMaxTotal = evaluatedTotals.length * 30;

                return (
                  <div
                    key={st.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
                  >
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900 text-sm">{st.name}</span>
                        <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 font-mono font-bold text-blue-700">
                          {st.usn || st.id}
                        </span>
                        <span className="text-slate-500 font-mono">
                          Sem {parsedCohort.semester} · {parsedCohort.batch}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs font-mono">
                        <span className="text-slate-600">
                          Batch Total ({evaluatedTotals.length}/{studentLabRows.length} labs):{' '}
                          <strong className="text-slate-900 text-sm tabular-nums">
                            {studentGrandTotal}
                          </strong>{' '}
                          <span className="text-slate-400">/ {studentMaxTotal || 30}</span>
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="bg-slate-50/60 border-b border-slate-200 text-[11px] font-mono text-slate-600">
                            <th className="py-2.5 px-3 font-semibold">Lab Experiment</th>
                            <th className="py-2.5 px-3 font-semibold">Lab Date</th>
                            <th className="py-2.5 px-3 font-semibold">Status</th>
                            <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                              Record Writing (/7)
                            </th>
                            <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                              Viva (/5)
                            </th>
                            <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                              Program Exec (/5)
                            </th>
                            <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                              Correct Output (/5)
                            </th>
                            <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                              Practical Cond (/8)
                            </th>
                            <th className="py-2.5 px-2 font-semibold text-right">Ded.</th>
                            <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                              Total (/30)
                            </th>
                            <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {studentLabRows.map((row) => {
                            const statusLabel = row.ev
                              ? getDisplayAttendanceLabel(row.ev)
                              : 'Not Recorded';
                            const updateDraft = (patch: Partial<BatchLabDraft>) =>
                              setBatchDrafts((prev) => ({
                                ...prev,
                                [row.key]: { ...prev[row.key], ...patch },
                              }));

                            return (
                              <tr key={row.key} className="hover:bg-slate-50/70 transition-colors">
                                <td className="py-2.5 px-3 min-w-[180px]">
                                  <div className="font-semibold text-slate-900">
                                    Exp #{row.ex.experimentNumber}: {row.ex.title}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-500">
                                    {row.ex.subjectCode}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="inline-flex items-center gap-1">
                                    <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                                    <input
                                      type="date"
                                      value={row.labDate}
                                      onChange={(e) => updateDraft({ labDate: e.target.value })}
                                      aria-label={`Lab date for ${st.name} Exp ${row.ex.experimentNumber}`}
                                      className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-800 focus:outline-hidden focus:border-blue-500"
                                    />
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                                      statusLabel.includes('Present') ||
                                      statusLabel.includes('Completed')
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                        : statusLabel.includes('Authorized') ||
                                          statusLabel.includes('Pending')
                                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                                        : statusLabel.includes('Absent')
                                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                                        : 'bg-slate-50 border-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {statusLabel}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    max={7}
                                    step="0.5"
                                    disabled={row.isLockedZero}
                                    value={row.recordStr}
                                    onChange={(e) => updateDraft({ record: e.target.value })}
                                    aria-label={`Record writing marks for ${st.name} Exp ${row.ex.experimentNumber}`}
                                    className="w-15 px-1.5 py-1 rounded-md border border-emerald-200 bg-emerald-50/40 text-xs font-mono text-right tabular-nums text-slate-900 disabled:bg-slate-100 focus:outline-hidden focus:border-emerald-500"
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    max={5}
                                    step="0.5"
                                    disabled={row.isLockedZero}
                                    value={row.vivaStr}
                                    onChange={(e) => updateDraft({ viva: e.target.value })}
                                    aria-label={`Viva marks for ${st.name} Exp ${row.ex.experimentNumber}`}
                                    className="w-15 px-1.5 py-1 rounded-md border border-indigo-200 bg-white text-xs font-mono text-right tabular-nums text-slate-900 disabled:bg-slate-100 focus:outline-hidden focus:border-indigo-500"
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    max={5}
                                    step="0.5"
                                    disabled={row.isLockedZero}
                                    value={row.progExecStr}
                                    onChange={(e) => updateDraft({ programExecution: e.target.value })}
                                    aria-label={`Program execution marks for ${st.name} Exp ${row.ex.experimentNumber}`}
                                    className="w-15 px-1.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-xs font-mono text-right tabular-nums text-slate-900 disabled:bg-slate-100 focus:outline-hidden focus:border-blue-500"
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    max={5}
                                    step="0.5"
                                    disabled={row.isLockedZero}
                                    value={row.outputStr}
                                    onChange={(e) => updateDraft({ output: e.target.value })}
                                    aria-label={`Correct output marks for ${st.name} Exp ${row.ex.experimentNumber}`}
                                    className="w-15 px-1.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-xs font-mono text-right tabular-nums text-slate-900 disabled:bg-slate-100 focus:outline-hidden focus:border-blue-500"
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    max={8}
                                    step="0.5"
                                    disabled={row.isLockedZero}
                                    value={row.pracCondStr}
                                    onChange={(e) => updateDraft({ practicalConduction: e.target.value })}
                                    aria-label={`Practical conduction marks for ${st.name} Exp ${row.ex.experimentNumber}`}
                                    className="w-15 px-1.5 py-1 rounded-md border border-blue-200 bg-blue-50/30 text-xs font-mono text-right tabular-nums text-slate-900 disabled:bg-slate-100 focus:outline-hidden focus:border-blue-500"
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-rose-700">
                                  {row.deductions > 0 ? `-${row.deductions}` : '0'}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  {row.liveTotal === null ? (
                                    <span className="text-amber-700 font-semibold">Pending</span>
                                  ) : (
                                    <>
                                      <span
                                        className={`text-sm font-bold ${
                                          row.isLockedZero ? 'text-rose-700' : 'text-slate-900'
                                        }`}
                                      >
                                        {row.liveTotal}
                                      </span>
                                      <span className="text-[11px] text-slate-400"> / 30</span>
                                    </>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={savingBatchRowKey === row.key || row.hasInvalid}
                                    onClick={() =>
                                      void saveSingleBatchRow(
                                        st.id,
                                        st.name,
                                        row.ex.id,
                                        row.ex.experimentNumber
                                      )
                                    }
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                                      row.isDirty
                                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                    } disabled:opacity-50`}
                                  >
                                    {savingBatchRowKey === row.key
                                      ? 'Saving...'
                                      : row.ev && !row.isDirty
                                      ? 'Update'
                                      : 'Save'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {registerViewMode === 'quiz_viva' && (
        <>
      {/* Cohort, Assessment & Conduct Mode Selector Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                Assigned Batch &amp; Subject
              </label>
              <select
                value={selectedCohortKey}
                onChange={(e) => setSelectedCohortKey(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-hidden focus:border-blue-500"
              >
                {assignedBatches.length === 0 ? (
                  <option value="5::Batch A::sub-is504">Sem 5 · Batch A · IS504</option>
                ) : (
                  assignedBatches.map((ab) => {
                    const sub = subjects.find((s) => s.id === ab.subjectId);
                    const key = `${ab.semester}::${ab.batch}::${ab.subjectId}`;
                    return (
                      <option key={key} value={key}>
                        Sem {ab.semester} · {ab.batch} ({sub?.code || ab.subjectId})
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                Online Quiz / Assessment
              </label>
              <select
                value={selectedQuizId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedQuizId(nextId);
                  const matchedQ = cohortQuizzes.find((q) => q.id === nextId);
                  if (matchedQ?.experimentId) {
                    setSelectedExperimentId(matchedQ.experimentId);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-hidden focus:border-blue-500"
              >
                {cohortQuizzes.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.title} ({q.totalMarks}M · {q.status})
                  </option>
                ))}
                <option value="subject-viva">
                  Subject-Level Viva &amp; Combined Assessment
                </option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                Linked Lab Experiment (Record /7)
              </label>
              <select
                value={activeExperimentId}
                disabled={Boolean(selectedQuizObj?.experimentId)}
                onChange={(e) => setSelectedExperimentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 disabled:opacity-75 focus:outline-hidden focus:border-blue-500"
              >
                {cohortExperiments.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    Exp #{ex.experimentNumber} — {ex.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                Manual Viva Max Marks
              </label>
              <select
                value={vivaMaxInput}
                onChange={(e) => setVivaMaxInput(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-semibold text-slate-900 focus:outline-hidden focus:border-blue-500"
              >
                <option value={5}>Out of 5 Marks</option>
                <option value={10}>Out of 10 Marks</option>
                <option value={15}>Out of 15 Marks</option>
                <option value={20}>Out of 20 Marks</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadMarks()}
              className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportStudentWiseCsv}
              disabled={filteredRecords.length === 0}
              className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>Student-Wise CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void downloadQuizVivaMarksExcel(
                  filteredRecords,
                  `Sem ${parsedCohort.semester} ${parsedCohort.batch} · ${parsedCohort.subjectCode} Combined Quiz & Viva Marks`,
                  currentUser
                )
              }
              disabled={filteredRecords.length === 0}
              className="px-3 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              disabled={isBulkSaving || records.length === 0}
              onClick={() => void handleSaveAllModified()}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {isBulkSaving
                  ? 'Saving...'
                  : dirtyRows.length > 0
                  ? `Save Changes (${dirtyRows.length})`
                  : 'Save All Marks'}
              </span>
            </button>
          </div>
        </div>

        {/* Assessment Delivery Mode Selection: Conduct Quiz (Auto) vs Conduct Viva (Manual) */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <strong className="text-slate-900">Evaluation Mode for Sem {parsedCohort.semester} {parsedCohort.batch} · Exp #{activeExperimentObj?.experimentNumber || 1}:</strong>{' '}
            {activeMode === 'quiz'
              ? 'Quiz selected — marks are directly allotted from auto-graded online quiz submissions.'
              : 'Viva selected — teacher assigns Viva marks manually per student below.'}
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 border border-slate-200 p-1 gap-1 shrink-0">
            <button
              type="button"
              disabled={isSwitchingMode}
              onClick={() => void handleSwitchMode('quiz')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                activeMode === 'quiz'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Conduct Quiz (Auto-Allotted)
            </button>
            <button
              type="button"
              disabled={isSwitchingMode}
              onClick={() => void handleSwitchMode('viva')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                activeMode === 'viva'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Conduct Viva (Manual Entry)
            </button>
          </div>
        </div>
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <span className="text-xs text-slate-600">Assigned Students</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {records.length}
          </div>
          <span className="text-[11px] text-slate-500">
            Sem {parsedCohort.semester} · {parsedCohort.batch}
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <span className="text-xs text-slate-600">Quizzes Auto-Graded</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600">
            {quizSubmittedCount} / {records.length}
          </div>
          <span className="text-[11px] text-slate-500">Auto-evaluated submissions</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <span className="text-xs text-slate-600">Viva Marks Entered</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-indigo-600">
            {vivaEnteredCount} / {records.length}
          </div>
          <span className="text-[11px] text-slate-500">Manual faculty grading</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <span className="text-xs text-slate-600">Combined Average</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-600">
            {avgTotal}
          </div>
          <span className="text-[11px] text-slate-500">Quiz + Viva average total</span>
        </div>
      </div>

      {/* Search + Feedback */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-md w-full">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student by name or USN..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:outline-hidden focus:border-blue-500"
          />
        </div>
        <div className="text-xs text-slate-600 flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5 text-blue-600" />
          <span>
            Authorized Faculty: <strong className="text-slate-900">{currentUser?.name}</strong>
          </span>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Combined Quiz + Viva Marks Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {isLoading && records.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Loading combined Quiz and Viva marks...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No students found for the selected batch and search criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-mono text-slate-600">
                  <th className="py-3 px-4 font-semibold">#</th>
                  <th className="py-3 px-4 font-semibold">Student ID / USN</th>
                  <th className="py-3 px-4 font-semibold">Student Name</th>
                  <th className="py-3 px-4 font-semibold text-center">Record Marks (Manual / 7)</th>
                  <th className="py-3 px-4 font-semibold text-right">
                    Quiz Marks (Auto) {activeMode === 'quiz' ? '· Active' : ''}
                  </th>
                  <th className="py-3 px-4 font-semibold text-center">
                    Viva Marks (Manual / {vivaMaxInput}) {activeMode === 'viva' ? '· Active' : ''}
                  </th>
                  <th className="py-3 px-4 font-semibold text-right">
                    Quiz + Viva Total
                  </th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((rec, idx) => {
                  const draftVal = vivaDrafts[rec.id] ?? String(rec.vivaMarks);
                  const numericDraft = getDraftViva(rec);
                  const linkedEval = evalByStudentId.get(rec.studentId);
                  const recordDraftStr =
                    recordMarkDrafts[rec.studentId] ?? String(linkedEval?.labRecordMarks ?? 0);
                  const numericRecordDraft = getDraftRecordMark(rec.studentId);
                  const liveTotal = Math.round((rec.quizMarks + numericDraft) * 100) / 100;
                  const maxPossible = rec.quizMaxMarks + vivaMaxInput;
                  const isVivaDirty =
                    activeMode === 'viva' &&
                    (Math.round(numericDraft * 100) !== Math.round(rec.vivaMarks * 100) ||
                      rec.vivaMaxMarks !== vivaMaxInput);
                  const isRecordDirty =
                    Math.round(numericRecordDraft * 100) !==
                    Math.round((linkedEval?.labRecordMarks ?? 0) * 100);
                  const isDirty = isVivaDirty || isRecordDirty;
                  const isOutOfRange =
                    (activeMode === 'viva' &&
                      (Number.isNaN(Number(draftVal)) ||
                        Number(draftVal) < 0 ||
                        Number(draftVal) > vivaMaxInput)) ||
                    Number.isNaN(Number(recordDraftStr)) ||
                    Number(recordDraftStr) < 0 ||
                    Number(recordDraftStr) > 7;

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 font-mono">
                        <div className="font-bold text-blue-700">{rec.usn || rec.studentId}</div>
                        <div className="text-[10px] text-slate-400">{rec.studentId}</div>
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {rec.studentName}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={7}
                            step="0.5"
                            value={recordDraftStr}
                            onChange={(e) =>
                              setRecordMarkDrafts((prev) => ({
                                ...prev,
                                [rec.studentId]: e.target.value,
                              }))
                            }
                            aria-label={`Record marks for ${rec.studentName}`}
                            className={`w-16 px-2 py-1.5 rounded-lg border text-xs font-mono text-right tabular-nums focus:outline-hidden ${
                              Number.isNaN(Number(recordDraftStr)) ||
                              Number(recordDraftStr) < 0 ||
                              Number(recordDraftStr) > 7
                                ? 'bg-rose-50 border-rose-400 text-rose-800'
                                : isRecordDirty
                                ? 'bg-amber-50 border-amber-400 text-slate-900'
                                : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                            }`}
                          />
                          <span className="text-[11px] font-mono text-slate-500">/ 7</span>
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                          activeMode === 'quiz' ? 'bg-blue-50/40' : ''
                        }`}
                      >
                        <span className="font-bold text-emerald-700">
                          {rec.quizMarks}
                        </span>
                        <span className="text-slate-400"> / {rec.quizMaxMarks}</span>
                        <div className="text-[10px] text-slate-500">
                          {activeMode === 'quiz'
                            ? rec.quizSubmittedAt
                              ? 'Auto-Allotted'
                              : 'Awaiting Quiz'
                            : rec.quizSubmittedAt
                            ? 'Auto-graded'
                            : 'Not submitted'}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-4 text-center ${
                          activeMode === 'viva' ? 'bg-indigo-50/40' : ''
                        }`}
                      >
                        {activeMode === 'viva' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={vivaMaxInput}
                              step="0.5"
                              value={draftVal}
                              onChange={(e) =>
                                setVivaDrafts((prev) => ({
                                  ...prev,
                                  [rec.id]: e.target.value,
                                }))
                              }
                              aria-label={`Viva marks for ${rec.studentName}`}
                              className={`w-20 px-2.5 py-1.5 rounded-lg border text-xs font-mono text-right tabular-nums focus:outline-hidden ${
                                isOutOfRange
                                  ? 'bg-rose-50 border-rose-400 text-rose-800'
                                  : isVivaDirty
                                  ? 'bg-amber-50 border-amber-400 text-slate-900'
                                  : 'bg-white border-indigo-200 text-slate-900 focus:border-indigo-500'
                              }`}
                            />
                            <span className="text-[11px] font-mono text-slate-500">
                              / {vivaMaxInput}
                            </span>
                          </div>
                        ) : (
                          <span
                            className="text-[11px] font-mono text-slate-400"
                            title="Switch mode to Conduct Viva to enter manual Viva marks"
                          >
                            {rec.vivaMarks > 0 ? `${rec.vivaMarks} / ${vivaMaxInput} (Quiz Mode)` : 'Quiz Mode Active'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        <span className="text-sm font-bold text-slate-900">{liveTotal}</span>
                        <span className="text-[11px] text-slate-400"> / {maxPossible}</span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingRowId === rec.id || isOutOfRange}
                            onClick={() => void handleSaveSingleRow(rec)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                              isDirty
                                ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            } disabled:opacity-50`}
                          >
                            {savingRowId === rec.id
                              ? 'Saving...'
                              : !isDirty && (rec.vivaUpdatedAt || linkedEval?.labRecordMarks)
                              ? 'Update'
                              : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setStudentModalRecord({
                                ...rec,
                                vivaMarks: numericDraft,
                                vivaMaxMarks: vivaMaxInput,
                                totalMarks: liveTotal,
                              })
                            }
                            className="px-2 py-1.5 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-700 hover:text-blue-700 text-[11px] font-medium inline-flex items-center gap-1"
                            title="View student-wise marks report"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Report</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Individual Student Marks Report Modal */}
      {studentModalRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Student-Wise Marks Report
                </h3>
                <p className="text-xs text-slate-600 font-mono">
                  {studentModalRecord.studentName} · {studentModalRecord.usn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStudentModalRecord(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Student ID</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {studentModalRecord.studentId}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Cohort</span>
                  <span className="font-semibold text-slate-900">
                    Semester {studentModalRecord.semesterNumber} · {studentModalRecord.batch}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Subject</span>
                  <span className="font-semibold text-blue-700">
                    {studentModalRecord.subjectCode} · {studentModalRecord.subjectName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Assigned Faculty</span>
                  <span className="font-semibold text-slate-900">
                    {studentModalRecord.facultyName}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[11px] text-emerald-700 block">Quiz (Auto)</span>
                  <span className="text-lg font-bold font-mono tabular-nums text-emerald-800">
                    {studentModalRecord.quizMarks} / {studentModalRecord.quizMaxMarks}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="text-[11px] text-indigo-700 block">Viva (Manual)</span>
                  <span className="text-lg font-bold font-mono tabular-nums text-indigo-800">
                    {studentModalRecord.vivaMarks} / {studentModalRecord.vivaMaxMarks}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                  <span className="text-[11px] text-blue-700 block">Total Marks</span>
                  <span className="text-lg font-bold font-mono tabular-nums text-blue-900">
                    {studentModalRecord.totalMarks} /{' '}
                    {studentModalRecord.quizMaxMarks + studentModalRecord.vivaMaxMarks}
                  </span>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 font-mono space-y-1">
                <div>Quiz: {studentModalRecord.quizTitle}</div>
                <div>
                  Quiz Submitted:{' '}
                  {studentModalRecord.quizSubmittedAt
                    ? new Date(studentModalRecord.quizSubmittedAt).toLocaleString()
                    : 'Not submitted yet'}
                </div>
                <div>
                  Viva Updated:{' '}
                  {studentModalRecord.vivaUpdatedAt
                    ? new Date(studentModalRecord.vivaUpdatedAt).toLocaleString()
                    : 'Not entered yet'}
                </div>
              </div>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
              <button
                type="button"
                onClick={() =>
                  void downloadQuizVivaMarksExcel(
                    [studentModalRecord],
                    `${studentModalRecord.studentName} (${studentModalRecord.usn}) — Quiz & Viva Report`,
                    currentUser
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Award className="w-3.5 h-3.5" />
                <span>Download Excel Report</span>
              </button>
              <button
                type="button"
                onClick={() => setStudentModalRecord(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
