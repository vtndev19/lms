import React, { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../context/AuthContext";
import { AppShell } from "../../components/Navbar";
import { ProtectedRoute } from "../../components/ProtectedRoute";
import { LottieLoading } from "../../components/LottieLoading";
import {
  getClasses,
  getExams,
  getPendingRequestsForTeacher,
  reviewClassStudentRequest,
  type TeacherPendingRequestItem,
} from "../../lib/db";
import type { ClassRoom, Exam } from "../../lib/types";
import { formatDate } from "../../lib/utils";

export default function TeacherDashboard() {
  const { userProfile } = useAuth();
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [pendingRequests, setPendingRequests] = useState<TeacherPendingRequestItem[]>([]);
  const [reviewingKey, setReviewingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      if (!userProfile?.uid) return;
      try {
        const [cList, eList] = await Promise.all([
          getClasses(userProfile.uid),
          getExams({ ownerId: userProfile.uid }),
        ]);
        setClasses(cList);
        setExams(eList);
        const reqs = await getPendingRequestsForTeacher(cList);
        setPendingRequests(reqs);
      } catch (err) {
        console.error("Lỗi tải dữ liệu dashboard:", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [userProfile?.uid]);

  const handleReviewRequest = async (
    req: TeacherPendingRequestItem,
    decision: "approved" | "rejected"
  ) => {
    if (!userProfile?.uid) return;
    const key = `${req.classId}_${req.studentId}`;
    setReviewingKey(key);
    try {
      await reviewClassStudentRequest(req.classId, req.studentId, userProfile.uid, decision);
      setPendingRequests((prev) =>
        prev.filter((r) => !(r.classId === req.classId && r.studentId === req.studentId))
      );
      if (decision === "approved") {
        setClasses((prev) =>
          prev.map((c) =>
            c.id === req.classId ? { ...c, studentCount: (c.studentCount || 0) + 1 } : c
          )
        );
      }
    } catch (err: any) {
      alert("Lỗi xử lý yêu cầu: " + (err?.message || "Vui lòng thử lại"));
    } finally {
      setReviewingKey(null);
    }
  };

  const totalQuestions = exams.reduce((acc, e) => acc + (e.questionCount || 0), 0);

  return (
    <ProtectedRoute allowedRole="teacher">
      <AppShell>
        <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-gutter-md md:px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg">
          {/* Welcome Banner */}
          <section className="bg-light-surface-container-lowest text-light-on-surface p-gutter-lg border border-light-outline-variant rounded-none flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Không gian Giáo viên
              </span>
              <h1 className="font-headline text-headline-lg text-light-on-surface">
                Xin chào, {userProfile?.name || "Thầy/Cô"}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Link
                to="/t/exams/new"
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-action-add text-on-action-add border border-action-add rounded-none hover:opacity-90 transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  add
                </span>
                <span className="font-label text-label-lg">Tạo đề thi mới</span>
              </Link>
              <Link
                to="/t/classes"
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-surface-container-low text-light-on-surface border border-light-outline-variant rounded-none hover:bg-light-surface-container transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  groups
                </span>
                <span className="font-label text-label-lg">Quản lý lớp học</span>
              </Link>
            </div>
          </section>

          {/* 3 Stat Cards */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
            <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-lg flex items-center justify-between">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Lớp phụ trách
                </span>
                <span className="font-headline text-display-lg text-light-on-surface tabular-nums">
                  {String(classes.length).padStart(2, "0")}
                </span>
              </div>
              <div className="w-11 h-11 bg-light-primary-container text-light-on-primary-container flex items-center justify-center rounded-none">
                <span className="material-symbols-outlined" aria-hidden="true">
                  school
                </span>
              </div>
            </article>

            <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-lg flex items-center justify-between">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Đề kiểm tra
                </span>
                <span className="font-headline text-display-lg text-light-on-surface tabular-nums">
                  {String(exams.length).padStart(2, "0")}
                </span>
              </div>
              <div className="w-11 h-11 bg-light-tertiary-container text-light-on-tertiary-container flex items-center justify-center rounded-none">
                <span className="material-symbols-outlined" aria-hidden="true">
                  description
                </span>
              </div>
            </article>

            <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-lg flex items-center justify-between">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Tổng số câu hỏi
                </span>
                <span className="font-headline text-display-lg text-light-on-surface tabular-nums">
                  {totalQuestions}
                </span>
              </div>
              <div className="w-11 h-11 bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center rounded-none">
                <span className="material-symbols-outlined" aria-hidden="true">
                  quiz
                </span>
              </div>
            </article>
          </section>

          {/* 2-Column Main Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-start">
            {/* Left 2/3: Đề thi gần đây */}
            <section className="lg:col-span-2 flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Đề thi gần đây
                </h2>
                <Link
                  to="/t/exams"
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  Xem tất cả
                </Link>
              </div>

              {loading ? (
                <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex justify-center rounded-none">
                  <LottieLoading size="md" label="Đang tải dữ liệu..." />
                </div>
              ) : exams.length === 0 ? (
                <div className="bg-light-surface-container-lowest border border-light-outline-variant p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant rounded-none">
                  Chưa có đề thi nào
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-sm">
                  {exams.slice(0, 5).map((exam) => (
                    <article
                      key={exam.id}
                      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                    >
                      <div className="flex flex-col gap-gutter-xs">
                        <div className="flex items-center gap-gutter-sm">
                          <span
                            className={`px-gutter-sm py-gutter-xs font-label text-label-sm rounded-none ${
                              exam.status === "published"
                                ? "bg-light-success-container text-light-on-success-container"
                                : exam.status === "closed"
                                ? "bg-light-surface-container text-light-on-surface-variant"
                                : "bg-light-warning-container text-light-on-warning-container"
                            }`}
                          >
                            {exam.status === "published"
                              ? "Đã mở"
                              : exam.status === "closed"
                              ? "Đã đóng"
                              : "Bản nháp"}
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            {formatDate(exam.createdAt)}
                          </span>
                        </div>
                        <h3 className="font-headline text-headline-sm text-light-on-surface">
                          {exam.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-gutter-md text-light-on-surface-variant font-body text-body-sm tabular-nums">
                          <span>{exam.questionCount || 0} câu</span>
                          <span>{exam.durationMin ? `${exam.durationMin} phút` : "Không giới hạn"}</span>
                          <span>{exam.totalPoints || 0} điểm</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
                        <Link
                          to={`/t/exams/${exam.id}/questions`}
                          prefetch="intent"
                          className="px-gutter-sm py-gutter-xs border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md rounded-none"
                        >
                          Câu hỏi
                        </Link>
                        <Link
                          to={`/t/exams/${exam.id}/results`}
                          prefetch="intent"
                          className="px-gutter-sm py-gutter-xs border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low font-label text-label-md rounded-none"
                        >
                          Bảng điểm
                        </Link>
                        <Link
                          to={`/t/exams/${exam.id}`}
                          prefetch="intent"
                          className="px-gutter-sm py-gutter-xs bg-light-primary text-light-on-primary font-label text-label-md rounded-none"
                        >
                          Sửa
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Right 1/3: Lớp học phần & Yêu cầu xin vào lớp */}
            <div className="flex flex-col gap-gutter-lg">
              <section className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    Lớp học phần
                  </h2>
                  <Link
                    to="/t/classes"
                    className="font-label text-label-md text-light-primary hover:underline"
                  >
                    Chi tiết
                  </Link>
                </div>

                <div className="flex flex-col gap-gutter-sm">
                  {classes.map((cls) => (
                    <Link
                      key={cls.id}
                      to={`/t/classes?classId=${cls.id}`}
                      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md flex items-center justify-between hover:border-light-primary transition-colors duration-state-change"
                    >
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-lg text-light-on-surface">
                          {cls.name}
                        </span>
                        <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {cls.studentCount || 0} học sinh
                        </span>
                      </div>
                      <span className="font-mono text-mono-md px-gutter-sm py-gutter-xs bg-light-surface-container-low text-light-on-surface rounded-none">
                        {cls.joinCode}
                      </span>
                    </Link>
                  ))}

                  <Link
                    to="/t/classes"
                    className="w-full py-gutter-md border border-dashed border-light-outline text-action-add hover:bg-action-add-container font-label text-label-lg flex items-center justify-center gap-gutter-xs rounded-none transition-colors duration-state-change"
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      add
                    </span>
                    <span>Thêm lớp học mới</span>
                  </Link>
                </div>
              </section>

              {/* Component Yêu cầu xin vào lớp đang phụ trách */}
              <section className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
                  <h2 className="font-headline text-headline-md text-light-on-surface">
                    Yêu cầu xin vào lớp
                  </h2>
                  <span className="font-sans text-label-md text-light-on-surface-variant tabular-nums">
                    {pendingRequests.length} chờ duyệt
                  </span>
                </div>

                {pendingRequests.length === 0 ? (
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md text-body-sm text-light-on-surface-variant">
                    Không có yêu cầu chờ duyệt
                  </div>
                ) : (
                  <div className="flex flex-col gap-gutter-sm">
                    {pendingRequests.map((req) => {
                      const key = `${req.classId}_${req.studentId}`;
                      const isReviewing = reviewingKey === key;

                      return (
                        <article
                          key={key}
                          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-none p-gutter-md flex flex-col gap-gutter-xs"
                        >
                          <div className="flex items-start justify-between gap-gutter-sm">
                            <div className="min-w-0">
                              <h3 className="font-label text-label-lg text-light-on-surface truncate">
                                {req.studentName}
                              </h3>
                              <p className="font-body text-body-sm text-light-on-surface-variant truncate tabular-nums">
                                <Link
                                  to={`/t/classes?classId=${req.classId}`}
                                  className="text-action-add font-semibold hover:underline"
                                >
                                  {req.className}
                                </Link>
                                {req.studentCode ? ` • ${req.studentCode}` : ""}
                                {req.requestedAt ? ` • ${formatDate(req.requestedAt)}` : ""}
                              </p>
                            </div>
                            <span className="px-gutter-sm py-gutter-xs bg-light-warning-container text-on-warning-container font-label text-label-sm rounded-none shrink-0">
                              Chờ duyệt
                            </span>
                          </div>

                          <div className="flex items-center justify-end gap-gutter-xs pt-1 border-t border-light-outline-variant">
                            <button
                              type="button"
                              disabled={isReviewing}
                              onClick={() => handleReviewRequest(req, "approved")}
                              className="h-7 px-2.5 bg-light-success hover:bg-light-success-hover text-light-on-success font-label text-label-sm rounded-none inline-flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                check
                              </span>
                              <span>{isReviewing ? "..." : "Duyệt"}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isReviewing}
                              onClick={() => handleReviewRequest(req, "rejected")}
                              className="h-7 px-2.5 border border-light-error text-light-error hover:bg-light-error-container font-label text-label-sm rounded-none inline-flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                close
                              </span>
                              <span>Từ chối</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        </main>
      </AppShell>
    </ProtectedRoute>
  );
}
