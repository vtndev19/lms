import React, { useEffect, useState, Suspense, lazy } from "react";
import { useParams, useNavigate, Link } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { QuestionRenderer } from "../../components/QuestionRenderer";

const QuestionEditor = lazy(() =>
  import("../../components/QuestionEditor").then((m) => ({ default: m.QuestionEditor }))
);
const ImportDialog = lazy(() =>
  import("../../components/ImportDialog").then((m) => ({ default: m.ImportDialog }))
);
import {
  getExamById,
  getQuestionsByExamId,
  getAnswerKeysByExamId,
  saveQuestionItem,
  deleteQuestionItem,
  batchImportQuestions,
  distributeExamPoints,
  reorderExamQuestions,
  saveExamQuestionSet,
} from "../../lib/db";
import type { Exam, Question, AnswerKey, QuestionImportItem } from "../../lib/types";
import {
  ArrowLeft,
  Plus,
  Upload,
  Edit2,
  Trash2,
  HelpCircle,
  Award,
  Layers,
  Sparkles,
  Calculator,
  SlidersHorizontal,
  CheckCircle2,
  AlertCircle,
  X,
  Divide,
} from "lucide-react";

export default function TeacherExamQuestionsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [exam, setExam] = useState<Exam | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answerKeys, setAnswerKeys] = useState<Record<string, AnswerKey>>({});
  const [loading, setLoading] = useState(true);

  // Editor modal/toggle state
  const [editingQuestion, setEditingQuestion] = useState<
    (Partial<Question> & { answer?: any; explanation?: string }) | null
  >(null);
  const [showEditor, setShowEditor] = useState(false);

  // Drag & drop reorder state for questions
  const [dragReadyQuestionId, setDragReadyQuestionId] = useState<string | null>(null);
  const [draggingQuestionId, setDraggingQuestionId] = useState<string | null>(null);
  const [dragOverQuestionId, setDragOverQuestionId] = useState<string | null>(null);
  const [reorderingQuestions, setReorderingQuestions] = useState(false);
  const [savingAll, setSavingAll] = useState(false);

  // Import dialog state
  const [showImportDialog, setShowImportDialog] = useState(false);

  // Cài đặt thang điểm & chia đều
  const [showScoreModal, setShowScoreModal] = useState(false);
  const [targetTotalScore, setTargetTotalScore] = useState<number>(10);
  const [distributing, setDistributing] = useState(false);
  const [distributeSuccess, setDistributeSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (id) loadData(id);
  }, [id]);

  async function loadData(examId: string) {
    setLoading(true);
    try {
      const [eDoc, qList, kList] = await Promise.all([
        getExamById(examId),
        getQuestionsByExamId(examId),
        getAnswerKeysByExamId(examId),
      ]);
      setExam(eDoc);
      setQuestions(qList);
      setAnswerKeys(kList);
      if (eDoc?.totalPoints) {
        setTargetTotalScore(eDoc.totalPoints);
      }
    } catch (err) {
      console.error("Lỗi tải câu hỏi:", err);
    } finally {
      setLoading(false);
    }
  }

  const handleSaveQuestion = async (
    qData: Partial<Question>,
    answer: any,
    explanation: string,
    options?: { addAnother?: boolean }
  ): Promise<boolean> => {
    if (!id) return false;
    try {
      await saveQuestionItem(id, { ...editingQuestion, ...qData }, answer, explanation);
      if (options?.addAnother) {
        setEditingQuestion(null);
        setShowEditor(true);
      } else {
        setShowEditor(false);
        setEditingQuestion(null);
      }
      await loadData(id);
      return true;
    } catch (err: any) {
      alert("Lỗi lưu câu hỏi: " + err.message);
      return false;
    }
  };

  const handleOpenAddNextQuestion = () => {
    setEditingQuestion(null);
    setShowEditor(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveAllAndReturn = async () => {
    if (!id || savingAll) return;
    if (
      showEditor &&
      !confirm(
        "Bạn đang mở khung soạn câu hỏi. Lưu toàn bộ bộ câu hỏi đã thêm và trở về danh sách đề thi?"
      )
    ) {
      return;
    }
    setSavingAll(true);
    try {
      await saveExamQuestionSet(id, questions);
      navigate("/t/exams");
    } catch (err: any) {
      alert("Lỗi lưu bộ câu hỏi: " + (err?.message || "Vui lòng thử lại"));
      setSavingAll(false);
    }
  };

  const handleDropQuestion = async (targetQId: string) => {
    if (!id || !draggingQuestionId || draggingQuestionId === targetQId) return;
    const fromIdx = questions.findIndex((q) => q.id === draggingQuestionId);
    const toIdx = questions.findIndex((q) => q.id === targetQId);
    if (fromIdx < 0 || toIdx < 0) return;

    const prevQuestions = [...questions];
    const reordered = [...questions];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    const updatedWithOrder = reordered.map((q, index) => ({
      ...q,
      order: index + 1,
    }));

    setQuestions(updatedWithOrder);
    setReorderingQuestions(true);
    try {
      await reorderExamQuestions(
        id,
        updatedWithOrder.map((q) => q.id)
      );
    } catch (err: any) {
      setQuestions(prevQuestions);
      alert("Lỗi đổi thứ tự câu hỏi: " + (err?.message || "Vui lòng thử lại"));
    } finally {
      setReorderingQuestions(false);
    }
  };

  const handleDelete = async (qId: string) => {
    if (!id || !confirm("Bạn có chắc chắn muốn xóa câu hỏi này?")) return;
    try {
      await deleteQuestionItem(id, qId);
      await loadData(id);
    } catch (err: any) {
      alert("Lỗi xóa câu hỏi: " + err.message);
    }
  };

  const handleImportQuestions = async (
    importItems: QuestionImportItem[],
    mode: "append" | "replace"
  ) => {
    if (!id) return;
    try {
      await batchImportQuestions(id, importItems, mode);
      await loadData(id);
    } catch (err: any) {
      alert("Lỗi import câu hỏi: " + err.message);
    }
  };

  const handleDistributePoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    const scoreVal = Number(targetTotalScore);
    if (isNaN(scoreVal) || scoreVal <= 0) {
      alert("Vui lòng nhập tổng điểm hợp lệ (lớn hơn 0)!");
      return;
    }
    if (questions.length === 0) {
      alert("Đề thi chưa có câu hỏi nào để chia đều điểm!");
      return;
    }

    setDistributing(true);
    setDistributeSuccess(null);
    try {
      const res = await distributeExamPoints(id, scoreVal);
      setDistributeSuccess(
        `Đã chia đều thành công ${res.totalPoints} điểm cho ${res.updatedCount} câu hỏi! (Mỗi câu ~${res.pointsPerQuestion} điểm)`
      );
      await loadData(id);
      setTimeout(() => {
        setShowScoreModal(false);
        setDistributeSuccess(null);
      }, 1600);
    } catch (err: any) {
      alert("Lỗi phân bổ điểm: " + err.message);
    } finally {
      setDistributing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <ProtectedRoute allowedRole="teacher">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-gutter-lg">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md pb-gutter-md mb-gutter-md border-b border-light-outline-variant">
            <div>
              <Link
                to="/t/exams"
                className="inline-flex items-center gap-1.5 text-label-lg font-bold text-light-primary hover:underline mb-2"
              >
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                Quay lại danh sách đề
              </Link>
              <h1 className="font-headline text-display-lg font-bold text-light-on-surface tracking-tight flex items-center gap-2">
                <span className="material-symbols-outlined text-[24px] text-action-add">quiz</span>
                {exam?.title || "Quản lý câu hỏi"}
              </h1>
              <div className="flex items-center gap-4 text-xs font-sans font-bold text-light-on-surface-variant mt-1 tabular-nums">
                <span className="flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px] text-action-add">layers</span>
                  {questions.length} câu hỏi
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px] text-light-success">workspace_premium</span>
                  Tổng {exam?.totalPoints || 0} điểm
                </span>
              </div>
            </div>

            {/* Nút hành động */}
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              {questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTargetTotalScore(exam?.totalPoints || 10);
                    setShowScoreModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-light-warning hover:opacity-90 text-white font-bold text-xs transition-colors cursor-pointer"
                  title="Cài đặt tổng điểm và chia đều cho toàn bộ câu hỏi"
                >
                  <span className="material-symbols-outlined text-[16px]">calculate</span>
                  Cài đặt điểm &amp; Chia đều
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowImportDialog(true)}
                className="inline-flex items-center gap-1.5 h-8 px-3 bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-success hover:text-light-success font-bold text-xs transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px] text-light-success">upload_file</span>
                Import JSON / Excel
              </button>

              <button
                type="button"
                disabled={savingAll}
                onClick={handleSaveAllAndReturn}
                className="inline-flex items-center gap-1.5 h-8 px-3 bg-light-success hover:bg-light-success-hover text-light-on-success font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
                title="Lưu toàn bộ bộ câu hỏi và trở về danh sách đề thi"
              >
                <span className="material-symbols-outlined text-[16px]">save</span>
                <span>{savingAll ? "Đang lưu..." : "Lưu bộ câu hỏi & Trở về"}</span>
              </button>
            </div>
          </div>

          {/* Form Editor (khi bật) */}
          {showEditor && (
            <div className="mb-gutter-md">
              <Suspense
                fallback={
                  <div className="bg-light-surface-container-lowest p-8 border border-light-outline-variant text-center flex flex-col items-center justify-center gap-2">
                    <div className="w-6 h-6 border-2 border-light-primary border-t-transparent animate-spin" />
                    <span className="text-xs text-light-on-surface-variant font-medium">Đang tải trình soạn câu hỏi...</span>
                  </div>
                }
              >
                <QuestionEditor
                  key={editingQuestion?.id || "new"}
                  initialQuestion={editingQuestion || undefined}
                  onSave={handleSaveQuestion}
                  onCancel={() => {
                    setShowEditor(false);
                    setEditingQuestion(null);
                  }}
                />
              </Suspense>
            </div>
          )}

          {/* Danh sách câu hỏi */}
          {questions.length === 0 ? (
            <div className="bg-light-surface-container-lowest p-12 border border-light-outline-variant text-center space-y-4">
              <div className="w-14 h-14 bg-action-add-container text-on-action-add-container flex items-center justify-center mx-auto">
                <span className="material-symbols-outlined text-[28px]">quiz</span>
              </div>
              <div>
                <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                  Đề thi chưa có câu hỏi nào
                </h3>
              </div>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditor(true)}
                  className="px-5 py-2.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs cursor-pointer"
                >
                  Thêm câu hỏi ngay
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-gutter-md">
              {reorderingQuestions && (
                <div className="px-3 py-2 bg-action-add-container text-on-action-add-container text-xs font-bold flex items-center gap-2">
                  <div className="w-3.5 h-3.5 border-2 border-action-add border-t-transparent animate-spin" />
                  <span>Đang lưu thứ tự câu hỏi...</span>
                </div>
              )}

              {questions.map((q, idx) => {
                const key = answerKeys[q.id];
                const isDragging = draggingQuestionId === q.id;
                const isDragOver = dragOverQuestionId === q.id && draggingQuestionId !== q.id;

                return (
                  <div
                    key={q.id}
                    draggable={dragReadyQuestionId === q.id}
                    onDragStart={(e) => {
                      setDraggingQuestionId(q.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", q.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverQuestionId !== q.id) setDragOverQuestionId(q.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleDropQuestion(q.id);
                      setDraggingQuestionId(null);
                      setDragOverQuestionId(null);
                      setDragReadyQuestionId(null);
                    }}
                    onDragEnd={() => {
                      setDraggingQuestionId(null);
                      setDragOverQuestionId(null);
                      setDragReadyQuestionId(null);
                    }}
                    className={`relative group transition-all ${
                      isDragging
                        ? "opacity-50 ring-2 ring-action-add"
                        : isDragOver
                        ? "ring-2 ring-action-add"
                        : ""
                    }`}
                  >
                    <QuestionRenderer
                      index={idx}
                      question={q}
                      mode="preview"
                      correctAnswer={key?.correct}
                      explanation={key?.explanation}
                    />

                    {/* Quick Action buttons + Drag Handle */}
                    <div className="absolute top-3 right-3 flex items-center gap-1 bg-light-surface-container-lowest p-1 border border-light-outline-variant">
                      <button
                        type="button"
                        onMouseDown={() => setDragReadyQuestionId(q.id)}
                        onMouseUp={() => setDragReadyQuestionId(null)}
                        className="p-1.5 text-light-on-surface-variant hover:text-action-add hover:bg-light-surface transition-colors cursor-grab active:cursor-grabbing"
                        title="Kéo thả để đổi thứ tự câu hỏi"
                        aria-label={`Kéo thả câu hỏi ${idx + 1}`}
                      >
                        <span className="material-symbols-outlined text-[18px]">drag_indicator</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuestion({
                            ...q,
                            answer: key?.correct,
                            explanation: key?.explanation,
                          });
                          setShowEditor(true);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="p-1.5 text-light-on-surface-variant hover:text-action-add hover:bg-light-surface transition-colors cursor-pointer"
                        title="Chỉnh sửa câu hỏi này"
                      >
                        <span className="material-symbols-outlined text-[18px]">edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(q.id)}
                        className="p-1.5 text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container transition-colors cursor-pointer"
                        title="Xóa câu hỏi này"
                      >
                        <span className="material-symbols-outlined text-[18px]">delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Import Dialog */}
          {showImportDialog && (
            <Suspense
              fallback={
                <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center">
                  <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 p-6 flex items-center gap-3">
                    <div className="w-5 h-5 border-2 border-light-primary border-t-transparent animate-spin" />
                    <span className="text-xs text-light-on-surface font-bold">Đang tải hộp thoại Import...</span>
                  </div>
                </div>
              }
            >
              <ImportDialog
                isOpen={showImportDialog}
                onClose={() => setShowImportDialog(false)}
                onImport={handleImportQuestions}
                currentQuestionCount={questions.length}
              />
            </Suspense>
          )}

          {/* Modal Cài đặt Thang điểm & Chia đều cho toàn bộ câu hỏi */}
          {showScoreModal && (
            <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
              <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-lg p-gutter-lg">
                <div className="flex items-center justify-between pb-3 border-b border-light-outline-variant mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 bg-light-warning-container text-on-warning-container flex items-center justify-center">
                      <span className="material-symbols-outlined text-[20px]">calculate</span>
                    </div>
                    <div>
                      <h3 className="font-headline text-headline-sm font-bold text-light-on-surface leading-tight">
                        Cài đặt thang điểm &amp; Chia đều
                      </h3>
                      <p className="font-sans text-xs text-light-on-surface-variant tabular-nums">
                        Phân bổ điểm số cho toàn bộ {questions.length} câu hỏi
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScoreModal(false)}
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                {distributeSuccess && (
                  <div className="mb-4 p-3 bg-light-success-container text-on-success-container text-xs flex items-start gap-2 font-semibold">
                    <span className="material-symbols-outlined text-[18px] shrink-0">check_circle</span>
                    <span>{distributeSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleDistributePoints} className="space-y-4">
                  <div>
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Tổng điểm của toàn bộ đề thi:
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0.1"
                        max="1000"
                        step="0.1"
                        required
                        value={targetTotalScore}
                        onChange={(e) => setTargetTotalScore(parseFloat(e.target.value) || 0)}
                        placeholder="Ví dụ: 10"
                        className="w-full pl-3.5 pr-14 py-2 border border-light-outline-variant text-base font-mono font-bold text-light-on-surface focus:outline-none focus:border-light-primary bg-light-surface tabular-nums"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-light-on-surface-variant">
                        điểm
                      </span>
                    </div>

                    {/* Các nút chọn nhanh */}
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-xs text-light-on-surface-variant">Chọn nhanh:</span>
                      {[10, 20, 50, 100].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setTargetTotalScore(val)}
                          className={`px-2.5 py-1 border text-xs font-mono font-bold transition-colors cursor-pointer tabular-nums ${
                            targetTotalScore === val
                              ? "bg-slate-900 text-on-slate-900 border-slate-900"
                              : "bg-light-surface hover:bg-light-surface-container border-light-outline-variant text-light-on-surface"
                          }`}
                        >
                          {val}đ
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tóm tắt phân bổ điểm */}
                  <div className="p-4 bg-light-surface border border-light-outline-variant space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold text-light-on-surface">
                      <span>Tổng số câu hỏi</span>
                      <span className="font-sans font-bold tabular-nums">{questions.length} câu</span>
                    </div>

                    <div className="flex items-center justify-between text-light-on-surface">
                      <span>Điểm mỗi câu</span>
                      <span className="font-mono font-bold text-on-warning-container text-sm tabular-nums">
                        ~{questions.length > 0 ? (targetTotalScore / questions.length).toFixed(2) : 0} điểm/câu
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                    <button
                      type="button"
                      onClick={() => setShowScoreModal(false)}
                      className="px-4 py-2 border border-light-outline-variant text-xs font-bold text-light-on-surface-variant hover:bg-light-surface transition-colors cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={distributing || questions.length === 0}
                      className="inline-flex items-center gap-1.5 px-5 py-2 bg-light-warning hover:opacity-90 text-white font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">calculate</span>
                      {distributing ? "Đang chia điểm..." : `Chia đều cho ${questions.length} câu`}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
