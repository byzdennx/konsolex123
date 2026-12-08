export type StaffRole = 'admin' | 'teacher';

export interface StaffUser {
  id: number;
  username: string;
  email: string;
  fullName: string;
  role: StaffRole;
}

export interface StaffUserRow {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: StaffRole;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Subject {
  id: number;
  code: string;
  name: string;
  grade_level: string;
  room_count?: number;
  question_count?: number;
  created_at: string;
}

export interface ExamRoom {
  id: number;
  subject_id: number;
  subject_code: string;
  subject_name: string;
  subject_grade: string;
  title: string;
  room_token: string;
  scheduled_start: string;
  scheduled_end: string;
  duration_minutes: number;
  show_result: number;
  shuffle_questions: number;
  max_violations: number;
  status: 'draft' | 'active' | 'closed';
  is_simulation?: number;
  simulation_question_type?: QuestionType | null;
  question_count: number;
  session_count: number;
  created_at: string;
}

export type QuestionType = 'multiple_choice' | 'complex_multiple_choice' | 'true_false';

export interface QuestionOption {
  id: string;
  text: string;
}

export interface QuestionItem {
  id: number;
  subject_id: number;
  exam_room_id: number | null;
  question_type: QuestionType;
  prompt: string;
  options: QuestionOption[];
  correct_answer: string[];
  points: number;
  order_index: number;
  subject_name?: string;
  subject_code?: string;
  room_title?: string | null;
  created_at: string;
}

export interface StudentRow {
  id: number;
  nisn: string;
  username: string;
  full_name: string;
  class_name: string;
  is_active: number;
  created_at: string;
}

export interface MonitoringSession {
  id: number;
  exam_room_id: number;
  student_id: number;
  status: 'in_progress' | 'submitted' | 'force_submitted' | 'disconnected';
  started_at: string;
  submitted_at: string | null;
  remaining_seconds: number;
  last_heartbeat_at: string;
  violation_count: number;
  last_violation_reason: string | null;
  device_info: string | null;
  ip_address: string | null;
  score: number | null;
  nisn: string;
  student_username: string;
  student_name: string;
  class_name: string;
  room_title: string;
  room_token: string;
  max_violations: number;
  show_result: number;
  is_simulation?: number;
  seconds_since_heartbeat: number;
  connection_health: 'online' | 'idle' | 'disconnected' | 'finished';
}

export interface ExamResultRow {
  id: number;
  exam_room_id: number;
  student_id: number;
  status: string;
  started_at: string;
  submitted_at: string;
  violation_count: number;
  score: number;
  max_score: number;
  correct_count: number;
  total_questions: number;
  nisn: string;
  student_username: string;
  student_name: string;
  class_name: string;
  room_title: string;
  room_token: string;
  show_result: number;
  is_simulation?: number;
  simulation_question_type?: QuestionType | null;
  subject_id: number;
  subject_code: string;
  subject_name: string;
}

export interface ItemAnalysisRow {
  question_id: number;
  exam_room_id: number | null;
  room_title: string | null;
  subject_name: string;
  question_type: QuestionType;
  prompt: string;
  correct_answer: string[];
  total_attempts: number;
  correct_attempts: number;
  correct_rate_pct: number;
  difficulty: string;
  option_counts: Record<string, number>;
}

export interface AuditLogRow {
  id: number;
  actor_type: 'staff' | 'student' | 'system';
  actor_id: number | null;
  actor_username: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details_json: string;
  ip_address: string;
  created_at: string;
}
