import React, { useEffect, useState } from "react";
import { Link } from "react-router";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { useAuth } from "../../context/AuthContext";
import { getExams, getClasses, deleteExam, getClassExamProgress } from "../../lib/db";
import type { Exam, ClassRoom, ClassStudentSubmission } from "../../lib/types";
import { formatDate } from "../../lib/utils";
import {
  FileText,
  Plus,
  Clock,
  Layers,
  Award,
  Settings,
  HelpCircle,
  BarChart3,
  Paperclip,
  Trash2,
  Users,
  School,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  X,
  ExternalLink,
} from "lucide-react";

export default function TeacherExamsPage() {
  const { userProfile } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  // Quick Class Progress Modal State
  const [progressModalExam, setProgressModalExam] = useState<Exam | null>(null);
  const [modalClassId, setModalClassId] = useState<string>("");
  const [modalProgress, setModalProgress] = useState<{
    students: ClassStudentSubmission[];
    stats: {
      total: number;
      submitted: number;
      inProgress: number;
      notStarted: number;
      avgScore: string;
      maxScore: number;
      minScore: number;
    };
  } | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  useEffect(() => {
    if (userProfile?.uid) {
      loadData();
    }
  }, [userProfile?.uid]);

  async function loadData() {
    if (!userProfile?.uid) return;
    setLoading(true);
    try {
      const [eList, cList] = await Promise.all([
        getExams({ ownerId: userProfile.uid }),
        getClasses(userProfile.uid),
      ]);
      setExams(eList);
      setClasses(cList);
    } catch (err) {
      console.error("Lỗi tải đề thi:", err);
    } finally {
      setLoading(false);
    }
  }

  const handleDeleteExam = async (examId: string, title: string) => {
    if (
      !confirm(
        `Bạn có chắc muốn xóa đề thi "${title}"? Toàn bộ câu hỏi và kết quả sẽ bị xóa vĩnh viễn.`
      )
    ) {
      return;
    }

    try {
      await deleteExam(examId);
      await loadData();
    } catch (err: any) {
      alert("Lỗi xóa đề thi: " + err.message);
    }
  };

  const handleOpenClassProgress = async (exam: Exam, targetClassId?: string) => {
    setProgressModalExam(exam);
    const chosenClassId =
      targetClassId || (exam.classIds && exam.classIds.length > 0 ? exam.classIds[0] : "");
    setModalClassId(chosenClassId);

    if (chosenClassId) {
      await loadClassModalProgress(exam.id, chosenClassId);
    } else {
      setModalProgress(null);
    }
  };

  const handleChangeModalClass = async (newClassId: string) => {
    if (!progressModalExam) return;
    setModalClassId(newClassId);
    await loadClassModalProgress(progressModalExam.id, newClassId);
  };

  const loadClassModalProgress = async (examId: string, cId: string) => {
    setModalLoading(true);
    try {
      const prog = await getClassExamProgress(examId, cId);
      setModalProgress(prog);
    } catch (err) {
      console.error("Lỗi lấy tiến độ lớp:", err);
    } finally {
      setModalLoading(false);
    }
  };

  const classMap = new Map(classes.map((c) => [c.id, c.name]));

  const filtered = exams.filter((e) => {
    if (filter === "all") return true;
    return e.status === filter;
  });

  return (
    <ProtectedRoute allowedRole="teacher">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-gutter-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md pb-gutter-md mb-gutter-md border-b border-light-outline-variant">
            <div>
              <span className="inline-block text-xs font-bold uppercase tracking-wider text-light-on-surface-variant mb-1">
                GIÁO VIÊN • ĐỀ THI &amp; BÀI TẬP
              </span>
              <h1 className="font-headline text-display-lg font-bold text-light-on-surface tracking-tight">
                Danh sách Đề trắc nghiệm
              </h1>
              <p className="text-body-sm text-light-on-surface-variant mt-1">
                Quản lý đề thi &amp; bảng điểm
              </p>
            </div>

            <Link
              to="/t/exams/new"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-label text-label-lg font-bold transition-colors self-start sm:self-auto"
            >
              <span className="material-symbols-outlined text-[18px]">add_box</span>
              Tạo đề kiểm tra mới
            </Link>
          </div>

          {/* Filter Bar */}
          <div className="flex items-center gap-1.5 mb-gutter-md overflow-x-auto pb-2 border-b border-light-outline-variant">
            {[
              { id: "all", label: "Tất cả đề" },
              { id: "published", label: "Đang mở thi" },
              { id: "draft", label: "Bản nháp" },
              { id: "closed", label: "Đã đóng" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  filter === tab.id
                    ? "bg-slate-900 text-on-slate-900"
                    : "bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface border border-light-outline-variant"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="bg-light-surface-container-lowest border border-light-outline-variant flex flex-col items-center justify-center p-12">
              <div className="w-8 h-8 border-2 border-light-primary border-t-transparent animate-spin" />
              <p className="text-body-sm text-light-on-surface-variant mt-3 font-medium">
                Đang tải danh sách đề thi từ hệ thống...
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-light-surface-container-lowest p-12 border border-light-outline-variant text-center space-y-4">
              <div className="w-14 h-14 bg-action-add-container text-on-action-add-container flex items-center justify-center mx-auto">
                <span className="material-symbols-outlined text-[28px]">description</span>
              </div>
              <div>
                <h3 className="font-headline text-headline-sm font-bold text-light-on-surface">
                  Chưa có đề thi nào
                </h3>
              </div>
              <Link
                to="/t/exams/new"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
                Tạo đề thi ngay
              </Link>
            </div>
          ) : (
            <div className="space-y-gutter-sm">
              {filtered.map((exam) => (
                <div
                  key={exam.id}
                  className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md hover:border-light-primary transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md"
                >
                  <div className="space-y-2.5 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 text-xs font-bold uppercase tracking-wider ${
                          exam.status === "published"
                            ? "bg-light-success-container text-on-success-container"
                            : exam.status === "draft"
                            ? "bg-light-warning-container text-on-warning-container"
                            : "bg-light-surface-container-low text-light-on-surface-variant"
                        }`}
                      >
                        {exam.status === "published"
                          ? "Đang mở"
                          : exam.status === "draft"
                          ? "Bản nháp"
                          : "Đã đóng"}
                      </span>

                      {/* Hiển thị các lớp đã giao (click vào để xem nhanh danh sách làm bài của lớp đó) */}
                      {exam.classIds && exam.classIds.length > 0 ? (
                        exam.classIds.map((cid) => (
                          <button
                            key={cid}
                            type="button"
                            onClick={() => handleOpenClassProgress(exam, cid)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-action-add-container hover:bg-action-add hover:text-on-action-add text-on-action-add-container text-xs font-semibold transition-colors cursor-pointer"
                            title={`Xem danh sách học sinh làm bài của ${classMap.get(cid) || "Lớp"}`}
                          >
                            <span className="material-symbols-outlined text-[13px]">school</span>
                            {classMap.get(cid) || "Lớp học phần"}
                          </button>
                        ))
                      ) : (
                        <span className="px-2 py-0.5 bg-light-surface border border-light-outline-variant text-light-on-surface-variant text-xs">
                          Chưa gán lớp
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 className="font-headline font-bold text-light-on-surface text-headline-md leading-snug">
                        {exam.title}
                      </h3>
                      {exam.description && (
                        <p className="text-body-sm text-light-on-surface-variant mt-1 line-clamp-2">
                          {exam.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs font-sans text-light-on-surface-variant pt-1 tabular-nums">
                      <span className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px] text-action-add">layers</span>
                        {exam.questionCount || 0} câu hỏi
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px] text-light-success">workspace_premium</span>
                        Tổng {exam.totalPoints || 0} điểm
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px] text-light-warning">timer</span>
                        {exam.durationMin ? `${exam.durationMin} phút` : "Không giới hạn"}
                      </span>
                      {exam.files && exam.files.length > 0 && (
                        <span className="flex items-center gap-1.5 text-action-add font-bold">
                          <span className="material-symbols-outlined text-[16px]">attach_file</span>
                          {exam.files.length} file đính kèm
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Nhóm nút hành động */}
                  <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0 border-t lg:border-t-0 border-light-outline-variant pt-4 lg:pt-0 w-full lg:w-auto">
                    {/* Nút Xem học sinh làm bài theo lớp */}
                    {exam.classIds && exam.classIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleOpenClassProgress(exam)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-light-surface border border-light-outline-variant hover:border-light-primary text-light-on-surface font-bold text-xs transition-colors cursor-pointer"
                        title="Xem danh sách học sinh đã làm/chưa làm theo từng lớp"
                      >
                        <span className="material-symbols-outlined text-[16px] text-action-add">groups</span>
                        Xem theo lớp (<span className="font-mono tabular-nums">{exam.classIds.length}</span>)
                      </button>
                    )}

                    <Link
                      to={`/t/exams/${exam.id}/questions`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-action-add-container hover:bg-action-add hover:text-on-action-add text-on-action-add-container font-bold text-xs transition-colors"
                    >
                      <span className="material-symbols-outlined text-[16px]">quiz</span>
                      Câu hỏi (<span className="font-mono tabular-nums">{exam.questionCount || 0}</span>)
                    </Link>

                    <Link
                      to={`/t/exams/${exam.id}/files`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-light-surface border border-light-outline-variant hover:border-light-primary text-light-on-surface font-bold text-xs transition-colors"
                    >
                      <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant">attach_file</span>
                      File đề
                    </Link>

                    <Link
                      to={`/t/exams/${exam.id}/results`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-light-primary hover:bg-light-primary-hover text-light-on-primary font-bold text-xs transition-colors"
                    >
                      <span className="material-symbols-outlined text-[16px]">bar_chart</span>
                      Bảng điểm
                    </Link>

                    <Link
                      to={`/t/exams/${exam.id}`}
                      className="p-2 border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface text-light-on-surface-variant hover:text-light-on-surface transition-colors"
                      title="Cài đặt đề"
                    >
                      <span className="material-symbols-outlined text-[18px]">settings</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDeleteExam(exam.id, exam.title)}
                      className="p-2 border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-error-container hover:border-light-error text-light-on-surface-variant hover:text-light-error transition-colors cursor-pointer"
                      title="Xóa đề thi"
                    >
                      <span className="material-symbols-outlined text-[18px]">delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ================= MODAL XEM HỌC SINH LÀM BÀI THEO TỪNG LỚP ================= */}
          {progressModalExam && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
              <div className="bg-light-surface-container-lowest shadow-sm border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
                {/* Modal Header */}
                <div className="p-gutter-md border-b border-light-outline-variant flex items-center justify-between shrink-0 bg-light-surface">
                  <div>
                    <h3 className="font-headline text-headline-sm font-bold text-light-on-surface leading-tight">
                      {progressModalExam.title}
                    </h3>
                    <p className="text-body-sm text-light-on-surface-variant mt-0.5">
                      Tiến độ làm bài theo lớp
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setProgressModalExam(null)}
                    className="p-1 text-light-on-surface-variant hover:text-light-on-surface transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                {/* Class Tabs Selector inside Modal */}
                {progressModalExam.classIds && progressModalExam.classIds.length > 0 && (
                  <div className="px-gutter-md pt-2 border-b border-light-outline-variant flex items-center gap-1 overflow-x-auto shrink-0 bg-light-surface">
                    {progressModalExam.classIds.map((cId) => (
                      <button
                        key={cId}
                        type="button"
                        onClick={() => handleChangeModalClass(cId)}
                        className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          modalClassId === cId
                            ? "border-light-primary text-light-on-surface bg-light-surface-container-lowest"
                            : "border-transparent text-light-on-surface-variant hover:text-light-on-surface"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px]">school</span>
                        {classMap.get(cId) || "Lớp học phần"}
                      </button>
                    ))}
                  </div>
                )}

                {/* Modal Body */}
                <div className="p-gutter-md overflow-y-auto flex-1 space-y-5">
                  {modalLoading ? (
                    <div className="flex flex-col items-center justify-center p-12">
                      <div className="w-7 h-7 border-2 border-light-primary border-t-transparent animate-spin" />
                      <p className="text-body-sm text-light-on-surface-variant mt-2 font-medium">
                        Đang tải tiến độ học sinh...
                      </p>
                    </div>
                  ) : !modalClassId ? (
                    <div className="p-8 text-center text-light-on-surface-variant text-xs">
                      Đề thi này chưa được gán cho lớp học phần nào.
                    </div>
                  ) : modalProgress ? (
                    <>
                      {/* Stat Cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 bg-light-surface border border-light-outline-variant">
                          <span className="text-xs font-bold text-light-on-surface-variant uppercase tracking-wider block">
                            Sĩ số lớp
                          </span>
                          <span className="font-sans text-headline-lg font-bold text-light-on-surface tabular-nums">
                            {modalProgress.stats.total} HS
                          </span>
                        </div>

                        <div className="p-3 bg-light-success-container">
                          <span className="text-xs font-bold text-on-success-container uppercase tracking-wider block">
                            Đã nộp bài
                          </span>
                          <span className="font-sans text-headline-lg font-bold text-on-success-container tabular-nums">
                            {modalProgress.stats.submitted} HS
                          </span>
                        </div>

                        <div className="p-3 bg-light-error-container">
                          <span className="text-xs font-bold text-on-error-container uppercase tracking-wider block">
                            Chưa làm bài
                          </span>
                          <span className="font-sans text-headline-lg font-bold text-on-error-container tabular-nums">
                            {modalProgress.stats.notStarted} HS
                          </span>
                        </div>

                        <div className="p-3 bg-action-add-container">
                          <span className="text-xs font-bold text-on-action-add-container uppercase tracking-wider block">
                            Điểm TB lớp
                          </span>
                          <span className="font-mono text-headline-lg font-bold text-on-action-add-container tabular-nums">
                            {modalProgress.stats.avgScore} / {progressModalExam.totalPoints || 10}
                          </span>
                        </div>
                      </div>

                      {/* Tiến độ hoàn thành */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-semibold text-light-on-surface-variant">
                          <span>Tỷ lệ nộp bài của lớp</span>
                          <span className="font-mono font-bold text-light-on-surface tabular-nums">
                            {modalProgress.stats.total > 0
                              ? Math.round((modalProgress.stats.submitted / modalProgress.stats.total) * 100)
                              : 0}
                            % ({modalProgress.stats.submitted}/{modalProgress.stats.total})
                          </span>
                        </div>
                        <div className="w-full bg-light-surface border border-light-outline-variant h-2 overflow-hidden flex">
                          <div
                            className="bg-light-success h-full transition-all"
                            style={{
                              width: `${
                                modalProgress.stats.total > 0
                                  ? (modalProgress.stats.submitted / modalProgress.stats.total) * 100
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Danh sách học sinh của lớp */}
                      <div className="border border-light-outline-variant overflow-hidden">
                        <div className="bg-light-surface px-4 py-2.5 border-b border-light-outline-variant text-xs font-bold text-light-on-surface flex items-center justify-between">
                          <span>Danh sách học sinh (<span className="font-mono tabular-nums">{modalProgress.students.length}</span>)</span>
                        </div>

                        {modalProgress.students.length === 0 ? (
                          <div className="p-6 text-center text-xs text-light-on-surface-variant">
                            Lớp này hiện chưa có học sinh nào.
                          </div>
                        ) : (
                          <div className="max-h-64 overflow-y-auto divide-y divide-light-outline-variant text-xs">
                            {modalProgress.students.map((item, i) => {
                              const isSubmitted = item.status === "submitted";
                              const isNotStarted = item.status === "not_started";

                              return (
                                <div
                                  key={item.student.studentId}
                                  className={`p-3 flex items-center justify-between gap-3 ${
                                    isNotStarted ? "bg-light-error-container/30" : "hover:bg-light-surface"
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <span className="font-mono text-light-on-surface-variant w-6 text-right font-semibold tabular-nums">
                                      {i + 1}.
                                    </span>
                                    <div>
                                      <span className="font-bold text-light-on-surface block">
                                        {item.student.studentName}
                                      </span>
                                      <span className="font-mono text-xs text-light-on-surface-variant">
                                        {item.student.studentCode || item.student.studentEmail || "Học sinh"}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-3">
                                    {isSubmitted ? (
                                      <div className="text-right font-sans tabular-nums">
                                        <span className="font-bold text-action-add text-xs block">
                                          {item.score} / {item.maxScore || progressModalExam.totalPoints || 10}đ
                                        </span>
                                        <span className="text-xs text-light-on-surface-variant">
                                          {item.submittedAt ? formatDate(item.submittedAt) : "Đã nộp"}
                                        </span>
                                      </div>
                                    ) : item.status === "in_progress" ? (
                                      <span className="px-2 py-0.5 text-xs font-bold bg-light-warning-container text-on-warning-container">
                                        Đang làm bài
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 text-xs font-bold bg-light-error-container text-on-error-container">
                                        Chưa làm bài
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  ) : null}
                </div>

                {/* Modal Footer */}
                <div className="p-4 border-t border-light-outline-variant flex items-center justify-between shrink-0 bg-light-surface">
                  <span className="text-xs text-light-on-surface-variant">
                    Lớp: <strong className="text-light-on-surface">{classMap.get(modalClassId) || "—"}</strong>
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setProgressModalExam(null)}
                      className="px-4 py-2 border border-light-outline-variant bg-light-surface-container-lowest text-xs font-bold text-light-on-surface hover:bg-light-surface-container cursor-pointer"
                    >
                      Đóng
                    </button>
                    {modalClassId && (
                      <Link
                        to={`/t/exams/${progressModalExam.id}/results?classId=${modalClassId}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-action-add hover:bg-action-add-hover text-on-action-add font-bold text-xs"
                      >
                        Xem bảng điểm chi tiết
                        <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
