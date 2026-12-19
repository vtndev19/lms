import React, { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { useAuth } from "../../context/AuthContext";
import { FileList } from "../../components/FileList";
import { getExamById, getAttemptsByExamId, saveAttempt } from "../../lib/db";
import type { Exam, Attempt } from "../../lib/types";
import { formatDate } from "../../lib/utils";
import {
  ArrowLeft,
  Clock,
  Layers,
  Award,
  Play,
  CheckCircle2,
  AlertTriangle,
  History,
  Paperclip,
} from "lucide-react";

export default function StudentExamDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { userProfile } = useAuth();

  const [exam, setExam] = useState<Exam | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (id) loadData(id);
  }, [id, userProfile?.uid]);

  async function loadData(examId: string) {
    setLoading(true);
    try {
      const [eDoc, aList] = await Promise.all([
        getExamById(examId),
        getAttemptsByExamId(examId),
      ]);
      setExam(eDoc);
      const studentAtts = aList.filter(
        (a) => a.studentId === userProfile?.uid
      );
      setAttempts(studentAtts);
    } finally {
      setLoading(false);
    }
  }

  const handleStartExam = async () => {
    if (!exam || !id || !userProfile) return;
    setStarting(true);

    try {
      // 1. Kiểm tra xem có bài in_progress nào chưa hết hạn không
      const active = attempts.find((a) => a.status === "in_progress");
      if (active) {
        navigate(`/s/attempts/${active.id}`);
        return;
      }

      // 2. Kiểm tra số lần làm bài
      const maxAttempts = exam.maxAttempts || 1;
      const completedCount = attempts.filter((a) => a.status === "submitted").length;
      if (completedCount >= maxAttempts) {
        alert(`Bạn đã dùng hết số lượt làm bài (${maxAttempts} lượt) cho đề thi này!`);
        return;
      }

      // 3. Tính toán deadline
      const now = new Date();
      let deadline: Date | null = null;
      if (exam.durationMin && exam.durationMin > 0) {
        deadline = new Date(now.getTime() + exam.durationMin * 60 * 1000);
      }

      const attemptId = `att-${Date.now()}-${userProfile.uid.slice(0, 6)}-${Math.random().toString(36).slice(2, 6)}`;
      const matchingClassId =
        (exam.classIds || []).find((cid) => (userProfile.classIds || []).includes(cid)) ||
        exam.classIds[0] ||
        "";

      const newAttempt: Attempt = {
        id: attemptId,
        examId: id,
        studentId: userProfile.uid,
        studentName: userProfile.name || "Học sinh",
        studentEmail: userProfile.email || "",
        studentCode: userProfile.studentCode || "",
        classId: matchingClassId,
        attemptNo: completedCount + 1,
        status: "in_progress",
        startedAt: now.toISOString(),
        deadline: deadline ? deadline.toISOString() : null,
        seed: Math.floor(Math.random() * 1000000),
        answers: {},
        submittedAt: null,
        score: null,
        maxScore: exam.totalPoints || 10,
        detail: null,
      };

      await saveAttempt(newAttempt);
      navigate(`/s/attempts/${attemptId}`);
    } catch (err: any) {
      alert("Lỗi bắt đầu làm bài: " + err.message);
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-light-surface flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="min-h-screen bg-light-surface flex flex-col items-center justify-center p-4 font-body">
        <p className="text-light-on-surface-variant mb-4">Không tìm thấy đề thi này.</p>
        <Link to="/s" className="text-action-add font-bold text-sm hover:underline">
          Quay lại danh sách bài tập
        </Link>
      </div>
    );
  }

  const studentClassIds = userProfile?.classIds || [];
  const hasClassAccess =
    Array.isArray(exam.classIds) &&
    exam.classIds.length > 0 &&
    exam.classIds.some((cid) => studentClassIds.includes(cid));

  if (!hasClassAccess) {
    return (
      <ProtectedRoute allowedRole="student">
        <div className="min-h-screen bg-light-surface flex flex-col items-center justify-center p-4 text-center font-body">
          <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg max-w-md w-full">
            <span className="material-symbols-outlined text-[32px] text-light-error mb-2">block</span>
            <p className="font-headline text-headline-sm font-bold text-light-on-surface mb-2">
              Không có quyền truy cập đề thi
            </p>
            <p className="text-body-sm text-light-on-surface-variant mb-4">
              Tài khoản chưa được gán vào lớp học của đề thi này.
            </p>
            <Link to="/s" className="inline-block px-4 py-2 bg-action-add text-on-action-add font-bold text-xs">
              Quay lại lớp học của tôi
            </Link>
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  const completedAttempts = attempts.filter((a) => a.status === "submitted");
  const maxAttempts = exam.maxAttempts || 1;
  const canTakeExam = completedAttempts.length < maxAttempts;
  const hasActiveAttempt = attempts.some((a) => a.status === "in_progress");

  return (
    <ProtectedRoute allowedRole="student">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-gutter-lg">
          <Link
            to="/s"
            className="inline-flex items-center gap-1.5 text-label-lg font-bold text-light-primary hover:underline mb-4"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            Quay lại danh sách bài tập
          </Link>

          <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg space-y-gutter-md">
            {/* Header thông tin đề */}
            <div className="pb-4 border-b border-light-outline-variant">
              <div className="flex items-center gap-2 mb-2">
                <span className="px-2 py-0.5 text-xs font-bold uppercase tracking-wider bg-light-success-container text-on-success-container">
                  Đang mở
                </span>
                <span className="font-sans text-xs text-light-on-surface-variant tabular-nums">
                  Cập nhật: {formatDate(exam.updatedAt || exam.createdAt)}
                </span>
              </div>
              <h1 className="font-headline text-headline-lg font-bold text-light-on-surface tracking-tight">
                {exam.title}
              </h1>
            </div>

            {exam.description && (
              <div className="p-4 bg-light-surface border border-light-outline-variant text-body-sm text-light-on-surface leading-relaxed">
                <strong className="block font-bold mb-1">Hướng dẫn làm bài:</strong>
                {exam.description}
              </div>
            )}

            {/* Các thông số kỹ thuật */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm p-gutter-md bg-light-surface border border-light-outline-variant">
              <div>
                <span className="text-xs font-bold text-light-on-surface-variant uppercase block mb-0.5">
                  Thời lượng làm
                </span>
                <span className="font-sans font-bold text-body-md text-light-on-surface flex items-center gap-1 tabular-nums">
                  <span className="material-symbols-outlined text-[16px] text-action-add">timer</span>
                  {exam.durationMin ? `${exam.durationMin} phút` : "Không giới hạn"}
                </span>
              </div>

              <div>
                <span className="text-xs font-bold text-light-on-surface-variant uppercase block mb-0.5">
                  Số lượng câu hỏi
                </span>
                <span className="font-sans font-bold text-body-md text-light-on-surface flex items-center gap-1 tabular-nums">
                  <span className="material-symbols-outlined text-[16px] text-action-add">quiz</span>
                  {exam.questionCount || 0} câu
                </span>
              </div>

              <div>
                <span className="text-xs font-bold text-light-on-surface-variant uppercase block mb-0.5">
                  Tổng điểm tối đa
                </span>
                <span className="font-sans font-bold text-body-md text-light-on-surface flex items-center gap-1 tabular-nums">
                  <span className="material-symbols-outlined text-[16px] text-light-success">workspace_premium</span>
                  {exam.totalPoints || 0} điểm
                </span>
              </div>

              <div>
                <span className="text-xs font-bold text-light-on-surface-variant uppercase block mb-0.5">
                  Lượt làm tối đa
                </span>
                <span className="font-sans font-bold text-body-md text-light-on-surface tabular-nums">
                  {completedAttempts.length} / {maxAttempts} lượt
                </span>
              </div>
            </div>

            {/* Tài liệu đính kèm (nếu có) */}
            {exam.files && exam.files.length > 0 && (
              <div className="space-y-3 pt-2">
                <h3 className="font-headline text-label-lg font-bold text-light-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-action-add">attach_file</span>
                  Tài liệu đề đính kèm (<span className="font-mono tabular-nums">{exam.files.length}</span>)
                </h3>
                <FileList files={exam.files} />
              </div>
            )}

            {/* Nút Bắt đầu làm bài */}
            <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-xs text-light-on-surface-variant">
                {hasActiveAttempt ? (
                  <span className="text-on-warning-container bg-light-warning-container px-2.5 py-1 font-bold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px]">warning</span>
                    Bạn đang có một bài thi chưa nộp
                  </span>
                ) : canTakeExam ? (
                  <span>
                    Bạn còn <strong className="font-mono tabular-nums text-light-on-surface">{maxAttempts - completedAttempts.length}</strong> lượt làm bài.
                  </span>
                ) : (
                  <span className="text-light-error font-bold">
                    Bạn đã sử dụng hết số lần làm bài cho phép.
                  </span>
                )}
              </div>

              {canTakeExam || hasActiveAttempt ? (
                <button
                  type="button"
                  disabled={starting}
                  onClick={handleStartExam}
                  className="w-full sm:w-auto px-6 py-3 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                  {starting
                    ? "Đang chuẩn bị..."
                    : hasActiveAttempt
                    ? "Tiếp tục bài đang làm"
                    : "Bắt đầu làm bài"}
                </button>
              ) : (
                <Link
                  to={`/s/attempts/${completedAttempts[0]?.id}/result`}
                  className="px-5 py-2.5 bg-light-surface border border-light-outline-variant hover:bg-light-surface-container text-light-on-surface font-bold text-xs"
                >
                  Xem lại kết quả lượt trước
                </Link>
              )}
            </div>

            {/* Lịch sử các lần làm trước */}
            {completedAttempts.length > 0 && (
              <div className="pt-gutter-md border-t border-light-outline-variant space-y-3">
                <h3 className="font-bold text-xs text-light-on-surface-variant uppercase tracking-wider flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px]">history</span>
                  Lịch sử các lần nộp bài của bạn
                </h3>
                <div className="divide-y divide-light-outline-variant border border-light-outline-variant">
                  {completedAttempts.map((att) => (
                    <div
                      key={att.id}
                      className="p-4 flex items-center justify-between hover:bg-light-surface transition-colors"
                    >
                      <div>
                        <span className="font-bold text-xs text-light-on-surface block">
                          Lần làm thứ <span className="font-mono tabular-nums">{att.attemptNo}</span>
                        </span>
                        <span className="font-sans text-xs text-light-on-surface-variant tabular-nums">
                          Nộp lúc: {formatDate(att.submittedAt)}
                        </span>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="font-sans font-bold text-body-md text-light-success tabular-nums">
                          {att.score} / {att.maxScore} điểm
                        </span>
                        <Link
                          to={`/s/attempts/${att.id}/result`}
                          className="px-3 py-1.5 bg-action-add-container text-on-action-add-container hover:bg-action-add hover:text-on-action-add font-bold text-xs transition-colors"
                        >
                          Xem chi tiết
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
