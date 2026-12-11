import { supabase } from '../lib/supabase';
import { Quiz, QuizAttempt } from '../types';

export interface QuizSyncStatus {
  synced: boolean;
  errorMessage?: string;
}

export async function syncQuizToSupabase(quiz: Quiz): Promise<QuizSyncStatus> {
  try {
    const { error: quizError } = await supabase.from('quizzes').upsert(
      {
        id: quiz.id,
        title: quiz.title,
        assessment_type: quiz.assessmentType || 'quiz',
        subject_code: quiz.subjectCode,
        subject_name: quiz.subjectName,
        semester_number: quiz.semesterNumber,
        section: quiz.section || 'All',
        batch: quiz.batch,
        experiment_id: quiz.experimentId || null,
        duration_minutes: quiz.durationMinutes,
        total_marks: quiz.totalMarks,
        questions_per_student: quiz.questionsPerStudent || quiz.questions.length,
        marks_per_question: quiz.marksPerQuestion || 1,
        negative_marking: quiz.negativeMarking || 0,
        max_attempts: quiz.maxAttempts || 1,
        shuffle_questions: quiz.shuffleQuestions !== false,
        shuffle_options: quiz.shuffleOptions !== false,
        allow_navigation: quiz.allowNavigation !== false,
        results_released: Boolean(quiz.resultsReleased),
        status: quiz.status,
        scheduled_start_at: quiz.scheduledStartAt || null,
        started_at: quiz.startedAt || null,
        expires_at: quiz.expiresAt || null,
        ended_at: quiz.endedAt || null,
        source_document_id: quiz.sourceDocumentId || null,
        source_document_name: quiz.sourceDocumentName || null,
        created_by: quiz.createdBy,
        created_by_id: quiz.createdById || null,
      },
      { onConflict: 'id' }
    );
    if (quizError) {
      return { synced: false, errorMessage: quizError.message };
    }

    if (quiz.questions.length > 0) {
      const qRows = quiz.questions.map((q, idx) => {
        const diagram = (q.media || []).find((m) => m.diagramData)?.diagramData || null;
        return {
          id: q.id,
          quiz_id: quiz.id,
          question_order: q.questionOrder ?? idx,
          question_text: q.questionText,
          code_snippet: q.codeSnippet || null,
          math_expression: q.mathExpression || null,
          media_json: q.media || [],
          diagram_data_json: diagram,
          needs_review: Boolean(q.needsReview),
          review_reasons_json: q.reviewReasons || [],
          correct_option_index: q.correctOptionIndex,
          marks: q.marks || quiz.marksPerQuestion || 1,
          explanation: q.explanation || null,
          is_active: q.isActive !== false,
        };
      });
      await supabase.from('quiz_questions').upsert(qRows, { onConflict: 'id' });

      const optRows = quiz.questions.flatMap((q) =>
        (q.options || []).map((optText, oIdx) => ({
          id: `${q.id}::opt-${oIdx}`,
          question_id: q.id,
          quiz_id: quiz.id,
          option_index: oIdx,
          option_text: optText,
          is_correct: oIdx === q.correctOptionIndex,
        }))
      );
      if (optRows.length > 0) {
        await supabase.from('quiz_options').upsert(optRows, { onConflict: 'id' });
      }
    }

    return { synced: true };
  } catch (err: unknown) {
    return {
      synced: false,
      errorMessage: err instanceof Error ? err.message : 'Supabase quiz sync unavailable',
    };
  }
}

export async function syncQuizAttemptToSupabase(
  attempt: QuizAttempt,
  resultsReleased = false
): Promise<QuizSyncStatus> {
  try {
    const { error } = await supabase.from('quiz_attempts').upsert(
      {
        id: attempt.id,
        quiz_id: attempt.quizId,
        student_id: attempt.studentId,
        student_name: attempt.studentName,
        usn: attempt.usn || '',
        semester_number: attempt.semesterNumber,
        batch: attempt.batch,
        attempt_number: attempt.attemptNumber || 1,
        status: attempt.status || 'submitted',
        assigned_question_ids: attempt.assignedQuestionIds || [],
        option_order_map: attempt.optionOrderMap || {},
        started_at: attempt.startedAt || null,
        expires_at: attempt.expiresAt || null,
        submitted_at: attempt.submittedAt || null,
        last_heartbeat_at: attempt.lastHeartbeatAt || null,
        connection_status: attempt.connectionStatus || 'connected',
        score: attempt.score,
        total_marks: attempt.totalMarks,
        negative_deductions: attempt.negativeDeductions || 0,
        time_taken_minutes: attempt.timeTakenMinutes || 1,
        auto_submitted_reason: attempt.autoSubmittedReason || null,
      },
      { onConflict: 'id' }
    );
    if (error) return { synced: false, errorMessage: error.message };

    await supabase.from('quiz_results').upsert(
      {
        id: `qres-${attempt.id}`,
        attempt_id: attempt.id,
        quiz_id: attempt.quizId,
        student_id: attempt.studentId,
        student_name: attempt.studentName,
        usn: attempt.usn || '',
        semester_number: attempt.semesterNumber,
        batch: attempt.batch,
        score: attempt.score,
        max_score: attempt.totalMarks,
        negative_deductions: attempt.negativeDeductions || 0,
        released: resultsReleased,
      },
      { onConflict: 'attempt_id' }
    );

    return { synced: true };
  } catch (err: unknown) {
    return {
      synced: false,
      errorMessage: err instanceof Error ? err.message : 'Supabase attempt sync unavailable',
    };
  }
}
