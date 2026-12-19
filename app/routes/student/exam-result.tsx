import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { QuestionRenderer } from "../../components/QuestionRenderer";
import {
  getAttemptById,
  getExamById,
  getQuestionsByExamId,
  getAnswerKeysByExamId,
} from "../../lib/db";
import type { Attempt, Exam, Question, AnswerKey } from "../../lib/types";
import { formatDate } from "../../lib/utils";
import {
  Award,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Sparkles,
  Layers,
  RotateCcw,
} from "lucide-react";

export function isExamClosed(exam: Exam | null): boolean {
  if (!exam) return false;
  if (exam.status === "closed") return true;
  if (!exam.closeAt) return false;

  let closeTime = 0;
  if (typeof exam.closeAt === "string") {
    closeTime = new Date(exam.closeAt).getTime();
  } else if (typeof exam.closeAt?.toMillis === "function") {
    closeTime = exam.closeAt.toMillis();
  } else if (typeof exam.closeAt?.toDate === "function") {
    closeTime = exam.closeAt.toDate().getTime();
  } else if (exam.closeAt instanceof Date) {
    closeTime = exam.closeAt.getTime();
  } else if (typeof exam.closeAt?.seconds === "number") {
    closeTime = exam.closeAt.seconds * 1000;
  }

  return closeTime > 0 && Date.now() >= closeTime;
}

export function checkCanShowAnswers(exam: Exam | null): boolean {
  if (!exam) return false;
  if (exam.showAnswers === "never") return false;
  if (exam.showAnswers === "afterSubmit") return true;
  if (exam.showAnswers === "afterClose") {
    return isExamClosed(exam);
  }
  return false;
}

export default function ExamResultPage() {
  const { id } = useParams<{ id: string }>();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [exam, setExam] = useState<Exam | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answerKeys, setAnswerKeys] = useState<Record<string, AnswerKey>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id) loadData(id);
  }, [id]);

  async function loadData(attemptId: string) {
    setLoading(true);
    try {
      const att = await getAttemptById(attemptId);
      if (!att) return;
      setAttempt(att);

      const [eDoc, qList] = await Promise.all([
        getExamById(att.examId),
        getQuestionsByExamId(att.examId),
      ]);
      setExam(eDoc);

      // Đồng bộ thứ tự câu hỏi và phương án y hệt lúc làm bài nếu đề có cấu hình xáo trộn
      let processedQuestions = [...qList];
      if (eDoc?.shuffleQuestions && att.seed) {
        const { shuffleWithSeed } = await import("../../lib/utils.ts");
        processedQuestions = shuffleWithSeed(processedQuestions, att.seed);
      }
      if (eDoc?.shuffleOptions && att.seed) {
        const { shuffleWithSeed } = await import("../../lib/utils.ts");
        processedQuestions = processedQuestions.map((q, idx) => {
          if (["single", "multiple"].includes(q.type) && q.options.length > 0) {
            return {
              ...q,
              options: shuffleWithSeed(q.options, att.seed + idx),
            };
          }
          return q;
        });
      }
      setQuestions(processedQuestions);

      // Chỉ tải answerKeys từ Firestore nếu chính sách đề thi cho phép học sinh xem đáp án
      const allowAnswers = checkCanShowAnswers(eDoc);
      if (allowAnswers) {
        const kList = await getAnswerKeysByExamId(att.examId);
        setAnswerKeys(kList);
      } else {
        setAnswerKeys({});
      }

      // Bắn pháo hoa ăn mừng nếu điểm cao (>= 50%)
      if (att.score && att.maxScore && att.score / att.maxScore >= 0.5) {
        const { default: confetti } = await import("canvas-confetti");
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
        });
      }
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!attempt || !exam) {
    return (
      <div className="min-h-screen bg-light-surface flex flex-col items-center justify-center p-4 font-body">
        <p className="text-light-on-surface-variant mb-4">Không tìm thấy kết quả làm bài.</p>
        <Link to="/s" className="text-action-add font-bold text-sm hover:underline">
          Về trang chủ
        </Link>
      </div>
    );
  }

  const score = attempt.score ?? 0;
  const maxScore = attempt.maxScore ?? exam.totalPoints ?? 10;
  const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

  // Tính thời gian làm bài
  let durationStr = "—";
  if (attempt.startedAt && attempt.submittedAt) {
    const start = new Date(attempt.startedAt).getTime();
    const end = new Date(attempt.submittedAt).getTime();
    const mins = Math.round((end - start) / 60000);
    durationStr = `${mins} phút`;
  }

  const canShowAnswers = checkCanShowAnswers(exam);
  const isSubmitted = attempt.status === "submitted";

  return (
    <ProtectedRoute allowedRole="student">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-gutter-lg space-y-gutter-lg">
          <Link
            to="/s"
            className="inline-flex items-center gap-1.5 text-label-lg font-bold text-light-primary hover:underline"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            Quay lại danh sách bài tập
          </Link>

          {!isSubmitted && (
            <div className="bg-light-error-container border border-light-error p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md text-on-error-container">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px]">error</span>
                <span className="font-bold text-xs">
                  Bài làm này chưa được ghi nhận trạng thái đã nộp. Vui lòng quay lại phòng thi để hoàn tất nộp bài.
                </span>
              </div>
              <Link
                to={`/s/attempts/${attempt.id}`}
                className="px-4 py-2 bg-light-error text-light-on-error font-bold text-xs whitespace-nowrap text-center"
              >
                Quay lại nộp bài
              </Link>
            </div>
          )}

          {/* Banner Kết quả & Điểm số */}
          <div className="bg-[#1e3a5f] border border-[#1e3a5f] p-gutter-lg text-white text-center sm:text-left flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div className="space-y-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-bold ${
                  isSubmitted
                    ? "bg-light-success-container text-on-success-container"
                    : "bg-light-error-container text-on-error-container"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {isSubmitted ? "check_circle" : "schedule"}
                </span>
                {isSubmitted ? "Đã hoàn thành bài thi" : "Chưa hoàn tất nộp bài"}
              </span>
              <h1 className="font-headline text-headline-lg font-bold tracking-tight text-white">
                {exam.title}
              </h1>
              <p className="font-sans text-xs text-slate-300 flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-1 tabular-nums">
                <span>Lần làm thứ {attempt.attemptNo}</span>
                <span>•</span>
                <span>Thời gian làm: {durationStr}</span>
                <span>•</span>
                <span>Nộp lúc: {formatDate(attempt.submittedAt)}</span>
              </p>
            </div>

            {/* Score sharp box */}
            <div className="flex flex-col items-center justify-center p-gutter-md bg-slate-800 border border-slate-700 shrink-0 self-center sm:self-auto min-w-[160px]">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                Điểm đạt được
              </span>
              <div className="flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-display-lg font-bold text-white">{score}</span>
                <span className="text-body-md font-semibold text-slate-400">/ {maxScore}</span>
              </div>
              <span className="mt-2 px-2.5 py-0.5 bg-light-success text-light-on-success text-xs font-sans font-bold tabular-nums">
                {percentage}% số điểm
              </span>
            </div>
          </div>

          {/* Chi tiết từng câu hỏi */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant">
              <h2 className="font-headline text-headline-md font-bold text-light-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-action-add">fact_check</span>
                Chi tiết bài làm
              </h2>
              {!canShowAnswers && (
                <span className="text-xs font-bold text-on-warning-container bg-light-warning-container px-3 py-1">
                  {exam.showAnswers === "afterClose"
                    ? "Đáp án hiển thị sau khi đề thi đóng"
                    : "Không mở đáp án công khai"}
                </span>
              )}
            </div>

            <div className="space-y-4">
              {questions.map((q, idx) => {
                const detail = attempt.detail ? attempt.detail[q.id] : undefined;
                const studentAnswer = attempt.answers ? attempt.answers[q.id] : undefined;
                const key = canShowAnswers ? answerKeys[q.id] : undefined;

                return (
                  <QuestionRenderer
                    key={q.id}
                    index={idx}
                    question={q}
                    mode="review"
                    value={studentAnswer}
                    resultDetail={
                      detail
                        ? {
                            earned: detail.earned,
                            correct: canShowAnswers ? detail.correct || key?.correct : undefined,
                            explanation: canShowAnswers ? detail.explanation || key?.explanation : undefined,
                          }
                        : {
                            earned: 0,
                            correct: canShowAnswers ? key?.correct : undefined,
                            explanation: canShowAnswers ? key?.explanation : undefined,
                          }
                    }
                  />
                );
              })}
            </div>
          </div>

          {/* Bottom CTA */}
          <div className="text-center pt-4">
            <Link
              to="/s"
              className="inline-flex items-center gap-2 px-6 py-3 bg-light-primary hover:bg-light-primary-hover text-light-on-primary font-bold text-xs transition-colors"
            >
              Quay về trang chủ học sinh
            </Link>
          </div>
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
