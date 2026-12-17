import React, { useEffect, useState, Suspense, lazy } from "react";
import { useParams, Link } from "react-router";
import { Navbar } from "../../components/Navbar";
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
  const [exam, setExam] = useState<Exam | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answerKeys, setAnswerKeys] = useState<Record<string, AnswerKey>>({});
  const [loading, setLoading] = useState(true);

  // Editor modal/toggle state
  const [editingQuestion, setEditingQuestion] = useState<
    (Partial<Question> & { answer?: any; explanation?: string }) | null
  >(null);
  const [showEditor, setShowEditor] = useState(false);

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
    explanation: string
  ) => {
    if (!id) return;
    try {
      await saveQuestionItem(id, { ...editingQuestion, ...qData }, answer, explanation);
      setShowEditor(false);
      setEditingQuestion(null);
      await loadData(id);
    } catch (err: any) {
      alert("Lỗi lưu câu hỏi: " + err.message);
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <ProtectedRoute allowedRole="teacher">
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Navbar />

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <Link
                to="/t/exams"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors mb-2"
              >
                <ArrowLeft className="w-4 h-4" /> Quay lại danh sách đề
              </Link>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
                <HelpCircle className="w-6 h-6 text-indigo-600" />
                {exam?.title || "Quản lý câu hỏi"}
              </h1>
              <div className="flex items-center gap-4 text-xs font-semibold text-slate-500 mt-1">
                <span className="flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-indigo-500" />
                  {questions.length} câu hỏi
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-emerald-500" />
                  Tổng {exam?.totalPoints || 0} điểm
                </span>
              </div>
            </div>

            {/* Nút hành động */}
            <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
              {questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTargetTotalScore(exam?.totalPoints || 10);
                    setShowScoreModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-md shadow-amber-200 transition-all cursor-pointer"
                  title="Cài đặt tổng điểm và chia đều cho toàn bộ câu hỏi"
                >
                  <Calculator className="w-4 h-4" /> Cài đặt điểm & Chia đều
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowImportDialog(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white border border-slate-200 hover:border-emerald-500 hover:text-emerald-700 font-bold text-xs shadow-xs transition-all cursor-pointer"
              >
                <Upload className="w-4 h-4 text-emerald-600" /> Import JSON / Excel
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingQuestion(null);
                  setShowEditor(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-200 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Thêm câu hỏi thủ công
              </button>
            </div>
          </div>

          {/* Banner Tóm tắt Điểm số & Cơ chế chia điểm từng ý */}
          {questions.length > 0 && (
            <div className="mb-6 p-4.5 rounded-3xl bg-gradient-to-r from-amber-50/90 via-indigo-50/70 to-emerald-50/90 border border-amber-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-700 border border-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="font-bold text-sm text-slate-900">
                      Thang điểm đề thi: <span className="text-amber-700 font-black">{exam?.totalPoints || 0} điểm</span>
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="text-xs font-semibold text-slate-600">
                      {questions.length} câu hỏi
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-bold">
                      ~{(questions.length ? ((exam?.totalPoints || 0) / questions.length).toFixed(2) : 0)} điểm/câu
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong className="text-slate-700">Quy tắc chấm điểm tự động:</strong> Câu <span className="font-semibold text-indigo-700">Chọn nhiều</span> và <span className="font-semibold text-emerald-700">Đúng / Sai</span> được chia nhỏ điểm cho từng ý (học sinh làm đúng ý nào nhận điểm ý đó).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setTargetTotalScore(exam?.totalPoints || 10);
                  setShowScoreModal(true);
                }}
                className="self-start md:self-auto shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-amber-300 text-amber-900 font-bold text-xs shadow-xs transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600" /> Chia đều lại điểm
              </button>
            </div>
          )}

          {/* Form Editor (khi bật) */}
          {showEditor && (
            <Suspense
              fallback={
                <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center flex flex-col items-center justify-center gap-2">
                  <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs text-slate-500 font-medium">Đang tải trình soạn câu hỏi...</span>
                </div>
              }
            >
              <QuestionEditor
                initialQuestion={editingQuestion || undefined}
                onSave={handleSaveQuestion}
                onCancel={() => {
                  setShowEditor(false);
                  setEditingQuestion(null);
                }}
              />
            </Suspense>
          )}

          {/* Danh sách câu hỏi */}
          {questions.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 border border-slate-200 text-center space-y-4">
              <div className="w-16 h-16 rounded-3xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <HelpCircle className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-base">Đề thi chưa có câu hỏi nào</h3>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                  Bạn có thể thêm từng câu hỏi thủ công hoặc import hàng loạt từ file Excel/JSON.
                </p>
              </div>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditor(true)}
                  className="px-5 py-2.5 rounded-2xl bg-indigo-600 text-white font-bold text-xs shadow-md shadow-indigo-200"
                >
                  Thêm câu hỏi ngay
                </button>
                <button
                  type="button"
                  onClick={() => setShowImportDialog(true)}
                  className="px-5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
                >
                  Import từ Excel
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {questions.map((q, idx) => {
                const key = answerKeys[q.id];
                return (
                  <div key={q.id} className="relative group">
                    <QuestionRenderer
                      index={idx}
                      question={q}
                      mode="preview"
                      correctAnswer={key?.correct}
                      explanation={key?.explanation}
                    />

                    {/* Quick Action buttons */}
                    <div className="absolute top-4 right-4 flex items-center gap-1.5 opacity-90 sm:opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 backdrop-blur-xs p-1 rounded-xl shadow-xs border border-slate-200">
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
                        className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                        title="Chỉnh sửa câu hỏi này"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(q.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Xóa câu hỏi này"
                      >
                        <Trash2 className="w-4 h-4" />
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
                <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center">
                  <div className="bg-white rounded-2xl p-6 shadow-xl flex items-center gap-3">
                    <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs text-slate-700 font-bold">Đang tải hộp thoại Import...</span>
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
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-700 border border-amber-300 flex items-center justify-center">
                      <Calculator className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base leading-tight">Cài đặt thang điểm & Chia đều</h3>
                      <p className="text-[11px] text-slate-400">Phân bổ điểm số cho toàn bộ {questions.length} câu hỏi</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScoreModal(false)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {distributeSuccess && (
                  <div className="mb-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{distributeSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleDistributePoints} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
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
                        className="w-full pl-3.5 pr-14 py-2.5 rounded-xl border border-slate-300 text-base font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 bg-white"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        điểm
                      </span>
                    </div>

                    {/* Các nút chọn nhanh */}
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-[11px] text-slate-400">Chọn nhanh:</span>
                      {[10, 20, 50, 100].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setTargetTotalScore(val)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            targetTotalScore === val
                              ? "bg-amber-600 text-white shadow-xs"
                              : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                          }`}
                        >
                          {val}đ
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Bảng mô phỏng phân bổ điểm */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 font-semibold text-slate-700">
                      <span>Tổng số câu hỏi:</span>
                      <span className="font-bold text-slate-900">{questions.length} câu</span>
                    </div>

                    <div className="flex items-center justify-between text-slate-700">
                      <span>Điểm bình quân mỗi câu:</span>
                      <span className="font-black text-amber-700 text-sm">
                        ~{questions.length > 0 ? (targetTotalScore / questions.length).toFixed(2) : 0} điểm/câu
                      </span>
                    </div>

                    <div className="pt-1 space-y-1.5 text-[11px] text-slate-600">
                      <div className="flex items-start gap-1.5">
                        <span className="text-emerald-600 font-bold">•</span>
                        <span>
                          <strong>Câu Đúng / Sai:</strong> Tự động chia nhỏ cho từng ý. Với câu 4 ý, mỗi ý đúng nhận ~
                          <strong className="text-emerald-700">
                            {questions.length > 0 ? ((targetTotalScore / questions.length) / 4).toFixed(3) : 0} điểm
                          </strong>.
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="text-indigo-600 font-bold">•</span>
                        <span>
                          <strong>Câu Chọn nhiều:</strong> Điểm của câu tự động chia đều theo số đáp án đúng của từng câu hỏi.
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="text-slate-400 font-bold">•</span>
                        <span>
                          <strong>Câu Trắc nghiệm 1 đáp án & Điền ngắn:</strong> Nhận trọn vẹn điểm của câu khi trả lời đúng.
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowScoreModal(false)}
                      className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={distributing || questions.length === 0}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-md shadow-amber-200 transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <Calculator className="w-4 h-4" />
                      {distributing ? "Đang chia điểm..." : `Chia đều cho ${questions.length} câu`}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </main>
      </div>
    </ProtectedRoute>
  );
}
