import React, { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { useAuth } from "../../context/AuthContext";
import { getExamById, saveExam, getClasses, distributeExamPoints } from "../../lib/db";
import type { Exam, ClassRoom, ExamStatus, ShowAnswersPolicy } from "../../lib/types";
import { ArrowLeft, Save, HelpCircle, Layers, Calculator } from "lucide-react";

export default function TeacherExamEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { userProfile } = useAuth();

  const isNew = !id || id === "new";

  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);

  // Form states
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [classIds, setClassIds] = useState<string[]>([]);
  const [status, setStatus] = useState<ExamStatus>("draft");
  const [durationMin, setDurationMin] = useState<number | null>(15);
  const [maxAttempts, setMaxAttempts] = useState<number>(1);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(false);
  const [showAnswers, setShowAnswers] = useState<ShowAnswersPolicy>("afterSubmit");
  const [totalPoints, setTotalPoints] = useState<number>(10);
  const [autoDistribute, setAutoDistribute] = useState<boolean>(true);

  useEffect(() => {
    async function init() {
      if (!userProfile?.uid) return;
      const cList = await getClasses(userProfile.uid);
      setClasses(cList);

      if (!isNew && id) {
        const found = await getExamById(id);
        if (found) {
          setTitle(found.title);
          setDescription(found.description);
          setClassIds(found.classIds || []);
          setStatus(found.status);
          setDurationMin(found.durationMin);
          setMaxAttempts(found.maxAttempts || 1);
          setShuffleQuestions(Boolean(found.shuffleQuestions));
          setShuffleOptions(Boolean(found.shuffleOptions));
          setShowAnswers(found.showAnswers || "afterSubmit");
          setTotalPoints(found.totalPoints || 10);
        }
      } else if (cList.length > 0) {
        // Mặc định chọn lớp đầu tiên
        setClassIds([cList[0].id]);
      }
      setLoading(false);
    }
    init();
  }, [id, isNew, userProfile?.uid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      alert("Vui lòng nhập tiêu đề đề thi!");
      return;
    }
    if (!userProfile?.uid) {
      alert("Vui lòng đăng nhập tài khoản giáo viên!");
      return;
    }

    setSaving(true);
    try {
      const parsedPoints = Number(totalPoints) || 10;
      const saved = await saveExam({
        id: isNew ? undefined : id,
        title: title.trim(),
        description: description.trim(),
        ownerId: userProfile.uid,
        classIds,
        status,
        durationMin: durationMin ? Number(durationMin) : null,
        maxAttempts: Number(maxAttempts) || 1,
        shuffleQuestions,
        shuffleOptions,
        showAnswers,
        totalPoints: parsedPoints,
      });

      // Nếu chỉnh sửa đề thi cũ và bật tự động chia đều điểm
      if (!isNew && id && autoDistribute) {
        try {
          await distributeExamPoints(id, parsedPoints);
        } catch (distErr) {
          console.warn("Lỗi tự động chia đều điểm:", distErr);
        }
      }

      if (isNew) {
        // Tạo xong chuyển ngay đến trang soạn câu hỏi
        navigate(`/t/exams/${saved.id}/questions`);
      } else {
        navigate("/t/exams");
      }
    } catch (err: any) {
      alert("Lỗi lưu đề thi: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleClass = (cid: string) => {
    if (classIds.includes(cid)) {
      setClassIds(classIds.filter((c) => c !== cid));
    } else {
      setClassIds([...classIds, cid]);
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
        <main className="flex-1 min-w-0 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-gutter-lg">
          <div className="flex items-center justify-between mb-4">
            <Link
              to="/t/exams"
              className="inline-flex items-center gap-1.5 text-label-lg font-bold text-light-primary hover:underline"
            >
              <span className="material-symbols-outlined text-[18px]">arrow_back</span>
              Quay lại danh sách đề
            </Link>

            {!isNew && (
              <Link
                to={`/t/exams/${id}/questions`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-action-add-container text-on-action-add-container hover:bg-action-add hover:text-on-action-add font-bold text-xs transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">quiz</span>
                Soạn câu hỏi cho đề này
              </Link>
            )}
          </div>

          <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg">
            <h1 className="font-headline text-display-lg font-bold text-light-on-surface mb-1">
              {isNew ? "Tạo Đề Trắc Nghiệm Mới" : "Cấu Hình Đề Thi"}
            </h1>
            <p className="text-body-sm text-light-on-surface-variant mb-6 pb-4 border-b border-light-outline-variant">
              Thiết lập thông số đề thi
            </p>

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Tiêu đề & Mô tả */}
              <div className="space-y-4">
                <div>
                  <label className="block text-label-md font-bold text-light-on-surface mb-1.5">
                    Tiêu đề đề thi <span className="text-light-error">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ví dụ: Kiểm tra 15 phút Tin học Đại số Boole..."
                    className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                  />
                </div>

                <div>
                  <label className="block text-label-md font-bold text-light-on-surface mb-1.5">
                    Mô tả hoặc hướng dẫn làm bài
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Nhập hướng dẫn, yêu cầu dành cho học sinh trước khi bắt đầu..."
                    className="w-full px-3.5 py-2 border border-light-outline-variant bg-light-surface text-body-sm focus:outline-none focus:border-light-primary"
                  />
                </div>
              </div>

              {/* Lớp được giao */}
              <div>
                <label className="block text-label-md font-bold text-light-on-surface mb-2">
                  Giao cho các lớp học phần
                </label>
                {classes.length === 0 ? (
                  <p className="text-xs text-on-warning-container bg-light-warning-container p-3 font-semibold">
                    Chưa có lớp nào. Hãy vào mục "Lớp học" để tạo lớp trước!
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {classes.map((cls) => {
                      const selected = classIds.includes(cls.id);
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => handleToggleClass(cls.id)}
                          className={`p-3 border text-left transition-colors cursor-pointer ${
                            selected
                              ? "bg-action-add-container border-action-add text-on-action-add-container"
                              : "bg-light-surface border-light-outline-variant text-light-on-surface-variant hover:border-light-primary"
                          }`}
                        >
                          <span className="font-bold text-xs block text-light-on-surface">{cls.name}</span>
                          <span className="font-mono text-xs opacity-80">
                            Mã: {cls.joinCode}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cấu hình thời gian & Lần làm */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-gutter-md bg-light-surface border border-light-outline-variant">
                <div>
                  <label className="block text-label-md font-bold text-light-on-surface mb-1.5">
                    Thời lượng (phút)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={durationMin || ""}
                    onChange={(e) =>
                      setDurationMin(e.target.value ? parseInt(e.target.value) : null)
                    }
                    placeholder="Không giới hạn"
                    className="w-full px-3.5 py-2 border border-light-outline-variant text-body-sm bg-light-surface-container-lowest focus:outline-none focus:border-light-primary font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-label-md font-bold text-light-on-surface mb-1.5">
                    Số lần làm tối đa
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(parseInt(e.target.value) || 1)}
                    className="w-full px-3.5 py-2 border border-light-outline-variant text-body-sm bg-light-surface-container-lowest focus:outline-none focus:border-light-primary font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-label-md font-bold text-light-on-surface mb-1.5">
                    Trạng thái đề thi
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ExamStatus)}
                    className="w-full px-3.5 py-2 border border-light-outline-variant text-body-sm bg-light-surface-container-lowest focus:outline-none focus:border-light-primary"
                  >
                    <option value="draft">Bản nháp (HS chưa thấy)</option>
                    <option value="published">Đã xuất bản (HS được làm)</option>
                    <option value="closed">Đã đóng (Không nhận bài mới)</option>
                  </select>
                </div>
              </div>

              {/* Cài đặt Thang điểm Đề thi & Chia đều */}
              <div className="p-gutter-md bg-light-warning-container space-y-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-on-warning-container">calculate</span>
                  <span className="font-bold text-xs text-on-warning-container uppercase tracking-wider">
                    Thang điểm đề thi &amp; Phân bổ điểm
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="w-full sm:w-48">
                    <label className="block text-label-md font-bold text-light-on-surface mb-1">
                      Tổng điểm đề thi
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0.1"
                        max="1000"
                        step="0.1"
                        value={totalPoints}
                        onChange={(e) => setTotalPoints(parseFloat(e.target.value) || 0)}
                        className="w-full pl-3.5 pr-12 py-2 border border-light-outline-variant text-sm font-mono font-bold text-light-on-surface bg-light-surface-container-lowest focus:outline-none focus:border-light-primary tabular-nums"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-light-on-surface-variant">
                        điểm
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 space-y-1">
                    <span className="text-xs font-bold text-light-on-surface block">
                      Chọn nhanh thang điểm:
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {[10, 20, 50, 100].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setTotalPoints(val)}
                          className={`px-3 py-1 border text-xs font-mono font-bold transition-colors cursor-pointer tabular-nums ${
                            totalPoints === val
                              ? "bg-slate-900 text-on-slate-900 border-slate-900"
                              : "bg-light-surface-container-lowest hover:bg-light-surface-container border-light-outline-variant text-light-on-surface"
                          }`}
                        >
                          {val} điểm
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {!isNew && (
                  <label className="flex items-center gap-2 text-xs font-bold text-light-on-surface cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={autoDistribute}
                      onChange={(e) => setAutoDistribute(e.target.checked)}
                      className="w-4 h-4 accent-slate-900"
                    />
                    <span>
                      Chia đều thang điểm cho tất cả câu hỏi
                    </span>
                  </label>
                )}
              </div>

              {/* Xáo trộn & Chính sách xem đáp án */}
              <div className="space-y-4">
                <div>
                  <label className="block text-label-md font-bold text-light-on-surface mb-1.5">
                    Chính sách hiển thị đáp án đúng &amp; lời giải
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { id: "afterSubmit", label: "Ngay sau khi nộp bài" },
                      { id: "afterClose", label: "Chỉ sau khi đóng đề thi" },
                      { id: "never", label: "Không bao giờ xem đáp án" },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setShowAnswers(p.id as ShowAnswersPolicy)}
                        className={`p-3 border text-xs font-bold transition-colors text-center cursor-pointer ${
                          showAnswers === p.id
                            ? "bg-light-primary text-light-on-primary border-light-primary"
                            : "bg-light-surface text-light-on-surface-variant border-light-outline-variant hover:text-light-on-surface"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 pt-2">
                  <label className="flex items-center gap-2.5 text-xs font-semibold text-light-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shuffleQuestions}
                      onChange={(e) => setShuffleQuestions(e.target.checked)}
                      className="w-4 h-4 accent-slate-900"
                    />
                    Xáo trộn thứ tự câu hỏi cho từng học sinh
                  </label>

                  <label className="flex items-center gap-2.5 text-xs font-semibold text-light-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shuffleOptions}
                      onChange={(e) => setShuffleOptions(e.target.checked)}
                      className="w-4 h-4 accent-slate-900"
                    />
                    Xáo trộn thứ tự các phương án lựa chọn
                  </label>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-6 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => navigate("/t/exams")}
                  className="px-5 py-2.5 border border-light-outline-variant text-light-on-surface-variant font-bold text-xs hover:bg-light-surface transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">save</span>
                  {saving ? "Đang lưu..." : isNew ? "Tiếp tục soạn câu hỏi" : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
