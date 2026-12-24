export type UserRole = "teacher" | "student";

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  classIds: string[];
  studentCode?: string;
  username?: string;
  dob?: string;
  initialPassword?: string;
  isBlocked?: boolean;
  gender?: string;
  phone?: string;
  className?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface StudentImportItem {
  name: string;
  studentCode: string;
  dob?: string;
  className?: string;
  classId?: string;
  gender?: string;
  phone?: string;
  email?: string;
  username?: string;
  password?: string;
}

export type MemberStatus = "pending" | "approved" | "rejected";

export interface ClassStudent {
  studentId: string;
  studentName: string;
  studentEmail?: string;
  studentCode?: string;
  username?: string;
  initialPassword?: string;
  className?: string; // Lớp hành chính cố định từ CSDL học sinh dùng chung (ví dụ: 10A1)
  joinedAt?: any;
  status?: MemberStatus;
  requestedAt?: any;
  reviewedAt?: any;
  reviewedBy?: string;
  rejectionReason?: string;
}

export interface ClassStudentSubmission {
  student: ClassStudent;
  status: "submitted" | "in_progress" | "not_started";
  attempt?: Attempt;
  score?: number | null;
  maxScore?: number | null;
  submittedAt?: any;
  attemptCount?: number;
}

export interface ClassRoom {
  id: string;
  name: string;
  description?: string;
  teacherId: string;
  teacherName?: string;
  teacherIds?: string[]; // Danh sách ID các giáo viên được phân công / thêm vào lớp
  subject?: string; // Môn học: Toán, Vật lý, Hóa học, Sinh học, Tin học, Ngữ văn, Tiếng Anh...
  grade?: string; // Khối lớp: Khối 10, Khối 11, Khối 12...
  joinCode: string;
  createdAt?: any;
  studentCount?: number;
  examsCount?: number;
}

export type ExamStatus = "draft" | "published" | "closed";
export type ShowAnswersPolicy = "never" | "afterSubmit" | "afterClose";

export interface ExamFile {
  id?: string;
  name: string;
  path: string;
  size: number;
  contentType: string;
  uploadedAt: any;
  downloadUrl?: string;
}

export interface Exam {
  id: string;
  title: string;
  description: string;
  ownerId: string;
  classIds: string[];
  status: ExamStatus;
  durationMin: number | null; // null = không giới hạn
  openAt: any | null;
  closeAt: any | null;
  maxAttempts: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showAnswers: ShowAnswersPolicy;
  questionCount: number;
  totalPoints: number;
  files: ExamFile[];
  createdAt?: any;
  updatedAt?: any;
}

export type QuestionType = "single" | "multiple" | "truefalse" | "short";

export interface QuestionOption {
  id: string; // 'a', 'b', 'c', 'd'...
  text: string;
  imageUrl?: string | null;
}

export interface Question {
  id: string;
  order: number;
  type: QuestionType;
  text: string;
  imageUrl?: string | null;
  options: QuestionOption[];
  points: number;
}

export interface ShortAnswerConfig {
  accepted: string[];
  numeric?: boolean;
  tolerance?: number;
}

export type AnswerKeyCorrect =
  | string // single: "b"
  | string[] // multiple: ["a", "c"]
  | Record<string, boolean> // truefalse: { a: true, b: false, c: true, d: true }
  | ShortAnswerConfig;

export interface AnswerKey {
  id: string;
  type: QuestionType;
  correct: AnswerKeyCorrect;
  explanation?: string;
}

export type AttemptStatus = "in_progress" | "submitted" | "expired";

export interface QuestionResultDetail {
  earned: number;
  correct?: AnswerKeyCorrect;
  explanation?: string;
}

export interface Attempt {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  studentEmail?: string;
  studentCode?: string;
  classId: string;
  attemptNo: number;
  status: AttemptStatus;
  startedAt: any;
  deadline: any | null;
  seed: number;
  answers: Record<string, any>;
  submittedAt: any | null;
  score: number | null;
  maxScore: number | null;
  detail: Record<string, QuestionResultDetail> | null;
}

export interface QuestionImportItem {
  type: QuestionType;
  text: string;
  options?: string[];
  answer: any;
  points?: number;
  explanation?: string;
  numeric?: boolean;
  tolerance?: number;
  imageUrl?: string | null;
}

// ===== CHẤM PHIẾU TRẮC NGHIỆM BẰNG CAMERA (OMR) =====

export interface PaperExamConfig {
  mcCount: number; // 0..40
  mcPoint: number; // Điểm mỗi câu TN
  tfCount: number; // 0..8
  tfPoint: number; // Điểm tối đa mỗi câu Đ/S
  tfPercents: [number, number, number, number]; // Mặc định [10, 25, 50, 100]
  essayMax: number; // Điểm tối đa tự luận (>= 0)
  essayStep: number; // Bước điểm tự luận (0.25 hoặc 0.5)
}

export interface PaperExam {
  id: string;
  title: string;
  classId: string;
  className?: string;
  createdBy: string;
  locked: boolean;
  config: PaperExamConfig;
  templateVersion: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface PaperCandidate {
  sbd: string; // 6 chữ số (vd "000001")
  studentId?: string;
  studentCode?: string;
  fullName: string;
  email?: string;
}

export type PaperTfSubChoice = "T" | "F" | "MULTI" | "AMBIGUOUS" | null;

export interface PaperAnswerKey {
  examCode: string; // 3 chữ số (vd "101")
  mc: string[]; // "A" | "B" | "C" | "D"
  tf: ("T" | "F")[][]; // Mảng [4] cho mỗi câu Đ/S
  updatedAt?: any;
}

export interface PaperReading {
  sbd: string | null;
  examCode: string | null;
  mc: (string | null)[];
  tf: PaperTfSubChoice[][];
  essay: string | null;
}

export interface PaperGradingResult {
  mcUnits: number;
  tfUnits: number;
  essayUnits: number;
  totalUnits: number;
  mcDetail: {
    q: number;
    answer: string | null;
    correct: string | null;
    earnedUnits: number;
  }[];
  tfDetail: {
    q: number;
    answers: PaperTfSubChoice[];
    correct: ("T" | "F")[];
    correctCount: number;
    earnedUnits: number;
  }[];
  flags: string[];
  canAutoSave: boolean;
}

export type PaperScanStatus = "final" | "needs_review" | "rejected";

export interface PaperScan {
  id: string;
  examId: string;
  uploadedBy: string;
  uploadedAt?: any;
  storagePath?: string;
  previewImageUrl?: string;
  reading: PaperReading;
  qr?: { e?: string; v?: string } | null;
  confidence: number;
  flags: string[];
  grading: PaperGradingResult;
  status: PaperScanStatus;
  error?: string;
  duplicateInfo?: {
    existingScore?: number;
    existingScanId?: string;
  } | null;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: any;
}

export interface PaperResult {
  sbd: string;
  studentId?: string | null;
  studentName?: string | null;
  examCode: string;
  mcUnits: number;
  tfUnits: number;
  essayUnits: number;
  totalUnits: number;
  totalScore: number;
  scanId: string;
  status: "final";
  gradedAt?: any;
  gradedBy: string;
  answersMc: (string | null)[];
  answersTf: PaperTfSubChoice[][];
  essayScoreRaw?: string | null;
}

export interface PaperAuditLog {
  id: string;
  action:
    | "review_confirm"
    | "review_overwrite"
    | "review_reject"
    | "regrade_all"
    | "lock_exam"
    | "unlock_exam";
  actorId: string;
  actorName: string;
  sbd?: string;
  scanId?: string;
  reason?: string;
  beforeTotalScore?: number | null;
  afterTotalScore?: number | null;
  createdAt?: any;
}
