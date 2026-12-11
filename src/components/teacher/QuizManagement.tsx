import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { BatchName, Quiz, QuizQuestion, QuizQuestionMedia } from '../../types';
import { COLLEGE_CONFIG } from '../../constants/college';
import { apiRequest } from '../../services/apiClient';
import {
  ClipboardList,
  Plus,
  CheckCircle2,
  Users,
  Trash2,
  Eye,
  PlayCircle,
  FileEdit,
  Award,
  X,
  FileText,
  Wand2,
  AlertTriangle,
  Radio,
  Square,
  Clock,
  Shuffle,
  Upload,
  Image as ImageIcon,
  Shapes,
  Sigma,
  Loader2,
  Pencil,
} from 'lucide-react';
import { isQuizForTeacher } from '../../utils/facultyScope';
import {
  parseWordDocumentQuizText,
  SAMPLE_WORD_QUIZ_TEMPLATE,
} from '../../utils/wordQuizParser';
import { LiveQuizMonitorPanel } from './LiveQuizMonitorPanel';
import { QuestionMediaRenderer } from '../shared/QuestionMediaRenderer';
import { DiagramImageEditorModal } from './DiagramImageEditorModal';

interface DocxExtractionResponse {
  documentId: string;
  fileName: string;
  extractedCount?: number;
  totalExtracted: number;
  flaggedForReviewCount: number;
  detectedTitle?: string;
  warnings: string[];
  questions: QuizQuestion[];
  unassignedMedia: QuizQuestionMedia[];
}

export const QuizManagement: React.FC = () => {
  const {
    currentUser,
    quizzes,
    quizAttempts,
    subjects,
    experiments,
    createQuiz,
    updateQuiz,
    toggleQuizStatus,
    startLiveQuiz,
    endLiveQuiz,
    releaseQuizResults,
  } = useApp();

  const assignedBatches = useMemo(
    () => currentUser?.assignedBatches || [],
    [currentUser?.assignedBatches]
  );

  const [scopeMode, setScopeMode] = useState<'mine' | 'all'>('mine');
  const [typeFilter, setTypeFilter] = useState<'all' | 'quiz' | 'viva'>('all');
  const [filterSemester, setFilterSemester] = useState<number | 'all'>('all');
  const [filterBatch, setFilterBatch] = useState<string>('all');
  const [selectedQuizForResults, setSelectedQuizForResults] = useState<Quiz | null>(null);
  const [selectedQuizForMonitor, setSelectedQuizForMonitor] = useState<Quiz | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Create / Edit Quiz / Viva Form State
  const [title, setTitle] = useState('');
  const [assessmentType, setAssessmentType] = useState<'quiz' | 'viva'>('quiz');
  const [semesterNumber, setSemesterNumber] = useState<number>(assignedBatches[0]?.semester || 5);
  const [section, setSection] = useState<string>('All');
  const [batch, setBatch] = useState<BatchName | 'All Batches'>(assignedBatches[0]?.batch || 'Batch A');
  const [subjectId, setSubjectId] = useState<string>(
    assignedBatches[0]?.subjectId || subjects[0]?.id || 'sub-is504'
  );
  const [experimentId, setExperimentId] = useState<string>(experiments[0]?.id || 'exp-01');
  const [durationMinutes, setDurationMinutes] = useState<number>(15);
  const [questionsPerStudent, setQuestionsPerStudent] = useState<number>(5);
  const [marksPerQuestion, setMarksPerQuestion] = useState<number>(1);
  const [maxAttempts, setMaxAttempts] = useState<number>(1);
  const [negativeMarking, setNegativeMarking] = useState<number>(0);
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(true);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(true);
  const [allowNavigation, setAllowNavigation] = useState<boolean>(true);
  const [initialState, setInitialState] = useState<'waiting_for_teacher' | 'scheduled' | 'draft'>(
    'waiting_for_teacher'
  );
  const [questions, setQuestions] = useState<QuizQuestion[]>([
    {
      id: `q-${Date.now()}`,
      questionText: '',
      codeSnippet: '',
      mathExpression: '',
      media: [],
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      marks: 1,
      explanation: '',
    },
  ]);

  // Word Document (.docx) Upload + AI Extraction State
  const docxInputRef = useRef<HTMLInputElement | null>(null);
  const [isExtractingDocx, setIsExtractingDocx] = useState<boolean>(false);
  const [docxError, setDocxError] = useState<string | null>(null);
  const [docxSummary, setDocxSummary] = useState<{
    documentId: string;
    fileName: string;
    totalExtracted: number;
    flaggedCount: number;
    warnings: string[];
  } | null>(null);
  const [unassignedDocxMedia, setUnassignedDocxMedia] = useState<QuizQuestionMedia[]>([]);
  const [attachTargetByMediaId, setAttachTargetByMediaId] = useState<Record<string, number>>({});
  const [showNeedsReviewOnly, setShowNeedsReviewOnly] = useState<boolean>(false);
  const [sourceDocumentId, setSourceDocumentId] = useState<string | undefined>(undefined);
  const [sourceDocumentName, setSourceDocumentName] = useState<string | undefined>(undefined);
  const [sourceDocumentUploadedAt, setSourceDocumentUploadedAt] = useState<string | undefined>(undefined);

  // Diagram / Image Editor Modal State
  const [diagramModalState, setDiagramModalState] = useState<{
    questionId: string;
    editingMedia?: QuizQuestionMedia | null;
  } | null>(null);

  // Word Document Copy-Paste -> Quiz Template Converter State
  const [showWordConverter, setShowWordConverter] = useState<boolean>(false);
  const [wordRawText, setWordRawText] = useState<string>('');
  const [wordDefaultMarks, setWordDefaultMarks] = useState<number>(1);
  const [wordWarnings, setWordWarnings] = useState<string[]>([]);
  const [wordSuccessBanner, setWordSuccessBanner] = useState<string | null>(null);

  useEffect(() => {
    if (assignedBatches[0]) {
      setSemesterNumber(assignedBatches[0].semester);
      setBatch(assignedBatches[0].batch);
      setSubjectId(assignedBatches[0].subjectId);
    }
  }, [currentUser?.id]);

  const resetModalForm = () => {
    setEditingQuizId(null);
    setCreateError(null);
    setTitle('');
    setAssessmentType('quiz');
    setSemesterNumber(assignedBatches[0]?.semester || 5);
    setSection('All');
    setBatch(assignedBatches[0]?.batch || 'Batch A');
    setSubjectId(assignedBatches[0]?.subjectId || subjects[0]?.id || 'sub-is504');
    setExperimentId(experiments[0]?.id || 'exp-01');
    setDurationMinutes(15);
    setQuestionsPerStudent(5);
    setMarksPerQuestion(1);
    setMaxAttempts(1);
    setNegativeMarking(0);
    setShuffleQuestions(true);
    setShuffleOptions(true);
    setAllowNavigation(true);
    setInitialState('waiting_for_teacher');
    setDocxError(null);
    setDocxSummary(null);
    setUnassignedDocxMedia([]);
    setAttachTargetByMediaId({});
    setShowNeedsReviewOnly(false);
    setSourceDocumentId(undefined);
    setSourceDocumentName(undefined);
    setSourceDocumentUploadedAt(undefined);
    setWordRawText('');
    setWordWarnings([]);
    setWordSuccessBanner(null);
    setShowWordConverter(false);
    setQuestions([
      {
        id: `q-${Date.now()}`,
        questionText: '',
        codeSnippet: '',
        mathExpression: '',
        media: [],
        options: ['', '', '', ''],
        correctOptionIndex: 0,
        marks: 1,
        explanation: '',
      },
    ]);
  };

  const openEditQuizModal = (quiz: Quiz) => {
    setEditingQuizId(quiz.id);
    setCreateError(null);
    setTitle(quiz.title);
    setAssessmentType(quiz.assessmentType === 'viva' ? 'viva' : 'quiz');
    setSemesterNumber(quiz.semesterNumber);
    setSection(quiz.section || 'All');
    setBatch(quiz.batch);
    const matchedSubj = subjects.find((s) => s.code === quiz.subjectCode);
    setSubjectId(matchedSubj?.id || subjects[0]?.id || 'sub-is504');
    setExperimentId(quiz.experimentId || experiments[0]?.id || 'exp-01');
    setDurationMinutes(Math.max(1, Number(quiz.durationMinutes || 15)));
    setQuestionsPerStudent(
      Math.max(1, Number(quiz.questionsPerStudent || quiz.questions.length || 1))
    );
    setMarksPerQuestion(Math.max(0.5, Number(quiz.marksPerQuestion || 1)));
    setMaxAttempts(Math.max(1, Number(quiz.maxAttempts || 1)));
    setNegativeMarking(Math.max(0, Number(quiz.negativeMarking || 0)));
    setShuffleQuestions(quiz.shuffleQuestions !== false);
    setShuffleOptions(quiz.shuffleOptions !== false);
    setAllowNavigation(quiz.allowNavigation !== false);
    setInitialState(
      quiz.status === 'draft' || quiz.status === 'scheduled'
        ? quiz.status
        : 'waiting_for_teacher'
    );
    setQuestions(
      quiz.questions.length > 0
        ? quiz.questions.map((q) => ({
            ...q,
            options: Array.isArray(q.options) && q.options.length >= 2 ? [...q.options] : ['', '', '', ''],
            media: q.media ? [...q.media] : [],
          }))
        : [
            {
              id: `q-${Date.now()}`,
              questionText: '',
              codeSnippet: '',
              mathExpression: '',
              media: [],
              options: ['', '', '', ''],
              correctOptionIndex: 0,
              marks: 1,
              explanation: '',
            },
          ]
    );
    setSourceDocumentId(quiz.sourceDocumentId);
    setSourceDocumentName(quiz.sourceDocumentName);
    setSourceDocumentUploadedAt(quiz.sourceDocumentUploadedAt);
    setDocxSummary(null);
    setDocxError(null);
    setUnassignedDocxMedia([]);
    setShowNeedsReviewOnly(false);
    setShowWordConverter(false);
    setIsCreateOpen(true);
  };

  const myQuizzesCount = quizzes.filter((q) => isQuizForTeacher(q, currentUser)).length;

  const filteredQuizzes = quizzes.filter((q) => {
    if (scopeMode === 'mine' && !isQuizForTeacher(q, currentUser)) return false;
    const resolvedType = q.assessmentType === 'viva' ? 'viva' : 'quiz';
    if (typeFilter !== 'all' && resolvedType !== typeFilter) return false;
    const semOk = filterSemester === 'all' || q.semesterNumber === filterSemester;
    const batchOk = filterBatch === 'all' || q.batch === filterBatch;
    return semOk && batchOk;
  });

  const handleAddQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}-${prev.length + 1}`,
        questionText: '',
        codeSnippet: '',
        mathExpression: '',
        media: [],
        options: ['', '', '', ''],
        correctOptionIndex: 0,
        marks: marksPerQuestion || 1,
        explanation: '',
      },
    ]);
  };

  const handleRemoveQuestion = (qId: string) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((q) => q.id !== qId));
  };

  const handleQuestionChange = (qId: string, field: keyof QuizQuestion, value: unknown) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const next: QuizQuestion = { ...q, [field]: value };
        if (field === 'correctOptionIndex' && typeof value === 'number' && value >= 0) {
          const filledOpts = next.options.filter((o) => o.trim().length > 0).length;
          if (filledOpts >= 2 && next.questionText.trim().length > 0) {
            next.needsReview = false;
            next.reviewReasons = [];
          }
        }
        return next;
      })
    );
  };

  const handleOptionChange = (qId: string, optIdx: number, val: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId) return q;
        const nextOpts = [...q.options];
        nextOpts[optIdx] = val;
        return { ...q, options: nextOpts };
      })
    );
  };

  const handleAddOption = (qId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId || q.options.length >= 8) return q;
        return { ...q, options: [...q.options, ''] };
      })
    );
  };

  const handleRemoveOption = (qId: string, optIdx: number) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== qId || q.options.length <= 2) return q;
        const nextOpts = q.options.filter((_, idx) => idx !== optIdx);
        let nextCorrect = q.correctOptionIndex;
        if (nextCorrect === optIdx) nextCorrect = -1;
        else if (nextCorrect > optIdx) nextCorrect -= 1;
        return {
          ...q,
          options: nextOpts,
          correctOptionIndex: nextCorrect,
          needsReview: nextCorrect < 0 ? true : q.needsReview,
        };
      })
    );
  };

  const handleAttachOrUpdateMedia = (questionId: string, media: QuizQuestionMedia, replacingId?: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== questionId) return q;
        const existing = q.media || [];
        const nextMedia = replacingId
          ? existing.map((m) => (m.id === replacingId ? media : m))
          : [...existing, media];
        return { ...q, media: nextMedia };
      })
    );
  };

  const handleRemoveMediaFromQuestion = (questionId: string, mediaId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== questionId) return q;
        return { ...q, media: (q.media || []).filter((m) => m.id !== mediaId) };
      })
    );
  };

  const handleAssignUnassignedMedia = (mediaId: string) => {
    const mediaObj = unassignedDocxMedia.find((m) => m.id === mediaId);
    if (!mediaObj || questions.length === 0) return;
    const qIdx = Math.min(Math.max(0, attachTargetByMediaId[mediaId] ?? 0), questions.length - 1);
    const targetQ = questions[qIdx];
    handleAttachOrUpdateMedia(targetQ.id, mediaObj);
    setUnassignedDocxMedia((prev) => prev.filter((m) => m.id !== mediaId));
  };

  const handleDocxFileSelected = async (file: File | null) => {
    if (!file) return;
    setDocxError(null);
    if (!/\.(docx|pdf)$/i.test(file.name)) {
      setDocxError('Please choose a valid .docx Word document or .pdf file.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setDocxError('Uploaded document exceeds the 20 MB limit.');
      return;
    }

    setIsExtractingDocx(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected document file.'));
        reader.readAsDataURL(file);
      });

      const res = await apiRequest<DocxExtractionResponse>('/api/quizzes/extract-document', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          base64Data,
          defaultMarksPerQuestion: marksPerQuestion || 1,
        }),
      });

      if (!res.ok || !res.data?.questions) {
        setDocxError(res.error || 'Document question & diagram extraction failed.');
        return;
      }

      const extracted = res.data.questions;
      setQuestions(extracted);
      setSourceDocumentId(res.data.documentId);
      setSourceDocumentName(res.data.fileName);
      setSourceDocumentUploadedAt(new Date().toISOString());
      setUnassignedDocxMedia(res.data.unassignedMedia || []);
      setDocxSummary({
        documentId: res.data.documentId,
        fileName: res.data.fileName,
        totalExtracted: res.data.totalExtracted ?? extracted.length,
        flaggedCount: res.data.flaggedForReviewCount || 0,
        warnings: res.data.warnings || [],
      });
      if (res.data.detectedTitle && !title.trim()) {
        setTitle(res.data.detectedTitle);
      }
      if (extracted.length > 0 && questionsPerStudent > extracted.length) {
        setQuestionsPerStudent(Math.min(5, extracted.length));
      }
      setShowNeedsReviewOnly(false);
    } catch (err: unknown) {
      setDocxError(err instanceof Error ? err.message : 'Failed to process Word document.');
    } finally {
      setIsExtractingDocx(false);
      if (docxInputRef.current) {
        docxInputRef.current.value = '';
      }
    }
  };

  const validQuestionsCount = useMemo(
    () =>
      questions.filter(
        (q) =>
          q.questionText.trim().length > 0 &&
          q.options.filter((o) => o.trim().length > 0).length >= 2
      ).length,
    [questions]
  );

  const flaggedQuestionsCount = useMemo(
    () =>
      questions.filter(
        (q) =>
          q.needsReview ||
          q.correctOptionIndex < 0 ||
          q.correctOptionIndex >= q.options.length ||
          !q.options[q.correctOptionIndex]?.trim()
      ).length,
    [questions]
  );

  const durationHours = Math.floor(Math.max(1, durationMinutes) / 60);
  const durationMinsPart = Math.max(1, durationMinutes) % 60;

  const setDurationFromHoursMinutes = (hours: number, mins: number) => {
    const safeHours = Math.max(0, Math.min(10, Math.floor(hours || 0)));
    const safeMins = Math.max(0, Math.min(59, Math.floor(mins || 0)));
    const total = safeHours * 60 + safeMins;
    setDurationMinutes(Math.min(600, Math.max(1, total)));
  };

  const effectivePerStudent = Math.max(1, Math.min(questionsPerStudent || 1, Math.max(1, questions.length)));
  const isPerStudentExceedingBank =
    validQuestionsCount > 0 && questionsPerStudent > validQuestionsCount;

  const handleCreateOrUpdateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const cleanedQuestions = questions
      .map((q) => {
        const trimmedOptions = q.options.map((o) => o.trim()).filter((o, idx) => o.length > 0 || idx < 2);
        return {
          ...q,
          options: q.options.map((o) => o.trim()),
          validOptionCount: trimmedOptions.filter(Boolean).length,
        };
      })
      .filter((q) => q.questionText.trim().length > 0 && q.validOptionCount >= 2);

    if (!title.trim() || cleanedQuestions.length === 0 || isSubmitting) {
      setCreateError('Please enter a quiz title and at least one complete question (with at least 2 options).');
      return;
    }

    if (questionsPerStudent < 1 || questionsPerStudent > cleanedQuestions.length) {
      setCreateError(
        `Questions per student (${questionsPerStudent}) cannot exceed available eligible questions (${cleanedQuestions.length}).`
      );
      return;
    }

    if (initialState !== 'draft') {
      const unresolvedIdx = cleanedQuestions.findIndex(
        (q) =>
          q.correctOptionIndex < 0 ||
          q.correctOptionIndex >= q.options.length ||
          !q.options[q.correctOptionIndex]?.trim()
      );
      if (unresolvedIdx >= 0) {
        setCreateError(
          `Question ${unresolvedIdx + 1} has no confirmed correct answer. Review flagged items and select the right option (or save as Draft).`
        );
        return;
      }
    }

    const chosenSubj =
      subjects.find((s) => s.id === subjectId) ||
      subjects.find((s) => s.semesterNumber === semesterNumber) ||
      subjects[0];

    const perStudentTotalMarks = Math.round(questionsPerStudent * Math.max(0.5, marksPerQuestion) * 100) / 100;
    const chosenExp = experiments.find((ex) => ex.id === experimentId);
    const normalizedDuration = Math.min(600, Math.max(1, Number(durationMinutes || 15)));

    const preparedQuestions: QuizQuestion[] = cleanedQuestions.map(({ validOptionCount: _vc, ...q }, idx) => ({
      ...q,
      marks: marksPerQuestion || q.marks || 1,
      questionOrder: idx,
      isActive: true,
      codeSnippet: q.codeSnippet?.trim() ? q.codeSnippet : undefined,
      mathExpression: q.mathExpression?.trim() ? q.mathExpression.trim() : undefined,
      explanation: q.explanation?.trim() ? q.explanation : undefined,
      media: q.media && q.media.length > 0 ? q.media : undefined,
      needsReview:
        q.correctOptionIndex < 0 || !q.options[q.correctOptionIndex]?.trim() ? true : Boolean(q.needsReview),
    }));

    setIsSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        assessmentType,
        subjectCode: chosenSubj?.code || `IS${semesterNumber}04`,
        subjectName: chosenSubj?.name || 'Information Science Laboratory',
        semesterNumber,
        section: section.trim() || 'All',
        batch,
        experimentId: chosenExp?.id,
        experimentNumber: chosenExp?.experimentNumber,
        durationMinutes: normalizedDuration,
        totalMarks: perStudentTotalMarks,
        questionBankCount: preparedQuestions.length,
        questionsPerStudent,
        marksPerQuestion,
        negativeMarking: Math.max(0, negativeMarking),
        maxAttempts: Math.max(1, maxAttempts),
        shuffleQuestions,
        shuffleOptions,
        allowNavigation,
        resultsReleased: false,
        status: initialState,
        sourceDocumentId,
        sourceDocumentName,
        sourceDocumentUploadedAt,
        questions: preparedQuestions,
      };

      const result = editingQuizId
        ? await updateQuiz(editingQuizId, payload)
        : await createQuiz(payload);

      if (!result.ok) {
        setCreateError(result.error || 'Failed to save quiz.');
        return;
      }

      resetModalForm();
      setIsCreateOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConvertWordToTemplate = (mode: 'replace' | 'append') => {
    const parsed = parseWordDocumentQuizText(wordRawText, wordDefaultMarks);
    setWordWarnings(parsed.warnings);
    if (parsed.questions.length === 0) {
      setWordSuccessBanner(null);
      return;
    }
    if (parsed.detectedTitle && !title.trim()) {
      setTitle(parsed.detectedTitle);
    }
    if (mode === 'replace') {
      setQuestions(parsed.questions);
    } else {
      setQuestions((prev) => {
        const cleanedPrev = prev.filter(
          (q) => q.questionText.trim().length > 0 || q.options.some((o) => o.trim().length > 0)
        );
        return [...cleanedPrev, ...parsed.questions];
      });
    }
    setWordSuccessBanner(
      `Converted ${parsed.questions.length} question(s) into the quiz template below. Review or edit any question before publishing.`
    );
  };

  const activeResultsAttempts = selectedQuizForResults
    ? quizAttempts.filter((a) => a.quizId === selectedQuizForResults.id)
    : [];

  const visibleQuestionsWithIndex = useMemo(
    () =>
      questions
        .map((q, idx) => ({ q, idx }))
        .filter(({ q }) =>
          !showNeedsReviewOnly
            ? true
            : Boolean(
                q.needsReview ||
                  q.correctOptionIndex < 0 ||
                  !q.options[q.correctOptionIndex]?.trim()
              )
        ),
    [questions, showNeedsReviewOnly]
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-blue-600" />
            <span>Quiz &amp; Viva Assessment Management</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            {currentUser?.name} · {COLLEGE_CONFIG.name} · Create batch-wise quizzes or viva assessments (5 Marks; faculty selects active mode per lab session)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg bg-white border border-slate-200 p-1">
            <button
              type="button"
              onClick={() => setScopeMode('mine')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                scopeMode === 'mine'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Quizzes ({myQuizzesCount})
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                scopeMode === 'all'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Department Quizzes ({quizzes.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              resetModalForm();
              setIsCreateOpen(true);
            }}
            className="px-3.5 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4 text-indigo-600" />
            <span>Upload Questions from Word Document</span>
          </button>

          <button
            type="button"
            onClick={() => {
              resetModalForm();
              setShowWordConverter(true);
              setIsCreateOpen(true);
            }}
            className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4 text-blue-600" />
            <span>Paste Word Doc</span>
          </button>

          <button
            type="button"
            onClick={() => {
              resetModalForm();
              setIsCreateOpen(true);
            }}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Quiz</span>
          </button>
        </div>
      </div>

      {/* Type, Semester & Batch Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-50 border border-slate-200 p-1 gap-0.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'quiz', label: 'Quizzes (/5)' },
                { id: 'viva', label: 'Viva (/5)' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  typeFilter === t.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono text-slate-600">Semester:</span>
            <div className="flex flex-wrap rounded-lg bg-slate-50 border border-slate-200 p-1 gap-0.5">
              <button
                type="button"
                onClick={() => setFilterSemester('all')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  filterSemester === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                <button
                  key={sem}
                  type="button"
                  onClick={() => setFilterSemester(sem)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    filterSemester === sem
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sem {sem}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-slate-600">Batch:</span>
          <select
            value={filterBatch}
            onChange={(e) => setFilterBatch(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold focus:outline-hidden focus:border-blue-500"
          >
            <option value="all">All Filters</option>
            <option value="All Batches">All Batches</option>
            <option value="Batch A">Batch A</option>
            <option value="Batch B">Batch B</option>
            <option value="Batch C">Batch C</option>
          </select>
        </div>
      </div>

      {/* Quiz Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredQuizzes.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
            No quizzes match the selected scope or filter. Click &ldquo;Create New Quiz&rdquo; to publish one for your batch.
          </div>
        ) : (
          filteredQuizzes.map((quiz) => {
            const attempts = quizAttempts.filter((a) => a.quizId === quiz.id);
            const completedAttempts = attempts.filter(
              (a) =>
                a.status === 'submitted' ||
                a.status === 'auto_submitted' ||
                a.status === 'expired' ||
                !a.status
            );
            const avgScore =
              completedAttempts.length > 0
                ? Math.round(
                    completedAttempts.reduce(
                      (sum, a) => sum + (a.totalMarks > 0 ? (a.score / a.totalMarks) * 100 : 0),
                      0
                    ) / completedAttempts.length
                  )
                : 0;
            const isAuthor =
              quiz.createdById === currentUser?.id || quiz.createdBy === currentUser?.name;
            const bankCount = quiz.questionBankCount || quiz.questions.length;
            const perStu = quiz.questionsPerStudent || bankCount;
            const isLive = quiz.status === 'live' || quiz.status === 'active';
            const isWaiting =
              quiz.status === 'waiting_for_teacher' || quiz.status === 'scheduled';
            const isEnded = quiz.status === 'completed' || quiz.status === 'closed';

            const statusBadgeStyle = isLive
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : isWaiting
              ? 'bg-amber-50 text-amber-700 border-amber-200'
              : isEnded
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
              : 'bg-slate-100 text-slate-600 border-slate-200';

            const statusText =
              quiz.status === 'waiting_for_teacher'
                ? 'WAITING FOR TEACHER'
                : quiz.status === 'active'
                ? 'LIVE'
                : quiz.status.toUpperCase();

            return (
              <div
                key={quiz.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold text-blue-700">
                      Sem {quiz.semesterNumber} · {quiz.batch}
                      {quiz.section && quiz.section !== 'All' ? ` · Sec ${quiz.section}` : ''}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold uppercase ${
                          quiz.assessmentType === 'viva'
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {quiz.assessmentType === 'viva' ? 'VIVA (/5)' : 'QUIZ (/5)'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold uppercase ${statusBadgeStyle}`}
                      >
                        {statusText}
                      </span>
                    </div>
                  </div>

                  <div>
                    <span className="text-[11px] font-mono text-slate-500 block">
                      {quiz.subjectCode} · {isAuthor ? 'Created by you' : `By ${quiz.createdBy}`}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug mt-0.5">{quiz.title}</h3>
                    <p className="text-[11px] text-slate-600 mt-0.5">{quiz.subjectName}</p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-center font-mono">
                    <div>
                      <span className="text-[10px] text-slate-500 block">Bank → Stu</span>
                      <span className="text-xs font-bold text-slate-900 tabular-nums">
                        {bankCount} → {perStu}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Duration</span>
                      <span className="text-xs font-bold text-blue-600 tabular-nums">{quiz.durationMinutes}m</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">Marks</span>
                      <span className="text-xs font-bold text-emerald-600 tabular-nums">{quiz.totalMarks}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 flex items-center gap-1">
                      <Shuffle className="w-3 h-3 text-blue-600" />
                      {quiz.shuffleQuestions !== false ? 'Q-Shuffle' : 'Fixed Qs'} ·{' '}
                      {quiz.shuffleOptions !== false ? 'Opt-Shuffle' : 'Fixed Opts'}
                    </span>
                    {quiz.questions.some((qq) => (qq.media?.length || 0) > 0) && (
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1">
                        <ImageIcon className="w-3 h-3" />
                        {quiz.questions.reduce((acc, qq) => acc + (qq.media?.length || 0), 0)} Diagram(s)
                      </span>
                    )}
                    {quiz.sourceDocumentName && (
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 truncate max-w-[160px]" title={quiz.sourceDocumentName}>
                        DOCX: {quiz.sourceDocumentName}
                      </span>
                    )}
                    {(quiz.negativeMarking || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                        -{quiz.negativeMarking} Neg
                      </span>
                    )}
                    {(quiz.maxAttempts || 1) > 1 && (
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                        {quiz.maxAttempts} Attempts
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono tabular-nums">
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-blue-600" />
                      {completedAttempts.length} Submitted
                    </span>
                    <span className="flex items-center gap-1">
                      <Award className="w-3.5 h-3.5 text-amber-600" />
                      Avg: {completedAttempts.length > 0 ? `${avgScore}%` : 'N/A'}
                    </span>
                  </div>
                </div>

                {/* Teacher Controls */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedQuizForMonitor(quiz)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Radio className="w-3 h-3 text-emerald-400" />
                      <span>Monitor</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedQuizForResults(quiz)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-blue-600" />
                      <span>Attempts ({attempts.length})</span>
                    </button>
                    {!isLive && (
                      <button
                        type="button"
                        onClick={() => openEditQuizModal(quiz)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3 h-3 text-indigo-600" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {quiz.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => void toggleQuizStatus(quiz.id, 'waiting_for_teacher')}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Queue Waiting</span>
                      </button>
                    )}

                    {!isLive && (
                      <button
                        type="button"
                        onClick={() => void startLiveQuiz(quiz.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                        <span>{isEnded ? 'Restart' : 'Start Quiz'}</span>
                      </button>
                    )}

                    {isLive && (
                      <button
                        type="button"
                        onClick={() => void endLiveQuiz(quiz.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>End Quiz</span>
                      </button>
                    )}

                    {isEnded && (
                      <button
                        type="button"
                        onClick={() => void releaseQuizResults(quiz.id, !quiz.resultsReleased)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                          quiz.resultsReleased
                            ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                            : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                        }`}
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>{quiz.resultsReleased ? 'Released' : 'Release Results'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Live Quiz Monitor Modal */}
      {selectedQuizForMonitor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-5xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Faculty Live Quiz Control &amp; Student Monitoring
              </span>
              <button
                type="button"
                onClick={() => setSelectedQuizForMonitor(null)}
                className="text-slate-600 hover:text-slate-900 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4">
              <LiveQuizMonitorPanel initialQuizId={selectedQuizForMonitor.id} compact />
            </div>
          </div>
        </div>
      )}

      {/* Quiz Attempts Modal */}
      {selectedQuizForResults && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">{selectedQuizForResults.title}</h2>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Semester {selectedQuizForResults.semesterNumber} · {selectedQuizForResults.batch} · Total Marks: {selectedQuizForResults.totalMarks}
                </p>
              </div>
              <button
                onClick={() => setSelectedQuizForResults(null)}
                className="text-slate-600 hover:text-slate-900 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              {activeResultsAttempts.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-600">
                  No student has submitted this quiz yet.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-mono uppercase text-slate-600">
                      <th className="py-2.5 px-3">Student Name</th>
                      <th className="py-2.5 px-3">USN</th>
                      <th className="py-2.5 px-3">Batch</th>
                      <th className="py-2.5 px-3 text-right">Score</th>
                      <th className="py-2.5 px-3 text-right">Time Taken</th>
                      <th className="py-2.5 px-3 text-right">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                    {activeResultsAttempts.map((att) => (
                      <tr key={att.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-sans font-semibold text-slate-900">{att.studentName}</td>
                        <td className="py-2.5 px-3 text-blue-600 font-bold">{att.usn}</td>
                        <td className="py-2.5 px-3 text-slate-700">{att.batch}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums">
                          {att.score} / {att.totalMarks}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums">{att.timeTakenMinutes} min</td>
                        <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                          {new Date(att.submittedAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Quiz Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileEdit className="w-4 h-4 text-blue-600" />
                <span>
                  {editingQuizId
                    ? 'Edit Quiz Bank, Diagrams & Settings'
                    : 'Create Batch-Wise Programming Quiz'}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="text-slate-600 hover:text-slate-900 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateOrUpdateQuiz} className="p-6 space-y-5 overflow-y-auto text-xs">
              {/* Upload Questions from Word (.docx) or PDF (.pdf) Document Panel */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Upload className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-slate-900">
                        Upload Questions from Word (.docx) or PDF (.pdf) Document
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Extracts MCQs (4+ options), answers, explanations, mathematical expressions, and embedded diagrams, graphs, binary trees &amp; flowcharts in original order. Unclear items are flagged for review without guessing.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={docxInputRef}
                      type="file"
                      accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(e) => void handleDocxFileSelected(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isExtractingDocx}
                      onClick={() => docxInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      {isExtractingDocx ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Extracting with AI...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5" />
                          <span>Choose .docx / .pdf File</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {docxError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{docxError}</span>
                  </div>
                )}

                {docxSummary && (
                  <div className="p-3.5 rounded-lg bg-white border border-indigo-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-xs">
                          Total Questions Extracted: {docxSummary.totalExtracted}
                        </div>
                        <div className="text-[11px] text-slate-600 font-mono">
                          Source: {docxSummary.fileName}
                          {docxSummary.flaggedCount > 0 &&
                            ` · ${docxSummary.flaggedCount} flagged for teacher review`}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5">
                        <label className="font-semibold text-blue-900 text-[11px]">
                          How many questions should each student receive?
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={Math.max(1, questions.length)}
                          value={questionsPerStudent}
                          onChange={(e) => setQuestionsPerStudent(Math.max(1, Number(e.target.value)))}
                          className="w-16 px-2 py-1 rounded bg-white border border-blue-300 text-center font-mono font-bold text-blue-900"
                        />
                      </div>
                    </div>

                    {docxSummary.warnings.length > 0 && (
                      <ul className="list-disc pl-5 text-[11px] text-amber-800 space-y-0.5">
                        {docxSummary.warnings.map((w, idx) => (
                          <li key={idx}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {unassignedDocxMedia.length > 0 && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                    <div className="font-bold text-amber-900 text-[11px] flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>
                        Unassigned Embedded Diagrams ({unassignedDocxMedia.length}) — Attach to the corresponding question:
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {unassignedDocxMedia.map((media) => (
                        <div
                          key={media.id}
                          className="p-2.5 rounded-lg bg-white border border-amber-200 flex items-center justify-between gap-2"
                        >
                          <img
                            src={media.url}
                            alt={media.caption || 'Embedded diagram'}
                            className="w-16 h-12 object-contain rounded border border-slate-200 bg-slate-50 shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="text-[11px] font-mono text-slate-700 truncate">
                              {media.caption || media.id}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <select
                                value={attachTargetByMediaId[media.id] ?? 0}
                                onChange={(e) =>
                                  setAttachTargetByMediaId((prev) => ({
                                    ...prev,
                                    [media.id]: Number(e.target.value),
                                  }))
                                }
                                className="flex-1 px-2 py-1 rounded bg-slate-50 border border-slate-200 text-[11px]"
                              >
                                {questions.map((_, qIdx) => (
                                  <option key={qIdx} value={qIdx}>
                                    Attach to Question {qIdx + 1}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleAssignUnassignedMedia(media.id)}
                                className="px-2.5 py-1 rounded bg-indigo-600 text-white font-semibold text-[11px]"
                              >
                                Attach
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Assessment Type &amp; Internal Mapping
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAssessmentType('quiz')}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                        assessmentType === 'quiz'
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Quiz (Maps /5 Marks)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssessmentType('viva')}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                        assessmentType === 'viva'
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Viva (Maps /5 Marks)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Title</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      assessmentType === 'viva'
                        ? 'e.g. Exp #1 Viva: Complexity & Recurrence'
                        : 'e.g. Lab Quiz 2: Recursion & Backtracking'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Semester</label>
                  <select
                    value={semesterNumber}
                    onChange={(e) => setSemesterNumber(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 focus:outline-hidden focus:border-blue-500"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={s}>Semester {s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Target Batch</label>
                  <select
                    value={batch}
                    onChange={(e) => setBatch(e.target.value as BatchName | 'All Batches')}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 focus:outline-hidden focus:border-blue-500"
                  >
                    <option value="All Batches">All Batches (A, B &amp; C)</option>
                    <option value="Batch A">Batch A</option>
                    <option value="Batch B">Batch B</option>
                    <option value="Batch C">Batch C</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Subject</label>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 focus:outline-hidden focus:border-blue-500"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.code} — {sub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    {assessmentType === 'viva'
                      ? 'Linked Lab Experiment (Auto /5 Viva Marks)'
                      : 'Linked Lab Experiment (Auto /5 Quiz Marks)'}
                  </label>
                  <select
                    value={experimentId}
                    onChange={(e) => setExperimentId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 focus:outline-hidden focus:border-blue-500"
                  >
                    {experiments.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        Exp #{ex.experimentNumber} ({ex.subjectCode}) — {ex.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Section</label>
                  <select
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 focus:outline-hidden focus:border-blue-500"
                  >
                    <option value="All">All Sections</option>
                    <option value="Section A">Section A</option>
                    <option value="Section B">Section B</option>
                    <option value="Section C">Section C</option>
                  </select>
                </div>
              </div>

              {/* Faculty-Controlled Quiz Duration */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-emerald-600" />
                      <span>Faculty-Controlled Quiz Duration</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Set strictly by faculty (AI never chooses duration). Quiz countdown starts from the server timestamp when you click Start Quiz.
                    </p>
                  </div>
                  <div className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 font-mono text-xs font-bold text-emerald-700">
                    {durationHours > 0 ? `${durationHours}h ${durationMinsPart}m` : `${durationMinutes} min`} ({durationMinutes}m total)
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Total Duration (Minutes)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={600}
                      value={durationMinutes}
                      onChange={(e) =>
                        setDurationMinutes(Math.min(600, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 font-mono font-bold focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Hours</label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={durationHours}
                      onChange={(e) => setDurationFromHoursMinutes(Number(e.target.value), durationMinsPart)}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 font-mono focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Minutes</label>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={durationMinsPart}
                      onChange={(e) => setDurationFromHoursMinutes(durationHours, Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 font-mono focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-600 mr-1">Quick Presets:</span>
                  {[10, 15, 30, 45, 60, 90].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDurationMinutes(preset)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold border cursor-pointer ${
                        durationMinutes === preset
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {preset >= 60 ? `${Math.floor(preset / 60)}h ${preset % 60 ? `${preset % 60}m` : ''}` : `${preset}m`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Question Bank & Randomized Distribution Settings */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Shuffle className="w-4 h-4 text-blue-600" />
                      <span>Question Bank &amp; Randomized Distribution Settings</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Each student receives an independent random subset of questions and shuffled answer options from your bank.
                    </p>
                  </div>
                  <div className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 font-mono text-[11px] font-bold text-blue-700">
                    Eligible Bank: {validQuestionsCount} / {questions.length} Qs
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Questions / Student
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, questions.length)}
                      value={questionsPerStudent}
                      onChange={(e) => setQuestionsPerStudent(Math.max(1, Number(e.target.value)))}
                      className={`w-full px-3 py-2 rounded-lg bg-white border text-slate-900 font-mono focus:outline-hidden ${
                        isPerStudentExceedingBank
                          ? 'border-rose-500 focus:border-rose-600'
                          : 'border-slate-200 focus:border-blue-500'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Marks / Question
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      max={25}
                      value={marksPerQuestion}
                      onChange={(e) => setMarksPerQuestion(Math.max(0.5, Number(e.target.value)))}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 font-mono focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Max Attempts
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={maxAttempts}
                      onChange={(e) => setMaxAttempts(Math.max(1, Number(e.target.value)))}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 font-mono focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Negative Marking
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.25}
                      max={5}
                      value={negativeMarking}
                      onChange={(e) => setNegativeMarking(Math.max(0, Number(e.target.value)))}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 font-mono focus:outline-hidden focus:border-blue-500"
                      placeholder="0 = None"
                    />
                  </div>
                </div>

                {isPerStudentExceedingBank && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Questions per student ({questionsPerStudent}) exceeds completed eligible questions in the bank ({validQuestionsCount}). Add more questions or lower Questions / Student.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-slate-200 cursor-pointer">
                    <span className="font-semibold text-slate-700">Shuffle Question Order</span>
                    <input
                      type="checkbox"
                      checked={shuffleQuestions}
                      onChange={(e) => setShuffleQuestions(e.target.checked)}
                      className="accent-blue-600 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-slate-200 cursor-pointer">
                    <span className="font-semibold text-slate-700">Shuffle Answer Options</span>
                    <input
                      type="checkbox"
                      checked={shuffleOptions}
                      onChange={(e) => setShuffleOptions(e.target.checked)}
                      className="accent-blue-600 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-slate-200 cursor-pointer">
                    <span className="font-semibold text-slate-700">Allow Back Navigation</span>
                    <input
                      type="checkbox"
                      checked={allowNavigation}
                      onChange={(e) => setAllowNavigation(e.target.checked)}
                      className="accent-blue-600 w-4 h-4"
                    />
                  </label>
                </div>
              </div>

              {/* Word Document Copy-Paste -> Quiz Template Converter */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <div className="font-bold text-slate-900">
                        Word Document Copy-Paste → Quiz Template Converter
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Or paste plain-text MCQs copied from Word below to parse into the question bank.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowWordConverter((prev) => !prev)}
                    className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold text-[11px] hover:bg-slate-100"
                  >
                    {showWordConverter ? 'Hide Paste Converter' : 'Open Word Paste Converter'}
                  </button>
                </div>

                {showWordConverter && (
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-600">
                        Supports 1. / Q1. · A) B) C) D) (vertical or inline) · Answer: B / * · Code: · Explanation:
                      </span>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] text-slate-600 font-medium">
                          Default Marks/Q:
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={25}
                          value={wordDefaultMarks}
                          onChange={(e) => setWordDefaultMarks(Math.max(1, Number(e.target.value)))}
                          className="w-14 px-2 py-1 rounded bg-white border border-slate-200 text-center font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setWordRawText(SAMPLE_WORD_QUIZ_TEMPLATE);
                            setWordWarnings([]);
                            setWordSuccessBanner(null);
                          }}
                          className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold text-[11px] hover:bg-slate-50"
                        >
                          Load Sample Word Format
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={7}
                      value={wordRawText}
                      onChange={(e) => setWordRawText(e.target.value)}
                      placeholder={`Paste copied questions from MS Word here...\n\nExample:\n1. Time complexity of Binary Search?\nA) O(n)\nB) O(log n)\nC) O(1)\nD) O(n^2)\nAnswer: B`}
                      className="w-full p-3 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-800 focus:outline-hidden focus:border-blue-500"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!wordRawText.trim()}
                          onClick={() => handleConvertWordToTemplate('replace')}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>Convert to Quiz Template (Replace)</span>
                        </button>
                        <button
                          type="button"
                          disabled={!wordRawText.trim()}
                          onClick={() => handleConvertWordToTemplate('append')}
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-indigo-200 text-indigo-700 text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Append to Existing Questions</span>
                        </button>
                      </div>
                      {wordRawText.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setWordRawText('');
                            setWordWarnings([]);
                            setWordSuccessBanner(null);
                          }}
                          className="text-[11px] text-slate-500 hover:text-slate-800 underline"
                        >
                          Clear Text
                        </button>
                      )}
                    </div>

                    {wordSuccessBanner && (
                      <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{wordSuccessBanner}</span>
                      </div>
                    )}

                    {wordWarnings.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Parser Notices ({wordWarnings.length}):</span>
                        </div>
                        <ul className="list-disc pl-5 space-y-0.5">
                          {wordWarnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Editable Question Bank & Diagrams Preview */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-xs uppercase tracking-wider font-mono">
                      Editable Question Bank ({questions.length})
                    </span>
                    {flaggedQuestionsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowNeedsReviewOnly((prev) => !prev)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border flex items-center gap-1 cursor-pointer ${
                          showNeedsReviewOnly
                            ? 'bg-amber-600 border-amber-600 text-white'
                            : 'bg-amber-50 border-amber-300 text-amber-900'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>
                          {showNeedsReviewOnly
                            ? `Showing Flagged Only (${flaggedQuestionsCount})`
                            : `${flaggedQuestionsCount} Need Review`}
                        </span>
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddQuestion}
                    className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Question</span>
                  </button>
                </div>

                {visibleQuestionsWithIndex.map(({ q, idx: qIdx }) => {
                  const hasUnconfirmedAnswer =
                    q.correctOptionIndex < 0 ||
                    q.correctOptionIndex >= q.options.length ||
                    !q.options[q.correctOptionIndex]?.trim();
                  const isFlagged = Boolean(q.needsReview || hasUnconfirmedAnswer);

                  return (
                    <div
                      key={q.id}
                      className={`p-4 rounded-xl border space-y-3 ${
                        isFlagged
                          ? 'bg-amber-50/40 border-amber-300'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono font-bold text-blue-600">
                            Question {qIdx + 1}
                          </span>
                          {isFlagged && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              <span>
                                {hasUnconfirmedAnswer ? 'Select Correct Answer' : 'Needs Review'}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setDiagramModalState({ questionId: q.id, editingMedia: null })}
                            className="px-2.5 py-1 rounded-md bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Shapes className="w-3.5 h-3.5" />
                            <span>Add Diagram / Image</span>
                          </button>
                          <label className="text-[11px] text-slate-600">Marks:</label>
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            max={25}
                            value={q.marks}
                            onChange={(e) =>
                              handleQuestionChange(q.id, 'marks', Math.max(0.5, Number(e.target.value)))
                            }
                            className="w-14 px-2 py-1 rounded bg-white border border-slate-200 text-slate-800 text-xs text-center"
                          />
                          {questions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveQuestion(q.id)}
                              className="p-1 text-rose-600 hover:text-rose-700"
                              title="Remove question"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {q.reviewReasons && q.reviewReasons.length > 0 && (
                        <div className="text-[11px] text-amber-900 bg-amber-100/70 border border-amber-200 rounded-lg px-3 py-1.5">
                          Review Notice: {q.reviewReasons.join(' · ')}
                        </div>
                      )}

                      <textarea
                        rows={2}
                        required
                        value={q.questionText}
                        onChange={(e) => handleQuestionChange(q.id, 'questionText', e.target.value)}
                        placeholder="Enter question statement (original wording preserved)..."
                        className="w-full px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-800 focus:outline-hidden focus:border-blue-500"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="relative">
                          <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 mb-1">
                            <Sigma className="w-3 h-3 text-indigo-600" />
                            <span>Mathematical Expression (Optional)</span>
                          </div>
                          <input
                            type="text"
                            value={q.mathExpression || ''}
                            onChange={(e) =>
                              handleQuestionChange(q.id, 'mathExpression', e.target.value)
                            }
                            placeholder="e.g. T(n) = 2T(n/2) + n,  Σ i = n(n+1)/2"
                            className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-800 font-serif text-xs focus:outline-hidden focus:border-blue-500"
                          />
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold text-slate-600 mb-1">
                            Code Snippet (Optional)
                          </div>
                          <textarea
                            rows={1}
                            value={q.codeSnippet || ''}
                            onChange={(e) => handleQuestionChange(q.id, 'codeSnippet', e.target.value)}
                            placeholder="Optional code block..."
                            className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-blue-700 font-mono text-[11px] focus:outline-hidden focus:border-blue-500"
                          />
                        </div>
                      </div>

                      {/* Attached Diagrams / Images & Math Preview */}
                      {(q.mathExpression?.trim() || (q.media && q.media.length > 0)) && (
                        <QuestionMediaRenderer
                          compact
                          mathExpression={q.mathExpression}
                          media={q.media}
                          onEditDiagram={(mediaItem) =>
                            setDiagramModalState({ questionId: q.id, editingMedia: mediaItem })
                          }
                          onRemoveMedia={(mediaId) => handleRemoveMediaFromQuestion(q.id, mediaId)}
                        />
                      )}

                      {/* 4+ Answer Options */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-600">
                            Answer Options ({q.options.length}) — click radio button to mark correct answer:
                          </span>
                          {q.options.length < 8 && (
                            <button
                              type="button"
                              onClick={() => handleAddOption(q.id)}
                              className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add Option</span>
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, oIdx) => (
                            <div key={oIdx} className="flex items-center gap-1.5">
                              <input
                                type="radio"
                                name={`correct-${q.id}`}
                                checked={q.correctOptionIndex === oIdx}
                                onChange={() => handleQuestionChange(q.id, 'correctOptionIndex', oIdx)}
                                className="accent-emerald-500 shrink-0"
                                title={`Mark Option ${String.fromCharCode(65 + oIdx)} as correct`}
                              />
                              <span className="text-[11px] font-mono font-bold text-slate-500 w-4 shrink-0">
                                {String.fromCharCode(65 + oIdx)}.
                              </span>
                              <input
                                type="text"
                                required={oIdx < 2}
                                value={opt}
                                onChange={(e) => handleOptionChange(q.id, oIdx, e.target.value)}
                                placeholder={`Option ${String.fromCharCode(65 + oIdx)}`}
                                className={`flex-1 px-2.5 py-1.5 rounded-lg bg-white border text-slate-800 text-xs focus:outline-hidden focus:border-blue-500 ${
                                  q.correctOptionIndex === oIdx
                                    ? 'border-emerald-400 bg-emerald-50/30'
                                    : 'border-slate-200'
                                }`}
                              />
                              {q.options.length > 2 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOption(q.id, oIdx)}
                                  className="p-1 text-slate-400 hover:text-rose-600"
                                  title="Remove option"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <input
                        type="text"
                        value={q.explanation || ''}
                        onChange={(e) => handleQuestionChange(q.id, 'explanation', e.target.value)}
                        placeholder="Optional answer explanation shown after quiz completion & results release..."
                        className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px]"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-800 block">Initial Quiz Control State</span>
                    <span className="text-[11px] text-slate-600">
                      Recommended: Queue in &ldquo;Waiting for Teacher&rdquo; so students see the quiz card but cannot start until you click &ldquo;Start Quiz&rdquo;.
                    </span>
                  </div>
                  <select
                    value={initialState}
                    onChange={(e) =>
                      setInitialState(
                        e.target.value as 'waiting_for_teacher' | 'scheduled' | 'draft'
                      )
                    }
                    className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-800 font-semibold"
                  >
                    <option value="waiting_for_teacher">Waiting for Teacher to Start</option>
                    <option value="scheduled">Scheduled (Waiting)</option>
                    <option value="draft">Draft (Hidden from Students)</option>
                  </select>
                </div>
              </div>

              {createError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-slate-600">
                  Per-Student Total: {effectivePerStudent} Qs × {marksPerQuestion}M ={' '}
                  <strong>{Math.round(effectivePerStudent * marksPerQuestion * 100) / 100} Marks</strong> · Duration:{' '}
                  <strong>{durationMinutes} min</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(false)}
                    className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || isPerStudentExceedingBank}
                    className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isSubmitting
                        ? 'Saving...'
                        : editingQuizId
                        ? 'Save Quiz Updates'
                        : initialState === 'draft'
                        ? 'Save as Draft'
                        : `Create & Queue ${assessmentType === 'viva' ? 'Viva' : 'Quiz'}`}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Visual Diagram / Image / External URL Studio Modal */}
      {diagramModalState && (
        <DiagramImageEditorModal
          initialMedia={diagramModalState.editingMedia}
          onClose={() => setDiagramModalState(null)}
          onAttach={(media) => {
            handleAttachOrUpdateMedia(
              diagramModalState.questionId,
              media,
              diagramModalState.editingMedia?.id
            );
            setDiagramModalState(null);
          }}
        />
      )}
    </div>
  );
};
