import React, { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { QuestionRenderer } from "../../components/QuestionRenderer";
import { QuestionNav } from "../../components/QuestionNav";
import { Timer } from "../../components/Timer";
import {
  getAttemptById,
  getExamById,
  getQuestionsByExamId,
  saveAttemptDraftAnswers,
  submitExamAttemptSecurely,
} from "../../lib/db";
import { shuffleWithSeed } from "../../lib/utils";
import { useAuth } from "../../context/AuthContext";
import type { Attempt, Exam, Question } from "../../lib/types";

export default function TakeExamPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { userProfile } = useAuth();

  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [exam, setExam] = useState<Exam | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [flaggedIndices, setFlaggedIndices] = useState<Set<number>>(new Set());
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);
  const [autoSubmitCountdown, setAutoSubmitCountdown] = useState<number | null>(null);

  const saveTimeoutRef = useRef<any>(null);
  const answersRef = useRef<Record<string, any>>({});
  const submittedRef = useRef<boolean>(false);
  const inFlightSaveRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (id) loadData(id);
  }, [id]);

  useEffect(() => {
    if (autoSubmitCountdown === null) return;
    if (autoSubmitCountdown > 0) {
      const timer = setTimeout(() => {
        setAutoSubmitCountdown((prev) => (prev !== null ? prev - 1 : null));
      }, 1000);
      return () => clearTimeout(timer);
    } else {
      handleSubmit();
    }
  }, [autoSubmitCountdown]);

  async function loadData(attemptId: string) {
    setLoading(true);
    try {
      const att = await getAttemptById(attemptId);
      if (!att) {
        alert("Không tìm thấy lượt làm bài này!");
        navigate("/s");
        return;
      }

      if (att.status === "submitted") {
        navigate(`/s/attempts/${attemptId}/result`);
        return;
      }

      if (att.deadline) {
        let deadlineTime = 0;
        if (typeof att.deadline === "string" || typeof att.deadline === "number") {
          deadlineTime = new Date(att.deadline).getTime();
        } else if (typeof att.deadline?.toMillis === "function") {
          deadlineTime = att.deadline.toMillis();
        } else if (typeof att.deadline?.toDate === "function") {
          deadlineTime = att.deadline.toDate().getTime();
        } else if (att.deadline instanceof Date) {
          deadlineTime = att.deadline.getTime();
        } else if (typeof att.deadline?.seconds === "number") {
          deadlineTime = att.deadline.seconds * 1000;
        }

        if (deadlineTime > 0 && Date.now() >= deadlineTime) {
          submittedRef.current = true;
          try {
            const finalized = await submitExamAttemptSecurely(att.id, att.answers || {}, {
              name: att.studentName || userProfile?.name || "Học sinh",
              email: att.studentEmail || userProfile?.email || "",
              studentCode: att.studentCode || userProfile?.studentCode || "",
            });
            if (finalized.status === "submitted") {
              navigate(`/s/attempts/${attemptId}/result`);
              return;
            }
          } catch (e: any) {
            console.error("Lỗi tự động nộp bài khi quá hạn deadline:", e);
            alert("Hết thời gian làm bài nhưng hệ thống chưa nộp được bài: " + (e?.message || "Vui lòng kiểm tra kết nối mạng và thử lại."));
          }
          submittedRef.current = false;
        }
      }

      setAttempt(att);
      const initialAnswers = att.answers || {};
      answersRef.current = initialAnswers;
      setAnswers(initialAnswers);

      const [eDoc, qList] = await Promise.all([
        getExamById(att.examId),
        getQuestionsByExamId(att.examId),
      ]);

      const studentClassIds = userProfile?.classIds || [];
      const hasClassAccess =
        Boolean(eDoc) &&
        Array.isArray(eDoc?.classIds) &&
        eDoc!.classIds.length > 0 &&
        eDoc!.classIds.some((cid) => studentClassIds.includes(cid));

      if (!hasClassAccess) {
        alert("Bạn không có quyền truy cập đề thi của lớp này!");
        navigate("/s");
        return;
      }

      setExam(eDoc);

      let processedQuestions = [...qList];
      if (eDoc?.shuffleQuestions && att.seed) {
        processedQuestions = shuffleWithSeed(processedQuestions, att.seed);
      }

      if (eDoc?.shuffleOptions && att.seed) {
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
    } catch (err) {
      console.error("Lỗi nạp bài thi:", err);
    } finally {
      setLoading(false);
    }
  }

  const triggerAutoSave = (newAnswers: Record<string, any>) => {
    if (!attempt || submittedRef.current) return;
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    saveTimeoutRef.current = setTimeout(() => {
      saveTimeoutRef.current = null;
      if (submittedRef.current) return;
      const savePromise = saveAttemptDraftAnswers(attempt.id, newAnswers)
        .catch((err) => {
          console.warn("Lỗi tự lưu nháp:", err);
        })
        .finally(() => {
          if (inFlightSaveRef.current === savePromise) {
            inFlightSaveRef.current = null;
          }
        });
      inFlightSaveRef.current = savePromise;
    }, 1500);
  };

  const handleAnswerChange = (qId: string, val: any) => {
    if (submittedRef.current) return;
    const updated = { ...answersRef.current, [qId]: val };
    answersRef.current = updated;
    setAnswers(updated);
    triggerAutoSave(updated);
  };

  const handleToggleFlag = (index: number) => {
    const next = new Set(flaggedIndices);
    if (next.has(index)) {
      next.delete(index);
    } else {
      next.add(index);
    }
    setFlaggedIndices(next);
  };

  const handleSubmit = async () => {
    if (!attempt || !exam || submitting || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    if (inFlightSaveRef.current) {
      await inFlightSaveRef.current.catch(() => {});
    }

    try {
      const submitted = await submitExamAttemptSecurely(attempt.id, answersRef.current, {
        name: attempt.studentName || userProfile?.name || "Học sinh",
        email: attempt.studentEmail || userProfile?.email || "",
        studentCode: attempt.studentCode || userProfile?.studentCode || "",
      });

      if (submitted.status !== "submitted") {
        throw new Error("Không thể xác nhận trạng thái đã nộp bài.");
      }

      navigate(`/s/attempts/${attempt.id}/result`);
    } catch (err: any) {
      submittedRef.current = false;
      alert("Lỗi nộp bài: " + (err.message || "Vui lòng thử lại"));
      setSubmitting(false);
    }
  };

  const handleTimeExpire = () => {
    if (submitting || autoSubmitCountdown !== null) return;
    setAutoSubmitCountdown(3);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center">
        <div className="flex flex-col items-center gap-gutter-sm">
          <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin" />
          <p className="font-label text-label-md text-light-on-surface-variant">
            Đang chuẩn bị đề thi...
          </p>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const questionIds = questions.map((q) => q.id);
  const total = questions.length;

  const answeredCount = questionIds.filter((qId) => {
    const val = answers[qId];
    if (val === undefined || val === null || val === "") return false;
    if (Array.isArray(val) && val.length === 0) return false;
    if (typeof val === "object" && !Array.isArray(val)) {
      return Object.values(val).some((v) => v !== null && v !== undefined);
    }
    return true;
  }).length;

  const progressPct = total > 0 ? Math.round((answeredCount / total) * 100) : 0;

  return (
    <ProtectedRoute allowedRole="student">
      <div className="min-h-screen bg-light-surface text-light-on-surface font-body flex flex-col select-none">
        {/* Sticky Exam Header */}
        <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
          <div className="max-w-7xl mx-auto h-16 px-gutter-md md:px-gutter-lg flex items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <button
                type="button"
                aria-label="Rời khỏi"
                onClick={() => {
                  if (confirm("Bạn có chắc muốn tạm dừng? Tiến trình của bạn đã được tự động lưu nháp.")) {
                    navigate(`/s/exams/${exam?.id}`);
                  }
                }}
                className="w-9 h-9 border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low flex items-center justify-center rounded-none shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  arrow_back
                </span>
              </button>
              <div className="flex flex-col min-w-0">
                <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
                  {exam?.title}
                </h1>
                <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
                  Đã trả lời: {answeredCount} / {total}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-gutter-sm shrink-0">
              <Timer deadline={attempt?.deadline} onExpire={handleTimeExpire} />

              <button
                type="button"
                aria-label="Bảng câu hỏi"
                onClick={() => setShowMobileNav(true)}
                className="lg:hidden w-9 h-9 border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface flex items-center justify-center rounded-none cursor-pointer"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  grid_view
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowConfirmSubmit(true)}
                className="px-gutter-md py-gutter-sm bg-light-success text-light-on-success border border-light-success hover:opacity-90 font-label text-label-lg rounded-none inline-flex items-center gap-gutter-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  send
                </span>
                <span>Nộp bài</span>
              </button>
            </div>
          </div>

          <div className="w-full h-1 bg-light-surface-container rounded-none">
            <div
              className="h-1 bg-light-success rounded-none transition-colors duration-state-change"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </header>

        {/* Main 2-Column Layout */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-gutter-lg grid grid-cols-1 lg:grid-cols-4 gap-gutter-lg items-start">
          {/* Left 3/4 */}
          <section className="lg:col-span-3 flex flex-col gap-gutter-md">
            {currentQuestion ? (
              <>
                <QuestionRenderer
                  index={currentIndex}
                  question={currentQuestion}
                  mode="answering"
                  value={answers[currentQuestion.id]}
                  onChange={(val) => handleAnswerChange(currentQuestion.id, val)}
                  isFlagged={flaggedIndices.has(currentIndex)}
                  onToggleFlag={() => handleToggleFlag(currentIndex)}
                />

                <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md flex items-center justify-between gap-gutter-md">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex(currentIndex - 1)}
                    className="px-gutter-md py-gutter-sm border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-lg inline-flex items-center gap-gutter-xs rounded-none disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      chevron_left
                    </span>
                    <span>Câu trước</span>
                  </button>

                  <span className="font-label text-label-lg text-light-on-surface tabular-nums">
                    Câu {currentIndex + 1} / {total}
                  </span>

                  {currentIndex < total - 1 ? (
                    <button
                      type="button"
                      onClick={() => setCurrentIndex(currentIndex + 1)}
                      className="px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 font-label text-label-lg inline-flex items-center gap-gutter-xs rounded-none cursor-pointer"
                    >
                      <span>Câu tiếp</span>
                      <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                        chevron_right
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowConfirmSubmit(true)}
                      className="px-gutter-md py-gutter-sm bg-light-success text-light-on-success border border-light-success hover:opacity-90 font-label text-label-lg inline-flex items-center gap-gutter-xs rounded-none cursor-pointer"
                    >
                      <span>Hoàn thành</span>
                      <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                        check
                      </span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="p-gutter-xl text-center bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-md text-light-on-surface-variant rounded-none">
                Không tìm thấy câu hỏi
              </div>
            )}
          </section>

          {/* Right 1/4: Sticky QuestionNav */}
          <aside className="hidden lg:block lg:col-span-1 sticky top-20">
            <QuestionNav
              total={total}
              currentIndex={currentIndex}
              answers={answers}
              questionIds={questionIds}
              flaggedIndices={flaggedIndices}
              onSelect={(idx) => setCurrentIndex(idx)}
              onToggleFlag={handleToggleFlag}
            />
          </aside>
        </main>

        {/* Mobile Drawer */}
        {showMobileNav && (
          <div className="fixed inset-0 z-40 bg-slate-900/40 flex justify-end lg:hidden">
            <div className="w-80 max-w-full bg-light-surface-container-lowest shadow-sm border-l border-slate-200 h-full p-gutter-md flex flex-col gap-gutter-md overflow-y-auto">
              <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Danh sách câu hỏi
                </h2>
                <button
                  type="button"
                  aria-label="Đóng"
                  onClick={() => setShowMobileNav(false)}
                  className="w-8 h-8 hover:bg-light-surface-container-low flex items-center justify-center rounded-none cursor-pointer"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
              <QuestionNav
                hideHeader
                total={total}
                currentIndex={currentIndex}
                answers={answers}
                questionIds={questionIds}
                flaggedIndices={flaggedIndices}
                onSelect={(idx) => {
                  setCurrentIndex(idx);
                  setShowMobileNav(false);
                }}
                onToggleFlag={handleToggleFlag}
              />
            </div>
          </div>
        )}

        {/* Submit Confirmation Modal */}
        {showConfirmSubmit && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-gutter-md">
            <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-md rounded-none flex flex-col">
              <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Xác nhận nộp bài
                </h2>
                <button
                  type="button"
                  aria-label="Đóng"
                  onClick={() => setShowConfirmSubmit(false)}
                  className="w-8 h-8 hover:bg-light-surface-container-low flex items-center justify-center rounded-none cursor-pointer"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
              <div className="p-gutter-lg grid grid-cols-2 gap-gutter-md">
                <div className="p-gutter-md bg-light-success-container rounded-none flex flex-col">
                  <span className="font-label text-label-sm text-light-on-success-container">
                    Đã trả lời
                  </span>
                  <span className="font-headline text-headline-lg text-light-on-success-container tabular-nums">
                    {answeredCount} / {total}
                  </span>
                </div>
                <div className="p-gutter-md bg-light-warning-container rounded-none flex flex-col">
                  <span className="font-label text-label-sm text-light-on-warning-container">
                    Chưa chọn
                  </span>
                  <span className="font-headline text-headline-lg text-light-on-warning-container tabular-nums">
                    {total - answeredCount}
                  </span>
                </div>
              </div>
              <div className="px-gutter-lg py-gutter-md border-t border-light-outline-variant flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setShowConfirmSubmit(false)}
                  className="px-gutter-md py-gutter-sm border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md rounded-none cursor-pointer"
                >
                  Tiếp tục làm bài
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSubmit}
                  className="px-gutter-md py-gutter-sm bg-light-success text-light-on-success font-label text-label-md rounded-none disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Đang chấm điểm..." : "Nộp bài ngay"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Countdown submit modal */}
        {autoSubmitCountdown !== null && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-gutter-md">
            <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-md p-gutter-xl text-center flex flex-col items-center gap-gutter-md rounded-none">
              <span className="material-symbols-outlined text-display-lg text-light-error" aria-hidden="true">
                timer_off
              </span>
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  Hết thời gian làm bài
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Đang tự động nộp bài...
                </p>
              </div>
              <span className="w-14 h-14 bg-light-error-container text-light-on-error-container font-headline text-headline-lg flex items-center justify-center tabular-nums rounded-none">
                {autoSubmitCountdown}
              </span>
              <div className="w-full bg-light-surface-container h-1 rounded-none">
                <div
                  className="bg-light-error h-1 transition-all duration-1000"
                  style={{ width: `${((3 - autoSubmitCountdown) / 3) * 100}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </ProtectedRoute>
  );
}
