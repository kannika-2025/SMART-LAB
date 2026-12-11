-- SmartLab Supabase Schema & Row-Level Security (RLS) Setup
-- Run this in your Supabase Dashboard -> SQL Editor if RLS blocks inserts from the website.

-- 1. Ensure tables exist (matches your existing students & faculty schema)
CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  usn text,
  semester integer DEFAULT 5,
  department text DEFAULT 'Information Science & Engineering',
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.faculty (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  designation text DEFAULT 'Assistant Professor',
  department text DEFAULT 'Information Science & Engineering'
);

-- 2. Enable RLS and allow SmartLab client registration inserts & reads
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faculty ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public select on students" ON public.students;
CREATE POLICY "Allow public select on students"
  ON public.students FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow public insert on students" ON public.students;
CREATE POLICY "Allow public insert on students"
  ON public.students FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public update on students" ON public.students;
CREATE POLICY "Allow public update on students"
  ON public.students FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public delete on students" ON public.students;
CREATE POLICY "Allow public delete on students"
  ON public.students FOR DELETE
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow public select on faculty" ON public.faculty;
CREATE POLICY "Allow public select on faculty"
  ON public.faculty FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow public insert on faculty" ON public.faculty;
CREATE POLICY "Allow public insert on faculty"
  ON public.faculty FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public update on faculty" ON public.faculty;
CREATE POLICY "Allow public update on faculty"
  ON public.faculty FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public delete on faculty" ON public.faculty;
CREATE POLICY "Allow public delete on faculty"
  ON public.faculty FOR DELETE
  TO anon, authenticated
  USING (true);

-- 3. Experiment-Wise Internal Marks & Attendance Evaluations (Max 30 Marks: 10 Conduction + 10 Record + 10 Viva)
CREATE TABLE IF NOT EXISTS public.experiment_evaluations (
  id text PRIMARY KEY,
  student_id text NOT NULL,
  student_name text NOT NULL,
  usn text NOT NULL,
  semester_number integer NOT NULL DEFAULT 5,
  batch text NOT NULL DEFAULT 'Batch A',
  experiment_id text NOT NULL,
  experiment_number integer NOT NULL,
  experiment_title text NOT NULL,
  subject_code text NOT NULL,
  original_lab_date text NOT NULL,
  attendance_status text NOT NULL DEFAULT 'Present',
  absence_category text NOT NULL DEFAULT 'None',
  permission_status text NOT NULL DEFAULT 'Not Requested',
  makeup_status text NOT NULL DEFAULT 'None',
  makeup_scheduled_date text,
  makeup_deadline text,
  makeup_completed_date text,
  lab_record_marks numeric(5,2) NOT NULL DEFAULT 0,
  viva_marks numeric(5,2) NOT NULL DEFAULT 0,
  quiz_marks numeric(5,2) NOT NULL DEFAULT 0,
  execution_marks numeric(5,2) NOT NULL DEFAULT 0,
  viva_assessment_method text NOT NULL DEFAULT 'oral',
  linked_viva_quiz_id text,
  viva_status text NOT NULL DEFAULT 'Pending',
  viva_source_quiz_score numeric(6,2),
  viva_source_quiz_max numeric(6,2),
  viva_audit_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  paste_attempts integer NOT NULL DEFAULT 0,
  paste_deduction numeric(5,2) NOT NULL DEFAULT 0,
  compilation_attempts integer NOT NULL DEFAULT 0,
  compilation_deduction numeric(5,2) NOT NULL DEFAULT 0,
  makeup_penalty numeric(5,2) NOT NULL DEFAULT 0,
  configured_makeup_penalty numeric(5,2) NOT NULL DEFAULT 2,
  deadline_missed_penalty numeric(5,2) NOT NULL DEFAULT 0,
  penalty_applied_once boolean NOT NULL DEFAULT false,
  final_marks numeric(5,2),
  result_status text NOT NULL DEFAULT 'Pending',
  audit_trail jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_updated_at timestamptz DEFAULT now()
);

-- 3b. Cohort Viva Assessment Method Config (Oral Viva vs Quiz-Based Viva)
CREATE TABLE IF NOT EXISTS public.viva_assessment_configs (
  id text PRIMARY KEY,
  semester_number integer NOT NULL,
  batch text NOT NULL,
  subject_id text NOT NULL,
  experiment_id text,
  method text NOT NULL DEFAULT 'oral',
  linked_quiz_id text,
  linked_quiz_title text,
  updated_by text,
  audit_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz DEFAULT now()
);

-- 4. Authorized Academic Absence Permission Requests (VTU / Hackathons / Seminars)
CREATE TABLE IF NOT EXISTS public.authorized_absence_requests (
  id text PRIMARY KEY,
  student_id text NOT NULL,
  student_name text NOT NULL,
  usn text NOT NULL,
  semester_number integer NOT NULL DEFAULT 5,
  batch text NOT NULL DEFAULT 'Batch A',
  experiment_id text NOT NULL,
  experiment_number integer NOT NULL,
  experiment_title text NOT NULL,
  subject_code text NOT NULL,
  date_of_absence text NOT NULL,
  category text NOT NULL,
  reason text NOT NULL,
  event_name text NOT NULL,
  event_description text NOT NULL,
  attachment_name text,
  attachment_type text,
  attachment_data_url text,
  remarks text,
  status text NOT NULL DEFAULT 'Pending Approval',
  requested_at timestamptz DEFAULT now(),
  reviewed_by text,
  reviewed_at timestamptz,
  faculty_remarks text,
  approved_deadline text
);

-- 5. Copy-Paste & Compilation Telemetry Logs per Student per Experiment
CREATE TABLE IF NOT EXISTS public.experiment_activity_logs (
  id text PRIMARY KEY,
  student_id text NOT NULL,
  experiment_id text NOT NULL,
  lab_session_id text NOT NULL,
  log_type text NOT NULL, -- 'paste' | 'compilation'
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.experiment_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authorized_absence_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experiment_activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all on experiment_evaluations" ON public.experiment_evaluations;
CREATE POLICY "Allow public all on experiment_evaluations"
  ON public.experiment_evaluations FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on authorized_absence_requests" ON public.authorized_absence_requests;
CREATE POLICY "Allow public all on authorized_absence_requests"
  ON public.authorized_absence_requests FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on experiment_activity_logs" ON public.experiment_activity_logs;
CREATE POLICY "Allow public all on experiment_activity_logs"
  ON public.experiment_activity_logs FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- 6. Faculty-Controlled Locked Attendance Sheets
CREATE TABLE IF NOT EXISTS public.lab_attendance_sheets (
  id text PRIMARY KEY,
  date text NOT NULL,
  lab_session_id text NOT NULL,
  lab_session_title text NOT NULL,
  semester_number integer NOT NULL DEFAULT 5,
  batch text NOT NULL DEFAULT 'Batch A',
  experiment_id text NOT NULL,
  experiment_number integer NOT NULL,
  experiment_title text NOT NULL,
  subject_code text NOT NULL,
  faculty_id text NOT NULL,
  faculty_name text NOT NULL,
  faculty_employee_code text,
  entries jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_locked boolean NOT NULL DEFAULT true,
  submitted_at timestamptz DEFAULT now(),
  last_modified_at timestamptz DEFAULT now(),
  edit_history jsonb NOT NULL DEFAULT '[]'::jsonb
);

-- 7. Individual Student Verified Execution & Modification Logs
CREATE TABLE IF NOT EXISTS public.student_execution_logs (
  id text PRIMARY KEY,
  student_id text NOT NULL,
  student_name text NOT NULL,
  usn text NOT NULL,
  semester_number integer NOT NULL DEFAULT 5,
  batch text NOT NULL DEFAULT 'Batch A',
  lab_session_id text NOT NULL,
  experiment_id text NOT NULL,
  experiment_number integer NOT NULL,
  experiment_title text NOT NULL,
  action_type text NOT NULL,
  language text NOT NULL,
  timestamp timestamptz DEFAULT now(),
  success boolean NOT NULL DEFAULT true,
  details text NOT NULL,
  code_length integer,
  verdict text
);

ALTER TABLE public.lab_attendance_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_execution_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all on lab_attendance_sheets" ON public.lab_attendance_sheets;
CREATE POLICY "Allow public all on lab_attendance_sheets"
  ON public.lab_attendance_sheets FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on student_execution_logs" ON public.student_execution_logs;
CREATE POLICY "Allow public all on student_execution_logs"
  ON public.student_execution_logs FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- 8. Teacher-Controlled Live Quizzes & Question Bank
CREATE TABLE IF NOT EXISTS public.quizzes (
  id text PRIMARY KEY,
  title text NOT NULL,
  assessment_type text NOT NULL DEFAULT 'quiz',
  subject_code text NOT NULL,
  subject_name text NOT NULL,
  semester_number integer NOT NULL DEFAULT 5,
  section text DEFAULT 'All',
  batch text NOT NULL DEFAULT 'All Batches',
  experiment_id text,
  duration_minutes integer NOT NULL DEFAULT 15,
  total_marks numeric(6,2) NOT NULL DEFAULT 10,
  questions_per_student integer NOT NULL DEFAULT 5,
  marks_per_question numeric(5,2) NOT NULL DEFAULT 1,
  negative_marking numeric(5,2) NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 1,
  shuffle_questions boolean NOT NULL DEFAULT true,
  shuffle_options boolean NOT NULL DEFAULT true,
  allow_navigation boolean NOT NULL DEFAULT true,
  results_released boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft',
  scheduled_start_at timestamptz,
  started_at timestamptz,
  expires_at timestamptz,
  ended_at timestamptz,
  source_document_id text,
  source_document_name text,
  created_by text NOT NULL,
  created_by_id text,
  created_at timestamptz DEFAULT now()
);

-- 8b. Uploaded Word Documents Registry
CREATE TABLE IF NOT EXISTS public.quiz_documents (
  id text PRIMARY KEY,
  file_name text NOT NULL,
  file_size_bytes integer NOT NULL DEFAULT 0,
  sha256 text NOT NULL,
  extracted_count integer NOT NULL DEFAULT 0,
  uploaded_by text NOT NULL,
  uploaded_at timestamptz DEFAULT now()
);

-- 8c. Quiz Media & Diagram References
CREATE TABLE IF NOT EXISTS public.quiz_media (
  id text PRIMARY KEY,
  source_type text NOT NULL,
  mime_type text NOT NULL,
  url text NOT NULL,
  file_name text,
  caption text,
  diagram_data jsonb,
  created_by text,
  created_at timestamptz DEFAULT now()
);

-- 9. Quiz Question Bank
CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  question_order integer NOT NULL DEFAULT 0,
  question_text text NOT NULL,
  code_snippet text,
  math_expression text,
  media_json jsonb DEFAULT '[]'::jsonb,
  diagram_data_json jsonb,
  needs_review boolean NOT NULL DEFAULT false,
  review_reasons_json jsonb DEFAULT '[]'::jsonb,
  correct_option_index integer NOT NULL DEFAULT 0,
  marks numeric(5,2) NOT NULL DEFAULT 1,
  explanation text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

-- 10. Quiz Question Options
CREATE TABLE IF NOT EXISTS public.quiz_options (
  id text PRIMARY KEY,
  question_id text NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  quiz_id text NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  option_index integer NOT NULL,
  option_text text NOT NULL,
  is_correct boolean NOT NULL DEFAULT false
);

-- 11. Quiz Cohort / Batch Assignments
CREATE TABLE IF NOT EXISTS public.quiz_assignments (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  semester_number integer NOT NULL,
  subject_code text NOT NULL,
  section text DEFAULT 'All',
  batch text NOT NULL DEFAULT 'All Batches',
  assigned_by text,
  assigned_at timestamptz DEFAULT now()
);

-- 12. Student Quiz Attempts (stores per-student random question assignment & option permutation)
CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id text PRIMARY KEY,
  quiz_id text NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id text NOT NULL,
  student_name text NOT NULL,
  usn text NOT NULL DEFAULT '',
  semester_number integer NOT NULL,
  batch text NOT NULL,
  attempt_number integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'in_progress',
  assigned_question_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  option_order_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz DEFAULT now(),
  expires_at timestamptz,
  submitted_at timestamptz,
  last_heartbeat_at timestamptz DEFAULT now(),
  connection_status text NOT NULL DEFAULT 'connected',
  score numeric(6,2) NOT NULL DEFAULT 0,
  total_marks numeric(6,2) NOT NULL DEFAULT 0,
  negative_deductions numeric(6,2) NOT NULL DEFAULT 0,
  time_taken_minutes integer NOT NULL DEFAULT 1,
  auto_submitted_reason text
);

-- 13. Auto-Saved Per-Question Student Responses
CREATE TABLE IF NOT EXISTS public.quiz_responses (
  id text PRIMARY KEY,
  attempt_id text NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  quiz_id text NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id text NOT NULL,
  question_id text NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  selected_display_index integer,
  selected_canonical_index integer,
  is_correct boolean,
  marks_awarded numeric(5,2) DEFAULT 0,
  updated_at timestamptz DEFAULT now(),
  UNIQUE(attempt_id, question_id)
);

-- 14. Graded Quiz Results (released to students only after teacher releases results)
CREATE TABLE IF NOT EXISTS public.quiz_results (
  id text PRIMARY KEY,
  attempt_id text NOT NULL UNIQUE REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  quiz_id text NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id text NOT NULL,
  student_name text NOT NULL,
  usn text NOT NULL DEFAULT '',
  semester_number integer NOT NULL,
  batch text NOT NULL,
  score numeric(6,2) NOT NULL DEFAULT 0,
  max_score numeric(6,2) NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  wrong_count integer NOT NULL DEFAULT 0,
  unanswered_count integer NOT NULL DEFAULT 0,
  negative_deductions numeric(6,2) NOT NULL DEFAULT 0,
  released boolean NOT NULL DEFAULT false,
  graded_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_quiz ON public.quiz_questions (quiz_id, question_order);
CREATE INDEX IF NOT EXISTS idx_quiz_options_question ON public.quiz_options (question_id, option_index);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz_student ON public.quiz_attempts (quiz_id, student_id, attempt_number);
CREATE INDEX IF NOT EXISTS idx_quiz_responses_attempt ON public.quiz_responses (attempt_id);
CREATE INDEX IF NOT EXISTS idx_quiz_results_quiz ON public.quiz_results (quiz_id, student_id);

ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public all on quizzes" ON public.quizzes;
CREATE POLICY "Allow public all on quizzes"
  ON public.quizzes FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on quiz_documents" ON public.quiz_documents;
CREATE POLICY "Allow public all on quiz_documents"
  ON public.quiz_documents FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on quiz_media" ON public.quiz_media;
CREATE POLICY "Allow public all on quiz_media"
  ON public.quiz_media FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on quiz_questions" ON public.quiz_questions;
CREATE POLICY "Allow public all on quiz_questions"
  ON public.quiz_questions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on quiz_options" ON public.quiz_options;
CREATE POLICY "Allow public all on quiz_options"
  ON public.quiz_options FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on quiz_assignments" ON public.quiz_assignments;
CREATE POLICY "Allow public all on quiz_assignments"
  ON public.quiz_assignments FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on quiz_attempts" ON public.quiz_attempts;
CREATE POLICY "Allow public all on quiz_attempts"
  ON public.quiz_attempts FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on quiz_responses" ON public.quiz_responses;
CREATE POLICY "Allow public all on quiz_responses"
  ON public.quiz_responses FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public all on quiz_results" ON public.quiz_results;
CREATE POLICY "Allow public all on quiz_results"
  ON public.quiz_results FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

