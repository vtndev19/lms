import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { LottieLoading } from "../../components/LottieLoading";
import { useAuth } from "../../context/AuthContext";
import { getClasses } from "../../lib/db";
import {
  createPaperExam,
  deletePaperExam,
  formatOmrUnits,
  getDefaultPaperConfig,
  getPaperExams,
  validatePaperExamConfig,
} from "../../lib/omrDb";
import type { ClassRoom, PaperExam, PaperExamConfig } from "../../lib/types";
import {
  Lock,
  LockOpen,
  Plus,
  ScanLine,
  Trash2,
  X,
  ArrowRight,
  FileSpreadsheet,
} from "lucide-react";

export default function TeacherOmrListPage() {
  const { userProfile } = useAuth();
  const navigate = useNavigate();

  const [exams, setExams] = useState<PaperExam[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterClassId, setFilterClassId] = useState<string>("all");

  // Modal tạo bài kiểm tra giấy mới
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [classId, setClassId] = useState("");
  const [cfg, setCfg] = useState<PaperExamConfig>(getDefaultPaperConfig());
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (userProfile?.uid) {
      loadAll();
    }
  }, [userProfile?.uid]);

  async function loadAll() {
    if (!userProfile?.uid) return;
    setLoading(true);
    try {
      const [examList, classList] = await Promise.all([
        getPaperExams(userProfile.uid),
        getClasses(userProfile.uid),
      ]);
      setExams(examList);
      setClasses(classList);
      if (classList.length > 0 && !classId) {
        setClassId(classList[0].id);
      }
    } catch (err: any) {
      setToast({ type: "error", text: err?.message || "Không tải được danh sách bài OMR." });
    } finally {
      setLoading(false);
    }
  }

  const configCheck = useMemo(() => validatePaperExamConfig(cfg), [cfg]);

  const filteredExams = useMemo(() => {
    if (filterClassId === "all") return exams;
    return exams.filter((e) => e.classId === filterClassId);
  }, [exams, filterClassId]);

  const handleOpenCreate = () => {
    setTitle("");
    setCfg(getDefaultPaperConfig());
    setFormError("");
    if (classes.length > 0 && !classId) {
      setClassId(classes[0].id);
    }
    setShowCreate(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile?.uid) return;
    if (!title.trim()) {
      setFormError("Vui lòng nhập tên bài kiểm tra.");
      return;
    }
    if (!classId) {
      setFormError("Vui lòng chọn lớp học phần.");
      return;
    }
    if (!configCheck.ok) {
      setFormError(configCheck.error);
      return;
    }

    setCreating(true);
    setFormError("");
    try {
      const selectedClass = classes.find((c) => c.id === classId);
      const id = await createPaperExam({
        title: title.trim(),
        classId,
        className: selectedClass?.name || "",
        createdBy: userProfile.uid,
        config: cfg,
      });
      setShowCreate(false);
      navigate(`/t/omr/${id}`);
    } catch (err: any) {
      setFormError(err?.message || "Không thể tạo bài kiểm tra giấy.");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (exam: PaperExam) => {
    if (!confirm(`Xóa bài "${exam.title}" và toàn bộ phiếu đã quét?`)) return;
    try {
      await deletePaperExam(exam.id);
      setExams((prev) => prev.filter((item) => item.id !== exam.id));
      setToast({ type: "success", text: "Đã xóa bài kiểm tra giấy." });
    } catch (err: any) {
      setToast({ type: "error", text: err?.message || "Không thể xóa bài." });
    }
  };

  return (
    <ProtectedRoute allowedRole="teacher">
      <AppShell>
        <div className="min-h-screen bg-slate-100 text-slate-900">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-5">
            {/* Header */}
            <div className="bg-white border border-slate-300 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-none">
              <div>
                <h1 className="text-base sm:text-lg font-bold text-slate-900">Chấm phiếu camera</h1>
                <p className="text-xs text-slate-600 mt-0.5">Mẫu TNTL-A4-V1 • Thang 10</p>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                <select
                  aria-label="Lọc theo lớp"
                  value={filterClassId}
                  onChange={(e) => setFilterClassId(e.target.value)}
                  className="h-9 px-3 bg-white border border-slate-300 text-sm text-slate-900 rounded-none focus:outline-none focus:border-slate-700 w-full sm:w-auto"
                >
                  <option value="all">Tất cả lớp</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="h-9 px-4 bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 rounded-none cursor-pointer w-full sm:w-auto"
                >
                  <Plus className="w-4 h-4" />
                  Tạo bài chấm phiếu
                </button>
              </div>
            </div>

            {toast && (
              <div
                className={`border px-4 py-2.5 text-sm flex items-center justify-between rounded-none ${
                  toast.type === "success"
                    ? "bg-[#DCFCE7] border-green-700 text-[#14532D]"
                    : "bg-[#FEE2E2] border-red-700 text-[#7F1D1D]"
                }`}
              >
                <span>{toast.text}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="p-1 cursor-pointer"
                  aria-label="Đóng thông báo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Danh sách bài kiểm tra giấy */}
            {loading ? (
              <div className="bg-white border border-slate-300 p-8 flex justify-center rounded-none">
                <LottieLoading size="md" label="Đang tải danh sách..." />
              </div>
            ) : filteredExams.length === 0 ? (
              <div className="bg-white border border-slate-300 p-8 text-center space-y-3 rounded-none">
                <ScanLine className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-sm font-medium text-slate-900">Chưa có bài chấm phiếu nào</p>
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="h-9 px-4 bg-[#1D4ED8] text-white text-sm font-medium inline-flex items-center gap-1.5 rounded-none cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Tạo bài mới
                </button>
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden space-y-3">
                  {filteredExams.map((exam) => (
                    <div
                      key={exam.id}
                      className="bg-white border border-slate-300 p-3.5 space-y-2.5 rounded-none"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            to={`/t/omr/${exam.id}`}
                            className="text-sm font-bold text-slate-900 hover:underline block break-words"
                          >
                            {exam.title}
                          </Link>
                          <div className="text-xs text-slate-600 mt-0.5">
                            {exam.className || exam.classId}
                          </div>
                        </div>
                        {exam.locked ? (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-[#DCFCE7] text-[#14532D] rounded-none">
                            <Lock className="w-3.5 h-3.5" />
                            Đã chốt
                          </span>
                        ) : (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-[#DBEAFE] text-[#1E3A8A] rounded-none">
                            <LockOpen className="w-3.5 h-3.5" />
                            Đang chấm
                          </span>
                        )}
                      </div>
                      <div className="font-mono tabular-nums text-xs text-slate-900 bg-slate-100 border border-slate-300 px-2.5 py-1.5">
                        {exam.config.mcCount} TN • {exam.config.tfCount} Đ/S • {exam.config.essayMax}đ TL
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <Link
                          to={`/t/omr/${exam.id}`}
                          className="flex-1 h-9 px-3 bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 rounded-none"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          Quản lý &amp; Quét
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDelete(exam)}
                          aria-label="Xóa bài"
                          className="h-9 px-3 bg-[#DC2626] text-white text-xs font-medium inline-flex items-center justify-center rounded-none cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block bg-white border border-slate-300 overflow-x-auto rounded-none">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-200 border-b border-slate-300 text-xs font-semibold text-slate-900 uppercase">
                        <th className="py-2.5 px-4">Tên bài kiểm tra</th>
                        <th className="py-2.5 px-4">Lớp</th>
                        <th className="py-2.5 px-4">Cấu trúc (TN / ĐS / TL)</th>
                        <th className="py-2.5 px-4">Trạng thái</th>
                        <th className="py-2.5 px-4 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-300 text-sm">
                      {filteredExams.map((exam) => (
                        <tr key={exam.id} className="hover:bg-slate-100">
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            <Link to={`/t/omr/${exam.id}`} className="hover:underline">
                              {exam.title}
                            </Link>
                          </td>
                          <td className="py-3 px-4 text-slate-600">{exam.className || exam.classId}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-900">
                            {exam.config.mcCount} TN • {exam.config.tfCount} Đ/S • {exam.config.essayMax}đ TL
                          </td>
                          <td className="py-3 px-4">
                            {exam.locked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-[#DCFCE7] text-[#14532D] rounded-none">
                                <Lock className="w-3.5 h-3.5" />
                                Đã chốt điểm
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-[#DBEAFE] text-[#1E3A8A] rounded-none">
                                <LockOpen className="w-3.5 h-3.5" />
                                Đang chấm
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <Link
                                to={`/t/omr/${exam.id}`}
                                className="h-8 px-3 bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1 rounded-none"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                Quản lý &amp; Quét
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleDelete(exam)}
                                aria-label="Xóa bài"
                                className="h-8 px-2.5 bg-[#DC2626] text-white text-xs font-medium inline-flex items-center gap-1 rounded-none cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Modal Tạo bài chấm phiếu */}
        {showCreate && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white border border-slate-300 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-none">
              <div className="px-4 py-3 bg-slate-200 border-b border-slate-300 flex items-center justify-between sticky top-0">
                <h2 className="text-sm font-bold text-slate-900">Tạo bài chấm phiếu OMR</h2>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreate} className="p-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-900 mb-1">
                    Tên bài kiểm tra
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Kiểm tra giữa kỳ"
                    className="w-full h-9 px-3 border border-slate-300 bg-white text-sm text-slate-900 rounded-none focus:outline-none focus:border-slate-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-900 mb-1">
                    Lớp học phần
                  </label>
                  <select
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 bg-white text-sm text-slate-900 rounded-none focus:outline-none focus:border-slate-700"
                  >
                    <option value="">Chọn lớp</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-900 mb-1">
                      Số câu nhiều lựa chọn (0–40)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={cfg.mcCount}
                      onChange={(e) =>
                        setCfg((p) => ({ ...p, mcCount: Number(e.target.value) || 0 }))
                      }
                      className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-900 mb-1">
                      Điểm mỗi câu TN
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      value={cfg.mcPoint}
                      onChange={(e) =>
                        setCfg((p) => ({ ...p, mcPoint: Number(e.target.value) || 0 }))
                      }
                      className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-900 mb-1">
                      Số câu Đúng/Sai (0–8)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={8}
                      value={cfg.tfCount}
                      onChange={(e) =>
                        setCfg((p) => ({ ...p, tfCount: Number(e.target.value) || 0 }))
                      }
                      className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-900 mb-1">
                      Điểm tối đa mỗi câu Đ/S
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      value={cfg.tfPoint}
                      onChange={(e) =>
                        setCfg((p) => ({ ...p, tfPoint: Number(e.target.value) || 0 }))
                      }
                      className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-900 mb-1">
                      Điểm tối đa Tự luận
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      max={10}
                      value={cfg.essayMax}
                      onChange={(e) =>
                        setCfg((p) => ({ ...p, essayMax: Number(e.target.value) || 0 }))
                      }
                      className="w-full h-9 px-3 border border-slate-300 bg-white font-mono tabular-nums text-sm rounded-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-900 mb-1">
                      Bước điểm Tự luận
                    </label>
                    <select
                      value={cfg.essayStep}
                      onChange={(e) =>
                        setCfg((p) => ({ ...p, essayStep: Number(e.target.value) }))
                      }
                      className="w-full h-9 px-3 border border-slate-300 bg-white font-mono text-sm rounded-none"
                    >
                      <option value={0.25}>0.25</option>
                      <option value={0.5}>0.50</option>
                    </select>
                  </div>
                </div>

                <div
                  className={`px-3 py-2 border text-xs font-mono tabular-nums flex items-center justify-between rounded-none ${
                    configCheck.ok
                      ? "bg-[#DCFCE7] border-green-700 text-[#14532D]"
                      : "bg-[#FEE2E2] border-red-700 text-[#7F1D1D]"
                  }`}
                >
                  <span>Tổng điểm tối đa:</span>
                  <span className="font-bold">{formatOmrUnits(configCheck.totalUnits)} / 10</span>
                </div>

                {formError && (
                  <p className="text-xs text-[#7F1D1D] bg-[#FEE2E2] border border-red-700 px-3 py-2 rounded-none">
                    {formError}
                  </p>
                )}

                <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="h-9 px-4 bg-slate-200 text-slate-900 text-sm font-medium rounded-none cursor-pointer w-full sm:w-auto"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={creating || !configCheck.ok}
                    className="h-9 px-4 bg-[#1D4ED8] disabled:bg-slate-400 text-white text-sm font-medium rounded-none cursor-pointer w-full sm:w-auto"
                  >
                    {creating ? "Đang tạo..." : "Tạo bài"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </AppShell>
    </ProtectedRoute>
  );
}
